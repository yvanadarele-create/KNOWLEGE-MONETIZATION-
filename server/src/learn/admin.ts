import type { Queryable } from "../db/pool.ts";
import { recordAudit } from "../auth/accounts.ts";
import { SERIES_PRODUCT } from "./platform.ts";

/**
 * Giving access by hand.
 *
 * Until payments are connected, the only way to give someone the paid
 * programme is an administrator's command (npm run cli -- grant ...), run with
 * the database login. It names who granted it and why, and writes an audit
 * line. The web server cannot create an entitlement at all (km_app has no
 * privilege on the table), so nothing sent from a browser, including a fake
 * "payment succeeded", can unlock anything.
 */

export class GrantError extends Error {}

async function userIdForEmail(tx: Queryable, email: string): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(`SELECT id FROM users WHERE lower(email) = lower($1)`, [email]);
  const row = rows[0];
  if (!row) throw new GrantError(`No account with the email ${email}.`);
  return row.id;
}

export async function grantEntitlement(
  tx: Queryable,
  input: { email: string; grantedBy: string; reason: string; product?: string },
): Promise<{ userId: string; entitlementId: string; alreadyHad: boolean }> {
  if (!input.grantedBy.trim()) throw new GrantError("Say who is granting access.");
  if (!input.reason.trim()) throw new GrantError("Give a reason; it is kept with the grant.");
  const product = input.product ?? SERIES_PRODUCT;
  const userId = await userIdForEmail(tx, input.email);
  // Row security binds the owner too: name the person being written for.
  await tx.query("SELECT set_config('km.user_id', $1, true)", [userId]);

  const live = await tx.query<{ id: string }>(
    `SELECT id FROM entitlements WHERE user_id = $1 AND product = $2 AND revoked_at IS NULL`, [userId, product]);
  if (live.rows[0]) return { userId, entitlementId: live.rows[0].id, alreadyHad: true };

  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO entitlements (user_id, product, source, reference, granted_by)
     VALUES ($1, $2, 'admin_grant', $3, $4) RETURNING id`,
    [userId, product, input.reason.trim(), input.grantedBy.trim()]);
  const entitlementId = (rows[0] as { id: string }).id;
  await recordAudit(tx, {
    actor: input.grantedBy.trim(),
    action: "entitlement.grant",
    targetType: "entitlement",
    targetId: entitlementId,
    reason: input.reason.trim(),
    metadata: { userId, product, source: "admin_grant" },
  });
  return { userId, entitlementId, alreadyHad: false };
}

export async function revokeEntitlement(
  tx: Queryable,
  input: { email: string; revokedBy: string; reason: string; product?: string },
): Promise<{ revoked: number }> {
  if (!input.revokedBy.trim() || !input.reason.trim()) throw new GrantError("Say who is revoking access and why.");
  const product = input.product ?? SERIES_PRODUCT;
  const userId = await userIdForEmail(tx, input.email);
  await tx.query("SELECT set_config('km.user_id', $1, true)", [userId]);
  const r = await tx.query<{ id: string }>(
    `UPDATE entitlements SET revoked_at = now(), revoked_reason = $3
      WHERE user_id = $1 AND product = $2 AND revoked_at IS NULL RETURNING id`,
    [userId, product, `${input.reason.trim()} (by ${input.revokedBy.trim()})`]);
  for (const row of r.rows) {
    await recordAudit(tx, {
      actor: input.revokedBy.trim(),
      action: "entitlement.revoke",
      targetType: "entitlement",
      targetId: row.id,
      reason: input.reason.trim(),
      metadata: { userId, product },
    });
  }
  return { revoked: r.rowCount ?? 0 };
}
