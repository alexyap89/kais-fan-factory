// Parameterized mesh check — same geometry math as render.js drawGearShape,
// with tooth-width factors and backlash as env knobs. Used to tune the
// cartoon gear constants so NO pair in any level penetrates at any angle.
//   RF/TF = tooth thickness factors at root/tip (fraction of pi*m)
//   BL    = backlash added to mesh centre distance, in modules
const TAU = Math.PI * 2;
// Defaults = the constants shipped in js/render.js (keep in sync).
// Env knobs exist so future content tweaks can re-tune without editing code.
const RF = process.env.RF ? +process.env.RF : 0.46; // root half-thickness, fraction of π·m
const TF = process.env.TF ? +process.env.TF : 0.23; // tip half-thickness, fraction of π·m
const BL = process.env.BL ? +process.env.BL : 0.15; // mesh backlash in modules

function gearGeom(teeth, rp) {
  const m = (2 * rp) / teeth;
  const rRoot = Math.max(3, rp - 1.05 * m);
  const rTip = rp + 0.8 * m;
  return {
    m, teeth, rp, rTip, rRoot,
    wRoot: (RF * Math.PI * m) / (2 * rRoot),
    wTip: (TF * Math.PI * m) / (2 * rTip),
  };
}

function insideSolid(px, py, cx, cy, alpha, g) {
  const dx = px - cx, dy = py - cy;
  const d = Math.hypot(dx, dy);
  if (d > g.rTip) return false;
  if (d < g.rRoot) return true;
  const theta = Math.atan2(dy, dx);
  const spacing = TAU / g.teeth;
  let rel = ((theta - alpha) % spacing + spacing) % spacing;
  const angDist = Math.min(rel, spacing - rel);
  const frac = (d - g.rRoot) / (g.rTip - g.rRoot);
  const w = g.wRoot + frac * (g.wTip - g.wRoot);
  return angDist < w;
}

function toothSamples(g, cx, cy, alpha) {
  const pts = [];
  const spacing = TAU / g.teeth;
  for (let k = 0; k < g.teeth; k++) {
    const b = alpha + k * spacing;
    for (const [r, w] of [[g.rRoot, g.wRoot], [g.rTip, g.wTip]]) {
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        const a = b + w * s;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
  }
  return pts;
}

function checkPair(tA, tB, label, m = 3.4) {
  const gA = gearGeom(tA, (tA * m) / 2);
  const gB = gearGeom(tB, (tB * m) / 2);
  const d = gA.rp + gB.rp + BL * m;
  const phi = Math.PI - Math.PI / tB; // phi_A = 0 reference
  let col = 0, n = 0;
  const steps = 360;
  for (let i = 0; i < steps; i++) {
    const s = (i / steps) * (TAU / tA);
    const aA = s;
    const aB = -(tA / tB) * s + phi;
    for (const [x, y] of toothSamples(gA, 0, 0, aA)) { n++; if (insideSolid(x, y, d, 0, aB, gB)) col++; }
    for (const [x, y] of toothSamples(gB, d, 0, aB)) { n++; if (insideSolid(x, y, 0, 0, aA, gA)) col++; }
  }
  const status = col === 0 ? 'ok  ' : 'FAIL';
  console.log(`${status} ${label} (${tA}T->${tB}T): collisions ${col}/${n}`);
  return col;
}

// Every mesh pair that can appear in any level (teeth from content.js),
// at both module sizes the renderer uses (3.4 for <=2 pegs, 2.6 for 4 pegs).
const pairs = [];
for (const tA of [8, 12, 16, 20, 24, 32]) {
  for (const tB of [8, 12, 16, 20, 24, 32]) {
    if (tA !== tB) pairs.push([tA, tB]);
  }
}
let total = 0;
for (const m of [3.4, 3.0, 2.6]) {
  for (const [tA, tB] of pairs) total += checkPair(tA, tB, `m${m}`, m);
}
console.log(total === 0 ? 'MESH OK — all pairs clean' : `MESH FAIL — ${total} collisions total`);
process.exit(total === 0 ? 0 : 1);