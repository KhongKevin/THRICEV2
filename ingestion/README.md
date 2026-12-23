# Automatic daily game ingestion

The GitHub Actions workflow in `.github/workflows/deploy.yml` collects the current source-backed games—Thrice, Middle Word, Daily Tens, Link, and the reconstructed crossword—validates the generated JSON, commits `public/data`, builds the frontend, and deploys GitHub Pages. This runs on GitHub's servers, so your PC may be off, asleep, disconnected, or restarting. There is no daily manual input and no personal access token stored in the repository.

## Schedule

All times use `America/Chicago`, including daylight-saving changes:

| Run | Time |
| --- | --- |
| Morning/recovery runs | 5:49, 6:49, 6:53, 7:49, and 10:49 a.m. |
| Afternoon recovery runs | 12:49, 12:53, and 1:49 p.m. |
| Daily-average snapshot | Noon |
| Stats recovery runs | Noon and the afternoon recovery runs |

An additional UTC schedule checks hourly at **11:37–20:37 UTC**, or **6:37 a.m.–3:37 p.m. CDT / 5:37 a.m.–2:37 p.m. CST**. This adds recovery opportunities after missed primary triggers, but shares GitHub's scheduler and its availability limits. Stats collection still waits until noon Central.

The workflow also runs on pushes to `main`; `workflow_dispatch` is available for optional maintenance. Once today's validated game files are saved, recovery runs skip their corresponding source requests. They still rebuild and deploy, allowing recovery from a previous deployment failure. The workflow name is **Update daily games and deploy**.

Thrice's countdown uses `America/New_York`. The collector uses that timezone for the quiz date, checks HTTP response dates throughout collection, and aborts if the source day changes midway. The schedule uses Central time; these are deliberately separate.

GitHub documents that [scheduled runs can be delayed or dropped under heavy load](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). The off-hour-minute start and multiple independent scheduled runs reduce that risk; this is not an exact-time guarantee. Public repositories can have schedules disabled after 60 days without repository activity. Normal daily quiz commits maintain activity, but a prolonged source outage, disabled Actions, or account/repository restrictions still require attention.

## How collection works

1. Open a new anonymous HTTP session with an in-memory cookie jar. Read and respect the site's `robots.txt`.
2. Read the category, clue text, round number, point value, and hidden fields from the public HTML skip form.
3. Submit the normal **I don't know** form for each clue using the same Turbo response format as the site.
4. Capture the displayed canonical answer after the third clue and follow **Next Question**.
5. Repeat for five rounds, then verify that the final recap contains every collected clue and answer.
6. Validate the complete JSON schema and source identifiers before writing published content.

A full run uses one robots request and 21 gameplay requests, spaced at least one second apart. No browser installation, keyboard automation, JavaScript execution, login, CAPTCHA solving, proxy rotation, access-control bypass, or extraction of hidden future quizzes is used. Anonymous skip submissions may be counted in the source's gameplay statistics.

Public answer reveals do not expose accepted-answer aliases, so imported rounds use empty alias arrays and the frontend's existing normalization/fuzzy matcher. The collector preserves source text rather than inferring alternate answers or generating replacement questions. JSON includes source attribution, daily identifiers, and retrieval time. The original sample remains in `example_quiz.json` for stable frontend tests.

## Middle Word collection

`python -m ingestion.update_middle_word` uses the current `America/Chicago` date and the source game's 2026-06-15 launch calendar. It reads and respects `robots.txt`, loads the public game page, discovers the single versioned `daily-words.js` module, validates its entry shape and order, and retains only the target selected for that date. The publisher currently serves all 365 entries in that small module; the generated site does not retain the other entries or the source bounds.

Dictionary ranks come from Wordnik's MIT-licensed `wordlist-20210729.txt`, pinned to commit `46e6215d0f90356afe9c8ba4be347e7e98cb425c`. Each line is JSON-decoded, non-lowercase-ASCII values are filtered, and the remainder must be strictly sorted and unique. The target must occur at least 10,000 positions from both edges. The output `public/data/middle-word.json` contains the target centered in exactly 20,001 entries plus source, dictionary, license, and commit metadata. The MIT notice is preserved in `public/data/WORDNIK-WORDLIST-LICENSE.txt`.

The updater uses HTTPS-only host/path allowlists, response-size caps, transient-only retry with `Retry-After`, full schema validation, and atomic replacement. A valid same-day file makes no network requests. The workflow marks this collector `continue-on-error`; a changed source, unavailable upstream, missing target, or unsafe response preserves the last good word file without blocking a fresh trivia deployment. Unlike trivia, daily word windows are not archived because 20,001 entries per day would grow the repository unnecessarily.

## Daily Tens collection

`python -m ingestion.update_daily_tens` checks the dated question and fetches the public category list identified by its answer type. It validates the names and confirms the list covers all ten ranked entries before replacing the published JSON. A failed or incomplete list fetch preserves the previous validated file. Same-day files from before the category list was added are refreshed on the next run.

## Link collection

`python -m ingestion.update_link` checks Word Tips' `robots.txt` and reads the public daily Connections answers page. It requires the requested Central date, a puzzle number, four categories, and 16 unique tiles before atomically replacing `public/data/link.json`. The GitHub workflow treats a source failure as optional and keeps the last validated puzzle. Same-day reruns skip the source request.

## Crossword collection and reconstruction

`python -m ingestion.update_crossword` uses the current `America/Chicago` date, checks WordFinder's `robots.txt`, and requests only the allowlisted NYT Mini answer page. Beautiful Soup extracts the ordered `.crossword-clue-entry` elements beneath the Across and Down headings. The title date must exactly match the requested date.

