/**
 * Settings, from the environment. Only DATABASE_URL is required.
 *
 *   DATABASE_URL       Postgres connection string (Neon gives you one)
 *   PORT               default 4000 (hosts usually set it)
 *   COOKIE_SECURE      "true" in production (default: true when NODE_ENV=production)
 *   SESSION_TTL_HOURS  default 720 (30 days)
 *   TRUSTED_PROXY_HOPS proxies in front of the server, for rate limiting (default 1 in production)
 *   SITE_DIR           serve the website from this folder too (optional)
 */

export interface Config {
  databaseUrl: string;
  port: number;
  production: boolean;
  cookieSecure: boolean;
  sessionTtlHours: number;
  trustedProxyHops: number;
  siteDir: string | null;
}

export class MissingConfig extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env["NODE_ENV"] === "production";
  const databaseUrl = env["DATABASE_URL"];
  if (!databaseUrl) throw new MissingConfig("DATABASE_URL is not set. Copy .env.example and fill it in.");
  const int = (k: string, d: number) => {
    const v = env[k];
    if (v === undefined || v === "") return d;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new MissingConfig(`${k} must be a whole number.`);
    return n;
  };
  return {
    databaseUrl,
    port: int("PORT", 4000),
    production,
    cookieSecure: env["COOKIE_SECURE"] ? env["COOKIE_SECURE"] === "true" : production,
    sessionTtlHours: int("SESSION_TTL_HOURS", 720),
    trustedProxyHops: int("TRUSTED_PROXY_HOPS", production ? 1 : 0),
    siteDir: env["SITE_DIR"] || null,
  };
}
