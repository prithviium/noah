---
name: Cognify NOAH
description: Astryx Neutral. Flat white cards on a light grey page, black for the one main action, Figtree throughout.
colors:
  canvas: "#F1F1F1"
  surface: "#FFFFFF"
  sunken: "#F1F1F1"
  ink: "#000000"
  muted: "#474747"
  line: "rgb(0 0 0 / 0.08)"
  line-strong: "#D4D4D4"
  accent: "#1B1B1B"
  on-accent: "#FFFFFF"
  neutral-fill: "rgb(0 0 0 / 0.06)"
  ok: "#198100"
  ok-wash: "#BCE0BB"
  bad: "#C9303A"
  bad-wash: "#FFC4BE"
typography:
  display:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(3.5rem, 12vw, 7.5rem)"
    fontWeight: 600
    lineHeight: 1
  headline:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    fontWeight: 600
  title:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
  body:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4286
  label:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
rounded:
  inner: "0.375rem"
  element: "0.625rem"
  container: "0.75rem"
spacing:
  control-height: "2.5rem"
  control-height-sm: "2.25rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  button-secondary:
    backgroundColor: "{colors.neutral-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  button-danger:
    backgroundColor: "{colors.bad-wash}"
    textColor: "{colors.bad}"
    rounded: "{rounded.element}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.container}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.element}"
    height: "{spacing.control-height}"
  badge:
    backgroundColor: "rgb(10 19 23 / 0.2)"
    textColor: "{colors.ink}"
    rounded: "{rounded.inner}"
---

# Design System: Cognify NOAH

## Overview

NOAH uses **Astryx Neutral**, the default theme of the Astryx design system (`@astryxdesign/core` and
`@astryxdesign/theme-neutral`, version 0.7.19). The hex values above are what Neutral sets today; the
theme is the source of truth, and the CSS reads every colour, size, radius, shadow and duration from
Astryx tokens rather than from its own values.

Astryx's components are React components; NOAH is plain JavaScript, so it uses Astryx's tokens and theme
CSS, and draws its own classes (`.btn`, `.panel`, `.field`, `.pill`, `.menu`) to match Astryx's Button,
Card, TextInput, Badge and DropdownMenu.

**Key characteristics:**
- Flat white cards with a 1px hairline on a light grey page. No blur, no glass, no gradients.
- One black primary button per screen; secondary buttons are a light grey fill with no border.
- Figtree for everything, sentence case, weights 400 to 600.
- Status colour only where status is meant: green, red, yellow badges and the dashboard's data colours.

## How it is wired

- `index.html`: `<html data-astryx-theme="neutral" data-theme="light">`. Neutral is scoped to that
  attribute; without it the page falls back to Astryx's blue defaults.
- `tailwind.src.css`:
  - Declares the cascade layers first: `reset, theme, base, astryx-base, astryx-theme, components, utilities`.
  - Imports Astryx's tokens and `@astryxdesign/theme-neutral/theme.css`.
  - Maps noah's Tailwind names to Astryx variables (`ink`, `muted`, `line`, `canvas`, `ok`, `bad`…), so
    classes like `text-muted` or `border-line` follow the theme.
- `npm run build:css` first runs `build:tokens`. That step cuts the `:root` token rules out of
  `@astryxdesign/core/dist/astryx.css` into `node_modules/.astryx/tokens.css`, because the other ~320 KB
  of that file styles React components NOAH never renders.
- Figtree is copied from the theme package into `/fonts`. Hindi falls back to the system's Devanagari
  font, because Figtree has no Devanagari.
- To change the look, swap the theme. Run `astryx theme list`, install another
  `@astryxdesign/theme-*`, change the import and the `data-astryx-theme` value, then rebuild.

## Components

- **Buttons** (`.btn`):
  - 2.5rem tall, small 2.25rem, large 2.75rem; 10px radius; 14px medium text.
  - `.btn-primary` is black. `.btn-outline` is the grey secondary. `.btn-danger` is a muted red fill.
  - Pressing scales the button to 0.98. Disabled buttons drop to 50% opacity.
- **Cards** (`.panel`): white, 1px border, 12px radius. Dialogs add `.float-shadow`, which is Astryx's high shadow.
- **Inputs** (`.field`):
  - White, 1px grey border, 10px radius, 2.5rem tall.
  - Hover darkens the border. Focus gives a black border plus a 1px ring.
  - Selects draw one chevron.
- **Badges** (`.pill`): 12px medium text, 6px radius, grey by default. `.pill-ok` is green, `.pill-bad` red, `.pill-accent` yellow (partial, practice).
- **Labels** (`.eyebrow`):
  - Small grey caption: 12px, medium weight.
  - On a heading it becomes a section title: 17px, semibold, black.
  - On a `<label>` it becomes a field label: 14px, medium weight.
- **Menus** (`.menu`, `.menu-option`): white popover with Astryx's medium shadow. Options are 2.25rem rows, and the chosen one is ticked.
- **Dashboard** (`.dash`): a card holding grey inner cards. Scores use Astryx's data colours: shamrock-4, yellow-5 and red-4.
- **Particle swarm**: the exam's three.js swarm, greyscale, inside a card.

## Motion

- All motion uses Astryx's duration and ease tokens.
- Views fade in with a small rise. Menus drop in. Exam feedback settles under the answer.
- On the landing page only, Motion staggers the reveal.
- Reduced motion turns all of this off.

## Do and don't

- **Do** take values from Astryx tokens (`var(--color-…)`, `var(--spacing-…)`, `var(--radius-…)`), never hex.
- **Do** keep one primary button per screen.
- **Don't** bring back glass, blur, gradients or a second typeface.
- **Don't** import all of `astryx.css`. Only the token rules are needed.
