"""Atomically replace the published Daily Tens puzzle after full validation."""

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

from .daily_tens_client import CollectionError, SOURCE_URL, collect_puzzle, source_date
from .validate_daily_tens import validate


def read_puzzle(path):
    try:
        return validate(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return None


def fresh(puzzle, date):
    source = puzzle.get("source") if isinstance(puzzle, dict) else None
    return (
        puzzle is not None
        and puzzle.get("date") == date
        and isinstance(source, dict)
        and source.get("url") == SOURCE_URL
        and bool(source.get("retrievedAt"))
        and bool(puzzle.get("possibleAnswers"))
    )


def atomic_write(path, puzzle):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(puzzle, ensure_ascii=False, indent=2) + "\n"
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=path.parent,
            prefix=".daily-tens-", suffix=".tmp", delete=False,
        ) as output:
            temporary = Path(output.name)
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


def update_daily_tens(path, collector=collect_puzzle, date=None):
    date = date or source_date()
    previous = read_puzzle(path)
    if previous and previous["date"] > date:
        raise CollectionError("Refusing to replace a newer Daily Tens puzzle with an older date.")
    if fresh(previous, date):
        print(f"Daily Tens {date} is already current; no source requests needed.", flush=True)
        return previous, False

    puzzle = collector(date)
    validate(puzzle)
    if not fresh(puzzle, date):
        raise CollectionError("Collected Daily Tens puzzle did not match the requested date.")
    if previous and previous["date"] < date and puzzle["id"] <= previous["id"]:
        raise CollectionError("Daily Tens is still serving an older puzzle; keeping the last good file.")
    atomic_write(path, puzzle)
    print(f"Updated Daily Tens {date}: puzzle #{puzzle['id']} with {len(puzzle['possibleAnswers'])} eligible guesses.", flush=True)
    return puzzle, True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-path", type=Path, default=Path("public/data/daily-tens.json"))
    args = parser.parse_args()
    try:
        puzzle, changed = update_daily_tens(args.data_path)
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            with open(summary, "a", encoding="utf-8") as output:
                output.write(
                    f"### Daily Tens\n\n{puzzle['date']}: "
                    f"{'updated' if changed else 'already current'}. "
                    f"Validated puzzle #{puzzle['id']} with ten ranked answers.\n"
                )
        return 0
    except (CollectionError, OSError, ValueError) as error:
        print(
            f"Daily Tens update failed; last published puzzle is retained. {error}",
            file=sys.stderr, flush=True,
        )
        return 1


if __name__ == "__main__":
    sys.exit(main())
