// Nonogram solver for make.fun — "Build the best nonogram solver, 2 December 2026"
// https://make.fun/bounty/nonogram-solver-01-run-20261202
//
// Written from scratch for this bounty (no copied solver code).
//
// Method
// ------
// 1. Exact line solving by dynamic programming. For one line, a forward
//    table says whether the first j blocks fit in the first i cells, and a
//    backward table (the same DP run on the reversed line) says whether the
//    remaining blocks fit after a cell. A cell is forced filled when every
//    consistent placement fills it, forced empty when every consistent
//    placement leaves it empty, and a line with no consistent placement is a
//    contradiction. Rows and columns are solved to a fixed point.
// 2. Search by placement branching. When propagation stalls, the line with
//    the fewest consistent placements (counted by a capped DP) is chosen
//    and each of its placements is tried in turn, with propagation after
//    every choice. If a line has too many placements to enumerate, fall
//    back to branching on one unknown cell (filled first: the planted
//    grids are about half filled, so filled is the slightly likelier value).
// 3. Deterministic budgets. Search is limited by a counted node budget,
//    never by the wall clock for its decisions (the clock is only a final
//    safety valve), so two runs write the same bytes.
//
// Input:  /input/<id>/puzzle.txt — "<width> <height>", then one line of
//         block lengths per row, then one per column; an empty clue is "0".
// Output: /output/<id>/solution.txt — one line per row, '#' filled,
//         '.' empty, at most 8192 bytes. An unsolved puzzle is answered
//         with its propagated partial grid (unknowns written '.'): valid
//         format, worth 0 points, rather than no file at all.
//
// Run: node /bot/main.ts  (Node 22; MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR
//        override /input and /output). Single file, no dependencies.

import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Cell states.
const UNKNOWN = 0;
const EMPTY = 1;
const FILLED = 2;

// ---------------------------------------------------------------------------
// Line DP
// ---------------------------------------------------------------------------

// Forward table for one line: fwd[j * (n + 1) + i] is 1 when the first j
// blocks of `clue` can be placed inside the first i cells of `known`
// (cells 0..i-1), respecting every known cell. Plain JavaScript arrays
// are used so the table stays cheap to allocate per line.
function fwdTable(known, clue) {
  const n = known.length;
  const k = clue.length;
  const W = n + 1;
  const fwd = new Uint8Array((k + 1) * W);
  // Prefix counts of filled / empty known cells, for O(1) range checks.
  const filledPref = new Int32Array(n + 1);
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    filledPref[i + 1] = filledPref[i] + (known[i] === FILLED ? 1 : 0);
    emptyPref[i + 1] = emptyPref[i] + (known[i] === EMPTY ? 1 : 0);
  }
  const noFilled = (a, b) => filledPref[b] - filledPref[a] === 0;
  const noEmpty = (a, b) => emptyPref[b] - emptyPref[a] === 0;
  for (let i = 0; i <= n; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W;
    const prev = (j - 1) * W;
    for (let i = 1; i <= n; i++) {
      let ok = 0;
      // Cell i-1 is empty: the same j blocks fit in the first i-1 cells.
      if (known[i - 1] !== FILLED && fwd[base + i - 1]) ok = 1;
      else {
        // Block j-1 ends at cell i: it occupies [s, i).
        const s = i - len;
        if (s >= 0 && noEmpty(s, i)) {
          if (s === 0) {
            if (j === 1) ok = 1;
          } else if (known[s - 1] !== FILLED && fwd[prev + s - 1]) ok = 1;
        }
      }
      fwd[base + i] = ok;
    }
  }
  return { fwd, filledPref, emptyPref };
}

