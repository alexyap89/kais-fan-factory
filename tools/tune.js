// Kai's Fan Factory — balance tuner. Not shipped to players; used during
// development to compute what is actually achievable per level, so star tiers
// in data/content.js can be set from real numbers instead of guesses.
//
//   node tools/tune.js            -> frontier tables for every level
//   node tools/tune.js c3-l4      -> one level

import { fanPhysics, allGearOutputs, checkGoal } from '../js/engine.js';
import { LEVELS } from '../data/content.js';

function levelOptions(level) {
  // Every (speed, pitch, blades) combination the level allows.
  const speeds = [];
  if (level.speedSlider) {
    for (let s = level.speedSlider.min; s <= level.speedSlider.max; s += 5) speeds.push(s);
  } else {
    speeds.push(level.motorRpm);
  }
  const pitches = [];
  if (level.pitchSlider) {
    for (let p = level.pitchSlider.min; p <= level.pitchSlider.max; p += 1) pitches.push(p);
  } else {
    pitches.push(level.fixed.pitchDeg != null ? level.fixed.pitchDeg : 25);
  }
  const bladesList = [];
  if (level.bladeSlider) {
    for (let b = level.bladeSlider.min; b <= level.bladeSlider.max; b += 1) bladesList.push(b);
  } else {
    bladesList.push(level.fixed.blades != null ? level.fixed.blades : 5);
  }
  return { speeds, pitches, bladesList };
}

function tuneWindLevel(level) {
  const { speeds, pitches, bladesList } = levelOptions(level);
  const diameterCm = level.fixed.diameterCm;
  const rows = [];
  for (const rpm of speeds) {
    for (const pitch of pitches) {
      for (const blades of bladesList) {
        const phys = fanPhysics({ motorRpm: rpm, diameterCm, blades, pitchDeg: pitch });
        rows.push({ rpm, pitch, blades, ...phys });
      }
    }
  }
  // Frontier: for a set of power caps, the best flow; for noise caps, the best flow.
  const out = { maxFlow: 0, bestAt: null };
  for (const r of rows) {
    if (r.flowM3min > out.maxFlow) { out.maxFlow = r.flowM3min; out.bestAt = r; }
  }
  const powerCaps = [15, 35, 45, 60, 80, 100, 120, 150, 200, 300, 500];
  const noiseCaps = [46, 48, 50, 52, 54];
  console.log(`\n=== ${level.id} ${level.title} (${diameterCm} cm) ===`);
  console.log(`free max flow: ${out.maxFlow.toFixed(2)} m3/min at`,
    JSON.stringify({ rpm: out.bestAt.rpm, pitch: out.bestAt.pitch, blades: out.bestAt.blades }),
    `power ${out.bestAt.powerW.toFixed(0)} W, noise ${out.bestAt.noiseDb.toFixed(1)} dB`);
  for (const cap of powerCaps) {
    let best = null;
    for (const r of rows) if (r.powerW <= cap && (!best || r.flowM3min > best.flowM3min)) best = r;
    if (best) {
      console.log(`power<=${String(cap).padStart(3)} W -> best flow ${best.flowM3min.toFixed(2)}` +
        ` (rpm ${best.rpm}, pitch ${best.pitch}, blades ${best.blades}, noise ${best.noiseDb.toFixed(1)})`);
    }
  }
  for (const cap of noiseCaps) {
    let best = null;
    for (const r of rows) if (r.noiseDb <= cap && (!best || r.flowM3min > best.flowM3min)) best = r;
    if (best) {
      console.log(`noise<=${cap} dB -> best flow ${best.flowM3min.toFixed(2)}` +
        ` (rpm ${best.rpm}, pitch ${best.pitch}, blades ${best.blades}, power ${best.powerW.toFixed(0)})`);
    }
  }
  // Current star tiers: reachable?
  (level.stars || []).forEach((tier, i) => {
    let best = null;
    for (const r of rows) {
      if (checkGoal(tier, r).met && (!best || r.flowM3min > best.flowM3min)) best = r;
    }
    console.log(`tier ${i + 1} ${JSON.stringify(tier)} -> ${best ? 'REACHABLE (best flow ' + best.flowM3min.toFixed(2) + ')' : 'UNREACHABLE'}`);
  });
}

function tuneGearLevel(level) {
  console.log(`\n=== ${level.id} ${level.title} (motor ${level.motorRpm} rpm, ${level.pegCount} pegs, stack=${!!level.allowStack}) ===`);
  const outs = allGearOutputs(level);
  const rpms = [...new Set(outs.map((o) => Math.round(o.outRpm)))].sort((a, b) => a - b);
  console.log(`distinct outputs: ${rpms.length}`);
  console.log('achievable RPMs:', rpms.join(', '));
  (level.stars || []).forEach((tier, i) => {
    const hit = outs.find((o) => checkGoal(tier, o.phys, o.train).met);
    console.log(`tier ${i + 1} ${JSON.stringify(tier)} -> ${hit ? 'REACHABLE at ' + hit.outRpm.toFixed(1) + ' rpm' : 'UNREACHABLE'}`);
  });
}

const only = process.argv[2];
for (const level of LEVELS) {
  if (only && level.id !== only) continue;
  if (level.type === 'gear') tuneGearLevel(level);
  else tuneWindLevel(level);
}