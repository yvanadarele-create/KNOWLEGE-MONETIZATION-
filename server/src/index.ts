import { fileURLToPath } from "node:url";
import { loadConfig, MissingConfig } from "./config.ts";
import { createDb } from "./db/pool.ts";
import { migrate } from "./db/migrate.ts";
import { createLogger } from "./lib/log.ts";
import { syncLessons } from "./learn/content.ts";
import { buildServer } from "./server.ts";

/** Starts the course: applies pending migrations, brings the lessons in line
 *  with content/lessons, then listens. */
const log = createLogger();

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config.databaseUrl, log);
  await migrate(db.pool, log);
  // A lesson file that cannot be read must not take the whole site down: the
  // lessons already in the database keep being served, and the log says why.
  try {
    const dir = process.env["LESSONS_DIR"] ?? fileURLToPath(new URL("../../content/lessons", import.meta.url));
    log.info("lessons synced", await syncLessons(db, dir));
  } catch (err) {
    log.error("lessons not synced", { err: (err as Error).message });
  }
  const server = buildServer(config, db, log);
  server.listen(config.port, () => log.info("listening", { port: config.port, site: config.siteDir ?? "not served here" }));
  const stop = () => server.close(() => void db.close().then(() => process.exit(0)));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((err: unknown) => {
  if (err instanceof MissingConfig) process.stderr.write(`${err.message}\n`);
  else log.error("could not start", { err: (err as Error).message });
  process.exit(1);
});
