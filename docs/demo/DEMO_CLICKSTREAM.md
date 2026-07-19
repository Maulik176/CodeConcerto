# CodeConcerto judge demo clickstream

## The 90-second product story

The demo has one job: prove that CodeConcerto can make a real semantic failure audible, explain it at the exact source line, repair it, and let the audience hear the resolution.

| Time | Click or gesture | What judges see and hear | Presenter line |
|---:|---|---|---|
| 0:00 | Start on the hero | Premium product framing and the core promise | “Code review asks us to find every problem with our eyes. CodeConcerto gives code a second channel: sound.” |
| 0:08 | Click **Enter the studio** | The code-and-score workbench comes into view | “This is not a music visualizer. The arrangement is derived from program structure.” |
| 0:14 | Keep **Async checkout bug** and choose **🎷 Jazz** | The key, tempo, instruments, and score update for the style | “Functions lead the melody, data forms the bass, loops drive rhythm, and branches move harmony.” |
| 0:21 | Click **Sonify code** | OpenAI reviews semantics while the deterministic composer prepares the score | “OpenAI reads intent and correctness; our AST analysis and deterministic mapper keep every finding tied to a real source line.” |
| 0:31 | Let the score play | Piano roll, track meters, and source-line highlight move together | “You can now follow execution as an arrangement instead of scanning one more dashboard.” |
| 0:40 | When the red cue appears, click **Pause & inspect** | The beat stumbles, playback pauses, and the complete line-specific error stays visible | “That playful glitch is not an alarm. It marks the exact moment the payment promise is used before it resolves.” |
| 0:51 | Point to **Code Review and Fix** | Explanation, musical cue, and minimal resolution are visible together | “The sound gets attention; the review provides the reason and the fix.” |
| 0:59 | Click **Resolve with Codex & hear the fix** | The patch is applied and the repaired composition plays | “Now we fix the logic and replay the same program.” |
| 1:09 | Point to **Harmony restored** | The dissonance track disappears and the arrangement resolves | “The proof is audible: same structure, corrected semantics, no bug layer.” |
| 1:17 | Click **Diff Mode**, then **Sonify diff** | Added lines rise; removed lines descend | “The same system turns a Git diff into musical direction.” |
| 1:26 | Click **Export MIDI** | A real multi-track MIDI file downloads | “And the result is portable—into Logic, Ableton, GarageBand, or an agent workflow through five MCP tools.” |
| 1:30 | Stop on the score | The complete loop remains on screen | “CodeConcerto does not replace code review. It lets developers hear what their eyes might miss.” |

## Pre-demo checklist

- Open the deployed production URL in a Chromium browser at 100% zoom.
- Confirm the machine and screen-share audio are unmuted.
- Run the primary path once before judging so browser audio samples and fonts are cached.
- Reload the page and leave the default **Async checkout bug** selected.
- Keep a downloaded MIDI file ready as backup proof, but download a fresh copy during the live path when time allows.
- Close notifications and unrelated tabs; do not present from localhost.

## 30-second fallback

If time is cut short, skip the hero explanation:

1. Click **Sonify code** on the default example.
2. Click **Pause & inspect** when the glitch cue appears.
3. Say: “The sound marks the exact semantic break; the source, explanation, and fix stay synchronized.”
4. Click **Resolve with Codex & hear the fix**.
5. Finish on **Harmony restored**: “The bug layer disappears because the logic is now correct.”

## Failure-safe choreography

- **OpenAI is slow or unavailable:** the API is time-bounded and falls back to the deterministic analyzer, so the included async example still completes the same story.
- **Audio is blocked:** click the round **Play composition** control once; browser audio must begin from a user gesture.
- **The cue passes before the click:** replay the composition and watch the red banner above the score. Its action remains available across the extended glitch phrase.
- **Screen-share audio fails:** continue with the synchronized piano roll, red bug cue, review panel, and resolved score. Explain that the visual state is driven by the same note events.
- **The room is too noisy:** use headphones for the presenter and let judges follow the line highlight and track labels.

## Analytics-ready event stream

If product analytics are enabled later, preserve these event names so the live-demo path and real-user funnel use the same vocabulary:

1. `studio_entered`
2. `style_selected`
3. `sonify_started`
4. `review_completed`
5. `bug_cue_exposed`
6. `bug_inspected`
7. `fix_applied`
8. `resolved_score_played`
9. `diff_mode_opened`
10. `midi_exported`

The winning metric is not raw clicks. It is the completed loop: **sonify → inspect → fix → replay**.
