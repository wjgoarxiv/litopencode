# Status taxonomy

Every card carries one status word. The collector picks the first that applies, top to bottom.

| Word | Badge | Record that says so |
| --- | --- | --- |
| `waits-on-you` | `◆ WAITS ON YOU` | A `question` tool part still running or pending in the session, a last reply that closes with a question or asks for a confirmation, or an older bounded-run record that is `paused` with a pending boundary owned by the session. A run with parked steps keeps working and reads `working`, with the parked count on its card. |
| `blocked` | `✕ BLOCKED` | The newest tool part ended in `error` and nothing has run for more than two minutes. |
| `paused` | `Ⅱ PAUSED` | The session's workflow stack holds a long discipline in the `paused` state. |
| `working` | `● WORKING` | The session is the one asking for the brief. |
| `done` | `✓ DONE` | The bounded start-work run is `completed`, owned by the session, and the session has not moved more than five seconds past the run's last update. |
| `idle` | `○ IDLE` | The session's `.litopencode/liveness` record says `idle` or `ended` and is at most five seconds older than the session's last stored move. |
| `working` | `● WORKING` | The session was updated within two minutes. |
| `done` | `✓ DONE` | A real count whose done equals its total. |
| `idle` | `○ IDLE` | None of the above. |

A question nobody answered for 24 hours no longer makes its session `waits-on-you`: the next rule that applies decides, and the card carries `unansweredDays` and the `question`. The verdict card lists it under `Next waiting`, the board under `Don't forget`, both with its age; it is never the step to do now. A run paused at a boundary keeps waiting whatever its age.

A `done` card never names a next step: what it left open is history. An `alive` liveness record changes nothing; the two-minute window still decides.

## Board buckets

The board shows four buckets and never a status word. Each internal status maps to one of them.

| Bucket | Board label (en / ko) | Internal statuses and records |
| --- | --- | --- |
| ✅ done | Done / 끝남 | `done`; a ticked checklist row; a passed goal criterion; a completed start-work run. |
| 🔄 in progress | In progress / 진행 중 | `working`, `paused`, `blocked`; the current row of a plan with an active run or at least one ticked row. |
| ⏳ waiting on you | Waiting on you / 나를 기다림 | `waits-on-you`; an older run record paused at a boundary; a blocked herdr agent. |
| ⬜ left | Left, Not started / 남음, 시작 전 | `idle`; every other open row or criterion. |

Sessions themselves are not counted in the tiles except a session waiting on the user. Their state reaches the board through the step, the waiting reminder and the lane reminder.

## Count sources, in order

1. The recorded stage count of a paused or active discipline in the stack (`lit-loop stage`).
2. The plan steps of the session's bounded start-work run (`plan steps of the run`).
3. The only open plan in the worktree (`plan steps`). Two open plans count for nobody.
4. The active goal's criteria (`goal criteria`).
5. The session's own todo list (`todo list`).
6. None: the card shows facts and, when running, the pulse.

## Facts

`steps` is the number of tool calls, `elapsed` the time between the first and the last update, `lanes` the number of child sessions, `last` the newest tool call as a verb and a file name (`Edit billing.ts`, `Run npm test`).

## Recommended-step precedence

Waiting, blocked, another session's paused discipline, lanes at work (other working sessions plus herdr agents under `HERDR_ENV=1`, counted once each; no record), this session's own paused discipline, the running start-work run (this session only), another session's running run (a pointer there), the single open plan, this worktree's newest `HANDOFF*.md` first open `Next` item, the newest idle session with a known next step. The next-step record is written only for `continue`, `work` and `plan`, and only when the step belongs to the asking session; a `HANDOFF.md` item writes no record at all.
