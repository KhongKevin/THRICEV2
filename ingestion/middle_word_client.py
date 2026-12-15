"""Collect one daily Middle Word target and build a local ordered word window."""

import bisect
import datetime as dt
import email.utils
from html.parser import HTMLParser
import http.client
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from zoneinfo import ZoneInfo

from .validate_middle_word import validate


SOURCE_URL = "https://pzlgames.com/games/middleword/"
ROBOTS_URL = "https://pzlgames.com/robots.txt"
SOURCE_ZONE = ZoneInfo("America/Chicago")
SOURCE_LAUNCH = dt.date(2026, 6, 15)
SOURCE_NAME = "Middle Word by PZL Games"

WORDLIST_COMMIT = "46e6215d0f90356afe9c8ba4be347e7e98cb425c"
WORDLIST_FILE = "wordlist-20210729.txt"
WORDLIST_URL = (
    "https://raw.githubusercontent.com/wordnik/wordlist/"
    f"{WORDLIST_COMMIT}/{WORDLIST_FILE}"
)
WORDLIST_PROJECT_URL = "https://github.com/wordnik/wordlist"
WORDLIST_NAME = "Wordnik Open Word List"
WORD_RANGE = 10_000

USER_AGENT = "ThirdTimeMiddleWordImporter/1.0 (+https://github.com/KhongKevin/THRICEV2)"
MAX_PAGE_BYTES = 1_000_000
MAX_DAILY_BYTES = 500_000
MAX_WORDLIST_BYTES = 5_000_000
WORD_RE = re.compile(r"[a-z]+")
ENTRY_RE = re.compile(
    r"\{\s*lower\s*:\s*['\"]([A-Z]+)['\"]\s*,\s*"
    r"purple\s*:\s*['\"]([A-Z]+)['\"]\s*,\s*"
    r"upper\s*:\s*['\"]([A-Z]+)['\"]\s*\}"
)


class CollectionError(Exception):
    """The source or lexicon was unsafe, malformed, or incomplete."""


class TemporarySourceError(CollectionError):
    """A transient request failure that may succeed after a delay."""

    def __init__(self, message, retry_after=0):
        super().__init__(message)
        self.retry_after = retry_after


def source_date(now=None):
    current = now or dt.datetime.now(dt.timezone.utc)
    return current.astimezone(SOURCE_ZONE).date().isoformat()


def puzzle_day(date):
    value = dt.date.fromisoformat(date) if isinstance(date, str) else date
    if isinstance(value, dt.datetime):
        value = value.date()
    if not isinstance(value, dt.date):
        raise ValueError("Puzzle date must be an ISO date or datetime.date.")
    return max(1, (value - SOURCE_LAUNCH).days + 1)


