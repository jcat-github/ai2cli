# NEXUS — Really Really Complex App

NEXUS is a five-screen personal productivity command center for Android, authored from scratch in the **ai2cli `.ai2` DSL**. It combines task management, a focus timer, persistent daily analytics, a seven-day focus chart, configurable preferences, and a guarded reset flow.

![Nexus dashboard](screenshots/dashboard.png)

## Screens

| Screen | Purpose |
| --- | --- |
| `Screen1` — Command Center | Live greeting/date, momentum score, today's focus/task/session stats, coach insight, and navigation. |
| `Screen2` — Task Board | Add tasks with priority, toggle completion by tapping, show/hide completed tasks, delete a selected task, and clear completed tasks. |
| `Screen3` — Focus Studio | Focus / short break / long break timer, pause/resume/reset/skip, progress bar, completion chime and vibration, and automatic long break after four focus sessions. |
| `Screen4` — Insights | Momentum breakdown, today and lifetime focus totals, open/done tasks, goal-day count, best recent day, and a seven-day text bar chart. |
| `Screen5` — Settings | Daily focus goal, focus/short-break/long-break durations, session chime toggle, save action, and confirmed data reset. |

## Source layout

All screens are authored as modular `.ai2` sources and compiled with `ai2cli compile`; the generated `.scm` and `.bky` files are outputs.

```text
src/com/example/nexus/
  Screen1.ai2           Screen1.logic.ai2
  Screen2.ai2           Screen2.logic.ai2
  Screen3.ai2           Screen3.logic.ai2
  Screen4.ai2           Screen4.logic.ai2
  Screen5.ai2           Screen5.logic.ai2
  lib/core.ai2          shared day-rollover and seven-day history helpers
```

`lib/core.ai2` is imported by every screen and expects each screen to provide `Clock` and `Storage` (TinyDB) components. The DSL's `raw_xml` escape hatch is used only for blocks the DSL does not model natively: `open another screen`, `close screen`, `text_trim`, `controls_choose` (used for zero-padding/priority labels), and `math_round`/`math_floor`.

## Data model

All data lives in the shared TinyDB namespace `nexus`.

- `nexus_task_count`, `nexus_task_<id>_title|priority|done|active|doneDate` — tag-backed task records. Priorities are `1` high, `2` medium, `3` low; deleted tasks are soft-deleted with `active = 0`.
- `nexus_date` — the `yyyy-MM-dd` key for the current daily stats. `syncDay()` rolls `today_focus`/`today_sessions` into the seven-entry history ring on first use of a new day.
- `nexus_today_focus`, `nexus_today_sessions`, `nexus_total_focus`, `nexus_focus_cycle`, `nexus_last_session` — focus counters.
- `nexus_daily_goal`, `nexus_focus_len`, `nexus_break_len`, `nexus_long_len`, `nexus_sound` — preferences.
- `nexus_hist_date_0..6`, `nexus_hist_min_0..6` — most-recent-first focus history.

## Build and verify

Run from the ai2cli checkout root:

```sh
node bin/ai2cli.js compile examples/really-really-complex-app --strict
node bin/ai2cli.js validate examples/really-really-complex-app
node bin/ai2cli.js lint examples/really-really-complex-app --strict
node bin/ai2cli.js export examples/really-really-complex-app --out examples/really-really-complex-app/ReallyReallyComplex.aia
node bin/ai2cli.js build examples/really-really-complex-app --apk --out examples/really-really-complex-app/ReallyReallyComplex.apk
```

Live preview on a USB/wireless-ADB phone running MIT AI2 Companion:

```sh
node bin/ai2cli.js preview examples/really-really-complex-app --usb --port 8000
```

## Manual test checklist

1. Dashboard shows the greeting, current date, `0%` momentum, and `Tasks · 0` / `Focus · 0m`.
2. Open **Tasks**. Add “Ship launch plan” at High priority; verify it appears in the task list and `Tasks · 1` on return.
3. Tap the task to mark it done; verify the `DONE` marker and that **Show completed** reveals it while hiding it otherwise. Verify `DONE TODAY` increments.
4. Delete a selected task and clear completed tasks; both should update the list and open count.
5. Open **Focus**, start a short timer (set a 15-minute focus in Settings for a faster check), pause/resume, and verify progress and `Today focus` totals. Complete a session and verify the chime/vibration, phase change, and persisted counters.
6. Open **Insights** and verify today's focus, tasks done, open tasks, goal days, best day, and the seven-day bars.
7. Open **Settings**, change the daily goal/durations, turn the chime off, save, and verify values persist after closing and reopening the screen.
8. Use **Reset all data**, confirm, and verify the dashboard returns to zero values and all tasks/settings are cleared.
9. Close and reopen the app (or kill/reopen Companion) and verify tasks and stats persisted.
