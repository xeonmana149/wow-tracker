"""Export the Forever Encyclopedia's data from Forever UI to JSON for the website.

2026-12-09, "can we remove the forever encylopedia from the game and put it
all onto the website" / "Move everything": the encyclopedia, quest
directory, class trainer guide, gear tooltips and book tracking leave the
addon, and the site's /encyclopedia pages read the same data from
data/encyclopedia/*.json.

Loads the addon's generated data files exactly as the game does (each file
gets the addon name and the shared `ns` table) and writes every `ns.*`
table it filled in to its own JSON file. Lua tables with keys 1..n become
arrays; others become objects with string keys.

Run from the repo root:  python scripts/export-encyclopedia-web.py
The data files left the addon folder after Forever UI 0.3.7, so a file that
isn't there is read from git at LAST_REV (5655369, Forever UI 0.3.7), the
last commit that has them. Pick another commit with --rev <commit>. To
change the data now, edit data/encyclopedia/*.json, or restore the files
from that commit, rebuild them, and run this again.
"""
import json
import subprocess
import sys
from pathlib import Path

from lupa.lua51 import LuaRuntime, lua_type

ROOT = Path(__file__).resolve().parents[1]
ADDON = ROOT / "addon/ForeverUI"
OUT = ROOT / "data/encyclopedia"
FILES = [
    "ReferenceData",
    "IndependentReferenceData",
    "BulkReferenceData",
    "NpcReferenceData",
    "NpcQuestRelations",
    "NpcLocationsData",
    "FavorEvidence",
    "VendorStockData",
    "QuestDiscoveryData",
]


LAST_REV = "5655369"


def source(name: str, rev: str | None) -> str:
    if not rev and not (ADDON / f"{name}.lua").exists():
        rev = LAST_REV
    if rev:
        return subprocess.run(
            ["git", "show", f"{rev}:addon/ForeverUI/{name}.lua"], cwd=ROOT, capture_output=True, check=True
        ).stdout.decode("utf-8-sig")
    return (ADDON / f"{name}.lua").read_text(encoding="utf-8-sig")


def plain(v):
    if lua_type(v) != "table":
        return v
    keys = list(v.keys())
    if keys and all(isinstance(k, int) for k in keys) and sorted(keys) == list(range(1, len(keys) + 1)):
        return [plain(v[i]) for i in range(1, len(keys) + 1)]
    # Sparse arrays (holes, e.g. [1],[2],[4]) and maps: string keys
    return {str(k): plain(v[k]) for k in keys}


def main():
    rev = sys.argv[sys.argv.index("--rev") + 1] if "--rev" in sys.argv else None
    lua = LuaRuntime(unpack_returned_tuples=True)
    ns = lua.table()
    run = lua.execute(
        "return function(src, name, ns)"
        " local f, e = loadstring(src, '@' .. name); if not f then error(e) end"
        " setfenv(f, setmetatable({}, {__index = _G})); return f('ForeverUI', ns) end"
    )
    for name in FILES:
        run(source(name, rev), name, ns)
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for key in sorted(ns.keys()):
        data = plain(ns[key])
        path = OUT / f"{key}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        size = path.stat().st_size
        total += size
        print(f"{key}.json  {size // 1024} KB")
    print(f"total {total // 1024} KB")


if __name__ == "__main__":
    main()