`crossword_grid.py` reconstructs the unknown rectangle with exhaustive row-run backtracking. Across answers are placed in their published order with blocks between separate runs. Every candidate row is immediately checked against active Down prefixes in each column and the published Down start order. Incorrect crossings and premature word endings prune that branch; failed column states are memoized. A final layout must consume every entry exactly once, match every crossing, and form one connected set of white cells. The updater numbers the starts, validates all coordinates, and atomically writes `public/data/crossword.json`.

Dimension candidates are inferred from answer counts and lengths, not fixed at 5x5, and tests include both the current offset 5x5 shape and a synthetic 6x6 rectangle. Symmetry and shape rank otherwise valid candidates. An unresolved equal-ranked ambiguity, incomplete scrape, changed markup, stale page date, or timeout preserves the previous validated file. The workflow marks this step `continue-on-error` and records the fallback in its summary.

## Reliability and failure behavior

- Timeouts, connection errors, HTTP 429, and server errors get up to three whole-session attempts with increasing backoff. `Retry-After` is respected; long rate limits are left to a later scheduled run.
- A fresh session after ambiguous request failures avoids duplicate progression in an existing game.
- Missing selectors, incorrect clue order, switched quiz IDs, missing answers, stale source content, unexpected destinations, and incomplete recaps fail closed.
- Failed collection leaves the last good `today.json` and deployed site intact. It never relabels yesterday's quiz with today's date.
- New and previous quizzes are archived under `public/data/archive/YYYY-MM-DD.json`.
- Files are written to temporary sibling files, flushed, and replaced atomically. A run interrupted after archiving can resume from that validated archive without another crawl.
- Successful reruns are idempotent: no new quiz commit and no extra crawl for the same date.
- The workflow tests, validates, and builds before committing. It uses a normal non-force push. A concurrent user push may safely reject that push; the next run uses the latest `main`.
- Deployments share a concurrency group and do not cancel in-progress runs.
- The same workflow deploys its artifact. It does not depend on its bot commit triggering another workflow; ordinary `GITHUB_TOKEN` pushes do not trigger push workflows.
- Failures and successful deployments are visible in Actions. Notification delivery depends on GitHub notification settings.

An upstream markup change or site shutdown can still require parser maintenance. No scraper can guarantee an independently operated site's structure or availability.

## Optional noon stats

`python -m ingestion.update_stats` runs after quiz collection. It only collects after noon in `America/Chicago`, and only for that local day's published quiz. It requests `/stats/week?week=YYYY-MM-DD` with the quiz week's Sunday, reads the `data-global-stats` daily averages, and selects the index relative to `data-sunday`. This also handles Sunday rollovers and avoids the source's not-yet-available daily recap. Personal scores and all-time category averages are not used. The parser checks the date range, missing values, and a finite score between 0 and 15.

The first valid daily snapshot is preserved on subsequent runs. It is written atomically to `public/data/stats.json` and archived separately under `public/data/stats-archive/`. The file contains the quiz date, source, score out of 15, and capture timestamp. A recovery run may capture later than noon; the UI shows the actual capture time. No estimated average is substituted for unavailable source data.

The workflow marks this step `continue-on-error: true`, so even an unexpected stats failure does not prevent building, committing, or deploying the game. The frontend loads stats independently, ignores wrong-date snapshots, and remains playable before noon or when stats are missing. A request timeout or missing file cannot block the answer controls.

To test the optional updater locally, after installing the same ingestion requirements:

```sh
python -m ingestion.update_stats
```

Before noon this exits successfully without requesting source stats. Unit tests exercise noon eligibility in both standard/daylight time, date-to-chart alignment, missing/malformed values, retry behavior, idempotence, and preservation of quiz files on failure.

## Local maintenance (optional)

GitHub installs everything automatically. React still consumes only static JSON and needs no Python runtime. To run ingestion locally with Python 3.11+:

```sh
python -m pip install -r ingestion/requirements.txt
python -m unittest discover -s ingestion/tests -v
python -m ingestion.update_quiz
python -m ingestion.update_middle_word
python -m ingestion.update_daily_tens
python -m ingestion.update_crossword
```

On Windows, use `py` in place of `python` if that is your launcher. To check live collection without changing the site's data:

```sh
python -m ingestion.update_quiz --data-dir .qa/live-data
```

Synthetic parser tests cover full HTML/Turbo templates, all five rounds, changed markup, cross-host links, repeated clues, midnight rollover, retries, stale quizzes, idempotence, corrupt files, and interrupted writes. They do not contact the live site.

## Validation only

These offline commands do not collect anything:

```sh
npm run validate
node ingestion/validate-quiz.js ingestion/example_quiz.json
node ingestion/validate-middle-word.js public/data/middle-word.json
node ingestion/validate-daily-tens.js public/data/daily-tens.json
node ingestion/validate-crossword.js public/data/crossword.json
python ingestion/validate_quiz.py public/data/today.json
python ingestion/validate_middle_word.py public/data/middle-word.json
python ingestion/validate_daily_tens.py public/data/daily-tens.json
python ingestion/validate_crossword.py public/data/crossword.json
```

The trivia validators require a real ISO date, title, five unique rounds, categories, answers, alias arrays, and three questions worth `3, 2, 1`. The Middle Word validators require a centered, strictly sorted and unique word window plus pinned source/dictionary provenance. All exit nonzero on invalid input.
