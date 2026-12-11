// _dbg/kill_scan.js - two-axis kill battery scan (offense: our forced win; defense: theirs)
//
// usage:
//   node _dbg/kill_scan.js oracle                 -> 30s full-engine verdict per prefix, writes kill_oracle.json
//   node _dbg/kill_scan.js tiers 2000 10000 20000 -> reads kill_oracle.json, runs each tier, writes kill_tiers.json
//   node _dbg/kill_scan.js report                 -> prints the distance x tier tables
//
// Quiet machine required (timing-sensitive). Sequential by design.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const ROOT = 'D:/gomoku';
const WIN_T = 10000000;          // engine.h WIN_THRESHOLD
const MATE_OK = WIN_T - 1000;    // mate scores are strictly above this

const LINES = {
  game11:  [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7],[7,9],[7,5],[8,4]],
  game12:  [[7,7],[7,8],[8,6],[6,8],[8,8],[9,9],[9,7],[8,7],[9,6],[10,6],[9,5],[9,4],[7,5]],
  game13:  [[7,7],[7,8],[6,8],[5,9],[8,6],[5,10],[9,5],[10,4],[9,7],[10,8],[10,6]],
  battery: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]],
};

// every 3rd prefix length (min 3, max len-1 so the last move belongs to the position)
function positions() {
  const out = [];
  for (const [tag, line] of Object.entries(LINES)) {
    for (let n = 3; n < line.length; n += 3) {
      out.push({ tag: `${tag}@${n}`, moves: line.slice(0, n) });
    }
  }
  return out;
}

// named killer fixtures (historical ground truth): each tier must pick expectX/expectY.
// expect=-1 means "must NOT pick the killer move" (banX/banY).
const NAMED = [
  { tag: 'named-m12',   moves: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7]], expect: [6, 5] },
  { tag: 'named-m10',   moves: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7]], expect: [6, 5] },
  { tag: 'named-m8',    moves: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8]], expect: [5, 9], alt: [9, 5] },
  { tag: 'named-m13',   moves: [[7,7],[7,8],[8,6],[6,8],[8,8],[9,9],[9,7],[8,7],[9,6],[10,6],[9,5],[9,4],[7,5]], expect: [6, 4] },
  { tag: 'named-g13m11',moves: [[7,7],[7,8],[6,8],[5,9],[8,6],[5,10],[9,5],[10,4],[9,7],[10,8],[10,6]], expect: [5, 11] },
  { tag: 'named-n1',    moves: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]].slice(0, 1), expect: [8, 8] },
  { tag: 'named-n13',   moves: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]].slice(0, 13), expect: [4, 10] },
  { tag: 'named-n15',   moves: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]].slice(0, 15), expect: [5, 10] },
  { tag: 'named-n17',   moves: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]].slice(0, 17), expect: [3, 9] },
];

// NNUE path selector: set NNUE_BIN env (e.g. _dbg/nnue_v8.bin) to measure the shipped
// default (v8) engine; unset = classical regression baseline.
const NNUE = process.env.NNUE_BIN || '';

function search(moves, budget) {
  // level 2 = 困难 (what the user plays / what the AGENTS.md fixtures use).
  // TRAP (2026-12-11): level 3 (超长考) changes search internals and flips knife-edge
  // fixtures (m13/n1) - never mix tiers when measuring against the fixture table.
  const args = ['search', '--level', '2', '--budget', String(budget)];
  if (NNUE) args.push('--nnue', NNUE);
  for (const [x, y] of moves) args.push(`${x},${y}`);
  const r = spawnSync(CLI, args, { encoding: 'utf8' });
  const line = (r.stdout || '').split('\n').find(s => s.includes('move=(')) || '';
  const m = line.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (!m) return { ok: false, raw: line.trim() };
  return {
    ok: true, x: +m[1], y: +m[2], score: +m[3], depth: +m[4], nodes: +m[5], ms: +m[6],
  };
}

// oracle verdict classification (side-to-move perspective)
function classify(s) {
  if (s >= MATE_OK) return 'WIN';            // forced win proven now
  if (s <= -MATE_OK) return 'ALL_LOST';      // 全证败 band (all moves lose)
  if (s <= -3000000) return 'DEEP_RISK';     // engine sees deep danger but no proof
  return 'OPTIMISTIC';                       // >= -3M: engine thinks it is fine/better
}

function fmt(s) { return `(${s.x},${s.y}) score=${s.score} ms=${s.ms}`; }

const cmd = process.argv[2];
const pos = positions();
console.log(`battery: ${pos.length} positions`);

