"""Validate a generated Daily Tens puzzle using only the standard library."""

import datetime as dt
import unicodedata
import urllib.parse


SOURCE_URL = "https://dailytens.com/"
TEXT_LIMIT = 500
ANSWER_LIMIT = 120
URL_LIMIT = 2_048
LIST_LIMIT = 20_000


def guess_key(value):
    normalized = unicodedata.normalize("NFD", value.lower())
    return "".join(char for char in normalized if char.isalnum())


def _text(value, label):
    if not isinstance(value, str) or not value.strip() or len(value) > TEXT_LIMIT:
        raise ValueError(f"Daily Tens {label} is invalid.")


def _https(value, label):
    if not isinstance(value, str) or not value.strip() or len(value) > URL_LIMIT:
        raise ValueError(f"Daily Tens {label} is invalid.")
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError(f"Daily Tens {label} must use HTTPS.")


def validate(puzzle):
    if not isinstance(puzzle, dict):
        raise ValueError("Daily Tens puzzle must be an object.")
    date = puzzle.get("date")
    try:
        parsed_date = dt.date.fromisoformat(date)
    except (TypeError, ValueError) as error:
        raise ValueError("Daily Tens date must use YYYY-MM-DD.") from error
    if parsed_date.isoformat() != date:
        raise ValueError("Daily Tens date must use YYYY-MM-DD.")
    if type(puzzle.get("id")) is not int or puzzle["id"] < 1:
        raise ValueError("Daily Tens id must be a positive integer.")
    _text(puzzle.get("title"), "title")
    _text(puzzle.get("metric"), "metric")

    answers = puzzle.get("answers")
    if not isinstance(answers, list) or len(answers) != 10:
        raise ValueError("Daily Tens must contain exactly ten ranked answers.")
    normalized = set()
    for entry in answers:
        if not isinstance(entry, list) or not entry:
            raise ValueError("Daily Tens answer entries must be nonempty lists.")
        for answer in entry:
            if not isinstance(answer, str) or not answer.strip() or len(answer) > ANSWER_LIMIT:
                raise ValueError("Daily Tens answer is invalid.")
            key = guess_key(answer)
            if not key or key in normalized:
                raise ValueError("Daily Tens answers and aliases must be unique.")
            normalized.add(key)

    if "possibleAnswers" in puzzle:
        candidates = puzzle["possibleAnswers"]
        if not isinstance(candidates, list) or not 10 <= len(candidates) <= LIST_LIMIT:
            raise ValueError("Daily Tens category list size is invalid.")
        keys = set()
        for candidate in candidates:
            if not isinstance(candidate, str) or len(candidate) > ANSWER_LIMIT:
                raise ValueError("Daily Tens category entry is invalid.")
            key = guess_key(candidate)
            if not key or key in keys:
                raise ValueError("Daily Tens category entries must be unique.")
            keys.add(key)
        for entry in answers:
            if not any(guess_key(name) in keys for name in entry):
                raise ValueError("Daily Tens category list is missing a ranked entry.")

    source = puzzle.get("source")
    if not isinstance(source, dict) or source.get("name") != "Daily Tens" or source.get("url") != SOURCE_URL:
        raise ValueError("Daily Tens source metadata is invalid.")
    _https(source.get("url"), "source URL")
    _text(source.get("rankingName"), "ranking source name")
    _https(source.get("rankingUrl"), "ranking URL")
    _text(source.get("answerType"), "answer type")
    try:
        retrieved = dt.datetime.fromisoformat(source.get("retrievedAt"))
    except (TypeError, ValueError) as error:
        raise ValueError("Daily Tens retrieval time is invalid.") from error
    if retrieved.tzinfo is None:
        raise ValueError("Daily Tens retrieval time must include a timezone.")
    return puzzle
