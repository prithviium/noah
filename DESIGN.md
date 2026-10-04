# Design System: Cognify NOAH — Olive Green & Beige Cream

## 1. Visual Theme & Atmosphere
A neobrutalist-retro exam terminal in a two-tone theme: heavy Olive Green display type stamped onto Beige Cream ruled
like graph paper, NOAH's particle swarm in deep olive on a light panel, one rust signal that only ever marks what is
*live* (the active view, keyboard focus, NOAH speaking, exam progress), and the same asymmetric, no-overlap layout as before — the particle intelligence lives in a
framed panel beside the copy, never behind or under it. Everything but the canvas and the two typefaces is unchanged
from the system's original "Quiet Examiner" pass: same components, same spacing, same layout rules.

- **Density:** 4 — "Daily App Balanced". Generous gutters on the landing and portal; the admin dashboard tightens to ruled rows.
- **Variance:** 7 — offset two-column splits, ruled lists instead of card grids.
- **Motion:** 6 — spring-physics reveals and quiet ambient loops; nothing decorative.

## 2. Color Palette & Roles
Two colours — **Beige Cream** (#FFF3D5) and **Olive Green** (#4D694E) — with surfaces, lines and muted text as tints
and shades of those two, plus one rust accent. Light theme only.

- **Beige Cream** (#FFF3D5) — page background: a two-tier ruled grid in olive at low opacity (a fine 16px sheet under a
  bolder 96px sheet), fixed to the viewport, reading as graph paper rather than flat colour. Static — nothing animates.
- **Cream Surface** (#FFFAEB) — panels, modal, dropdowns, and the particle panels (a lighter cream, not white)
- **Cream Sunken** (#F6E9C4) — inputs, transcript well, table hover
- **Olive Green** (#4D694E) — primary text, headings, primary button fill (cream lettering)
- **Olive Deep** (#3D5440) — hover state of olive fills, lead paragraphs
- **Muted Olive** (#587357) — secondary text, labels, metadata (4.7:1 on the cream ground)
- **Cream Line** (#E2D7B4) — 1px structural borders and dividers
- **Cream Line Strong** (#C8BC94) — outline-button borders, dashed drop zone
- **Signal Rust** (#B5481A) — the single accent; focus rings, active nav bar, live indicators, progress, the countdown's
  last 10 seconds, and the particles while NOAH speaks. Never decorative.
- **Signal Wash** (#F6E0CC) — soft fill behind accent text (the NOAH AI tag)
- **Status only:** Verdict Green (#2F7D3F / wash #DDEAC6) and Alert Red (#A8263A / wash #F4D6D2) mark pass/fail results
  and are semantic, never decorative. The green is deliberately brighter than the olive ink so they don't blur.
- **Particles:** deep olive on the light panel at rest, dim olive-grey mist, rust while NOAH speaks.

## 3. Typography Rules
- **Two families.** Display: **Archivo Black** — a single heavy-weight cut (no lighter variant exists to fall back to),
  used only for `h1`/`h2`/`h3`/`h4` that aren't also `.eyebrow` labels, so headline punch comes from the typeface
  itself, not from `font-weight`. Body/UI/mono: **Space Mono**, regular weight only, everywhere else — buttons, labels,
  inputs, tables, numbers. Hierarchy in body text still comes from size, case, tracking and color, never weight.
- **Display (NOAH):** `clamp(4.5rem, 13vw, 7rem)`, tracking normal, uppercase — capped low enough to clear the
  particle panel in the two-column landing split (see §5); the split itself starts at `lg` (1024px), not `md`, because
  below that the column is too narrow for "NOAH" at any size in this typeface.
- **Headings:** `clamp(1.5rem, 3vw, 2rem)` for page titles, `1.125rem` for section titles — same sizes as before, new
  typeface.
- **Body:** `0.9375rem` (15px), line-height 1.65, letter-spacing `0.02em`, `max-width: 65ch` for prose.
- **Micro labels:** `0.6875rem`, uppercase, tracking `0.14em`, Muted Indigo — stays in Space Mono even inside an `h3`
  (that's what the `.eyebrow` exclusion on the display-font rule is for).
- **Numbers** (scores, KPIs, dates) use `tabular-nums` so columns align; Space Mono's digits read like a retro
  calculator/terminal, which suits the theme.
- **Banned:** Inter, generic serifs, a second display typeface, bold/black `font-weight` values (the one heavy cut is
  Archivo Black's own design, not a CSS weight toggle).

## 4. Component Stylings
* **Buttons:** Pills, 44px minimum height. Primary = Olive Green fill with cream text; secondary = Cream Line Strong outline that
  darkens on hover. Tactile: 1px push-down and 0.985 scale on press. No glows, no gradients.
* **Panels:** Cream Surface, 1px Cream Line, generous 1.25–2rem radius, shadows only on floating layers (modal, widget) and
  tinted olive, never black. The particle panels use the same Cream Surface and Cream Line. Lists and tables are ruled rows with border-top dividers, not stacks of cards.
* **Inputs:** Label above, Cream Sunken fill, 0.75rem radius, 2px Signal Rust focus ring with 2px offset. Errors below the field.
* **Status badges:** Small pills — green wash for Pass, red wash for Needs Review, Sunken for neutral.
* **Loading / progress:** Exam progress is a full-width 2px hairline that fills with Signal Rust via `scaleX`.
* **Empty states:** A composed, dashed-border panel that says what to do next — never bare "No data".

## 5. Layout Principles
- Contained max-widths: 72rem for the portal, 80rem for the dashboard, centered.
- **Landing:** two-column asymmetric split (copy 5fr / particle panel 7fr), stacked on mobile with the panel below the copy.
- **Student portal:** papers (7fr) beside history (5fr). **Dashboard:** KPI strip with vertical dividers, then ruled tables
  inside `overflow-x-auto` wrappers so the page body never scrolls sideways.
- **Exam kiosk:** particle panel (5fr) beside the question and controls (6fr); stacked on mobile.
- Full-height sections use `min-h-[100dvh]` arithmetic, never `h-screen`. No overlapping elements anywhere.
- Below `lg` (1024px) every split collapses to a single column; every touch target is at least 44px.

## 6. Motion & Interaction
- Spring physics by default (`stiffness: 100, damping: 20`) for reveals; no linear easing.
- Content mounts as a staggered cascade (60ms steps) on view change and after list renders.
- Ambient loops: the status square pulses; the widget beacon pings; the particle core reacts to idle / listening / speaking.
- Only `transform` and `opacity` are animated. `prefers-reduced-motion` collapses reveals and the swarm to static.

## 7. Anti-Patterns (Banned)
- No emojis, no icons placed in front of text labels (icon-only controls are fine and always carry an `aria-label`).
- No Inter, no serif, no bold weights.
- No pure black (#000000), no neon or outer-glow shadows, no gradient fills, no second accent color.
- No overlapping elements; particles never sit behind text.
- No three-equal-cards rows; no centered hero; no more than one primary CTA per screen.
- No filler UI copy ("Scroll to explore", bouncing chevrons) and no AI-cliché marketing words.
- No unpinned third-party scripts.
