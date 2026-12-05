---
name: Cognify NOAH
description: Astryx Stone. Flat white cards on a cool grey-lavender page, near-black for the one main action, Figtree body and Montserrat headings.
colors:
  canvas: "#F0F0F7"
  surface: "#FFFFFF"
  sunken: "#E2E2E8"
  ink: "#25252A"
  muted: "#5F5F64"
  line: "#E2E2E8"
  line-strong: "#848489"
  accent: "#25252A"
  on-accent: "#FFFFFF"
  neutral-fill: "rgb(37 37 42 / 0.06)"
  ok: "#354F31"
  ok-wash: "#D2ECCF"
  bad: "#603C37"
  bad-wash: "#FBDAD4"
  landing-key-hover: "#FE5A40"
typography:
  display:
    fontFamily: "Montserrat, Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(3.5rem, 12vw, 7.5rem)"
    fontWeight: 600
    lineHeight: 1
  headline:
    fontFamily: "Montserrat, Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    fontWeight: 600
  title:
    fontFamily: "Montserrat, Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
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
  landing-display:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif"
    fontSize: "min(42vw, 75dvh)"
    fontWeight: 700
  landing-backdrop:
    fontFamily: "'Departure Mono', ui-monospace, monospace"
    fontSize: "clamp(5rem, 19vw, 15rem)"
    fontWeight: 400
rounded:
  inner: "0.25rem"
  element: "0.5rem"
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

NOAH uses **Astryx Stone**, one of the Astryx design system's themes (`@astryxdesign/core` and
`@astryxdesign/theme-stone`, version 0.7.19). The hex values above are what Stone sets today; the
theme is the source of truth, and the CSS reads every colour, size, radius, shadow and duration from
Astryx tokens rather than from its own values.

Astryx's components are React components; NOAH is plain JavaScript, so it uses Astryx's tokens and theme
CSS, and draws its own classes (`.btn`, `.panel`, `.field`, `.pill`, `.menu`) to match Astryx's Button,
Card, TextInput, Badge and DropdownMenu.

**Key characteristics:**
- Flat white cards with a 1px hairline on a cool grey-lavender page. No blur, no glass, no gradients.
- One near-black primary button per screen; secondary buttons are a light grey fill with no border.
- Figtree for reading and Montserrat for headings, sentence case, weights 400 to 600.
- Status colour only where status is meant: green, red, yellow badges and the dashboard's data colours.

## How it is wired

- `index.html`: `<html data-astryx-theme="stone" data-theme="light">`. Stone is scoped to that
  attribute; without it the page falls back to Astryx's blue defaults.
- `tailwind.src.css`:
  - Declares the cascade layers first: `reset, theme, base, astryx-base, astryx-theme, components, utilities`.
  - Imports Astryx's tokens and `@astryxdesign/theme-stone/theme.css`.
  - Maps noah's Tailwind names to Astryx variables (`ink`, `muted`, `line`, `canvas`, `ok`, `bad`…), so
    classes like `text-muted` or `border-line` follow the theme.
- `npm run build:css` first runs `build:tokens`. That step cuts the `:root` token rules out of
  `@astryxdesign/core/dist/astryx.css` into `node_modules/.astryx/tokens.css`, because the other ~320 KB
  of that file styles React components NOAH never renders.
- Figtree and Montserrat (Latin only) are copied from the theme package into `/fonts`. Stone's code font,
  JetBrains Mono, is not copied; code falls back to a system monospace. Hindi falls back to the system's
  Devanagari font, because neither face has Devanagari.
- To change the look, swap the theme. Run `astryx theme list`, install another
  `@astryxdesign/theme-*`, change the import and the `data-astryx-theme` value, then rebuild.

## Components

- **Buttons** (`.btn`):
  - 2.5rem tall, small 2.25rem, large 2.75rem; 8px radius; 14px medium text.
  - `.btn-primary` is near-black. `.btn-outline` is the grey secondary. `.btn-danger` is a muted red fill.
  - Pressing scales the button to 0.98. Disabled buttons drop to 50% opacity.
- **Cards** (`.panel`): white, 1px border, 12px radius. Dialogs add `.float-shadow`, which is Astryx's high shadow.
- **Inputs** (`.field`):
  - White, 1px grey border, 8px radius, 2.5rem tall.
  - Hover darkens the border. Focus gives a near-black border plus a 1px ring.
  - Selects draw one chevron.
- **Badges** (`.pill`): 12px medium text, 4px radius, grey by default. `.pill-ok` is green, `.pill-bad` red, `.pill-accent` yellow (partial, practice).
- **Labels** (`.eyebrow`):
  - Small grey caption: 12px, medium weight.
  - On a heading it becomes a section title: 17px, semibold, in Montserrat.
  - On a `<label>` it becomes a field label: 14px, medium weight.
- **Menus** (`.menu`, `.menu-option`): white popover with Astryx's medium shadow. Options are 2.25rem rows, and the chosen one is ticked.
- **Dashboard** (`.dash`): a card holding grey inner cards. Scores use Astryx's data colours: shamrock-4, yellow-5 and red-4.
- **Particle swarm**: the exam's three.js swarm, greyscale, inside a card.

## Landing page (the exception)

The landing page keeps NOAH's original look on purpose, and its styles apply only inside `#view-landing`:
- the uppercase **Big Shoulders Display** "NOAH";
- the faded "Ask / Listen / Grade" words behind it, in **Departure Mono**;
- line icons in frosted chips (ask, timed, speak, mark, grade, listen);
- the drifting grey background;
- the Student/Admin keys: frosted white glass with an inner glow and a soft shadow, a black ">" tile,
  every colour flat, filling **orange (`#FE5A40`)** on hover or focus. They have no border: a 1px
  **liquid rim** (`.btn-hero::after`) is lit at the top left, fades to nothing along the sides and catches
  faint light at the bottom right, drawn over the tile and the fill. Don't put a solid border back; an
  even outline makes the keys look like paper cutouts.
  The fill is drawn in WebGL (`js/hero_buttons.js`, `FILL`); without WebGL or with reduced motion the
  CSS fallback in `tailwind.src.css` turns the key the same orange. Change both together.

Don't carry these fonts or effects into the rest of the app.

## Motion

- All motion uses Astryx's duration and ease tokens.
- Views fade in with a small rise. Menus drop in. Exam feedback settles under the answer.
- On the landing page only, Motion staggers the reveal.
- Reduced motion turns all of this off.

## Do and don't

- **Do** take values from Astryx tokens (`var(--color-…)`, `var(--spacing-…)`, `var(--radius-…)`), never hex.
- **Do** keep one primary button per screen.
- **Don't** bring back glass, blur, gradients or a second typeface outside the landing page.
- **Don't** import all of `astryx.css`. Only the token rules are needed.
