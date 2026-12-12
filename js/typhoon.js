// Kai's Fan Factory — Typhoon Sandbox. Place fans, watch the wind blow things away.
// Physics-lite: objects have mass, wind drag, and tumble. Emoji sprites, no assets.

const TAU = Math.PI * 2;

export class TyphoonSandbox {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audio;
    this.fans = [];
    this.objects = [];
    this.particles = [];
    this.selectedFanType = 0;
    this.windStrength = 0;
    this.time = 0;
    this.lastTime = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('pointerdown', (e) => this.onTap(e));
    this.spawnObjects();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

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

  onTap(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Cycle fan type on tap, place fan
    const types = [
      { size: 30, blades: 3, color: '#d97757', power: 1.0 },
      { size: 45, blades: 5, color: '#7d9b76', power: 1.8 },
      { size: 60, blades: 7, color: '#d9a441', power: 3.2 },
      { size: 40, blades: 5, color: '#8a7ba8', power: 2.5, turbo: true },
    ];
    const type = types[this.selectedFanType % types.length];
    this.fans.push({ x, y, ...type, angle: 0, rpm: type.turbo ? 2400 : 1200 });
    this.selectedFanType++;
    this.audio.place();
  }

  spawnObjects() {
    const emojis = ['🧍', '🐕', '🐈', '🚗', '🚲', '📦', '🪑', '🏠', '🌳', '🎈'];
    const masses = [80, 12, 8, 1200, 25, 15, 20, 5000, 200, 0.3]; // kg, rough
    for (let i = 0; i < 18; i++) {
      const idx = Math.floor(Math.random() * emojis.length);
      this.objects.push({
        x: 80 + Math.random() * (this.w - 160),
        y: this.h * 0.55 + Math.random() * (this.h * 0.35),
        vx: 0, vy: 0,
        angle: 0, va: 0,
        emoji: emojis[idx],
        mass: masses[idx],
        size: 24 + Math.random() * 16,
        grounded: true,
      });
    }
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;
    this.update(dt);
    this.draw();
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    // Fans spin
    for (const fan of this.fans) {
      fan.angle += (fan.rpm / 60) * TAU * dt * 0.15;
    }

    // Wind field: each fan pushes objects away radially, force ~ power / distance²
    this.windStrength = 0;
    for (const obj of this.objects) {
      let fx = 0, fy = 0, wind = 0;
      for (const fan of this.fans) {
        const dx = obj.x - fan.x;
        const dy = obj.y - fan.y;
        const dist = Math.max(40, Math.sqrt(dx * dx + dy * dy));
        const force = (fan.power * 8000) / (dist * dist);
        fx += (dx / dist) * force;
        fy += (dy / dist) * force;
        wind += force;
      }
      this.windStrength = Math.max(this.windStrength, wind);

      // Apply wind (F = ma, but simplified: accel ~ force / mass * scale)
      if (wind > 0.5) {
        obj.vx += (fx / obj.mass) * 800 * dt;
        obj.vy += (fy / obj.mass) * 400 * dt;
        obj.va += (Math.random() - 0.5) * wind * 8 * dt;
        obj.grounded = false;
      }

      // Gravity + ground
      if (!obj.grounded) {
        obj.vy += 600 * dt; // gravity
        obj.x += obj.vx * dt;
        obj.y += obj.vy * dt;
        obj.angle += obj.va * dt;
        // Drag
        obj.vx *= 0.99;
        obj.va *= 0.97;
        // Ground collision
        const ground = this.h * 0.92;
        if (obj.y > ground) {
          obj.y = ground;
          obj.vy *= -0.3; // bounce
          obj.vx *= 0.7;
          obj.va *= 0.5;
          if (Math.abs(obj.vy) < 20) {
            obj.vy = 0;
            obj.grounded = true;
            obj.va = 0;
          }
        }
        // Walls
        if (obj.x < 20 || obj.x > this.w - 20) obj.vx *= -0.5;
      }

      // Wind particles
      if (wind > 1 && Math.random() < wind * 0.3) {
        const fan = this.fans.reduce((a, b) => {
          const da = Math.hypot(obj.x - a.x, obj.y - a.y);
          const db = Math.hypot(obj.x - b.x, obj.y - b.y);
          return da < db ? a : b;
        });
        const a = Math.random() * TAU;
        const sp = 80 + wind * 60;
        this.particles.push({
          x: fan.x + Math.cos(a) * 30,
          y: fan.y + Math.sin(a) * 30,
          vx: Math.cos(a) * sp + obj.vx * 0.3,
          vy: Math.sin(a) * sp + obj.vy * 0.3,
          life: 1,
        });
      }
    }

    // Particles
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.5;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    while (this.particles.length > 200) this.particles.shift();

    // Audio: whoosh volume tracks wind
    if (this.audio.ctx) {
      this.audio.setFan({
        outRpm: this.windStrength * 200,
        blades: 5,
        flowM3min: this.windStrength * 2,
        tipSpeed: this.windStrength * 10,
      });
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // Sky gradient
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, '#87ceeb');
    grad.addColorStop(0.7, '#e0f4ff');
    grad.addColorStop(1, '#c8e6c9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);

    // Ground
    ctx.fillStyle = '#8bc34a';
    ctx.fillRect(0, this.h * 0.92, this.w, this.h * 0.08);

    // Wind particles
    ctx.save();
    ctx.lineCap = 'round';
    for (const p of this.particles) {
      ctx.globalAlpha = p.life * 0.4;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
      ctx.stroke();
    }
    ctx.restore();

    // Fans
    for (const fan of this.fans) {
      ctx.save();
      ctx.translate(fan.x, fan.y);
      // Base
      ctx.fillStyle = '#666';
      ctx.fillRect(-fan.size * 0.3, fan.size * 0.4, fan.size * 0.6, fan.size * 0.15);
      // Blades
      ctx.rotate(fan.angle);
      ctx.fillStyle = fan.color;
      for (let i = 0; i < fan.blades; i++) {
        ctx.save();
        ctx.rotate((i / fan.blades) * TAU);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(fan.size * 0.4, -fan.size * 0.15, fan.size * 0.45, 0);
        ctx.quadraticCurveTo(fan.size * 0.4, fan.size * 0.15, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // Hub
      ctx.beginPath();
      ctx.arc(0, 0, fan.size * 0.12, 0, TAU);
      ctx.fillStyle = '#333';
      ctx.fill();
      ctx.restore();
    }

    // Objects (emoji)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const obj of this.objects) {
      ctx.save();
      ctx.translate(obj.x, obj.y);
      ctx.rotate(obj.angle);
      ctx.font = `${obj.size}px system-ui`;
      ctx.fillText(obj.emoji, 0, 0);
      ctx.restore();
    }

    // HUD
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(10, 10, 200, 60);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(`Fans: ${this.fans.length}`, 20, 30);
    ctx.fillText(`Wind: ${(this.windStrength * 10).toFixed(0)} km/h`, 20, 50);
    ctx.font = '11px system-ui';
    ctx.fillText('Tap to place fans', 20, 65);
  }

  destroy() {
    // Cleanup if needed
  }
}