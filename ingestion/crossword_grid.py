"""Reconstruct a checked crossword grid from ordered Across and Down answers."""

class GridError(ValueError):
    """The answer lists cannot identify a safe crossword layout."""


def _row_options(width, answers, start):
    """Yield rows whose white runs are consecutive Across answers."""
    rows = []

    def place(index, minimum_column, row, placed):
        if placed:
            rows.append(("".join(row), index))
        if index >= len(answers):
            return
        word = answers[index]
        for column in range(minimum_column, width - len(word) + 1):
            candidate = row.copy()
            candidate[column:column + len(word)] = word
            place(index + 1, column + len(word) + 1, candidate, True)

    place(start, 0, ["#"] * width, False)
    return rows


def _connected(grid):
    white = {(row, column) for row, line in enumerate(grid)
             for column, value in enumerate(line) if value != "#"}
    if not white:
        return False
    pending = [next(iter(white))]
    seen = set()
    while pending:
        cell = pending.pop()
        if cell in seen or cell not in white:
            continue
        seen.add(cell)
        row, column = cell
        pending.extend(((row - 1, column), (row + 1, column),
                        (row, column - 1), (row, column + 1)))
    return seen == white


def _asymmetry(grid):
    height, width = len(grid), len(grid[0])
    return sum(
        (grid[row][column] == "#") !=
        (grid[height - row - 1][width - column - 1] == "#")
        for row in range(height) for column in range(width)
    )


def _solutions_for_size(across, down, width, height, limit=3):
    options = {index: _row_options(width, across, index)
               for index in range(len(across))}
    results = []
    failed = set()

    def search(row_number, across_index, down_index, active, grid):
        if len(results) >= limit:
            return
        state = (row_number, across_index, down_index, active)
        if state in failed:
            return
        before = len(results)
        if row_number == height:
            if (across_index == len(across) and down_index == len(down)
                    and all(item is None or item[1] == len(down[item[0]])
                            for item in active)
                    and _connected(grid)):
                results.append(tuple(grid))
            if len(results) == before:
                failed.add(state)
            return

        remaining_rows = height - row_number - 1
        for line, next_across in options.get(across_index, ()): 
            remaining_across = len(across) - next_across
            if remaining_across < remaining_rows:
                continue
            next_active = list(active)
            next_down = down_index
            valid = True
            for column, letter in enumerate(line):
                current = next_active[column]
                if letter == "#":
                    if current is not None and current[1] != len(down[current[0]]):
                        valid = False
                        break
                    next_active[column] = None
                    continue
                if current is None:
                    if next_down >= len(down) or down[next_down][0] != letter:
                        valid = False
                        break
                    next_active[column] = (next_down, 1)
                    next_down += 1
                else:
                    entry, position = current
                    if position >= len(down[entry]) or down[entry][position] != letter:
                        valid = False
                        break
                    next_active[column] = (entry, position + 1)
            if valid:
                search(row_number + 1, next_across, next_down,
                       tuple(next_active), grid + [line])
        if len(results) == before:
            failed.add(state)

    search(0, 0, 0, tuple([None] * width), [])
    return results


def _number_entries(grid, across_entries, down_entries):
    height, width = len(grid), len(grid[0])
    across_starts, down_starts = [], []
    numbers = {}
    number = 0
    for row in range(height):
        for column in range(width):
            if grid[row][column] == "#":
                continue
            across_start = column == 0 or grid[row][column - 1] == "#"
            down_start = row == 0 or grid[row - 1][column] == "#"
            if across_start or down_start:
                number += 1
                numbers[(row, column)] = number
            if across_start:
                across_starts.append((row, column))
            if down_start:
                down_starts.append((row, column))
    if len(across_starts) != len(across_entries) or len(down_starts) != len(down_entries):
        raise GridError("Reconstructed starts did not match the answer lists.")

    def add_positions(entries, starts, direction):
        output = []
        for entry, (row, column) in zip(entries, starts):
            output.append({
                **entry, "number": numbers[(row, column)], "row": row, "column": column,
                "length": len(entry["answer"]), "direction": direction,
            })
        return output

    return add_positions(across_entries, across_starts, "across"), add_positions(
        down_entries, down_starts, "down")


def reconstruct(across_entries, down_entries):
    """Return a numbered grid, or fail when equal-ranked layouts remain ambiguous."""
    if not across_entries or not down_entries:
        raise GridError("Across and Down answer lists are required.")
    across = [entry["answer"] for entry in across_entries]
    down = [entry["answer"] for entry in down_entries]
    if sum(map(len, across)) != sum(map(len, down)):
        raise GridError("Across and Down answers cover different white-cell counts.")
    if min(map(len, across + down)) < 2:
        raise GridError("One-letter entries are not supported.")

    candidates = []
    min_width = max(5, max(map(len, across)))
    min_height = max(5, max(map(len, down)))
    for height in range(min_height, len(across) + 1):
        for width in range(min_width, len(down) + 1):
            if width * height < sum(map(len, across)):
                continue
            for grid in _solutions_for_size(across, down, width, height):
                rank = (_asymmetry(grid), abs(width - height), width * height)
                candidates.append((rank, grid))
    if not candidates:
        raise GridError("No rectangular checked grid fits the ordered answers.")
    candidates.sort(key=lambda item: item[0])
    best_rank = candidates[0][0]
    best = {grid for rank, grid in candidates if rank == best_rank}
    if len(best) != 1:
        raise GridError("Several equally plausible grids fit the ordered answers.")
    grid = next(iter(best))
    numbered_across, numbered_down = _number_entries(grid, across_entries, down_entries)
    return {
        "width": len(grid[0]), "height": len(grid), "grid": list(grid),
        "across": numbered_across, "down": numbered_down,
        "reconstruction": {
            "method": "ordered-run-backtracking-v1",
            "candidateCount": len(candidates),
            "rotationalAsymmetry": best_rank[0],
        },
    }
