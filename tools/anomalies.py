"""List suspected duplicates, typos, missing images and broken references. Reads only; changes nothing.

    python tools/anomalies.py          writes reports/data-anomalies.md
"""
import collections
import json
import re

import fh6tools as ft


def load(name):
    return json.loads(ft.read_text(ft.DATA / ft.DATASETS[name][0]))


def key(name):
    return re.sub(r"[^0-9a-z一-鿿]", "", str(name).lower())


CODE = re.compile(r"^\d{9}$")

# Items the owner has reviewed (2026-11-30). The data keeps its values; the report lists them as settled.
# items=None settles the whole section, because the page now handles every such case the same way.
DECISIONS = {
    "赛事推荐：同车同码同用途同等级重复": (None,
        "保留全部来源记录。前台每车每码只显示一张推荐卡，同码的其他来源收进卡片的「更多来源」，同一作者跨平台转载只算一次推荐。"),
    "涂装：设计没有预览图": ({"2018 Ferrari Portofino: 105773145", "2018 Ferrari Portofino: 337220794"},
        "原片字幕与作者公布的涂装码冲突，继续显示「图片待核实」和原片入口；能逐个确认作品与代码对应后再配图。"),
    "改装车辆：记录没有价格": ({"aftermarket-motoki: 2019 Toyota 4Runner TRD Pro (SHI5)"},
        "保留空价，页面显示「价格待核实」，价格升序和降序都排在最后。35,700 CR 属于 SHI4 车位，不能回填 SHI5。"),
    "改装车辆：同一车位同车同 PI 重复": ({"aftermarket-tokyo-house: ('TOK2', '2019 Nissan 370Z Nismo', 'A 603') × 2"},
        "确有两档报价，保留两条记录；同一张车卡写「已记录售价：29,899 CR、39,100 CR」。"),
}


