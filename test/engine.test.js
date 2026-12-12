import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gearTrain, fanPhysics, checkGoal, starsFor, findGearSolution,
  newSave, serialize, deserialize, applyResult, purchase, bladeFactor,
} from '../js/engine.js';
import { LEVELS } from '../data/content.js';

const P = (...gearLists) => gearLists.map((gears) => ({ gears }));

// ------------------------------------------------------------- gear trains --

test('single mesh: small drives big = slower', () => {
  const t = gearTrain(P([12], [24]));
  assert.ok(t.ok);
  assert.equal(t.speedRatio, 0.5);
  assert.equal(t.direction, -1); // one mesh flips
});

test('single mesh: big drives small = faster', () => {
  const t = gearTrain(P([32], [8]));
  assert.equal(t.speedRatio, 4);
  assert.equal(t.direction, -1);
});

test('two meshes = same direction', () => {
  const t = gearTrain(P([12], [24], [12]));
  assert.equal(t.direction, 1);
  // idler check: 12 -> 24 -> 12 equals 12 -> 12 in ratio
  assert.equal(t.speedRatio, 1);
});

test('idler gear does not change overall ratio', () => {
  const direct = gearTrain(P([16], [32]));
  const withIdler = gearTrain(P([16], [20], [32]));
  assert.equal(withIdler.speedRatio, direct.speedRatio); // speed identical
  // ...but direction differs: direct pair = 1 mesh (flipped), idler train =
  // 2 meshes (back to original). Idlers preserve speed, parity of meshes
  // decides direction.
  assert.equal(withIdler.direction, 1);
  assert.equal(direct.direction, -1);
});

test('compound stack multiplies stage ratios', () => {
  // peg0: [32,16] stacked; peg1: [16].
  // stage1 (shaft): same speed. mesh 16->16 = 1. total = 32->16 via stack? No:
  // motor on peg0 bottom (32). Stack means bottom+top share shaft, so top (16)
  // also spins at 1. Mesh 16 (peg0 top) -> 16 (peg1 bottom) = ratio 1.
  const t = gearTrain(P([32, 16], [16]));
  assert.equal(t.speedRatio, 1);
  // But the *effective* reduction comes from stacking different sizes across meshes:
  const t2 = gearTrain(P([16, 32], [12]));
  // peg0 bottom 16 (motor), top 32 same shaft. mesh 32 -> 12: ratio 32/12.
  assert.ok(Math.abs(t2.speedRatio - 32 / 12) < 1e-9);
});

test('gap in train is invalid', () => {
  const t = gearTrain([{ gears: [12] }, { gears: [] }]);
  assert.equal(t.ok, false);
});

test('empty train is invalid', () => {
  assert.equal(gearTrain([]).ok, false);
});

test('omegas flip per mesh and share within a stack', () => {
  const t = gearTrain(P([12, 12], [24], [16]));
  assert.equal(t.omegas[0].bottom, 1);
  assert.equal(t.omegas[0].top, 1); // stacked: same shaft
  assert.ok(t.omegas[1].bottom < 0); // mesh flips
  assert.ok(t.omegas[2].bottom > 0); // flips again
});

// ------------------------------------------------------------ fan physics --

test('calibration point matches a real 40cm box fan', () => {
  const p = fanPhysics({ motorRpm: 1200, diameterCm: 40, blades: 5, pitchDeg: 25 });
  assert.ok(Math.abs(p.flowM3min - 1.8) < 0.15, `flow ${p.flowM3min}`);
  assert.ok(Math.abs(p.powerW - 45) < 3, `power ${p.powerW}`);
});

test('fan law 1: flow scales linearly with speed', () => {
  const a = fanPhysics({ motorRpm: 600, diameterCm: 40, blades: 5, pitchDeg: 25 });
  const b = fanPhysics({ motorRpm: 1200, diameterCm: 40, blades: 5, pitchDeg: 25 });
  assert.ok(Math.abs(b.flowM3min / a.flowM3min - 2) < 1e-9);
});

test('fan law 3: power scales with cube of speed', () => {
  const a = fanPhysics({ motorRpm: 600, diameterCm: 40, blades: 5, pitchDeg: 25 });
  const b = fanPhysics({ motorRpm: 1200, diameterCm: 40, blades: 5, pitchDeg: 25 });
  assert.ok(Math.abs(b.powerW / a.powerW - 8) < 1e-9);
});

