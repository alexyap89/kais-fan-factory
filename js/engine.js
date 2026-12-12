// Kai's Fan Factory — pure engine. No DOM, no imports. Testable with `node --test`.
//
// Physics is simplified for kids but anchored to real fan behaviour:
//   - Gear trains: mesh ratio = driving teeth / driven teeth. Idler gears cancel
//     out. Stacked (compound) gears multiply stage ratios. Every mesh flips
//     direction. (Same rules as a real gear train.)
//   - Fan laws: air flow ~ speed, pressure ~ speed^2, power ~ speed^3.
//   - Calibration point (a real 40 cm box fan): 5 blades, 25 deg pitch,
//     1200 rpm -> ~1.8 m^3/min (~110 m^3/h), ~45 W, ~55-60 dB.

export const GEAR_TEETH = [8, 12, 16, 20, 24, 32];

// ---------------------------------------------------------------- gears ----

// pegs: array of { gears: [bottomTeeth, topTeeth?] }.
// Gears stacked on one peg share a shaft (same speed).
// The motor turns the bottom gear of peg 0. The TOP gear of peg i meshes with
// the BOTTOM gear of peg i+1. The load takes the output gear of the last peg
// (top gear if stacked, else bottom).
// Returns { ok, speedRatio, meshes, direction, omegas, outputTeeth, reason }.
// speedRatio = outputRpm / motorRpm. direction: 1 = same as motor, -1 = flipped.
export function gearTrain(pegs) {
  if (!Array.isArray(pegs) || pegs.length === 0) {
    return { ok: false, reason: 'empty train', speedRatio: 1, meshes: 0, direction: 1, omegas: [] };
  }
  let speedRatio = 1; // output / input
  let meshes = 0;
  const omegas = []; // angular speed per peg, motor = +1 (visual animation uses this)

  let prevOmega = 1; // omega of previous peg's output gear
  let prevOutTeeth = null;

  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    if (!peg || !Array.isArray(peg.gears) || peg.gears.length === 0) {
      return { ok: false, reason: 'gap at peg ' + i, speedRatio: 1, meshes: 0, direction: 1, omegas: [] };
    }
    for (const t of peg.gears) {
      if (!Number.isInteger(t) || t <= 0) {
        return { ok: false, reason: 'bad teeth count ' + t, speedRatio: 1, meshes: 0, direction: 1, omegas: [] };
      }
    }
    let omega;
    if (i === 0) {
      omega = 1; // motor drives peg 0 bottom directly
    } else {
      const driven = peg.gears[0];
      omega = -prevOmega * (prevOutTeeth / driven); // mesh: w2 = -w1 * T1 / T2
      speedRatio *= prevOutTeeth / driven;
      meshes += 1;
    }
    omegas.push({ bottom: omega, top: omega }); // stacked gears share a shaft
    prevOmega = omega;
    prevOutTeeth = peg.gears[peg.gears.length - 1];
  }

  return {
    ok: true,
    speedRatio,
    meshes,
    direction: meshes % 2 === 0 ? 1 : -1,
    omegas,
    outputTeeth: prevOutTeeth,
  };
}

// Brute-force a working gear arrangement for a level (used by the hint system
// and by the linter to prove every gear level is solvable). Respects the
// level's allowStack flag so hints never use moves the UI forbids.
export function findGearSolution(level) {
  for (const out of allGearOutputs(level)) return out.pegs;
  return null;
}

// Every distinct gear arrangement the level allows, with its output RPM.
// Returns [{ pegs, outRpm, train, phys }] sorted by outRpm.
export function allGearOutputs(level) {
  const pegCount = level.pegCount;
  const avail = level.teeth && level.teeth.length ? level.teeth : GEAR_TEETH;
  const perPeg = [];
  for (const t of avail) perPeg.push([t]);
  if (level.allowStack) {
    for (const a of avail) for (const b of avail) perPeg.push([a, b]);
  }

  const results = [];
  const seen = new Set();
  const rec = (peg, cur) => {
    if (results.length > 200000) return;
    if (peg === pegCount) {
      const pegs = cur.map((g) => ({ gears: g }));
      const train = gearTrain(pegs);
      if (!train.ok) return;
      const outRpm = level.motorRpm * train.speedRatio;
      const key = outRpm.toFixed(4) + '|' + train.direction;
      if (seen.has(key)) return;
      seen.add(key);
      const phys = fanPhysics({
        motorRpm: level.motorRpm,
        diameterCm: level.loadDiameterCm || 40,
        blades: level.loadBlades || 5,
        pitchDeg: 25,
        speedRatio: train.speedRatio,
      });
      results.push({ pegs, outRpm, train, phys });
      return;
    }
    for (const opts of perPeg) rec(peg + 1, cur.concat([opts]));
  };
  rec(0, []);
  results.sort((a, b) => a.outRpm - b.outRpm);
  return results;
}

