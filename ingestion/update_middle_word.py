"""Atomically replace the published Middle Word puzzle after full validation."""

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

from .middle_word_client import (
    CollectionError,
    SOURCE_URL,
    WORDLIST_COMMIT,
    WORDLIST_PROJECT_URL,
    WORDLIST_URL,
    WORD_RANGE,
    allowed_url,
    build_puzzle,
    collect_target,
    load_wordnik,
    source_date,
)
from .validate_middle_word import validate


def read_puzzle(path):
    try:
        puzzle = json.loads(path.read_text(encoding="utf-8"))
        return validate(puzzle)
    except (OSError, ValueError):
        return None


def fresh(puzzle, date, range_size=WORD_RANGE):
    if not puzzle or puzzle.get("date") != date:
        return False
    source = puzzle.get("source")
    dictionary = puzzle.get("dictionary")
    try:
        asset_url_is_allowed = allowed_url(source.get("assetUrl")) == source.get("assetUrl")
    except (CollectionError, TypeError, ValueError):
        asset_url_is_allowed = False
    return (
        isinstance(source, dict)
        and source.get("url") == SOURCE_URL
        and asset_url_is_allowed
        and bool(source.get("retrievedAt"))
        and isinstance(dictionary, dict)
        and dictionary.get("commit") == WORDLIST_COMMIT
        and dictionary.get("range") == range_size
        and dictionary.get("url") == WORDLIST_PROJECT_URL
        and dictionary.get("fileUrl") == WORDLIST_URL
        and dictionary.get("license") == "MIT"
    )


def atomic_write(path, puzzle):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(puzzle, ensure_ascii=False, separators=(",", ":")) + "\n"
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=path.parent,
            prefix=".middle-word-", suffix=".tmp", delete=False,
        ) as output:
            temporary = Path(output.name)
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


def update_middle_word(path, target_collector=collect_target, lexicon_loader=load_wordnik,
                       date=None, range_size=WORD_RANGE):
    date = date or source_date()
    previous = read_puzzle(path)
    if previous and previous["date"] > date:
        raise CollectionError("Refusing to replace a newer Middle Word puzzle with an older date.")
    if fresh(previous, date, range_size):
        print(f"Middle Word {date} is already current; no source requests needed.", flush=True)
        return previous, False

    target_data = target_collector(date)
    if not isinstance(target_data, dict) or target_data.get("date") != date:
        raise CollectionError("Collected Middle Word target did not match the requested date.")
    puzzle = build_puzzle(target_data, lexicon_loader(), range_size=range_size)
    validate(puzzle)
    atomic_write(path, puzzle)
    print(
        f"Updated Middle Word {date}: {len(puzzle['words']):,} ordered entries around one daily target.",
        flush=True,
    )
    return puzzle, True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-path", type=Path, default=Path("public/data/middle-word.json"))
    args = parser.parse_args()
    try:
        puzzle, changed = update_middle_word(args.data_path)
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            with open(summary, "a", encoding="utf-8") as output:
                output.write(
                    f"### Daily Middle Word\n\n{puzzle['date']}: "
                    f"{'updated' if changed else 'already current'}. "
                    f"Validated {len(puzzle['words']):,} ordered words with a +/-{puzzle['dictionary']['range']:,} window.\n"
                )
        return 0
    except (CollectionError, OSError, ValueError) as error:
        print(
            f"Middle Word update failed; last published puzzle is retained. {error}",
            file=sys.stderr, flush=True,
        )
        return 1


if __name__ == "__main__":
    sys.exit(main())
