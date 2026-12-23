# 3 o'Clock — daily games

A static React + Vite site with six daily games: Trivia, Middle Word, Five Letters, Daily Tens, Crossword, and Color Picker. GitHub Actions imports the source-backed games and deploys the site automatically. Five Letters and Color Picker select their challenges by Central date. Every game runs without a gameplay backend, database, account, or API key.

## Local development

Use Node.js **22.12+** (Node 24 LTS is recommended and used by the deployment workflow).

```sh
npm install
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173/`.

## Production test

```sh
npm test
npm run build
npm run preview
```

Preview normally runs at `http://localhost:4173/`. The production output is entirely contained in `dist/`. The build validates every imported game file before compiling. There are only four direct dependencies: React, React DOM, Vite, and Vite's React plugin. Node is a development/build tool, not a gameplay server.

`npm test` uses Node's built-in test runner. It checks trivia answer matching and all 1,024 score combinations, Middle Word behavior, Five Letters scoring, Daily Tens matching, crossword geometry/progress, routing, reset behavior, and save recovery. Python's test suite covers each source parser and updater, including 5x5 and larger crossword reconstruction.

## How the game works

- Correct on clue 1: **3 points**; clue 2: **2 points**; clue 3: **1 point**.
- A wrong answer or **I don’t know** advances to the next clue. The answer stays hidden until the round ends.
- Three misses earn **0 points** and reveal the answer.
- Use **Continue** after each round and **See results** after round five.
- Submit with Enter or the button. Empty guesses do nothing. Transitions briefly disable controls and stale actions are ignored to prevent duplicate submissions.
- Progress saves automatically in this browser. **Restart Game** and **Play Again** require confirmation before erasing today's attempt and today's history entry; earlier history is kept.
- After a miss or pass, previous clues and your guesses stay visible below the answer form. Each round's points appear in the five-round dot scoreboard.
- The final recap includes all 15 clues, canonical answers, your guesses and passes, and clues you did not need. Guess history is saved locally from this version onward. Older attempts retain their scores and show when a guess was not recorded.

## Quiz data

`public/data/today.json` is the trivia frontend content contract. It is updated automatically from the public Thrice game. The original sample dated **2026-09-30** remains in `ingestion/example_quiz.json` for testing. The date in the published JSON is authoritative: the app shows that quiz even if the computer's current date is different. Source metadata records attribution, quiz identifiers, and retrieval time.

Each quiz is an object with a real `YYYY-MM-DD` date, a title, and exactly five rounds. Each round has a unique positive integer or nonempty string `id`, a nonempty `category`, a canonical `answer`, an `aliases` array (which may be empty), and exactly three clues ordered by point values **3, 2, 1**. Every clue has nonempty `question` text.

Example of one round (the full quiz must have five):

```json
{
  "id": 1,
  "category": "History",
  "answer": "George Washington",
  "aliases": ["Washington"],
  "clues": [
    { "points": 3, "question": "Hard clue here." },
    { "points": 2, "question": "Medium clue here." },
    { "points": 1, "question": "Easy clue here." }
  ]
}
```

See `ingestion/example_quiz.json` for a complete example.

## Middle Word

Open `#/middle-word` or use the shared navigation bar. The browser title is **Middle Word — 3 o'Clock**. Hash routes keep both pages bookmarkable on GitHub Pages.

Each daily puzzle ships a strictly sorted 20,001-word window: the target at index 10,000 and exactly 10,000 dictionary entries on each side. A listed guess strictly inside the active bounds uses one of ten turns. A miss reports whether it sorts before or after the target, shows the exact list distance, and replaces that boundary. Missing, repeated, and out-of-window words do not use a turn. Progress is stored under `3-oclock:middle-word:v1` and reconstructed from accepted words.

