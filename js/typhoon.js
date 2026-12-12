// Kai's Fan Factory — Typhoon Sandbox, one-dimensional edition.
// ONE fan on the left, two sliders (speed + size), wind blows straight right.
// Wind speed = real blade tip speed (π·D·RPM/60), so the readouts stay honest.
// Objects have masses; light things fly, heavy things creep.

import { fanPhysics } from './engine.js';

const TAU = Math.PI * 2;

const OBJECTS = [
  { emoji: '🎈', mass: 0.3, size: 26, name: 'balloon' },
  { emoji: '🐈', mass: 8, size: 28, name: 'cat' },
  { emoji: '🐕', mass: 12, size: 30, name: 'dog' },
  { emoji: '📦', mass: 15, size: 30, name: 'box' },
  { emoji: '🪑', mass: 20, size: 30, name: 'chair' },
  { emoji: '🚲', mass: 25, size: 32, name: 'bicycle' },
  { emoji: '🧍', mass: 80, size: 34, name: 'person' },
  { emoji: '🌳', mass: 200, size: 40, name: 'tree' },
  { emoji: '🚗', mass: 1200, size: 38, name: 'car' },
  { emoji: '🏠', mass: 5000, size: 48, name: 'house' },
];

export class TyphoonSandbox {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audio;
    this.fan = { x: 54, rpm: 1000, diameterCm: 40, blades: 5, pitchDeg: 25, angle: 0 };
    this.objects = [];
    this.particles = [];
    this.gone = 0;
    this.windy = 0; // current wind in m/s (blade tip speed)
    this.time = 0;
    this.lastTime = performance.now();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resetObjects();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---- controls called from the UI ----

  setSpeed(rpm) { this.fan.rpm = rpm; }

  setSize(cm) { this.fan.diameterCm = cm; }

  resetObjects() {
    this.objects = [];
    this.gone = 0;
    const slots = OBJECTS.length;
    for (let i = 0; i < slots; i++) {
      const t = OBJECTS[i];
      this.objects.push({
        ...t,
        x: this.w * (0.3 + 0.64 * (i / (slots - 1))) + (Math.random() - 0.5) * 12,
        y: this.groundY() - t.size * 0.45,
        vx: 0, vy: 0, angle: 0, va: 0, gone: false, onGround: true,
      });
    }
  }

  // ---- physics ----

  groundY() { return this.h * 0.88; }

