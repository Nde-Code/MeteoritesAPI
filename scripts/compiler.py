#!/usr/bin/env python3
"""
Meteorites CSV -> JSON converter.

Converts the NASA "Meteorite Landings" CSV file into a compact JSON file,
with optional clean-up, spatial thinning (grid) and record limiting.

Formatted using https://formatter.org/python-formatter with the "Column Limit" parameter set to 88.

Usage
-----
    python meteorites_to_json.py --input data.csv --output out.json
    python meteorites_to_json.py --input data.csv --output out.json \
        --clean-up --grid 2.0 --limit 500 --minify --debug 1

How it works
------------
1. The CSV header is checked against the expected columns (see EXPECTED_FIELDS).
   Any mismatch, malformed row or non-numeric `id` aborts the script (exit code 1).
2. Rows are read one by one. Reading stops as soon as `--limit` records have
   been accepted (0 = unlimited).
3. With `--clean-up`:
   - meteorites with missing/unparsable coordinates, (0.0, 0.0) coordinates or
     a GeoLocation equal to "(0.0, 0.0)" are removed;
   - empty `recclass`, `fall` and `year` become "Unknown", empty `mass` becomes "N/A".
4. With `--grid N` (N > 0, in degrees), the map is divided into cells of N degrees
   and only the first meteorite met in each cell is kept.
5. The accepted records are shuffled, renamed `meteorite_1`, `meteorite_2`, ...
   and written to the output JSON file (indented, or minified with `--minify`).

Output format
-------------
    {
        "meteorites": {
            "meteorite_1": {
                "id": "...", "name": "...", "recclass": "...", "mass": "...",
                "fall": "...", "year": "...", "latitude": "...", "longitude": "..."
            },
            ...
        }
    }

Limitations
-----------
- Requires Python 3.10+ (uses `X | None` type hints).
- Values are exported as strings, exactly as read from the CSV (no numeric
  conversion), and the `GeoLocation` column is not exported.
- The grid filter only applies to rows with valid numeric coordinates; rows
  without coordinates are kept unless `--clean-up` is used.
- The grid keeps the *first* meteorite per cell in file order (not the best or
  the heaviest), and `--limit` applies before shuffling.
- The shuffle is not seeded: the output order differs on each run.
- The whole selection is held in memory before being written.
- Debug messages go to stderr through `logging`; the final summary goes to stdout.
"""

import argparse
import csv
import json
import logging
import random
import sys
from pathlib import Path

logger = logging.getLogger(__name__)

EXPECTED_FIELDS = [
    "name",
    "id",
    "nametype",
    "recclass",
    "mass (g)",
    "fall",
    "year",
    "reclat",
    "reclong",
    "GeoLocation",
]

# --debug value -> logging level
DEBUG_LEVELS = {0: logging.WARNING, 1: logging.INFO, 2: logging.DEBUG}

SUMMARY_WIDTH = 40


class InputError(Exception):
    """Raised when the input file is missing or does not have the expected format."""


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
def is_invalid_location(
    lat: float | None, lon: float | None, geolocation: str | None
) -> bool:
    """Return True if the coordinates are missing or equal to (0.0, 0.0)."""
    if lat is None or lon is None:
        return True

    if lat == 0.0 and lon == 0.0:
        return True

    if geolocation:
        geo = geolocation.strip().replace('"', "")
        if geo == "(0.0, 0.0)":
            return True

    return False


def normalize_if_empty(value: str | None, default: str) -> str:
    """Return the stripped value, or `default` if it is None or blank."""
    if value is None:
        return default

    value = value.strip()
    return value if value else default


def parse_coordinates(lat_str: str, lon_str: str) -> tuple[float | None, float | None]:
    """Convert coordinate strings to floats, or (None, None) if not parsable."""
    if lat_str and lon_str:
        try:
            return float(lat_str), float(lon_str)
        except ValueError:
            pass
    return None, None


def grid_cell_key(lat: float, lon: float, cell_size: float) -> str:
    """Return the identifier of the grid cell containing the given point."""
    return f"{round(lat / cell_size)}_{round(lon / cell_size)}"


def validate_row(row: dict, line_number: int) -> None:
    """Raise InputError if the row is malformed or has a non-numeric id."""
    if any(field not in row or row[field] is None for field in EXPECTED_FIELDS):
        raise InputError(
            f"Invalid row structure at line {line_number}. "
            "Missing or malformed fields."
        )

    if not row["id"].isdigit():
        raise InputError(f"Invalid id at line {line_number}.")


def build_record(row: dict, lat_str: str, lon_str: str, clean_up: bool) -> dict:
    """Build the exported meteorite record from a CSV row."""
    recclass = row.get("recclass")
    mass = row.get("mass (g)")
    fall = row.get("fall")
    year = row.get("year")

    if clean_up:
        recclass = normalize_if_empty(recclass, "Unknown")
        mass = normalize_if_empty(mass, "N/A")
        fall = normalize_if_empty(fall, "Unknown")
        year = normalize_if_empty(year, "Unknown")
    else:
        recclass = recclass or ""
        mass = (mass or "").strip()
        fall = fall or ""
        year = year or ""

    return {
        "id": row.get("id"),
        "name": row.get("name", "Unknown"),
        "recclass": recclass,
        "mass": mass,
        "fall": fall,
        "year": year,
        "latitude": lat_str,
        "longitude": lon_str,
    }


