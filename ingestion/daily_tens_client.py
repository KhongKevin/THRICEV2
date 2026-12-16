"""Collect one public Daily Tens puzzle for a requested Central date."""

import datetime as dt
import email.utils
import http.client
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from zoneinfo import ZoneInfo

from .validate_daily_tens import ANSWER_LIMIT, LIST_LIMIT, guess_key, validate


SOURCE_URL = "https://dailytens.com/"
ROBOTS_URL = "https://dailytens.com/robots.txt"
API_ORIGIN = "https://dt-api-a2d3dugtg8d6b5cu.centralus-01.azurewebsites.net"
SOURCE_ZONE = ZoneInfo("America/Chicago")
SOURCE_NAME = "Daily Tens"
USER_AGENT = "ThirdTimeDailyTensImporter/1.0 (+https://github.com/KhongKevin/THRICEV2)"
MAX_RESPONSE_BYTES = 64_000
MAX_LIST_BYTES = 1_000_000


class CollectionError(Exception):
    """The source response was unsafe, malformed, or incomplete."""


class TemporarySourceError(CollectionError):
    """A transient request failure that may succeed after a delay."""

    def __init__(self, message, retry_after=0):
        super().__init__(message)
        self.retry_after = retry_after


def source_date(now=None):
    current = now or dt.datetime.now(dt.timezone.utc)
    return current.astimezone(SOURCE_ZONE).date().isoformat()


def endpoint_for(date):
    try:
        parsed = dt.date.fromisoformat(date)
    except (TypeError, ValueError) as error:
        raise CollectionError("Daily Tens date must be a real YYYY-MM-DD value.") from error
    if parsed.isoformat() != date:
        raise CollectionError("Daily Tens date must be a real YYYY-MM-DD value.")
    return f"{API_ORIGIN}/question/{date}"


def list_endpoint_for(answer_type):
    if not isinstance(answer_type, str) or not re.fullmatch(r"[A-Za-z0-9_]{1,80}", answer_type):
        raise CollectionError("Daily Tens answer type is not a safe category identifier.")
    return f"{API_ORIGIN}/list/{answer_type}"


def allowed_url(value):
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise CollectionError("Daily Tens collector only permits approved HTTPS URLs.")
    if parsed.query or parsed.fragment:
        raise CollectionError("Daily Tens collector does not permit query strings or fragments.")
    if parsed.hostname == "dailytens.com" and parsed.path in ("/", "/robots.txt"):
        return urllib.parse.urlunsplit(parsed)
    if parsed.hostname == "dt-api-a2d3dugtg8d6b5cu.centralus-01.azurewebsites.net":
        match = re.fullmatch(r"/question/(\d{4}-\d{2}-\d{2})", parsed.path)
        if match and endpoint_for(match.group(1)) == urllib.parse.urlunsplit(parsed):
            return urllib.parse.urlunsplit(parsed)
        match = re.fullmatch(r"/list/([A-Za-z0-9_]{1,80})", parsed.path)
        if match and list_endpoint_for(match.group(1)) == urllib.parse.urlunsplit(parsed):
            return urllib.parse.urlunsplit(parsed)
    raise CollectionError("Daily Tens collector refused an unexpected URL.")


class SafeRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return super().redirect_request(request, fp, code, message, headers, allowed_url(new_url))


def _retry_after(headers):
    value = headers.get("Retry-After", "0")
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        try:
            parsed = email.utils.parsedate_to_datetime(value)
            return max(0, int((parsed - dt.datetime.now(dt.timezone.utc)).total_seconds()))
        except (TypeError, ValueError, OverflowError):
            return 0


