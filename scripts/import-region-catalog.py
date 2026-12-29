"""Rebuild the selectable nationwide region catalog from MOIS's official legal-code ZIP.
Usage: python scripts/import-region-catalog.py "path/to/법정동코드 전체자료.zip"
This offline importer does not acquire user locations or contact any service.
"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

def collect(raw):
    rows = csv.reader(io.StringIO(raw.decode("cp949")), delimiter="\t")
    if next(rows) != ["법정동코드", "법정동명", "폐지여부"]:
        raise ValueError("Unrecognized official header")
    data = {}
    names = set()
    for code, full_name, status in rows:
        if status not in {"존재", "폐지"} or not re.fullmatch(r"[0-9]{10}", code):
            raise ValueError(f"Invalid source row: {code}")
        # Code components: 시도(2), 시군구(3), 읍면동(3), 리(2).
        # Sejong's 3611000000 is a valid district-level city without a separate province.
        if status != "존재" or code.endswith("00000000") or not code.endswith("00"):
            continue
        name = " ".join(full_name.split())
        if not name or code in data or name in names:
            raise ValueError(f"Non-unique region: {code} {name}")
        names.add(name)
        data[code] = name
    if len(data) < 5000 or len({c[:2] for c in data}) < 16:
        raise ValueError("Unexpected coverage: review source format before replacing")
    return sorted(data.items())

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with zipfile.ZipFile(args.archive) as archive:
        entries = [item for item in archive.infolist() if item.filename.lower().endswith(".txt")]
        if len(entries) != 1 or entries[0].file_size > 16 * 1024 * 1024:
            raise ValueError("Expected one official TSV text file, at most 16 MiB")
        raw = archive.read(entries[0])
    data = collect(raw)
    lines = ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in data)
    dest = Path(__file__).resolve().parents[1] / "src/features/regions/regions.generated.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("[\n" + lines + "\n]\n", encoding="utf-8", newline="\n")
    print(f"{len(data)} entries; source TSV SHA256: {hashlib.sha256(raw).hexdigest()}; output SHA256: {hashlib.sha256(dest.read_bytes()).hexdigest()}")