# --------------------------------------------------------------------------- #
# Main steps
# --------------------------------------------------------------------------- #
def load_meteorites(
    input_path: Path, grid: float, limit: int, clean_up: bool
) -> list[dict]:
    """Read the CSV file and return the list of accepted meteorite records."""
    if not input_path.exists():
        raise InputError(f"Input file not found: {input_path}")

    logger.info("Reading CSV file: %s", input_path)

    use_grid = grid > 0
    use_limit = limit > 0
    seen_cells: set[str] = set()
    records: list[dict] = []

    with input_path.open(newline="", encoding="utf-8") as csvfile:
        reader = csv.DictReader(csvfile)

        if reader.fieldnames != EXPECTED_FIELDS:
            raise InputError(
                "CSV header does not match expected format.\n"
                f"Expected: {EXPECTED_FIELDS}\n"
                f"Found   : {reader.fieldnames}"
            )

        # Line 1 is the header, so data starts at line 2.
        for line_number, row in enumerate(reader, start=2):
            validate_row(row, line_number)

            if use_limit and len(records) >= limit:
                break

            lat_str = (row.get("reclat") or "").strip()
            lon_str = (row.get("reclong") or "").strip()
            lat, lon = parse_coordinates(lat_str, lon_str)

            if clean_up and is_invalid_location(lat, lon, row.get("GeoLocation")):
                logger.debug(
                    "Clean-up: removed meteorite (%s) with invalid or missing location",
                    row.get("name", "Unknown"),
                )
                continue

            if use_grid and lat is not None and lon is not None:
                cell_key = grid_cell_key(lat, lon, grid)
                if cell_key in seen_cells:
                    continue
                seen_cells.add(cell_key)

            record = build_record(row, lat_str, lon_str, clean_up)
            records.append(record)

            logger.debug("Accepted meteorite: %s (%s, %s)", record["name"], lat, lon)

    return records


def build_output(records: list[dict]) -> dict:
    """Shuffle the records and index them as meteorite_1, meteorite_2, ..."""
    logger.info("Shuffling %d records", len(records))
    random.shuffle(records)

    return {
        "meteorites": {
            f"meteorite_{i}": record for i, record in enumerate(records, start=1)
        }
    }


def write_json(data: dict, output_path: Path, minify: bool) -> None:
    """Write the data to a JSON file, creating parent directories if needed."""
    logger.info("Writing JSON output: %s", output_path)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as f:
        if minify:
            json.dump(data, f, separators=(",", ":"))
        else:
            json.dump(data, f, indent=4)


def format_summary(output_path: Path, count: int, grid: float, limit: int) -> str:
    """Build the final export summary shown to the user."""
    rows = {
        "Output file path": output_path,
        "Records exported": f"{count} meteorites",
        "Grid filtering": "Enabled" if grid > 0 else "Disabled",
        "Record limit": limit if limit > 0 else "Unlimited",
    }

    lines = [
        "=" * SUMMARY_WIDTH,
        "Export completed successfully".center(SUMMARY_WIDTH),
        "-" * SUMMARY_WIDTH,
        *(f"- {label:<18}: {value}" for label, value in rows.items()),
        "=" * SUMMARY_WIDTH,
    ]
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert a meteorites CSV file to JSON with optional grid filtering."
    )

    parser.add_argument("--input", required=True, help="Input CSV file path")
    parser.add_argument("--output", required=True, help="Output JSON file path")
    parser.add_argument(
        "--grid",
        type=float,
        default=0.0,
        help="Grid cell size in degrees (disable grid if <= 0)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help=(
            "Maximum number of records (0 = unlimited); "
            "processing stops as soon as the limit is reached"
        ),
    )
    parser.add_argument(
        "--clean-up",
        action="store_true",
        help=(
            "Remove meteorites with invalid coordinates "
            "(0.0, 0.0 or GeoLocation '(0.0, 0.0)')"
        ),
    )
    parser.add_argument(
        "--minify",
        action="store_true",
        help="Minify the output JSON file (remove indentation and extra spaces)",
    )
    parser.add_argument(
        "--debug",
        type=int,
        choices=sorted(DEBUG_LEVELS),
        default=0,
        help="Debug level: 0 = silent, 1 = info, 2 = verbose",
    )

    return parser.parse_args()


def main() -> int:
    args = parse_args()
    logging.basicConfig(level=DEBUG_LEVELS[args.debug], format="%(message)s")

    input_path = Path(args.input)
    output_path = Path(args.output)

    try:
        records = load_meteorites(input_path, args.grid, args.limit, args.clean_up)
    except InputError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    data = build_output(records)
    write_json(data, output_path, args.minify)

    print(format_summary(output_path, len(records), args.grid, args.limit))
    return 0


if __name__ == "__main__":
    sys.exit(main())
