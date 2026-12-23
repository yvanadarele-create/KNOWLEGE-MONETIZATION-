/**
 * Writes the public, indexable pages of the site as plain HTML, from
 * seo.config.json and the lesson files:
 *
 *   /                      home (English)       /fr/                  home (French)
 *   /courses/              the courses          /fr/cours/            les cours
 *   /courses/<slug>/       one course           /fr/cours/<slug>/     un cours
 *   /404.html, /sitemap.xml, /robots.txt
 *
 * The learning area (sign-in, lessons, exercises, progress) is the app at
 * /learn/, kept out of search indexes. Run after changing the settings or the
 * lessons:  npm run build:pages   (the tests fail when the pages are stale).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readLessonDir, type ParsedLesson } from "../server/src/learn/content.ts";

type Locale = "en" | "fr";
type Course = {
  series: string;
  published: boolean;
  slug: Record<Locale, string>;
  /** What this course is about. Without them, the first course's wording. */
  description?: Record<Locale, string>;
  lead?: Record<Locale, string>;
};
const descOf = (c: Course, l: Locale) => c.description?.[l] ?? T[l].courseDesc;
const leadOf = (c: Course, l: Locale) => c.lead?.[l] ?? T[l].courseLead;
type Config = {
  siteUrl: string;
  brand: string;
  founder: string;
  verification: { google: string; bing: string };
  courses: Course[];
};

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Markdown-ish *italic* and **bold** from the lesson files, after escaping.
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
const plain = (s: string) => s.replace(/\*+/g, "");
// JSON inside <script>: "</" can never close the element.
const ld = (data: unknown) => JSON.stringify(data, null, 2).replace(/<\//g, "<\\/");

const T = {
  en: {
    lang: "en", other: "fr", otherName: "Français", otherLabel: "Lire en français",
    skip: "Skip to content", courses: "Courses", signIn: "Sign in", home: "Home",
    footer: (b: string, f: string) => `${b}. Created by ${f}. Short lessons and written exercises: no promise of income, and no degree.`,
    homeTitle: "Founder Academy | Learn Entrepreneurship, Build Businesses",
    homeDesc: "Learn how to identify business opportunities, validate ideas, build products and grow companies. Practical entrepreneurship education, short lessons and guided exercises.",
    h1: "Learn How to Build a Business.",
    h2: "Practical Knowledge. Real Exercises. Your Entrepreneurial Journey.",
    homeLead: "Founder Academy teaches entrepreneurship in short, plain lessons. Each step comes with an everyday example and a quick question, and each lesson ends with a written exercise you keep in your account.",
    howTitle: "How it works",
    how: [
      ["Short steps", "One idea at a time, in simple words, with an example from daily life."],
      ["Quick questions", "Check you understood before moving on. The answer explains why."],
      ["Your own work", "Each lesson ends with an exercise about your life and your project, saved as you go."],
    ],
    firstCourse: "The first course",
    byline: (f: string) => `Created by ${f}`,
    coursesTitle: (b: string) => `Courses | ${b}`,
    coursesDesc: "Short, practical entrepreneurship courses from Founder Academy, with guided exercises. In English and French.",
    coursesH1: "Courses",
    coursesLead: "Each course is a short path of lessons. Every lesson builds on the exercise before it.",
    lessonsCount: (n: number) => `${n} short lessons`,
    seeCourse: "See the course",
    courseTitle: (name: string, b: string) => `${name}: a short entrepreneurship course | ${b}`,
    courseDesc: "Six short lessons: decide who you want to become, see what you already have, find real problems, turn an idea into a solution, choose one project and test it with real people.",
    courseLead: "Six short lessons that take you from a personal direction to a first project tested with real people. Each lesson ends with a written exercise you do for yourself.",
    preparing: "This course is being prepared. The lessons will open here once they are ready, and the first one will be free.",
    learnTitle: "What you will learn",
    lessonN: (n: number) => `Lesson ${n}`,
    free: "free",
    notTitle: "What this course is not",
    not: "It does not promise income or success, and it is not a degree. It gives you a way of thinking and exercises to apply it to your own project.",
    open: "Open the learning area",
    notFoundTitle: (b: string) => `Page not found | ${b}`,
    notFound: "This page does not exist.",
    backHome: "Back to the home page",
  },
  fr: {
    lang: "fr", other: "en", otherName: "English", otherLabel: "Read in English",
    skip: "Aller au contenu", courses: "Cours", signIn: "Se connecter", home: "Accueil",
    footer: (b: string, f: string) => `${b}. Créé par ${f}. Des leçons courtes et des exercices écrits : aucune promesse de revenu, et aucun diplôme.`,
    homeTitle: "Founder Academy | Apprendre l'entrepreneuriat, construire un business",
    homeDesc: "Apprends à repérer des opportunités, valider une idée, construire un produit et faire grandir une entreprise. Un apprentissage pratique, des leçons courtes et des exercices guidés.",
    h1: "Apprends à construire un business.",
    h2: "Des connaissances pratiques. De vrais exercices. Ton parcours d'entrepreneur.",
    homeLead: "Founder Academy enseigne l'entrepreneuriat en leçons courtes et simples. Chaque étape a un exemple de la vie de tous les jours et une petite question, et chaque leçon se termine par un exercice écrit que tu gardes dans ton compte.",
    howTitle: "Comment ça marche",
    how: [
      ["Des étapes courtes", "Une idée à la fois, en mots simples, avec un exemple de la vie de tous les jours."],
      ["Des petites questions", "Vérifie que tu as compris avant de continuer. La réponse explique pourquoi."],
      ["Ton propre travail", "Chaque leçon se termine par un exercice sur ta vie et ton projet, enregistré au fur et à mesure."],
    ],
    firstCourse: "Le premier cours",
    byline: (f: string) => `Créé par ${f}`,
    coursesTitle: (b: string) => `Les cours | ${b}`,
    coursesDesc: "Des cours d'entrepreneuriat courts et pratiques, avec des exercices guidés. En français et en anglais.",
    coursesH1: "Les cours",
    coursesLead: "Chaque cours est un parcours de leçons courtes. Chaque leçon s'appuie sur l'exercice d'avant.",
    lessonsCount: (n: number) => `${n} leçons courtes`,
    seeCourse: "Voir le cours",
    courseTitle: (name: string, b: string) => `${name} : un cours court d'entrepreneuriat | ${b}`,
    courseDesc: "Six leçons courtes : décider qui tu veux devenir, voir ce que tu as déjà, trouver de vrais problèmes, passer d'une idée à une solution, choisir un projet et le tester avec de vraies personnes.",
    courseLead: "Six leçons courtes pour passer d'une direction personnelle à un premier projet testé avec de vraies personnes. Chaque leçon se termine par un exercice écrit que tu fais pour toi.",
    preparing: "Ce cours est en préparation. Les leçons ouvriront ici dès qu'elles seront prêtes, et la première sera gratuite.",
    learnTitle: "Ce que tu vas apprendre",
    lessonN: (n: number) => `Leçon ${n}`,
    free: "gratuite",
    notTitle: "Ce que ce cours n'est pas",
    not: "Il ne promet ni revenu ni réussite, et ce n'est pas un diplôme. Il te donne une façon de réfléchir, et des exercices pour l'appliquer à ton propre projet.",
    open: "Ouvrir l'espace d'apprentissage",
    notFoundTitle: (b: string) => `Page introuvable | ${b}`,
    notFound: "Cette page n'existe pas.",
    backHome: "Retour à l'accueil",
  },
} as const;

const paths = {
  home: (l: Locale) => (l === "en" ? "/" : "/fr/"),
  courses: (l: Locale) => (l === "en" ? "/courses/" : "/fr/cours/"),
  course: (l: Locale, c: Course) => `${paths.courses(l)}${c.slug[l]}/`,
  learn: (l: Locale) => `/learn/?lang=${l}`,
};

type Page = {
  path: string;
  locale: Locale;
  alternate: string; // the same page in the other language
  title: string;
  description: string;
  body: string;
  graph: unknown[];
  index: boolean;
  scripts?: string[];
};

function render(cfg: Config, p: Page): string {
  const t = T[p.locale];
  const url = cfg.siteUrl + p.path;
  const en = p.locale === "en" ? p.path : p.alternate;
  const fr = p.locale === "fr" ? p.path : p.alternate;
  const verify = [
    cfg.verification.google && `  <meta name="google-site-verification" content="${esc(cfg.verification.google)}">`,
    cfg.verification.bing && `  <meta name="msvalidate.01" content="${esc(cfg.verification.bing)}">`,
  ].filter(Boolean);
  const head = [
    `<!DOCTYPE html>`,
    `<html lang="${t.lang}">`,
    `<head>`,
    `  <meta charset="utf-8">`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1">`,
    `  <title>${esc(p.title)}</title>`,
    `  <meta name="description" content="${esc(p.description)}">`,
    p.index ? `  <link rel="canonical" href="${esc(url)}">` : `  <meta name="robots" content="noindex">`,
    ...(p.index
      ? [
          `  <link rel="alternate" hreflang="en" href="${esc(cfg.siteUrl + en)}">`,
          `  <link rel="alternate" hreflang="fr" href="${esc(cfg.siteUrl + fr)}">`,
          `  <link rel="alternate" hreflang="x-default" href="${esc(cfg.siteUrl + en)}">`,
        ]
      : []),
    ...(p.locale === "en" && p.path === "/" ? verify : []),
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:site_name" content="${esc(cfg.brand)}">`,
    `  <meta property="og:title" content="${esc(p.title)}">`,
    `  <meta property="og:description" content="${esc(p.description)}">`,
    `  <meta property="og:url" content="${esc(url)}">`,
    `  <meta property="og:locale" content="${p.locale === "en" ? "en_US" : "fr_FR"}">`,
    `  <meta name="twitter:card" content="summary">`,
    `  <meta name="twitter:title" content="${esc(p.title)}">`,
    `  <meta name="twitter:description" content="${esc(p.description)}">`,
    `  <link rel="preload" href="/assets/fonts/inter-var-latin.woff2" as="font" type="font/woff2" crossorigin>`,
    `  <link rel="stylesheet" href="/assets/css/learn.css">`,
    ...(p.scripts ?? []).map((s) => `  <script type="module" src="${s}"></script>`),
    ...(p.graph.length
      ? [`  <script type="application/ld+json">`, ld({ "@context": "https://schema.org", "@graph": p.graph }), `  </script>`]
      : []),
    `</head>`,
  ];
  const top = `<body class="public">
  <a class="skip" href="#main">${esc(t.skip)}</a>
  <header class="top">
    <a class="brand" href="${paths.home(p.locale)}">${esc(cfg.brand)}</a>
    <nav aria-label="${p.locale === "en" ? "Main" : "Principale"}"><ul id="nav">
      <li><a href="${paths.courses(p.locale)}">${esc(t.courses)}</a></li>
      <li><a href="${paths.learn(p.locale)}#/signin">${esc(t.signIn)}</a></li>
      <li><a href="${p.alternate}" hreflang="${t.other}" lang="${t.other}" aria-label="${esc(t.otherLabel)}">${esc(t.otherName)}</a></li>
    </ul></nav>
  </header>
  <main id="main" tabindex="-1">
${p.body}
  </main>
  <footer><p class="foot">${esc(t.footer(cfg.brand, cfg.founder))}</p></footer>
</body>
</html>
`;
  return head.join("\n") + "\n" + top;
}

function crumbs(cfg: Config, l: Locale, items: [string, string][]) {
  const t = T[l];
  const all: [string, string][] = [[t.home, paths.home(l)], ...items];
  const html = `    <nav class="crumbs" aria-label="${l === "en" ? "Breadcrumb" : "Fil d'Ariane"}"><ol>${all
    .map(([name, path], i) => (i === all.length - 1 ? `<li><span aria-current="page">${esc(name)}</span></li>` : `<li><a href="${path}">${esc(name)}</a></li>`))
    .join("")}</ol></nav>`;
  const data = {
    "@type": "BreadcrumbList",
    itemListElement: all.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: cfg.siteUrl + path })),
  };
  return { html, data };
}

