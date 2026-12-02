---
name: Cognify NOAH
description: Nearly clear liquid-glass panes over a pale cool field, deep blue-slate ink, one azure for what is live.
colors:
  canvas: "#E8F1FA"
  field-top: "#F5F9FE"
  ink: "#14213B"
  ink-soft: "#2A3A5A"
  muted: "#435779"
  line: "rgb(20 33 59 / 0.10)"
  line-strong: "rgb(20 33 59 / 0.24)"
  accent: "#1553D6"
  accent-wash: "rgb(21 83 214 / 0.12)"
  ok: "#17603C"
  ok-wash: "rgb(31 122 77 / 0.14)"
  bad: "#B3263E"
  bad-wash: "rgb(179 38 62 / 0.12)"
  glass-fill: "rgb(255 255 255 / 0.26)"
  glass-fill-frame: "rgb(255 255 255 / 0.18)"
  glass-rim: "rgb(255 255 255 / 0.72)"
  sunken: "rgb(20 33 59 / 0.05)"
  smoked-navy-top: "rgb(48 74 124 / 0.9)"
  smoked-navy-bottom: "rgb(20 33 59 / 0.94)"
  orb-sky: "#A6CDF8"
  orb-mint: "#AEE6D2"
  orb-periwinkle: "#C9BFF5"
typography:
  display:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3.5rem, 12vw, 6rem)"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "0"
  headline:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.01em"
  title:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.01em"
  body:
    fontFamily: "'Hanken Grotesk', ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "'Departure Mono', ui-monospace, 'SF Mono', Menlo, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.005em"
rounded:
  panel: "1.5rem"
  frame: "2rem"
  modal: "1.75rem"
  pill: "9999px"
spacing:
  control-height: "2.75rem"
  nav-height: "2.5rem"
  button-x: "1.75rem"
  button-x-sm: "1.25rem"
  field-x: "1.125rem"
components:
  button-primary:
    backgroundColor: "{colors.smoked-navy-bottom}"
    textColor: "#FFFFFF"
    rounded: "{rounded.pill}"
    height: "{spacing.control-height}"
    padding: "0 1.75rem"
  button-secondary:
    backgroundColor: "rgb(255 255 255 / 0.2)"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "{spacing.control-height}"
    padding: "0 1.75rem"
  button-danger:
    backgroundColor: "rgb(255 255 255 / 0.2)"
    textColor: "{colors.bad}"
    rounded: "{rounded.pill}"
    height: "{spacing.control-height}"
    padding: "0 1.75rem"
  glass-pane:
    backgroundColor: "{colors.glass-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  glass-frame:
    backgroundColor: "{colors.glass-fill-frame}"
    textColor: "{colors.ink}"
    rounded: "{rounded.frame}"
  field:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "{spacing.control-height}"
    padding: "0.625rem 1.125rem"
  chip:
    backgroundColor: "rgb(255 255 255 / 0.4)"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "0.125rem 0.75rem"
  nav-link:
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "{spacing.nav-height}"
    padding: "0 1.125rem"
  nav-link-current:
    backgroundColor: "rgb(255 255 255 / 0.62)"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
---

# Design System: Cognify NOAH

## Overview

**Creative North Star: "Glass Ply Over a Tinted Board"**

Every surface is a pane of nearly clear glass lying over a pale, softly coloured board. Nothing is a solid box: panes are 18 to 26 percent white, blur and saturate what is behind them, carry a 1px white rim and a lit top edge, and cast a soft offset shadow. The only rank between surfaces is how clear a pane is; the sign-in modal and the voice widget are the topmost plies. The board behind is a near-white vertical gradient with three large radial orbs (sky, mint, periwinkle) that drift slowly, and whose hue shifts per view so place is felt rather than labelled.

The mood is calm, light and considered. Ink is deep blue-slate, headings are Big Shoulders Display 700 in capitals and body text is Hanken Grotesk at 400 and 500, and the single azure accent is held for what is live. The look was applied to an unchanged layout and unchanged behavior: this system is a skin over the existing structure, not a new information architecture.

**Key Characteristics:**
- Translucent white panes, 1px white rim, inset top highlight, soft offset shadow, pointer-tracked sheen.
- Pale cool board with three drifting orbs; hue cross-fades between views over 1.1s.
- Pill geometry for every control; panes use 1.5rem and 2rem radii.
- Primary action is smoked navy glass; secondary is clear glass; danger is clear glass with red text.
- Selected navigation is the brightest glass pill, not an accent fill.
- One typeface, two weights, tight negative tracking on headings only.

