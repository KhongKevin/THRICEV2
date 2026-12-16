"""Validate generated crossword JSON using only the standard library."""

import datetime as dt


SOURCE_URL = "https://wordfinder.yourdictionary.com/crosswords/new-york-times-mini-crossword/"


def validate(puzzle):
    if not isinstance(puzzle, dict):
        raise ValueError("Crossword puzzle must be an object.")
    try:
        date = dt.date.fromisoformat(puzzle.get("date"))
    except (TypeError, ValueError) as error:
        raise ValueError("Crossword date must use YYYY-MM-DD.") from error
    if date.isoformat() != puzzle["date"]:
        raise ValueError("Crossword date must use YYYY-MM-DD.")
    width, height, grid = puzzle.get("width"), puzzle.get("height"), puzzle.get("grid")
    if type(width) is not int or type(height) is not int or width < 5 or height < 5:
        raise ValueError("Crossword dimensions must be at least 5 by 5.")
    if (not isinstance(grid, list) or len(grid) != height
            or any(not isinstance(row, str) or len(row) != width for row in grid)):
        raise ValueError("Crossword grid dimensions are invalid.")
    if any(character != "#" and not character.isascii() or
           (character != "#" and not character.isalnum()) for row in grid for character in row):
        raise ValueError("Crossword grid contains an invalid cell.")

    coverage = {
        "across": [[0] * width for _ in range(height)],
        "down": [[0] * width for _ in range(height)],
    }
    for direction, row_step, column_step in (("across", 0, 1), ("down", 1, 0)):
        entries = puzzle.get(direction)
        if not isinstance(entries, list) or not entries:
            raise ValueError(f"Crossword {direction} entries are required.")
        previous = -1
        for entry in entries:
            if not isinstance(entry, dict) or entry.get("direction") != direction:
                raise ValueError(f"Crossword {direction} entry is invalid.")
            row, column = entry.get("row"), entry.get("column")
            answer, length, number = entry.get("answer"), entry.get("length"), entry.get("number")
            clue = entry.get("clue")
            if (type(row) is not int or type(column) is not int or type(number) is not int
                    or number < 1 or number < previous or not isinstance(clue, str) or not clue.strip()
                    or not isinstance(answer, str) or not answer or length != len(answer)):
                raise ValueError(f"Crossword {direction} entry metadata is invalid.")
            previous = number
            letters = []
            for offset in range(length):
                target_row, target_column = row + row_step * offset, column + column_step * offset
                if not (0 <= target_row < height and 0 <= target_column < width):
                    raise ValueError(f"Crossword {direction} entry leaves the grid.")
                letters.append(grid[target_row][target_column])
                coverage[direction][target_row][target_column] += 1
            if "".join(letters) != answer:
                raise ValueError(f"Crossword {direction} answer does not match the grid.")
    for row in range(height):
        for column in range(width):
            expected = 0 if grid[row][column] == "#" else 1
            if (coverage["across"][row][column] != expected
                    or coverage["down"][row][column] != expected):
                raise ValueError(
                    "Every white square must belong to exactly one Across and one Down entry."
                )
    source = puzzle.get("source")
    if (not isinstance(source, dict) or source.get("url") != SOURCE_URL
            or source.get("name") != "WordFinder by YourDictionary"
            or source.get("publisher") != "The New York Times"):
        raise ValueError("Crossword source metadata is invalid.")
    try:
        retrieved = dt.datetime.fromisoformat(source.get("retrievedAt"))
    except (TypeError, ValueError) as error:
        raise ValueError("Crossword retrieval time is invalid.") from error
    if retrieved.tzinfo is None:
        raise ValueError("Crossword retrieval time must include a timezone.")
    return puzzle
