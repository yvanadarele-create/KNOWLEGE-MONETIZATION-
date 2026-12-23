import type { IncomingMessage } from "node:http";
import { hashPassword, verifyPassword, WeakPassword } from "../auth/passwords.ts";
import { newSessionToken } from "../auth/tokens.ts";
import {
  createSession, createUser, deleteSession, findLogin, recordAudit, resolveSession, type Person,
} from "../auth/accounts.ts";
import type { Config } from "../config.ts";
import type { Db, Queryable } from "../db/pool.ts";
import { BadRequest, Conflict, Forbidden, NotFound, Unauthorized, ValidationFailed } from "../lib/errors.ts";
import type { Logger } from "../lib/log.ts";
import { email as emailCheck, nullable, obj, str, tryParse } from "../lib/validate.ts";
import {
  evaluate, InvalidAnswers, normaliseAnswers, publicAssignment, type Assignment, type Locale,
} from "../learn/assignments.ts";
import { clientAddress } from "./client-address.ts";
import type { RateLimiter } from "./rate-limit.ts";
import { sendData } from "./respond.ts";
import { readJsonBody, type RequestContext, type Router } from "./router.ts";

/**
 * Every endpoint the site calls.
 *
 * What a learner may read and write is decided by the database
 * (001_course.sql): learner requests run as km_app with the person named, so
 * Postgres refuses paid content without an entitlement and refuses anyone
 * else's work, whatever the SQL below asks for. These handlers add what the
 * database cannot know: the shape of an answer, and whether it meets the
 * exercise's checks.
 */

export interface Deps {
  config: Config;
  db: Db;
  log: Logger;
  limiter: RateLimiter;
}

export const SESSION_COOKIE = "km_session";

export function sessionCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  const bits = [`${SESSION_COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSeconds}`];
  if (secure) bits.push("Secure");
  return bits.join("; ");
}
const clearedCookie = (secure: boolean) => sessionCookie("", 0, secure);

export function readSessionToken(req: IncomingMessage): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) {
      const value = decodeURIComponent(v.join("="));
      return value.length >= 20 && value.length <= 200 ? value : null;
    }
  }
  return null;
}

const registerBody = obj({
  email: emailCheck(),
  fullName: nullable(str({ max: 200 })),
  password: str({ min: 12, max: 1024, trim: false }),
  locale: nullable(str({ pattern: /^(fr|en)$/ })),
});
const signInBody = obj({ email: emailCheck(), password: str({ min: 1, max: 1024, trim: false }) });
const submissionBody = obj({ locale: str({ pattern: /^(fr|en)$/ }), answers: (v: unknown) => v });

function parseBody<T>(check: Parameters<typeof tryParse<T>>[0], value: unknown): T {
  const out = tryParse(check, value);
  if (!out.ok) throw new ValidationFailed(out.issues);
  return out.value;
}

function localeOf(ctx: RequestContext): Locale {
  const l = ctx.query.get("locale") ?? "fr";
  if (l !== "fr" && l !== "en") throw new BadRequest("locale must be fr or en.");
  return l;
}

const personOf = (ctx: RequestContext) => (ctx.principal as Person | undefined) ?? null;
function requirePerson(ctx: RequestContext): Person {
  const p = personOf(ctx);
  if (!p) throw new Unauthorized("Sign in to continue.");
  return p;
}

type LessonRow = {
  id: string; locale: Locale; series: string; position: number; stage: string; access: "free" | "paid";
  title: string; central_question: string; objective: string; duration_label: string | null;
  video_url: string | null; audio_url: string | null; current_version: number; product: string;
};
const LESSON_COLUMNS = `id, locale, series, position, stage, access, title, central_question, objective,
                        duration_label, video_url, audio_url, current_version, product`;
const lessonSummary = (l: LessonRow) => ({
  id: l.id, locale: l.locale, series: l.series, position: l.position, stage: l.stage, access: l.access, title: l.title,
  centralQuestion: l.central_question, objective: l.objective, duration: l.duration_label,
  videoAvailable: l.video_url !== null,
});

