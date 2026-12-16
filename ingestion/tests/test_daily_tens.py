"""Synthetic Daily Tens fixtures; no test performs a live network request."""

import copy
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest

from ingestion.daily_tens_client import (
    API_ORIGIN,
    CollectionError,
    ROBOTS_URL,
    SOURCE_URL,
    TemporarySourceError,
    Session,
    allowed_url,
    collect_puzzle,
    endpoint_for,
    list_endpoint_for,
    parse_puzzle,
    source_date,
    with_possible_answers,
)
from ingestion.update_daily_tens import atomic_write, read_puzzle, update_daily_tens
from ingestion.validate_daily_tens import validate


DATE = "2026-12-15"
RAW_ITEM = {
    "id": 953,
    "day": DATE,
    "question": "Asian Countries by GDP",
    "q_description": "Gross domestic product, largest first",
    "type": "asianCountries",
    "source_link": "https://example.com/ranking",
    "source_name": "Example ranking (2026)",
    **{f"ans{index}": name for index, name in enumerate(
        ["China", "Japan", "India", "South Korea", "Turkey", "Indonesia",
         "Saudi Arabia", "Israel", "Singapore", "United Arab Emirates"], start=1)},
}
RAW = json.dumps([RAW_ITEM])
BANK = json.dumps([*(RAW_ITEM[f"ans{rank}"].upper() for rank in range(1, 11)), "NEPAL"])


def fixture(date=DATE, puzzle_id=953):
    item = {**RAW_ITEM, "day": date, "id": puzzle_id}
    puzzle = parse_puzzle(json.dumps([item]), date, f"{date}T12:00:00+00:00")
    return with_possible_answers(puzzle, BANK)


class FakeSession:
    def __init__(self):
        self.checked = False
        self.requests = []

    def check_source_robots(self):
        self.checked = True

    def request(self, url):
        self.requests.append(url)
        return BANK if url == list_endpoint_for(RAW_ITEM["type"]) else RAW


class ClientTests(unittest.TestCase):
    def test_source_date_uses_central_time(self):
        self.assertEqual(source_date(dt.datetime(2026, 7, 1, 4, 30, tzinfo=dt.timezone.utc)), "2026-06-30")
        self.assertEqual(source_date(dt.datetime(2026, 7, 1, 5, 30, tzinfo=dt.timezone.utc)), "2026-07-01")
        self.assertEqual(source_date(dt.datetime(2026, 12, 1, 5, 30, tzinfo=dt.timezone.utc)), "2026-11-30")

    def test_only_expected_urls_are_allowed(self):
        self.assertEqual(allowed_url(SOURCE_URL), SOURCE_URL)
        self.assertEqual(allowed_url(ROBOTS_URL), ROBOTS_URL)
        self.assertEqual(allowed_url(endpoint_for(DATE)), f"{API_ORIGIN}/question/{DATE}")
        self.assertEqual(allowed_url(list_endpoint_for("un_nations")), f"{API_ORIGIN}/list/un_nations")
        for url in (
            "http://dailytens.com/",
            "https://dailytens.com/admin",
            f"{API_ORIGIN}/users",
            f"{API_ORIGIN}/question/{DATE}?extra=1",
            f"{API_ORIGIN}/list/../users",
            f"{API_ORIGIN}/list/un_nations?extra=1",
            "https://example.com/question/2026-12-15",
        ):
            with self.assertRaises((CollectionError, ValueError)):
                allowed_url(url)

    def test_parser_builds_one_valid_attributed_puzzle(self):
        puzzle = fixture()
        self.assertEqual(puzzle["date"], DATE)
        self.assertEqual(puzzle["id"], 953)
        self.assertEqual(puzzle["answers"][0], ["China"])
        self.assertEqual(puzzle["answers"][-1], ["United Arab Emirates"])
        self.assertEqual(puzzle["source"]["name"], "Daily Tens")
        self.assertEqual(validate(puzzle), puzzle)

    def test_parser_rejects_wrong_dates_missing_answers_and_changed_shape(self):
        for payload in (
            json.dumps([]),
            json.dumps([RAW_ITEM, RAW_ITEM]),
            json.dumps([{**RAW_ITEM, "day": "2026-12-14"}]),
            json.dumps([{**RAW_ITEM, "ans10": ""}]),
            "not-json",
        ):
            with self.assertRaises(CollectionError):
                parse_puzzle(payload, DATE)

    def test_collection_fetches_only_the_current_questions_category_list(self):
        session = FakeSession()
        puzzle = collect_puzzle(DATE, session=session)
        self.assertTrue(session.checked)
        self.assertEqual(session.requests, [endpoint_for(DATE), list_endpoint_for(RAW_ITEM["type"])])
        self.assertEqual(puzzle["id"], 953)
        self.assertIn("NEPAL", puzzle["possibleAnswers"])
        self.assertEqual(puzzle["possibleAnswers"], sorted(puzzle["possibleAnswers"]))

    def test_category_list_rejects_missing_ranked_answers_and_bad_shape(self):
        puzzle = parse_puzzle(RAW, DATE)
        for payload in ("{}", json.dumps([None] * 12), BANK.replace('"CHINA"', '"TIBET"')):
            with self.assertRaises(CollectionError):
                with_possible_answers(puzzle, payload)
        with self.assertRaises(CollectionError):
            list_endpoint_for("../users")

    def test_request_retries_only_temporary_failures(self):
        waits = []
        session = Session(attempts=3, sleeper=waits.append)
        calls = []

        def transient(url):
            calls.append(url)
            if len(calls) < 3:
                raise TemporarySourceError("try later", 6)
            return "ok"

        session._request_once = transient
        self.assertEqual(session.request(SOURCE_URL), "ok")
        self.assertEqual(waits, [6, 15])


