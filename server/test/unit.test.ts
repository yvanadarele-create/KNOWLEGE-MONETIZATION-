import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  ASSIGNMENTS,
  countSentences,
  evaluate,
  InvalidAnswers,
  normaliseAnswers,
} from "../src/learn/assignments.ts";
import { ContentError, FOUNDER_MARKER, learnerScript, parseLessonFile, readLessonDir } from "../src/learn/content.ts";

/** The content import and the completion checks, without a database. */

const LESSON_DIR = fileURLToPath(new URL("../../content/lessons", import.meta.url));
const S2 = "Première phrase complète ici. Deuxième phrase complète là.";

/** Answers that meet every check of dtc-02. */
const completeInventory = () => ({
  knowledge: ["budget", "agriculture", "lettres officielles", "football", "génie civil"],
  skills: [1, 2, 3].map((i) => ({ skill: `compétence ${i}`, proof: `fait pour un client en 2026, ${i}` })),
  experiences: [1, 2, 3].map((i) => ({ experience: `expérience ${i}`, learned: `appris ${i}` })),
  interests: ["technologie", "éducation", "design"],
  gaps: [1, 2, 3].map((i) => ({ gap: `lacune ${i}`, action: `action ${i}` })),
  linkedToVision: true,
});

/* ================================================================ unit == */

describe("lesson content import", () => {
  test("all twelve production documents parse into lessons with an assignment", async () => {
    const lessons = (await readLessonDir(LESSON_DIR)).filter((l) => l.id.startsWith("dtc-"));
    assert.equal(lessons.length, 12);
    for (const l of lessons) {
      assert.ok(ASSIGNMENTS[l.id], `${l.file} has no assignment`);
      assert.ok(l.title.length > 0 && l.centralQuestion.length > 0 && l.objective.length > 0, l.file);
      assert.ok(l.durationLabel, `${l.file} has no duration`);
    }
    assert.deepEqual(
      lessons.filter((l) => l.access === "free").map((l) => `${l.id}.${l.locale}`).sort(),
      ["dtc-01.en", "dtc-01.fr"],
      "only video 1 is free",
    );
  });

  test("the founder's story passages are still marked, so nothing can be published yet", async () => {
    // This is the state today: every script reserves a place for a real
    // story of the founder's and invents none. When she fills one in, its
    // marker disappears and that lesson becomes publishable.
    const lessons = (await readLessonDir(LESSON_DIR)).filter((l) => l.id.startsWith("dtc-"));
    for (const l of lessons) assert.ok(FOUNDER_MARKER.test(l.bodyMd), `${l.file}: marker expected`);
    for (const l of lessons) assert.equal(l.publish, false, `${l.file}: a lesson with a passage still to write is not marked published`);
  });

  test("From Zero to Founder: twelve lessons from the founder's own story, ready to publish", async () => {
    const lessons = (await readLessonDir(LESSON_DIR)).filter((l) => l.id.startsWith("zf-"));
    assert.equal(lessons.length, 12);
    for (const l of lessons) {
      assert.ok(ASSIGNMENTS[l.id], `${l.file} has no assignment`);
      assert.ok(!FOUNDER_MARKER.test(l.bodyMd), `${l.file}: no passage left to write`);
      assert.equal(l.publish, true, `${l.file} is marked published`);
      assert.match(l.bodyMd, /^::: quiz /mu, `${l.file} has a quick question`);
      assert.match(l.bodyMd, /^::: try /mu, `${l.file} points to the exercise`);
      // Her experiences are told as hers; anything else is labelled imagined.
      assert.match(l.bodyMd, /^::: example (My real story|Mon histoire vraie|My comparison|Ma comparaison)/mu, `${l.file} tells a real moment`);
    }
    // Each lesson exists in both languages.
    for (const id of new Set(lessons.map((l) => l.id))) {
      assert.deepEqual(lessons.filter((l) => l.id === id).map((l) => l.locale).sort(), ["en", "fr"], id);
    }
  });

  test("the learner's script drops delivery cues and timings and keeps the words", () => {
    const out = learnerScript([
      "*Indications entre crochets = jeu.*",
      "### Scène 1 — Accroche (0:00 – 0:20)",
      "Bonjour.",
      "[pause d'une seconde]",
      "### Scene 2 — Hook",
      "Hello.",
    ].join("\n"));
    assert.equal(out, "### Accroche\nBonjour.\n### Hook\nHello.");
  });
});