def allowed_url(value):
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise CollectionError("Middle Word collector only permits approved HTTPS URLs.")
    if parsed.fragment:
        raise CollectionError("Middle Word collector does not permit URL fragments.")

    if parsed.hostname == "pzlgames.com":
        if parsed.path in ("/games/middleword/", "/robots.txt") and not parsed.query:
            return urllib.parse.urlunsplit(parsed)
        if parsed.path == "/games/middleword/daily-words.js":
            query = urllib.parse.parse_qs(parsed.query, strict_parsing=True)
            if (set(query) == {"v"} and len(query["v"]) == 1
                    and re.fullmatch(r"[A-Za-z0-9._-]+", query["v"][0])):
                return urllib.parse.urlunsplit(parsed)
    if (parsed.hostname == "raw.githubusercontent.com"
            and parsed.path == f"/wordnik/wordlist/{WORDLIST_COMMIT}/{WORDLIST_FILE}"
            and not parsed.query):
        return urllib.parse.urlunsplit(parsed)
    raise CollectionError("Middle Word collector refused an unexpected URL.")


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
        self.robots = None

    def _request_once(self, url, max_bytes):
        url = allowed_url(url)
        headers = {"User-Agent": USER_AGENT, "Accept": "text/html,text/javascript,text/plain"}
        try:
            with self.opener.open(urllib.request.Request(url, headers=headers), timeout=30) as response:
                allowed_url(response.url)
                body = response.read(max_bytes + 1)
                if len(body) > max_bytes:
                    raise CollectionError("Middle Word source response exceeded its size limit.")
                return body.decode("utf-8-sig")
        except urllib.error.HTTPError as error:
            if error.code == 404 and url == ROBOTS_URL:
                return ""
            if error.code == 429 or error.code >= 500:
                raise TemporarySourceError(
                    f"Middle Word source returned HTTP {error.code}.", _retry_after(error.headers)
                ) from error
            raise CollectionError(f"Middle Word source returned HTTP {error.code}.") from error
        except UnicodeDecodeError as error:
            raise CollectionError("Middle Word source was not valid UTF-8.") from error
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ConnectionError, OSError) as error:
            raise TemporarySourceError(
                f"Middle Word source connection failed: {type(error).__name__}."
            ) from error

    def request(self, url, max_bytes):
        for attempt in range(1, self.attempts + 1):
            try:
                return self._request_once(url, max_bytes)
            except TemporarySourceError as error:
                if attempt == self.attempts or error.retry_after > 180:
                    raise
                self.sleeper(max(5 * 3 ** (attempt - 1), error.retry_after))
        raise TemporarySourceError("Middle Word source request did not complete.")

    def check_source_robots(self):
        text = self.request(ROBOTS_URL, MAX_PAGE_BYTES)
        self.robots = urllib.robotparser.RobotFileParser()
        self.robots.parse(text.splitlines())
        self.ensure_source_allowed(SOURCE_URL)

    def ensure_source_allowed(self, url):
        allowed_url(url)
        if self.robots is None:
            raise CollectionError("Middle Word robots policy was not checked.")
        if not self.robots.can_fetch(USER_AGENT, url):
            raise CollectionError("Middle Word robots.txt does not allow this collector request.")


class _DailyAssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        if tag != "link":
            return
        values = dict(attrs)
        rel = (values.get("rel") or "").split()
        href = values.get("href")
        if href and "modulepreload" in rel:
            resolved = urllib.parse.urljoin(SOURCE_URL, href)
            if urllib.parse.urlsplit(resolved).path == "/games/middleword/daily-words.js":
                self.urls.append(allowed_url(resolved))


def parse_daily_asset_url(html):
    parser = _DailyAssetParser()
    try:
        parser.feed(html)
    except (CollectionError, ValueError) as error:
        raise CollectionError("Middle Word page contained an unsafe daily-word asset URL.") from error
    urls = list(dict.fromkeys(parser.urls))
    if len(urls) != 1:
        raise CollectionError("Middle Word page did not expose exactly one daily-word asset.")
    return urls[0]


def parse_daily_words(script):
    marker = re.search(r"export\s+const\s+DAILY_WORDS\s*=\s*\[", script)
    if not marker:
        raise CollectionError("Middle Word daily-word export was not found.")
    end = script.find("];", marker.end())
    if end < 0:
        raise CollectionError("Middle Word daily-word export was incomplete.")
    body = script[marker.end():end]
    matches = list(ENTRY_RE.finditer(body))
    if not matches or body.count("{") != len(matches) or body.count("}") != len(matches):
        raise CollectionError("Middle Word daily-word entries changed format.")
    entries = []
    for match in matches:
        lower, target, upper = (value.lower() for value in match.groups())
        if not lower < target < upper:
            raise CollectionError("Middle Word source bounds were not in alphabetical order.")
        entries.append((lower, target, upper))
    return entries


def select_target(entries, date):
    if not entries:
        raise CollectionError("Middle Word source did not contain any daily entries.")
    day = puzzle_day(date)
    index = (day - 1) % len(entries)
    return {"date": date, "target": entries[index][1], "sourceDay": day, "sourceIndex": index}