class Session:
    def __init__(self, attempts=3, sleeper=time.sleep):
        self.opener = urllib.request.build_opener(SafeRedirects())
        self.attempts = attempts
        self.sleeper = sleeper

    def _request_once(self, url):
        url = allowed_url(url)
        request = urllib.request.Request(url, headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json,text/plain;q=0.9,*/*;q=0.1",
        })
        try:
            with self.opener.open(request, timeout=30) as response:
                allowed_url(response.url)
                limit = MAX_LIST_BYTES if urllib.parse.urlsplit(url).path.startswith("/list/") else MAX_RESPONSE_BYTES
                body = response.read(limit + 1)
                if len(body) > limit:
                    raise CollectionError("Daily Tens response exceeded its size limit.")
                return body.decode("utf-8-sig")
        except urllib.error.HTTPError as error:
            if error.code == 429 or error.code >= 500:
                raise TemporarySourceError(
                    f"Daily Tens source returned HTTP {error.code}.", _retry_after(error.headers)
                ) from error
            raise CollectionError(f"Daily Tens source returned HTTP {error.code}.") from error
        except UnicodeDecodeError as error:
            raise CollectionError("Daily Tens source was not valid UTF-8.") from error
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ConnectionError, OSError) as error:
            raise TemporarySourceError(
                f"Daily Tens source connection failed: {type(error).__name__}."
            ) from error

    def request(self, url):
        for attempt in range(1, self.attempts + 1):
            try:
                return self._request_once(url)
            except TemporarySourceError as error:
                if attempt == self.attempts or error.retry_after > 180:
                    raise
                self.sleeper(max(5 * 3 ** (attempt - 1), error.retry_after))
        raise TemporarySourceError("Daily Tens source request did not complete.")

    def check_source_robots(self):
        parser = urllib.robotparser.RobotFileParser()
        parser.parse(self.request(ROBOTS_URL).splitlines())
        if not parser.can_fetch(USER_AGENT, SOURCE_URL):
            raise CollectionError("Daily Tens robots.txt does not allow this collector.")


def parse_puzzle(text, requested_date, retrieved_at=None):
    try:
        payload = json.loads(text)
    except (json.JSONDecodeError, TypeError) as error:
        raise CollectionError("Daily Tens response was not valid JSON.") from error
    if not isinstance(payload, list) or len(payload) != 1 or not isinstance(payload[0], dict):
        raise CollectionError("Daily Tens response must contain exactly one puzzle.")
    item = payload[0]
    if item.get("day") != requested_date:
        raise CollectionError("Daily Tens returned a puzzle for the wrong date.")
    answers = []
    for number in range(1, 11):
        answer = item.get(f"ans{number}")
        if not isinstance(answer, str) or not answer.strip():
            raise CollectionError("Daily Tens response did not contain ten answers.")
        answers.append([answer.strip()])
    puzzle = {
        "date": requested_date,
        "id": item.get("id"),
        "title": item.get("question"),
        "metric": item.get("q_description"),
        "answers": answers,
        "source": {
            "name": SOURCE_NAME,
            "url": SOURCE_URL,
            "rankingName": item.get("source_name"),
            "rankingUrl": item.get("source_link"),
            "answerType": item.get("type"),
            "retrievedAt": retrieved_at or dt.datetime.now(dt.timezone.utc).isoformat(),
        },
    }
    try:
        return validate(puzzle)
    except ValueError as error:
        raise CollectionError(str(error)) from error


def with_possible_answers(puzzle, text):
    try:
        candidates = json.loads(text)
    except (json.JSONDecodeError, TypeError) as error:
        raise CollectionError("Daily Tens category response was not valid JSON.") from error
    if not isinstance(candidates, list) or not 10 <= len(candidates) <= LIST_LIMIT:
        raise CollectionError("Daily Tens category response must be a list of eligible names.")
    names = {}
    for candidate in candidates:
        if not isinstance(candidate, str) or len(candidate) > ANSWER_LIMIT or not guess_key(candidate):
            raise CollectionError("Daily Tens category response contained an invalid name.")
        names.setdefault(guess_key(candidate), candidate.strip())
    try:
        return validate({**puzzle, "possibleAnswers": sorted(names.values(), key=guess_key)})
    except ValueError as error:
        raise CollectionError(str(error)) from error


def collect_puzzle(date=None, session=None):
    date = date or source_date()
    session = session or Session()
    session.check_source_robots()
    puzzle = parse_puzzle(session.request(endpoint_for(date)), date)
    return with_possible_answers(puzzle, session.request(list_endpoint_for(puzzle["source"]["answerType"])))