def main():
    catalog, tunes, recs, i18n, mapd, liveries, ranks = (load(n) for n in ("catalog", "tunes", "recommendations", "i18n", "map", "liveries", "rankings"))
    roster = set(catalog["cars"]) | {c["name"] for c in tunes["cars"]}
    roster_keys = {key(n): n for n in roster}
    found = collections.OrderedDict()

    def add(section, item):
        found.setdefault(section, []).append(item)

    def check_car(section, name, where):
        if name in roster:
            return
        near = roster_keys.get(key(name))
        if near:
            add(section + "：车名写法与车库不同（页面按忽略大小写和符号仍能对上）", f"{where}: “{name}” ≈ “{near}”")
        else:
            add(section + "：车名在车库里找不到", f"{where}: “{name}”")

    # catalog
    for index, row in enumerate(catalog["rewards"]):
        check_car("赛季奖励", row["name"], f"rewards[{index}] S{row.get('series')} {row.get('season')}")
    seen = collections.Counter((r.get("series"), r.get("season"), r.get("kind"), r.get("event"), r.get("name"), r.get("points")) for r in catalog["rewards"])
    for item, count in seen.items():
        if count > 1:
            add("赛季奖励：完全相同的奖励出现多次", f"{item} × {count}")
    for name, car in catalog["cars"].items():
        if not car.get("image"):
            add("车型：没有图片", name)
    for name in catalog.get("acquisitionGuides", {}):
        check_car("获取攻略", name, "acquisitionGuides")
    inv = catalog.get("aftermarketInventory", {}).get("sites", {})
    point_ids = {p["id"] for p in mapd["points"]}
    stocked = set()
    for site, entry in inv.items():
        if site not in point_ids:
            add("改装车辆：库存地点在地图上找不到", site)
        vehicles = list(entry.get("vehicles", [])) + [v for bay in entry.get("bays", []) or [] for v in bay.get("vehicles", [])]
        for vehicle in vehicles:
            stocked.add(vehicle["name"])
            check_car("改装车辆", vehicle["name"], site)
            if vehicle.get("price") in (None, ""):
                add("改装车辆：记录没有价格", f"{site}: {vehicle['name']} ({vehicle.get('bay')})")
        dup = collections.Counter((v.get("bay"), v.get("name"), v.get("pi")) for v in vehicles)
        for item, count in dup.items():
            if count > 1:
                add("改装车辆：同一车位同车同 PI 重复", f"{site}: {item} × {count}")
    for name in catalog.get("aftermarketCarPhotos", {}):
        if name not in stocked:
            add("改装车辆：照片对应的车型不在任何库存里", name)
    for point in catalog.get("mapPointPhotos", {}):
        if point not in point_ids and point != (catalog.get("weeklyTreasureChest") or {}).get("id"):
            add("地图：点位照片找不到对应点位", point)

    # map
    width, height = mapd["image"]["width"], mapd["image"]["height"]
    for point in mapd["points"]:
        if not (0 <= point["x"] <= width and 0 <= point["y"] <= height):
            add("地图：点位超出底图范围", point["id"])
    for a_index, a in enumerate(mapd["points"]):
        for b in mapd["points"][a_index + 1:]:
            if a["layer"] == b["layer"] and abs(a["x"] - b["x"]) <= 3 and abs(a["y"] - b["y"]) <= 3:
                add("地图：同一图层两个点几乎重合（3 像素内）", f"{a['id']} / {b['id']}")
    for spot in mapd.get("spots", []):
        if spot.get("pointId") and spot["pointId"] not in point_ids:
            add("地图：推荐卖车点指向不存在的点位", spot["pointId"])

    # tunes
    owners = collections.defaultdict(set)
    for car, builds in tunes["tunes"].items():
        check_car("调校", car, "tunes")
        for index, build in enumerate(builds):
            code = str(build.get("code", ""))
            if not CODE.match(code):
                add("调校：用码不是 9 位数字", f"{car}[{index}]: {code}")
            owners[code].add(car)
        dup = collections.Counter(str(b.get("code")) for b in builds)
        for code, count in dup.items():
            if count > 1:
                add("调校：同一车型下同一用码重复", f"{car}: {code} × {count}")
    for code, cars in owners.items():
        if len(cars) > 1:
            add("调校：同一用码出现在不同车型", f"{code}: {sorted(cars)}")
    for car in tunes["cars"]:
        if not car.get("image"):
            add("调校车库：没有图片", car["name"])
    urls = collections.Counter(s.get("url") for s in tunes["sources"])
    for url, count in urls.items():
        if count > 1:
            add("调校来源索引：同一网址重复", f"{url} × {count}")

    # recommendations
    rec_seen = collections.Counter()
    for index, record in enumerate(recs["records"]):
        check_car("赛事推荐", record.get("car"), f"records[{index}]")
        code = str(record.get("code", ""))
        if code and not CODE.match(code):
            add("赛事推荐：用码不是 9 位数字", f"records[{index}] {record.get('car')}: {code}")
        if not str(record.get("sourceUrl", "")).startswith("https://"):
            add("赛事推荐：没有 https 来源", f"records[{index}] {record.get('car')}")
        rec_seen[(record.get("car"), code, record.get("discipline"), record.get("class"))] += 1
    for item, count in rec_seen.items():
        if count > 1:
            add("赛事推荐：同车同码同用途同等级重复", f"{item} × {count}")

    # liveries
    codes = collections.Counter()
    for index, pack in enumerate(liveries):
        check_car("涂装", pack["car"], f"liveries[{index}]")
        if not pack.get("cover"):
            add("涂装：作品包没有封面", pack["car"])
        for design in pack["designs"]:
            code = str(design.get("code", ""))
            codes[code] += 1
            if not CODE.match(code):
                add("涂装：涂装码不是 9 位数字", f"{pack['car']}: {code}")
            if not (design.get("preview") or {}).get("src"):
                add("涂装：设计没有预览图", f"{pack['car']}: {code}")
    for code, count in codes.items():
        if count > 1:
            add("涂装：同一涂装码出现多次", f"{code} × {count}")

    # rankings
    track_ids = {t["id"] for t in ranks["tracks"]}
    with_board = {b["trackId"] for b in ranks["boards"]}
    for track in ranks["tracks"]:
        if track.get("board") != "weekly" and track["id"] not in with_board:
            add("赛道榜：常设路线没有任何榜单", track["id"])
    for bi, board in enumerate(ranks["boards"]):
        if not board.get("rows"):
            add("赛道榜：榜单没有成绩", f"{board['trackId']} / {board['class']}")
        for ri, row in enumerate(board.get("rows", [])):
            check_car("赛道榜", row["car"], f"boards[{bi}].rows[{ri}] {board['trackId']}/{board['class']}")
            if row.get("code") and not CODE.match(str(row["code"])):
                add("赛道榜：用码不是 9 位数字", f"boards[{bi}].rows[{ri}]: {row['code']}")
    for index, run in enumerate(ranks["runs"]):
        if run["trackId"] not in track_ids:
            add("赛道榜：实测指向不存在的路线", f"runs[{index}] {run['trackId']}")
        check_car("赛道榜实测", run["car"], f"runs[{index}] {run['trackId']}/{run['class']}")
        if run.get("code") and not CODE.match(str(run["code"])):
            add("赛道榜：实测用码不是 9 位数字", f"runs[{index}]: {run['code']}")
    dup = collections.Counter((r["trackId"], r["class"], r["car"], r.get("driver"), r["timeMs"]) for r in ranks["runs"])
    for item, count in dup.items():
        if count > 1:
            add("赛道榜：同一条实测出现多次", f"{item} × {count}")
    code_cars = collections.defaultdict(set)
    for b in ranks["boards"]:
        for r in b.get("rows", []):
            if r.get("code"):
                code_cars[str(r["code"])].add(r["car"])
    for r in ranks["runs"]:
        if r.get("code"):
            code_cars[str(r["code"])].add(r["car"])
    for code, cars in code_cars.items():
        if len(cars) > 1:
            add("赛道榜：同一用码对应不同车型", f"{code}: {sorted(cars)}")

    # i18n
    for name in i18n["cars"]:
        if name not in roster:
            add("中英文车名：词典里的车不在车库", name)

    open_items, settled = collections.OrderedDict(), collections.OrderedDict()
    for section, items in found.items():
        decided, note = DECISIONS.get(section, (set(), ""))
        for item in items:
            if decided is None or item in decided:
                settled.setdefault(section, ([], note))[0].append(item)
            else:
                open_items.setdefault(section, []).append(item)

    def listing(items):
        out = [f"- {item}" for item in items[:20]]
        if len(items) > 20:
            out.append(f"- …另有 {len(items) - 20} 条")
        return out + [""]

    lines = ["# 数据疑点清单 / Suspected data issues", "",
             "只列出疑点，所有数据保持原值，等你决定。每类最多列 20 条示例。", ""]
    for section, items in open_items.items():
        lines += [f"## {section}（{len(items)}）", ""] + listing(items)
    if not open_items:
        lines += ["没有待决定的疑点。", ""]
    if settled:
        lines += ["# 已决定，保留原值 / Reviewed, kept as is", ""]
        for section, (items, note) in settled.items():
            lines += [f"## {section}（{len(items)}）", "", f"决定：{note}", ""] + listing(items)
    ft.write_text(ft.REPORTS / "data-anomalies.md", "\n".join(lines))
    for section, items in open_items.items():
        print(f"{len(items):5}  {section}")
    for section, (items, _) in settled.items():
        print(f"{len(items):5}  {section} (decided)")
    print("open", sum(map(len, open_items.values())), "decided", sum(len(v[0]) for v in settled.values()))


if __name__ == "__main__":
    main()
