/**
 * Pure helpers, with no DOM: tested by apps/learn/test with node --test.
 */

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function inline(s) {
  // Escaped first, so nothing in the text can become markup.
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");
}

/**
 * The lesson text as HTML. It uses a small part of Markdown: ### headings
 * (each one starts a step), paragraphs separated by blank lines, **bold**,
 * *italic*, "> " quoted lines and "- " lists. Anything else stays text.
 *
 * Boxes, each opened by a line "::: kind Label" and closed by ":::":
 *   example, remember, try   a framed box with the label on top
 *   quiz                     a question; then one option per line,
 *                            "- wrong | why" or "+ right | why"
 *   flip                     a card to turn over: the label is the term on
 *                            the front, the body its meaning on the back
 *   picture                  "::: picture file.svg | what it shows", nothing
 *                            inside: a picture from site/assets/pictures/
 */
export function renderScript(md) {
  const lines = String(md).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let plain = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^:::\s*(example|remember|try|quiz|flip|picture)\b\s*(.*)$/.exec(lines[i].trim());
    if (!open) { plain.push(lines[i]); continue; }
    const inner = [];
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== ":::") inner.push(lines[j++]);
    out.push(renderPlain(plain.join("\n")));
    plain = [];
    out.push(
      open[1] === "quiz" ? renderQuiz(open[2], inner)
      : open[1] === "flip" ? renderFlip(open[2], inner.join(" "))
      : open[1] === "picture" ? renderPicture(open[2])
      : renderBox(open[1], open[2], inner.join("\n")));
    i = j;
  }
  out.push(renderPlain(plain.join("\n")));
  return out.filter(Boolean).join("\n");
}

function renderBox(kind, label, body) {
  const head = label ? `<p class="box-label">${inline(label)}</p>` : "";
  return `<aside class="box box-${kind}">${head}${renderPlain(body)}</aside>`;
}

/** A card the learner turns over. One button, so it works by keyboard and
 *  the screen reader hears its state; only inline text fits inside. */
function renderFlip(term, meaning) {
  return `<button type="button" class="flip" aria-pressed="false">`
    + `<span class="flip-face flip-front">${inline(term.trim())}</span>`
    + `<span class="flip-face flip-back">${inline(meaning.trim())}</span></button>`;
}

/** Only files of this site's picture folder, so a lesson cannot pull in
 *  anything from elsewhere. A malformed line shows nothing. */
export function pictureSource(file) {
  return /^[a-z0-9][a-z0-9._-]*\.(svg|png|webp|jpe?g)$/.test(file) ? `/assets/pictures/${file}` : null;
}

function renderPicture(label) {
  const cut = label.indexOf("|");
  const src = pictureSource((cut < 0 ? label : label.slice(0, cut)).trim());
  const alt = cut < 0 ? "" : label.slice(cut + 1).trim();
  if (!src || !alt) return "";
  return `<figure class="picture"><img src="${src}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async"></figure>`;
}

/**
 * The lesson's flashcards: every flip card, then one card per step that has a
 * "remember" box, the step's heading on the front and what to remember on the
 * back. Nothing is written for the deck: it reuses what the lesson says.
 * Returns plain text pairs; the page escapes them.
 */
export function flashcards(md) {
  const cards = [];
  const remember = [];
  const lines = String(md).replace(/\r\n/g, "\n").split("\n");
  let heading = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const h = /^#{2,4}\s+(.*)$/.exec(line);
    if (h) { heading = h[1]; continue; }
    const open = /^:::\s*(flip|remember)\b\s*(.*)$/.exec(line);
    if (!open) continue;
    const inner = [];
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== ":::") inner.push(lines[j++].trim());
    i = j;
    const text = inner.filter(Boolean).join(" ").replace(/\*\*?/g, "").trim();
    if (!text) continue;
    if (open[1] === "flip") cards.push({ front: open[2].trim(), back: text, kind: "term" });
    else if (heading) remember.push({ front: heading.replace(/\*\*?/g, ""), back: text, kind: "step" });
  }
  return [...cards, ...remember];
}