// Solve one line exactly. `known` is a Uint8Array of cell states; `out`
// receives the line with every forced cell applied. Returns false when no
// placement of the clue fits the known cells (contradiction).
function solveLine(known, clue, out) {
  const n = known.length;
  const k = clue.length;
  const { fwd, filledPref, emptyPref } = fwdTable(known, clue);
  const W = n + 1;
  if (!fwd[k * W + n]) return false;
  // Backward table via the reversed line.
  const knownR = new Uint8Array(n);
  for (let i = 0; i < n; i++) knownR[i] = known[n - 1 - i];
  const clueR = [...clue].reverse();
  const fwdR = fwdTable(knownR, clueR).fwd;
  // bwd(j, i): blocks j..k-1 fit in cells [i, n).
  const bwd = (j, i) => fwdR[(k - j) * W + (n - i)];
  const noEmpty = (a, b) => emptyPref[b] - emptyPref[a] === 0;
  const canEmpty = new Uint8Array(n);
  const canFill = new Uint8Array(n);
  for (let x = 0; x < n; x++) {
    // Cell x empty: j blocks before it, the rest after it.
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W + x] && bwd(j, x + 1)) { canEmpty[x] = 1; break; }
    }
    // Cell x filled: some block j covers it.
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = Math.max(0, x - len + 1); s <= x && s + len <= n; s++) {
        if (!noEmpty(s, s + len)) continue;
        const prefixOk = s === 0 ? j === 0 : (known[s - 1] !== FILLED && fwd[j * W + s - 1]);
        if (!prefixOk) continue;
        const e = s + len;
        const suffixOk = e === n ? j === k - 1 : (known[e] !== FILLED && bwd(j + 1, e + 1));
        if (suffixOk) { canFill[x] = 1; break; }
      }
      if (canFill[x]) break;
    }
  }
  for (let x = 0; x < n; x++) {
    if (canFill[x] && !canEmpty[x]) out[x] = FILLED;
    else if (canEmpty[x] && !canFill[x]) out[x] = EMPTY;
    else if (!canFill[x] && !canEmpty[x]) return false;
    else out[x] = known[x];
  }
  return true;
}

// ---------------------------------------------------------------------------
// Puzzle propagation + search
// ---------------------------------------------------------------------------

// Read one line of the grid into a fresh array.
function countUnknown(grid) {
  let c = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) c++;
  return c;
}
function readLine(grid, width, height, isRow, idx) {
  const n = isRow ? width : height;
  const line = new Uint8Array(n);
  if (isRow) {
    for (let x = 0; x < n; x++) line[x] = grid[idx * width + x];
  } else {
    for (let y = 0; y < n; y++) line[y] = grid[y * width + idx];
  }
  return line;
}

function writeLine(grid, width, height, isRow, idx, line) {
  if (isRow) {
    for (let x = 0; x < width; x++) grid[idx * width + x] = line[x];
  } else {
    for (let y = 0; y < height; y++) grid[y * width + idx] = line[y];
  }
}

