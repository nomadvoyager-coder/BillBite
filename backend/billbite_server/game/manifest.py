import json
from pathlib import Path
from django.conf import settings

PATH = settings.BASE_DIR.parents[1] / "contracts" / "cafe.v1.json"
with PATH.open(encoding="utf-8") as f:
    MAP = json.load(f)
assert MAP["version"] == "cafe.v1" and len(MAP["spawns"]) >= 6 and len(MAP["search_points"]) >= 12
POINTS = {p["id"]: p for p in MAP["search_points"]}
def collides(x, y, radius=12):
    if x-radius < 0 or y-radius < 0 or x+radius > MAP["width"] or y+radius > MAP["height"]: return True
    return any(x+radius > w["x"] and x-radius < w["x"]+w["width"] and y+radius > w["y"] and y-radius < w["y"]+w["height"] for w in MAP["walls"])
def validate_map():
    for p in MAP["spawns"]:
        if collides(p["x"], p["y"]): raise ValueError(f"Blocked spawn {p['id']}")
    for p in MAP["search_points"].values() if isinstance(MAP["search_points"], dict) else MAP["search_points"]:
        if collides(p["x"], p["y"]): raise ValueError(f"Blocked anchor {p['id']}")
validate_map()
