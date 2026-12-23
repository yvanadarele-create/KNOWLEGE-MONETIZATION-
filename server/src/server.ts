import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { Config } from "./config.ts";
import type { Db } from "./db/pool.ts";
import type { Logger } from "./lib/log.ts";
import { ApiError, NotFound } from "./lib/errors.ts";
import { createRateLimiter } from "./http/rate-limit.ts";
import { sendError } from "./http/respond.ts";
import { Router, readJsonBody, type Method, type RequestContext } from "./http/router.ts";
import { authenticate, registerRoutes } from "./http/routes.ts";
import { createStaticHandler } from "./http/static.ts";

// Ten account attempts a minute per address: enough for a person who
// mistypes, a wall for anyone guessing passwords. Tests that create many
// accounts pass their own.
export function buildServer(
  config: Config, db: Db, log: Logger,
  limiter = createRateLimiter({ max: 10, windowMs: 60_000 }),
): Server {
  const router = new Router();
  registerRoutes(router, { config, db, log, limiter });
  const site = config.siteDir ? createStaticHandler(config.siteDir) : null;

  return createServer(async (req, res) => {
    const requestId = randomUUID();
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/v1/")) {
      if (site) return void site(req, res);
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
      return;
    }
    try {
      const method = (req.method ?? "GET").toUpperCase() as Method;
      const match = router.match(method, url.pathname);
      if (!match) throw new NotFound("No route matches this path.");
      if ("allowed" in match) throw new ApiError(405, "method_not_allowed", `Use ${match.allowed.join(" or ")}.`);
      const ctx: RequestContext = {
        req, res, requestId, method, path: url.pathname, params: match.params, query: url.searchParams,
        principal: (await authenticate(db, req)) ?? undefined,
        body: async (parse) => parse(await readJsonBody(req)),
      };
      await match.handler(ctx);
    } catch (err) {
      sendError(res, err, requestId, log);
    }
  });
}