// Propagate one grid to a fixed point. Returns 'solved', 'stuck' or
// 'contradiction'. `nodes` is a counter object charged one per line solve.
function propagate(puzzle, grid, nodes, initRow, initCol) {
  const { width, height, rows, cols } = puzzle;
  // Dirty lines still to (re-)solve. A fresh grid starts with every line
  // dirty; a trial that changed one cell (or one line) only dirties the
  // lines that cell/line touches, which is what makes probing affordable.
  const dirtyRow = initRow ? Uint8Array.from(initRow) : new Uint8Array(height).fill(1);
  const dirtyCol = initCol ? Uint8Array.from(initCol) : new Uint8Array(width).fill(1);
  const tmp = new Uint8Array(Math.max(width, height));
  for (;;) {
    let changed = false;
    for (let y = 0; y < height; y++) {
      if (!dirtyRow[y]) continue;
      dirtyRow[y] = 0;
      const line = readLine(grid, width, height, true, y);
      nodes.count++;
      const before = grid.slice(y * width, (y + 1) * width);
      if (!solveLine(line, rows[y], tmp.subarray(0, width))) return 'contradiction';
      for (let x = 0; x < width; x++) {
        if (tmp[x] !== before[x]) {
          grid[y * width + x] = tmp[x];
          dirtyCol[x] = 1;
          changed = true;
        }
      }
    }
    for (let x = 0; x < width; x++) {
      if (!dirtyCol[x]) continue;
      dirtyCol[x] = 0;
      const line = readLine(grid, width, height, false, x);
      nodes.count++;
      const before = new Uint8Array(height);
      for (let y = 0; y < height; y++) before[y] = grid[y * width + x];
      if (!solveLine(line, cols[x], tmp.subarray(0, height))) return 'contradiction';
      for (let y = 0; y < height; y++) {
        if (tmp[y] !== before[y]) {
          grid[y * width + x] = tmp[y];
          dirtyRow[y] = 1;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return 'solved';
}

// Depth-first search over one puzzle. `budget` caps the counted line
// solves for this puzzle (deterministic). Returns true when solved.
//
// The search is propagation + probing at every node, then branching on
// one cell: the first unknown cell of the line (row or column) with the
// fewest unknown cells, filled first. Probing is the workhorse: trying
// a cell both ways not only rules out a value that contradicts, it also
// keeps every cell both trials agree on, and a trial that survives is
// adopted wholesale (it already carries everything propagation forced
// from that value). On the large random puzzles of this bounty, line
// solving alone settles almost nothing, but probing collapses the
// unknown cells fast enough for cell branching to finish the job.
function searchNode(puzzle, grid, budget, nodes, dirtyR, dirtyC) {
  let status = propagate(puzzle, grid, nodes, dirtyR, dirtyC);
  if (process.env.NONO_DEBUG) console.error(`  propagate: ${status} unknown=${countUnknown(grid)} nodes=${nodes.count}`);
  if (status === 'solved') return true;
  if (status === 'contradiction') return false;
  if (nodes.count > budget) return false;
  status = probe(puzzle, grid, budget, nodes);
  if (process.env.NONO_DEBUG) console.error(`  probe: ${status} unknown=${countUnknown(grid)} nodes=${nodes.count}`);
  if (status === 'solved') return true;
  if (status === 'contradiction') return false;
  if (nodes.count > budget) return false;
  const { width, height } = puzzle;
  // Branch cell: first unknown cell of the line with fewest unknowns.
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < height; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < width; x++) {
      if (grid[y * width + x] === UNKNOWN) { n++; if (first < 0) first = y * width + x; }
    }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  for (let x = 0; x < width; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < height; y++) {
      if (grid[y * width + x] === UNKNOWN) { n++; if (first < 0) first = y * width + x; }
    }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  if (best < 0) return false;
  if (process.env.NONO_DEBUG) console.error(`  branch: cell ${best} unknown=${countUnknown(grid)} nodes=${nodes.count}`);
  for (const value of [FILLED, EMPTY]) {
    const next = grid.slice();
    next[best] = value;
    const dirtyR2 = new Uint8Array(height);
    const dirtyC2 = new Uint8Array(width);
    dirtyR2[(best / width) | 0] = 1;
    dirtyC2[best % width] = 1;
    if (searchNode(puzzle, next, budget, nodes, dirtyR2, dirtyC2)) {
      grid.set(next);
      return true;
    }
    if (nodes.count > budget) return false;
  }
  return false;
}

// Probing: every unknown cell is tried filled and empty, each trial
// propagated from just that cell's row and column. A value that
// contradicts is ruled out (the surviving trial's whole grid is
// adopted); cells both trials agree on are kept; and it repeats full
// passes until a pass moves nothing. Returns 'solved', 'stuck' or
// 'contradiction'.
function probe(puzzle, grid, budget, nodes) {
  const { width, height } = puzzle;
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (nodes.count > budget) return 'stuck';
      const y = (cell / width) | 0;
      const x = cell % width;
      const dirtyR = new Uint8Array(height);
      const dirtyC = new Uint8Array(width);
      dirtyR[y] = 1; dirtyC[x] = 1;
      const trialF = grid.slice();
      trialF[cell] = FILLED;
      const stF = propagate(puzzle, trialF, nodes, dirtyR, dirtyC);
      if (stF === 'solved') { grid.set(trialF); return 'solved'; }
      const trialE = grid.slice();
      trialE[cell] = EMPTY;
      const stE = propagate(puzzle, trialE, nodes, dirtyR, dirtyC);
      if (stE === 'solved' && stF === 'contradiction') { grid.set(trialE); return 'solved'; }
      if (stF === 'contradiction' && stE === 'contradiction') return 'contradiction';
      let changed = false;
      if (stF === 'contradiction') {
        grid.set(trialE);
        changed = true;
      } else if (stE === 'contradiction') {
        grid.set(trialF);
        changed = true;
      } else {
        // Both trials live: keep the cells they agree on.
        const changedRows = new Uint8Array(height);
        const changedCols = new Uint8Array(width);
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && trialF[i] !== UNKNOWN && trialF[i] === trialE[i]) {
            grid[i] = trialF[i];
            changedRows[(i / width) | 0] = 1;
            changedCols[i % width] = 1;
            changed = true;
          }
        }
        if (changed) {
          const st = propagate(puzzle, grid, nodes, changedRows, changedCols);
          if (st === 'solved') return 'solved';
          if (st === 'contradiction') return 'contradiction';
        }
      }
      if (changed) moved = true;
      if (nodes.count > budget) return 'stuck';
    }
  }
  return 'stuck';
}

