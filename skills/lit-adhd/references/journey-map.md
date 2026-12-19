# The journey map (`lit adhd recap`)

`scripts/journey.mjs` draws it; `scripts/rewind.mjs` reads the records and hands them over (`journeyOf`). Nothing is
invented: a number comes from a record, a gauge needs both of its numbers, and what is not on record reads as unknown.

## Sources

| Part | Record |
| --- | --- |
| Stations | `plans/*.md` and `.litopencode/plans/*.md` rows (`- [x]` / `- [ ]`) of every worktree of the family, newest files first, changed in the last 7 days. Every row ticked: ✓. Only rows marked `IMPOSSIBLE: <reason>` left: ◐. Plan name: its `# ` title without ` — Work Plan` and a leading date; `--lang ko` uses a `Summary-ko: …` line from the first 40 lines. |
| Dropped | A `Status: dropped` (or abandoned, superseded, cancelled) line in the first 40 lines takes the plan out of open work, the board, the roadmap total and the stale list, and it sets no north star (not even through a HANDOFF `north-star:` line); one line names it. |
| Running now | This session (`--session`) and its workflow-stack frame, other working sessions and the herdr agents the wait step counts (never this pane or an idle agent), the start-work run (`work-schema-3.json`, active or paused) with its plan's k/n, and the lanes table of `HANDOFF.md` (reports checked for existence only). |
| Waiting on you | Unpushed commits (`git rev-list --count @{upstream}..HEAD` in each worktree, plus each `.worktrees/<dir>` HANDOFF names), a run's parked steps, a session that waits on a question, `HANDOFF.md` Next Steps items that start with "Ask", and a run cancelled in the last 7 days whose plan is still open. A push or release is only ever a question. |
| North star | The plan a `north-star: plans/<file>.md` line in HANDOFF names, else the newest plan with a "north star" (or 북극성) heading. Its first table lists measures; a `row N` in the "how measured" column points at plan row N, and a ticked row means the bar has a pass. One unmeasured bar makes the whole count unknown. The roadmap total is the sum of the open plans' rows in this folder, plus an unfinished goal (a goal whose status is complete adds nothing). |
| Next step | The verdict card's action when one is set (its text, and what to type); otherwise the first open `HANDOFF.md` Next Steps item, skipped when it only asks for the lane reports and every report file exists. Nothing runs by itself. |
| Footer | What could not be read: the session store, skipped plan files, the herdr state, git. |

## Drawing

100 columns at 100 or wider, a vertical route below that, never wider than the width (`--width`, then the terminal's columns,
then `COLUMNS`). Hangul and emoji-presentation glyphs (⏳ ✅ 🔥) count two columns. Colour only on a TTY without `NO_COLOR` and
with `TERM` not `dumb`: truecolor when `COLORTERM` says so, else 256 colours (`LITOPENCODE_HUD_COLOR_DEPTH` forces a depth);
it wraps laid-out text and never changes it. `--glyphs ascii`, `--ascii` or a locale that is set and not UTF-8 swaps every box
and status glyph for ASCII of the same width. `--format md` writes GitHub markdown for a chat reply; record text is escaped.
