import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { buildPages } from "../scripts/build-pages.ts";
import { createStaticHandler } from "../server/src/http/static.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const files = await buildPages(ROOT);
const config = JSON.parse(await readFile(join(ROOT, "seo.config.json"), "utf8"));
const pages = [...files].filter(([p]) => p.endsWith(".html") && p !== "/404.html");

test("the pages in site/ are the ones the generator writes (run npm run build:pages)", async () => {
  for (const [path, body] of files) {
    assert.equal(await readFile(join(ROOT, "site", path), "utf8"), body, `${path} is stale`);
  }
});

test("every public page has one H1, its own title and description, a canonical address and language links", () => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const [path, html] of pages) {
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, `${path}: one h1`);
    const title = /<title>([^<]+)<\/title>/.exec(html)?.[1];
    const desc = /<meta name="description" content="([^"]+)">/.exec(html)?.[1];
    assert.ok(title && !titles.has(title), `${path}: unique title`);
    assert.ok(desc && !descriptions.has(desc), `${path}: unique description`);
    titles.add(title);
    descriptions.add(desc);
    const canonical = path.replace(/index\.html$/, "");
    assert.ok(html.includes(`<link rel="canonical" href="${config.siteUrl}${canonical}">`), `${path}: canonical`);
    assert.ok(html.includes('hreflang="en"') && html.includes('hreflang="fr"'), `${path}: language links`);
    assert.ok(html.includes('property="og:title"') && html.includes('name="twitter:card"'), `${path}: social cards`);
    assert.ok(!/noindex/.test(html), `${path}: indexable`);
  }
});

test("structured data parses, names the founder, and claims no course, rating or accreditation that does not exist", () => {
  for (const [path, html] of pages) {
    const block = /<script type="application\/ld\+json">\n([\s\S]*?)\n  <\/script>/.exec(html)?.[1];
    assert.ok(block, `${path}: structured data`);
    const data = JSON.parse(block);
    const types = data["@graph"].map((n: { "@type": string }) => n["@type"]);
    if (path === "/index.html" || path === "/fr/index.html") assert.deepEqual(types, ["Organization", "Person", "WebSite"]);
    else assert.ok(types.includes("BreadcrumbList"), `${path}: breadcrumbs`);
    // A course is described as one only on its own page, and only once it can be taken.
    for (const c of config.courses) {
      const own = path.includes(`/${c.slug.en}/`) || path.includes(`/${c.slug.fr}/`);
      if (own && !c.published) assert.ok(!types.includes("Course"), `${path}: no Course while unpublished`);
    }
    assert.ok(!/aggregateRating|review|accredit|hasCredential/i.test(block), `${path}: no ratings or credentials`);
  }
  assert.ok(files.get("/index.html")!.includes(config.founder));
});

test("the sitemap lists the public pages, robots.txt keeps the learning area and the API out", () => {
  const sitemap = files.get("/sitemap.xml")!;
  assert.equal(sitemap.match(/<loc>/g)?.length, pages.length);
  assert.ok(!sitemap.includes("/learn"));
  const robots = files.get("/robots.txt")!;
  assert.match(robots, /^Disallow: \/learn\/$/m);
  assert.match(robots, /^Disallow: \/v1\/$/m);
  assert.ok(robots.includes(`Sitemap: ${config.siteUrl}/sitemap.xml`));
});

test("the server: public pages indexable, the learning area noindex, unknown paths a real 404", async () => {
  const serve = createStaticHandler(join(ROOT, "site"));
  const server = createServer((req, res) => void serve(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  const get = (p: string) => fetch(`http://127.0.0.1:${port}${p}`);
  try {
    const home = await get("/");
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-robots-tag"), null);
    assert.match(await home.text(), /Learn How to Build a Business\./);
    const learn = await get("/learn/");
    assert.equal(learn.headers.get("x-robots-tag"), "noindex");
    assert.match(await learn.text(), /noindex/);
    const deep = await get("/learn/anything");
    assert.equal(deep.status, 200);
    assert.equal(deep.headers.get("x-robots-tag"), "noindex");
    const missing = await get("/no-such-page");
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("x-robots-tag"), "noindex");
  } finally {
    server.close();
  }
});
