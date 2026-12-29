# Public Brand Score — stages 1 to 5

This is the first website for the brand diagnostic. A promoter enters the firm, confirms three rivals, receives a free Public Brand Score, and can unlock a public-evidence report.

Stages 6 (Verify), 7 (Act) and 8 (Continue) are later work. They appear only as labelled placeholders.

## Run locally

On this Windows machine, Node.js 22.5 or later is required (`node:sqlite` is built in).

```powershell
cd "E:\AI Marketing Manager\Brand Diagnostic Tools\website"
npm install
npm test
npm start
```

Open [http://127.0.0.1:4520](http://127.0.0.1:4520).

The server binds to `0.0.0.0` and reads `PORT` from the environment. If `PORT` is unset, it uses 4520.

## Environment variables

Copy `.env.example` if you want a reminder of the names. The app reads the process environment; it does not load a `.env` file by itself.

| Variable | Role |
| --- | --- |
| `PORT` | Listen port. Default 4520. |
| `OPENAI_API_KEY` | Optional. If set, two AI grading passes run, each must quote its evidence; the buyer's ten-second view, the AI-recommendation check and draft propositions also use it. |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible base URL. |
| `OPENAI_MODEL` | Optional model name for pass 1 and the insights. Default `gpt-4o-mini`. |
| `OPENAI_MODEL_2` | Optional, recommended. A different model for grading pass 2, so the passes do not share blind spots. |
| `SERPAPI_KEY` | Optional. Enables buyer-search visibility (10 searches per assessment, checked for the firm and every rival), suggested rivals, and directory and news lookups for reputation. |
| `GOOGLE_PLACES_KEY` | Optional. Adds the Google Business Profile rating and review count to reputation and name checks. |
| `RENDER_SCRIPT_SITES` | Optional. Set to `0` to stop rendering script-built sites in a headless browser when Playwright is installed. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Read if present. Live Razorpay checkout is still stubbed. |
| `REVIEW_TOKEN` | Optional. If set, `/review` needs this token. |

## What is live vs stubbed

| Piece | This version |
| --- | --- |
| Website collection | Live path tries to read the public website. Sample firms use stored evidence. |
| AI grading | Live only when `OPENAI_API_KEY` is set. Otherwise a deterministic rules grader labels grades as provisional. |
| Search / visibility | Live only when `SERPAPI_KEY` is set. Otherwise visibility stays unchecked. Ranks are not invented. |
| LinkedIn | Not scraped. The founder pastes company and leadership text, or skips and LinkedIn stays unchecked. |
| Payments | Stubbed. A labelled **Test unlock (no live payment)** path completes the flow locally. |
| PDF | Generated after unlock and stored in `website/data/pdfs`. |
| Calculator | Plain code, no AI. |

## Scoring

Public items and weights, total 40: Proof 7, Distinct proposition 6, Website 6, Public reputation 5, Visibility 5, Track record 5, LinkedIn 4, Name and logo 2.

- Grade each item 0 to 3.
- Item points = weight × grade / 3.
- **Rounding rule:** item points are rounded half-up to 1 decimal place. Points earned and points assessed are the sums of those figures. Public Brand Score = points earned / points assessed × 100, rounded half-up to the nearest whole number. The docket example earns 20.7 of 40 and scores 52.
- Absent after looking = 0. A blocked or unreadable source (including a site built by scripts that could not be rendered) leaves the item out of the calculation.
- Below 30 of 40 points assessed: first steps, not a score.
- The Public Brand Score is labelled as based on 40 public points. It is never blended with a later verified score.
- **First move (hybrid rule):** the first item with points to gain in the investment order (foundations: website, name/logo, LinkedIn; then clarity: proposition, proof, reputation, track record; then visibility) — unless a rival is clearly ahead (firm 0–1, rival 2–3) on an item with more points to gain, in which case that item comes first. Visibility is never chosen ahead of a weak proposition.
- **Rank** uses only the items assessed for every firm, so an item checked for one firm but not another (for example LinkedIn) cannot tilt the rank. The basis is shown with the rank.
- Distinct proposition grade 3 is absolute: a clear customer, a clear offer and a specific claim a buyer can repeat. Rivals are used for rank, flags, the item grid and the shared-claims analysis, not for this grade.
- Every grade above 0 keeps a source link, the extract that was graded, the date, and a supporting quote.

## Grading

- **Rules grader** (always runs): generic signals for each item, in `src/signals.js` and `src/grader.js`. No sample-firm vocabulary. Dates are judged against the current year.
- **AI grader** (with `OPENAI_API_KEY`): two passes, ideally on different models. A grade above 0 is accepted only if its quote appears verbatim in the evidence. If the passes disagree, a quote is invalid, or agreed AI grades differ from the rules by 2 or more, the item is **disputed** and needs a person.
- **Unlock gate:** the paid report cannot be unlocked while any grade (firm or rival) is disputed. The API returns `409` until a reviewer sets the grade at `/review`.

## Report contents

- **Free:** score and coverage, strength, largest gap, first move with its reason, rank with its basis, an item-by-item grid against the three rivals, what a buyer sees on the homepage in ten seconds, and whether an AI assistant names the firm.
- **Paid** (kept on the server until unlock): each top gap with the firm's own evidence and what the best rival shows; research principles; claims shared with rivals plus draft propositions; buyer-question coverage against rivals; buyer-search positions, directory ratings, news and AI answers; a 90-day plan with owner and a "done when" test for each action; a day-90 re-score.

Worked calculator check: grades proposition 1, reputation 1, visibility 1, LinkedIn 1, proof 2, website 2, track record 2, name/logo 3 earn 20.7 of 40 and a public score of 52.

## Sample and live paths

- Start page: **Try a sample firm** for Narmada Plant Services, or Sample Thin Presence Co (blocked website, first steps instead of a score).
- Live path: enter a real firm name, website and LinkedIn URL. Collection runs in the background; the page polls for status.

## Internal review

Open [http://127.0.0.1:4520/review](http://127.0.0.1:4520/review) to list assessments and provisional or disputed grades.

## Data

SQLite file: `website/data/brand-diagnostic.db`. PDFs: `website/data/pdfs`.

Render’s filesystem is ephemeral. Before hosting there, move the database to Render Postgres (or similar) and PDFs to object storage.

## Not in this version

- Render deploy
- Live Razorpay checkout and tax invoices
- LinkedIn scraping or a licensed LinkedIn source
- Stages 6–8, except placeholders
- Verified Brand Score
