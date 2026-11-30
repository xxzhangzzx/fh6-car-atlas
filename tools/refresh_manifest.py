"""Recompute data/manifest.json, data/last-good/manifest.json and js/app/files.json.

    python tools/refresh_manifest.py

Run it after editing any script in js/app/ (the hashes keep browsers from using stale copies).
update_dataset.py runs it for data changes.
"""
import datetime
import json

import fh6tools as ft


def data_manifest(folder):
    out = {"generatedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "datasets": {}}
    # The app needs every car's stock PI and artwork before it needs any tune.
    # Derive the roster from this folder's snapshot to keep the backup independent.
    cars = json.loads(ft.read_text(folder / ft.DATASETS["tunes"][0]))["cars"]
    ft.write_text(folder / "roster.json", ft.canon(cars) + "\n")
    datasets = {**ft.DATASETS, "roster": ("roster.json", True)}
    for name, (file_name, core) in datasets.items():
        path = folder / file_name
        if not path.exists():
            continue
        raw = path.read_bytes()
        out["datasets"][name] = {"file": file_name, "sha256": ft.sha256(raw), "bytes": len(raw), "core": core}
    return out


def main():
    for folder in (ft.DATA, ft.LAST_GOOD):
        if folder.exists():
            ft.write_text(folder / "manifest.json", json.dumps(data_manifest(folder), ensure_ascii=False, indent=2) + "\n")
    app = ft.SITE / "js" / "app"
    files = [{"file": p.name, "sha256": ft.sha256(p.read_bytes())} for p in sorted(app.glob("*.js"))]
    ft.write_text(app / "files.json", json.dumps({"files": files}, indent=2) + "\n")
    print("manifests refreshed:", len(files), "script files")


if __name__ == "__main__":
    main()
