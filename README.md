# Nonogram Solver

A nonogram (paint-by-numbers) solver for make.fun's
[Build the best nonogram solver, 2 December 2026](https://make.fun/bounty/nonogram-solver-01-run-20261202)
bounty — $150 in USDC, 50 places paid.

## How it works

1. **Exact line solving by dynamic programming.** For one line, a forward
   table says whether the first *j* blocks fit in the first *i* cells, and
   a backward table (the same DP on the reversed line) says whether the
   remaining blocks fit after a cell. A cell is forced filled when every
   consistent placement fills it, forced empty when every consistent
   placement leaves it empty; a line with no consistent placement is a
   contradiction. Rows and columns are solved to a fixed point.
2. **Probing at every search node.** Every unknown cell is tried filled
   and empty, each trial propagated from just that cell's row and column.
   A value that contradicts is ruled out (the surviving trial's whole
   grid is adopted); cells both trials agree on are kept; full passes
   repeat until a pass moves nothing. On this bounty's large random
   puzzles, line solving alone settles almost nothing — probing is what
   collapses the search space.
3. **Cell branching.** When probing stalls, branch on the first unknown
   cell of the line (row or column) with the fewest unknown cells, filled
   first.

Search is limited by a counted node budget (line solves), never by the
wall clock for its decisions, so two runs write the same bytes. A 55 s
wall-clock safety valve only guards against a pathological puzzle.

## Usage

```sh
node main.ts
```

- Input: `/input/<id>/puzzle.txt` — `<width> <height>`, then one line of
  block lengths per row, then one per column (`0` = empty clue).
- Output: `/output/<id>/solution.txt` — one line per row, `#` filled,
  `.` empty. An unsolved puzzle is answered with its propagated partial
  grid (unknowns written `.`): valid format, worth 0 points.
- `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override `/input` and
  `/output`. Node 22+, no dependencies, single file.

## Practice-set result

Scored with the kit's own scorer on the practice set (10 puzzles,
15–25 up to 65–69 a side): **600,000 of 1,000,000** — i001–i006 solved,
i007–i010 unsolved. Two runs byte-identical; each run ~21 s of the
60 s wall budget. The house baseline (line-guess 1.0.0) scores 200,000
on the same set, so this entry beats it 3×. Verified with the kit's
`grade-local --driver process`: score 600,000, L1 regrade reproduced
byte for byte, eligible for ranking and prize.

## License

MIT — see LICENSE.
