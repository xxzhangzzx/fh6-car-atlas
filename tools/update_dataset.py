"""Install a new version of one dataset, safely.

    python tools/update_dataset.py <dataset> <new-file.json> [--dry-run] [--allow-shrink]

datasets: catalog, tunes, recommendations, i18n, map, liveries, rankings

1. The new file must parse and pass the structural checks for its dataset; otherwise nothing changes.
2. Counts may not drop by more than 10% against the current file unless --allow-shrink is given.
3. The current file is archived in data-history/, the new one is written to data/ and copied to
   data/last-good/, and both manifests get the new hash. If a later file on the site is damaged,
   the page falls back to last-good on its own.
"""
import datetime
import json
import shutil
import sys
from pathlib import Path

import fh6tools as ft


class Invalid(ValueError):
    pass


def need(condition, message):
    if not condition:
        raise Invalid(message)


def validate(name, value):
    """Structural checks. Returns warnings (kept, not fatal); raises Invalid for unusable data."""
    warnings = []
    if name == "catalog":
        need(isinstance(value, dict), "catalog must be an object")
        need(isinstance(value.get("series"), dict) and value["series"], "catalog.series must be a non-empty object")
        need(isinstance(value.get("cars"), dict) and value["cars"], "catalog.cars must be a non-empty object")
        need(isinstance(value.get("rewards"), list), "catalog.rewards must be a list")
        for name, car in value["cars"].items():
            need(isinstance(car, dict) and car.get("name") == name, f"catalog.cars[{name!r}].name must match its key")
        for number, entry in value["series"].items():
            need(isinstance(entry, dict) and entry.get("start"), f"series {number} needs a start date")
        for index, row in enumerate(value["rewards"]):
            need(isinstance(row, dict) and row.get("name") and isinstance(row.get("series"), int), f"rewards[{index}] needs name and a numeric series")
            need(isinstance(row["name"], str) and row["name"] in value["cars"],
                 f"rewards[{index}] car not in catalog.cars: {row['name']}")
            need(str(row["series"]) in value["series"], f"rewards[{index}] series not in catalog.series: {row['series']}")
    elif name == "tunes":
        need(isinstance(value, dict) and isinstance(value.get("cars"), list) and isinstance(value.get("tunes"), dict), "tunes needs cars[] and tunes{}")
        for car, builds in value["tunes"].items():
            need(isinstance(builds, list), f"tunes[{car}] must be a list")
    elif name == "recommendations":
        need(isinstance(value, dict) and isinstance(value.get("records"), list), "recommendations needs records[]")
    elif name == "i18n":
        need(isinstance(value, dict) and isinstance(value.get("strings"), dict) and isinstance(value.get("cars"), dict), "i18n needs strings{} and cars{}")
    elif name == "map":
        need(isinstance(value, dict) and isinstance(value.get("points"), list) and isinstance(value.get("image"), dict), "map needs image{} and points[]")
        ids = [p.get("id") for p in value["points"]]
        need(all(ids), "every map point needs an id")
        need(len(ids) == len(set(ids)), "map point ids must be unique")
        width, height = value["image"].get("width"), value["image"].get("height")
        for point in value["points"]:
            need(isinstance(point.get("x"), (int, float)) and isinstance(point.get("y"), (int, float)), f"point {point['id']} needs x and y")
            if width and height and not (0 <= point["x"] <= width and 0 <= point["y"] <= height):
                warnings.append(f"point {point['id']} lies outside the map image")
    elif name == "liveries":
        need(isinstance(value, list), "liveries must be a list")
        for index, pack in enumerate(value):
            need(isinstance(pack, dict) and pack.get("car") and isinstance(pack.get("designs"), list), f"liveries[{index}] needs car and designs[]")
    elif name == "rankings":
        need(isinstance(value, dict) and all(isinstance(value.get(k), list) for k in ("tracks", "boards", "runs")), "rankings needs tracks[], boards[] and runs[]")
        ids = [t.get("id") for t in value["tracks"]]
        need(len(ids) == len(set(ids)), "track ids must be unique")
        known = set(ids)
        for index, board in enumerate(value["boards"]):
            need(board.get("trackId") in known and board.get("class"), f"boards[{index}] needs a known trackId and a class")
            for row in board.get("rows", []):
                need(isinstance(row.get("timeMs"), int) and row["timeMs"] > 0, f"boards[{index}] has a row without a positive timeMs")
        for index, run in enumerate(value["runs"]):
            need(run.get("trackId") in known, f"runs[{index}] needs a known trackId")
    else:
        raise Invalid("unknown dataset " + name)
    return warnings


def numeric_counts(name, value):
    return {k: v for k, v in ft.domain_counts(name, value).items() if isinstance(v, int) and not isinstance(v, bool)}


def pretty(name, value):
    # One item per line keeps reviews and git diffs readable; the order of keys and lists is kept as is.
    return json.dumps(value, ensure_ascii=False, indent=1) + "\n"


def install(name, source, allow_new=False, dry_run=False, allow_shrink=False):
    file_name = ft.DATASETS[name][0]
    text = Path(source).read_bytes().decode("utf-8")
    try:
        value = json.loads(text)
    except json.JSONDecodeError as error:
        raise Invalid(f"{name}: not valid JSON ({error})")
    warnings = validate(name, value)
    current_path = ft.DATA / file_name
    if current_path.exists():
        current = json.loads(ft.read_text(current_path))
        before, after = numeric_counts(name, current), numeric_counts(name, value)
        for key, old in before.items():
            new = after.get(key, 0)
            if old and new < old * 0.9 and not allow_shrink:
                raise Invalid(f"{name}: {key} would drop from {old} to {new}; pass --allow-shrink if that is intended")
        changes = {k: (before.get(k), after.get(k)) for k in sorted(set(before) | set(after)) if before.get(k) != after.get(k)}
    elif not allow_new:
        raise Invalid(f"{name}: no current file to update")
    else:
        changes = {}
    if dry_run:
        return {"dataset": name, "ok": True, "dryRun": True, "changes": changes, "warnings": warnings}
    if current_path.exists():
        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        archive = ft.HISTORY / name / f"{stamp}-{file_name}"
        archive.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(current_path, archive)
        for old in sorted(archive.parent.glob("*.json"))[:-8]:
            old.unlink()
    out = pretty(name, value)
    ft.write_text(current_path, out)
    ft.write_text(ft.LAST_GOOD / file_name, out)
    return {"dataset": name, "ok": True, "changes": changes, "warnings": warnings}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2 or args[0] not in ft.DATASETS:
        sys.exit(__doc__)
    try:
        result = install(args[0], args[1], dry_run="--dry-run" in sys.argv, allow_shrink="--allow-shrink" in sys.argv)
    except Invalid as error:
        print("REJECTED:", error)
        print("Nothing was changed; the site keeps the current data.")
        sys.exit(2)
    if not result.get("dryRun"):
        import refresh_manifest
        refresh_manifest.main()
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
