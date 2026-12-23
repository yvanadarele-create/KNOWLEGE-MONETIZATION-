import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import type { Config } from "../src/config.ts";
import { createDb, type Db } from "../src/db/pool.ts";
import { migrate } from "../src/db/migrate.ts";
import { silentLogger } from "../src/lib/log.ts";
import { buildServer } from "../src/server.ts";
import { createRateLimiter } from "../src/http/rate-limit.ts";
import { ContentError, importLessons, publishLesson, readLessonDir, type ParsedLesson } from "../src/learn/content.ts";
import { grantEntitlement, revokeEntitlement } from "../src/learn/admin.ts";

/**
 * The access rules, tried against a real PostgreSQL.
 *
 * Each test tries to break a rule as the restricted role the website uses:
 * reading paid content without paying, granting oneself access, rewriting
 * submitted work, reading someone else's. Those rules live in Postgres, so
 * only a real server can show they hold.
 *
 * Needs TEST_DATABASE_URL pointing at a THROWAWAY database (it writes to it).
 * Skipped without one.
 */

const URL_ = process.env["TEST_DATABASE_URL"];
const LESSON_DIR = fileURLToPath(new URL("../../content/lessons", import.meta.url));
const S2 = "Première phrase complète ici. Deuxième phrase complète là.";
const completeInventory = () => ({
  knowledge: ["budget", "agriculture", "lettres officielles", "football", "génie civil"],
  skills: [1, 2, 3].map((i) => ({ skill: `compétence ${i}`, proof: `fait pour un client en 2026, ${i}` })),
  experiences: [1, 2, 3].map((i) => ({ experience: `expérience ${i}`, learned: `appris ${i}` })),
  interests: ["technologie", "éducation", "design"],
  gaps: [1, 2, 3].map((i) => ({ gap: `lacune ${i}`, action: `action ${i}` })),
  linkedToVision: true,
});

const completeVision = () => ({ who: S2, work: S2, problems: S2, skills: S2, day: S2, meOrOthers: true });
const completeNeeds = () => ({
  needs: [1, 2, 3].map((i) => ({ need: `besoin ${i}`, who: `personne ${i}`, wall: "place", today: `aujourd'hui ${i}` })),
  chosen: S2,
});

if (!URL_) process.stdout.write("# skipped: set TEST_DATABASE_URL to a throwaway database to run the access-rule tests\n");
const describeDb = URL_ ? describe : describe.skip;

