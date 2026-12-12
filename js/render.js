// Kai's Fan Factory — canvas renderer. Pure drawing; no game state here.
//
// Gear drawing follows real gear geometry (cartoon-styled):
//   - pitch radius  r_p = m·T/2  — meshing gears are spaced exactly r_p1 + r_p2
//     so their pitch circles are tangent;
//   - teeth extend 0.8m above and 1.05m below the pitch circle, with tooth
//     thickness ≈ half the circular pitch at the pitch line (tooth = gap);
//   - rotation is phase-locked per mesh: when a tooth of the driver points at
//     the contact point, a gap of the driven gear faces it (φ derived from
//     T_drive/T_driven), so teeth interleave instead of colliding.

const TAU = Math.PI * 2;

// ------------------------------------------------------------ helpers -----

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Cartoon gear with proper proportions. rp = pitch radius, T = teeth.
// Tooth-width factors (RF/TF) and mesh backlash are tuned by tools/meshcheck.js
// so no tooth pair in any level penetrates at any rotation angle.
const RF = 0.46; // root half-thickness, fraction of π·m
const TF = 0.23; // tip half-thickness, fraction of π·m
const MESH_BACKLASH = 0.15; // extra centre distance at a mesh, in modules

function drawGearShape(ctx, x, y, teeth, rp, angle, color) {
  const m = (2 * rp) / teeth; // module implied by the pitch radius
  const rTip = rp + 0.8 * m;
  const rRoot = Math.max(3, rp - 1.05 * m);
  // tooth ≈ half the circular pitch at the pitch line, slimmer than that so
  // straight-flank teeth never graze the mating gap mid-rotation
  const wRoot = (RF * Math.PI * m) / (2 * rRoot);
  const wTip = (TF * Math.PI * m) / (2 * rTip);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(31,30,29,0.28)';
  ctx.lineWidth = 0.9;

  // teeth
  for (let k = 0; k < teeth; k++) {
    const b = (k / teeth) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(b - wRoot) * rRoot, Math.sin(b - wRoot) * rRoot);
    ctx.lineTo(Math.cos(b - wTip) * rTip, Math.sin(b - wTip) * rTip);
    ctx.lineTo(Math.cos(b + wTip) * rTip, Math.sin(b + wTip) * rTip);
    ctx.lineTo(Math.cos(b + wRoot) * rRoot, Math.sin(b + wRoot) * rRoot);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // body (root circle)
  ctx.beginPath();
  ctx.arc(0, 0, rRoot, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // hub
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3, rp * 0.2), 0, TAU);
  ctx.fillStyle = 'rgba(250,249,245,0.92)';
  ctx.fill();
  ctx.stroke();

  // lightening holes so rotation reads clearly
  if (rp > 16) {
    ctx.fillStyle = 'rgba(31,30,29,0.13)';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rp * 0.55, Math.sin(a) * rp * 0.55, rp * 0.13, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Phase-locked rotation offsets per peg, from the mesh chain:
// when the driver's tooth points at the contact point, the driven gear must
// present a gap. φ_next = π − (T_drive/T_driven)·φ_prev − π/T_driven.
function computePhases(pegs) {
  const phi = [];
  let prevOutTeeth = null;
  for (let i = 0; i < pegs.length; i++) {
    const gears = pegs[i].gears;
    if (!gears.length) { phi.push(0); prevOutTeeth = null; continue; }
    let p = 0;
    if (prevOutTeeth != null && i > 0) {
      const T = gears[0];
      p = Math.PI - (prevOutTeeth / T) * phi[i - 1] - Math.PI / T;
    }
    phi.push(p);
    prevOutTeeth = gears[gears.length - 1];
  }
  return phi;
}

// ------------------------------------------------------------ windmill ----

export function drawWindmill(ctx, x, y, r, angle, color = '#fffdf8') {
  ctx.save();
  ctx.translate(x, y);
  // pole
  ctx.strokeStyle = '#8a6e52';
  ctx.lineWidth = Math.max(4, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.2);
  ctx.lineTo(0, r * 1.9);
  ctx.stroke();
  // blades
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(31,30,29,0.5)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i / 3) * TAU);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.5, -r * 0.28, r, -r * 0.08);
    ctx.quadraticCurveTo(r * 0.55, r * 0.12, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // hub
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, TAU);
  ctx.fillStyle = '#35322d';
  ctx.fill();
  ctx.restore();
}