function search(puzzle, grid, budget, nodes) {
  return searchNode(puzzle, grid, budget, nodes, null, null);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const start = Date.now();
  // Safety valve only: 55 s of wall time for the whole set (the grader
  // allows 60 s). Node budgets below normally finish far sooner.
  const wallDeadline = start + 55000;
  const ids = readdirSync(I).sort();
  const nodes = { count: 0 };
  // Per-puzzle counted budget by size (deterministic; the wall clock
  // below is only a safety valve). Small puzzles need a few thousand
  // line solves; the 40–50 tier needs up to ~75k (i005: 73,401, i006:
  // 8,452 on practice); the 60–70 tier is far harder — even the kit's
  // own reference search cannot finish one in 170 s — so those get a
  // bounded lottery budget in case a drawn puzzle is easier, instead
  // of letting one of them starve the rest of the set.
  const budgetFor = (p) => {
    const cells = p.width * p.height;
    if (cells <= 900) return 20000;
    if (cells <= 2500) return 150000;
    return 100000;
  };
  for (const id of ids) {
    const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    const grid = new Uint8Array(puzzle.width * puzzle.height);
    const before = nodes.count;
    search(puzzle, grid, before + budgetFor(puzzle), nodes);
    const rows = [];
    for (let y = 0; y < puzzle.height; y++) {
      let line = '';
      for (let x = 0; x < puzzle.width; x++) {
        line += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
      }
      rows.push(line);
    }
    mkdirSync(join(O, id), { recursive: true });
    const outPath = join(O, id, 'solution.txt');
    writeFileSync(outPath, rows.join('\n') + '\n');
    chmodSync(outPath, 0o644);
    if (Date.now() > wallDeadline) {
      // Out of wall time: answer the rest with empty grids (valid format).
      for (const rest of ids.slice(ids.indexOf(id) + 1)) {
        const p2 = parsePuzzle(readFileSync(join(I, rest, 'puzzle.txt'), 'utf8'));
        mkdirSync(join(O, rest), { recursive: true });
        const rp = join(O, rest, 'solution.txt');
        writeFileSync(rp, Array.from({ length: p2.height }, () => '.'.repeat(p2.width)).join('\n') + '\n');
        chmodSync(rp, 0o644);
      }
      break;
    }
  }
}

main();