function renderQuiz(label, lines) {
  const question = [];
  const options = [];
  for (const raw of lines) {
    const line = raw.trim();
    const m = /^([+-])\s+(.*)$/.exec(line);
    if (!m) { if (line) question.push(line); continue; }
    const cut = m[2].indexOf(" | ");
    const text = cut < 0 ? m[2] : m[2].slice(0, cut);
    const why = cut < 0 ? "" : m[2].slice(cut + 3);
    options.push(
      `<li><button type="button" class="quiz-option" data-correct="${m[1] === "+" ? "1" : "0"}" data-why="${escapeHtml(why)}">${inline(text)}</button></li>`,
    );
  }
  const head = label ? `<p class="box-label">${inline(label)}</p>` : "";
  return `<div class="box quiz">${head}<p class="quiz-q">${inline(question.join(" "))}</p>`
    + `<ul class="quiz-options">${options.join("")}</ul><p class="quiz-why" aria-live="polite"></p></div>`;
}

function renderPlain(md) {
  const out = [];
  const blocks = String(md).split(/\n{2,}/);
  for (const raw of blocks) {
    // "---" separators are a writing aid in the scripts, not content.
    const lines = raw.split("\n").filter((l) => l.trim() !== "" && !/^-{3,}\s*$/.test(l.trim()));
    if (lines.length === 0) continue;
    let para = [];
    const flush = () => {
      if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
      para = [];
    };
    let list = [];
    const flushList = () => {
      if (list.length) out.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`);
      list = [];
    };
    for (const line of lines) {
      const h = /^#{2,4}\s+(.*)$/.exec(line);
      if (h) {
        flush(); flushList();
        out.push(`<h3>${inline(h[1])}</h3>`);
      } else if (/^>\s?/.test(line)) {
        flush(); flushList();
        out.push(`<blockquote><p>${inline(line.replace(/^>\s?/, ""))}</p></blockquote>`);
      } else if (/^[-•]\s+/.test(line)) {
        flush();
        list.push(line.replace(/^[-•]\s+/, ""));
      } else {
        flushList();
        para.push(line);
      }
    }
    flush(); flushList();
  }
  return out.join("\n");
}

const blank = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/**
 * What the form holds, turned into what the API accepts: empty answers are
 * left out (the server reports them as missing), empty lines and entirely
 * empty entries are dropped, scores become numbers.
 */
export function cleanAnswers(assignment, state) {
  const out = {};
  const scalar = (f, v) => {
    if (f.kind === "bool" || f.kind === "confirm") return v === true;
    if (blank(v)) return undefined;
    if (f.kind === "score") return Number(v);
    return v;
  };
  for (const f of assignment.fields) {
    const v = state[f.key];
    if (f.kind === "list") {
      const items = (Array.isArray(v) ? v : []).filter((i) => !blank(i));
      if (items.length) out[f.key] = items;
    } else if (f.kind === "records") {
      const recs = (Array.isArray(v) ? v : [])
        .map((r) => {
          const o = {};
          for (const s of f.fields) {
            const val = scalar(s, r?.[s.key]);
            if (val !== undefined) o[s.key] = val;
          }
          return o;
        })
        // An entry whose only content is unticked boxes is an empty line.
        .filter((o) => Object.values(o).some((val) => val !== false));
      if (recs.length) out[f.key] = recs;
    } else {
      const val = scalar(f, v);
      if (val !== undefined) out[f.key] = val;
    }
  }
  return out;
}

/** The form's starting state: the latest saved answers, or empty lines up to the minimum. */
export function initialState(assignment, saved) {
  const s = {};
  for (const f of assignment.fields) {
    const v = saved?.[f.key];
    if (f.kind === "list") {
      const items = Array.isArray(v) ? [...v] : [];
      while (items.length < Math.max(f.minItems, 1)) items.push("");
      s[f.key] = items;
    } else if (f.kind === "records") {
      const recs = Array.isArray(v) ? v.map((r) => ({ ...r })) : [];
      while (recs.length < Math.max(f.minItems, 1)) recs.push({});
      s[f.key] = recs;
    } else if (v !== undefined) {
      s[f.key] = f.kind === "score" ? String(v) : v;
    }
  }
  return s;
}

/** The label a report line belongs to: "projects.honesty" belongs to "projects". */
export function reportLabel(assignment, field) {
  const base = String(field).split(".")[0];
  return assignment.fields.find((f) => f.key === base)?.label ?? base;
}

/** The objective line from the script, without its "by the end," opening
 *  (the page labels it) and with its first letter capitalised. HTML. */
export function objectiveHtml(s) {
  const rest = String(s).trim().replace(/^(à la fin|by the end)\s*,\s*/i, "");
  return inline(rest.charAt(0).toUpperCase() + rest.slice(1));
}
