"""Synthetic Middle Word fixtures; no test performs a live network request."""

import copy
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest

from ingestion.middle_word_client import (
    CollectionError,
    SOURCE_URL,
    TemporarySourceError,
    WORDLIST_COMMIT,
    allowed_url,
    build_puzzle,
    collect_target,
    parse_daily_asset_url,
    parse_daily_words,
    parse_wordlist,
    puzzle_day,
    select_target,
    Session,
    source_date,
)
from ingestion.update_middle_word import atomic_write, read_puzzle, update_middle_word
from ingestion.validate_middle_word import validate


DATE = "2026-06-17"
ASSET_URL = "https://pzlgames.com/games/middleword/daily-words.js?v=fixture1"
PAGE = f'<html><link rel="modulepreload" href="./daily-words.js?v=fixture1"></html>'
DAILY = """
export const DAILY_WORDS = [
  { lower: 'ALPHA', purple: 'BRAVO', upper: 'CHARLIE' },
  { lower: 'BRAVO', purple: 'CHARLIE', upper: 'DELTA' },
  { lower: 'CHARLIE', purple: 'DELTA', upper: 'ECHO' },
];
"""
WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"]


def target_data(date=DATE, target="delta"):
    return {
        "date": date,
        "target": target,
        "sourceDay": puzzle_day(date),
        "sourceIndex": 2,
        "assetUrl": ASSET_URL,
        "retrievedAt": f"{date}T12:00:00+00:00",
    }


class FakeSession:
    def __init__(self):
        self.requests = []
        self.robots_checked = False
        self.allowed = []

    def check_source_robots(self):
        self.robots_checked = True

    def ensure_source_allowed(self, url):
        self.allowed.append(url)

    def request(self, url, max_bytes):
        self.requests.append((url, max_bytes))
        if url == SOURCE_URL:
            return PAGE
        if url == ASSET_URL:
            return DAILY
        raise AssertionError(f"unexpected request: {url}")


class ParserTests(unittest.TestCase):
    def test_source_date_uses_central_time_and_launch_day_is_one(self):
        self.assertEqual(source_date(dt.datetime(2026, 7, 1, 4, 30, tzinfo=dt.timezone.utc)), "2026-06-30")
        self.assertEqual(source_date(dt.datetime(2026, 7, 1, 5, 30, tzinfo=dt.timezone.utc)), "2026-07-01")
        self.assertEqual(source_date(dt.datetime(2026, 12, 1, 5, 30, tzinfo=dt.timezone.utc)), "2026-11-30")
        self.assertEqual(puzzle_day("2026-06-15"), 1)
        self.assertEqual(puzzle_day(DATE), 3)
        self.assertEqual(puzzle_day("2026-01-01"), 1)

    def test_only_expected_hosts_paths_and_versioned_asset_are_allowed(self):
        self.assertEqual(allowed_url(SOURCE_URL), SOURCE_URL)
        self.assertEqual(allowed_url(ASSET_URL), ASSET_URL)
        for url in (
            "http://pzlgames.com/games/middleword/",
            "https://example.com/games/middleword/",
            "https://pzlgames.com/api/answers",
            "https://pzlgames.com/games/middleword/other.js",
            "https://pzlgames.com/games/middleword/daily-words.js?v=ok&next=bad",
        ):
            with self.assertRaises((CollectionError, ValueError)):
                allowed_url(url)

    def test_page_discovers_exactly_one_safe_versioned_asset(self):
        self.assertEqual(parse_daily_asset_url(PAGE), ASSET_URL)
        with self.assertRaises(CollectionError):
            parse_daily_asset_url("<html></html>")
        with self.assertRaises(CollectionError):
            parse_daily_asset_url(PAGE.replace("</html>", '<link rel="modulepreload" href="./daily-words.js?v=other"></html>'))
        with self.assertRaises(CollectionError):
            parse_daily_asset_url(PAGE.replace("./daily-words.js", "https://example.com/daily-words.js"))

    def test_daily_parser_fails_closed_when_an_entry_changes_shape_or_order(self):
        entries = parse_daily_words(DAILY)
        self.assertEqual(entries[2], ("charlie", "delta", "echo"))
        for broken in (
            DAILY.replace("purple: 'DELTA'", "answer: 'DELTA'"),
            DAILY.replace("purple: 'DELTA'", "purple: 'ZULU'"),
            DAILY.replace("];", ""),
        ):
            with self.assertRaises(CollectionError):
                parse_daily_words(broken)

    def test_date_selects_and_wraps_the_daily_target(self):
        entries = parse_daily_words(DAILY)
        self.assertEqual(select_target(entries, "2026-06-15")["target"], "bravo")
        self.assertEqual(select_target(entries, DATE)["target"], "delta")
        self.assertEqual(select_target(entries, "2026-06-18")["target"], "bravo")

    def test_target_collection_checks_robots_and_returns_only_selected_target_metadata(self):
        session = FakeSession()
        result = collect_target(DATE, session=session)
        self.assertTrue(session.robots_checked)
        self.assertEqual([url for url, _ in session.requests], [SOURCE_URL, ASSET_URL])
        self.assertEqual(session.allowed, [ASSET_URL])
        self.assertEqual(result["target"], "delta")
        self.assertNotIn("lower", result)
        self.assertNotIn("upper", result)
        self.assertEqual(result["sourceIndex"], 2)

    def test_wordnik_lines_are_json_decoded_filtered_and_strictly_sorted(self):
        text = '\n'.join(json.dumps(word) for word in ["alpha", "b-two", "bravo", "charlie"])
        self.assertEqual(parse_wordlist(text, minimum_size=3), ["alpha", "bravo", "charlie"])
        for broken in (
            '"bravo"\n"alpha"\n"charlie"',
            '"alpha"\n"alpha"\n"charlie"',
            '"alpha"\nnot-json\n"charlie"',
        ):
            with self.assertRaises(CollectionError):
                parse_wordlist(broken, minimum_size=2)

    def test_request_retries_only_temporary_failures(self):
        waits = []
        session = Session(attempts=3, sleeper=waits.append)
        calls = []

        def transient(url, max_bytes):
            calls.append(url)
            if len(calls) < 3:
                raise TemporarySourceError("try later", 6)
            return "ok"

        session._request_once = transient
        self.assertEqual(session.request(SOURCE_URL, 100), "ok")
        self.assertEqual(waits, [6, 15])

        calls.clear()
        def permanent(url, max_bytes):
            calls.append(url)
            raise CollectionError("bad markup")
        session._request_once = permanent
        with self.assertRaises(CollectionError):
            session.request(SOURCE_URL, 100)
        self.assertEqual(calls, [SOURCE_URL])


