# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Three roles, all confirmed. Students sit oral exams with NOAH, answering aloud to a spoken question in a fixed window.
Teachers (the institute admin) upload test papers and review each student's result, struggling topics and audio-clarity
notes. Academicians and institute leaders judge the product and how rigorously it examines, so trust, fairness and
legibility matter as much as polish.

## Product Purpose
NOAH is an AI oral examiner. It asks a paper's questions aloud, listens to the student's spoken answer for 60 seconds
per question (or until they press Next), grades the transcript on the server against a rubric the student never sees
(an LLM first, a deterministic keyword grader as fallback), and produces a score, a topic breakdown and a clarity note.
Success is a student who can complete an exam without friction, and a teacher who can trust the result.

## Positioning
Oral assessment at the scale of a written test: a talking examiner, a live particle "brain" that shows whether NOAH is
asking, listening or speaking, and results computed on the server so a score cannot be forged from the browser.

## Operating Context
Students use a browser microphone, in full screen, on a laptop or phone; the exam locks into full screen and ends only
on completion or "Submit test". Teachers upload PDFs or photos of papers (parsed with PDF.js and OCR) and read results
in a dashboard, exporting CSV. Voice input needs a Chromium-family browser; other browsers fall back to typing.

## Capabilities and Constraints
- Stack (existing, not changing): FastAPI backend (SQLite locally, Postgres in production), vanilla JS front end, Tailwind
  CSS v4 compiled locally, Three.js particle visualizer, Web Speech API, deployed on Vercel.
- Every screen, flow and function must keep working as built; this brief changes appearance only.
- Rubrics and answer keys never reach the student's browser.
- Terminology: "paper" (a test), "attempt" (one sitting), "verdict" (per-answer result), "Submit test".

## Brand Commitments
Product name "Cognify" with the "NOAH AI" examiner. Greeting copy "Hello Student" / "Hello Admin" on the sign-in
modals. Pill-shaped buttons are a binding requirement from the user. No logo image is in use.

## Evidence on Hand
No testimonials, customer names, benchmarks or press exist; none may be invented. Real content is the exam flow itself
and the sample papers admins upload.

## Product Principles
1. The exam is sacred: nothing decorative may compete with the question, the timer or the transcript.
2. Trust is visible: results and states read plainly to a student, a teacher and a sceptical academic alike.
3. NOAH's state (asking, listening, speaking) is always legible at a glance.
4. Works for a nervous student on a modest laptop as well as a teacher on a desk.

## Accessibility & Inclusion
Reduced-motion preference is honoured; touch targets are at least 44px; keyboard focus is always visible; text must
stay readable over any translucent surface. Students may be young or anxious: calm, unambiguous states and copy.
