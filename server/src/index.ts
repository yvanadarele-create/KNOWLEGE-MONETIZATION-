import { loadConfig, MissingConfig } from "./config.ts";
import { createDb } from "./db/pool.ts";
import { migrate } from "./db/migrate.ts";
import { createLogger } from "./lib/log.ts";
import { buildServer } from "./server.ts";

/** Starts the course: applies pending migrations, then listens. */
const log = createLogger();

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config.databaseUrl, log);
  await migrate(db.pool, log);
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
