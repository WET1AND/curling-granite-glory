# Granite & Glory — Curling Club

![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/WET1AND/curling-granite-glory/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/WET1AND/curling-granite-glory/reward.svg)

Entry for the [make.fun competition](https://make.fun/bounty/best-curling-game-20261228-2125).

An original top-down curling game for desktop Chrome. Crimson (you) versus Teal (AI) on a floodlit sheet, rendered with Canvas 2D and original WebAudio synthesis — plain ES modules, zero network requests, no external assets or fonts.

## How to run

From this repository root, using Node 22.18+:

```bash
node serve.ts
```

Then open `http://localhost:8080` in desktop Chrome. You can also serve the `game/` folder with any static file server and open `index.html` from there.

Build the submission dossier (writes `game/`, `screenshots/` and `dossier.json` to `MAKEFUN_OUTPUT_DIR`, default `/output`):

```bash
MAKEFUN_OUTPUT_DIR=/tmp/curling-out node main.ts
```

Deterministic seeds and showcase states are supported via URL parameters:
`?seed=42` seeds AI decisions, and `?shot=cover`, `?shot=delivery`, `?shot=house`, `?shot=final` render the four mid-game showcase states directly.

## Controls

| Action | Input |
| --- | --- |
| Aim line | Move mouse over the ice, or fine-aim with `←` / `→` |
| In-turn / out-turn curl | `A` / `Q` for in-turn, `D` / `E` for out-turn (or click the curl buttons) |
| Weight presets | Buttons on the left panel, or `1` Guard, `2` Draw, `3` Hit, `4` Peel |
| Charge & deliver | Hold left mouse button on the sheet or hold `Space` to run the power meter, release to deliver from the hack |
| Sweep | While your stone slides, hold left mouse button or `Space`, or wiggle the mouse |
| Fast-forward | Hold `F` or hold the `»` button (4x slide speed) |
| Pause / Resume | `P` or `Esc` |
| How to play | `H` or the How to Play button |
| Restart match | `R` |
| Sound on/off | `M` or the speaker button |

## Rules and scoring

- **Match format:** 2, 4 (default) or 6 ends, chosen on the title screen alongside difficulty (Club, League, Championship). Each team has **8 stones per end**, thrown in alternation; the team with **hammer** (last rock) delivers second in each pair and throws the last rock of the end.
- **Delivery and curl:** Stones decelerate with ice friction and curl laterally, curling harder as they slow. In-turn and out-turn set the direction of that curl.
- **Sweeping:** Sweeping reduces friction (~24% less deceleration) and straightens curl (~42% less curl), extending draw carry. Two sweepers brush ahead of your stone, leaving a bright polished brush trail on the ice. The AI also sweeps its own stones when they run light.
- **Hog, side and back lines:** A delivered stone that fails to completely cross the far hog line and touched no other stone is removed from play. Stones touching the side or back lines are removed.
- **Free Guard Zone (FGZ):** During the **first 5 stones** of an end, an opponent stone in the free guard zone — between the far hog line and the tee line, outside the house rings — cannot be removed from play. If one is removed, **all stones are restored to their pre-delivery positions and the delivered stone is removed from play**. After 5 stones, guards may be taken out freely.
- **Hammer:** Having hammer means throwing the last rock of the end. A blank end (nobody scores) keeps the hammer with the same team; after a scoring end, hammer passes to the team that did **not** score.
- **Scoring an end:** Only stones touching the house rings count as in the house. Only the team with the stone closest to the button scores, earning **1 point for each of its stones closer to the button than the opponent's closest stone**. You can see end-by-end results in the scorecard at the bottom right and on the end-summary measuring screen.
- **Winning and extra ends:** Highest total after the chosen number of ends wins. A tie triggers extra end(s) until a winner is decided.