async function completedLessons(tx: Queryable, locale: Locale): Promise<Set<string>> {
  const { rows } = await tx.query<{ lesson_id: string }>(
    `SELECT DISTINCT lesson_id FROM submissions WHERE locale = $1 AND meets_criteria`, [locale]);
  return new Set(rows.map((r) => r.lesson_id));
}

/** Lessons whose current content this person can read, asked of the
 *  database so "unlocked" can never disagree with what the lesson page serves. */
async function readableLessons(tx: Queryable, locale: Locale): Promise<Set<string>> {
  const { rows } = await tx.query<{ lesson_id: string }>(
    `SELECT c.lesson_id FROM lesson_contents c
       JOIN lessons l ON l.id = c.lesson_id AND l.locale = c.locale AND l.current_version = c.version
      WHERE c.locale = $1`, [locale]);
  return new Set(rows.map((r) => r.lesson_id));
}

/**
 * Why a lesson the database would not serve is closed: the paid programme, or
 * an earlier lesson of the course whose exercise is not done yet. Only the
 * first such lesson is named, because it is the next thing to do.
 */
async function lockReason(tx: Queryable, l: LessonRow, signedIn: boolean) {
  if (l.access === "paid") {
    const e = await tx.query(`SELECT 1 FROM entitlements WHERE product = $1 AND revoked_at IS NULL`, [l.product]);
    if (e.rowCount === 0) return { kind: "paid" as const };
  }
  const { rows } = await tx.query<{ id: string; position: number; title: string }>(
    `SELECT e.id, e.position, e.title FROM lessons e
      WHERE e.series = $1 AND e.locale = $2 AND e.status = 'published' AND e.position < $3
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.lesson_id = e.id AND s.meets_criteria)
      ORDER BY e.position LIMIT 1`, [l.series, l.locale, l.position]);
  const first = rows[0];
  return first
    ? { kind: "order" as const, signedIn, lesson: { id: first.id, position: first.position, title: first.title } }
    : { kind: "order" as const, signedIn, lesson: null };
}