function pages(cfg: Config, lessons: ParsedLesson[]): Page[] {
  const out: Page[] = [];
  const orgId = `${cfg.siteUrl}/#organization`;
  const personId = `${cfg.siteUrl}/#founder`;
  const series = (c: Course, l: Locale) =>
    lessons.filter((x) => x.id.startsWith(`${c.series}-`) && x.locale === l).sort((a, b) => a.position - b.position);

  for (const l of ["en", "fr"] as Locale[]) {
    const t = T[l];
    const o: Locale = l === "en" ? "fr" : "en";

    // Home
    const cards = cfg.courses
      .map((c) => {
        const ls = series(c, l);
        const name = ls[0]?.series ?? c.series;
        return `      <article class="card">
        <h3><a href="${paths.course(l, c)}">${esc(name)}</a></h3>
        <p>${esc(leadOf(c, l))}</p>
        <p class="hint">${esc(t.lessonsCount(ls.length))}</p>
        <p><a class="primary" href="${paths.course(l, c)}">${esc(t.seeCourse)}</a></p>
      </article>`;
      })
      .join("\n");
    out.push({
      path: paths.home(l),
      locale: l,
      alternate: paths.home(o),
      title: t.homeTitle,
      description: t.homeDesc,
      index: true,
      scripts: ["/assets/js/site.js"],
      graph: [
        { "@type": "Organization", "@id": orgId, name: cfg.brand, url: `${cfg.siteUrl}/`, founder: { "@id": personId } },
        { "@type": "Person", "@id": personId, name: cfg.founder, url: `${cfg.siteUrl}/` },
        { "@type": "WebSite", "@id": `${cfg.siteUrl}/#website`, name: cfg.brand, url: `${cfg.siteUrl}/`, inLanguage: ["en", "fr"], publisher: { "@id": orgId } },
      ],
      body: `    <section class="hero">
      <h1>${esc(t.h1)}</h1>
      <h2 class="hero-sub">${esc(t.h2)}</h2>
      <p class="lead">${esc(t.homeLead)}</p>
      <p class="hint">${esc(t.byline(cfg.founder))}</p>
    </section>
    <section aria-labelledby="how">
      <h2 id="how">${esc(t.howTitle)}</h2>
      <ul class="how">
${t.how.map(([a, b]) => `        <li><strong>${esc(a)}.</strong> ${esc(b)}</li>`).join("\n")}
      </ul>
    </section>
    <section aria-labelledby="first">
      <h2 id="first">${esc(t.firstCourse)}</h2>
${cards}
    </section>`,
    });

    // Courses
    const bc = crumbs(cfg, l, [[t.coursesH1, paths.courses(l)]]);
    out.push({
      path: paths.courses(l),
      locale: l,
      alternate: paths.courses(o),
      title: t.coursesTitle(cfg.brand),
      description: t.coursesDesc,
      index: true,
      graph: [bc.data],
      body: `${bc.html}
    <h1>${esc(t.coursesH1)}</h1>
    <p class="lead">${esc(t.coursesLead)}</p>
${cards}`,
    });

    // One page per course
    for (const c of cfg.courses) {
      const ls = series(c, l);
      const name = ls[0]?.series ?? c.series;
      const b = crumbs(cfg, l, [[t.coursesH1, paths.courses(l)], [name, paths.course(l, c)]]);
      const graph: unknown[] = [b.data];
      // Course structured data only once the course can actually be taken.
      if (c.published) {
        graph.push({
          "@type": "Course",
          name,
          description: descOf(c, l),
          inLanguage: l,
          url: cfg.siteUrl + paths.course(l, c),
          provider: { "@type": "Organization", name: cfg.brand, url: `${cfg.siteUrl}/` },
        });
      }
      out.push({
        path: paths.course(l, c),
        locale: l,
        alternate: paths.course(o, c),
        title: t.courseTitle(name, cfg.brand),
        description: descOf(c, l),
        index: true,
        graph,
        body: `${b.html}
    <h1>${esc(name)}</h1>
    <p class="lead">${esc(leadOf(c, l))}</p>
${c.published ? "" : `    <p class="notice">${esc(t.preparing)}</p>\n`}    <h2>${esc(t.learnTitle)}</h2>
    <ol class="syllabus">
${ls
  .map(
    (x) => `      <li><p class="syllabus-n">${esc(t.lessonN(x.position))}${x.access === "free" ? ` <span class="tag">${esc(t.free)}</span>` : ""}</p>
        <h3>${esc(x.title)}</h3>
        <p>${inline(x.centralQuestion)}</p></li>`,
  )
  .join("\n")}
    </ol>
    <h2>${esc(t.notTitle)}</h2>
    <p>${esc(t.not)}</p>
    <p class="actions"><a class="primary" href="${paths.learn(l)}#/">${esc(t.open)}</a></p>`,
      });
    }
  }

  const t = T.en;
  out.push({
    path: "/404.html",
    locale: "en",
    alternate: "/fr/",
    title: t.notFoundTitle(cfg.brand),
    description: t.notFound,
    index: false,
    graph: [],
    body: `    <h1>${esc(t.notFound)}</h1>
    <p><a href="/">${esc(t.backHome)}</a> · <a href="/fr/">${esc(T.fr.backHome)}</a></p>`,
  });
  return out;
}