`public/data/middle-word.json` is generated from one daily target published by [Middle Word by PZL Games](https://pzlgames.com/games/middleword/) and a pinned [Wordnik open word list](https://github.com/wordnik/wordlist). This is an independent implementation with its own dictionary ranks and starting bounds; it does not reproduce PZL Games' private/full lexicon. Wordnik's MIT notice is deployed at `public/data/WORDNIK-WORDLIST-LICENSE.txt`.

### Answer matching

`src/utils/answerMatcher.js` lowercases, strips punctuation and diacritics, and collapses whitespace. It checks the canonical answer and aliases, then accepts meaningful whole-word subsets of multi-word answers in any order. For `Patrick Star Jane`, `Patrick`, `Star Jane`, and `Patrick Jane` all work. At least one guessed word must have three characters; filler-only guesses such as `the` do not count, unrelated extra words are rejected, and arbitrary character substrings do not match. Typo tolerance uses normalized Levenshtein similarity with adjustable `SIMILARITY_THRESHOLD = 0.72`; fuzzy token matching requires five-character words. Very short answers and numeric differences remain conservative. This intentionally generous matching may accept more answers than Thrice itself.

## Five Letters

Open `#/five-letters` to guess the daily five-letter word in six tries. Each letter is marked as correct in its spot, present in a different spot, or absent. Progress saves in the browser and a new answer becomes available at midnight Central. The browser gets the answer rotation as part of the static site, so it can be inspected in the JavaScript bundle.

The shipped `public/data/five-letter-words.txt` uses the same pinned MIT-licensed Wordnik source as Middle Word. Run `node ingestion/build-five-letter-list.js` to regenerate it. Regular site builds use the checked-in list.

Type or tap letters directly into the Five Letters tiles. Backspace deletes the last letter, Enter submits, and extra letters are ignored once the row is full. Green means right spot, yellow means different spot, and gray means absent. Symbols repeat those statuses on the board and keyboard. Keys retain the strongest status earned for each letter.

## Color Picker

Open `#/color-picker` to memorize the daily color. The default viewing time is eight seconds. Set a duration from 1 to 60 seconds or acknowledge the color early. Once the swatch disappears, two seconds pass before the pigment controls appear. Mix red, yellow, and blue, then use White / Black to lighten or darken the result. The slider’s center leaves the pigment mix alone. The daily target uses the same controls. Submit to compare both swatches and see a score from 0 to 100 based on the distance between the displayed colors. Restart clears today’s attempt and score.

The workflow writes the current color to `public/data/color-picker.json` with `npm run update:color-picker`. The app uses the same date seed, so it can open the next challenge at midnight Central even if deployment is delayed. Color Picker uses the shared local score history format with its own storage key. The game displays completed days, average score, and best score.

## Daily Tens

Open `#/daily-tens` to find the ten ranked answers with at most five misses. The daily importer saves the ranked answers and the source's category-wide list in `public/data/daily-tens.json`. **View possible answers** opens a searchable alphabetical list of eligible guesses. The game ignores case, punctuation, spacing and accents. It corrects small typos when there is a unique closest eligible match. Ambiguous, unlisted, and repeated guesses are free. An eligible guess outside the top ten uses a miss. **Restart Game** clears today's attempt after confirmation.

## Crossword

Open `#/crossword` to play the reconstructed daily grid. The scheduled collector reads the ordered Across and Down clue/answer lists from [WordFinder's NYT Mini answers page](https://wordfinder.yourdictionary.com/crosswords/new-york-times-mini-crossword/), verifies the published date, reconstructs the rectangle, assigns normal crossword numbers, validates every run against the grid, and writes `public/data/crossword.json`. The browser never scrapes the third-party page; gameplay only reads the checked-in static JSON.

## Link!

Open `#/link` to play a randomized grid of 16 tiles. Select or deselect tiles, then submit exactly four to guess a category. Correct groups leave the grid; four incorrect submitted groups end the game. Progress and the shuffled order are saved per puzzle date. The daily collector reads the four published groups from [Word Tips' Connections answers page](https://word.tips/todays-nyt-connections-answers/), validates the date and all 16 unique tiles, and writes `public/data/link.json`. If collection fails, the last validated puzzle remains available.

The grid and clues stay obscured until you press **Start Game**. The stopwatch measures elapsed time from that click through the final correct letter, including time away from the page. The grid and timestamps save together in this browser. Typing fills or replaces the selected square, then moves to the next empty square in the active clue. Click a clue or press Space at an intersection to change direction, use arrow keys to move, and press Backspace to clear a letter. **Restart Game** clears the grid and resets the stopwatch. The grid supports rectangular puzzles of 5x5 or larger.

### How grid reconstruction works

The source supplies the answer lists in crossword order but no dimensions, blocks, coordinates, or clue numbers. Reconstruction treats a possible grid as a constraint tree rather than freely placing words:

1. The total number of Across letters must equal the total number of Down letters. Candidate rectangle dimensions start at 5, must fit the longest answer, and cannot have more rows than Across entries or more columns than Down entries.
2. For one candidate width, the solver generates a row by placing the next one or more Across answers from left to right. Consecutive answers are separated by at least one block; unused leading and trailing cells are blocks. It never reorders answers.
3. After adding a row, each white cell must either continue the active Down answer in that column or start the next Down answer in row-major order. The crossing letter must match immediately. A block may close a Down answer only after its exact final letter.
4. A partial state is abandoned as soon as a crossing, boundary, answer count, or remaining-row bound fails. Failed states are memoized, so the solver does not revisit the same row/Across-index/Down-index/active-column state.
5. At the bottom, every Across and Down answer must be consumed exactly once and all white cells must be connected. The successful grid is then scanned in row-major order to assign standard clue numbers.

The solver backtracks over legal row runs and checks the Down prefixes as it goes. Candidate dimensions are inferred from the input. Larger grids and repeated letters can make the search grow exponentially. The current solver keeps up to three layouts per dimension and ranks those candidates by rotational symmetry, squareness, and area. It reports a tie among the candidates it found. Ordered answers alone can admit more than one layout, and the three-layout cap means this search cannot prove uniqueness.

### Crossword pipeline limits

- The page markup and availability are upstream dependencies. The collector uses an HTTPS host/path allowlist, checks `robots.txt`, caps response size, retries transient connection/429/server failures with bounded backoff, verifies the page date, validates all generated coordinates, and atomically replaces the last file.
- Crossword collection is optional in the shared deployment job. An unavailable page, changed selectors, incomplete clue list, or reconstruction failure leaves the previous validated crossword in place while the other games still build and deploy. The Actions summary names this fallback explicitly.
- Same-day runs are idempotent and make no source request after a valid file has been saved. Scheduled recovery runs provide another attempt after a transient outage.
- Crossword behavior tests use a fixed synthetic 5×6 grid. A separate check validates the current published JSON without assuming yesterday’s block layout or square count.
- The reconstruction search is CPU-only and tiny for normal Mini grids. A substantially larger or unusually underconstrained answer set is the only likely computational bottleneck; the job has a five-minute timeout and preserves the last good file if exceeded.
- Source answers and clues belong to their respective publishers. The interface includes attribution and describes this as an independent reconstruction, not an affiliated NYT or WordFinder product.

## Automatic daily updates

The **Update daily games and deploy** GitHub Actions workflow runs several Central-time update/recovery slots: **5:49, 6:49, 6:53, 7:49, 10:49 a.m.; noon; and 12:49, 12:53, and 1:49 p.m.** Times follow Central daylight saving changes. Your computer does not need to be on.

Additional hourly recovery checks run at **:37 from 11:00 through 20:00 UTC** (6:37 a.m.–3:37 p.m. CDT / 5:37 a.m.–2:37 p.m. CST). These provide more opportunities to recover when GitHub misses a primary trigger; they use the same GitHub scheduler and cannot guarantee an on-time run.

The Trivia collector follows the normal skip/reveal forms, captures all five categories, 15 clues, and five answers, checks the final recap, and validates the complete quiz. It then archives prior content, replaces `today.json`, runs a production build, commits the data, and deploys Pages. Once a day's data is saved, recovery runs skip collection and retry deployment. A failed scrape leaves the last published data available.

The Middle Word, Daily Tens, and Crossword collectors are separate optional steps. A failure preserves that game's last validated JSON and does not block fresh Trivia data or deployment. Same-day recovery runs skip already-current source requests. See [the ingestion notes](ingestion/README.md) and [static-game feasibility note](docs/static-game-feasibility.md) for reliability, data size, answer visibility, upstream, licensing, and scheduling details.

### Noon average-score snapshot

At **12:00 p.m. America/Chicago**, the workflow also reads Thrice's published daily average from its global weekly chart, using the quiz's date to select the correct value out of 15. Recovery runs at **12:17, 12:47 and 1:17 p.m.** retry missing stats. The first valid snapshot of the day is saved to `public/data/stats.json` and `public/data/stats-archive/YYYY-MM-DD.json`. Central time follows daylight saving changes.

The stats step is optional and cannot fail the gameplay deployment. Before noon, the interface says stats are pending; missing, failed, malformed, or wrong-date stats show an unavailable message. Gameplay never waits for them. Open tabs recheck every five minutes while a snapshot is missing and when becoming visible. Available stats show the source, capture time, and your final score relative to the Thrice average. This is a snapshot of Thrice players, not a live average of this app's players.

Thrice resets at midnight Eastern, so source dates use `America/New_York`. No daily manual input or personal-access-token setup is needed. GitHub can delay scheduled jobs, and source layout changes can require parser maintenance; recovery runs reduce transient failures but cannot promise exact timing or zero failures. See [ingestion/README.md](ingestion/README.md) for details and optional local commands.

### Manual content maintenance

1. Optionally copy the current quiz to `public/data/archive/YYYY-MM-DD.json`.
2. Replace `public/data/today.json`, including its date, with the next five-round quiz.
3. Validate, commit, and push to `main`.

The workflow imports the current source quiz before deploying; manual replacement content without current source metadata is replaced by that import. To switch sources, change or remove the collection step and schedule deliberately. Players receive updates on their next page load. A changed quiz date resets active progress; historical scores remain. The page does not change quizzes halfway through an active session.

There is no archive UI yet. Date-based archive files and the history store are ready for that future feature. The ingestion process is documented separately in [ingestion/README.md](ingestion/README.md).

## Validate game data

The JavaScript validator shares the browser's schema checks and runs automatically during `npm run build`:

```sh
npm run validate
node ingestion/validate-quiz.js ingestion/example_quiz.json
node ingestion/validate-middle-word.js public/data/middle-word.json
node ingestion/validate-daily-tens.js public/data/daily-tens.json
node ingestion/validate-crossword.js public/data/crossword.json
```

An optional Python 3 validator uses only the standard library and reads local files:

```sh
python ingestion/validate_quiz.py public/data/today.json
python ingestion/validate_middle_word.py public/data/middle-word.json
python ingestion/validate_daily_tens.py public/data/daily-tens.json
python ingestion/validate_crossword.py public/data/crossword.json
```

On Windows, use `py` in place of `python` when that is your launcher. Python is not required to develop, build, or play the frontend; GitHub installs it for scheduled ingestion. All validators return a nonzero exit code for invalid content.

## Persistence and future history

- `thriceTriviaState:v1`: the active quiz date, round/clue indexes, score, round results, guess/pass records, completion flags, feedback, and completion timestamp. Older saves are migrated without changing scores or inventing past guesses.
- `thriceTriviaHistory:v1`: results indexed by quiz date, each containing `score`, `maxScore`, and `completedAt`.
- `3-oclock:middle-word:v1` stores the active word-puzzle date, accepted guesses, and completion time.
- `3-oclock:daily-tens:v1:YYYY-MM-DD` stores dated guesses. Found ranks and misses are reconstructed from validated answers.
- `3-oclock:crossword:v1:YYYY-MM-DD` stores the dated letter matrix and stopwatch timestamps. Older saves retain their letters and can start the timer when resumed.

Saved state is validated before restoration. Incorrect dates, impossible indexes/scores, and malformed saves are discarded. Browser storage failures are nonfatal and display an in-game notice. Replaying removes today's history entry after confirmation; completing the replay writes the replacement. History is local to the browser/origin, does not synchronize between devices, and can be lost when browser data is cleared.

The rebrand migrates existing browser saves when each game is opened.

## GitHub Pages deployment

1. On GitHub, create an **empty public repository**, for example `ThriceV2`. GitHub Free supports Pages from public repositories. Leave the initialization options (README, license, and .gitignore) unchecked because the local project already contains its own files.
2. In this project directory, run the following, replacing `USERNAME` and `REPOSITORY_NAME`:

   ```sh
   git init -b main
   git add .
   git commit -m "Build 3 o'Clock daily trivia"
   git remote add origin https://github.com/USERNAME/REPOSITORY_NAME.git
   git push -u origin main
   ```

   Authenticate to GitHub if Git requests it. If the folder is already a Git repository, skip `git init`; use its existing remote or update it deliberately.

3. In the GitHub repository, open **Settings → Pages**.
4. Under **Build and deployment → Source**, choose **GitHub Actions**.
5. Go to **Actions → Update daily games and deploy → Run workflow**, select `main`, and run it. Future pushes and the daily schedule update/deploy automatically. If the first push failed because Pages was not enabled yet, rerun the workflow after selecting the source.
6. The deployment job links to:

   ```text
   https://USERNAME.github.io/REPOSITORY_NAME/
   ```

The [official Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) approach uses checkout, setup-node, configure-pages, upload-pages-artifact, and deploy-pages. This project's workflow uses stable majors **v7, v7, v6, v5, v5**, respectively, and **setup-python v7** for ingestion. It installs with `npm ci`, tests both games and both collectors, imports/validates/builds, commits generated game data, uploads `dist`, and deploys the artifact. Build permissions are `contents: write` (data commits) and `pages: read`; the deployment job has `pages: write` and `id-token: write`. GitHub supplies `GITHUB_TOKEN` automatically; no personal access token or added repository secrets are needed.

### Project URL support

Vite's `base: './'` keeps assets and game data relative to the page, so they resolve beneath `/REPOSITORY_NAME/` without repository-name configuration. The navigation uses `#/trivia`, `#/middle-word`, and `#/five-letters`. Hash routing supports bookmarks and browser back/forward on GitHub Pages. Use the Pages directory URL with its trailing slash.

## Project structure

```text
ThriceV2/
├── .github/workflows/deploy.yml
├── .gitignore
├── .nvmrc
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
├── README.md
├── public/
│   ├── favicon.svg
│   ├── fonts/                      # Self-hosted fonts + OFL licenses
│   └── data/
│       ├── today.json
│       ├── stats.json
│       ├── stats-archive/             # Created after the first noon snapshot
│       └── archive/.gitkeep
├── src/
│   ├── main.jsx
│   ├── App.jsx
│   ├── styles.css
│   ├── components/
│   │   ├── Header.jsx
│   │   ├── StartScreen.jsx
│   │   ├── Game.jsx
│   │   ├── ClueCard.jsx
│   │   ├── AnswerInput.jsx
│   │   ├── ScoreDisplay.jsx
│   │   ├── RoundResult.jsx
│   │   ├── Results.jsx
│   │   ├── ClueHistory.jsx
│   │   ├── RoundScores.jsx
│   │   ├── DailyAverage.jsx
│   │   ├── Modal.jsx
│   │   └── Icon.jsx
│   ├── services/                     # quizService.js, statsService.js
│   └── utils/
│       ├── answerMatcher.js
│       ├── gameState.js
│       ├── stats.js
│       ├── quizValidator.js
│       └── storage.js
├── ingestion/
│   ├── README.md
│   ├── example_quiz.json
│   ├── __init__.py
│   ├── requirements.txt
│   ├── thrice_client.py
│   ├── update_quiz.py
│   ├── update_stats.py
│   ├── tests/test_ingestion.py
│   ├── tests/test_stats.py
│   ├── validate-quiz.js
│   └── validate_quiz.py
└── tests/
    ├── answerMatcher.test.js
    ├── game.test.js
    ├── stats.test.js
    └── storage.test.js
```

The second game adds `src/components/MiddleWordPage.jsx`, `MiddleWordGame.jsx`, `src/services/middleWordService.js`, the `middleWord` utility/storage modules, `src/middle-word.css`, `public/data/middle-word.json`, and matching JavaScript/Python validators and tests. The feasibility record is in `docs/static-game-feasibility.md`.

## Accessibility and manual checks

The app includes labeled inputs, native buttons, Enter submission, visible keyboard focus, a skip link, live clue feedback, focus on new clues and round results, native modal dialogs, reduced-motion support, and text accompanying success/miss colors. The centered layout is capped at 760px and adapts to narrow screens.

For a release, use the production preview to check:

- A correct first, second, and third clue earns 3, 2, and 1 respectively; three misses earn 0.
- Skipping advances clues. A wrong guess clears and refocuses the input without revealing the answer.
- Aliases, capitalization, punctuation, and a minor typo work. Blank and unrelated short answers fail.
- Refresh during a round and on the results screen restores the attempt. A new quiz date starts fresh.
- Restart can be canceled; confirmation returns to the start and clears today's score.
- All five rounds finish at a score between 0 and 15.
- The nav, browser back/forward, and direct `#/middle-word` URL switch games without losing either saved attempt; the document title follows the active game.
- Middle Word accepts only listed, in-window words; invalid and repeated entries do not consume a guess, each miss moves the correct bound, and the tenth miss reveals the answer.
- The production site loads at its repository path, with no missing assets or runtime errors.
- At 320–390px widths and at 200% zoom, clues, controls, results, and dialogs remain usable. Check keyboard-only navigation and the system's reduced-motion setting.

## Static-site security and design notes

Trivia answers and the Middle Word target are delivered in public JSON and can be inspected using developer tools or by opening the JSON URLs. This is acceptable for casual games. There is no fake encryption or claim of secure answer hiding. Local scores are also client-controlled and are not suitable for competitive leaderboards.

The font files are DM Sans and Libre Caslon Display, distributed under their included SIL Open Font Licenses. The generated word window is derived from Wordnik's MIT-licensed open list, whose notice is shipped with the site. All game assets are self-hosted; frontend gameplay makes no third-party requests. Interface branding is original. Daily imported questions and answers come from Thrice by Geeks Who Drink, and the Middle Word target is attributed to PZL Games in the interface and source metadata; this implementation is not affiliated with either publisher.
