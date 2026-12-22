import type { Queryable } from "../db/pool.ts";
import { sha256 } from "./tokens.ts";

/** People, sessions and the audit trail. Always called inside withOwner. */

export interface Person {
  userId: string;
  email: string;
  fullName: string | null;
}

export async function findLogin(tx: Queryable, email: string) {
  const { rows } = await tx.query<{ id: string; email: string; full_name: string | null; password_hash: string; password_salt: string }>(
    `SELECT id, email, full_name, password_hash, password_salt FROM users WHERE lower(email) = lower($1)`, [email]);
  return rows[0] ?? null;
}

export async function createUser(
  tx: Queryable,
  input: { email: string; fullName: string | null; hash: string; salt: string; locale: "fr" | "en" },
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO users (email, full_name, password_hash, password_salt, locale)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.email, input.fullName, input.hash, input.salt, input.locale]);
  return (rows[0] as { id: string }).id;
}

export async function createSession(tx: Queryable, userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
  await tx.query(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [userId, tokenHash, expiresAt]);
}

export async function resolveSession(tx: Queryable, token: string): Promise<Person | null> {
  const { rows } = await tx.query<{ id: string; email: string; full_name: string | null }>(
    `SELECT u.id, u.email, u.full_name FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(token)]);
  const r = rows[0];
  return r ? { userId: r.id, email: r.email, fullName: r.full_name } : null;
}

export async function deleteSession(tx: Queryable, token: string): Promise<void> {
  await tx.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
}

export async function recordAudit(
  tx: Queryable,
  e: { actor: string; action: string; targetType?: string; targetId?: string; reason?: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await tx.query(
    `INSERT INTO audit_events (actor, action, target_type, target_id, reason, metadata) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [e.actor, e.action, e.targetType ?? null, e.targetId ?? null, e.reason ?? null, JSON.stringify(e.metadata ?? {})]);
}
