---
name: Cognify NOAH
description: Dark and flat, in the manner of render.com. A near-black page divided by hairlines, square corners, white for the one main action, NOAH orange used sparingly, Inter Tight for text and JetBrains Mono for technical text.
colors:
  canvas: "#0D0D0D"
  surface: "#121212"
  card: "#111111"
  sunken: "#181818"
  popover: "#161616"
  ink: "#FFFFFF"
  muted: "#C7C7C7"
  disabled: "#6E6E6E"
  line: "#272727"
  line-strong: "#3A3A3A"
  accent: "#FFFFFF"
  on-accent: "#0D0D0D"
  noah-orange: "#FE5A40"
  button-wipe: "#6C35F5"
  neutral-fill: "rgb(255 255 255 / 0.06)"
  overlay: "rgb(0 0 0 / 0.72)"
  ok: "#45C98F"
  ok-wash: "rgb(69 201 143 / 0.12)"
  bad: "#FF8C82"
  bad-wash: "rgb(255 107 94 / 0.12)"
  partial: "#E8B04B"
typography:
  hero-noah:
    fontFamily: "'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "39.6cqw"
    fontWeight: 500
    lineHeight: 0.78
    letterSpacing: "-0.06em"
  section-title:
    fontFamily: "'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(2rem, 4.4vw, 3.25rem)"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    fontWeight: 500
    letterSpacing: "-0.02em"
  body:
    fontFamily: "'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  label:
    fontFamily: "'JetBrains Mono', 'SF Mono', Monaco, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    textTransform: uppercase
    letterSpacing: "0.02em"
rounded:
  inner: "2px"
  element: "2px"
  container: "4px"
spacing:
  control-height: "2.5rem"
  control-padding: "1.25rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  button-secondary:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    border: "1px solid {colors.ink}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  button-danger:
    backgroundColor: "{colors.bad-wash}"
    textColor: "{colors.bad}"
    rounded: "{rounded.element}"
  card:
    backgroundColor: "{colors.card}"
    border: "1px solid {colors.line}"
    rounded: "{rounded.container}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  badge:
    backgroundColor: "{colors.neutral-fill}"
    textColor: "{colors.muted}"
    rounded: "{rounded.inner}"
---

# Design System: Cognify NOAH

## Overview

NOAH is dark only, styled after render.com's design language: a near-black page, 1px hairlines instead of
shadows, square corners, big tight headlines and a mono face for anything technical. It borrows the
language, not the brand: NOAH keeps its own name, words, screens and its orange (`#FE5A40`) in place of
Render's purple, and uses free fonts (Inter Tight, JetBrains Mono) in place of Render's paid ones.

Under the hood it is still **Astryx Stone** (`@astryxdesign/core` and `@astryxdesign/theme-stone`, 0.7.19).
One token block in `tailwind.src.css` re-points Stone's tokens at the values above, so every screen that
reads a token follows. Astryx's components are React; NOAH is plain JavaScript, so it uses the tokens and
draws its own `.btn`, `.panel`, `.field`, `.pill`, `.menu` classes.

**Key characteristics:**
- Near-black `#0D0D0D` page, cards one step lighter, every edge a `#272727` hairline. No soft drop shadows.
- 2px corners on buttons, fields and badges, 4px on cards. Only avatars and status dots are round.
- White solid button for the one main action, a black button with a white outline for the second.
- Orange only where something is live or worth pointing at: the "speaking" particle core, the voice
  level bars, the widget's dot, `.pill-accent`. Never as a page or button fill.
- JetBrains Mono, uppercase, for labels, table heads, IDs, scores, dates and timers.

## How it is wired

- `index.html`: `<html data-astryx-theme="stone" data-theme="dark">`, `theme-color` `#0D0D0D`.
- `tailwind.src.css`:
  - Declares the cascade layers: `reset, theme, base, astryx-base, astryx-theme, components, utilities`.
  - Imports Astryx's tokens and Stone, then overrides Stone's tokens in
    `@layer components { html[data-astryx-theme="stone"] { … } }`. That layer sits above
    `astryx-theme`, so the override always wins. Change a colour, radius or font there, nowhere else.
  - Maps noah's Tailwind names to Astryx variables (`ink`, `muted`, `line`, `canvas`, `ok`, `bad`…).
  - `--noah-orange` is the one brand colour; use `var(--noah-orange)`, not the hex.
- `npm run build:css` runs `build:tokens` first, which cuts the token rules out of `astryx.css`.
- Fonts in `/fonts` (OFL, licences alongside): Inter Tight 400/500/600 (Latin and Latin Extended) and
  JetBrains Mono 400/500 (Latin). Hindi falls back to the system's Devanagari font.
  `DepartureMono-Regular.ttf` stays only because the PDF report (`js/report_pdf.js`) embeds it.
- Hard-coded colours that live outside CSS, change them with the tokens:
  - `js/app.js` `scoreColor`: red `#FF6B5E` → amber `#E8B04B` → green `#45C98F`.
  - `js/audio_visualizer.js`: fog `#0D0D0D`, grey-white points, orange (hue 0.024) only in `speaking`.
  - The select chevron and menu tick SVGs in `tailwind.src.css` (`#C7C7C7`, `#FFF`).

## Components

