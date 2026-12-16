"""Atomically update the published crossword after collection and reconstruction."""

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

from .crossword_client import CollectionError, collect_puzzle, source_date
from .validate_crossword import SOURCE_URL, validate


def read_puzzle(path):
    try:
        return validate(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return None


def atomic_write(path, puzzle):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=path.parent,
            prefix=".crossword-", suffix=".tmp", delete=False,
        ) as output:
            temporary = Path(output.name)
            output.write(json.dumps(puzzle, ensure_ascii=False, indent=2) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


def update_crossword(path, collector=collect_puzzle, date=None):
    date = date or source_date()
    previous = read_puzzle(path)
    if previous and previous["date"] > date:
        raise CollectionError("Refusing to replace a newer crossword with an older date.")
    if previous and previous["date"] == date and previous["source"]["url"] == SOURCE_URL:
        print(f"Crossword {date} is already current; no source requests needed.", flush=True)
        return previous, False
    puzzle = collector(date)
    validate(puzzle)
    if puzzle["date"] != date:
        raise CollectionError("Collected crossword did not match the requested date.")
    atomic_write(path, puzzle)
    print(f"Updated {puzzle['width']}x{puzzle['height']} crossword for {date}.", flush=True)
    return puzzle, True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-path", type=Path, default=Path("public/data/crossword.json"))
    args = parser.parse_args()
    try:
        puzzle, changed = update_crossword(args.data_path)
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            with open(summary, "a", encoding="utf-8") as output:
                output.write(
                    f"### Crossword\n\n{puzzle['date']}: "
                    f"{'updated' if changed else 'already current'}; "
                    f"{puzzle['width']}x{puzzle['height']} grid.\n"
                )
        return 0
    except (CollectionError, OSError, ValueError) as error:
        print(f"Crossword update failed; last valid puzzle is retained. {error}",
              file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
