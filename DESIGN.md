---
name: Cognify NOAH
description: Black-and-white frosted glass over a pale grey field, set entirely in Departure Mono; the student and admin dashboards sit on warm cream paper with red-amber-green data colour.
colors:
  canvas: "#F1F1F1"
  field-top: "#FBFBFB"
  ink: "#111111"
  ink-soft: "#2B2B2B"
  muted: "#4D4D4D"
  line: "rgb(0 0 0 / 0.10)"
  line-strong: "rgb(0 0 0 / 0.24)"
  accent: "#111111"
  accent-wash: "rgb(0 0 0 / 0.07)"
  ok: "#17603C"
  bad: "#9F2F2D"
  glass-fill: "rgb(255 255 255 / 0.34)"
  glass-fill-frame: "rgb(255 255 255 / 0.22)"
  glass-fill-popover: "rgb(255 255 255 / 0.90)"
  button-primary: "#111111"
  button-primary-hover: "#333333"
  field-orb-1: "#D2D2D2"
  field-orb-2: "#BEBEBE"
  field-orb-3: "#E4E4E4"
  dash-paper: "#FBF9EE"
  dash-card: "rgb(255 254 249 / 0.88)"
  dash-hairline: "#D0D7DE"
  dash-ink: "#1F2328"
  dash-soft: "#656D76"
  data-good: "#1A7F37"
  data-mid: "#9A6700"
  data-bad: "#D1242F"
  report-paper: "#C7C7C5"
  report-ink: "#1A1A1A"
typography:
  family:
    fontFamily: "'Departure Mono', ui-monospace, 'SF Mono', Menlo, monospace"
    fontWeight: 400
  display:
    fontSize: "clamp(3.5rem, 12vw, 6rem)"
    lineHeight: 0.95
    letterSpacing: "normal"
  headline:
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    lineHeight: 1.15
    letterSpacing: 0
  title:
    fontSize: "1.25rem"
    lineHeight: 1.15
  body:
    fontSize: "1rem"
    lineHeight: 1.6
  label:
    fontSize: "0.6875rem"
    lineHeight: 1.4
    letterSpacing: "0.08em"
    textTransform: uppercase
rounded:
  panel: "0.75rem"
  frame: "1rem"
  modal: "1.75rem"
  pill: "9999px"
---

# Design System: Cognify NOAH

## 1. Overview

NOAH is an AI oral examiner: it asks questions aloud, listens, and grades on the
server. The interface is a quiet instrument for that job. Three audiences read it:
students sitting an exam, teachers reviewing results, and academics judging how
rigorously it examines. So the look stays calm and legible, and nothing decorative
competes with the question, the timer, or the transcript.

The world is **monochrome frosted glass**. Nearly clear white panes with a strong
backdrop blur float over a pale grey field of soft orbs and film grain. Ink is true
black, accent is black, and the only chromatic colour on the public surfaces is a
muted green and red for right and wrong answers. The one exception is deliberate:
the **performance dashboards** sit on warm cream paper and use a red, amber, green
scale, so data reads as data. The downloadable **PDF report** is its own artifact, a
grey typewriter-style document.

One typeface carries everything: **Departure Mono**, a monospaced pixel font. The
site is therefore a lo-fi technical instrument rather than a polished marketing
page, and the roundness of glass and pill buttons softens it.

## 2. Principles

1. **The exam is sacred.** No ornament near the question, timer, transcript or the
   particle swarm that shows NOAH's state.
2. **Trust is visible.** Scores, verdicts and states read plainly, with numbers in
   tabular figures. Scores are computed on the server and the UI never implies
   otherwise.
3. **NOAH's state is legible at a glance.** The swarm is dark and still while
   listening, lighter and moving when NOAH speaks.
4. **Calm over clever.** Students may be young or anxious: unambiguous copy,
   no alarm colours except for genuine problems.
5. **Pills are binding.** Buttons, fields, nav links and dropdown options are
   pill-shaped (user requirement). Panels stay crisp at 12 to 16px radius.

## 3. Colour

Defined as tokens in `tailwind.src.css` (`@theme static`). Nothing is hard-coded in
markup except a few translucent whites.

### Public surfaces (black and white)

| Token | Value | Use |
|---|---|---|
| canvas | `#F1F1F1` | Page ground, `theme-color` |
| ink | `#111111` | Text, primary button, focus ring, accent |
| ink-soft | `#2B2B2B` | Secondary headings |
| muted | `#4D4D4D` | Labels, help text (contrast 7:1 on canvas) |
| line / line-strong | black at 10% / 24% | Hairlines, dividers |
| surface | white at 38% | Glass fill |
| sunken | black at 5% | Wells, transcript box |
| ok | `#17603C` | Correct answers, pass |
| bad | `#9F2F2D` | Wrong answers, errors |

`accent` is the same black as `ink`: there is no brand hue. Selected text is black
on white; focus rings are 2px black with a 3px offset.

### The field

