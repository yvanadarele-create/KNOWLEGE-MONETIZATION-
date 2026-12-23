# De la direction à la création

*Working title. The final brand name is Yvana's decision.*

A short video course with practical exercises, in French and English, by Affriee Darele Yvana. It takes someone who has ambition but no direction to a first real project they have tested. There are six lessons. The first is free and the other five are the paid programme.

This repository holds everything for the course:

| Folder | What is in it |
|---|---|
| `content/lessons/` | The six lessons, in French and English: a simple, step-by-step lesson for learners, then the video script. Plus a guide to the series |
| `server/` | The backend: accounts, lessons, saved exercises and access to the paid lessons |
| `site/` | The website learners use: plain HTML, CSS and JavaScript, with no build step |
| `docs/planning/` | The strategy, the plan and earlier notes |

## How it works

- **The database decides who sees what.** Every learner request runs as a restricted role (`km_app`) that cannot read passwords, cannot unlock a paid lesson and cannot change or delete anyone's saved work. A paid lesson's text only leaves the database for someone with access. (This guards against a mistake in the server code. It is not a defence against SQL injection, which is prevented by passing every value as a parameter.)
- **Access to the paid lessons** is given in one of two ways. Until payments are connected, the only way is an admin command that records who gave it and why. Nothing sent from a browser can unlock anything.
- **Exercises** are saved every time. The server, never the browser, checks whether an exercise is complete and says what is missing.
- **No lesson can be published while a passage reserved for Yvana's own story is still empty.** The scripts invent no story of hers.

## How a lesson is written

Each lesson file starts with a **simple lesson** (`## Leçon simple` in French, `## Simple lesson` in English). That is what learners read on the site, one step at a time. The video script follows it and is used for filming.

In the simple lesson:

- each `### Heading` starts a new step;
- `::: example Label`, `::: remember Label` and `::: try Label` open a box, and `:::` closes it;
- `::: quiz Label` opens a quick question: the question on the first line, then one answer per line, `- wrong answer | why` or `+ right answer | why`. The reason shows once the learner picks an answer.
- `::: flip Term` opens a card the learner turns over: the term on the front, and the lines inside, its meaning, on the back;
- `::: picture file.svg | what it shows`, closed by `:::`, shows a picture from `site/assets/pictures/`. The description after `|` is required: it is what a screen reader says.

After the steps, each lesson has a deck of flashcards to review. It is made from the lesson itself: every flip card, then every step that has a `remember` box (the step's heading on the front, what to remember on the back).

A spoken summary can go at the top of a lesson: put the file in `site/assets/audio/` and add `audio: file-name.mp3` to the lesson's front matter. Add that line only after Yvana has listened to the file: the page tells learners she has.

Lessons open in order. The first lesson of a course is open to everyone. Each next one opens once the learner's exercise for every earlier lesson of that course meets its checks. The database enforces this, like paid access, so the page cannot skip it.

Every example made up for teaching says so ("Exemple imaginé", "Imagined example"). The places kept for Yvana's own stories stay in the simple lesson too, so a lesson cannot be published until they are written: the import refuses a simple lesson that leaves one out.

## Search engines (SEO)

The public pages are plain HTML, written by `npm run build:pages` from `seo.config.json` and the lesson files: the home page (`/`, `/fr/`), the course list (`/courses/`, `/fr/cours/`) and one page per course. Each has its own title, description, canonical address, English/French links, social-card tags and Schema.org data (Organization, Person, WebSite, BreadcrumbList). `sitemap.xml` and `robots.txt` are written with them. The tests fail if the pages in `site/` are out of date, so run `npm run build:pages` after changing the settings or a lesson.

The learning area (accounts, lessons, exercises, progress) is the app at `/learn/`. It is marked `noindex` and blocked in `robots.txt`, so it stays out of search results.

In `seo.config.json`:

- `siteUrl`: the site's address. Change it when the course has its own domain, then rebuild the pages.
- `verification.google` / `verification.bing`: the codes Google Search Console and Bing Webmaster Tools give you to prove you own the site. They go in the home page's head.
- `courses[].published`: set to `true` once a course can really be taken. Only then does its page carry Schema.org `Course` data.

Nothing here can promise a ranking or a date for indexing; that is up to the search engines.

## Run it on your computer

You need Node.js 22.18 or newer and a PostgreSQL database. The free Neon plan works.

```powershell
npm install
copy .env.example .env    # then put your database address in .env
npm run cli -- migrate
npm run cli -- import     # loads the scripts as draft lessons
npm start                 # http://localhost:4000
```

`npm start` reads `.env` only if your shell loads it. The simplest way is to set `DATABASE_URL` in the terminal before you run it.

## Admin commands

| Command | What it does |
|---|---|
| `npm run cli -- import` | Loads or updates the lessons from `content/lessons`. An edit adds a new version, and work already saved keeps pointing at the text the learner read. |
| `npm run cli -- publish dtc-01 fr` | Publishes one lesson in one language. This is refused while a passage for Yvana is still empty. |
| `npm run cli -- grant person@mail.com "Yvana" "Paid by mobile money, ref 123"` | Gives someone the paid programme. The reason is kept with the grant. |
| `npm run cli -- revoke person@mail.com "Yvana" "Refunded"` | Takes access away. |

## Put it online for free

1. **Database: Neon.** Create a project and copy its connection string.
2. **Backend and website: Render.** Choose *New → Blueprint* and pick this repository, which `render.yaml` describes. When Render asks, paste the Neon string as `DATABASE_URL`. The free service sleeps after 15 minutes without visitors, and the first visitor after that waits about a minute.
3. **Optional: website on Vercel.** `vercel.json` serves `site/` and forwards `/v1/*` to the Render service. Put your Render address in it first. Vercel's free plan is for **non-commercial use only**, so once the course is sold, use Render alone (it serves the site too) or move to Vercel Pro.

On each start the server applies any new database migrations. Before changing the database of a live course, take a backup from the Neon dashboard.

## Tests

```powershell
npm test
```

The unit and site tests always run. The access-rule tests need a **throwaway** database, because they write to it:

```powershell
$env:TEST_DATABASE_URL = "postgres://…/a_throwaway_db"; npm test
```

## Not built yet

- Payments. The provider is still to choose, and whether it accepts a business in Côte d'Ivoire must be checked first.
- Video hosting. Until then each lesson page says the video is not online yet.
- Email verification and password reset.
- Certificates. These will be issued by Harmony Verify's certificate engine, which is a separate project.
- Yvana's own stories in each script. Lessons stay unpublishable until they are written.
