# Prompt: turn the courses into a visual, interactive course player

Give this prompt to Claude Code, in the repository you want changed. It covers
two separate repositories that share one learning experience:

- **Harmony Verify** (`Harmony-verify`): the "Adam Verification Foundations"
  certification course, leading to a certificate anyone can verify.
- **Founder Academy** (`KNOWLEGE-MONETIZATION-`): the entrepreneurship courses.

Work in one repository per session. Each part below says which repository it
belongs to.

---

## Why this change

The learner the founder has in mind learns by seeing and hearing, not by
reading. A page of text, even a good one, gets abandoned. Claude's own free
courses are clean, but they still ask people to read a lot. We want the
opposite: short, visual, spoken, with something to do every minute.

The courses must stay just as rigorous. The aim is to make learning
**easier to follow**, not to make the content dumber. A certificate still needs
every module finished, every exercise submitted and the final exam passed.

## What a learner sees

One module at a time, in this order:

1. **Listen (optional, about 90 seconds).** A short audio summary of the
   module, at the top. It's labelled "AI-generated audio summary" (it is made
   with Google NotebookLM). Text on the page always covers the same ground, so
   someone who can't or won't listen loses nothing.
2. **Cards.** The module split into cards, one idea per card, read in under a
   minute. Each card has:
   - a short title;
   - a picture that explains the idea: a simple diagram or illustration (SVG),
     not decoration;
   - one or two plain sentences;
   - one everyday example;
   - optionally, a **flip** that turns the card over to show a term and its
     meaning in everyday words.
   Previous and Next buttons, swipe on a phone, arrow keys on a keyboard.
3. **Quick check.** After the cards, one to three questions. The learner
   answers and gets told right away whether it's right **and why**. A wrong
   answer never blocks; it explains and lets them try again.
4. **Flashcards.** The module's key terms as a small deck: tap to flip, then
   mark "I knew it" or "Again". "Again" cards come back at the end of the deck.
5. **Exercise.** One short task that applies the module to something real. It
   is written, saved to the learner's account, and required before the next
   module opens.

At the top, always: the course name, "Module 3 of 10" and a progress bar.
Progress is saved on the server, so the learner picks up where they left off on
any device.

At the end of the course: the final exam (Harmony Verify) and, once passed, the
certificate, with a button to add it to LinkedIn.

## Design rules

- Mobile first. A card must fit a phone screen without scrolling.
- One idea per card, at most about 40 words of text. If a card needs more,
  it's two cards.
- Pictures carry meaning. Every picture has alt text that says what it shows.
- Motion only answers an action: the card flip, the slide to the next card, the
  progress bar filling. Respect `prefers-reduced-motion`: no flip animation,
  only a swap.
- Everything works with a keyboard, with visible focus, and with a screen
  reader (flip cards are buttons with `aria-pressed`, and quiz feedback is
  announced with `aria-live`).
- Plain words. Technical terms are allowed, but each one gets a flashcard the
  first time it appears.
- Use each site's existing palette, fonts and components. Don't add a new
  visual identity.

## Content rules (do not break these)

- **Do not invent facts.** Cards are rewritten from the existing course text,
  not added to it. In particular, never describe a detection method that Adam
  does not actually use. The external draft this prompt replaces mentioned
  "2-layer LSTM", "1D DCT spectral analysis" and "rPPG liveness". Use none of
  these unless the code shows Adam really does it. In Harmony Verify,
  `test/curriculum.test.ts` already checks that lessons match what the
  detectors do: extend it to the cards, flashcards and quick checks.
- Examples are labelled when they are made up ("Imagined example").
- **Quick checks are practice, not the exam.** Their answers may be in the page.
  **Final exam answer keys never leave the server**, and the exam is graded
  only on the server.
- Audio summaries are reviewed by the founder before publishing: NotebookLM's
  voices can state things the course doesn't say. A module without reviewed
  audio simply shows no player.
- Never use "accredited", "licensed", "board-certified" or "officially
  recognised", except in the disclaimer. A certificate shows that someone
  completed a course and passed its exam. It is not a professional
  qualification.
- No promise of income, jobs or success.

## Course data

Store each module as structured data, not as one long text body:

