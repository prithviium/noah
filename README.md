# NOAH

NOAH is an AI oral examiner. It asks questions aloud, listens to the student's spoken answer, and grades it on the server against a rubric the student never sees.

- **Students** sit an exam in full screen: NOAH reads each question, then listens for 60 seconds (or until the student presses *Next question*). Answers can also be typed.
- **Teachers** upload a test paper as a PDF or photo, review every student's result, see question-by-question and topic-by-topic class performance, and export all results as CSV.
- **Results are computed on the server** from the answers it graded itself, so a score cannot be forged from the browser.

A live 3D particle swarm shows whether NOAH is asking, listening or speaking.

## Tech stack

| Layer | What |
|---|---|
| Backend | FastAPI, SQLAlchemy, JWT auth (SQLite locally, Postgres in production) |
| Grading | Gemini (optional), with a deterministic keyword grader as the fallback |
| Frontend | Vanilla JS, Tailwind CSS v4 (compiled locally), Three.js, Motion |
| Voice | Browser Web Speech API (speech-to-text and text-to-speech) |
| Paper parsing | PDF.js and Tesseract.js OCR, loaded only when an admin uploads |
| Hosting | Vercel (static files plus a serverless function in `api/`) |

## Run it locally

You need Python 3.12 and Node.

```bash
# 1. Backend
python3.12 -m venv backend/venv
backend/venv/bin/pip install -r backend/requirements.txt
```

Copy `backend/.env.example` to `backend/.env` (it is gitignored) and fill it in:

```
JWT_SECRET=<output of: openssl rand -hex 32>
ADMIN_PASSKEY=<output of: openssl rand -hex 12>
# Optional
GEMINI_API_KEY=
STUDENT_SIGNUP_CODE=     # if set, students must enter this class code to sign up
DATABASE_URL=            # defaults to a local SQLite file, backend/noah.db
TRUSTED_PROXY_HOPS=0     # proxies in front of the app (see Security notes)
SUPABASE_URL=            # optional: Cognify site sign-in (see Security notes)
SUPABASE_PUBLISHABLE_KEY=
```

`JWT_SECRET` and `ADMIN_PASSKEY` have no defaults: the app refuses to start without them, or with a placeholder or a value that is too short. Optional lines left blank use their defaults.

```bash
# 2. Front-end styles (only needed after changing tailwind.src.css or markup classes)
npm install
npm run build:css

# 3. Start the server (serves the API and the front end)
backend/venv/bin/uvicorn app.main:app --app-dir backend --reload --port 8000
```

Open http://localhost:8000. Sign in as a student after creating an account, or as the owner with the passkey from `.env`. The owner adds and removes teachers in the Teachers panel at the bottom of the dashboard; teachers then sign in with their own email and password.

## Project layout

```
index.html              the single page: landing, student portal, admin dashboard, exam, modals
js/                     app controller, auth, API client, voice engine, particle visualizer, paper parser
tailwind.src.css        design tokens and components (compiled to tailwind.css)
backend/app/            FastAPI app: routers (auth, admin, papers, attempts, results, retakes, analytics), models, grading, rate limiting
api/index.py            Vercel entry point that re-exports the FastAPI app
requirements.txt        production dependencies used by Vercel
backend/requirements.txt  local and server dependencies (adds uvicorn)
PRODUCT.md, DESIGN.md   product context and the design system
```

## How an exam works

1. The student starts a paper; the server creates an *attempt* that records the paper's title and question count, and only then sends the question text. Grading reads the rubric from the paper itself, and deleting a paper drops any attempts still in progress on it.
2. For each question the browser sends the transcript; the server grades it against the stored rubric and records the result. Each question can be graded once per attempt. If an answer is partly right and there is time left, NOAH asks one short follow-up question; the reply is graded together with the first answer and can only raise that question's grade. A follow-up is checked in code so it never names an idea from the answer key the student hasn't said.
3. Finishing the attempt builds the final result from the stored grades. There is no endpoint for submitting a score.
4. A sitting has a server-side time limit: the paper's own limit if the teacher set one when publishing, otherwise 3 minutes per question. The exam screen shows the minutes left. A paper can also have opening and closing times; outside them no new sitting can start, but one already under way runs to its own limit. After that no more answers are accepted, and finishing scores any unanswered questions zero. A student who comes back to a sitting that has run out is told so, and the sitting is marked instead of resumed.
5. A teacher can publish a paper as a **practice paper**. Students can sit it as often as they like, with feedback after every answer; a practice sitting never creates a result, so it stays out of exports, analytics and the one-sitting lock, and teachers see only how many times each student practised.
6. A paper is in English or Hindi, chosen before upload. For Hindi, the paper is read with Hindi OCR (and understands प्रश्न / उत्तर / उत्तर कुंजी), NOAH listens with Hindi speech recognition and reads questions with the browser's Hindi voice, and both graders answer in Hindi (Gemini accepts Hinglish and English terms). Chrome and Edge have a Hindi voice; where a browser has none, NOAH says so and the student reads the questions on screen. The Kokoro voice is English-only, so Hindi papers use the browser voice.
7. The exam page reports leaving full screen, switching tabs and pasting. Teachers see these as an integrity log beside the result. They are flags to weigh, not penalties.

## Security notes

