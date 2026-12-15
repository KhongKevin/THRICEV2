"""Validate a generated Daily Tens puzzle using only the standard library."""

import datetime as dt
import re
import unicodedata
import urllib.parse


SOURCE_URL = "https://dailytens.com/"
TEXT_LIMIT = 500
ANSWER_LIMIT = 120
URL_LIMIT = 2_048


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
            ascii_answer = unicodedata.normalize("NFKD", answer).encode("ascii", "ignore").decode("ascii")
            key = re.sub(r"[^a-z0-9]+", "", ascii_answer.casefold())
            if not key or key in normalized:
                raise ValueError("Daily Tens answers and aliases must be unique.")
            normalized.add(key)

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