// ----------------------------------------------------------- gear train ---

// Node-based layout. Each drawn gear is a node; meshing pairs are spaced at
// exact pitch tangency (r1 + r2), stacked pairs on one peg sit side-by-side
// with a shaft gap, and the motor/windmill ends get real clearance so nothing
// overlaps. Returns node positions for hit-testing.
export function layoutGearTrain(pegs, width, height) {
  const pegCount = Math.max(1, pegs.length);
  const MODULE = pegCount <= 2 ? 3.4 : pegCount === 3 ? 3.0 : 2.6;
  const rp = pegs.map((p) => (p.gears.length ? p.gears.map((t) => (t * MODULE) / 2) : [14]));

  const nodes = [];
  pegs.forEach((p, i) => {
    if (!p.gears.length) nodes.push({ peg: i, gi: -1, r: 14 });
    else p.gears.forEach((t, gi) => nodes.push({ peg: i, gi, r: rp[i][gi] }));
  });

  // cumulative x in raw units: motor anchor at 0
  const xs = [];
  let x = 0;
  nodes.forEach((n, k) => {
    if (k === 0) {
      x += 36 + n.r; // motor shaft clearance
    } else {
      const prev = nodes[k - 1];
      const samePeg = prev.peg === n.peg;
      x += prev.r + n.r + (samePeg ? 10 : MESH_BACKLASH * MODULE); // shaft gap vs mesh + backlash
    }
    xs.push(x);
  });

  const lastR = nodes.length ? nodes[nodes.length - 1].r : 14;
  const windmillRawX = x + lastR + 52; // windmill blade clearance
  const spanLeft = -36; // motor block half-width
  const spanRight = windmillRawX + 40;
  const scale = Math.min(1, (width - 16) / (spanRight - spanLeft));
  const originX = (width - (spanRight - spanLeft) * scale) / 2 - spanLeft * scale;
  const X = (v) => originX + v * scale;
  const y = height * 0.5;

  const maxRTip = Math.max(
    ...nodes.map((n) => (n.gi >= 0 ? (n.r + 0.8 * ((2 * n.r) / Math.max(8, pegs[n.peg].gears[n.gi]))) * scale : n.r * scale)),
    16,
  );
  const baselineY = Math.min(height - 26, y + maxRTip + 20);

  // peg anchors + tap zones (radii in canvas/CSS pixels, matching what is drawn)
  const pegXs = pegs.map((p, i) => {
    const mine = [];
    nodes.forEach((n, k) => { if (n.peg === i) mine.push(X(xs[k])); });
    return mine.length ? mine.reduce((a, v) => a + v, 0) / mine.length : X(0);
  });
  const pegZones = pegs.map((p, i) => {
    const mine = [];
    nodes.forEach((n) => { if (n.peg === i && n.gi >= 0) mine.push(n.r * scale); });
    return { x: pegXs[i], r: mine.length ? Math.max(...mine) + 6 : 18 };
  });

  return {
    scale,
    y,
    baselineY,
    motorX: X(0),
    windmillX: X(windmillRawX),
    windmillR: 30 * Math.max(0.75, scale),
    pegXs,
    pegZones,
    nodes: nodes.map((n, k) => ({
      peg: n.peg,
      gi: n.gi,
      teeth: n.gi >= 0 ? pegs[n.peg].gears[n.gi] : 0,
      x: X(xs[k]),
      y,
      r: n.r * scale,
    })),
  };
}

