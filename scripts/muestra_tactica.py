"""Toma una muestra por nivel de la base de problemas de Lichess (CC0) y la deja en public/tactica.

Se corre a mano, solo para renovar los problemas (Python 3.14 o posterior):
    python scripts/muestra_tactica.py [lichess_db_puzzle.csv.zst ya descargado]
"""
import json
import random
import sys
import urllib.request
from compression import zstd
from pathlib import Path

URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst"
MIN, MAX, STEP, PER_BAND = 400, 2400, 100, 400
bands: dict[int, list] = {b: [] for b in range(MIN, MAX, STEP)}
seen = dict.fromkeys(bands, 0)

request = urllib.request.Request(URL, headers={"User-Agent": "muestra-tactica"})
source = open(sys.argv[1], "rb") if len(sys.argv) > 1 else urllib.request.urlopen(request)
with source as res, zstd.open(res, "rt", encoding="utf-8") as lines:
    next(lines)
    for line in lines:
        # PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
        pid, fen, moves, rating, deviation, popularity, plays, themes = line.split(",")[:8]
        band = int(rating) // STEP * STEP
        if band not in bands or int(plays) < 500 or int(popularity) < 85 or int(deviation) > 95:
            continue
        # Muestreo de reserva: todos los problemas del nivel tienen la misma probabilidad.
        seen[band] += 1
        at = len(bands[band]) if len(bands[band]) < PER_BAND else random.randrange(seen[band])
        if at < PER_BAND:
            bands[band][at:at + 1] = [[pid, fen, moves, int(rating), themes]]

out = Path(__file__).parent.parent / "public" / "tactica"
out.mkdir(parents=True, exist_ok=True)
for band, rows in bands.items():
    (out / f"{band}.json").write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
    print(band, len(rows), "de", seen[band])
