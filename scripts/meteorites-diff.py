#!/usr/bin/env python3
"""
Validate the meteorites database CSV by comparing a local and a remote copy.

IMPORTANT:
Do not modify this script without prior approval. It is part of the
automated dataset validation process and changes may affect the CI pipeline.

The local file is compared with the remote one (typically the deployed
version) and every difference is reported:

* header mismatches (columns added, removed or reordered),
* row count mismatches,
* added rows (only in the remote file),
* deleted rows (only in the local file),
* modified fields (same row, different value in a column).

Rows are matched through a key: the ``id`` column when present, otherwise
``name``, otherwise a hash of the whole row. Values are stripped of
surrounding whitespace before being compared.

Downloading the remote file is the fragile step (timeouts, DNS errors, HTTP
errors). It is logged in detail so a failure can be diagnosed from the output
alone, and it can be tuned with ``--timeout`` and ``--retries``.

Exit status
-----------
0 if both files are identical, 1 if differences were found or a file could
not be loaded.

Example
-------
::

    python validate_meteorites_csv.py \\
        --local-file data/meteorites.csv \\
        --remote-file https://example.com/meteorites.csv \\
        --timeout 60 --retries 2
"""

import argparse
import csv
import io
import socket
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

# --------------------------------------------------------------------------- #
# Constants & types
# --------------------------------------------------------------------------- #

VERSION = "1.1.0 (stable)"

#: Default timeout (seconds) of the remote download.
DEFAULT_TIMEOUT_S = 30

#: Delay (seconds) before the first retry; doubled after each failed retry.
RETRY_BASE_DELAY_S = 2

#: Size of the chunks read from the HTTP response.
DOWNLOAD_CHUNK_BYTES = 64 * 1024

#: Width of the separator lines printed in the output.
REPORT_WIDTH = 60

#: Report sections, in display order: (key in the report, title).
REPORT_CATEGORIES = [
    ("header_mismatch", "Header Mismatches"),
    ("count_mismatch", "Row Count Mismatches"),
    ("added_rows", "Added Rows"),
    ("deleted_rows", "Deleted Rows"),
    ("modified_fields", "Modified Fields"),
]

CsvRow = Dict[str, Any]
DifferenceReport = Dict[str, List[str]]


# --------------------------------------------------------------------------- #
# Logging
# --------------------------------------------------------------------------- #


def log_info(message: str) -> None:
    """Print an informational line."""
    print(f"[INFO] {message}")


def log_step(message: str) -> None:
    """Print a step header."""
    print(f"\n[STEP] {message}")


def log_ok(message: str) -> None:
    """Print a success line."""
    print(f"[ OK ] {message}")


def log_warn(message: str) -> None:
    """Print a warning (does not change the exit status)."""
    print(f"[WARN] {message}")


def log_fail(message: str) -> None:
    """Print a failure line."""
    print(f"[FAIL] {message}")


# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class CsvLoadError(ValueError):
    """A CSV file (local or remote) could not be loaded or parsed."""


class DownloadError(Exception):
    """One download attempt failed.

    Attributes
    ----------
    transient : bool
        ``True`` if retrying may succeed (timeout, network error, HTTP 5xx
        or 429); ``False`` for permanent errors (HTTP 4xx, bad encoding, ...).
    timeout : bool
        ``True`` if the failure was a timeout.
    """

    def __init__(self, message: str, transient: bool = False, timeout: bool = False):
        super().__init__(message)
        self.transient = transient
        self.timeout = timeout


# --------------------------------------------------------------------------- #
# Loading
# --------------------------------------------------------------------------- #


def load_csv_local(path: str) -> Tuple[List[CsvRow], List[str]]:
    """Load a CSV file from the local file system.

    Parameters
    ----------
    path : str
        Path of the UTF-8 encoded CSV file.

    Returns
    -------
    rows : list of dict
        One dictionary per data row (keys are the column names).
    fieldnames : list of str
        Column names, in file order.

    Raises
    ------
    CsvLoadError
        If the file is missing, unreadable, not UTF-8, malformed or has no
        header row.
    """
    try:
        with open(path, "r", encoding="utf-8") as handle:
            reader = csv.DictReader(handle)
            if reader.fieldnames is None:
                raise CsvLoadError("CSV file is empty or has no headers.")
            rows = list(reader)
            return rows, list(reader.fieldnames)
    except FileNotFoundError:
        raise CsvLoadError(f"File not found: {path}") from None
    except PermissionError:
        raise CsvLoadError(f"Permission denied while reading: {path}") from None
    except UnicodeDecodeError as exc:
        raise CsvLoadError(
            f"File is not valid UTF-8 (undecodable byte at position {exc.start}): {path}"
        ) from exc
    except csv.Error as exc:
        raise CsvLoadError(f"Malformed CSV in {path}: {exc}") from exc