describe("assignment checks", () => {
  test("sentences are counted forgivingly", () => {
    assert.equal(countSentences("Oui."), 0, "one word is not a sentence");
    assert.equal(countSentences(S2), 2);
    assert.equal(countSentences("Une ligne sans point\nune autre ligne ici"), 2);
  });

  test("an empty vision is saved as incomplete, not rejected", () => {
    const e = evaluate(ASSIGNMENTS["dtc-01"]!, {}, "fr");
    assert.equal(e.meetsCriteria, false);
    assert.ok(e.report.some((r) => r.field === "who" && !r.ok && r.message === "à remplir"));
  });

  test("a complete vision passes, and the optional reflection is not required", () => {
    const a = ASSIGNMENTS["dtc-01"]!;
    const answers = normaliseAnswers(a, { who: S2, work: S2, problems: S2, skills: S2, day: S2, meOrOthers: true });
    const e = evaluate(a, answers, "en");
    assert.equal(e.meetsCriteria, true, JSON.stringify(e.report));
  });

  test("a skill without proof does not count", () => {
    const a = ASSIGNMENTS["dtc-02"]!;
    const answers = completeInventory();
    answers.skills[2] = { skill: "compétence 3", proof: "" };
    const e = evaluate(a, normaliseAnswers(a, answers), "fr");
    assert.equal(e.meetsCriteria, false);
    assert.ok(e.report.some((r) => r.field === "skills" && !r.ok));
  });

  test("exactly one riskiest assumption", () => {
    const a = ASSIGNMENTS["dtc-04"]!;
    const base = {
      problem: "Les étudiants perdent du temps.", customer: S2,
      value: "Un repas fiable livré à midi sans attendre.", delivery: "Livraison à pied.",
      payment: "Mobile money à la commande.", unitCost: "Environ 600 francs",
      riskiestWhy: "Sans paiement, rien ne tient.",
    };
    const assumptions = (risky: number[]) =>
      [0, 1, 2, 3, 4].map((i) => ({ assumption: `hypothèse ${i}`, riskiest: risky.includes(i) }));
    assert.equal(evaluate(a, normaliseAnswers(a, { ...base, assumptions: assumptions([2]) }), "fr").meetsCriteria, true);
    assert.equal(evaluate(a, normaliseAnswers(a, { ...base, assumptions: assumptions([]) }), "fr").meetsCriteria, false);
    assert.equal(evaluate(a, normaliseAnswers(a, { ...base, assumptions: assumptions([1, 2]) }), "fr").meetsCriteria, false);
  });

  test("a project scored 1 on honesty cannot be the chosen one", () => {
    const a = ASSIGNMENTS["dtc-05"]!;
    const project = (name: string, honesty: number, chosen: boolean) =>
      ({ name, value: 3, direction: 3, edge: 3, durability: 3, honesty, chosen });
    const base = { justification: "Première raison ici. Deuxième raison là. Troisième raison enfin.", referencesEarlierWork: true };
    const bad = evaluate(a, normaliseAnswers(a, { ...base, projects: [project("A", 1, true), project("B", 3, false)] }), "en");
    assert.equal(bad.meetsCriteria, false);
    assert.ok(bad.report.some((r) => r.field === "projects.honesty" && !r.ok));
    const good = evaluate(a, normaliseAnswers(a, { ...base, projects: [project("A", 1, false), project("B", 3, true)] }), "en");
    assert.equal(good.meetsCriteria, true, JSON.stringify(good.report));
  });

  test("the test plan needs a number in its success criterion, and the honesty commitment", () => {
    const a = ASSIGNMENTS["dtc-06"]!;
    const plan = {
      assumption: "Les étudiants paieraient.", test: "Dix repas par jour pendant cinq jours.",
      criterion: "Au moins 30 repas payés", budget: "Pas de logo, pas de site.", honesty: true,
      result: "22 repas payés", feedback: ["a", "b", "c", "d", "e"], decision: "adjust", decisionWhy: "Le prix freine.",
    };
    assert.equal(evaluate(a, normaliseAnswers(a, plan), "fr").meetsCriteria, true);
    assert.equal(evaluate(a, normaliseAnswers(a, { ...plan, criterion: "beaucoup de repas" }), "fr").meetsCriteria, false);
    assert.equal(evaluate(a, normaliseAnswers(a, { ...plan, honesty: false }), "fr").meetsCriteria, false);
  });

  test("malformed answers are refused outright", () => {
    const a = ASSIGNMENTS["dtc-01"]!;
    assert.throws(() => normaliseAnswers(a, { unknown: "x" }), InvalidAnswers);
    assert.throws(() => normaliseAnswers(a, { who: 42 }), InvalidAnswers);
    assert.throws(() => normaliseAnswers(a, { who: "x".repeat(5001) }), InvalidAnswers);
    assert.throws(() => normaliseAnswers(a, []), InvalidAnswers);
    assert.throws(() => normaliseAnswers(ASSIGNMENTS["dtc-05"]!, { projects: [{ name: "A", value: 4 }] }), InvalidAnswers);
  });
});