def collect_target(date=None, session=None):
    date = date or source_date()
    session = session or Session()
    session.check_source_robots()
    page = session.request(SOURCE_URL, MAX_PAGE_BYTES)
    asset_url = parse_daily_asset_url(page)
    session.ensure_source_allowed(asset_url)
    entries = parse_daily_words(session.request(asset_url, MAX_DAILY_BYTES))
    result = select_target(entries, date)
    result.update({
        "assetUrl": asset_url,
        "retrievedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    })
    return result


def parse_wordlist(text, minimum_size=WORD_RANGE * 2 + 1):
    words = []
    previous = None
    for line_number, line in enumerate(text.splitlines(), 1):
        value = line.strip()
        if not value:
            continue
        try:
            word = json.loads(value)
        except json.JSONDecodeError as error:
            raise CollectionError(f"Wordnik word list line {line_number} was not valid JSON.") from error
        if not isinstance(word, str):
            raise CollectionError(f"Wordnik word list line {line_number} was not a string.")
        if not WORD_RE.fullmatch(word):
            continue
        if previous is not None and word <= previous:
            raise CollectionError("Filtered Wordnik word list was not strictly sorted and unique.")
        words.append(word)
        previous = word
    if len(words) < minimum_size:
        raise CollectionError("Filtered Wordnik word list was too small for a Middle Word window.")
    return words


def load_wordnik(session=None):
    session = session or Session()
    return parse_wordlist(session.request(WORDLIST_URL, MAX_WORDLIST_BYTES))


def build_puzzle(target_data, words, range_size=WORD_RANGE):
    if not isinstance(target_data, dict):
        raise CollectionError("Middle Word target metadata was missing.")
    date = target_data.get("date")
    target = target_data.get("target")
    if not isinstance(date, str):
        raise CollectionError("Middle Word target date was missing.")
    dt.date.fromisoformat(date)
    if not isinstance(target, str) or not WORD_RE.fullmatch(target):
        raise CollectionError("Middle Word target was not a lowercase ASCII word.")
    if type(range_size) is not int or range_size < 1:
        raise ValueError("Middle Word range must be a positive integer.")
    if not isinstance(words, list) or len(words) < range_size * 2 + 1:
        raise CollectionError("Middle Word dictionary was too small or not a list.")
    previous = None
    for word in words:
        if not isinstance(word, str) or not WORD_RE.fullmatch(word):
            raise CollectionError("Middle Word dictionary contained a non-ASCII word entry.")
        if previous is not None and word <= previous:
            raise CollectionError("Middle Word dictionary was not strictly sorted and unique.")
        previous = word
    index = bisect.bisect_left(words, target)
    if index >= len(words) or words[index] != target:
        raise CollectionError("Today's Middle Word target was absent from the pinned dictionary.")
    if index < range_size or index + range_size >= len(words):
        raise CollectionError("Today's Middle Word target was too close to a dictionary edge.")
    window = words[index - range_size:index + range_size + 1]
    puzzle = {
        "date": date,
        "title": "Today's Middle Word",
        "target": target,
        "targetIndex": range_size,
        "lower": window[0],
        "upper": window[-1],
        "words": window,
        "source": {
            "name": SOURCE_NAME,
            "url": SOURCE_URL,
            "assetUrl": target_data.get("assetUrl"),
            "sourceDay": target_data.get("sourceDay"),
            "sourceIndex": target_data.get("sourceIndex"),
            "retrievedAt": target_data.get("retrievedAt"),
        },
        "dictionary": {
            "name": WORDLIST_NAME,
            "url": WORDLIST_PROJECT_URL,
            "fileUrl": WORDLIST_URL,
            "commit": WORDLIST_COMMIT,
            "license": "MIT",
            "totalWords": len(words),
            "range": range_size,
        },
    }
    return validate(puzzle)
