"""Offline parser and updater checks for the daily Link importer."""

import tempfile
from pathlib import Path
import unittest

from ingestion.link_client import CollectionError, parse_puzzle
from ingestion.update_link import update_link

DATE = "2026-12-23"


def html_fixture(date="December 23, 2026 #1291"):
    names = [
        ("PIECE OF MUSIC", ["CUT", "NUMBER", "SONG", "TRACK"]),
        ("ASIAN CURRENCIES", ["DONG", "WON", "YEN", "YUAN"]),
        ("RECURRING HARRISON FORD CHARACTERS, FAMILIARLY", ["HAN", "INDIANA", "JACK", "RICK"]),
        ("STARTS OF CITRUS FRUITS", ["CLEMENT", "GRAPE", "ORANG", "TANG"]),
    ]
    groups = "".join(f"<h3>{category}</h3><ul>" + "".join(f"<li>{tile},</li>" for tile in tiles) + "</ul>"
                     for category, tiles in names)
    board = "".join(f"<button>{tile}</button>" for _, tiles in names for tile in tiles)
    return f"<html><body><h2>Today's NYT Connections Answers</h2><p>{date}</p>{groups}{board}</body></html>"


class LinkTests(unittest.TestCase):
    def test_extracts_groups_and_rejects_stale_or_incomplete_pages(self):
        puzzle = parse_puzzle(html_fixture(), DATE, "2026-12-23T12:00:00+00:00")
        self.assertEqual(puzzle["number"], 1291)
        self.assertEqual(puzzle["groups"][0]["tiles"], ["CUT", "NUMBER", "SONG", "TRACK"])
        with self.assertRaises(CollectionError):
            parse_puzzle(html_fixture(), "2026-12-24")
        with self.assertRaises(CollectionError):
            parse_puzzle(html_fixture().replace("<li>RICK,</li>", ""), DATE)

    def test_same_day_skips_network_and_failure_preserves_previous(self):
        puzzle = parse_puzzle(html_fixture(), DATE, "2026-12-23T12:00:00+00:00")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "link.json"
            first, changed = update_link(path, lambda date: puzzle, DATE)
            self.assertTrue(changed)
            self.assertEqual(first, puzzle)
            second, changed = update_link(path, lambda date: self.fail("should not collect"), DATE)
            self.assertFalse(changed)
            self.assertEqual(second, puzzle)
            original = path.read_text(encoding="utf-8")
            with self.assertRaises(CollectionError):
                update_link(path, lambda date: (_ for _ in ()).throw(CollectionError("offline")), "2026-12-24")
            self.assertEqual(path.read_text(encoding="utf-8"), original)
