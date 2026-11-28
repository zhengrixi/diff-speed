// diff-speed: a faster drop-in for makefun-diff 1.0.0.
//
// Same answer as makefun-diff 1.0.0 on every input (same rule: common prefix,
// then common suffix, then Myers's greedy search with the deletion preferred
// on ties, no edge pruning, snakes followed to the end; same patch format
// with 3 lines of context, hunks merged at most 6 kept lines apart), reached
// faster:
//
//   - every distinct line is interned once to a small integer id, so the
//     search compares integers out of typed arrays instead of strings;
//   - the search keeps, for each edit count d, only the furthest x reached
//     on each diagonal, in one typed-array row per d (no path objects, no
//     linked lists), and the edit script is rebuilt afterwards by walking
//     those rows back down with the same tie-break the forward pass used.
//     The walk-back never re-scans a snake by string: the pre-snake point
//     of each step is read straight from the row below, which is what makes
//     the rebuilt script the greedy one's even where equal lines repeat.
//   - the patch is built from the rebuilt runs exactly as the rule states.
//
// Nothing is cached from one case to the next: every call interns its own
// lines and runs its own search.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const lines = new Array(last + (parts[last] !== '' ? 1 : 0));
  for (let i = 0; i < last; i++) lines[i] = parts[i] + '\n';
  if (parts[last] !== '') lines[last] = parts[last];
  return lines;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/**
 * The edit runs of the middle slices A (length n) into B (length m), as
 * [kind, count] pairs in order, by the header's rule. A and B hold interned
 * line ids, so equality is an integer comparison.
 */
function editRuns(A, B, n, m) {
  // One row per edit count: row[d][k + d] is the furthest old-lines-consumed
  // x reached on diagonal k after d edits and its snake, or SENT when that
  // diagonal holds no path at that d. x never exceeds 65534 here (the cases
  // hold at most 40,000 lines), so a Uint16 row fits and halves the memory
  // of an Int32 one; anything larger falls back to Int32.
  const use16 = n <= 65534;
  const Arr = use16 ? Uint16Array : Int32Array;
  const SENT = use16 ? 0xffff : -1;
  const rows = new Array(n + m + 1);

  // d = 0: the snake from the first lines.
  let row = new Arr(1);
  let x = 0;
  let y = 0;
  while (x < n && y < m && A[x] === B[y]) {
    x++;
    y++;
  }
  row[0] = x;
  rows[0] = row;
  let D = -1;
  if (x >= n && y >= m) {
    D = 0;
  } else {
    for (let d = 1; d <= n + m; d++) {
      const prev = rows[d - 1];
      row = new Arr(2 * d + 1);
      const prevLast = 2 * d - 2;
      let done = false;
      for (let k = -d, idx = 0; k <= d; k += 2, idx += 2) {
        // The deletion's path, from diagonal k - 1 at d - 1, and the
        // insertion's, from k + 1: each counts only while it stays inside
        // its text, and the deletion wins when both reach one point.
        const ri = k + d - 2;
        const ai = k + d;
        let xx = -1;
        let canDel = false;
        let canIns = false;
        let xDel = 0;
        let xIns = 0;
        if (ri >= 0) {
          const v = prev[ri];
          if (v !== SENT && v < n) {
            canDel = true;
            xDel = v;
          }
        }
        if (ai <= prevLast) {
          const v = prev[ai];
          if (v !== SENT && v - (k + 1) < m) {
            canIns = true;
            xIns = v;
          }
        }
        if (!canDel && !canIns) {
          row[idx] = SENT;
          continue;
        }
        if (!canDel) xx = xIns;
        else if (!canIns) xx = xDel + 1;
        else xx = xDel + 1 >= xIns ? xDel + 1 : xIns;
        y = xx - k;
        while (xx < n && y < m && A[xx] === B[y]) {
          xx++;
          y++;
        }
        row[idx] = xx;
        if (xx >= n && y >= m) {
          D = d;
          done = true;
          break;
        }
      }
      rows[d] = row;
      if (done) break;
    }
  }
  if (D < 0) throw new Error('diff-speed: the search ended without reaching both ends');

  // Walk the rows back down to rebuild the greedy script. At each step the
  // move is re-decided from the row below with the same rule, the step's
  // pre-snake point is read from that row, and the snake between it and the
  // current point is the keep run: no string is re-compared, and a repeated
  // line can never be walked back past the step that deleted it.
  const rev = [];
  x = n;
  y = m;
  let k = n - m;
  for (let d = D; d >= 1; d--) {
    const prev = rows[d - 1];
    const prevLast = 2 * d - 2;
    const ri = k + d - 2;
    const ai = k + d;
    let canDel = false;
    let canIns = false;
    let xDel = 0;
    let xIns = 0;
    if (ri >= 0) {
      const v = prev[ri];
      if (v !== SENT && v < n) {
        canDel = true;
        xDel = v;
      }
    }
    if (ai <= prevLast) {
      const v = prev[ai];
      if (v !== SENT && v - (k + 1) < m) {
        canIns = true;
        xIns = v;
      }
    }
    let isDel;
    if (canDel && (!canIns || xDel + 1 >= xIns)) isDel = true;
    else if (canIns) isDel = false;
    else throw new Error('diff-speed: the walk-back found no move');
    let px;
    let py;
    if (isDel) {
      px = xDel;
      py = xDel - (k - 1);
      k = k - 1;
    } else {
      px = xIns;
      py = xIns - (k + 1);
      k = k + 1;
    }
    // The step lands at (px + 1, py) on a deletion, (px, py + 1) on an
    // insertion; the keeps run from there to the current point.
    const ex = isDel ? px + 1 : px;
    const keeps = x - ex;
    if (keeps > 0) {
      rev.push(KEEP, keeps);
    }
    rev.push(isDel ? DELETE : INSERT, 1);
    x = px;
    y = py;
  }
  if (x > 0) rev.push(KEEP, x);

  // Reverse the walk-back's order and merge runs of one kind.
  const runs = [];
  for (let i = rev.length - 2; i >= 0; i -= 2) {
    const kind = rev[i];
    const count = rev[i + 1];
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}

/** make.fun's own patch of input.old into input.new (the header's rule). */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('diff-speed: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;

  // Intern each distinct line once, so the search compares ids.
  const ids = new Map();
  const A = new Int32Array(n);
  const B = new Int32Array(m);
  let next = 0;
  for (let i = 0; i < n; i++) {
    let id = ids.get(a[i]);
    if (id === undefined) {
      id = next++;
      ids.set(a[i], id);
    }
    A[i] = id;
  }
  for (let j = 0; j < m; j++) {
    let id = ids.get(b[j]);
    if (id === undefined) {
      id = next++;
      ids.set(b[j], id);
    }
    B[j] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  if (n - prefix - suffix > 0 || m - prefix - suffix > 0) {
    runs.push(
      ...editRuns(
        A.subarray(prefix, n - suffix),
        B.subarray(prefix, m - suffix),
        n - prefix - suffix,
        m - prefix - suffix,
      ),
    );
  }
  if (suffix > 0) runs.push([KEEP, suffix]);

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r[0] === KEEP) {
      o += r[1];
      p += r[1];
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r[0] === DELETE) {
      c.dels += r[1];
      o += r[1];
      deleted += r[1];
    } else {
      c.ins += r[1];
      p += r[1];
      inserted += r[1];
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}
