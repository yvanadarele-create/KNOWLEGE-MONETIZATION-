import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanAnswers, flashcards, initialState, pictureSource, renderScript, reportLabel } from "../site/assets/js/lib.js";

const vision = {
  title: "x",
  fields: [
    { key: "who", kind: "text", label: "Qui", minSentences: 2 },
    { key: "meOrOthers", kind: "confirm", label: "Moi" },
    { key: "knowledge", kind: "list", label: "Savoirs", minItems: 3 },
    { key: "projects", kind: "records", label: "Projets", minItems: 2, rules: [],
      fields: [{ key: "name", kind: "text", label: "Nom" }, { key: "honesty", kind: "score", label: "H" }, { key: "chosen", kind: "bool", label: "C" }] },
  ],
};

test("the script cannot inject markup", () => {
  const html = renderScript('### Titre\nBonjour <script>alert(1)</script> **fort**\n\n> **[À COMPLÉTER]**');
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("<h3>Titre</h3>"));
  assert.ok(html.includes("<strong>fort</strong>"));
  assert.ok(html.includes("<blockquote>"));
});

test("empty answers are left out, empty lines and entries dropped, scores are numbers", () => {
  const state = {
    who: "  ", meOrOthers: true,
    knowledge: ["a", "", "b"],
    projects: [{ name: "P", honesty: "3", chosen: true }, { chosen: false }, {}],
  };
  assert.deepEqual(cleanAnswers(vision, state), {
    meOrOthers: true,
    knowledge: ["a", "b"],
    projects: [{ name: "P", honesty: 3, chosen: true }],
  });
});

test("an unticked commitment is sent as false, so the server reports it", () => {
  assert.deepEqual(cleanAnswers(vision, {}), { meOrOthers: false });
});

test("the form starts from saved answers, padded to the minimum", () => {
  const s = initialState(vision, { knowledge: ["a"], projects: [{ name: "P", honesty: 2 }] });
  assert.deepEqual(s.knowledge, ["a", "", ""]);
  assert.equal(s.projects.length, 2);
  assert.equal(initialState(vision, { projects: [{ honesty: 2 }] }).projects[0].honesty, 2);
});

test("a report line on a sub-field is labelled with its field", () => {
  assert.equal(reportLabel(vision, "projects.honesty"), "Projets");
  assert.equal(reportLabel(vision, "who"), "Qui");
});

import { objectiveHtml } from "../site/assets/js/lib.js";
test("the objective loses its opening and renders its italics safely", () => {
  assert.equal(objectiveHtml("by the end, the learner can tell *a* from <b>"), "The learner can tell <em>a</em> from &lt;b&gt;");
  assert.equal(objectiveHtml("à la fin, la personne sait"), "La personne sait");
});

test("--- separators are not shown", () => {
  assert.ok(!renderScript("Fin.\n\n---\n").includes("---"));
});

test("boxes and quick questions render, escaped, with the answer kept for after the click", () => {
  const md = [
    "### Étape",
    "::: example Exemple <b>",
    "Awa vend du **jus**.",
    ":::",
    "::: quiz Petite question",
    "Laquelle ?",
    "- Je veux réussir. | C'est un souhait <i>.",
    "+ Un métier stable. | C'est précis.",
    ":::",
    "Fin.",
  ].join("\n");
  const html = renderScript(md);
  assert.ok(html.includes('<aside class="box box-example"><p class="box-label">Exemple &lt;b&gt;</p>'));
  assert.ok(html.includes("<strong>jus</strong>"));
  assert.ok(html.includes('data-correct="1" data-why="C&#39;est précis."'));
  assert.ok(html.includes('data-why="C&#39;est un souhait &lt;i&gt;."'));
  assert.ok(html.includes('<p class="quiz-q">Laquelle ?</p>'));
  assert.ok(html.trim().endsWith("<p>Fin.</p>"));
  assert.ok(!html.includes(":::"));
});

test("a flip card is one button with both faces, escaped", () => {
  const html = renderScript("### Step\n::: flip Convenience <b>\nMaking something **easy** to get.\n:::");
  assert.match(html, /<button type="button" class="flip" aria-pressed="false">/);
  assert.match(html, /class="flip-face flip-front">Convenience &lt;b&gt;</);
  assert.match(html, /class="flip-face flip-back">Making something <strong>easy<\/strong> to get\.</);
});

test("pictures come only from the site's picture folder, and need a description", () => {
  assert.equal(pictureSource("zf-01-wall.svg"), "/assets/pictures/zf-01-wall.svg");
  for (const bad of ["../x.svg", "https://evil.test/x.svg", "x.svg?y", "X.SVG", "x.gif"]) assert.equal(pictureSource(bad), null, bad);
  assert.match(renderScript("::: picture wall.svg | A school gate\n:::"), /<img src="\/assets\/pictures\/wall.svg" alt="A school gate" loading="lazy"/);
  assert.equal(renderScript("::: picture wall.svg\n:::"), "", "no description, no picture");
  assert.equal(renderScript('::: picture wall.svg | "><script>\n:::').includes("<script>"), false);
});

test("the flashcards reuse the lesson: flip cards, then each step's remember box", () => {
  const md = "### Why they paid\n::: remember Remember\nA business starts with a **need**.\n:::\n::: flip Convenience\nEasy to get.\n:::\n### No box here\nText.";
  assert.deepEqual(flashcards(md), [
    { front: "Convenience", back: "Easy to get.", kind: "term" },
    { front: "Why they paid", back: "A business starts with a need.", kind: "step" },
  ]);
});