## Colors

A pale cool field, deep blue-slate ink, and a single azure; every panel colour is a translucent white over the board rather than a solid.

### Primary
- **Live Azure** (accent, #1553D6): the one accent. Caret, selection fill, focus ring (2px, 3px offset), the status dot, the partial-score count, `pill-accent`, and the field's focus border. It marks what is live or active; never a surface fill for decoration.

### Secondary
- **Smoked Navy Glass** (smoked-navy-top to smoked-navy-bottom, a 180deg gradient of rgb(48 74 124 / 0.9) to rgb(20 33 59 / 0.94)): the primary button and the round widget toggle. A dark glass, not a flat navy.

### Neutral
- **Deep Blue-Slate Ink** (ink, #14213B): body and headings; also the colour of the idle particle swarm.
- **Ink Soft** (ink-soft, #2A3A5A): secondary prose inside glass notes.
- **Muted Slate** (muted, #435779): labels, placeholders, inactive nav, chip text.
- **Board Canvas** (canvas, #E8F1FA) over **Field Top** (field-top, #F5F9FE): the page ground the orbs sit on.
- **Hairline** (line, ink at 10%) and **Hairline Strong** (line-strong, ink at 24%): ruled rows and dashed drop-zone borders.
- **Glass Fill** (glass-fill 26% white; glass-fill-frame 18% white for the largest frames) with **Glass Rim** (72% white). **Sunken** (ink at 5%) for wells and fields.
- **Orbs** (orb-sky #A6CDF8, orb-mint #AEE6D2, orb-periwinkle #C9BFF5): the three board hues, remapped per view (below).

### Status
- **OK Green** (ok, #17603C) and **Alarm Red** (bad, #B3263E), each with a 12 to 14 percent wash for chips and notices. Red also colours the danger button text.

### Per-view hue
Set by `document.documentElement.dataset.view`; the three registered custom properties `--f1/--f2/--f3` cross-fade over 1.1s.
- Landing (default): sky, mint, periwinkle.
- Student portal (`student-kiosk`): mint leads, sky, aqua (#B9ECEF).
- Admin dashboard (`staff-dashboard`): periwinkle (#BAC6F6) leads, sky, lilac (#D9C9F5).
- Exam (full-screen kiosk's own board): aqua (#A9DDEE), mint (#B4EAD9), periwinkle (#B7C9F7); fixed, not driven by the view attribute.

### Named Rules
**The One Live Colour Rule.** Azure means live: focus, the status dot, a speaking NOAH. It does not decorate headings, panes or hover states.
**The Tinted Board Rule.** Hue lives on the board behind the glass, never in the pane fill. Panes stay white-translucent so the board's hue comes through them.

## Typography

**Heading font:** Big Shoulders Display 700, always uppercase (fallback Arial Narrow, ui-sans-serif, system-ui). **Body font:** Hanken Grotesk (fallback ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif). **Label and number font:** Departure Mono (fallback ui-monospace, SF Mono, Menlo). All three are SIL OFL and self-hosted.

**Character:** Tall, condensed capitals for headings over a quiet, even sans for reading. Body text steps from 400 to 500; only headings use 700, in Big Shoulders Display.

### Hierarchy
- **Display** (700, clamp(3.5rem, 12vw, 6rem), 0.95, 0): the NOAH wordmark on the landing, set uppercase. Large score figures use clamp(4rem, 12vw, 7rem) at 400/500 with tabular numerals.
- **Headline** (700, clamp(1.75rem, 4vw, 2.5rem), tight): view titles such as the student greeting and the dashboard heading. Question text in the exam uses clamp(1.375rem, 2.6vw, 2rem).
- **Title** (700, 1.25rem to 1.5rem): pane and modal headings.
- **Body** (400, 1rem, 1.6): running text; 0.875rem and 0.75rem appear inside wells and notes.
- **Label** (500, 0.8125rem, 0.005em, sentence case, muted): the `.eyebrow` helper as built, used for the live status chip and for definition-list captions. It is a plain small caption.

### Named Rules
**The Two Weights Rule.** 400 for reading, 500 for everything that needs emphasis. No bold, no light.
**The Numerals Rule.** Tables, scores and KPIs use tabular numerals.

## Layout

The layout is the pre-existing one and was deliberately not changed by the restyle. Views switch in place under a sticky glass header bar. The landing is a two-column composition: headline and one primary pill on the left, a large glass frame holding the particle swarm on the right (46dvh tall on small screens, up to min(72dvh, 640px) at md). The exam screen pairs a sticky glass particle frame (34dvh on phones, full height minus header at lg) with the question and transcript pane. The dashboard opens with a KPI strip (2 columns, 4 at lg) of hairline-separated cells inside one glass-edged panel, followed by upload and results panes.

Spacing is Tailwind's 4px scale; controls are 2.75rem tall (nav 2.5rem), pane padding runs 1rem to 2.5rem, modals 2rem to 2.5rem. The main breakpoint is 1024px (lg).

On phones, wide dashboard tables scroll sideways inside their panes, with left and right edge-shadow gradients (0.9rem wide, ink at 20 percent) that move with the scroll and disappear when the table fits.

## Elevation & Depth

Depth is a hybrid: translucency and blur do the layering, a soft offset shadow does the lift. Panes are never opaque and never get hard shadows.

### Shadow Vocabulary
- **Pane** (`inset 0 1px 0 rgb(255 255 255 / 0.9), inset 0 -1px 0 rgb(255 255 255 / 0.25), 0 18px 40px -22px rgb(20 33 59 / 0.32)`): `.glass`, `.panel`.
- **Header bar** (`inset 0 -1px 0 rgb(255 255 255 / 0.5), 0 14px 34px -26px rgb(20 33 59 / 0.35)`): lit lower edge only; no side or top rim.
- **Float** (`inset 0 1px 0 rgb(255 255 255 / 0.9), 0 30px 70px -28px rgb(20 33 59 / 0.45)`): modals and the voice widget window.
- **Primary button** (`inset 0 1px 0 rgb(255 255 255 / 0.42), inset 0 -1px 0 rgb(0 0 0 / 0.22), 0 10px 22px -10px rgb(20 33 59 / 0.6)`).
- **Clear button** (`inset 0 1px 0 rgb(255 255 255 / 0.9), inset 0 -1px 0 rgb(255 255 255 / 0.2), 0 8px 18px -12px rgb(20 33 59 / 0.35)`).
- **Well** (`inset 0 1px 2px rgb(20 33 59 / 0.08), inset 0 0 0 1px rgb(255 255 255 / 0.45)`): sunken transcript and drop areas.

Backdrop recipe: panes blur 22px and saturate 1.7; buttons blur 14px and saturate 1.6; wells and washes blur 14px at 1.5; fields blur 10px.

**Specular sheen.** On `.glass`, `.panel`, `.btn` and `.nav-link`, a radial white highlight (14rem) follows the pointer through `--mx/--my` and fades in on hover (`--sheen` 0 to 1, 0.4s spring ease); a static 135deg white gradient corner is always present. Sheen is skipped on touch devices and under reduced motion; on dark buttons it is toned to 40 percent.

### Motion
- Orbs drift on 42s, 54s and 48s alternating ease-in-out loops (translate plus scale).
- Hue cross-fade between views: 1.1s ease.
- Reveals: on the landing page only, elements marked for reveal rise 16px and fade in on a spring (stiffness 100, damping 20) staggered by 70ms, via Motion. Inside the app, lists never stagger: a view (portal, dashboard, a student's page, the exam result) arrives once as a whole, 240ms, fading up 8px.
- Tokens: hover in 150ms, out 120ms, press 90ms, a menu 200ms, one ease-out cubic-bezier(0.2, 0.8, 0.2, 1); no overshoot.
- Buttons lift 1px on hover (mouse only, never left floating after a tap) and press down 1px at 0.985 scale.
- Menus (class and student pickers) open with a 6px drop and fade; their chevron turns over while open; options are flat rows, the chosen one ticked; arrow keys, Home and End move through them and Escape returns to the button.
- Selects carry one drawn chevron, 1.125rem in from the right, in every browser.
- Focus: a 2px ink ring 2px off the control, drawn at once; fields instead take an ink border and a 3px soft ring (140ms).
- Exam feedback settles in under the answer it judges (200ms); while an answer is being marked the clock stands empty and a 14px spinner says so.
- Reduced motion: orb drift, hue transition, button and nav transitions, the sheen, Motion reveals, view arrivals and menu drops are all disabled (colours still change); the status pulse and ping are stopped.

### Named Rules
**The Clearest Ply Rule.** The farther forward a surface sits, the clearer it should be. Modals and the widget are the topmost plies; they must not read as opaque white. The sign-in modal holds this: a 34 percent white pane over a sky-tinted 30 percent scrim with cool-tinted clear fields.
**The Soft Shadow Rule.** Shadows are large-blur, negative-spread, ink-tinted. No hard offset blocks.

## Shapes

Everything interactive is a pill (9999px): buttons, fields, chips, nav links, the status chip. Panes are generously rounded: 1.5rem for `.panel`, 2rem for `.glass` frames, 1.75rem for modals; the widget toggle is a full circle. Borders are 1px white at 70 to 90 percent on glass, and ink at 10 to 24 percent on rules and drop zones. The KPI strip is the one place with hairline cell dividers instead of separate panes. Smaller notes and wells use rounded-xl.

## Components

### Buttons
- **Shape:** full pill, 2.75rem tall, 1.75rem horizontal padding (small: 1.25rem, 0.875rem text), 0.9375rem at weight 500.
- **Primary:** smoked navy glass, white text, 28 percent white rim. One per screen.
- **Secondary:** clear glass (20 percent white), ink text, 85 percent white rim; hover raises fill to 40 percent.
- **Danger:** same clear glass, text in Alarm Red.
- **Hover / Focus:** lift 1px, shadow deepens, sheen follows pointer; focus is a 2px azure outline with 3px offset. Disabled drops to 45 percent opacity.

### Chips
- Pill, 0.8125rem 500, 40 percent white fill with white rim, muted text. Variants: ok (green on 12 percent green), bad (red on 12 percent red), accent (azure on 12 percent azure).

### Cards / Containers
- **Pane (`.panel`)** 1.5rem radius; **frame (`.glass`)** 2rem radius, lighter 18 percent fill; **header bar** full width, sticky, bottom edge only.
- Fill, blur, rim and shadow as in Elevation & Depth. Modals add a 55 percent white fill (`bg-white/55`) and the Float shadow.

### Inputs / Fields
- Pill, 2.75rem tall, ink at 5 percent fill, 70 percent white rim, inset shadow, 10px blur. Hover lifts fill to 40 percent white; focus turns the border azure and the fill to 55 percent white. Placeholder is Muted Slate.

### Navigation
- Pill links, 2.5rem tall, 500 weight, muted at rest, ink on hover. The current view (`aria-current="page"`) is the brightest glass pill: 62 percent white, 90 percent white rim, lit top edge, soft shadow. No accent fill.

### Particle Swarm (signature)
- A three.js instanced swarm inside a clear glass frame. At rest and while listening it is dark blue-slate (HSL hue 0.6, saturation 0.55, lightness 0.10 to 0.24 pulsing); while NOAH speaks it turns azure (HSL 0.617, 0.88, 0.46 to 0.56). Particles part around the cursor; repulsion is off under reduced motion.

## Do's and Don'ts

### Do:
- **Do** build every new surface from the glass recipe: translucent white fill, backdrop blur with saturate, 1px white rim, inset top highlight, soft offset shadow.
- **Do** keep one smoked-navy primary pill per screen; make secondary actions clear glass.
- **Do** mark the current view with the brightest glass pill.
- **Do** colour the board, not the pane: add hue through the view orbs.
- **Do** check text contrast on any pane over the busiest part of the board; the exam screen must stay legible.
- **Do** keep reduced-motion parity for any new drift, transition or sheen.

### Don't:
- **Don't** use solid or near-opaque white panes, hard-edged boxes, or flat cards; nothing is a solid box.
- **Don't** use hard offset or block shadows.
- **Don't** introduce a second typeface, or weights outside 400 and 500.
- **Don't** spend the azure on decoration or on a nav selection fill.
- **Don't** add rectangular or square buttons; controls are pills.

### Known open items (honest state of the build)
- Resolved after review: the sign-in modal and the clear secondary pills (now a white-to-sky gradient) read as glass; keep new top-ply surfaces at or below roughly 34 percent white.
- Phone dashboard tables scroll horizontally inside their panes, signalled by edge shadows; this is a stopgap for wide tables, not a responsive table pattern.
- The azure accent is #1553D6 in CSS but the particle code comment and speaking colour derive from #1C64F2 (HSL 0.617), the earlier brief value. The two blues are close but not the same; the CSS token is canonical.