- Answer keys (keywords and accepted answers) are never sent to student browsers, and grading feedback never names concepts a student missed.
- Only `index.html`, `tailwind.css`, `js/` and `fonts/` are served as static files; `.env`, the database and source are not reachable over HTTP. `/docs` is off unless `ENABLE_DOCS=1`.
- Responses carry a CSP (no inline scripts; the import map is allowed by hash, so update the hash in `main.py` and `vercel.json` if you edit it), `frame-ancestors` (only NOAH itself and the Cognify site may embed it; `X-Frame-Options` is not sent because it cannot name an allowed site), HSTS and `nosniff` (`main.py`, and `vercel.json` for Vercel's static files). CDN scripts use Subresource Integrity.
- Student passwords must be 8-72 characters; emails are case-insensitive. The class must be one of Class 1-12 and a student ID is unique within its class. Set `STUDENT_SIGNUP_CODE` and give the code to your students to stop anyone else creating accounts.
- Failed-login limits (students and teachers) are counted per email and address together, plus a higher per-email cap, so one person can't lock someone out from a single address. Each attempt is counted before the password is checked, so a burst of simultaneous guesses can't slip past. Per-address limits are sized for a whole class signing in from one school network. Wrong class codes at signup are limited too. Admin sessions last 8 hours and end when `ADMIN_PASSKEY` changes.
- `JWT_SECRET` (16+ chars, 32+ advised) and `ADMIN_PASSKEY` (8+ chars) must not be placeholders; shorter-than-advised values log a warning at startup. Each server instance runs at most 16 LLM grading calls at once; past that an answer gets a 429, and the exam waits a few seconds and asks that question again.
- API responses are sent with `Cache-Control: no-store`. Unique indexes on email and (class, student ID) exist on a new database; one created before they were added needs `backend/scripts/apply_indexes.py` run once (see Deploying).
- The LLM grader receives the student's answer as untrusted JSON data, and the score is fixed by its verdict.
- Passwords are hashed with bcrypt; sessions are signed JWTs kept in `sessionStorage`, so closing the tab logs out.
- Login, signup, admin login, starting an exam and grading are rate limited, with the counters stored in the database so they hold on serverless hosting. Set `TRUSTED_PROXY_HOPS` if you deploy behind reverse proxies other than Vercel.
- `ADMIN_PASSKEY` signs in the owner, who is the only one who can add or remove teachers. With `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set, anyone who holds the admin role on the Cognify site is also signed in as owner when NOAH is embedded there; the activity log names them by their Cognify email. Removing their Cognify role does not end a NOAH session they already have (up to 8 hours). Each teacher has their own email and password, and removing one ends their session at once. Grade changes, deletions, password resets, retake approvals and teacher changes are recorded with who did them (the Recent activity list on the dashboard).
- There is no email service, so there is no self-service password reset. A teacher issues a student a temporary password from the student's dashboard, passes it on, and the student is asked to choose their own. Teachers reset by the owner removing and re-adding them. A session a student already has stays valid until it expires.

## Student data and privacy

What leaves your server, and where it goes:

- **Voice:** the browser's speech service turns speech into text (in Chrome, Google runs it). NOAH never receives or stores audio.
- **NOAH's spoken voice:** by default each browser downloads the free Kokoro voice model (about 90 MB, once, then cached) from Hugging Face, which sees the device's IP address like any download. The speech itself is made on the device; no text or audio is sent anywhere. Open NOAH with `?voice=browser` to use the browser's own voice on a device instead (`?voice=kokoro` switches back); devices in data-saver mode skip the download. Kokoro reads English questions, prepared as soon as a sitting starts; the first question may use the browser voice while it is still being made, and feedback, follow-ups and Hindi papers use the browser voice.
- **Answers:** with `GEMINI_API_KEY` set, each transcript is sent to Google's Gemini API to be graded. Check the terms of your Gemini plan for how Google may use that data before turning it on for real students.
- **Stored:** name, student ID, class, email, a password hash, every transcript with its grade and feedback, results, and the integrity log. Teachers can read all of it.
- **Consent:** signup requires accepting a plain-language notice, and the time is saved on the account (`consent_at`). Accounts created before this feature have no consent time. For students who are minors, getting a parent's or guardian's permission is the school's responsibility, not something this form replaces.
- **Deletion:** a teacher can delete a student from their dashboard. This erases the account, results, answers, transcripts, integrity log and retake approvals. The activity log keeps a line recording the deletion, with the student's name, ID and class. There is no student self-service delete or data export yet.

## Browser support

Voice answers need a Chromium-based browser (Chrome, Edge). Other browsers can still take exams by typing; NOAH tells the student so before the first question.

## Deploying

The repo is set up for Vercel: static files are served by the platform and `api/index.py` runs the backend. Set `JWT_SECRET`, `ADMIN_PASSKEY`, `DATABASE_URL` (Postgres) and optionally `GEMINI_API_KEY` as environment variables.
Set `STUDENT_SIGNUP_CODE` too: without it anyone can sign up as any class. A database created before the unique indexes existed needs `backend/venv/bin/python backend/scripts/apply_indexes.py` run once.

If the database is on Supabase, run this once after the first deploy (and again whenever a table is added):

```bash
DATABASE_URL=<production url> backend/venv/bin/python backend/scripts/enable_rls.py
```

It turns on row-level security for every NOAH table. Without it, Supabase's public API keys can read and write the tables directly, password hashes included. The backend is unaffected: it connects as the table owner.

## Tests

```bash
backend/venv/bin/pip install -r backend/requirements-dev.txt
cd backend && venv/bin/python -m pytest
```
