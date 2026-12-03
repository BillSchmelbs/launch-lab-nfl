# Launch Lab NFL — Phase 9 GitHub Pages

Static, mobile-first Launch Lab frontend. The browser receives **sanitized finished outputs only**. Exact Opportunity, Quality, and Game Environment component values, internal model formulas, and weights are intentionally not included in public JSON.

## Preview
Open `index.html` through a local HTTP server (JSON loading will not work reliably with a `file://` URL).

## GitHub Pages
1. Create a dedicated repository (recommended name: `launch-lab-nfl`).
2. Upload the contents of this folder to the repository root.
3. Settings → Pages → Deploy from a branch → `main` → `/(root)`.
4. Keep Pages unpublished until you are ready to share.

## Data flow
Colab computes Launch Lab privately → Phase 9 export creates sanitized JSON → sanitized JSON is pushed into `/data` → site renders it.

## Privacy
Do not upload private engine `.py` files, raw NFL model datasets, Phase 2–8 formulas, or notebooks to the public Pages repository. Only upload this site plus sanitized site-data JSON.

## Game Simulations preview and data

Run `python -m http.server 3000` from the repository root and open
`/game-simulations.html`. The page uses `data/index.json` for the active week and
`data/simulations/index.json` for the published simulation week list. Each
manifest entry gives a zero-padded `week_key` and a weekly file name. The weekly
file contains the complete slate, including games with empty `scenarios`.

After verifying the private simulator and its inputs, adapt its per-trial
outputs into a private batch JSON with a `week_key` and `batches` array. Each
batch requires:

- `game_id` matching a game in the slate and `scenario` set to `forecast`,
  `normal`, `heavy_rain`, `strong_wind`, or `heavy_rain_strong_wind`.
- `verified: true` after confirming the scenario actually reaches the model.
  Supply a timezone-aware `generated_at`, integer `seed`, and the `trials`
  array with paired integer `away` and `home` final scores for each run.
- For forecast batches, a `forecast` object with `summary` and timezone-aware
  `captured_at`. For what-if batches, provide a `conditions` string describing
  the modeled inputs. Supply `roof` when the modeled roof condition is known.
- Optionally, a `workload` array with `player`, `team`, `stat` (carries, targets, or
  receptions), and `values` aligned to the trial array. Include only players
  approved for public workload summaries.

Run `python scripts/export_simulations.py SLATE PRIVATE_BATCHES OUTPUT` and
review the resulting weekly JSON before copying it into `data/simulations`.
Publish the aggregate JSON only. Keep raw trials and the Colab simulator private.
Match seeds and trial counts across scenarios where practical. The exporter
reports mismatches for batches within a game. A scenario can also carry an
`unavailable_reason` in the weekly file when a known limitation prevents a run.

The exporter uses per-team medians and linearly interpolated 10th and 90th
percentiles. Script labels use final scores and margins. A single run can match
multiple labels, and “One team pulls away” describes final margin because
the export does not require play-by-play. Workload deltas compare the run
subset for each script to all runs for the same weather scenario.

### Week 13 pilot

KC at LA uses the private Showdown drive sampler with 2026 regular-season
play-by-play from Weeks 1–12 and the pregame Week 13 depth chart. The
football-only adapter exports scores and football stats before DFS processing.
It uses the same seed and sample count across the four presets. The rain and
wind labels describe donor-drive reweighting assumptions without calibrated
rainfall or wind-speed thresholds. They represent hypothetical outdoor exposure
for this covered venue. Workload summaries use sampled carries and completed
receptions. The original engine does not track simulated targets.

### Scoreboard and script medians

Every script with matching trials includes its own count and score percentiles.
Update its predicate and description together in `SCRIPTS` in the exporter to
change the definition. The page lists every script in the export. For no
matching trials, the export gives a zero count and omits the score distribution.

To supply a representative box score, add an optional `box_players` array to
each private batch. Each entry has `player`, `team`, `position`, and a `stats`
object whose stat keys contain integer arrays in the same order as `trials`.
List players in the order they should appear within each team and position.

| Position | Display slots per team | Stat keys |
| --- | ---: | --- |
| QB | 1 | `pass_yd`, `pass_td`, `int` |
| RB | 2 | `carries`, `rush_yd`, `rush_td` |
| WR | 3 | `rec`, `rec_yd`, `rec_td` |
| TE | 1 | `rec`, `rec_yd`, `rec_td` |
| K | 1 | `fg_made`, `xp` |

The exporter chooses the trial with the smallest combined absolute difference
from the two team medians in the selected script or weather scenario. The
first matching trial breaks ties. The public payload includes only that
trial's selected box score and aggregate figures. Keep the full arrays private.
