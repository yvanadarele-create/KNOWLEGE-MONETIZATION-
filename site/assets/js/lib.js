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
 * Four boxes, each opened by a line "::: kind Label" and closed by ":::":
 *   example, remember, try   a framed box with the label on top
 *   quiz                     a question; then one option per line,
 *                            "- wrong | why" or "+ right | why"
 */
export function renderScript(md) {
  const lines = String(md).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let plain = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^:::\s*(example|remember|try|quiz)\b\s*(.*)$/.exec(lines[i].trim());
    if (!open) { plain.push(lines[i]); continue; }
    const inner = [];
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== ":::") inner.push(lines[j++]);
    out.push(renderPlain(plain.join("\n")));
    plain = [];
    out.push(open[1] === "quiz" ? renderQuiz(open[2], inner) : renderBox(open[1], open[2], inner.join("\n")));
    i = j;
  }
  out.push(renderPlain(plain.join("\n")));
  return out.filter(Boolean).join("\n");
}

function renderBox(kind, label, body) {
  const head = label ? `<p class="box-label">${inline(label)}</p>` : "";
  return `<aside class="box box-${kind}">${head}${renderPlain(body)}</aside>`;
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