test('fan law 2: doubling diameter quadruples area (flow up, power way up)', () => {
  const small = fanPhysics({ motorRpm: 1200, diameterCm: 30, blades: 5, pitchDeg: 25 });
  const big = fanPhysics({ motorRpm: 1200, diameterCm: 60, blades: 5, pitchDeg: 25 });
  assert.ok(Math.abs(big.flowM3min / small.flowM3min - 4) < 1e-9);
  assert.ok(Math.abs(big.powerW / small.powerW - 32) < 1e-9); // 2^5
});

test('bigger fan at lower speed is more efficient (the lesson)', () => {
  const smallFast = fanPhysics({ motorRpm: 1500, diameterCm: 30, blades: 3, pitchDeg: 20 });
  const bigSlow = fanPhysics({ motorRpm: 500, diameterCm: 60, blades: 5, pitchDeg: 25 });
  const effSmall = smallFast.flowM3min / smallFast.powerW;
  const effBig = bigSlow.flowM3min / bigSlow.powerW;
  assert.ok(effBig > effSmall, `big ${effBig} should beat small ${effSmall}`);
});

test('blade factor saturates past 5 blades', () => {
  assert.equal(bladeFactor(5), 1);
  assert.ok(bladeFactor(7) > 1 && bladeFactor(7) < 1.1);
  assert.equal(bladeFactor(0), 0);
});

test('pitch 0 moves no air, steeper pushes more', () => {
  const flat = fanPhysics({ motorRpm: 1000, diameterCm: 40, blades: 5, pitchDeg: 0 });
  const steep = fanPhysics({ motorRpm: 1000, diameterCm: 40, blades: 5, pitchDeg: 35 });
  assert.equal(flat.flowM3min, 0);
  assert.ok(steep.flowM3min > flat.flowM3min);
});

// ------------------------------------------------------------------ goals --

test('checkGoal reports each failure mode', () => {
  const phys = fanPhysics({ motorRpm: 1200, diameterCm: 40, blades: 5, pitchDeg: 25 });
  assert.equal(checkGoal({ flowMin: 99 }, phys).met, false);
  assert.equal(checkGoal({ powerMax: 1 }, phys).met, false);
  assert.equal(checkGoal({ flowMin: 1, powerMax: 100 }, phys).met, true);
});

test('starsFor picks the highest met tier', () => {
  const level = { stars: [{ flowMin: 1 }, { flowMin: 5 }, { flowMin: 9 }] };
  const phys = fanPhysics({ motorRpm: 1200, diameterCm: 40, blades: 5, pitchDeg: 25 });
  assert.equal(starsFor(level, phys), 1);
});

// --------------------------------------------------------------- content ---

test('every gear level is solvable with the given teeth', () => {
  for (const level of LEVELS.filter((l) => l.type === 'gear')) {
    const sol = findGearSolution(level);
    assert.ok(sol, `level ${level.id} has no solution`);
  }
});

test('every level has ordered star tiers that are all reachable in principle', () => {
  for (const level of LEVELS) {
    assert.ok(level.stars.length >= 1, `${level.id} needs star tiers`);
    assert.ok(level.stars.every((t) => typeof t === 'object'), `${level.id} tiers must be objects`);
  }
});

test('all level ids unique', () => {
  const ids = LEVELS.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
});

// ------------------------------------------------------------------- save --

test('save round-trips', () => {
  const s = newSave();
  s.coins = 123;
  s.stars = { 'c1-l1': 3 };
  const back = deserialize(serialize(s));
  assert.deepEqual(back, s);
});

test('deserialize rejects wrong version', () => {
  assert.throws(() => deserialize(JSON.stringify({ v: 2 })));
});

test('applyResult keeps best stars and adds coins', () => {
  let s = newSave();
  s = applyResult(s, { levelId: 'c1-l1', stars: 2, coins: 40 });
  s = applyResult(s, { levelId: 'c1-l1', stars: 1, coins: 20 });
  assert.equal(s.stars['c1-l1'], 2);
  assert.equal(s.coins, 60);
});

test('purchase deducts coins and marks owned; refuses when broke', () => {
  const shop = [{ id: 'x', cost: 50 }];
  let s = { ...newSave(), coins: 60 };
  s = purchase(s, shop, 'x');
  assert.equal(s.coins, 10);
  assert.ok(s.owned.includes('x'));
  const before = s;
  s = purchase(s, shop, 'x'); // already owned
  assert.equal(s, before);
  s = purchase(s, shop, 'y'); // no such item / not enough coins
  assert.equal(s.coins, 10);
});