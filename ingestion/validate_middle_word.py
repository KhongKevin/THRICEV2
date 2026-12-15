"""Validate a generated Middle Word puzzle using only the standard library."""

import datetime as dt
import json
import re
import sys
from urllib.parse import urlsplit


WORD_RE = re.compile(r"[a-z]+")
COMMIT_RE = re.compile(r"[0-9a-f]{40}")
SOURCE_LAUNCH = dt.date(2026, 6, 15)


def _has_text(value):
    return isinstance(value, str) and bool(value.strip())


def _https_url(value):
    if not _has_text(value):
        return False
    parsed = urlsplit(value)
    return parsed.scheme == "https" and bool(parsed.hostname) and not parsed.username and not parsed.password


def validate(puzzle):
    if not isinstance(puzzle, dict):
        raise ValueError("Middle Word puzzle must be an object.")

    date = puzzle.get("date")
    if not isinstance(date, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        raise ValueError("Middle Word date must use YYYY-MM-DD.")
    dt.date.fromisoformat(date)
    if not _has_text(puzzle.get("title")):
        raise ValueError("Middle Word title is required.")

    target = puzzle.get("target")
    lower = puzzle.get("lower")
    upper = puzzle.get("upper")
    for label, word in (("target", target), ("lower", lower), ("upper", upper)):
        if not isinstance(word, str) or not WORD_RE.fullmatch(word):
            raise ValueError(f"Middle Word {label} must contain lowercase ASCII letters only.")

    dictionary = puzzle.get("dictionary")
    if not isinstance(dictionary, dict):
        raise ValueError("Middle Word dictionary metadata is required.")
    word_range = dictionary.get("range")
    if type(word_range) is not int or word_range < 1:
        raise ValueError("Middle Word dictionary range must be a positive integer.")
    total_words = dictionary.get("totalWords")
    if type(total_words) is not int or total_words < (word_range * 2 + 1):
        raise ValueError("Middle Word dictionary totalWords is invalid.")
    if not _has_text(dictionary.get("name")) or dictionary.get("license") != "MIT":
        raise ValueError("Middle Word dictionary name and MIT license metadata are required.")
    if not _https_url(dictionary.get("url")) or not _https_url(dictionary.get("fileUrl")):
        raise ValueError("Middle Word dictionary URLs must use HTTPS.")
    if not isinstance(dictionary.get("commit"), str) or not COMMIT_RE.fullmatch(dictionary["commit"]):
        raise ValueError("Middle Word dictionary commit must be a full lowercase SHA.")

    words = puzzle.get("words")
    expected_length = word_range * 2 + 1
    if not isinstance(words, list) or len(words) != expected_length:
        raise ValueError(f"Middle Word words must contain exactly {expected_length} entries.")
    previous = None
    for word in words:
        if not isinstance(word, str) or not WORD_RE.fullmatch(word):
            raise ValueError("Middle Word entries must contain lowercase ASCII letters only.")
        if previous is not None and word <= previous:
            raise ValueError("Middle Word entries must be strictly sorted and unique.")
        previous = word

    target_index = puzzle.get("targetIndex")
    if target_index != word_range:
        raise ValueError("Middle Word targetIndex must equal the configured dictionary range.")
    if words[0] != lower or words[-1] != upper or words[target_index] != target:
        raise ValueError("Middle Word bounds or target do not match the ordered word window.")
    if not lower < target < upper:
        raise ValueError("Middle Word target must fall strictly between its bounds.")

    source = puzzle.get("source")
    if not isinstance(source, dict) or not _has_text(source.get("name")):
        raise ValueError("Middle Word source metadata is required.")
    if not _https_url(source.get("url")) or not _https_url(source.get("assetUrl")):
        raise ValueError("Middle Word source URLs must use HTTPS.")
    expected_source_day = max(1, (dt.date.fromisoformat(date) - SOURCE_LAUNCH).days + 1)
    if type(source.get("sourceDay")) is not int or source["sourceDay"] != expected_source_day:
        raise ValueError("Middle Word sourceDay does not match the puzzle date.")
    if type(source.get("sourceIndex")) is not int or source["sourceIndex"] < 0:
        raise ValueError("Middle Word sourceIndex must be nonnegative.")
    retrieved_at = source.get("retrievedAt")
    if not _has_text(retrieved_at):
        raise ValueError("Middle Word retrievedAt is required.")
    try:
        timestamp = dt.datetime.fromisoformat(retrieved_at.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("Middle Word retrievedAt must be an ISO timestamp.") from error
    if timestamp.tzinfo is None:
        raise ValueError("Middle Word retrievedAt must include a timezone.")

    return puzzle


def main():
    if len(sys.argv) != 2:
        print("Usage: python ingestion/validate_middle_word.py path/to/middle-word.json", file=sys.stderr)
        return 1
    try:
        with open(sys.argv[1], encoding="utf-8") as source:
            puzzle = validate(json.load(source))
        print(f"Valid Middle Word: {puzzle['date']}, {len(puzzle['words']):,} ordered entries.")
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"Invalid Middle Word: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
