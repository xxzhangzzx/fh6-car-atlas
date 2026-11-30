# Horizon 6 Car Atlas

A bilingual companion for *Forza Horizon 6*. [Open the atlas](https://xxzhangzzx.github.io/fh6-car-atlas/) to see this week's Festival Playlist rewards, points routes, task guides and countdown. The interactive Japan map includes collectibles, the weekly treasure chest and Aftermarket Cars.

- [Past season guides](https://xxzhangzzx.github.io/fh6-car-atlas/#guide) cover previous playlists and how their reward cars were earned.
- [Aftermarket Cars](https://xxzhangzzx.github.io/fh6-car-atlas/#aftermarket) lists the vehicles recorded at each location.
- [Liveries](https://xxzhangzzx.github.io/fh6-car-atlas/#liveries) include design previews and share codes.
- [Track rankings](https://xxzhangzzx.github.io/fh6-car-atlas/#rankings) let you compare times, cars, classes and available tune codes.

The main navigation also includes a searchable car catalog, event recommendations and community tunes. The site footer lists data sources and the next scheduled data check in Los Angeles time.

To preview a local copy, run `python -m http.server 8000` from the repository root and open [the local atlas](http://localhost:8000/).

## Updating the atlas

Run these commands from the repository root with Python 3. To check a candidate catalog, run `python tools/update_dataset.py catalog path/to/candidate.json --dry-run`. Remove `--dry-run` to install it. The updater refreshes the car roster and file hashes, writes a validated copy to `data/last-good/`, and archives the previous data locally in `data-history/`.

After editing scripts in `js/app/`, run `python tools/refresh_manifest.py`. To review duplicate or incomplete records, run `python tools/anomalies.py` and open `reports/data-anomalies.md`.

This fan project is unaffiliated with Playground Games or Xbox. Data and image credits appear on the site.