A fixed backdrop (`.aurora`) of three soft radial orbs in neutral greys
(`#D2D2D2`, `#BEBEBE`, `#E4E4E4`) drifting slowly (42 to 54 s loops) over a
`#FBFBFB` to `#F1F1F1` gradient, with a `feTurbulence` grain overlay at 9% in
soft-light. Each view re-tints the orbs a few steps (`data-view` on `<html>`), and
the change cross-fades through registered `@property` colours. The exam overlay
carries its own aurora.

### Dashboard paper (student and admin dashboards)

The dashboard is a cream sheet with a warm amber wash top-left and a lemon wash
top-right (`#FBF9EE`), cards at `rgb(255 254 249 / 0.88)` with warm hairlines and
amber-tinted shadows. Text uses `#1F2328` and `#656D76`. Data colour follows an
interpolated scale from red `#D1242F` at 0 through amber `#9A6700` at 50 to green
`#1A7F37` at 100. The same scale colours score text, chart points and chips.

### PDF report

Grey paper `#C7C7C5`, ink `#1A1A1A`. Data colours are the dashboard scale deepened one
step (`#A6171F`, `#7A5200`, `#14602B`) because the brighter tones fall under 3:1 on grey.

## 4. Typography

**Departure Mono** (SIL OFL 1.1, v1.500), self-hosted from `/fonts/`
(`DepartureMono-Regular.woff2` for the site, a TrueType copy for the PDF). It ships a
single weight, so:

- Nothing is bold. `font-synthesis: none`; headings are weight 400.
- Hierarchy comes from **size, case and spacing**, not weight.
- Negative letter-spacing is banned (it blurs a pixel grid). Headings use `0`.
- Labels (`.eyebrow`, badges, table heads) are 11px, uppercase, tracked at 0.08em.
- Body is 16px on a 1.6 line height. Numbers use `tabular-nums`.

| Role | Size | Notes |
|---|---|---|
| Display ("NOAH") | clamp 3.5 to 6rem, line 0.95, uppercase | Landing only |
| Headline | clamp 1.75 to 2.5rem, line 1.15 | View titles |
| Title | 1.25 to 1.5rem | Card and modal headings |
| Body | 1rem / 1.6 | Paragraphs, rows |
| Label | 0.6875rem uppercase, 0.08em | Section labels, pills, table heads |

Because the font is wide (about 0.64em per character), tight columns wrap earlier
than they would in a proportional face. Phone width was checked for overflow on the
landing, portal and admin views.

## 5. Shape and depth

- **Radii:** panel 12px, frame 16px, modal 28px, pills 9999px, `<kbd>` 4px.
- **Depth** comes from glass, not drop shadow: a lit top edge (inset white highlight),
  a soft offset shadow at roughly 16% black, and a 1px white rim. Shadows always have
  an offset and a blur; there are no zero-offset glows.

### The glass recipe (`.glass`, `.panel`, `.glass-bar`)

- Fill: white at 34% (frames 22%, popovers 90% so text behind never bleeds through)
- `backdrop-filter: blur(30px) saturate(1.9)`
- 1px white rim at 55% plus an inset 1px at 22%
- Inset top highlight, inset soft bottom shade, outer shadow `0 18px 44px -26px` at 16%
- A pointer-tracked **sheen** (`--mx`, `--my`, `--sheen`) brightens the surface and a
  **spotlight rim** lights the 1px border where the cursor is. Both are transform-free
  paint and are off for reduced motion.

## 6. Components

### Buttons (all pills, 44px minimum height)

- **Primary** (`.btn-primary`): flat `#111`, white text, hover `#333`, no shadow.
  One per screen: the action the page exists for.
- **Outline** (`.btn-outline`): clear glass with a white rim, black text.
- **Danger** (`.btn-danger`): outline in `bad`.
- **Clear** (`.btn-clear`): the landing "Launch Student Portal" pill. A seamless
  frosted white veil at 26%, blur 26px, no border, no gradient.
- Hover lifts 1px; press scales to 0.985; disabled drops to 45% opacity.

### Fields

Pill inputs, black at 5% fill with an inset shadow and a white rim; focus switches the
border to ink and lifts the fill to white at 55%.

### Navigation

A sticky glass bar. Left: the **COGNIFY** wordmark and a `NOAH AI` tag form one
button that returns to the landing page (there is no separate Home link). Right: pill
links, **Student Portal** and **Admin Dashboard**; the current view is the brightest
pill. A hamburger opens the same two links on phones.

### Badges (`.pill`)

Small uppercase mono capsules. Neutral by default; `pill-ok` (green wash),
`pill-bad` (red wash), `pill-accent` (neutral grey wash).

### Dropdown menus

Used on the admin dashboard for class and student. A pill trigger with a chevron
opens a frosted panel of pill options (90% white, scrolls past 18rem). Closes on
outside click and Esc; opening one closes the other. Options scale to any number of
classes.

### Modals

Sign-in, sign-up, admin passkey, submit confirmation and the full-screen gate: a
26% white scrim with a light blur, then a glass panel with a 28px radius.

## 7. Screens

### Landing

A split hero. Left: the "NOAH" display word, one line of copy, and the clear-glass
**Launch Student Portal** pill. Right: a large glass frame holding the live particle
swarm (Three.js, instanced). Reveal motion on entry.