describe("audio summaries", () => {
  const head = (audio: string) => `---\nid: zf-01\nseries: "S"\nstage: s\nposition: 1\nlocale: en\naccess: free\n${audio}---\n\n# Lesson 1 — T\n\n**Central question:** Q?\n\n**Learning objective:** O.\n\n## Simple lesson\n### Step\nText.\n`;
  test("a lesson names its audio file in site/assets/audio/, or none", () => {
    assert.equal(parseLessonFile("a.md", head("audio: zf-01.en.mp3\n")).audioUrl, "/assets/audio/zf-01.en.mp3");
    assert.equal(parseLessonFile("a.md", head("")).audioUrl, null);
    assert.throws(() => parseLessonFile("a.md", head("audio: https://evil.test/a.mp3\n")), ContentError);
    assert.throws(() => parseLessonFile("a.md", head("audio: ../a.mp3\n")), ContentError);
  });
});

describe("simple lessons", () => {
  test("every lesson shows its simple, step-by-step version, with the founder's stories still to write", async () => {
    const lessons = (await readLessonDir(fileURLToPath(new URL("../../content/lessons", import.meta.url)))).filter((l) => l.id.startsWith("dtc-"));
    assert.equal(lessons.length, 12);
    for (const l of lessons) {
      assert.match(l.bodyMd, /^### /u, `${l.file} starts with a step`);
      assert.match(l.bodyMd, /^::: quiz /mu, `${l.file} has a quick question`);
      assert.match(l.bodyMd, /^::: try /mu, `${l.file} points to the exercise`);
      assert.ok(!/Scène \d|Scene \d/u.test(l.bodyMd), `${l.file} is not the video script`);
      assert.ok(FOUNDER_MARKER.test(l.bodyMd), `${l.file} keeps the founder placeholders`);
    }
  });

  test("a simple lesson that drops a founder story still to write is refused", () => {
    const file = [
      "---", "id: x", "series: s", "stage: 1", "position: 1", "locale: fr", "access: free", "---",
      "# Vidéo 1 — Titre", "**Question centrale :** Q ?", "**Objectif d'apprentissage :** O.",
      "## Leçon simple", "### Étape", "Texte.",
      "## 3. Script complet", "> **[À COMPLÉTER PAR YVANA : histoire]**", "## 4. Fin",
    ].join("\n");
    assert.throws(() => parseLessonFile("x.fr.md", file), ContentError);
  });
});