class ValidationTests(unittest.TestCase):
    def test_validator_rejects_bad_rank_count_duplicates_and_metadata(self):
        puzzle = fixture()
        mutations = []
        changed = copy.deepcopy(puzzle)
        changed["answers"].pop()
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["answers"][1] = ["China"]
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["source"]["url"] = "https://example.com/"
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["source"]["rankingUrl"] = "http://example.com/"
        mutations.append(changed)
        for item in mutations:
            with self.assertRaises(ValueError):
                validate(item)


class UpdateTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "daily-tens.json"
        self.calls = []

    def collect(self, date):
        self.calls.append(date)
        return fixture(date)

    def test_update_writes_valid_json_and_same_day_rerun_skips_network(self):
        puzzle, changed = update_daily_tens(self.path, self.collect, date=DATE)
        self.assertTrue(changed)
        self.assertEqual(read_puzzle(self.path), puzzle)
        before = self.path.stat().st_mtime_ns
        again, changed = update_daily_tens(
            self.path, lambda date: self.fail("current puzzle should not collect"), date=DATE,
        )
        self.assertFalse(changed)
        self.assertEqual(again, puzzle)
        self.assertEqual(self.path.stat().st_mtime_ns, before)

    def test_failure_and_stale_source_preserve_last_good_file(self):
        old = fixture("2026-12-14", 952)
        atomic_write(self.path, old)
        original = self.path.read_bytes()
        with self.assertRaises(TemporarySourceError):
            update_daily_tens(
                self.path, lambda date: (_ for _ in ()).throw(TemporarySourceError("offline")), date=DATE,
            )
        self.assertEqual(self.path.read_bytes(), original)
        with self.assertRaises(CollectionError):
            update_daily_tens(self.path, lambda date: fixture(date, 952), date=DATE)
        self.assertEqual(self.path.read_bytes(), original)

    def test_same_day_file_without_category_is_refreshed(self):
        atomic_write(self.path, parse_puzzle(RAW, DATE))
        puzzle, changed = update_daily_tens(self.path, self.collect, date=DATE)
        self.assertTrue(changed)
        self.assertIn("NEPAL", puzzle["possibleAnswers"])

    def test_wrong_date_newer_file_and_corrupt_file_are_handled(self):
        with self.assertRaises(CollectionError):
            update_daily_tens(self.path, lambda date: fixture("2026-12-14", 952), date=DATE)
        future = fixture("2026-12-16", 954)
        atomic_write(self.path, future)
        with self.assertRaises(CollectionError):
            update_daily_tens(self.path, self.collect, date=DATE)
        self.path.write_text("{ broken", encoding="utf-8")
        puzzle, changed = update_daily_tens(self.path, self.collect, date=DATE)
        self.assertTrue(changed)
        self.assertEqual(read_puzzle(self.path), puzzle)
        self.assertEqual(list(self.path.parent.glob(".daily-tens-*.tmp")), [])


if __name__ == "__main__":
    unittest.main()
