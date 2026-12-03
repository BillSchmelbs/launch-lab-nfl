"""Aggregate verified simulation trials into the public weekly slate JSON."""

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from statistics import mean

SCENARIOS = {"forecast", "normal", "heavy_rain", "strong_wind", "heavy_rain_strong_wind"}
SCRIPTS = (
    ("Close game", "Final margin of seven points or fewer.", lambda a, h: abs(a - h) <= 7),
    ("One team pulls away", "Final margin of at least 14 points.", lambda a, h: abs(a - h) >= 14),
    ("Low-scoring game", "Teams combine for 34 points or fewer.", lambda a, h: a + h <= 34),
    ("Shootout", "Teams combine for at least 55 points and each scores at least 24.",
     lambda a, h: a + h >= 55 and min(a, h) >= 24),
)


def timestamp(value):
    return isinstance(value, str) and datetime.fromisoformat(value).utcoffset() is not None


def percentiles(values):
    ordered = sorted(values)
    result = {}
    for percentile in (10, 50, 90):
        rank = (len(ordered) - 1) * percentile / 100
        low, high = math.floor(rank), math.ceil(rank)
        result[f"p{percentile}"] = ordered[low] + (rank - low) * (ordered[high] - ordered[low])
    return result


BOX_STATS = {
    "QB": {"pass_yd", "pass_td", "int"},
    "RB": {"carries", "rush_yd", "rush_td"},
    "WR": {"rec", "rec_yd", "rec_td"},
    "TE": {"rec", "rec_yd", "rec_td"},
    "K": {"fg_made", "xp"},
}


def summarize(trials, selected, players):
    scores = {side: percentiles([trials[i][side] for i in selected]) for side in ("away", "home")}
    summary = {"scores": scores}
    if players:
        # Choose one real trial closest to both medians. Keep the first on ties.
        index = min(selected, key=lambda i: sum(
            abs(trials[i][side] - scores[side]["p50"]) for side in scores
        ))
        summary["box_score"] = {
            **{side: trials[index][side] for side in scores},
            "players": [
                {"player": row["player"], "team": row["team"], "position": row["position"],
                 "stats": {key: values[index] for key, values in row["stats"].items()}}
                for row in players
            ],
        }
    return summary


def aggregate(batch):
    trials = batch["trials"]
    if not trials or not timestamp(batch["generated_at"]) or type(batch["seed"]) is not int:
        raise ValueError("Each batch requires trials, a timezone-aware generation time, and an integer seed")
    for trial in trials:
        for side in ("away", "home"):
            score = trial[side]
            if type(score) is not int or score < 0:
                raise ValueError("Trials require nonnegative integer scores for both teams")

    workload_values = {}
    for player in batch.get("workload", []):
        values = player["values"]
        if player["stat"] not in {"carries", "targets", "receptions"} or len(values) != len(trials):
            raise ValueError("Supply one carries, targets, or receptions value per trial for each player")
        if any(type(value) is not int or value < 0 for value in values):
            raise ValueError("Workloads must be nonnegative integers")
        key = (player["player"], player["team"], player["stat"])
        workload_values[key] = values

    box_players = batch.get("box_players", [])
    for row in box_players:
        allowed = BOX_STATS.get(row["position"])
        if not allowed or not row["stats"] or not row["stats"].keys() <= allowed:
            raise ValueError("Unsupported box score position or statistic")
        if any(len(values) != len(trials) or any(type(value) is not int for value in values)
               for values in row["stats"].values()):
            raise ValueError("Box score statistics require one integer per trial")

    scripts = []
    for label, definition, matches in SCRIPTS:
        selected = [i for i, trial in enumerate(trials) if matches(trial["away"], trial["home"])]
        script = {"label": label, "definition": definition, "frequency": len(selected) / len(trials)}
        script["count"] = len(selected)
        if selected:
            script.update(summarize(trials, selected, box_players))
        if selected and workload_values:
            script["workload"] = [
                {"player": player, "team": team, "stat": stat,
                 "script_mean": mean(values[i] for i in selected), "scenario_mean": mean(values)}
                for (player, team, stat), values in workload_values.items()
            ]
        scripts.append(script)
    return {
        "verified": True, "count": len(trials), "seed": batch["seed"],
        "generated_at": batch["generated_at"], "conditions": batch.get("conditions", ""),
        **summarize(trials, range(len(trials)), box_players),
        "scripts": scripts,
    }


def export(slate, batches):
    if slate["schema_version"] != 1 or slate["week_key"] != batches["week_key"]:
        raise ValueError("Batch and slate must cover the same week using slate schema version 1")
    games = {game["id"]: game for game in slate["games"]}
    run_settings = defaultdict(set)
    included = set()
    for batch in batches["batches"]:
        game_id, key = batch["game_id"], batch["scenario"]
        if key not in SCENARIOS or batch.get("verified") is not True:
            raise ValueError(f"Scenario is unknown or has not been verified: {key}")
        if (game_id, key) in included:
            raise ValueError(f"Duplicate batch: {game_id} {key}")
        included.add((game_id, key))
        game = games[game_id]
        if key == "forecast":
            forecast = batch["forecast"]
            if not forecast["summary"] or not timestamp(forecast["captured_at"]):
                raise ValueError("Forecast batches require a forecast summary and capture time")
            game["forecast"] = {field: forecast[field] for field in ("summary", "captured_at")}
        if batch.get("roof"):
            game["roof"] = batch["roof"]
        if any(player["team"] not in (game["away"], game["home"]) for player in batch.get("workload", []) + batch.get("box_players", [])):
            raise ValueError(f"Player team does not match game {game_id}")
        result = aggregate(batch)
        run_settings[game_id].add((result["seed"], result["count"]))
        game.setdefault("scenarios", {})[key] = result
    for game_id, settings in run_settings.items():
        if len(settings) > 1:
            print(f"{game_id}: scenarios used different seeds or simulation counts")
    return slate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slate", type=Path)
    parser.add_argument("batches", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    slate = export(json.loads(args.slate.read_text()), json.loads(args.batches.read_text()))
    args.output.write_text(json.dumps(slate, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