### Student portal

Header with greeting, class badge, student ID and a **Dashboard** toggle beside it,
then *Switch profile* and *Log out*. Below, two glass panels:

- **Assigned oral papers.** Each row shows the title, class, question count and a
  state badge. A paper already sat shows **Attempted** with a disabled button and the
  note that a teacher must approve another attempt; once approved it shows
  **Retake approved** and **Retake exam**.
- **Past results**, newest first, with the score coloured by pass or fail.

The **Dashboard** toggle opens the performance dashboard (section 8) above the lists.

### Exam (full screen kiosk)

The exam locks into full screen with its own aurora, a thin progress rail, and a
split layout: question and answer on the left, the particle swarm on the right.
Each question has a fixed 60-second answer window with a visible clock, a mic that
stays open across pauses, a typing fallback, **Next question** and **Submit test**.
Leaving full screen covers the exam with a gate until the student returns.

### Admin dashboard

Management view: a four-cell KPI strip, a paper upload zone (PDF or photo, parsed in
the browser), the papers table, and the submissions table. On phones every table
row stacks into a labelled list.

The header carries **Student dashboard**, which replaces the page in place with:

1. Title row: "Student dashboard" with the **class** dropdown and the **student**
   dropdown directly beside it.
2. A blank state with one plain line of guidance until a student is chosen.
3. The chosen student's dashboard, then an **Attempts and retakes** list with
   **Approve retake** and **Revoke retake**, then **Download report (PDF)**.

Every registered student is listed, including those with no exams.

## 8. Performance dashboard

Shared by the student (own results) and the admin (any student). On cream paper:

- **Four figures:** exams taken, average, best score, passed. Average and best are
  coloured by score.
- **Prognosis:** one or two plain-English sentences (average, change since the first
  exam, topic to practise), revealed word by word with a blur-in.
- **Score trend:** a hand-built SVG line chart, no chart library, with a dashed green
  60% pass line and score-coloured points.
- **Answers overall:** a rounded bar split into correct, partial and wrong, with
  counts, plus a *Fix these first* list of weak-topic chips.
- **Exam breakdown:** a collapsible table, native `<details>`.

## 9. PDF report

Built client-side with jsPDF (`js/report_pdf.js`), A4, vector only, Departure Mono
embedded. Modelled on a typewritten mission report: grey paper, a column of dark
punch holes and a ruled margin on the left, `# HEADINGS` in markdown style, boxed
tables, and a `n/N` page counter at the top right.

Sections: header block (subject, student ID, class, date), `## OVERVIEW`
(Prognosis text), `### MARKS` (boxed table: metric, result, notes), `### SCORE
TREND` (chart with square points and a green pass line), `### TOPICS TO REVISIT`
(red list), `END OF REPORT`. Marks and performance only; no exam-by-exam history.

## 10. Motion

One authored moment per screen, ease-out, transform and opacity first.

- Reveal on entry via the Motion library (`data-reveal`), reduced to nothing for
  `prefers-reduced-motion`.
- Orbs drift slowly; the swarm breathes and parts around the pointer.
- Prognosis words fade in with a 12px blur over 0.55s, staggered.
- Buttons lift and press; pointer sheen follows the cursor.
- All of the above are disabled or reduced under `prefers-reduced-motion`.

## 11. Accessibility

- Contrast: body text 7:1 or better on canvas; data colours checked against their
  surface, which is why the PDF scale is deepened.
- Targets at least 44px. Focus is always a visible 2px black ring.
- Charts have text alternatives (`role="img"` with an `aria-label`, `<title>` on
  points); the answer bar announces its counts.
- Dropdowns expose `aria-haspopup`, `aria-expanded`, `role="listbox"` and `option`.
- Voice input needs a Chromium browser; others get a typing fallback with notice.
- Text over translucent surfaces: popovers are 90% opaque; panels keep a minimum
  34% white under blur so text stays readable over the orbs.

## 12. Do and don't

**Do** keep one primary button per screen, keep pills for interactive controls,
use size and case for hierarchy, colour scores with the shared scale, and reuse
`.glass`, `.panel`, `.btn-*` and `.pill` instead of new one-offs.

**Don't** add a second typeface or any bold weight, tint the public UI with a brand
hue, use gradient fills on buttons, use negative letter-spacing, put decoration near
the exam, or put the student dashboard's cream paper on public screens.

## 13. Where things live

| File | Holds |
|---|---|
| `tailwind.src.css` | Tokens, glass system, buttons, fields, nav, dashboard (`.dash*`), tables, motion; compiled to `tailwind.css` with `npm run build:css` |
| `index.html` | All markup: landing, portal, admin, exam kiosk, modals |
| `js/app.js` | View state, exam flow, both dashboards, dropdowns, retake controls |
| `js/audio_visualizer.js` | Three.js particle swarm |
| `js/report_pdf.js` | The PDF report |
| `js/voice_engine.js` | Speech recognition and synthesis |
| `fonts/` | Departure Mono (woff2, ttf) and its licence |

Rebuild the CSS after changing `tailwind.src.css` or adding Tailwind classes in
markup or in JS template strings.
