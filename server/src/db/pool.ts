import pg from "pg";
import type { Logger } from "../lib/log.ts";

/**
 * The database, with two ways in.
 *
 *   withOwner   the server's own work: accounts, sign-in, sessions, the
 *               admin commands. Runs as the login role.
 *   asReader    everything a learner (or a visitor) asks for. Switches to
 *               km_app for the transaction and names the person, so row
 *               security decides what they may read and write.
 */

export interface Queryable {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]): Promise<pg.QueryResult<R>>;
}

export interface Db {
  readonly pool: pg.Pool;
  withOwner<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** userId null: a visitor; only free published content is readable. */
  asReader<T>(userId: string | null, fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function needsTls(url: string): boolean {
  try {
    const u = new URL(url);
    const mode = u.searchParams.get("sslmode");
    if (mode === "disable") return false;
    return mode !== null || !["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  } catch {
    return false;
  }
}

export function createDb(url: string, log: Logger, max = 5): Db {
  const pool = new pg.Pool({
    connectionString: url,
    max,
    // Hosted databases (Neon and the like) require TLS.
    ssl: needsTls(url) ? { rejectUnauthorized: true } : undefined,
    idleTimeoutMillis: 30_000,
  });
  pool.on("error", (err) => log.error("idle database client failed", { err: err.message }));

  async function tx<T>(setup: (c: pg.PoolClient) => Promise<void>, fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await setup(client);
      const out = await fn(client);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    pool,
    withOwner: (fn) => tx(async () => undefined, fn),
    asReader: (userId, fn) =>
      tx(async (c) => {
        if (userId !== null && !UUID.test(userId)) throw new Error("asReader: not a user id");
        await c.query("SET LOCAL ROLE km_app");
        await c.query("SELECT set_config('km.user_id', $1, true)", [userId ?? ""]);
      }, fn),
    close: () => pool.end(),
  };
}
