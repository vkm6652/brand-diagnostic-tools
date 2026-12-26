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
| `OPENAI_API_KEY` | Optional. If set, two AI grading passes run. If they disagree, the grade is marked for human review. |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible base URL. |
| `OPENAI_MODEL` | Optional model name. Default `gpt-4o-mini`. |
| `SERPAPI_KEY` | Optional. If set, visibility uses buyer searches that describe the service, not the firm name. |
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
- Absent after looking = 0. A blocked or unreachable source leaves the item out of the calculation.
- Below 30 of 40 points assessed: first steps, not a score.
- The Public Brand Score is labelled as based on 40 public points. It is never blended with a later verified score.
- First move follows the investment order: foundations (website, name/logo, LinkedIn), then clarity (proposition, proof, reputation, track record), then visibility. Points still to gain are still shown.
- Distinct proposition grade 3 does not depend on the three rivals. Rivals are used for rank and flags only. An item is flagged when the firm scores 0–1 and a rival scores 2–3.
- Every grade above 0 keeps a source link, extract and date.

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
