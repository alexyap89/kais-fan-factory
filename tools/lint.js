// Kai's Fan Factory — content linter. Fails the build on:
//   1. Safety patterns: emails, phone-like digit runs, long digit runs
//      (content is synthetic; enforced mechanically, not by review).
//   2. Referential integrity: fact ids, shop ids, chapter ids, unique level
//      ids, sane slider ranges, requires -> shop item exists.
//   3. Playability: every gear level solvable under the engine's own rules,
//      and EVERY star tier of EVERY level reachable by some legal play.
//      The linter imports the engine — one source of truth for physics.
//
//   node tools/lint.js

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fanPhysics, allGearOutputs, checkGoal } from '../js/engine.js';
import { LEVELS, FACTS, SHOP, CHAPTERS } from '../data/content.js';

const errors = [];
const fail = (msg) => errors.push(msg);

// ---------------------------------------------------------- 1. safety -----

const contentSrc = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/content.js'), 'utf8');
// Numeric ranges like "2000-3000" are legitimate content, not phone numbers:
// strip them before the phone-like run check.
const contentNoRanges = contentSrc.replace(/\d{3,6}\s*[-–]\s*\d{3,6}/g, 'RANGE');
const safety = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, 'email address'],
  [/(\+?\d[\s.-]?){9,}/g, 'phone-number-like digit run'],
  [/\b\d{7,}\b/g, 'long digit run (7+)'],
];
for (const [re, label] of safety) {
  const m = contentNoRanges.match(re);
  if (m) fail(`safety: ${label} found in content: ${JSON.stringify(m.slice(0, 3))}`);
}

// ------------------------------------------------- 2. referential ----- ----

const levelIds = new Set();
for (const level of LEVELS) {
  if (levelIds.has(level.id)) fail(`duplicate level id ${level.id}`);
  levelIds.add(level.id);
  if (!CHAPTERS[level.chapter]) fail(`${level.id}: unknown chapter ${level.chapter}`);
  if (level.factAfter && !FACTS[level.factAfter]) fail(`${level.id}: factAfter '${level.factAfter}' not in FACTS`);
  if (!Array.isArray(level.assembly) && level.type === 'build') fail(`${level.id}: build level needs assembly`);
  if (level.type === 'build' && level.assembly) {
    const valid = ['base', 'motor', 'blades', 'cage'];
    for (const p of level.assembly) if (!valid.includes(p)) fail(`${level.id}: unknown part '${p}'`);
  }
  for (const key of ['speedSlider', 'pitchSlider', 'bladeSlider']) {
    const s = level[key];
    if (s && !(s.min < s.max)) fail(`${level.id}: ${key} range invalid`);
  }
  if (level.requires && !SHOP.some((s) => s.id === level.requires)) {
    fail(`${level.id}: requires '${level.requires}' not in SHOP`);
  }
  if (!level.stars || !level.stars.length) fail(`${level.id}: no star tiers`);
}

const shopIds = new Set();
for (const item of SHOP) {
  if (shopIds.has(item.id)) fail(`duplicate shop id ${item.id}`);
  shopIds.add(item.id);
  if (!(item.cost > 0)) fail(`shop ${item.id}: cost must be positive`);
}

// ---------------------------------------------------- 3. playability -----

function reachableWind(level, tier) {
  const speeds = level.speedSlider
    ? rangeStep(level.speedSlider.min, level.speedSlider.max, 5)
    : [level.motorRpm];
  const pitches = level.pitchSlider
    ? rangeStep(level.pitchSlider.min, level.pitchSlider.max, 1)
    : [level.fixed.pitchDeg != null ? level.fixed.pitchDeg : 25];
  const blades = level.bladeSlider
    ? rangeStep(level.bladeSlider.min, level.bladeSlider.max, 1)
    : [level.fixed.blades != null ? level.fixed.blades : 5];
  for (const rpm of speeds) {
    for (const pitch of pitches) {
      for (const b of blades) {
        const phys = fanPhysics({
          motorRpm: rpm, diameterCm: level.fixed.diameterCm, blades: b, pitchDeg: pitch,
        });
        if (checkGoal(tier, phys).met) return true;
      }
    }
  }
  return false;
}

function rangeStep(min, max, step) {
  const out = [];
  for (let v = min; v <= max; v += step) out.push(v);
  return out;
}

for (const level of LEVELS) {
  if (level.type === 'gear') {
    const outs = allGearOutputs(level);
    if (!outs.length) { fail(`${level.id}: gear level has NO legal arrangements`); continue; }
    level.stars.forEach((tier, i) => {
      const hit = outs.find((o) => checkGoal(tier, o.phys, o.train).met);
      if (!hit) fail(`${level.id}: star tier ${i + 1} ${JSON.stringify(tier)} UNREACHABLE`);
    });
    // Base target must be the floor (tier 1 should equal it).
    if (level.target && !checkGoal(level.target, outs.find((o) => checkGoal(level.target, o.phys, o.train).met)?.phys || {}, outs.find((o) => checkGoal(level.target, o.phys, o.train).met)?.train).met) {
      fail(`${level.id}: base target unreachable`);
    }
  } else {
    level.stars.forEach((tier, i) => {
      if (!reachableWind(level, tier)) {
        fail(`${level.id}: star tier ${i + 1} ${JSON.stringify(tier)} UNREACHABLE`);
      }
    });
  }
}

// ---------------------------------------------------------------- report --

if (errors.length) {
  console.error(`LINT FAILED — ${errors.length} problem(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`lint OK — ${LEVELS.length} levels, ${Object.keys(FACTS).length} facts, ${SHOP.length} shop items; all tiers reachable.`);