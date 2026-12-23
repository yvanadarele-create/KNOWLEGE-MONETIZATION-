import { api, ApiError } from "./api.js";
import { getLocale, setLocale, t } from "./i18n.js";
import { buildExercise, el } from "./exercise.js";
import { flashcards, objectiveHtml, renderScript, reportLabel } from "./lib.js";

/**
 * The site: a hash router and one function per page.
 *
 *   #/             the path and how access works
 *   #/lesson/:id   a lesson: video, text, exercise
 *   #/progress     the learner's progress
 *   #/signup       create an account
 *   #/signin       sign in
 */

const main = document.getElementById("main");
const CONTACT = document.querySelector('meta[name="learn-contact"]')?.content.trim() || null;

let me; // undefined: not asked yet; null: signed out
const learner = () => me;

function errorText(err) {
  if (!(err instanceof ApiError)) return t("errorGeneric");
  if (err.code === "offline" || err.status === 502) return t("errorOffline");
  if (err.status === 429) return t("errorTooMany");
  return t("errorGeneric");
}

function failure(err) {
  return el("p", { class: "notice error", role: "alert" }, errorText(err));
}

function setTitle(part) {
  document.title = part ? `${part} | Founder Academy` : `${t("seriesTitle")} | Founder Academy`;
}

/* ------------------------------------------------------------- chrome -- */

function renderChrome() {
  document.documentElement.lang = getLocale();
  document.querySelector(".skip").textContent = t("skip");
  document.querySelector(".foot").textContent = t("footer");

  const nav = document.getElementById("nav");
  const items = [el("a", { href: "#/" }, t("navLessons"))];
  if (learner()) {
    items.push(el("a", { href: "#/progress" }, t("navProgress")));
    items.push(el("button", { type: "button", class: "link", onclick: signOut }, t("navSignOut")));
  } else if (me) {
    items.push(el("button", { type: "button", class: "link", onclick: signOut }, t("navSignOut")));
  } else {
    items.push(el("a", { href: "#/signin" }, t("navSignIn")));
  }
  items.push(el("button", {
    type: "button", class: "link lang", lang: getLocale() === "fr" ? "en" : "fr", "aria-label": t("langSwitchLabel"),
    onclick: () => { setLocale(getLocale() === "fr" ? "en" : "fr"); route(); },
  }, t("langSwitch")));
  nav.replaceChildren(...items.map((i) => el("li", {}, i)));

  const here = location.hash || "#/";
  for (const a of nav.querySelectorAll("a")) {
    if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page");
  }
}

async function signOut() {
  try { await api.signOut(); } catch { /* the cookie is cleared either way */ }
  me = null;
  location.hash = "#/";
  route();
}

/* --------------------------------------------------------------- home -- */