  // Real fan physics — same engine the levels use: tip speed m/s, power W.
  fanPhysicsNow() {
    return fanPhysics({
      motorRpm: this.fan.rpm,
      diameterCm: this.fan.diameterCm,
      blades: this.fan.blades,
      pitchDeg: this.fan.pitchDeg,
    });
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.loop);
  }

  update(dt) {
    const phys = this.fanPhysicsNow();
    this.windy = phys.tipSpeed; // m/s — the honest number
    this.fan.angle += (this.fan.rpm / 60) * TAU * dt * 0.12;

    // One-dimensional wind: straight right, weakening with distance, gusty.
    const fanY = this.groundY() - this.fanRadius() * 0.9;
    for (const o of this.objects) {
      if (o.gone) continue;
      const dx = Math.max(30, o.x - this.fan.x);
      const decay = 1 / (1 + (dx / (this.w * 0.55)) ** 2);
      const gust = this.windy * decay * (0.85 + 0.3 * Math.sin(this.time * 2.2 + o.x * 0.02));

      // Drag accel ~ v² · frontal area / mass (tuned for play, not CFD)
      const frontal = (o.size / 32) ** 2;
      const accel = Math.min(900, (0.55 * gust * gust * frontal) / o.mass);
      if (accel > 0.5) {
        o.vx += accel * dt;
        const lift = Math.min(500, (0.25 * gust * gust * frontal) / o.mass);
        o.vy -= lift * dt;
        o.va += (Math.random() - 0.3) * accel * 0.05 * dt * 60;
        o.onGround = false;
      }

      if (!o.onGround || Math.abs(o.vx) > 0.5) {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.angle += o.va * dt;
        o.vy += 500 * dt; // gravity
        o.vx *= 1 - 0.6 * dt; // air drag
        o.va *= 1 - 1.2 * dt;

        const ground = this.groundY() - o.size * 0.45;
        if (o.y >= ground) {
          o.y = ground;
          if (o.vy > 60) { o.vy *= -0.35; } else { o.vy = 0; o.onGround = true; o.va *= 0.6; }
          o.vx *= 1 - 2.2 * dt; // ground friction
          if (Math.abs(o.vx) < 4 && o.vy === 0) { o.vx = 0; o.va = 0; }
        }

        // blown off the right edge — gone
        if (o.x > this.w + o.size) {
          o.gone = true;
          this.gone++;
          if (this.audio) this.audio.coin();
        }
        if (o.x < -o.size) { o.x = -o.size; o.vx = Math.abs(o.vx) * 0.3; }
      }

      // wind streak particles
      if (gust > 3 && Math.random() < Math.min(0.5, gust * 0.02)) {
        this.particles.push({
          x: this.fan.x + 20 + Math.random() * dx * 0.8,
          y: fanY + (Math.random() - 0.5) * this.fanRadius() * 2.4,
          vx: gust * 22 + 60,
          vy: (Math.random() - 0.5) * 20,
          life: 1,
        });
      }
    }

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.6;
    }
    this.particles = this.particles.filter((p) => p.life > 0 && p.x < this.w + 20);
    while (this.particles.length > 160) this.particles.shift();

    if (this.audio && this.audio.ctx) {
      this.audio.setFan({
        outRpm: this.fan.rpm,
        blades: this.fan.blades,
        flowM3min: phys.flowM3min,
        tipSpeed: this.windy,
      });
    }
  }

  fanRadius() {
    return 14 + this.fan.diameterCm * 0.55; // px: 20 cm -> 25 px, 80 cm -> 58 px
  }

  // ---- drawing ----

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.height = `${rect.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = rect.width;
    this.h = rect.height;
  }

  draw() {
    const ctx = this.ctx;
    const gy = this.groundY();

    // sky darkens as the wind rises
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    const storm = Math.min(1, this.windy / 60);
    grad.addColorStop(0, storm > 0.5 ? '#7a8fa6' : '#aee1f9');
    grad.addColorStop(1, storm > 0.5 ? '#c9d6e2' : '#eef8ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);

    // ground
    ctx.fillStyle = '#9fbf87';
    ctx.fillRect(0, gy, this.w, this.h - gy);
    ctx.strokeStyle = 'rgba(31,30,29,0.15)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(this.w, gy);
    ctx.stroke();

    // wind streaks
    ctx.save();
    ctx.lineCap = 'round';
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life) * 0.45;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07);
      ctx.stroke();
    }
    ctx.restore();

    // THE one fan (side view)
    const R = this.fanRadius();
    const fx = this.fan.x;
    const fy = gy - R * 0.9;
    // stand
    ctx.strokeStyle = '#6e6a63';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, gy);
    ctx.stroke();
    ctx.fillStyle = '#6e6a63';
    ctx.beginPath();
    ctx.ellipse(fx, gy, R * 0.5, 6, 0, 0, TAU);
    ctx.fill();
    // blades
    ctx.save();
    ctx.translate(fx, fy);
    const blur = this.fan.rpm > 600;
    if (blur) {
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.28, R, 0, 0, TAU);
      ctx.fillStyle = '#d97757';
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const nBlades = blur ? 2 : 3;
    for (let i = 0; i < nBlades; i++) {
      const a = this.fan.angle + (i / nBlades) * TAU;
      ctx.save();
      ctx.scale(0.25, 1); // squash: side view of a spinning disc
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.18, R * (0.55 + 0.45 * Math.abs(Math.sin(a))), 0, 0, TAU);
      ctx.fillStyle = '#d97757';
      ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(a));
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    // hub
    ctx.beginPath();
    ctx.arc(fx, fy, 7, 0, TAU);
    ctx.fillStyle = '#35322d';
    ctx.fill();

    // objects
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const o of this.objects) {
      if (o.gone) continue;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(o.angle);
      ctx.font = `${o.size}px system-ui`;
      ctx.fillText(o.emoji, 0, 0);
      ctx.restore();
    }

    // HUD — real numbers from the engine
    const phys = this.fanPhysicsNow();
    ctx.fillStyle = 'rgba(31,30,29,0.75)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(10, 10, 224, 76, 12);
    else ctx.rect(10, 10, 224, 76);
    ctx.fill();
    ctx.fillStyle = '#faf9f5';
    ctx.font = 'bold 14px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(`💨 Wind: ${Math.round(this.windy * 3.6)} km/h`, 22, 31);
    ctx.font = '12px system-ui';
    ctx.fillText(`⚡ Fan power: ${Math.round(phys.powerW)} W · 🌀 ${this.fan.diameterCm} cm @ ${this.fan.rpm} rpm`, 22, 51);
    ctx.fillText(`🌪️ Blown away: ${this.gone}/${OBJECTS.length}`, 22, 70);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    if (this.audio) this.audio.stopFan();
  }
}