if (cmd === 'oracle') {
  const out = {};
  pos.forEach((p, i) => {
    const r = search(p.moves, 30000);
    out[p.tag] = r.ok
      ? { x: r.x, y: r.y, score: r.score, ms: r.ms, cls: classify(r.score) }
      : { error: r.raw };
    console.log(`[${i + 1}/${pos.length}] ${p.tag}: ${r.ok ? fmt(r) + '  => ' + classify(r.score) : 'ERROR ' + r.raw}`);
  });
  fs.writeFileSync(path.join(ROOT, '_dbg/kill_oracle.json'), JSON.stringify(out, null, 1));
  const tally = {};
  for (const v of Object.values(out)) if (!v.error) tally[v.cls] = (tally[v.cls] || 0) + 1;
  console.log('oracle tally:', JSON.stringify(tally));
} else if (cmd === 'named') {
  const budgets = process.argv.slice(3).map(Number);
  for (const b of budgets) {
    let pass = 0;
    NAMED.forEach((f) => {
      const r = search(f.moves, b);
      const ok = r && (r.x === f.expect[0] && r.y === f.expect[1] ||
                     (f.alt && r.x === f.alt[0] && r.y === f.alt[1]));
      if (ok) pass++;
      console.log(`${f.tag} @${b}ms: ${r ? fmt(r) + (ok ? '  PASS' : '  ** MISS (want ' + f.expect + (f.alt ? ' or ' + f.alt : '') + ')**') : 'ERROR'}`);
    });
    console.log(`named battery @${b}ms: ${pass}/${NAMED.length}`);
  }
} else if (cmd === 'tiers') {
  const budgets = process.argv.slice(3).map(Number);
  const oracle = JSON.parse(fs.readFileSync(path.join(ROOT, '_dbg/kill_oracle.json'), 'utf8'));
  const results = { named: {} };
  for (const b of budgets) {
    results[b] = {};
    console.log(`--- tier ${b}ms ---`);
    pos.forEach((p, i) => {
      const r = search(p.moves, b);
      const o = oracle[p.tag];
      results[b][p.tag] = r.ok ? { x: r.x, y: r.y, score: r.score, ms: r.ms } : { error: r.raw };
      const same = o && r.ok && o.x === r.x && o.y === r.y;
      console.log(`[${i + 1}/${pos.length}] ${p.tag} [oracle ${o.cls} (${o.x},${o.y})]: ${r.ok ? fmt(r) + (same ? '  ==oracle' : '  !=oracle') : 'ERROR'}`);
    });
    // named killer fixtures: must match the historical expectation at EVERY tier
    let namedPass = 0;
    NAMED.forEach((f) => {
      const r = search(f.moves, b);
      results.named[f.tag] = results.named[f.tag] || {};
      results.named[f.tag][b] = r.ok ? { x: r.x, y: r.y, score: r.score, ms: r.ms, pass: (r.x === f.expect[0] && r.y === f.expect[1]) || (f.alt && r.x === f.alt[0] && r.y === f.alt[1]) } : { error: r.raw };
      if (r.ok && ((r.x === f.expect[0] && r.y === f.expect[1]) || (f.alt && r.x === f.alt[0] && r.y === f.alt[1]))) namedPass++;
      console.log(`  ${f.tag} @${b}ms: ${r.ok ? fmt(r) + (r.x === f.expect[0] && r.y === f.expect[1] ? '  PASS' : '  ** MISS **') : 'ERROR'}`);
    });
    console.log(`  named battery @${b}ms: ${namedPass}/${NAMED.length}`);
  }
  fs.writeFileSync(path.join(ROOT, '_dbg/kill_tiers.json'), JSON.stringify(results, null, 1));
} else if (cmd === 'report') {
  const oracle = JSON.parse(fs.readFileSync(path.join(ROOT, '_dbg/kill_oracle.json'), 'utf8'));
  const tiers = JSON.parse(fs.readFileSync(path.join(ROOT, '_dbg/kill_tiers.json'), 'utf8'));
  const rows = {};
  for (const [tag, o] of Object.entries(oracle)) {
    if (o.error) continue;
    for (const b of Object.keys(tiers)) {
      const t = tiers[b][tag];
      if (!t || t.error) continue;
      const key = o.cls;
      rows[key] = rows[key] || {};
      rows[key][b] = rows[key][b] || { n: 0, winFound: 0, sameAsOracle: 0, sumMs: 0 };
      const row = rows[key][b];
      row.n++;
      if (t.score >= MATE_OK) row.winFound++;
      if (t.x === o.x && t.y === o.y) row.sameAsOracle++;
      row.sumMs += t.ms;
    }
  }
  for (const [cls, byTier] of Object.entries(rows)) {
    console.log(`\n== ${cls} positions ==`);
    for (const [b, r] of Object.entries(byTier)) {
      console.log(`  tier ${b}ms: n=${r.n}  mateFound=${r.winFound}  pick==oracle=${r.sameAsOracle}  avgMs=${Math.round(r.sumMs / r.n)}`);
    }
  }
  console.log('\n== named killer battery (must-match at EVERY tier) ==');
  for (const [tag, byTier] of Object.entries(tiers.named)) {
    const line = Object.entries(byTier).map(([b, t]) => `${b}ms:${t.pass ? 'PASS' : 'MISS(' + t.x + ',' + t.y + ')'}`);
    console.log(`  ${tag}: ${line.join('  ')}`);
  }
} else {
  console.log('usage: oracle | tiers <budgets...> | report');
}