"""Collect the four published Connections groups from Word Tips."""

import datetime as dt
import http.client
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from .validate_link import SOURCE_URL, validate

ROBOTS_URL = "https://word.tips/robots.txt"
USER_AGENT = "3OClockLinkImporter/1.0 (+https://github.com/KhongKevin/THRICEV2)"
MAX_RESPONSE_BYTES = 900_000
DATE_LINE = re.compile(r"^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\s+#(\d+)$")


class CollectionError(Exception):
    """The source is unavailable, stale, or incomplete."""


class TemporarySourceError(CollectionError):
    """The source may succeed on a later scheduled run."""


def source_date(now=None):
    current = now or dt.datetime.now(dt.timezone.utc)
    return current.astimezone(ZoneInfo("America/Chicago")).date().isoformat()


def allowed_url(url):
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or parsed.hostname != "word.tips" or parsed.username
            or parsed.password or parsed.port not in (None, 443) or parsed.query or parsed.fragment
            or parsed.path not in ("/robots.txt", "/todays-nyt-connections-answers/")):
        raise CollectionError("Link collector refused an unexpected URL.")
    return urllib.parse.urlunsplit(parsed)


class SafeRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return super().redirect_request(request, fp, code, message, headers, allowed_url(new_url))


class Session:
    def __init__(self, attempts=3, sleeper=time.sleep):
        self.opener = urllib.request.build_opener(SafeRedirects())
        self.attempts = attempts
        self.sleeper = sleeper

    def _request_once(self, url):
        request = urllib.request.Request(allowed_url(url), headers={
            "User-Agent": USER_AGENT, "Accept": "text/html,text/plain;q=0.5",
        })
        try:
            with self.opener.open(request, timeout=30) as response:
                allowed_url(response.url)
                body = response.read(MAX_RESPONSE_BYTES + 1)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise CollectionError("Link response exceeded its size limit.")
                return body.decode("utf-8-sig")
        except urllib.error.HTTPError as error:
            if error.code == 429 or error.code >= 500:
                raise TemporarySourceError(f"Link source returned HTTP {error.code}.") from error
            raise CollectionError(f"Link source returned HTTP {error.code}.") from error
        except UnicodeDecodeError as error:
            raise CollectionError("Link source was not valid UTF-8.") from error
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError,
                ConnectionError, OSError) as error:
            raise TemporarySourceError(f"Link source connection failed: {type(error).__name__}.") from error

    def request(self, url):
        for attempt in range(1, self.attempts + 1):
            try:
                return self._request_once(url)
            except TemporarySourceError:
                if attempt == self.attempts:
                    raise
                self.sleeper(5 * 3 ** (attempt - 1))
        raise TemporarySourceError("Link source request did not complete.")

    def check_robots(self):
        parser = urllib.robotparser.RobotFileParser()
        parser.parse(self.request(ROBOTS_URL).splitlines())
        if not parser.can_fetch(USER_AGENT, SOURCE_URL):
            raise CollectionError("Word Tips robots.txt does not allow this collector.")


def parse_puzzle(html, requested_date, retrieved_at=None):
    soup = BeautifulSoup(html, "html.parser")
    for node in soup(["script", "style", "noscript"]):
        node.decompose()
    lines = [line.strip() for line in soup.get_text("\n", strip=True).splitlines() if line.strip()]
    candidates = []
    for index, line in enumerate(lines):
        match = DATE_LINE.fullmatch(line)
        if match:
            published = dt.datetime.strptime(" ".join(match.groups()[:3]), "%B %d %Y").date().isoformat()
            candidates.append((index, published, int(match.group(4))))
    current = [(index, number) for index, published, number in candidates if published == requested_date]
    if len(current) != 1:
        raise CollectionError("Link source did not show exactly one answer set for the requested date.")
    index, number = current[0]
    content = lines[index + 1:index + 21]
    if len(content) != 20:
        raise CollectionError("Link source answer list was incomplete.")
    groups = []
    for offset in range(0, 20, 5):
        category = content[offset]
        tiles = [value.rstrip(",").strip() for value in content[offset + 1:offset + 5]]
        groups.append({"category": category, "tiles": tiles})
    board = lines[index + 21:index + 37]
    expected = {tile.casefold() for group in groups for tile in group["tiles"]}
    if len(board) != 16 or {tile.casefold() for tile in board} != expected:
        raise CollectionError("Link source tile grid did not match its answer groups.")
    puzzle = {
        "date": requested_date, "number": number, "groups": groups,
        "source": {"name": "Word Tips", "url": SOURCE_URL,
                   "retrievedAt": retrieved_at or dt.datetime.now(dt.timezone.utc).isoformat()},
    }
    try:
        return validate(puzzle)
    except ValueError as error:
        raise CollectionError(str(error)) from error


def collect_puzzle(date=None, session=None):
    date = date or source_date()
    session = session or Session()
    session.check_robots()
    return parse_puzzle(session.request(SOURCE_URL), date)