/** One list per course, in the order the lessons arrive (grouped by course). */
function coursePaths(lessons) {
  const groups = new Map();
  for (const l of lessons) {
    const key = l.series ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  if (groups.size === 1) return pathList(lessons);
  const wrap = el("div", { class: "courses" });
  for (const [series, ls] of groups) wrap.append(el("h3", { class: "course-title" }, series), pathList(ls));
  return wrap;
}

function pathList(lessons) {
  const ol = el("ol", { class: "path" });
  for (const l of lessons) {
    const state = l.completed ? "done" : l.unlocked ? "open" : "locked";
    ol.append(el("li", { class: `stop ${state}` },
      el("a", { href: `#/lesson/${l.id}`, class: "stop-link" },
        el("span", { class: "stop-title" }, l.title),
        el("span", { class: "stop-question" }, l.centralQuestion),
        el("span", { class: "stop-meta" },
          [l.completed ? t("done") : l.access === "free" ? t("free") : l.unlocked ? t("paid") : t("locked"), l.duration]
            .filter(Boolean).join(", ")),
      )));
  }
  return ol;
}

async function home() {
  setTitle(null);
  let catalogue;
  try {
    catalogue = await api.lessons(getLocale());
  } catch (err) {
    main.replaceChildren(failure(err));
    return;
  }
  const lessons = catalogue.lessons;
  const first = lessons[0];
  const next = lessons.find((l) => l.unlocked && !l.completed);
  const started = learner() && lessons.some((l) => l.completed);

  const hero = el("section", { class: "hero" },
    el("h1", {}, t("heroQuestion")),
    el("p", { class: "lead" }, t("heroLead")),
    first
      ? el("p", {}, el("a", { class: "primary", href: `#/lesson/${(started && next ? next : first).id}` },
          started && next ? t("heroContinue") : t("heroStart")))
      : null,
  );

  const path = el("section", { class: "path-section", "aria-labelledby": "path-title" },
    el("h2", { id: "path-title" }, t("pathTitle")),
    el("p", {}, t("pathIntro")),
    lessons.length ? coursePaths(lessons) : el("p", { class: "notice" }, t("pathEmpty")),
  );

  const honest = el("section", { class: "honest", "aria-labelledby": "honest-title" },
    el("h2", { id: "honest-title" }, t("honestTitle")),
    el("ul", {}, t("honest").map((s) => el("li", {}, s))),
  );

  const access = el("section", { class: "access", "aria-labelledby": "access-title" },
    el("h2", { id: "access-title" }, t("accessTitle")),
    el("p", {}, t("accessFree")),
    lessons.some((l) => l.access === "paid") ? el("p", {}, t("accessPaid")) : null,
    CONTACT ? el("p", {}, el("a", { href: CONTACT, rel: "noopener" }, t("accessContact"))) : null,
  );

  main.replaceChildren(hero, path, honest, access);
}

/* ------------------------------------------------------------- lesson -- */

function video(url) {
  if (!url) return el("p", { class: "notice" }, t("videoMissing"));
  if (/\.(mp4|webm)(\?|$)/i.test(url)) {
    return el("video", { class: "video", src: url, controls: true, preload: "metadata" });
  }
  return el("p", {}, el("a", { href: url, rel: "noopener", target: "_blank" }, t("videoLink")));
}

/** The spoken summary, when the founder has added one for this lesson. */
function listen(url) {
  return el("section", { class: "listen", "aria-labelledby": "listen-title" },
    el("h2", { id: "listen-title" }, t("listenTitle")),
    el("p", { class: "hint" }, t("listenLead")),
    el("audio", { src: url, controls: true, preload: "none" }));
}

/**
 * Flashcards to review the lesson: one card at a time, turned over with a
 * button. "Again" sends the card to the end of the deck, "I knew it" takes
 * it out. Nothing is saved: this is practice, not the exercise.
 */
function deck(cards) {
  if (cards.length < 2) return null;
  let queue = [];
  let turned = false;
  const count = el("p", { class: "step-count", "aria-live": "polite" });
  const front = el("span", { class: "flip-face flip-front" });
  const back = el("span", { class: "flip-face flip-back" });
  const card = el("button", { type: "button", class: "flip deck-card", "aria-pressed": "false", onclick: () => turn(!turned) }, front, back);
  const hint = () => el("span", { class: "flip-hint" }, t("flipHint"));
  const knew = el("button", { type: "button", class: "primary", onclick: () => answer(true) }, t("deckKnew"));
  const again = el("button", { type: "button", class: "quiet", onclick: () => answer(false) }, t("deckAgain"));
  const answers = el("div", { class: "step-nav" }, again, knew);
  const done = el("p", { class: "notice ok", hidden: true });
  const restart = el("button", { type: "button", class: "quiet", hidden: true, onclick: () => start() }, t("deckRestart"));

  function turn(on) {
    turned = on;
    card.setAttribute("aria-pressed", String(on));
    answers.hidden = !on;
  }
  function show() {
    const c = queue[0];
    if (!c) {
      card.hidden = true; answers.hidden = true; count.textContent = "";
      done.textContent = t("deckDone", cards.length); done.hidden = false; restart.hidden = false;
      return;
    }
    card.hidden = false; done.hidden = true; restart.hidden = true;
    front.replaceChildren(c.kind === "step" ? t("deckStep", c.front) : c.front, hint());
    back.textContent = c.back;
    count.textContent = t("deckOf", cards.length - queue.length + 1, cards.length);
    turn(false);
  }
  function answer(known) {
    const c = queue.shift();
    if (!known) queue.push(c);
    show();
    card.focus();
  }
  function start() { queue = [...cards]; show(); }
  start();
  return el("section", { class: "deck", "aria-labelledby": "deck-title" },
    el("h2", { id: "deck-title" }, t("deckTitle")),
    el("p", { class: "hint" }, t("deckLead")),
    count, card, answers, done, restart);
}

function resultView(assignment) {
  return (result, err) => {
    if (err) {
      if (err instanceof ApiError && err.status === 400) return el("p", { class: "notice error", role: "alert" }, err.message);
      return failure(err);
    }
    if (result.meetsCriteria) return el("p", { class: "notice ok" }, t("savedComplete"));
    const missing = result.report.filter((r) => !r.ok);
    return el("div", { class: "notice todo" },
      el("p", {}, t("savedIncomplete")),
      el("ul", {}, missing.map((r) => el("li", {}, `${reportLabel(assignment, r.field)}${getLocale() === "fr" ? " : " : ": "}${r.message}`))));
  };
}

/**
 * The lesson one step at a time: each ### heading starts a step. The learner
 * can also show every step on one page. Text with no heading stays as it is.
 */
function steps(prose) {
  const parts = [];
  for (const node of [...prose.childNodes]) {
    if (node.nodeName === "H3" || parts.length === 0) parts.push(el("section", { class: "step" }));
    parts[parts.length - 1].append(node);
  }
  if (parts.length < 2) return prose;
  prose.replaceChildren(...parts);

  let at = 0;
  let all = false;
  const count = el("p", { class: "step-count", "aria-live": "polite" });
  const bar = el("progress", { class: "step-bar", max: String(parts.length), value: "1" });
  const prev = el("button", { type: "button", class: "quiet", onclick: () => go(at - 1) }, t("stepPrev"));
  const next = el("button", { type: "button", class: "primary", onclick: () => (at < parts.length - 1 ? go(at + 1) : toExercise()) });
  const toggle = el("button", { type: "button", class: "quiet step-toggle", onclick: () => { all = !all; show(); } });
  const head = el("div", { class: "step-head" }, count, bar);
  const nav = el("div", { class: "step-nav" }, prev, next);

  function toExercise() {
    const h = document.getElementById("exercise-title");
    if (!h) return;
    h.setAttribute("tabindex", "-1");
    h.scrollIntoView({ block: "start" });
    h.focus({ preventScroll: true });
  }
  function show() {
    parts.forEach((p, i) => { p.hidden = !all && i !== at; });
    prose.classList.toggle("all", all);
    head.hidden = all;
    nav.hidden = all;
    toggle.textContent = all ? t("stepShowSteps") : t("stepShowAll");
    count.textContent = t("stepOf", at + 1, parts.length);
    bar.value = at + 1;
    prev.disabled = at === 0;
    next.textContent = at < parts.length - 1 ? t("stepNext") : t("stepToExercise");
  }
  function go(i) {
    at = Math.max(0, Math.min(parts.length - 1, i));
    show();
    const h = parts[at].querySelector("h3");
    if (h) {
      h.setAttribute("tabindex", "-1");
      head.scrollIntoView({ block: "nearest" });
      h.focus({ preventScroll: true });
    }
  }
  show();
  const stepper = el("div", { class: "stepper" }, head, prose, nav, toggle);
  // Arrow keys and a swipe also turn the cards, except while typing.
  stepper.addEventListener("keydown", (e) => {
    if (all || e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowRight" && at < parts.length - 1) { e.preventDefault(); go(at + 1); }
    if (e.key === "ArrowLeft" && at > 0) { e.preventDefault(); go(at - 1); }
  });
  let x0 = null;
  prose.addEventListener("touchstart", (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  prose.addEventListener("touchend", (e) => {
    if (all || x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) < 60) return;
    go(dx < 0 ? at + 1 : at - 1);
  });
  return stepper;
}

/** A flip card inside a lesson step turns over and back. */
main.addEventListener("click", (event) => {
  const flip = event.target.closest?.(".prose .flip");
  if (flip) flip.setAttribute("aria-pressed", String(flip.getAttribute("aria-pressed") !== "true"));
});

/** A quick question: the explanation appears once the learner picks an answer. */
main.addEventListener("click", (event) => {
  const option = event.target.closest?.(".quiz-option");
  if (!option) return;
  const quiz = option.closest(".quiz");
  for (const o of quiz.querySelectorAll(".quiz-option")) {
    o.classList.remove("picked", "right", "wrong");
    o.removeAttribute("aria-pressed");
  }
  const right = option.dataset.correct === "1";
  option.classList.add("picked", right ? "right" : "wrong");
  option.setAttribute("aria-pressed", "true");
  quiz.querySelector(".quiz-why").textContent = `${right ? t("quizRight") : t("quizWrong")} ${option.dataset.why ?? ""}`.trim();
});

async function lesson(id) {
  const locale = getLocale();
  let data, catalogue;
  try {
    [data, catalogue] = await Promise.all([api.lesson(id, locale), api.lessons(locale)]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return notFound();
    main.replaceChildren(failure(err));
    return;
  }
  setTitle(data.title);
  // Counted and chained within this lesson's own course.
  const all = catalogue.lessons.filter((l) => l.series === data.series);
  const index = all.findIndex((l) => l.id === id);
  const nextLesson = all[index + 1];

  const objective = el("dd", {});
  objective.innerHTML = objectiveHtml(data.objective); // escaped inside
  const head = el("header", { class: "lesson-head" },
    el("p", { class: "crumb" }, t("lessonOf", data.position, all.length)),
    el("h1", {}, data.title),
    el("dl", { class: "facts" },
      el("div", {}, el("dt", {}, t("centralQuestion")), el("dd", { class: "question" }, data.centralQuestion)),
      el("div", {}, el("dt", {}, t("objective")), objective),
      data.duration ? el("div", {}, el("dt", {}, t("duration")), el("dd", {}, data.duration)) : null,
    ),
  );

  if (data.locked && data.lockedBy?.kind === "order") {
    const before = data.lockedBy.lesson;
    main.replaceChildren(head, el("section", { class: "locked" },
      el("h2", {}, t("lockedOrderTitle")),
      before ? el("p", {}, t("lockedOrder", before.position, before.title)) : null,
      !data.lockedBy.signedIn ? el("p", {}, t("lockedOrderSignedOut")) : null,
      before ? el("p", {}, el("a", { class: "primary", href: `#/lesson/${before.id}` }, t("lockedOrderGo"))) : null,
      !data.lockedBy.signedIn ? el("p", {}, el("a", { href: `#/signin?next=${encodeURIComponent(id)}` }, t("navSignIn"))) : null,
    ));
    return;
  }
  if (data.locked) {
    main.replaceChildren(head, el("section", { class: "locked" },
      el("h2", {}, t("lockedTitle")),
      el("p", {}, t("accessPaid")),
      CONTACT ? el("p", {}, el("a", { href: CONTACT, rel: "noopener" }, t("accessContact"))) : null,
      !learner() ? el("p", {}, el("a", { href: `#/signin?next=${encodeURIComponent(id)}` }, t("lockedSignedOut"))) : null,
    ));
    return;
  }

  const script = el("section", { class: "script", "aria-labelledby": "script-title" },
    el("h2", { id: "script-title" }, t("scriptTitle")));
  const body = el("div", { class: "prose" });
  body.innerHTML = renderScript(data.body); // escaped inside renderScript
  for (const front of body.querySelectorAll(".flip-front")) front.append(el("span", { class: "flip-hint" }, t("flipHint")));
  script.append(steps(body));

  const signedIn = Boolean(learner());
  const latest = data.latestSubmission;
  const exercise = el("section", { class: "exercise-section", "aria-labelledby": "exercise-title" },
    el("h2", { id: "exercise-title" }, data.assignment.title),
    el("p", {}, t("exerciseLead")),
    !signedIn ? el("p", { class: "notice" }, el("a", { href: `#/signup?next=${encodeURIComponent(id)}` }, t("exerciseSignedOut"))) : null,
    latest ? el("p", { class: "hint" }, t("lastSaved", new Date(latest.submittedAt).toLocaleString(locale), latest.revision)) : null,
    buildExercise(data.assignment, latest?.answers, {
      canSave: signedIn,
      onSave: (answers) => api.submit(id, locale, answers),
      renderResult: resultView(data.assignment),
    }),
  );
  if (latest) {
    const first = exercise.querySelector(".result");
    first?.replaceChildren(resultView(data.assignment)({ meetsCriteria: latest.meetsCriteria, report: latest.report }));
  }

  const nav = el("nav", { class: "lesson-nav", "aria-label": t("navLessons") },
    el("a", { href: "#/" }, t("backToPath")),
    nextLesson && nextLesson.unlocked
      ? el("a", { href: `#/lesson/${nextLesson.id}` }, `${t("nextLesson")}${getLocale() === "fr" ? " : " : ": "}${nextLesson.title}`)
      : nextLesson ? el("span", { class: "hint" }, t("nextLocked")) : null);

  const media = data.audioUrl ? listen(data.audioUrl) : null;
  const film = data.videoUrl || !media ? video(data.videoUrl) : null;
  main.replaceChildren(...[head, film, media, script, deck(flashcards(data.body)), exercise, nav].filter(Boolean));
}

/* ----------------------------------------------------------- progress -- */

async function progress() {
  setTitle(t("progressTitle"));
  if (!learner()) { location.hash = "#/signin"; return; }
  let catalogue;
  try {
    catalogue = await api.lessons(getLocale());
  } catch (err) {
    main.replaceChildren(failure(err));
    return;
  }
  const lessons = catalogue.lessons;
  const done = lessons.filter((l) => l.completed).length;
  main.replaceChildren(
    el("h1", {}, t("progressTitle")),
    el("p", { class: "lead" }, done ? t("progressCount", done, lessons.length) : t("progressNone")),
    lessons.length ? coursePaths(lessons) : el("p", { class: "notice" }, t("pathEmpty")),
  );
}

/* --------------------------------------------------------------- auth -- */

function nextTarget(query) {
  const n = new URLSearchParams(query).get("next");
  return n && /^[a-z0-9-]{1,40}$/.test(n) ? `#/lesson/${n}` : "#/";
}

function authForm(kind, query) {
  const signup = kind === "signup";
  setTitle(t(signup ? "signUpTitle" : "signInTitle"));
  if (me && !learner()) {
    main.replaceChildren(el("h1", {}, t("signInTitle")), el("p", { class: "notice" }, t("otherOrg")));
    return;
  }
  const error = el("p", { class: "notice error", role: "alert", hidden: true });
  const field = (name, label, type, extra = {}) => {
    const fid = `f-${name}`;
    return el("div", { class: "field" },
      el("label", { for: fid }, label),
      extra.hint ? el("p", { class: "hint", id: `${fid}-hint` }, extra.hint) : null,
      el("input", { id: fid, name, type, required: !extra.optional, autocomplete: extra.autocomplete,
        minlength: extra.minlength, "aria-describedby": extra.hint ? `${fid}-hint` : undefined }));
  };
  const submit = el("button", { type: "submit", class: "primary" }, t(signup ? "signUpSubmit" : "signInSubmit"));
  const form = el("form", { class: "auth", novalidate: true },
    field("email", t("email"), "email", { autocomplete: "email" }),
    signup ? field("fullName", t("fullName"), "text", { optional: true, autocomplete: "name" }) : null,
    field("password", t("password"), "password", {
      autocomplete: signup ? "new-password" : "current-password",
      hint: signup ? t("passwordHint") : undefined, minlength: signup ? "12" : undefined,
    }),
    error,
    el("div", { class: "actions" }, submit));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    submit.disabled = true;
    error.hidden = true;
    try {
      if (signup) {
        const fullName = String(fd.get("fullName") ?? "").trim() || null;
        await api.register({ email, fullName, password, locale: getLocale() });
      } else {
        await api.signIn(email, password);
      }
      me = await api.me();
      location.hash = nextTarget(query);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      error.textContent =
        status === 409 ? t("errorEmailTaken")
        : status === 401 ? t("errorBadLogin")
        : status === 422 || status === 400 ? (err.status === 400 && err.message ? err.message : t("errorInvalid"))
        : errorText(err);
      error.hidden = false;
      error.focus?.();
    } finally {
      submit.disabled = false;
    }
  });

  const q = query ? `?${query}` : "";
  main.replaceChildren(
    el("h1", {}, t(signup ? "signUpTitle" : "signInTitle")),
    signup ? el("p", { class: "lead" }, t("signUpLead")) : null,
    form,
    el("p", {}, t(signup ? "haveAccount" : "noAccount"), " ",
      el("a", { href: signup ? `#/signin${q}` : `#/signup${q}` }, t(signup ? "navSignIn" : "navSignUp"))),
  );
  form.querySelector("input")?.focus();
}

function notFound() {
  setTitle(t("notFound"));
  main.replaceChildren(el("h1", {}, t("notFound")), el("p", {}, el("a", { href: "#/" }, t("backToPath"))));
}

/* ------------------------------------------------------------- router -- */

async function route() {
  if (me === undefined) {
    try { me = await api.me(); } catch { me = null; }
  }
  renderChrome();
  const [path, query = ""] = (location.hash.slice(1) || "/").split("?");
  const parts = path.split("/").filter(Boolean);
  main.setAttribute("aria-busy", "true");
  try {
    if (parts.length === 0) await home();
    else if (parts[0] === "lesson" && parts[1]) await lesson(decodeURIComponent(parts[1]));
    else if (parts[0] === "progress") await progress();
    else if (parts[0] === "signup") authForm("signup", query);
    else if (parts[0] === "signin") authForm("signin", query);
    else notFound();
  } finally {
    main.removeAttribute("aria-busy");
  }
  // Move focus to the page, so a screen reader starts at the new content.
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", () => void route());
void route();
