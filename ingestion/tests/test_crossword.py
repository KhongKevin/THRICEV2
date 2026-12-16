"""Synthetic crossword reconstruction and scraper tests; no live requests."""

import copy
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest

from ingestion.crossword_client import (
    CollectionError, ROBOTS_URL, SOURCE_URL, Session, TemporarySourceError,
    allowed_url, collect_puzzle, parse_puzzle, source_date,
)
from ingestion.crossword_grid import GridError, reconstruct
from ingestion.update_crossword import atomic_write, read_puzzle, update_crossword
from ingestion.validate_crossword import validate


DATE = "2026-12-16"
ACROSS = [
    ("Fake", "SHAM"),
    ('Something in a flurry that starts with the same two letters as "flurry"', "FLAKE"),
    ("Harry Potter's werewolf professor", "LUPIN"),
    ('"Monday Night Football" channel', "ESPN"),
    ('"How come?"', "WHY"),
]
DOWN = [
    ('Something made by sleet that starts with the same two letters as "sleet"', "SLUSH"),
    ("First word of a birthday song", "HAPPY"),
    ("Comparable", "AKIN"),
    ('Half of the contestants on "Love Is Blind"', "MEN"),
    ("Went by airplane", "FLEW"),
]


def entries(items):
    return [{"clue": clue, "answer": answer} for clue, answer in items]


def html_fixture(date="December 16, 2026"):
    sections = []
    for direction, items in (("ACROSS", ACROSS), ("DOWN", DOWN)):
        rows = "".join(
            f'<li><div class="crossword-clue-entry">'
            f'<span class="clue-entry__clue">{clue}</span>'
            f'<p class="clue-entry__answer">{answer}</p></div></li>'
            for clue, answer in items
        )
        sections.append(f"<h3>{direction}</h3><ul>{rows}</ul>")
    return (f"<html><head><title>New York Times The Mini Crossword Answers | {date}"
            f"</title></head><body>{''.join(sections)}</body></html>")


def fixture(date=DATE):
    return parse_puzzle(html_fixture(), date, f"{date}T12:00:00+00:00")


class ReconstructionTests(unittest.TestCase):
    def test_reconstructs_the_offset_five_by_five_grid_and_numbers(self):
        puzzle = reconstruct(entries(ACROSS), entries(DOWN))
        self.assertEqual(puzzle["grid"], ["#SHAM", "FLAKE", "LUPIN", "ESPN#", "WHY##"])
        self.assertEqual([item["number"] for item in puzzle["across"]], [1, 5, 6, 7, 8])
        self.assertEqual([item["number"] for item in puzzle["down"]], [1, 2, 3, 4, 5])

    def test_reconstructs_a_larger_rectangle_without_size_hints(self):
        across = entries([(f"Across {index}", answer) for index, answer in enumerate(
            ["ABCDEF", "GHIJKL", "MNOPQR", "STUVWX", "YZABCD", "EFGHIJ"], start=1)])
        down = entries([(f"Down {index}", answer) for index, answer in enumerate(
            ["AGMSYE", "BHNTZF", "CIOUAG", "DJPVBH", "EKQWCI", "FLRXDJ"], start=1)])
        puzzle = reconstruct(across, down)
        self.assertEqual((puzzle["width"], puzzle["height"]), (6, 6))
        self.assertEqual(puzzle["grid"], [item["answer"] for item in across])

    def test_rejects_incomplete_or_inconsistent_answer_sets(self):
        with self.assertRaises(GridError):
            reconstruct(entries(ACROSS), entries(DOWN[:-1]))


class ParserTests(unittest.TestCase):
    def test_parser_extracts_lists_then_reconstructs_and_validates(self):
        puzzle = fixture()
        self.assertEqual(puzzle["date"], DATE)
        self.assertEqual(puzzle["width"], 5)
        self.assertEqual(puzzle["across"][0]["clue"], "Fake")
        self.assertEqual(puzzle["down"][-1]["answer"], "FLEW")
        self.assertEqual(validate(puzzle), puzzle)

    def test_parser_rejects_wrong_date_and_missing_direction(self):
        with self.assertRaises(CollectionError):
            parse_puzzle(html_fixture("December 15, 2026"), DATE)
        with self.assertRaises(CollectionError):
            parse_puzzle(html_fixture().replace("<h3>DOWN</h3>", "<h3>OTHER</h3>"), DATE)

    def test_source_date_uses_central_time_and_urls_are_allowlisted(self):
        self.assertEqual(source_date(dt.datetime(2026, 12, 16, 5, 30, tzinfo=dt.timezone.utc)), "2026-12-15")
        self.assertEqual(source_date(dt.datetime(2026, 12, 16, 6, 30, tzinfo=dt.timezone.utc)), DATE)
        self.assertEqual(allowed_url(SOURCE_URL), SOURCE_URL)
        self.assertEqual(allowed_url(ROBOTS_URL), ROBOTS_URL)
        for url in ("http://wordfinder.yourdictionary.com/robots.txt",
                    "https://wordfinder.yourdictionary.com/crosswords/",
                    f"{SOURCE_URL}?date={DATE}", "https://example.com/robots.txt"):
            with self.assertRaises(CollectionError):
                allowed_url(url)

    def test_collection_checks_robots_before_requesting_page(self):
        class FakeSession:
            def __init__(self):
                self.checked = False
                self.requests = []
            def check_robots(self):
                self.checked = True
            def request(self, url):
                self.requests.append(url)
                return html_fixture()
        session = FakeSession()
        collect_puzzle(DATE, session)
        self.assertTrue(session.checked)
        self.assertEqual(session.requests, [SOURCE_URL])

    def test_request_retries_only_transient_failures(self):
        waits = []
        session = Session(attempts=3, sleeper=waits.append)
        calls = []
        def transient(url):
            calls.append(url)
            if len(calls) < 3:
                raise TemporarySourceError("offline")
            return "ok"
        session._request_once = transient
        self.assertEqual(session.request(SOURCE_URL), "ok")
        self.assertEqual(waits, [5, 15])


class UpdateTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "crossword.json"

    def test_update_is_atomic_idempotent_and_preserves_last_good_file(self):
        puzzle, changed = update_crossword(self.path, lambda date: fixture(date), DATE)
        self.assertTrue(changed)
        self.assertEqual(read_puzzle(self.path), puzzle)
        again, changed = update_crossword(
            self.path, lambda date: self.fail("current file should skip collection"), DATE)
        self.assertFalse(changed)
        self.assertEqual(again, puzzle)
        original = self.path.read_bytes()
        with self.assertRaises(CollectionError):
            update_crossword(self.path, lambda date: fixture("2026-12-15"), "2026-12-17")
        self.assertEqual(self.path.read_bytes(), original)
        self.assertEqual(list(self.path.parent.glob(".crossword-*.tmp")), [])

    def test_validator_rejects_grid_entry_mismatch(self):
        puzzle = fixture()
        changed = copy.deepcopy(puzzle)
        changed["grid"][0] = "#SPAM"
        with self.assertRaises(ValueError):
            validate(changed)


if __name__ == "__main__":
    unittest.main()