- **Buttons** (`.btn`): 40px tall, 20px side padding, 15px medium text, 2px radius, 1px border slot.
  - `.btn-primary` white with black text. `.btn-outline` black with a 1px white outline.
  - Both take Render's **button wipe** in purple (`--button-wipe`, `#6C35F5`): on hover, keyboard
    focus or press a purple fill (`::before`) sweeps in from the left in 150ms and the label turns
    white; on leave it sweeps out to the right. The outline's border turns purple with it.
  - `.btn-danger` a muted red wash.
  - Pressing scales to 0.96, as on Render. Disabled drops to 50% opacity.
- **Cards** (`.panel`): `#111` with a hairline and 4px radius. Dialogs and menus get a hairline ring and a
  dark falloff (`--shadow-high`, `--shadow-med`), not a soft grey shadow. The modal backdrop is 72% black.
- **Inputs** (`.field`): `#121212`, `#3A3A3A` border, 2px radius. Focus turns the border white, no glow.
- **Badges** (`.pill`): 2px radius, a 6–12% wash. `.pill-ok` green, `.pill-bad` red, `.pill-accent` orange.
- **Labels** (`.eyebrow`): JetBrains Mono, 12px, uppercase, grey. On a heading it is a section title in
  Inter Tight; on a `<label>` a plain field label.
- **Numbers** (`.num`, dashboard stats, axes): JetBrains Mono, tabular.
- **Dashboard** (`.dash`): a card of hairline-bordered inner cards; bars 6px with square ends.
- **Particle core** (exam): grey-white on black; turns orange while NOAH speaks.

## Landing page

One long page, `max-w-7xl` wide, each part separated by a full-width hairline.

**Top bar** (`<nav>`, hairline under it): "NOAH" left; "How it works" and "For teachers" links in
the middle (hidden on phones), which glide to their sections; "AI oral examiner" in mono right.

**Hero**, at least one screen tall on desktop, two columns (`1.25fr 1fr`), stacked on a phone:
- Left, `#landingHeroContent` (`.hero-left`):
  - a giant **"NOAH"** (`h1.hero-noah`), Inter Tight 500, tracking −6%, line height 0.78. The column
    is a size container and the word's size is `39.6cqw`, so it always spans the whole column, the
    left half of the hero at desktop widths and the full width on a phone. A −0.05em left margin
    lines the N's stem up with the text below. Change the width with the column, not the font size;
  - "Exams you answer out loud." (24–32px, 500) and one grey line, "NOAH asks, listens and grades on
    the spot.";
  - **Student portal** (primary, with an arrow) and **Admin** (outline).
- Right, a live-looking **exam card** (`.exam-card`, decorative, `aria-hidden`), played on a loop by
  `js/exam_card.js` over two questions (3: sky, graded 9/10 Correct; 4: plants, 6/10 Partly correct):
  NOAH types the question, the student's answer arrives word by word with breaths at commas while
  32 orange voice bars move unevenly (each bar on its own random clock), then the grade fills, and
  the card clears for the next question. Both texts sit invisibly in the card (`.stack > .ghost`)
  so it keeps one height. Questions and answers live in the script's `QUESTIONS` list.
- One faint orange mist behind the card (`.hero-glow`), one screen tall, the counterpart of
  Render's purple light.

**Sections below the hero**, each a mono eyebrow, a section title (`.landing-h2`), then a ruled grid
(`.landing-grid` of `.landing-cell`s: cells share 1px hairlines with no gaps or shadows, and a 2% white
wash on hover):
- **How it works** (`#how-it-works`): "Three steps, all spoken." Three cells, numbered 01–03 in
  orange mono: Ask, Listen, Grade. One column on a phone.
- **For teachers** (`#for-teachers`): "Everything a teacher needs, on one page." Four cells, two by
  two: Upload any paper, English and Hindi, Every score as it lands, Review and retakes. Keep every
  claim to something NOAH already does.
- **Closing call**: "Ready when your class is." left, the Student portal and Admin buttons right
  (stacked on a phone).

App hooks the markup must keep: `#landingHeroContent`, the `[data-reveal]` items (Motion staggers them),
and the `data-view-target="student-kiosk"` / `"staff-dashboard"` buttons, which appear in the hero and
again in the closing call (the embed CSS hides one role's buttons).

## Motion

- 150ms on `cubic-bezier(0.4, 0, 0.2, 1)` for colour and press; views fade in with a small rise.
- Landing: staggered reveal, then the exam card's loop. With reduced motion the card shows question 3 finished.
- "How it works" and "For teachers" in the top bar glide to their sections (`scroll-behavior: smooth`).
- Below the hero, every `[data-scroll]` item (labels, headings, grid cells, the closing buttons) rises
  18px into place the first time it scrolls into view, staggered by `--d` across a row
  (`js/landing_motion.js`). Nothing is hidden without JS or with reduced motion.
- Reduced motion turns all of it off and shows the finished card.

## Do and don't

- **Do** take values from tokens (`var(--color-…)`, `var(--radius-…)`, `var(--noah-orange)`), never hex.
- **Do** keep one white primary button per screen.
- **Do** use mono for anything a machine would print: IDs, scores, dates, timers, table heads.
- **Don't** add soft shadows, blur, glass or rounded pills; use a hairline.
- **Don't** fill pages or buttons with orange; it marks what is live.
- **Don't** use Render's purple anywhere but the button wipe, nor its logo, fonts or copy.