```ts
interface Module {
  key: string;
  position: number;
  title: string;
  objectives: string[];
  audio?: { src: string; durationSeconds: number; reviewed: true };
  video?: { src: string; captions: string };   // optional, for later
  cards: {
    key: string;
    title: string;
    text: string;          // one or two sentences
    example?: string;
    picture?: { src: string; alt: string };
    flip?: { term: string; meaning: string };
  }[];
  checks: {                // practice: answer and explanation sent to the page
    key: string;
    prompt: string;
    options: { key: string; text: string }[];
    correct: string[];
    explanation: string;
  }[];
  flashcards: { term: string; meaning: string }[];
  exercise: { key: string; prompt: string; minWords: number };
}
```

Exam questions stay where they already are, with their answer keys server-side.

## Rules for getting the certificate

A learner can ask for the certificate only when, **checked on the server**:

1. every module is marked complete;
2. every module's exercise is submitted (not empty, at least `minWords`);
3. the final exam is passed, graded on the server.

Then the page shows the certificate and a **"Add to LinkedIn"** button. It
opens LinkedIn's add-certification page
(`https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&...`) with
the name, the issue month and year, the certificate's public verification URL
and its ID filled in. Use LinkedIn's documented parameters only. Leave
`organizationId` out until the founder has a LinkedIn company page and gives
its ID. Also add a "Share on LinkedIn" link to the public verification page.
Never grant a certificate because the browser says the course is complete.

---

## Part A: Harmony Verify (`Harmony-verify`)

Start from branch `academy/certification-core`. It already has the learner
exam routes (summary, questions without answers, submit an attempt, claim the
credential). Read `docs/ECOSYSTEM-ARCHITECTURE-REPORT.md` first.

The stack is TypeScript, **not** Python, FastAPI or React. The API is
`apps/api` (TypeScript on Node). The website is `apps/web`: plain HTML plus
vanilla JavaScript modules, with no build step and a strict Content-Security-Policy
(no inline scripts or styles). Don't add React, Framer Motion or a bundler.
Build the player as plain ES modules and CSS in `apps/web/assets/`.

1. **Data.** Extend `apps/api/src/certification/curriculum.ts` from
   `body: string` to the structure above. Rewrite the two written modules
   ("What a verification result establishes" and "Where the evidence lives,
   and what destroys it") into cards, checks, flashcards and one exercise
   each. Keep the old `body` until the new format is reviewed. Add a migration
   for module content, learner progress and exercise submissions.
2. **API.** Add routes to read one module's learning content, save progress,
   and submit an exercise. Change the claim route so it enforces the three
   rules above. Add tests for each, including: a learner can't claim with a
   module or exercise missing, and exam answer keys never appear in any
   learner response.
3. **Website.** Add `apps/web/learn.html` (course overview and the player)
   and keep it `noindex`: it's for signed-in learners. Use the existing site
   header, footer and styles.
4. **Audio.** Serve reviewed audio files from `apps/web/assets/audio/`. A
   module without audio shows no player.
5. **Certificate.** On `credential.html`, add the LinkedIn button and the share
   link. Keep the exam score off the public page.
6. **Publishing.** The programme stays `published: false` until all ten
   modules are written and the founder has reviewed them. Don't deploy, and
   don't change the live harmonyverify.org site, without the founder's
   go-ahead.

## Part B: Founder Academy (`KNOWLEGE-MONETIZATION-`)

The learning area (`site/learn/`) already shows lessons one step at a time,
with example, remember, try and quiz boxes (`site/assets/js/app.js`,
`site/assets/js/lib.js`). Build on that, don't start over. The stack is Node
without a build step, no framework, and a strict CSP.

1. **Cards.** Make each step a card with a picture: add a `::: picture src | alt`
   block to the lesson format and render it inside the card.
2. **Flip.** Add `::: flip Term` blocks (term on the front, meaning on the
   back), and a flashcard deck at the end of each lesson built from them.
3. **Audio.** Add an `audio:` line to the lesson header and show the player at
   the top when it is set.
4. **Exercise.** Each lesson already ends with an exercise. Make it required
   before the next lesson opens.
5. **Completion.** The course counts as finished only when every lesson is
   complete and every exercise is submitted, checked on the server. A
   certificate, when there is one, comes from Harmony Verify's issuer API (gap
   G6.1 in the Harmony Verify report), never from Founder Academy alone.
6. Keep the tests passing (`npm test`), and regenerate the public pages
   (`npm run build:pages`) if lesson titles change.

## When you're done

- Run the tests and say exactly what passed and what wasn't run.
- Open the player in a browser on a phone-sized screen and a desktop screen,
  and check one full module: listen, cards, flip, quick check, flashcards,
  exercise.
- Don't commit, push or deploy until the founder asks.
