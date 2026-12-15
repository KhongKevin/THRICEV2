# Static game feasibility: Middle Word and Krillion

Research checked on 2026-12-13.

## Decision

Middle Word is a good fit for the existing GitHub Pages architecture. Its target, ordered word window, validation, distance calculation, and browser-local progress can all run in static JavaScript. The scheduled GitHub Actions job performs collection and generation before Vite builds the Pages artifact; visitors do not need a backend.

A full Krillion-style game is not a good static-only fit. Krillion says it builds large answer sets from dictionaries, wikis, and encyclopedias, and scores some prompts with a familiarity database while others use LLM assistance plus manual review: <https://krillion.io/faq>. Its privacy page says every submitted answer is sent to its server for checking and that shared percentile results are stored server-side: <https://krillion.io/privacy>. Static Pages could host a precomputed variant, but dynamic free-form judging, answer secrecy, shared percentiles, accounts, multiplayer, and authoritative leaderboards require a backend or serverless API plus storage.

## Implemented Middle Word model

- The collector reads the public PZL Games Middle Word page, discovers its versioned daily-word module, chooses the entry for the current `America/Chicago` date, and retains one target word. The source currently publishes its 365 entries in one roughly 23 KB module, so one HTTP download contains more than the one retained value even though only today's target enters the artifact.
- Dictionary order comes from the [Wordnik open word list](https://github.com/wordnik/wordlist), which is intended for word games and published under the MIT license. The build pins commit `46e6215d0f90356afe9c8ba4be347e7e98cb425c` so ranks cannot silently drift.
- The pinned source has 198,422 entries. After parsing its JSON-string lines and keeping lowercase ASCII words, the generator takes the target plus exactly 10,000 entries on either side. The deployed daily JSON contains 20,001 words, about 250 KB before HTTP compression.
- The full slice is necessary for offline membership checks and exact distance feedback. A payload containing only the target and two bounds could compare spelling, but it could not tell whether a guess is an accepted dictionary entry or how many entries away it is.
- Generated content is validated before an atomic replacement. A same-day rerun makes no source requests. The Middle Word collection step is non-blocking in the shared workflow; a source outage preserves the last good word file without preventing a fresh trivia deployment.

## Blockers and bottlenecks

1. **The answer is public.** [GitHub Pages is static HTML, CSS, and JavaScript hosting](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). The browser must receive the target to give earlier/later feedback, so a determined player can inspect `middle-word.json`. Hashing does not solve this because arbitrary guesses still need comparison with the target. This is the same casual anti-cheat model as the existing trivia JSON.
2. **Two upstreams must be available on a new day.** PZL Games supplies the target and raw GitHub supplies the pinned Wordnik file. The latter is about 2.4 MB and is downloaded only when a new puzzle must be generated. Vendoring the pinned list would remove that network dependency at the cost of repository size.
3. **The source contract can change.** Asset names, module syntax, publication dates, robots policy, or site availability may change. The collector fails closed, uses strict host/path allowlists, respects `robots.txt`, and keeps the prior file. Permission or a first-party target feed would be stronger than long-term scraping.
4. **The open list is not editorially curated.** Wordnik offers definitions, frequency data, and offensive/derogatory labels only in a separate licensed dataset. The open list can contain obscure, inflected, or sensitive entries. Targets remain common because they come from the source game, but boundary and accepted guess words can be unusual. Adding filters later would change every rank, so the dictionary version must change with them.
5. **Cron is best-effort.** GitHub documents that scheduled Actions can be delayed or dropped during high load, run only from the default branch, and are disabled in public repositories after 60 days without activity: <https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule>. Existing off-hour and recovery runs reduce, but cannot eliminate, this risk.
6. **Payload and hosting limits are currently comfortable.** GitHub documents a 1 GB published-site limit, a 10-minute deployment timeout, and a soft 100 GB/month bandwidth limit: <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits>. A roughly 250 KB daily word file is far below the size limit, but it is one of the largest first-load assets for this game and should remain cacheable/compressible for mobile users.
7. **Daily data still accumulates in Git history.** The live file is replaced rather than archived, but a new roughly 250 KB version is committed each day. Git delta compression should help when windows overlap, yet randomly distributed targets can still add meaningful repository history over multiple years. If growth becomes noticeable, vendor one compressed/versioned lexicon and commit only a tiny daily target/index file, or generate the window only in the deployment artifact and keep a separate recovery cache.

## If a Krillion-style game is added later

A constrained version can stay static if prompts, every accepted answer/alias, typo rules, and rarity tiers are generated in Actions and published as JSON. API or LLM credentials may be used as GitHub Actions secrets during generation, but must never enter the Pages bundle. Scores would remain client-controlled and global percentiles would have to be omitted or published as delayed snapshots.

For live free-form judging or social features, add an edge/serverless API and database. Keep the current React frontend on Pages if desired, but send answers to the API, rate-limit requests, version answer sets, log adjudication changes, and define retention/privacy behavior before collecting player submissions.
