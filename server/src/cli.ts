import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.ts";
import { createDb } from "./db/pool.ts";
import { migrate, migrationStatus } from "./db/migrate.ts";
import { createLogger } from "./lib/log.ts";
import { importLessons, publishLesson, readLessonDir } from "./learn/content.ts";
import { grantEntitlement, revokeEntitlement } from "./learn/admin.ts";

/**
 * Admin commands, run with the database login (never from the website):
 *
 *   npm run cli -- migrate
 *   npm run cli -- status
 *   npm run cli -- import [folder]          lessons from content/lessons
 *   npm run cli -- publish <lessonId> <fr|en>
 *   npm run cli -- grant <email> <your name> <reason…>
 *   npm run cli -- revoke <email> <your name> <reason…>
 */

const log = createLogger();
const USAGE = "Commands: migrate · status · import [dir] · publish <id> <fr|en> · grant <email> <name> <reason> · revoke <email> <name> <reason>\n";

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    process.stderr.write(USAGE);
    process.exitCode = 2;
    return;
  }
  const db = createDb(loadConfig().databaseUrl, log, 1);
  try {
    switch (command) {
      case "migrate":
        await migrate(db.pool, log);
        break;
      case "status":
        log.info("migrations", { status: await migrationStatus(db.pool) });
        break;
      case "import": {
        const dir = args[0] ?? fileURLToPath(new URL("../../content/lessons", import.meta.url));
        const lessons = await readLessonDir(dir);
        const outcomes = await db.withOwner((tx) => importLessons(tx, lessons));
        for (const o of outcomes) {
          log.info("lesson", {
            lesson: `${o.id} (${o.locale})`, action: o.action, version: o.version,
            ...(o.founderPassagesPending ? { note: "a passage for Yvana is still to write; it cannot be published yet" } : {}),
          });
        }
        break;
      }
      case "publish": {
        const [id, locale] = args;
        if (!id || (locale !== "fr" && locale !== "en")) throw new Error("Usage: publish <lessonId> <fr|en>");
        await db.withOwner((tx) => publishLesson(tx, id, locale));
        log.info("lesson published", { lesson: id, locale });
        break;
      }
      case "grant": {
        const [email, grantedBy, ...reason] = args;
        if (!email || !grantedBy || reason.length === 0) {
          throw new Error('Usage: grant <email> <your name> <reason…>   e.g. grant a@b.c "Yvana" "Paid by mobile money, ref 123"');
        }
        const r = await db.withOwner((tx) => grantEntitlement(tx, { email, grantedBy, reason: reason.join(" ") }));
        log.info(r.alreadyHad ? "already had access" : "access granted", { email, entitlementId: r.entitlementId });
        break;
      }
      case "revoke": {
        const [email, revokedBy, ...reason] = args;
        if (!email || !revokedBy || reason.length === 0) throw new Error("Usage: revoke <email> <your name> <reason…>");
        const r = await db.withOwner((tx) => revokeEntitlement(tx, { email, revokedBy, reason: reason.join(" ") }));
        log.info("access revoked", { email, revoked: r.revoked });
        break;
      }
      default:
        process.stderr.write(`Unknown command "${command}".\n${USAGE}`);
        process.exitCode = 2;
    }
  } finally {
    await db.close();
  }
}

main().catch((err: unknown) => {
  log.error("command failed", { err: (err as Error).message });
  process.exitCode = 1;
});