export async function buildPages(root = ROOT): Promise<Map<string, string>> {
  const cfg = JSON.parse(await readFile(join(root, "seo.config.json"), "utf8")) as Config;
  if (!/^https:\/\/[^/]+$/.test(cfg.siteUrl)) throw new Error("seo.config.json: siteUrl must be https://host, with no trailing slash");
  const lessons = await readLessonDir(join(root, "content", "lessons"));
  const files = new Map<string, string>();
  const list = pages(cfg, lessons);
  for (const p of list) files.set(p.path.endsWith("/") ? `${p.path}index.html` : p.path, render(cfg, p));

  const indexed = list.filter((p) => p.index);
  files.set(
    "/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${indexed
  .map((p) => {
    const en = p.locale === "en" ? p.path : p.alternate;
    const fr = p.locale === "fr" ? p.path : p.alternate;
    return `  <url>
    <loc>${esc(cfg.siteUrl + p.path)}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${esc(cfg.siteUrl + en)}"/>
    <xhtml:link rel="alternate" hreflang="fr" href="${esc(cfg.siteUrl + fr)}"/>
  </url>`;
  })
  .join("\n")}
</urlset>
`,
  );
  files.set(
    "/robots.txt",
    `# Public pages are open to search engines. The learning area (accounts,
# lessons, exercises, progress) and the API are not.
User-agent: *
Disallow: /learn/
Disallow: /v1/

Sitemap: ${cfg.siteUrl}/sitemap.xml
`,
  );
  return files;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/").replace(/^\//, "")}` || process.argv[1]?.endsWith("build-pages.ts")) {
  const files = await buildPages();
  for (const [path, body] of files) {
    const target = join(ROOT, "site", path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }
  console.log(`wrote ${files.size} files`);
}