export function registerRoutes(router: Router, deps: Deps): void {
  const ttlSeconds = deps.config.sessionTtlHours * 3600;
  const secure = deps.config.cookieSecure;
  const reader = <T>(ctx: RequestContext, fn: (tx: Queryable) => Promise<T>) =>
    deps.db.asReader(personOf(ctx)?.userId ?? null, fn);

  async function startSession(userId: string): Promise<string> {
    const { token, tokenHash } = newSessionToken();
    await deps.db.withOwner((tx) => createSession(tx, userId, tokenHash, new Date(Date.now() + ttlSeconds * 1000)));
    return sessionCookie(token, ttlSeconds, secure);
  }

  router.get("/v1/health", async (ctx) => {
    await deps.db.withOwner((tx) => tx.query("SELECT 1"));
    sendData(ctx.res, 200, { ok: true });
  });

  /* --------------------------------------------------------- accounts -- */

  router.post("/v1/learn/register", async (ctx) => {
    deps.limiter.check(`register:${clientAddress(ctx.req, deps.config)}`);
    const body = parseBody(registerBody, await readJsonBody(ctx.req));
    let stored;
    try {
      stored = await hashPassword(body.password);
    } catch (err) {
      if (err instanceof WeakPassword) throw new BadRequest(err.message);
      throw err;
    }
    const userId = await deps.db
      .withOwner(async (tx) => {
        if (await findLogin(tx, body.email)) throw new Conflict("That email already has an account. Sign in instead.");
        const id = await createUser(tx, {
          email: body.email, fullName: body.fullName, hash: stored.hash, salt: stored.salt,
          locale: (body.locale as Locale | null) ?? "fr",
        });
        await recordAudit(tx, { actor: id, action: "learner.register", targetType: "user", targetId: id });
        return id;
      })
      .catch((err: { code?: string }) => {
        if (err.code === "23505") throw new Conflict("That email already has an account. Sign in instead.");
        throw err;
      });
    sendData(ctx.res, 201, { userId }, { "set-cookie": await startSession(userId) });
  });

  router.post("/v1/auth/session", async (ctx) => {
    const address = clientAddress(ctx.req, deps.config);
    deps.limiter.check(`signin:${address}`);
    const body = parseBody(signInBody, await readJsonBody(ctx.req));
    const row = await deps.db.withOwner((tx) => findLogin(tx, body.email));
    // Same answer for an unknown email and a wrong password.
    const ok = row ? await verifyPassword(body.password, { hash: row.password_hash, salt: row.password_salt }) : false;
    if (!row || !ok) throw new Unauthorized("That email and password do not match.");
    sendData(ctx.res, 200, { userId: row.id }, { "set-cookie": await startSession(row.id) });
  });

  router.del("/v1/auth/session", async (ctx) => {
    const token = readSessionToken(ctx.req);
    if (token) await deps.db.withOwner((tx) => deleteSession(tx, token));
    sendData(ctx.res, 200, { signedOut: true }, { "set-cookie": clearedCookie(secure) });
  });

  router.get("/v1/auth/me", (ctx) => {
    const p = requirePerson(ctx);
    sendData(ctx.res, 200, { userId: p.userId, email: p.email, fullName: p.fullName });
  });

  /* ----------------------------------------------------------- lessons -- */

  router.get("/v1/learn/lessons", async (ctx) => {
    const locale = localeOf(ctx);
    const person = personOf(ctx);
    const lessons = await reader(ctx, async (tx) => {
      const { rows } = await tx.query<LessonRow>(
        `SELECT ${LESSON_COLUMNS} FROM lessons WHERE locale = $1 AND status = 'published' ORDER BY id`, [locale]);
      const readable = await readableLessons(tx, locale);
      const done = person ? await completedLessons(tx, locale) : new Set<string>();
      return rows.map((l) => ({ ...lessonSummary(l), unlocked: readable.has(l.id), completed: done.has(l.id) }));
    });
    sendData(ctx.res, 200, { lessons, signedIn: person !== null });
  });

  router.get("/v1/learn/lessons/:id", async (ctx) => {
    const locale = localeOf(ctx);
    const person = personOf(ctx);
    const data = await reader(ctx, async (tx) => {
      const { rows } = await tx.query<LessonRow>(
        `SELECT ${LESSON_COLUMNS} FROM lessons WHERE id = $1 AND locale = $2 AND status = 'published'`,
        [ctx.params["id"], locale]);
      const lesson = rows[0];
      if (!lesson) throw new NotFound("No such lesson.");
      const content = await tx.query<{ body_md: string; assignment: Assignment; version: number }>(
        `SELECT body_md, assignment, version FROM lesson_contents WHERE lesson_id = $1 AND locale = $2 AND version = $3`,
        [lesson.id, locale, lesson.current_version]);
      const c = content.rows[0];
      const lockedBy = c ? null : await lockReason(tx, lesson, person !== null);
      let latest = null;
      if (c && person) {
        const s = await tx.query<{ revision: number; answers: unknown; meets_criteria: boolean; criteria_report: unknown; created_at: Date }>(
          `SELECT revision, answers, meets_criteria, criteria_report, created_at FROM submissions
            WHERE lesson_id = $1 AND locale = $2 ORDER BY revision DESC LIMIT 1`, [lesson.id, locale]);
        const r = s.rows[0];
        if (r) latest = { revision: r.revision, answers: r.answers, meetsCriteria: r.meets_criteria, report: r.criteria_report, submittedAt: r.created_at };
      }
      return {
        ...lessonSummary(lesson),
        videoUrl: c ? lesson.video_url : null,
        audioUrl: c ? lesson.audio_url : null,
        locked: !c,
        lockedBy,
        body: c ? c.body_md : null,
        assignment: c ? publicAssignment(c.assignment, locale) : null,
        contentVersion: c ? c.version : null,
        latestSubmission: latest,
      };
    });
    sendData(ctx.res, 200, data);
  });

  router.post("/v1/learn/lessons/:id/submissions", async (ctx) => {
    const person = requirePerson(ctx);
    const body = parseBody(submissionBody, await readJsonBody(ctx.req));
    const locale = body.locale as Locale;
    const lessonId = ctx.params["id"] as string;
    const result = await deps.db.asReader(person.userId, async (tx) => {
      const content = await tx.query<{ assignment: Assignment; version: number }>(
        `SELECT c.assignment, c.version FROM lessons l
           JOIN lesson_contents c ON c.lesson_id = l.id AND c.locale = l.locale AND c.version = l.current_version
          WHERE l.id = $1 AND l.locale = $2 AND l.status = 'published'`, [lessonId, locale]);
      const c = content.rows[0];
      if (!c) {
        const exists = await tx.query(`SELECT 1 FROM lessons WHERE id = $1 AND locale = $2 AND status = 'published'`, [lessonId, locale]);
        if (exists.rowCount === 0) throw new NotFound("No such lesson.");
        throw new Forbidden("This lesson is not open to you yet: the paid programme, or an earlier exercise still to do.");
      }
      let answers: Record<string, unknown>;
      try {
        answers = normaliseAnswers(c.assignment, body.answers);
      } catch (err) {
        if (err instanceof InvalidAnswers) throw new BadRequest(err.message);
        throw err;
      }
      const evaluation = evaluate(c.assignment, answers, locale);
      const prev = await tx.query<{ n: number | null }>(
        `SELECT max(revision) AS n FROM submissions WHERE lesson_id = $1 AND locale = $2`, [lessonId, locale]);
      const revision = (prev.rows[0]?.n ?? 0) + 1;
      const inserted = await tx.query<{ id: string; created_at: Date }>(
        `INSERT INTO submissions (lesson_id, locale, content_version, revision, answers, meets_criteria, criteria_report)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb) RETURNING id, created_at`,
        [lessonId, locale, c.version, revision, JSON.stringify(answers), evaluation.meetsCriteria, JSON.stringify(evaluation.report)]);
      const row = inserted.rows[0] as { id: string; created_at: Date };
      return { id: row.id, revision, meetsCriteria: evaluation.meetsCriteria, report: evaluation.report, submittedAt: row.created_at };
    }).catch((err: { code?: string }) => {
      if (err.code === "23505") throw new Conflict("Another save landed at the same moment. Save again.");
      throw err;
    });
    sendData(ctx.res, 201, result);
  });

  router.get("/v1/learn/lessons/:id/submissions", async (ctx) => {
    const person = requirePerson(ctx);
    const locale = localeOf(ctx);
    const rows = await deps.db.asReader(person.userId, async (tx) =>
      (await tx.query<{ id: string; revision: number; content_version: number; meets_criteria: boolean; created_at: Date }>(
        `SELECT id, revision, content_version, meets_criteria, created_at FROM submissions
          WHERE lesson_id = $1 AND locale = $2 ORDER BY revision DESC`, [ctx.params["id"], locale])).rows);
    sendData(ctx.res, 200, {
      submissions: rows.map((r) => ({ id: r.id, revision: r.revision, contentVersion: r.content_version, meetsCriteria: r.meets_criteria, submittedAt: r.created_at })),
    });
  });

  router.get("/v1/learn/progress", async (ctx) => {
    const person = requirePerson(ctx);
    const locale = localeOf(ctx);
    const data = await deps.db.asReader(person.userId, async (tx) => {
      const lessons = await tx.query<{ id: string }>(
        `SELECT id FROM lessons WHERE locale = $1 AND status = 'published' ORDER BY position`, [locale]);
      const done = await completedLessons(tx, locale);
      const unlocked = await readableLessons(tx, locale);
      return {
        total: lessons.rowCount,
        completed: lessons.rows.filter((l) => done.has(l.id)).length,
        lessons: lessons.rows.map((l) => ({ id: l.id, completed: done.has(l.id), unlocked: unlocked.has(l.id) })),
      };
    });
    sendData(ctx.res, 200, data);
  });
}

/** Finds the person behind the session cookie, if any. A bad or expired
 *  cookie is simply no person, so public pages still work. */
export async function authenticate(db: Db, req: IncomingMessage): Promise<Person | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  return db.withOwner((tx) => resolveSession(tx, token));
}