class PuzzleTests(unittest.TestCase):
    def test_build_creates_an_exact_centered_window_with_pinned_attribution(self):
        puzzle = build_puzzle(target_data(), WORDS, range_size=2)
        self.assertEqual(puzzle["words"], ["bravo", "charlie", "delta", "echo", "foxtrot"])
        self.assertEqual((puzzle["lower"], puzzle["target"], puzzle["upper"]),
                         ("bravo", "delta", "foxtrot"))
        self.assertEqual(puzzle["targetIndex"], 2)
        self.assertEqual(puzzle["dictionary"]["commit"], WORDLIST_COMMIT)
        self.assertEqual(validate(puzzle), puzzle)

    def test_missing_and_edge_targets_fail_without_a_partial_window(self):
        with self.assertRaises(CollectionError):
            build_puzzle(target_data(target="hotel"), WORDS, range_size=2)
        with self.assertRaises(CollectionError):
            build_puzzle(target_data(target="bravo"), WORDS, range_size=2)

    def test_validator_rejects_changed_order_bounds_and_metadata(self):
        puzzle = build_puzzle(target_data(), WORDS, range_size=2)
        mutations = []
        changed = copy.deepcopy(puzzle)
        changed["words"][1], changed["words"][2] = changed["words"][2], changed["words"][1]
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["lower"] = "alpha"
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["source"]["sourceDay"] = 2
        mutations.append(changed)
        changed = copy.deepcopy(puzzle)
        changed["dictionary"]["commit"] = "main"
        mutations.append(changed)
        for item in mutations:
            with self.assertRaises(ValueError):
                validate(item)


class UpdateTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "middle-word.json"
        self.collect_calls = []
        self.lexicon_calls = 0

    def collect(self, date):
        self.collect_calls.append(date)
        return target_data(date)

    def lexicon(self):
        self.lexicon_calls += 1
        return WORDS

    def test_update_writes_valid_compact_json_and_current_rerun_skips_network(self):
        puzzle, changed = update_middle_word(
            self.path, self.collect, self.lexicon, date=DATE, range_size=2,
        )
        self.assertTrue(changed)
        self.assertEqual(read_puzzle(self.path), puzzle)
        self.assertNotIn(b"\n  ", self.path.read_bytes())
        before = self.path.stat().st_mtime_ns
        again, changed = update_middle_word(
            self.path,
            lambda date: self.fail("current puzzle should not collect"),
            lambda: self.fail("current puzzle should not load the lexicon"),
            date=DATE,
            range_size=2,
        )
        self.assertFalse(changed)
        self.assertEqual(again, puzzle)
        self.assertEqual(self.path.stat().st_mtime_ns, before)

    def test_collection_or_validation_failure_preserves_last_good_file(self):
        old = build_puzzle(target_data("2026-06-16", "charlie"), WORDS, range_size=2)
        atomic_write(self.path, old)
        original = self.path.read_bytes()

        def fail(date):
            raise TemporarySourceError("offline")

        with self.assertRaises(TemporarySourceError):
            update_middle_word(self.path, fail, self.lexicon, date=DATE, range_size=2)
        self.assertEqual(self.path.read_bytes(), original)

        with self.assertRaises(CollectionError):
            update_middle_word(
                self.path, lambda date: target_data(date, "hotel"), self.lexicon,
                date=DATE, range_size=2,
            )
        self.assertEqual(self.path.read_bytes(), original)

    def test_wrong_date_and_newer_existing_puzzle_are_rejected(self):
        with self.assertRaises(CollectionError):
            update_middle_word(
                self.path, lambda date: target_data("2026-06-16", "charlie"), self.lexicon,
                date=DATE, range_size=2,
            )
        future = build_puzzle(target_data("2026-06-18", "delta"), WORDS, range_size=2)
        atomic_write(self.path, future)
        with self.assertRaises(CollectionError):
            update_middle_word(self.path, self.collect, self.lexicon, date=DATE, range_size=2)
        self.assertEqual(read_puzzle(self.path), future)

    def test_corrupt_file_is_recovered_and_temp_files_are_cleaned(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text("{ broken", encoding="utf-8")
        puzzle, changed = update_middle_word(
            self.path, self.collect, self.lexicon, date=DATE, range_size=2,
        )
        self.assertTrue(changed)
        self.assertEqual(read_puzzle(self.path), puzzle)
        self.assertEqual(list(self.path.parent.glob(".middle-word-*.tmp")), [])


if __name__ == "__main__":
    unittest.main()