// ------------------------------------------------------- fan physics -------

const K_FLOW = 0.028; // calibrated at the reference point above
const REF = { rpm: 1200, dCm: 40, watts: 45 };

export function bladeFactor(blades) {
  if (blades <= 0) return 0;
  if (blades <= 5) return blades / 5;
  return 1 + (blades - 5) * 0.02; // diminishing returns past 5 blades
}

export function fanPhysics({ motorRpm, diameterCm, blades, pitchDeg, speedRatio = 1 }) {
  const outRpm = motorRpm * speedRatio;
  const D = diameterCm / 100;
  const area = Math.PI * (D / 2) ** 2;
  const pitchF = Math.sin((pitchDeg * Math.PI) / 180);
  const flowM3min = K_FLOW * outRpm * area * pitchF * bladeFactor(blades);
  const tipSpeed = (Math.PI * D * outRpm) / 60; // m/s at the blade tip
  const noiseDb = 28 + 22 * Math.log10(1 + tipSpeed / 2);
  const powerW =
    REF.watts * (outRpm / REF.rpm) ** 3 * (D / (REF.dCm / 100)) ** 5; // fan law: P ~ N^3 D^5
  return {
    outRpm,
    flowM3min,
    flowM3h: flowM3min * 60,
    cfm: flowM3min * 35.3147,
    tipSpeed,
    noiseDb,
    powerW,
  };
}

// target: subset of { flowMin, flowMax, powerMax, noiseMax, outRpmMin, outRpmMax }
export function checkGoal(target, phys, train) {
  const failures = [];
  if (!target) return { met: true, failures };
  if (target.flowMin != null && phys.flowM3min < target.flowMin) failures.push('flow too low');
  if (target.flowMax != null && phys.flowM3min > target.flowMax) failures.push('flow too high');
  if (target.powerMax != null && phys.powerW > target.powerMax) failures.push('power over budget');
  if (target.noiseMax != null && phys.noiseDb > target.noiseMax) failures.push('too noisy');
  if (target.outRpmMin != null && (!train || phys.outRpm < target.outRpmMin)) failures.push('rpm too low');
  if (target.outRpmMax != null && (!train || phys.outRpm > target.outRpmMax)) failures.push('rpm too high');
  if (target.direction != null && train && train.direction !== target.direction) failures.push('wrong direction');
  return { met: failures.length === 0, failures };
}

// stars: highest tier (index+1) whose goal is met. Tiers must be ordered easiest first.
export function starsFor(level, phys, train) {
  let s = 0;
  (level.stars || []).forEach((tier, i) => {
    if (checkGoal(tier, phys, train).met) s = i + 1;
  });
  return s;
}

export function rewardFor(stars) {
  return [0, 20, 40, 70][stars] || 0;
}

// ------------------------------------------------------------- save --------

export const SAVE_KEY = 'kais-fan-fac…e-v1';

export function newSave() {
  return {
    v: 1,
    coins: 0,
    stars: {}, // levelId -> best stars (0-3)
    best: {}, // sandbox records, e.g. bestFlowUnder100w
    owned: ['blade-30', 'blade-40', 'motor-std'],
    seenFacts: [], // fact keys already shown
    sound: true,
    volume: 0.7,
  };
}

export function serialize(save) {
  return JSON.stringify(save);
}

export function deserialize(raw) {
  const o = JSON.parse(raw);
  if (!o || o.v !== 1) throw new Error('unsupported save version');
  return Object.assign(newSave(), o);
}

export function applyResult(save, { levelId, stars, coins }) {
  const next = { ...save, stars: { ...save.stars }, owned: [...save.owned], best: { ...save.best } };
  if (stars > (next.stars[levelId] || 0)) next.stars[levelId] = stars;
  next.coins += coins;
  return next;
}

export function totalStars(save) {
  return Object.values(save.stars).reduce((a, b) => a + b, 0);
}

export function sandboxUnlocked(save) {
  return totalStars(save) >= 3;
}

export function levelUnlocked(levels, index, save) {
  if (index === 0) return true;
  const prev = levels[index - 1];
  return (save.stars[prev.id] || 0) >= 1;
}

export function purchase(save, shop, itemId) {
  const item = shop.find((s) => s.id === itemId);
  if (!item || save.owned.includes(itemId) || save.coins < item.cost) return save;
  return { ...save, coins: save.coins - item.cost, owned: [...save.owned, itemId] };
}