describeDb("access rules, enforced by the database", () => {
  let db: Db;
  let server: Server;
  let base: string;

  /** Real lessons with the founder passages removed, as if written. */
  const completed = (l: ParsedLesson): ParsedLesson => ({
    ...l,
    bodyMd: l.bodyMd.split("\n").filter((line) => !line.startsWith(">")).join("\n"),
  });

  before(async () => {
    db = createDb(URL_ as string, silentLogger, 4);
    await migrate(db.pool, silentLogger);
    const config: Config = {
      databaseUrl: URL_ as string, port: 0, production: false, cookieSecure: false,
      sessionTtlHours: 1, trustedProxyHops: 0, siteDir: null,
    };
    // Many accounts from one address: more than the real limit allows.
    server = buildServer(config, db, silentLogger, createRateLimiter({ max: 100, windowMs: 60_000 }));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const all = await readLessonDir(LESSON_DIR);
    const fr = (id: string) => all.find((l) => l.id === id && l.locale === "fr") as ParsedLesson;
    await db.withOwner((tx) => importLessons(tx, [completed(fr("dtc-01")), completed(fr("dtc-02")), fr("dtc-03")]));
    await db.withOwner((tx) => publishLesson(tx, "dtc-01", "fr"));
    await db.withOwner((tx) => publishLesson(tx, "dtc-02", "fr"));
    // A whole free course, to try the order rule on its own.
    const en = (id: string) => all.find((l) => l.id === id && l.locale === "en") as ParsedLesson;
    await db.withOwner((tx) => importLessons(tx, [{ ...en("zf-01"), audioUrl: "/assets/audio/zf-01.en.mp3" }, en("zf-02")]));
    await db.withOwner((tx) => publishLesson(tx, "zf-01", "en"));
    await db.withOwner((tx) => publishLesson(tx, "zf-02", "en"));
  });

  after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await db.close();
  });

  async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (init.cookie) headers["cookie"] = init.cookie;
    const res = await fetch(`${base}${path}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: res.status, body, headers: res.headers };
  }

  async function newLearner() {
    const email = `learner-${randomUUID().slice(0, 8)}@example.test`;
    const r = await call("/v1/learn/register", { body: { email, fullName: "Test Learner", password: "learner-password-long", locale: "fr" } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const cookie = (r.headers.getSetCookie?.()[0] ?? "").split(";")[0] as string;
    return { email, cookie, userId: r.body.data.userId as string };
  }

  test("health answers", async () => {
    const r = await call("/v1/health");
    assert.equal(r.status, 200);
  });

  test("a learner registers, is signed in, signs out, and signs in again", async () => {
    const l = await newLearner();
    const me = await call("/v1/auth/me", { cookie: l.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, l.email);
    assert.equal(me.body.data.passwordHash, undefined);

    const out = await call("/v1/auth/session", { method: "DELETE", cookie: l.cookie });
    assert.equal(out.status, 200);
    assert.equal((await call("/v1/auth/me", { cookie: l.cookie })).status, 401, "the old cookie no longer works");

    const wrong = await call("/v1/auth/session", { body: { email: l.email, password: "not-the-password" } });
    assert.equal(wrong.status, 401);
    const unknown = await call("/v1/auth/session", { body: { email: "nobody@example.test", password: "whatever-long" } });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error.message, wrong.body.error.message, "unknown email and wrong password look the same");

    const again = await call("/v1/auth/session", { body: { email: l.email, password: "learner-password-long" } });
    assert.equal(again.status, 200);
  });

  test("an address that already has an account cannot register again, in any letter case", async () => {
    const l = await newLearner();
    const r = await call("/v1/learn/register", { body: { email: l.email.toUpperCase(), fullName: null, password: "another-password-long", locale: null } });
    assert.equal(r.status, 409);
  });

  test("a short password is refused", async () => {
    const r = await call("/v1/learn/register", { body: { email: `s-${randomUUID().slice(0, 6)}@example.test`, fullName: null, password: "short", locale: "en" } });
    assert.equal(r.status, 422);
  });

  test("the catalogue shows published lessons only; the free one is unlocked, the paid one is not", async () => {
    const anon = await call("/v1/learn/lessons?locale=fr");
    assert.equal(anon.status, 200);
    const ids = anon.body.data.lessons.map((l: any) => l.id);
    assert.ok(ids.includes("dtc-01") && ids.includes("dtc-02"));
    assert.ok(!ids.includes("dtc-03"), "a draft is not listed");
    const byId = Object.fromEntries(anon.body.data.lessons.map((l: any) => [l.id, l]));
    assert.equal(byId["dtc-01"].unlocked, true);
    assert.equal(byId["dtc-02"].unlocked, false);

    const free = await call("/v1/learn/lessons/dtc-01?locale=fr");
    assert.equal(free.body.data.locked, false);
    assert.ok(free.body.data.body.length > 100);
    assert.equal(free.body.data.assignment.fields[0].key, "who");
    assert.equal(free.body.data.videoUrl, null, "no video is hosted yet, and the API says so");
    assert.equal((await call("/v1/learn/lessons/dtc-03?locale=fr")).status, 404);
  });

  test("paid content stays locked without an entitlement, at the API and in the database", async () => {
    const l = await newLearner();
    const page = await call("/v1/learn/lessons/dtc-02?locale=fr", { cookie: l.cookie });
    assert.equal(page.body.data.locked, true);
    assert.equal(page.body.data.body, null);
    assert.equal(page.body.data.assignment, null);
    const submit = await call("/v1/learn/lessons/dtc-02/submissions", { cookie: l.cookie, body: { locale: "fr", answers: completeInventory() } });
    assert.equal(submit.status, 403);
    const rows = await db.asReader(l.userId, (tx) => tx.query(`SELECT body_md FROM lesson_contents WHERE lesson_id = 'dtc-02'`));
    assert.equal(rows.rowCount, 0, "even SQL that asks for it directly gets nothing");
  });

  test("the website's role cannot grant access, change lessons, or read accounts", async () => {
    const l = await newLearner();
    await assert.rejects(
      db.asReader(l.userId, (tx) => tx.query(
        `INSERT INTO entitlements (user_id, product, source, reference, granted_by) VALUES ($1, 'dtc-series', 'payment', 'forged', 'browser')`, [l.userId])),
      /permission denied/);
    await assert.rejects(db.asReader(l.userId, (tx) => tx.query(`UPDATE lessons SET access = 'free' WHERE id = 'dtc-02'`)), /permission denied/);
    await assert.rejects(db.asReader(l.userId, (tx) => tx.query(`SELECT password_hash FROM users`)), /permission denied/);
    await assert.rejects(db.asReader(l.userId, (tx) => tx.query(`SELECT token_hash FROM sessions`)), /permission denied/);
    // Not claimed: SQL running as km_app could RESET ROLE back to the login.
    // That needs injected SQL, and every query here passes values as
    // parameters. The role guards against a handler bug, not against injection.
  });

  test("an audited grant unlocks the programme; checks decide completion; revoking locks it again", async () => {
    const l = await newLearner();
    const g = await db.withOwner((tx) => grantEntitlement(tx, { email: l.email, grantedBy: "test operator", reason: "test grant" }));
    assert.equal(g.alreadyHad, false);
    const audit = await db.withOwner((tx) =>
      tx.query(`SELECT reason FROM audit_events WHERE action = 'entitlement.grant' AND target_id = $1`, [g.entitlementId]));
    assert.equal(audit.rowCount, 1);

    const stillClosed = await call("/v1/learn/lessons/dtc-02?locale=fr", { cookie: l.cookie });
    assert.equal(stillClosed.body.data.locked, true, "paying does not skip the exercise of lesson 1");
    assert.equal(stillClosed.body.data.lockedBy.kind, "order");
    assert.equal((await call("/v1/learn/lessons/dtc-01/submissions", { cookie: l.cookie, body: { locale: "fr", answers: completeVision() } })).body.data.meetsCriteria, true);
    assert.equal((await call("/v1/learn/lessons/dtc-02?locale=fr", { cookie: l.cookie })).body.data.locked, false);

    const partial = await call("/v1/learn/lessons/dtc-02/submissions", { cookie: l.cookie, body: { locale: "fr", answers: { knowledge: ["budget"] } } });
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    assert.equal(partial.body.data.revision, 1);
    assert.equal(partial.body.data.meetsCriteria, false);

    const forged = await call("/v1/learn/lessons/dtc-02/submissions", {
      cookie: l.cookie, body: { locale: "fr", answers: { ...completeInventory(), meetsCriteria: true } },
    });
    assert.equal(forged.status, 400, "the browser cannot claim completion");

    const full = await call("/v1/learn/lessons/dtc-02/submissions", { cookie: l.cookie, body: { locale: "fr", answers: completeInventory() } });
    assert.equal(full.status, 201);
    assert.equal(full.body.data.revision, 2);
    assert.equal(full.body.data.meetsCriteria, true, JSON.stringify(full.body.data.report));

    const progress = await call("/v1/learn/progress?locale=fr", { cookie: l.cookie });
    assert.equal(progress.body.data.lessons.find((x: any) => x.id === "dtc-02").completed, true);
    assert.equal(progress.body.data.completed, 2);

    const history = await call("/v1/learn/lessons/dtc-02/submissions?locale=fr", { cookie: l.cookie });
    assert.deepEqual(history.body.data.submissions.map((s: any) => s.revision), [2, 1], "both revisions are kept");

    await db.withOwner((tx) => revokeEntitlement(tx, { email: l.email, revokedBy: "test operator", reason: "test revoke" }));
    assert.equal((await call("/v1/learn/lessons/dtc-02?locale=fr", { cookie: l.cookie })).body.data.locked, true);
  });

  test("a lesson opens only once the exercise of the lesson before it meets its checks", async () => {
    const visitor = await call("/v1/learn/lessons/zf-02?locale=en");
    assert.equal(visitor.body.data.locked, true, "lesson 2 is closed to visitors");
    assert.equal(visitor.body.data.lockedBy.kind, "order");
    assert.equal(visitor.body.data.lockedBy.lesson.id, "zf-01");
    assert.equal(visitor.body.data.lockedBy.signedIn, false);
    const first = await call("/v1/learn/lessons/zf-01?locale=en");
    assert.equal(first.body.data.locked, false, "lesson 1 stays open to everyone");
    assert.equal(first.body.data.audioUrl, "/assets/audio/zf-01.en.mp3");

    const l = await newLearner();
    const early = await call("/v1/learn/lessons/zf-02/submissions", { cookie: l.cookie, body: { locale: "en", answers: {} } });
    assert.equal(early.status, 403, "no exercise for a lesson that is not open yet");

    const partial = await call("/v1/learn/lessons/zf-01/submissions", { cookie: l.cookie, body: { locale: "en", answers: { chosen: S2 } } });
    assert.equal(partial.body.data.meetsCriteria, false);
    assert.equal((await call("/v1/learn/lessons/zf-02?locale=en", { cookie: l.cookie })).body.data.locked, true, "an unfinished exercise opens nothing");

    const done = await call("/v1/learn/lessons/zf-01/submissions", { cookie: l.cookie, body: { locale: "en", answers: completeNeeds() } });
    assert.equal(done.body.data.meetsCriteria, true, JSON.stringify(done.body.data.report));
    const open = await call("/v1/learn/lessons/zf-02?locale=en", { cookie: l.cookie });
    assert.equal(open.body.data.locked, false);
    const list = await call("/v1/learn/lessons?locale=en", { cookie: l.cookie });
    assert.equal(list.body.data.lessons.find((x: any) => x.id === "zf-02").unlocked, true);
  });

  test("submitted work cannot be rewritten or deleted by the website's role", async () => {
    const l = await newLearner();
    assert.equal((await call("/v1/learn/lessons/dtc-01/submissions", { cookie: l.cookie, body: { locale: "fr", answers: { who: S2 } } })).status, 201);
    await assert.rejects(db.asReader(l.userId, (tx) => tx.query(`UPDATE submissions SET meets_criteria = true`)), /permission denied/);
    await assert.rejects(db.asReader(l.userId, (tx) => tx.query(`DELETE FROM submissions`)), /permission denied/);
  });

  test("one learner cannot see or write another learner's work", async () => {
    const a = await newLearner();
    const b = await newLearner();
    await call("/v1/learn/lessons/dtc-01/submissions", { cookie: a.cookie, body: { locale: "fr", answers: { who: S2 } } });
    const seen = await db.asReader(b.userId, (tx) => tx.query(`SELECT 1 FROM submissions WHERE user_id = $1`, [a.userId]));
    assert.equal(seen.rowCount, 0);
    await assert.rejects(
      db.asReader(b.userId, (tx) => tx.query(
        `INSERT INTO submissions (user_id, lesson_id, locale, content_version, revision, answers, meets_criteria, criteria_report)
         VALUES ($1, 'dtc-01', 'fr', 1, 99, '{}', true, '[]')`, [a.userId])),
      /row-level security/);
    const bHistory = await call("/v1/learn/lessons/dtc-01/submissions?locale=fr", { cookie: b.cookie });
    assert.equal(bHistory.body.data.submissions.length, 0);
  });

  test("signed-out visitors cannot reach personal pages", async () => {
    assert.equal((await call("/v1/learn/progress?locale=fr")).status, 401);
    assert.equal((await call("/v1/learn/lessons/dtc-01/submissions", { body: { locale: "fr", answers: {} } })).status, 401);
    assert.equal((await call("/v1/learn/progress?locale=fr", { cookie: "km_session=forged-token-forged-token-forged" })).status, 401);
  });

  test("a lesson with a founder passage still marked cannot be published", async () => {
    await assert.rejects(db.withOwner((tx) => publishLesson(tx, "dtc-03", "fr")), ContentError);
    const { rows } = await db.withOwner((tx) => tx.query<{ status: string }>(`SELECT status FROM lessons WHERE id = 'dtc-03' AND locale = 'fr'`));
    assert.equal(rows[0]?.status, "draft");
  });

  test("editing a published lesson adds a version and keeps the old one", async () => {
    const all = await readLessonDir(LESSON_DIR);
    const l = completed(all.find((x) => x.id === "dtc-01" && x.locale === "fr") as ParsedLesson);
    const before = await db.withOwner((tx) => tx.query<{ v: number }>(`SELECT current_version AS v FROM lessons WHERE id = 'dtc-01' AND locale = 'fr'`));
    const out = await db.withOwner((tx) => importLessons(tx, [{ ...l, bodyMd: `${l.bodyMd}\n\nUne phrase de plus ${randomUUID()}.` }]));
    assert.equal(out[0]?.action, "new-version");
    assert.equal(out[0]?.version, (before.rows[0]?.v ?? 0) + 1);
    await assert.rejects(
      db.withOwner((tx) => importLessons(tx, [{ ...l, bodyMd: `${l.bodyMd}\n> **[À COMPLÉTER PAR YVANA]**` }])),
      ContentError);
  });
});