def _is_timeout(exc: BaseException) -> bool:
    """Return ``True`` if ``exc`` is (or wraps) a socket timeout."""
    timeout_types = (socket.timeout, TimeoutError)
    if isinstance(exc, timeout_types):
        return True
    return isinstance(exc, urllib.error.URLError) and isinstance(
        exc.reason, timeout_types
    )


def _download_once(url: str, timeout: int) -> bytes:
    """Perform a single download attempt and return the raw response body.

    The body is read in chunks so that, on a timeout, the log can say how
    many bytes had been received (a timeout *before* any byte means the
    server never answered; a timeout *during* the body means a slow or
    stalled transfer).

    Raises
    ------
    DownloadError
        With a human-readable message describing exactly what went wrong.
    """
    started = time.monotonic()
    received = 0
    expected_size: Optional[str] = None
    chunks: List[bytes] = []

    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            status = getattr(response, "status", "?")
            expected_size = response.headers.get("Content-Length")
            final_url = response.geturl()

            details = f"HTTP {status} after {time.monotonic() - started:.1f}s"
            if final_url != url:
                details += f", redirected to {final_url}"
            if expected_size:
                details += f", Content-Length: {expected_size} bytes"
            log_info(f"  Server answered: {details}")

            while True:
                chunk = response.read(DOWNLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                chunks.append(chunk)
                received += len(chunk)

    except urllib.error.HTTPError as exc:
        raise DownloadError(
            f"HTTP error {exc.code} ({exc.reason})",
            transient=exc.code >= 500 or exc.code == 429,
        ) from exc
    except Exception as exc:
        if _is_timeout(exc):
            if received:
                total = f" of {expected_size}" if expected_size else ""
                where = f"while downloading the body ({received}{total} bytes received)"
            else:
                where = "before the server sent any data"
            raise DownloadError(
                f"timed out after {timeout}s {where}",
                transient=True,
                timeout=True,
            ) from exc
        if isinstance(exc, urllib.error.URLError):
            raise DownloadError(
                f"cannot reach the server ({exc.reason})", transient=True
            ) from exc
        raise DownloadError(f"{type(exc).__name__}: {exc}") from exc

    return b"".join(chunks)


def load_csv_remote(
    url: str, timeout: int = DEFAULT_TIMEOUT_S, retries: int = 0
) -> Tuple[List[CsvRow], List[str]]:
    """Download a CSV file over HTTP(S) and parse it.

    Every attempt is logged (duration, HTTP status, redirects, size, cause of
    failure). Transient failures (timeout, network error, HTTP 5xx/429) are
    retried up to ``retries`` times with an exponential back-off
    (2 s, 4 s, 8 s, ...); permanent failures are not.

    Parameters
    ----------
    url : str
        URL of the UTF-8 encoded CSV file.
    timeout : int, optional
        Timeout of each attempt, in seconds.
    retries : int, optional
        Number of additional attempts after the first one (0 = no retry).

    Returns
    -------
    rows : list of dict
    fieldnames : list of str

    Raises
    ------
    CsvLoadError
        If the download fails after all attempts, or the content is not a
        valid UTF-8 CSV with a header row.
    """
    attempts = max(0, retries) + 1
    data = b""

    for attempt in range(1, attempts + 1):
        log_info(
            f"Downloading (attempt {attempt}/{attempts}, timeout {timeout}s): {url}"
        )
        started = time.monotonic()
        try:
            data = _download_once(url, timeout)
            log_info(
                f"  Received {len(data)} bytes in {time.monotonic() - started:.1f}s"
            )
            break
        except DownloadError as err:
            elapsed = time.monotonic() - started
            log_warn(f"Attempt {attempt}/{attempts} failed after {elapsed:.1f}s: {err}")

            if attempt < attempts and err.transient:
                delay = RETRY_BASE_DELAY_S * 2 ** (attempt - 1)
                log_info(f"  Transient error, retrying in {delay}s...")
                time.sleep(delay)
                continue

            message = f"Failed to download remote CSV: {err}"
            if err.timeout:
                message += (
                    f"\n         Hint: the server did not answer in time. Try a larger "
                    f"--timeout (now {timeout}s) and/or --retries N, and check that "
                    f"the URL is reachable from this machine."
                )
            elif err.transient and attempts == 1:
                message += (
                    "\n         Hint: this error may be temporary, try --retries N."
                )
            raise CsvLoadError(message) from err

    try:
        content = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise CsvLoadError(
            f"Remote CSV is not valid UTF-8 (undecodable byte at position {exc.start})"
        ) from exc

    try:
        reader = csv.DictReader(io.StringIO(content))
        if reader.fieldnames is None:
            raise CsvLoadError("Remote CSV is empty or has no headers.")
        rows = list(reader)
        return rows, list(reader.fieldnames)
    except csv.Error as exc:
        raise CsvLoadError(f"Malformed remote CSV: {exc}") from exc


# --------------------------------------------------------------------------- #
# Row handling
# --------------------------------------------------------------------------- #


def normalize_row(row: CsvRow) -> CsvRow:
    """Normalise row values: strip whitespace and turn empty values into ``""``."""
    return {key: str(value).strip() if value else "" for key, value in row.items()}


def get_row_key(row: CsvRow) -> str:
    """Return the key identifying a row.

    The ``id`` column is used when present and non-empty, otherwise ``name``,
    otherwise a hash of the whole row (such a row can then only match an
    identical row).
    """
    if "id" in row and row["id"]:
        return str(row["id"])
    elif "name" in row and row["name"]:
        return str(row["name"])
    else:
        return str(hash(tuple(sorted(row.items()))))


def build_row_index(
    rows: List[CsvRow], fieldnames: List[str], label: str = "CSV"
) -> Dict[str, Tuple[int, CsvRow]]:
    """Index rows by key, remembering their line number in the file.

    If several rows share the same key, the last one wins and a warning is
    logged (the earlier rows are not compared).

    Parameters
    ----------
    rows : list of dict
        Rows as returned by the loaders.
    fieldnames : list of str
        Column names (currently unused, kept for API compatibility).
    label : str, optional
        Name of the file shown in warnings (``"local"`` / ``"remote"``).

    Returns
    -------
    dict
        ``key -> (line number, normalised row)``. Line 1 is the header, so
        the first data row is line 2.
    """
    index: Dict[str, Tuple[int, CsvRow]] = {}
    for line_num, row in enumerate(rows, start=2):  # Line 1 is header
        normalized = normalize_row(row)
        key = get_row_key(normalized)
        if key in index:
            log_warn(
                f"Duplicate key '{key}' in {label} CSV: line {line_num} overrides "
                f"line {index[key][0]} (the earlier row is ignored by the comparison)"
            )
        index[key] = (line_num, normalized)
    return index


def compare_row_fields(
    local_row: CsvRow, remote_row: CsvRow, fieldnames: List[str]
) -> Dict[str, Tuple[str, str]]:
    """Compare two rows column by column.

    Returns
    -------
    dict
        ``column -> (local value, remote value)`` for every column that differs.
    """
    differences = {}
    for field in fieldnames:
        local_val = str(local_row.get(field, "")).strip()
        remote_val = str(remote_row.get(field, "")).strip()
        if local_val != remote_val:
            differences[field] = (local_val, remote_val)
    return differences


# --------------------------------------------------------------------------- #
# Comparison
# --------------------------------------------------------------------------- #


def validate_meteorites_db(
    local_rows: List[CsvRow],
    remote_rows: List[CsvRow],
    local_fieldnames: List[str],
    remote_fieldnames: List[str],
    differences: DifferenceReport,
) -> None:
    """Compare the local and remote databases.

    Every difference found is appended to ``differences`` under one of the
    keys listed in :data:`REPORT_CATEGORIES`.
    """

    # --- Headers -------------------------------------------------------
    if local_fieldnames != remote_fieldnames:
        only_local = [f for f in local_fieldnames if f not in remote_fieldnames]
        only_remote = [f for f in remote_fieldnames if f not in local_fieldnames]
        message = (
            f"Column headers differ:\n"
            f"  Local:  {', '.join(local_fieldnames)}\n"
            f"  Remote: {', '.join(remote_fieldnames)}"
        )
        if only_local:
            message += f"\n  Only in local:  {', '.join(only_local)}"
        if only_remote:
            message += f"\n  Only in remote: {', '.join(only_remote)}"
        if not only_local and not only_remote:
            message += "\n  Same columns, different order."
        differences["header_mismatch"].append(message)

        # Compare every column of both files (local order first, then the
        # columns that only exist in the remote file).
        all_fields = list(local_fieldnames) + [
            f for f in remote_fieldnames if f not in local_fieldnames
        ]
    else:
        all_fields = local_fieldnames

    # --- Indexes -------------------------------------------------------
    local_index = build_row_index(local_rows, local_fieldnames, label="local")
    remote_index = build_row_index(remote_rows, remote_fieldnames, label="remote")

    # --- Deletions (in local but not in remote) ------------------------
    for key, (line_num, local_row) in local_index.items():
        if key not in remote_index:
            row_desc = local_row.get("name", local_row.get("id", key))
            differences["deleted_rows"].append(
                f"Line {line_num}: Row '{row_desc}' exists in local but not in remote"
            )

    # --- Additions and modifications -----------------------------------
    for key, (remote_line, remote_row) in remote_index.items():
        if key not in local_index:
            row_desc = remote_row.get("name", remote_row.get("id", key))
            differences["added_rows"].append(
                f"Line {remote_line}: New row '{row_desc}' in remote"
            )
        else:
            local_line, local_row = local_index[key]
            row_diffs = compare_row_fields(local_row, remote_row, all_fields)
            if row_diffs:
                row_desc = local_row.get("name", local_row.get("id", key))
                for field, (local_val, remote_val) in row_diffs.items():
                    differences["modified_fields"].append(
                        f"Line {local_line} '{row_desc}' → Column '{field}':\n"
                        f"    Local:  '{local_val}'\n"
                        f"    Remote: '{remote_val}'"
                    )

    # --- Total row count -----------------------------------------------
    if len(local_rows) != len(remote_rows):
        differences["count_mismatch"].append(
            f"Row count differs: Local has {len(local_rows)} rows, Remote has {len(remote_rows)} rows"
        )


def format_report(differences: DifferenceReport) -> None:
    """Print the comparison report, grouped by category, with a final summary."""
    if not any(differences.values()):
        print("✓ Meteorites database validation successful.")
        print("  Local and remote CSV files are identical.")
        return

    print("✗ Differences detected between local and remote databases:\n")

    for key, title in REPORT_CATEGORIES:
        if differences[key]:
            print(f"--- {title} ({len(differences[key])} issues) ---")
            for msg in differences[key]:
                print(f"  • {msg}")
            print()

    summary = ", ".join(
        f"{len(differences[key])} {title.lower()}"
        for key, title in REPORT_CATEGORIES
        if differences[key]
    )
    print(f"Summary: {summary}")


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #


def parse_args() -> argparse.Namespace:
    """Parse the command line."""
    parser = argparse.ArgumentParser(
        description="Validate meteorites database by comparing local and remote CSV files"
    )
    parser.add_argument(
        "--local-file", required=True, help="Path to local meteorites CSV"
    )
    parser.add_argument(
        "--remote-file", required=True, help="URL of remote meteorites CSV"
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=DEFAULT_TIMEOUT_S,
        help=f"Timeout in seconds of each download attempt (default: {DEFAULT_TIMEOUT_S})",
    )
    parser.add_argument(
        "--retries",
        type=int,
        default=0,
        help="Number of retries after a transient download failure, with "
        "exponential back-off (default: 0)",
    )
    return parser.parse_args()


def main() -> int:
    """Load both files, compare them and print the report.

    Returns
    -------
    int
        ``0`` if the files are identical, ``1`` otherwise (differences found
        or a file could not be loaded).
    """
    args = parse_args()
    started = time.monotonic()

    print("=" * REPORT_WIDTH)
    log_info(f"Meteorites database validation, script: v{VERSION}")
    log_info(f"Local file : {args.local_file}")
    log_info(f"Remote file: {args.remote_file}")
    log_info(f"Download   : timeout {args.timeout}s, retries {max(0, args.retries)}")
    print("=" * REPORT_WIDTH)

    # --- 1. Local file -------------------------------------------------
    log_step("1. Loading local CSV")
    try:
        local_rows, local_fieldnames = load_csv_local(args.local_file)
        log_ok(
            f"Loaded local CSV: {len(local_rows)} rows, {len(local_fieldnames)} columns"
        )
    except Exception as exc:
        log_fail(f"Error loading local CSV: {exc}")
        return 1

    # --- 2. Remote file ------------------------------------------------
    log_step("2. Downloading remote CSV")
    try:
        remote_rows, remote_fieldnames = load_csv_remote(
            args.remote_file, timeout=args.timeout, retries=args.retries
        )
        log_ok(
            f"Loaded remote CSV: {len(remote_rows)} rows, {len(remote_fieldnames)} columns"
        )
    except Exception as exc:
        log_fail(f"Error loading remote CSV: {exc}")
        return 1

    # --- 3. Comparison -------------------------------------------------
    log_step("3. Comparing local and remote")
    differences: DifferenceReport = defaultdict(list)
    validate_meteorites_db(
        local_rows, remote_rows, local_fieldnames, remote_fieldnames, differences
    )

    # --- 4. Report -----------------------------------------------------
    log_step("4. Report")
    format_report(differences)

    identical = not any(differences.values())
    print("\n" + "=" * REPORT_WIDTH)
    log_info(f"Done in {time.monotonic() - started:.1f}s")
    print("=" * REPORT_WIDTH)

    # Exit code: 0 if identical, 1 if differences found
    return 0 if identical else 1


if __name__ == "__main__":
    raise SystemExit(main())