export function drawGearTrain(ctx, width, height, state) {
  const { pegs, omegas, angle } = state;
  const L = layoutGearTrain(pegs, width, height);
  const colors = ['#d97757', '#7d9b76', '#d9a441', '#8a7ba8', '#b5654a', '#6e8ca0'];
  const phi = computePhases(pegs);
  const trainOk = omegas && omegas.length === pegs.length;

  // baseline
  ctx.strokeStyle = 'rgba(31,30,29,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, L.baselineY);
  ctx.lineTo(width - 10, L.baselineY);
  ctx.stroke();

  // motor block
  ctx.fillStyle = '#35322d';
  roundRect(ctx, L.motorX - 20, L.y - 20, 40, 40, 9);
  ctx.fill();
  ctx.fillStyle = '#faf9f5';
  ctx.font = 'bold 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('M', L.motorX, L.y + 5);

  // shafts: motor → first node, stacked pairs, last node → windmill
  ctx.lineCap = 'round';
  if (L.nodes.length) {
    ctx.strokeStyle = '#8a8178';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(L.motorX + 18, L.y);
    ctx.lineTo(L.nodes[0].x, L.y);
    ctx.stroke();
    // stacked-pair shafts (same peg, two gears) — drawn thicker, behind gears
    for (let i = 0; i < L.nodes.length - 1; i++) {
      if (L.nodes[i].peg === L.nodes[i + 1].peg && L.nodes[i].gi >= 0 && L.nodes[i + 1].gi >= 0) {
        ctx.strokeStyle = '#6e6a63';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(L.nodes[i].x, L.y);
        ctx.lineTo(L.nodes[i + 1].x, L.y);
        ctx.stroke();
        ctx.strokeStyle = '#8a8178';
      }
    }
    const last = L.nodes[L.nodes.length - 1];
    if (last.gi >= 0) {
      ctx.strokeStyle = '#8a8178';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(last.x, L.y);
      ctx.lineTo(L.windmillX, L.y);
      ctx.stroke();
    }
  }

  // peg stands + empty-peg markers
  pegs.forEach((peg, i) => {
    const px = L.pegXs[i];
    ctx.strokeStyle = 'rgba(31,30,29,0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, L.y);
    ctx.lineTo(px, L.baselineY);
    ctx.stroke();
    if (!peg.gears.length) {
      ctx.beginPath();
      ctx.arc(px, L.y, 11, 0, TAU);
      ctx.strokeStyle = 'rgba(31,30,29,0.28)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  // gears (phase-locked so teeth interleave at every mesh)
  L.nodes.forEach((n) => {
    if (n.gi < 0) return;
    const w = trainOk ? omegas[n.peg].bottom : 0;
    const a = trainOk ? angle * w + phi[n.peg] : phi[n.peg];
    drawGearShape(ctx, n.x, n.y, n.teeth, n.r, a, colors[(n.peg + n.gi) % colors.length]);
  });

  // teeth labels under each peg
  ctx.fillStyle = 'rgba(31,30,29,0.55)';
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center';
  pegs.forEach((peg, i) => {
    if (peg.gears.length) ctx.fillText(peg.gears.join('+'), L.pegXs[i], L.baselineY + 15);
  });

  // windmill load
  const lastPeg = pegs.length ? pegs[pegs.length - 1] : null;
  const outOmega = trainOk && lastPeg && lastPeg.gears.length ? omegas[pegs.length - 1].bottom : 0;
  drawWindmill(ctx, L.windmillX, L.y, L.windmillR, angle * outOmega);
  return L;
}

// --------------------------------------------------------------- fan ------

// Blade shape variants: each level can specify a shape that changes how the
// blades are drawn. 'round' = classic curved, 'swept' = swept-back aerodynamic,
// 'angular' = sharp-edged industrial.
function drawBlades(ctx, R, n, angle, pitchDeg, color, shape) {
  const pitchW = 0.18 + 0.5 * Math.sin((pitchDeg * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const a = angle + (i / n) * TAU;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    if (shape === 'angular') {
      // sharp-edged industrial blades
      ctx.moveTo(0, 0);
      ctx.lineTo(R * 0.85, -R * pitchW * 0.9);
      ctx.lineTo(R * 0.92, 0);
      ctx.lineTo(R * 0.85, R * pitchW * 0.3);
      ctx.closePath();
    } else if (shape === 'swept') {
      // swept-back aerodynamic curve
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(R * 0.6, -R * pitchW * 1.1, R * 0.88, -R * pitchW * 0.2);
      ctx.quadraticCurveTo(R * 0.65, R * pitchW * 0.35, 0, 0);
      ctx.closePath();
    } else {
      // round — classic curved blade (default)
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(R * 0.5, -R * pitchW, R * 0.92, -R * pitchW * 0.35);
      ctx.quadraticCurveTo(R * 0.55, R * pitchW * 0.25, 0, 0);
      ctx.closePath();
    }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(31,30,29,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

export function drawFan(ctx, width, height, state) {
  const { diameterCm, blades, pitchDeg, angle, gold, placed } = state;
  const style = state.fanStyle || { shape: 'round', color: '#d97757', accent: '#e8a080' };
  const cx = width / 2;
  const cy = height * 0.44;
  const maxR = Math.min(width, height) * 0.34;
  const R = maxR * (0.55 + 0.45 * ((diameterCm - 20) / 45)); // 30cm..60cm visible range

  const hasBase = !placed || placed.includes('base');
  const hasMotor = !placed || placed.includes('motor');
  const hasBlades = !placed || placed.includes('blades');
  const hasCage = !placed || placed.includes('cage');

  // base + pole — accent color from style
  if (hasBase) {
    ctx.fillStyle = gold ? '#d9a441' : style.accent;
    roundRect(ctx, cx - R * 0.55, cy + R + 26, R * 1.1, 16, 8);
    ctx.fill();
    ctx.fillRect(cx - 7, cy + R * 0.2, 14, R + 14);
  }

  // blades (behind cage)
  if (hasBlades && hasMotor) {
    const blur = state.outRpm > 700;
    ctx.save();
    ctx.translate(cx, cy);
    if (blur) {
      // motion-blur disc — use accent color
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.92, 0, TAU);
      ctx.fillStyle = gold ? '#ecd28f' : style.accent;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const n = Math.max(1, blades);
    const ghost = blur ? 3 : 1;
    for (let g = 0; g < ghost; g++) {
      ctx.globalAlpha = g === 0 ? 1 : 0.18;
      const bladeColor = gold ? '#d9a441' : style.color;
      drawBlades(ctx, R, n, angle + g * 0.22, pitchDeg, bladeColor, style.shape);
    }
    ctx.restore();
  }

  // motor hub
  if (hasMotor) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.18, 0, TAU);
    ctx.fillStyle = gold ? '#b98a2f' : '#35322d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(31,30,29,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // cage
  if (hasCage) {
    ctx.strokeStyle = gold ? 'rgba(160,120,40,0.8)' : 'rgba(90,82,74,0.7)';
    ctx.lineWidth = 2.5;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (R * 0.95 * i) / 3, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2);
      ctx.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95);
      ctx.stroke();
    }
  }

  // ghost outline while assembling
  if (placed && placed.length < 4) {
    ctx.strokeStyle = 'rgba(31,30,29,0.15)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  return { cx, cy, R };
}

// ----------------------------------------------------------- particles ----

export class WindParticles {
  constructor(max = 90) {
    this.max = max;
    this.p = [];
  }
  emit(cx, cy, R, flowM3min, dt) {
    const rate = Math.min(60, flowM3min * 18);
    let n = rate * dt;
    while (n > 0) {
      if (n >= 1 || Math.random() < n) {
        const a = Math.random() * TAU;
        const sp = 30 + flowM3min * 55 + Math.random() * 40;
        this.p.push({
          x: cx + Math.cos(a) * R * 0.3,
          y: cy + Math.sin(a) * R * 0.3,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
        });
      }
      n -= 1;
    }
    while (this.p.length > this.max) this.p.shift();
  }
  step(dt) {
    for (const q of this.p) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.life -= dt * 1.1;
    }
    this.p = this.p.filter((q) => q.life > 0);
  }
  draw(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const q of this.p) {
      ctx.globalAlpha = Math.max(0, q.life) * 0.5;
      ctx.strokeStyle = '#c9a18b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(q.x - q.vx * 0.06, q.y - q.vy * 0.06);
      ctx.stroke();
    }
    ctx.restore();
  }
}