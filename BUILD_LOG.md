# Build log — Build the best nonogram solver, 2 December 2026

- Bounty: https://make.fun/bounty/nonogram-solver-01-run-20261202
- Prize: $150, 50 places paid (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6,
  6th–8th $4, 9th–11th $3, 12th–26th $2, 27th–50th $1)
- Deadline: Fri 4 Dec 2026, 12:00 UTC = **19:00 Asia/Saigon, 4 Dec 2026**
- Built: 3 Dec 2026, ~22:35–23:30 Asia/Saigon
- Builder: Muse subagent session for Tung (@ngmahtug)
- Account: Make.fun @ngmahtug (Tung Nguyen, tungviperls@gmail.com),
  wallet 5yLb1MxmnnAQNUgxELGMNKtrVcaSsEbmFwwQ4LczGCwE
- GitHub: tungviperls-rgb

## Why this bounty

Live list re-verified on https://make.fun/ at 22:35 Asia/Saigon 3 Dec.
Racing game ($100, ends 04/12 03:00) needs Node + a desktop browser,
a vendor kit file and 3–4 screenshots — not buildable in this session
(no live browser). Tiny spreadsheet ($150, ends 04/12 05:00) must beat
a house baseline that already scores 1,000,000 in practice. Checkers
($250, ends 08/12) needs a 4 KB engine beating a ported checkers-lite.
Word Game ($100, ends 07/12) is judge-scored and needs the same
browser/screenshot pipeline as racing. Vibration ($20) is a hidden-test
ML task. Nonogram ($150, ends 04/12 19:00) is a pure Node program,
testable locally against the kit's practice set and scorer — the
easiest one that can actually be finished and verified in-session.

## The task

One program, `main.ts` at the repo root (Node 22), answers 10
instances in one run (60 s wall, 1 CPU, 512 MB). Each instance is one
nonogram: `puzzle.txt` holds `<width> <height>`, then one line of block
lengths per row, then one per column (`0` = empty clue). The answer is
`/output/<id>/solution.txt`: one line per row, `#` filled, `.` empty,
at most 8192 bytes. A grid satisfying every clue earns 1,000 points;
anything else earns 0. A reward needs a score strictly above the house
baseline, line-guess 1.0.0. Repo at most 1 MiB.

## Solver design (written from scratch for this bounty)

1. **Exact line solving by dynamic programming.** For one line, a
   forward table says whether the first *j* blocks fit in the first
   *i* cells, and a backward table (the same DP on the reversed line)
   says whether the remaining blocks fit after a cell. A cell is forced
   filled when every consistent placement fills it, forced empty when
   every consistent placement leaves it empty; a line with no
   consistent placement is a contradiction. Rows and columns are
   solved to a fixed point with dirty-line tracking.
2. **Probing at every search node.** Every unknown cell is tried
   filled and empty, each trial propagated from just that cell's row
   and column. A value that contradicts is ruled out (the surviving
   trial's whole grid is adopted); cells both trials agree on are
   kept; full passes repeat until a pass moves nothing.
3. **Cell branching.** When probing stalls, branch on the first
   unknown cell of the line (row or column) with the fewest unknown
   cells, filled first.
4. **Deterministic budgets.** Search is limited by a counted node
   budget (line solves), never by the wall clock for its decisions:
   ≤30 side 20,000; 40–50 side 150,000; 60–70 side 100,000 nodes per
   puzzle. A 55 s wall-clock safety valve only guards against a
   pathological puzzle. Two runs write the same bytes (verified).

### What did not work (kept for the record)

- Placement branching (try each placement of the line with the fewest
  placements): on the big puzzles every line has >200 placements, so
  the search exploded — 2M nodes, 65 s, still 500,000.
- Probing that only ruled out contradicting values (no
  intersection): i005 took 10.7 s and still failed. Adding the
  intersection — keeping cells both trials agree on — collapsed i005
  from 1,874 unknowns to 26 in one probe pass (73,401 nodes, 2.2 s).
- Even split of one node budget across the 10 puzzles: i005 was
  starved (65k of the 73k nodes it needed). Replaced by the
  size-based budgets above.

### The 60–70 tier

The four big practice puzzles (61×66 to 65×69) are genuinely hard
for probe+DFS: line solving alone leaves ~99% of cells unknown
(verified against the kit's own line solver — identical), and the
kit's own reference search with probing also fails i007 in 170 s
(5M node budget). They are left with a bounded 100k-node lottery
budget each in case a drawn puzzle is easier. Practice i007–i010
are unsolved; the final set is a new draw, so its big puzzles may
differ in difficulty.

## Verification (all run before packaging)

- Practice set, kit's own scorer:
  **score 600,000** — i001 1,000,000, i002 1,000,000, i003 1,000,000,
  i004 1,000,000, i005 1,000,000, i006 1,000,000, i007 0, i008 0,
  i009 0, i010 0. `passed: 1, answered: 10`.
- House baseline (line-guess 1.0.0) on the same practice set:
  **200,000** (solves i001 and i003 only). This entry beats it 3×,
  clearing the reward bar.
- Determinism: two full practice runs, `diff -r` clean — outputs
  byte-identical.
- Kit `grade-local --driver process` (Docker unavailable here):
  score 600,000; executions 20.7 s and 21.0 s of the 60 s wall
  budget; L1 regrade reproduced byte for byte; eligible: ranked
  yes, prize yes; repo 20,167 bytes over 3 files (under the 1 MiB
  cap). Note in its output: the final set is a new draw that can be
  slower, and the server sandbox can run slower than this machine —
  the run uses ~35% of the wall budget, leaving room.
- Per-puzzle practice timings (single-puzzle runs, generous budget):
  i005 solved in 2.2 s / 73,401 nodes; i006 solved in 0.5 s /
  8,452 nodes; i007–i010 each timed out at 55 s with 0.7–1.2M nodes
  and 2,300–4,300 unknowns still left.
- `node --check main.ts`: clean. No dependencies, single file,
  Node 22 type-stripping compatible (plain JavaScript syntax in a
  `.ts` file). Output files chmod 0644.

## Files in this folder

- `main.ts` — the solver (single file, no dependencies)
- `README.md`, `LICENSE` (MIT) — entry docs
- `BUILD_LOG.md` — this log
- `SUBMIT_NOTES.md` — submission steps
- `source_bundle.tar.gz` — bundle of `main.ts`, `README.md`,
  `LICENSE`, `BUILD_LOG.md` (see SUBMIT_NOTES.md about transcripts:
  the kit-CLI transcript bundle is separate and is made at submit
  time from a recorded session — a BUILD_LOG.md is documentation,
  not a transcript substitute)
