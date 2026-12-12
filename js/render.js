// Kai's Fan Factory — canvas renderer. Pure drawing; no game state here.

const TAU = Math.PI * 2;

// ------------------------------------------------------------ helpers -----

function gearRadius(teeth, module = 3.4) {
  return (teeth * module) / 2;
}

function drawGearShape(ctx, x, y, teeth, angle, color, highlight = false) {
  const r = gearRadius(teeth);
  const toothH = Math.max(3, r * 0.18);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // teeth
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1.5;
  const n = teeth;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const w = (TAU / n) * 0.42;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - w) * r, Math.sin(a - w) * r);
    ctx.lineTo(Math.cos(a - w * 0.6) * (r + toothH), Math.sin(a - w * 0.6) * (r + toothH));
    ctx.lineTo(Math.cos(a + w * 0.6) * (r + toothH), Math.sin(a + w * 0.6) * (r + toothH));
    ctx.lineTo(Math.cos(a + w) * r, Math.sin(a + w) * r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // body
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();

  // hub + spoke holes so rotation is visible
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3, r * 0.22), 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
  if (r > 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.14, 0, TAU);
      ctx.fill();
    }
  }
  if (highlight) {
    ctx.beginPath();
    ctx.arc(0, 0, r + toothH + 5, 0, TAU);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------ windmill ----

export function drawWindmill(ctx, x, y, r, angle, color = '#f7f3ea') {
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
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1.5;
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

// Layout: motor left, pegs in a row with gears meshing (center distance =
// sum of radii), windmill load right. Returns peg positions for hit-testing.
export function layoutGearTrain(pegs, width, height) {
  const MODULE = Math.min(3.4, (width * 0.5) / Math.max(24, totalTeeth(pegs) * 0.62));
  // Empty pegs get a placeholder radius so layout never NaNs mid-build.
  const radii = pegs.map((p) => (p.gears.length ? p.gears.map((t) => gearRadius(t, MODULE)) : [14]));
  const xs = [];
  let x = 0;
  // motor shaft gap
  x += 46;
  for (let i = 0; i < pegs.length; i++) {
    xs.push(x);
    if (i < pegs.length - 1) {
      // space by the widest gear on the peg so stacked gears never overlap
      const outR = Math.max(...radii[i]);
      const inR = radii[i + 1][0];
      x += outR + inR + 2;
    }
  }
  x += 70; // windmill gap
  // scale/center to canvas
  const scale = Math.min(1, (width - 20) / x);
  const cx = (width - x * scale) / 2;
  return {
    scale,
    motorX: cx + 46 * scale,
    pegXs: xs.map((v) => cx + v * scale),
    loadX: cx + x * scale - 24 * scale,
    y: height * 0.52,
    MODULE: MODULE * scale,
    radii: radii.map((rr) => rr.map((v) => v * scale)),
  };
}

function totalTeeth(pegs) {
  let t = 0;
  for (const p of pegs) for (const g of p.gears) t += g;
  return t;
}

export function drawGearTrain(ctx, width, height, state) {
  const { pegs, omegas, angle, selectedTeeth } = state;
  const L = layoutGearTrain(pegs, width, height);
  const colors = ['#d97757', '#7d9b76', '#d9a441', '#8a7ba8', '#b5654a', '#6e8ca0'];

  // baseline
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, L.y + L.MODULE * 20);
  ctx.lineTo(width - 10, L.y + L.MODULE * 20);
  ctx.stroke();

  // motor
  ctx.fillStyle = '#35322d';
  roundRect(ctx, L.motorX - 30, L.y - 22, 44, 44, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('M', L.motorX - 8, L.y + 5);
  // shaft to peg 0
  if (pegs.length) {
    ctx.strokeStyle = '#90a4ae';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(L.motorX + 14, L.y);
    ctx.lineTo(L.pegXs[0], L.y);
    ctx.stroke();
  }

  // pegs + gears
  pegs.forEach((peg, i) => {
    const px = L.pegXs[i];
    // peg stand
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, L.y);
    ctx.lineTo(px, L.y + L.MODULE * 20);
    ctx.stroke();
    // empty peg marker
    if (!peg.gears.length) {
      ctx.beginPath();
      ctx.arc(px, L.y, 10, 0, TAU);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // stacked gears share a shaft: draw bottom then top with slight offset
    peg.gears.forEach((t, gi) => {
      const r = L.radii[i][gi];
      const w = omegas && omegas[i] ? omegas[i].bottom : 1;
      drawGearShape(ctx, px, L.y - gi * (r * 0.0 + 0), t, angle * w, colors[(i + gi) % colors.length],
        selectedTeeth != null && t === selectedTeeth && !peg.gears.length);
      if (peg.gears.length === 2 && gi === 0) {
        // shaft indicator between stacked gears
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px, L.y, Math.max(4, r * 0.3), 0, TAU);
        ctx.stroke();
      }
    });
    // teeth label
    if (peg.gears.length) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.font = 'bold 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(peg.gears.join('+'), px, L.y + L.MODULE * 20 + 16);
    }
  });

  // windmill load
  const last = pegs.length ? pegs[pegs.length - 1] : null;
  const outOmega = last && omegas && omegas.length ? omegas[omegas.length - 1].bottom : 0;
  if (last && last.gears.length) {
    ctx.strokeStyle = '#90a4ae';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(L.pegXs[pegs.length - 1], L.y);
    ctx.lineTo(L.loadX, L.y);
    ctx.stroke();
  }
  drawWindmill(ctx, L.loadX, L.y, 34, angle * outOmega * 1.0);
  return L;
}

// --------------------------------------------------------------- fan ------

export function drawFan(ctx, width, height, state) {
  const { diameterCm, blades, pitchDeg, angle, gold, placed } = state;
  const cx = width / 2;
  const cy = height * 0.44;
  const maxR = Math.min(width, height) * 0.34;
  const R = maxR * (0.55 + 0.45 * ((diameterCm - 20) / 45)); // 30cm..60cm visible range

  const hasBase = !placed || placed.includes('base');
  const hasMotor = !placed || placed.includes('motor');
  const hasBlades = !placed || placed.includes('blades');
  const hasCage = !placed || placed.includes('cage');

  // base + pole
  if (hasBase) {
    ctx.fillStyle = gold ? '#d9a441' : '#8a8178';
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
      // motion-blur disc
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.92, 0, TAU);
      ctx.fillStyle = gold ? '#ecd28f' : '#ebc9b6';
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const n = Math.max(1, blades);
    const ghost = blur ? 3 : 1;
    for (let g = 0; g < ghost; g++) {
      ctx.globalAlpha = g === 0 ? 1 : 0.18;
      for (let i = 0; i < n; i++) {
        const a = angle + (i / n) * TAU + g * 0.22;
        ctx.save();
        ctx.rotate(a);
        const pitchW = 0.18 + 0.5 * Math.sin((pitchDeg * Math.PI) / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(R * 0.5, -R * pitchW, R * 0.92, -R * pitchW * 0.35);
        ctx.quadraticCurveTo(R * 0.55, R * pitchW * 0.25, 0, 0);
        ctx.closePath();
        ctx.fillStyle = gold ? '#d9a441' : '#d97757';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // motor hub
  if (hasMotor) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.18, 0, TAU);
    ctx.fillStyle = gold ? '#b98a2f' : '#35322d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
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
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}