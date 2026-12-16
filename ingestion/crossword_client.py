"""Collect the public NYT Mini clue and answer lists from WordFinder."""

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

from .crossword_grid import GridError, reconstruct
from .validate_crossword import validate


SOURCE_URL = "https://wordfinder.yourdictionary.com/crosswords/new-york-times-mini-crossword/"
ROBOTS_URL = "https://wordfinder.yourdictionary.com/robots.txt"
SOURCE_ZONE = ZoneInfo("America/Chicago")
USER_AGENT = "ThirdTimeCrosswordImporter/1.0 (+https://github.com/KhongKevin/THRICEV2)"
MAX_RESPONSE_BYTES = 750_000


class CollectionError(Exception):
    """The source response was unavailable, unsafe, malformed, or incomplete."""


class TemporarySourceError(CollectionError):
    """A transient source failure that can be retried with bounded backoff."""


def source_date(now=None):
    current = now or dt.datetime.now(dt.timezone.utc)
    return current.astimezone(SOURCE_ZONE).date().isoformat()


def allowed_url(value):
    parsed = urllib.parse.urlsplit(value)
    if (parsed.scheme != "https" or parsed.hostname != "wordfinder.yourdictionary.com"
            or parsed.username or parsed.password or parsed.port not in (None, 443)
            or parsed.query or parsed.fragment):
        raise CollectionError("Crossword collector only permits approved HTTPS URLs.")
    if parsed.path not in ("/robots.txt", "/crosswords/new-york-times-mini-crossword/"):
        raise CollectionError("Crossword collector refused an unexpected path.")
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
                    raise CollectionError("Crossword response exceeded its size limit.")
                return body.decode("utf-8-sig")
        except urllib.error.HTTPError as error:
            if error.code == 429 or error.code >= 500:
                raise TemporarySourceError(
                    f"Crossword source returned HTTP {error.code}."
                ) from error
            raise CollectionError(f"Crossword source returned HTTP {error.code}.") from error
        except UnicodeDecodeError as error:
            raise CollectionError("Crossword source was not valid UTF-8.") from error
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError,
                ConnectionError, OSError) as error:
            raise TemporarySourceError(
                f"Crossword source connection failed: {type(error).__name__}."
            ) from error

    def request(self, url):
        for attempt in range(1, self.attempts + 1):
            try:
                return self._request_once(url)
            except TemporarySourceError:
                if attempt == self.attempts:
                    raise
                self.sleeper(5 * 3 ** (attempt - 1))
        raise TemporarySourceError("Crossword source request did not complete.")

    def check_robots(self):
        parser = urllib.robotparser.RobotFileParser()
        parser.parse(self.request(ROBOTS_URL).splitlines())
        if not parser.can_fetch(USER_AGENT, SOURCE_URL):
            raise CollectionError("WordFinder robots.txt does not allow this collector.")


def _answer(value):
    answer = re.sub(r"[^A-Za-z0-9]", "", value).upper()
    if not answer or len(answer) > 40:
        raise CollectionError("Crossword source contained an invalid answer.")
    return answer


def parse_puzzle(text, requested_date, retrieved_at=None):
    soup = BeautifulSoup(text, "html.parser")
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    match = re.search(r"\|\s+([A-Z][a-z]+ \d{1,2}, \d{4})\s*$", title)
    if not match:
        raise CollectionError("Crossword source date was missing.")
    try:
        published = dt.datetime.strptime(match.group(1), "%B %d, %Y").date().isoformat()
    except ValueError as error:
        raise CollectionError("Crossword source date was invalid.") from error
    if published != requested_date:
        raise CollectionError(
            f"Crossword source is serving {published}, not requested date {requested_date}."
        )

    directions = {}
    for heading in soup.select("h3"):
        direction = heading.get_text(" ", strip=True).upper()
        if direction not in ("ACROSS", "DOWN"):
            continue
        listing = heading.find_next_sibling("ul")
        entries = []
        for item in listing.select(".crossword-clue-entry") if listing else ():
            clue_node = item.select_one(".clue-entry__clue")
            answer_node = item.select_one(".clue-entry__answer")
            clue = clue_node.get_text(" ", strip=True) if clue_node else ""
            raw_answer = answer_node.get_text(" ", strip=True) if answer_node else ""
            if not clue or len(clue) > 500:
                raise CollectionError("Crossword source contained an invalid clue.")
            entries.append({"clue": clue, "answer": _answer(raw_answer)})
        directions[direction.lower()] = entries
    if not directions.get("across") or not directions.get("down"):
        raise CollectionError("Crossword source did not contain both clue lists.")

    try:
        layout = reconstruct(directions["across"], directions["down"])
    except GridError as error:
        raise CollectionError(f"Crossword layout reconstruction failed: {error}") from error
    puzzle = {
        "date": published, "title": "The Mini Crossword", **layout,
        "source": {
            "name": "WordFinder by YourDictionary", "url": SOURCE_URL,
            "publisher": "The New York Times",
            "retrievedAt": retrieved_at or dt.datetime.now(dt.timezone.utc).isoformat(),
        },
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
