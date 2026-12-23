"""Validate the daily Link puzzle before publishing it."""

import datetime as dt

SOURCE_URL = "https://word.tips/todays-nyt-connections-answers/"


def validate(puzzle):
    if not isinstance(puzzle, dict):
        raise ValueError("Link puzzle must be an object.")
    try:
        date = dt.date.fromisoformat(puzzle.get("date"))
    except (TypeError, ValueError) as error:
        raise ValueError("Link date is invalid.") from error
    if date.isoformat() != puzzle["date"]:
        raise ValueError("Link date is invalid.")
    if type(puzzle.get("number")) is not int or puzzle["number"] < 1:
        raise ValueError("Link puzzle number is invalid.")
    groups = puzzle.get("groups")
    if not isinstance(groups, list) or len(groups) != 4:
        raise ValueError("Link needs four groups.")
    seen = set()
    for group in groups:
        if not isinstance(group, dict):
            raise ValueError("Link group is invalid.")
        category, tiles = group.get("category"), group.get("tiles")
        if not isinstance(category, str) or not category.strip() or len(category) > 120:
            raise ValueError("Link category is invalid.")
        if not isinstance(tiles, list) or len(tiles) != 4:
            raise ValueError("Link group needs four tiles.")
        for tile in tiles:
            if not isinstance(tile, str) or not tile.strip() or len(tile) > 80:
                raise ValueError("Link tile is invalid.")
            key = tile.strip().casefold()
            if key in seen:
                raise ValueError("Link tiles must be unique.")
            seen.add(key)
    source = puzzle.get("source")
    if not isinstance(source, dict) or source.get("name") != "Word Tips" or source.get("url") != SOURCE_URL:
        raise ValueError("Link source is invalid.")
    try:
        retrieved = dt.datetime.fromisoformat(source.get("retrievedAt"))
    except (TypeError, ValueError) as error:
        raise ValueError("Link retrieval time is invalid.") from error
    if retrieved.tzinfo is None:
        raise ValueError("Link retrieval time needs a timezone.")
    return puzzle
