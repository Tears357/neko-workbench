#!/usr/bin/env python3
"""Reference builder for neko-workbench Unified SQLite Library packs (.db).

Zero external dependencies (Python standard library only).
Usage:
    python build_sample_db.py --input sample-library-source.json --output sample-library.db --pack-name "Sample Pack"
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sqlite3
from collections import Counter

VALID_LIB_TYPES = {
    "character",
    "artist",
    "tag",
    "pose",
    "outfit",
    "stage",
    "lighting",
    "style",
    "prompt_scene",
}

VALID_RATINGS = {"sfw", "ecchi", "r18", "r18g"}

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,
  lib_type    TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL,
  value       TEXT NOT NULL,
  alias       TEXT NOT NULL DEFAULT '',
  series      TEXT NOT NULL DEFAULT '',
  rating      TEXT NOT NULL DEFAULT 'sfw',
  thumb_rel   TEXT,
  popularity  INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_type_rating_pop
  ON items (lib_type, rating, popularity DESC);
CREATE INDEX IF NOT EXISTS idx_items_category
  ON items (category);
CREATE INDEX IF NOT EXISTS idx_items_rating
  ON items (rating);
"""


def validate_thumb_rel(raw: str | None) -> str | None:
    if not raw:
        return None
    rel = str(raw).replace("\\", "/").strip()
    if not rel:
        return None
    p = pathlib.PurePosixPath(rel)
    if p.is_absolute() or ".." in p.parts or ":" in rel:
        raise ValueError(f"Unsafe thumb_rel path (must be relative, no '..'): {raw}")
    return rel


def build_db(input_path: pathlib.Path, output_path: pathlib.Path, pack_name: str) -> None:
    data = json.loads(input_path.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError("Input JSON must be a list of item objects")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()

    conn = sqlite3.connect(str(output_path))
    try:
        conn.executescript(SCHEMA_SQL)
        type_counts: Counter[str] = Counter()
        rating_counts: Counter[str] = Counter()

        rows = []
        for idx, raw in enumerate(data, start=1):
            if not isinstance(raw, dict):
                continue
            lib_type = str(raw.get("lib_type", "")).strip()
            if lib_type not in VALID_LIB_TYPES:
                raise ValueError(f"Row {idx}: invalid lib_type '{lib_type}'")
            rating = str(raw.get("rating", "sfw")).strip().lower()
            if rating not in VALID_RATINGS:
                raise ValueError(f"Row {idx}: invalid rating '{rating}'")
            item_id = str(raw.get("id") or f"{lib_type}:{idx}").strip()
            name = str(raw.get("name", "")).strip()
            value = str(raw.get("value", "")).strip()
            if not name or not value:
                raise ValueError(f"Row {idx}: 'name' and 'value' are required")
            thumb_rel = validate_thumb_rel(raw.get("thumb_rel"))

            rows.append(
                (
                    item_id,
                    lib_type,
                    str(raw.get("category", "")).strip(),
                    name,
                    value,
                    str(raw.get("alias", "")).strip(),
                    str(raw.get("series", "")).strip(),
                    rating,
                    thumb_rel,
                    int(raw.get("popularity", 0) or 0),
                    str(raw.get("source", pack_name)).strip(),
                )
            )
            type_counts[lib_type] += 1
            rating_counts[rating] += 1

        conn.executemany(
            """
            INSERT INTO items
              (id, lib_type, category, name, value, alias, series, rating, thumb_rel, popularity, source)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )

        meta_entries = [
            ("schema_version", "1"),
            ("pack_name", pack_name),
            ("total_items", str(len(rows))),
            ("type_counts", json.dumps(dict(type_counts), ensure_ascii=False)),
            ("rating_counts", json.dumps(dict(rating_counts), ensure_ascii=False)),
        ]
        conn.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", meta_entries)
        conn.commit()

        check = conn.execute("PRAGMA integrity_check").fetchone()
        if not check or check[0] != "ok":
            raise RuntimeError(f"PRAGMA integrity_check failed: {check}")

        print(f"Built: {output_path}")
        print(f"Total items: {len(rows)}")
        print(f"Types: {dict(type_counts)}")
        print(f"Ratings: {dict(rating_counts)}")
        print(f"Integrity: {check[0]}")
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a neko-workbench sample SQLite library .db")
    parser.add_argument("--input", type=pathlib.Path, default=pathlib.Path("sample-library-source.json"))
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("sample-library.db"))
    parser.add_argument("--pack-name", type=str, default="猫猫工作台样例词库")
    args = parser.parse_args()
    build_db(args.input, args.output, args.pack_name)


if __name__ == "__main__":
    main()
