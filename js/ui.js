// Kai's Fan Factory — screens, input, game loop. Imports the engine; the
// engine never imports this.

import {
  fanPhysics, gearTrain, checkGoal, starsFor, findGearSolution,
  newSave, serialize, deserialize, applyResult, purchase, totalStars,
  sandboxUnlocked, levelUnlocked, rewardFor, SAVE_KEY,
} from './engine.js';
import { LEVELS, FACTS, SHOP, CHAPTERS } from '../data/content.js';
import { FanAudio } from './audio.js';
import { drawFan, drawGearTrain, drawWindmill, WindParticles } from './render.js';
import { TyphoonSandbox } from './typhoon.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const PART_LABELS = { base: 'Base', motor: 'Motor', blades: 'Blades', cage: 'Cage' };
const PART_HINTS = {
  base: 'What stops the fan from walking away?',
  motor: 'What makes it spin?',
  blades: 'What pushes the air?',
  cage: 'What keeps fingers safe?',
};

export class Game {
  constructor() {
    this.save = this.loadSave();
    this.audio = new FanAudio();
    this.audio.enabled = this.save.sound;
    this.audio.volume = this.save.volume;
    this.app = $('#app');
    this.screen = null; // cleanup fn for the active screen
    this.raf = null;
    window.addEventListener('hashchange', () => this.route());
    document.addEventListener('pointerdown', () => this.audio.ensure(), { once: true });
    this.route();
  }

  // ------------------------------------------------------------- save ----

  loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? deserialize(raw) : newSave();
    } catch {
      return newSave();
    }
  }

  persist() {
    try { localStorage.setItem(SAVE_KEY, serialize(this.save)); } catch { /* private mode */ }
  }

  award(levelId, stars) {
    if (stars <= 0) return 0;
    const coins = rewardFor(stars);
    this.save = applyResult(this.save, { levelId, stars, coins });
    this.persist();
    const pill = $('#coin-pill');
    if (pill) pill.textContent = `🪙 ${this.save.coins}`;
    return coins;
  }

  // ----------------------------------------------------------- router ----

  route() {
    this.cleanupScreen();
    const hash = location.hash || '#/';
    const m = hash.match(/^#\/play\/([\w-]+)$/);
    if (m) {
      const idx = LEVELS.findIndex((l) => l.id === m[1]);
      if (idx >= 0) return this.showLevel(idx);
    }
    if (hash === '#/typhoon') return this.showTyphoon();
    if (hash === '#/sandbox') return this.showSandbox();
    if (hash === '#/shop') return this.showShop();
    return this.showHome();
  }

  cleanupScreen() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.audio.stopFan();
    if (this.screen) { const fn = this.screen; this.screen = null; fn(); }
    this.app.innerHTML = '';
  }

  go(hash) { location.hash = hash; }

  // ------------------------------------------------------------ chrome ---

  header(title, { back = '#/' } = {}) {
    const h = document.createElement('header');
    h.className = 'topbar';
    h.innerHTML = `
      ${back ? `<button class="icon-btn" id="back-btn" aria-label="Back">←</button>` : '<div class="spacer"></div>'}
      <div class="topbar-title">${title}</div>
      <div class="topbar-right">
        <span class="pill" id="coin-pill">🪙 ${this.save.coins}</span>
        <button class="icon-btn" id="sound-btn" aria-label="Sound">${this.save.sound ? '🔊' : '🔇'}</button>
      </div>`;
    this.app.appendChild(h);
    if (back) $('#back-btn', h).onclick = () => { this.audio.click(); this.go(back); };
    $('#sound-btn', h).onclick = () => {
      this.save.sound = !this.save.sound;
      this.audio.setEnabled(this.save.sound);
      this.persist();
      $('#sound-btn', h).textContent = this.save.sound ? '🔊' : '🔇';
    };
    return h;
  }

  toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  modal(html) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-card">${html}</div>`;
    m.classList.add('show');
    m.onclick = (e) => { if (e.target === m) m.classList.remove('show'); };
    return m;
  }

  showFact(key) {
    if (!key || !FACTS[key]) return;
    if (!this.save.seenFacts.includes(key)) {
      this.save.seenFacts.push(key);
      this.persist();
    }
    const m = this.modal(`
      <div class="fact-kicker">Science fact</div>
      <h3>${factTitle(key)}</h3>
      <p>${FACTS[key]}</p>
      <button class="big-btn" id="fact-ok">Cool!</button>`);
    $('#fact-ok', m).onclick = () => { this.audio.click(); m.classList.remove('show'); };
  }

  // -------------------------------------------------------------- home ---

  showHome() {
    this.header('Kai’s Fan Factory', { back: null });
    const wrap = document.createElement('main');
    wrap.className = 'home';
    const stars = totalStars(this.save);

    let html = `
      <div class="hero">
        <div class="hero-kicker">A science game for Kai</div>
        <div class="hero-fan" aria-hidden="true">
          <svg viewBox="0 0 100 100" fill="none">
            <g fill="#d97757">
              <path d="M50 50 C 42 30, 46 12, 58 8 C 70 4, 78 14, 74 26 C 70 38, 58 46, 50 50 Z"/>
              <path d="M50 50 C 68 44, 86 50, 90 62 C 94 74, 84 82, 72 78 C 60 74, 52 62, 50 50 Z" opacity="0.85"/>
              <path d="M50 50 C 44 68, 30 80, 18 76 C 6 72, 8 58, 20 52 C 32 46, 44 46, 50 50 Z" opacity="0.7"/>
            </g>
            <circle cx="50" cy="50" r="7" fill="#1f1e1d"/>
          </svg>
        </div>
        <h1>Build fans. Learn gears.<br><em>Chase the breeze.</em></h1>
        <div class="hero-stats">
          <span class="pill big">⭐ ${stars}/${LEVELS.length * 3}</span>
          <span class="pill big">🪙 ${this.save.coins}</span>
        </div>
      </div>`;

    for (const ch of [1, 2, 3]) {
      const meta = CHAPTERS[ch];
      const levels = LEVELS.map((l, i) => ({ l, i })).filter(({ l }) => l.chapter === ch);
      html += `<section class="chapter" style="--ch:${meta.color}">
        <h2>${ch}. ${meta.name}</h2><div class="level-grid">`;
      for (const { l, i } of levels) {
        const unlocked = levelUnlocked(LEVELS, i, this.save);
        const s = this.save.stars[l.id] || 0;
        const needs = l.requires && !this.save.owned.includes(l.requires);
        html += `<button class="level-card ${unlocked ? '' : 'locked'}" data-level="${l.id}" ${unlocked ? '' : 'disabled'}>
          <span class="level-num">${unlocked ? (needs ? '🔒' : i + 1) : '🔒'}</span>
          <span class="level-title">${l.title}</span>
          <span class="level-stars">${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span>
        </button>`;
      }
      html += `</div></section>`;
    }

    html += `<div class="home-actions">
      <button class="big-btn secondary" id="shop-btn">🛒 Shop</button>
      <button class="big-btn ${sandboxUnlocked(this.save) ? '' : 'locked'}" id="sandbox-btn">
        🌀 Sandbox ${sandboxUnlocked(this.save) ? '' : '(3⭐ to unlock)'}
      </button>
      <button class="big-btn" id="typhoon-btn" style="background:#ff6b35">🌪️ Typhoon</button>
    </div>`;

    wrap.innerHTML = html;
    this.app.appendChild(wrap);

    for (const btn of $$('.level-card', wrap)) {
      btn.onclick = () => {
        const level = LEVELS.find((l) => l.id === btn.dataset.level);
        if (level.requires && !this.save.owned.includes(level.requires)) {
          const item = SHOP.find((s) => s.id === level.requires);
          this.audio.error();
          this.modal(`
            <h3>You need ${item.name}!</h3>
            <p>${item.desc} It costs 🪙 ${item.cost} in the Shop.</p>
            <button class="big-btn" id="to-shop">Go to Shop</button>`);
          $('#to-shop').onclick = () => { $('#modal').classList.remove('show'); this.go('#/shop'); };
          return;
        }
        this.audio.click();
        this.go(`#/play/${level.id}`);
      };
    }
    $('#shop-btn', wrap).onclick = () => { this.audio.click(); this.go('#/shop'); };
    $('#sandbox-btn', wrap).onclick = () => {
      if (!sandboxUnlocked(this.save)) { this.audio.error(); this.toast('Earn 3 stars to open the Sandbox!'); return; }
      this.audio.click(); this.go('#/sandbox');
    };
    $('#typhoon-btn', wrap).onclick = () => { this.audio.click(); this.go('#/typhoon'); };
  }

  // ----------------------------------------------------------- typhoon ----

  showTyphoon() {
    this.header('Typhoon Sandbox');
    const wrap = document.createElement('main');
    wrap.className = 'level';
    wrap.innerHTML = `
      <p class="brief">One fan. One wind. Everything in its path. Slide the speed and the size, and watch what the wind can carry — balloons first, houses last. Wind speed is the real blade tip speed, so the numbers are honest.</p>
      <div class="stage-wrap" style="height:50vh"><canvas id="typhoon-canvas"></canvas></div>
      <div class="controls" id="typhoon-controls">
        <label class="slider-row">
          <span class="slider-label">Fan speed: <b id="tv-rpm">1000 RPM</b></span>
          <input type="range" id="ts-rpm" min="200" max="2400" step="20" value="1000" aria-label="Fan speed">
        </label>
        <label class="slider-row">
          <span class="slider-label">Fan size: <b id="tv-size">40 cm</b></span>
          <input type="range" id="ts-size" min="20" max="80" step="5" value="40" aria-label="Fan size">
        </label>
      </div>
      <div class="level-actions">
        <button class="big-btn secondary" id="reset-btn">🔄 Put everything back</button>
      </div>`;
    this.app.appendChild(wrap);

    const canvas = $('#typhoon-canvas', wrap);
    const sandbox = new TyphoonSandbox(canvas, this.audio);

    $('#ts-rpm', wrap).addEventListener('input', (e) => {
      sandbox.setSpeed(+e.target.value);
      $('#tv-rpm', wrap).textContent = `${e.target.value} RPM`;
    });
    $('#ts-size', wrap).addEventListener('input', (e) => {
      sandbox.setSize(+e.target.value);
      $('#tv-size', wrap).textContent = `${e.target.value} cm`;
    });
    $('#reset-btn', wrap).onclick = () => {
      sandbox.resetObjects();
      this.audio.click();
      this.toast('Everything is back. Make it windier.');
    };

    this.screen = () => { sandbox.destroy(); };
  }

  // ------------------------------------------------------------- shop ----

  showShop() {
    this.header('Shop');
    const wrap = document.createElement('main');
    wrap.className = 'shop';
    let html = `<p class="shop-note">Spend your coins on factory upgrades. Earn more by beating levels (again and again!).</p><div class="shop-grid">`;
    for (const item of SHOP) {
      const owned = this.save.owned.includes(item.id);
      html += `<div class="shop-card ${owned ? 'owned' : ''}">
        <h3>${item.name}</h3>
        <p>${item.desc}</p>
        <button class="big-btn small" data-buy="${item.id}" ${owned || this.save.coins < item.cost ? 'disabled' : ''}>
          ${owned ? 'Owned ✓' : `🪙 ${item.cost}`}
        </button>
      </div>`;
    }
    html += '</div>';
    wrap.innerHTML = html;
    this.app.appendChild(wrap);
    for (const btn of $$('[data-buy]', wrap)) {
      btn.onclick = () => {
        const before = this.save;
        this.save = purchase(this.save, SHOP, btn.dataset.buy);
        if (this.save !== before) {
          this.persist();
          this.audio.coin();
          this.toast('Bought! It is ready in your factory.');
          this.go('#/shop');
        }
      };
    }
  }

  // ------------------------------------------------------------- level ---

  showLevel(idx) {
    const level = LEVELS[idx];
    if (!levelUnlocked(LEVELS, idx, this.save)) return this.showHome();
    if (level.requires && !this.save.owned.includes(level.requires)) return this.showHome();
    this.header(`${CHAPTERS[level.chapter].name} · ${level.title}`, { back: '#/' });
    const brief = document.createElement('p');
    brief.className = 'brief';
    brief.textContent = level.brief;
    this.app.appendChild(brief);
    if (level.type === 'gear') this.gearScreen(level, idx);
    else this.fanScreen(level, idx);
  }

  nextLevelBtn(wrap, idx) {
    if (idx + 1 < LEVELS.length) {
      const b = document.createElement('button');
      b.className = 'big-btn';
      b.textContent = 'Next level →';
      b.onclick = () => { this.audio.click(); this.go(`#/play/${LEVELS[idx + 1].id}`); };
      wrap.appendChild(b);
    }
  }

  // ------------------------------------------------- fan build / wind ----

  fanScreen(level, idx) {
    const isBuild = level.type === 'build';
    const wrap = document.createElement('main');
    wrap.className = 'level';
    wrap.innerHTML = `
      <div class="stage-wrap"><canvas id="stage"></canvas></div>
      <div class="gauges" id="gauges"></div>
      <div class="controls" id="controls"></div>
      <div class="goals" id="goals"></div>
      <div class="level-actions" id="actions"></div>`;
    this.app.appendChild(wrap);

    const canvas = $('#stage', wrap);
    const ctx = canvas.getContext('2d');
    const particles = new WindParticles();

    const state = {
      placed: isBuild ? [] : ['base', 'motor', 'blades', 'cage'],
      rpm: level.motorRpm,
      pitch: level.fixed.pitchDeg != null ? level.fixed.pitchDeg : 25,
      blades: level.fixed.blades != null ? level.fixed.blades : 5,
      diameterCm: level.fixed.diameterCm,
      angle: 0,
      lastTier: 0,
      done: false,
    };

    // ---- assembly tray (build levels) ----
    if (isBuild) {
      const tray = document.createElement('div');
      tray.className = 'tray';
      const order = shuffle([...level.assembly]);
      tray.innerHTML = order.map((p) =>
        `<button class="part-btn" data-part="${p}">${partEmoji(p)}<br>${PART_LABELS[p]}</button>`).join('');
      $('#controls', wrap).appendChild(tray);
      tray.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-part]');
        if (!btn || state.done) return;
        const part = btn.dataset.part;
        const need = level.assembly[state.placed.length];
        if (part === need) {
          state.placed.push(part);
          btn.disabled = true;
          btn.classList.add('used');
          this.audio.place();
          if (state.placed.length === level.assembly.length) {
            this.audio.success();
            this.toast('Fan assembled! Now tune it.');
            buildTuneControls.call(this);
          }
        } else {
          this.audio.error();
          btn.classList.remove('shake');
          void btn.offsetWidth;
          btn.classList.add('shake');
          this.toast(PART_HINTS[need]);
        }
      });
    } else {
      buildTuneControls.call(this);
    }

    function buildTuneControls() {
      const controls = $('#controls', wrap);
      const tray = $('.tray', controls);
      if (tray) tray.remove();
      let html = '';
      if (level.speedSlider) {
        html += sliderHTML('speed', 'Speed', level.speedSlider.min, level.speedSlider.max, state.rpm, 'RPM');
      }
      if (level.pitchSlider) {
        html += sliderHTML('pitch', 'Blade angle', level.pitchSlider.min, level.pitchSlider.max, state.pitch, '°');
      }
      if (level.bladeSlider) {
        html += sliderHTML('blades', 'Blades', level.bladeSlider.min, level.bladeSlider.max, state.blades, '');
      }
      controls.insertAdjacentHTML('beforeend', html);
      for (const input of $$('input[type=range]', controls)) {
        input.addEventListener('input', () => {
          if (input.dataset.k === 'speed') state.rpm = +input.value;
          if (input.dataset.k === 'pitch') state.pitch = +input.value;
          if (input.dataset.k === 'blades') state.blades = +input.value;
          updateReadouts();
        });
      }
      const actions = $('#actions', wrap);
      const doneBtn = document.createElement('button');
      doneBtn.className = 'big-btn';
      doneBtn.textContent = '✅ Done — test my fan';
      doneBtn.onclick = () => {
        const phys = currentPhys();
        const stars = starsFor(level, phys, null);
        if (stars === 0) {
          this.audio.error();
          const first = checkGoal(level.stars[0], phys).failures;
          this.toast('Not yet! ' + (first[0] ? capitalize(first[0]) : 'Keep tweaking.'));
          return;
        }
        state.done = true;
        const coins = this.award(level.id, stars);
        if (stars >= 3) this.audio.fanfare(); else this.audio.success();
        showResult.call(this, stars, coins, phys);
      };
      actions.appendChild(doneBtn);
    }

    function sliderHTML(key, label, min, max, value, unit) {
      return `<label class="slider-row" data-k="${key}">
        <span class="slider-label">${label}: <b id="val-${key}">${value}${unit}</b></span>
        <input type="range" min="${min}" max="${max}" step="${key === 'blades' ? 1 : key === 'pitch' ? 1 : 10}"
          value="${value}" data-k="${key}" aria-label="${label}">
      </label>`;
    }

    // ---- gauges ----
    const gaugeWrap = $('#gauges', wrap);
    gaugeWrap.innerHTML = ['Air m³/min', 'Power W', 'Noise dB', 'RPM'].map((g, i) =>
      `<div class="gauge"><div class="gauge-val" id="gv-${i}">0</div><div class="gauge-bar"><div id="gb-${i}"></div></div><div class="gauge-label">${g}</div></div>`).join('');

    const goalsWrap = $('#goals', wrap);
    goalsWrap.innerHTML = level.stars.map((t, i) =>
      `<div class="goal" id="goal-${i}"><span class="goal-star">${'★'.repeat(i + 1)}</span> <span>${goalText(t)}</span> <span class="goal-mark" id="gm-${i}">○</span></div>`).join('');

    function currentPhys() {
      return fanPhysics({
        motorRpm: state.rpm, diameterCm: state.diameterCm,
        blades: state.blades, pitchDeg: state.pitch,
      });
    }

    function updateReadouts() {
      const phys = currentPhys();
      setGauge(0, phys.flowM3min, 8, phys.flowM3min.toFixed(1));
      setGauge(1, phys.powerW, 250, Math.round(phys.powerW));
      setGauge(2, phys.noiseDb, 70, Math.round(phys.noiseDb));
      setGauge(3, state.rpm, 2500, Math.round(state.rpm));
      level.stars.forEach((t, i) => {
        const met = checkGoal(t, phys).met;
        const el = $(`#gm-${i}`, goalsWrap);
        if (el) { el.textContent = met ? '✓' : '○'; el.classList.toggle('met', met); }
      });
      const sv = $('#val-speed'); if (sv) sv.textContent = `${state.rpm}RPM`;
      const pv = $('#val-pitch'); if (pv) pv.textContent = `${state.pitch}°`;
      const bv = $('#val-blades'); if (bv) bv.textContent = state.blades;
      return phys;
    }

    function setGauge(i, value, max, text) {
      $(`#gv-${i}`, gaugeWrap).textContent = text;
      const bar = $(`#gb-${i}`, gaugeWrap);
      bar.style.width = `${Math.min(100, (value / max) * 100)}%`;
    }

    function showResult(stars, coins, phys) {
      const m = $('#modal');
      m.innerHTML = `<div class="modal-card result">
        <div class="result-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <h3>${stars === 3 ? 'Three stars, Kai!' : 'Level complete!'}</h3>
        <p>Air moved: <b>${phys.flowM3min.toFixed(1)} m³/min</b> · Power: <b>${Math.round(phys.powerW)} W</b> · Noise: <b>${Math.round(phys.noiseDb)} dB</b></p>
        <p class="coins-earn">+🪙 ${coins}</p>
        <button class="big-btn" id="res-fact">Science fact!</button>
        <button class="big-btn secondary" id="res-home">Home</button>
        <div id="res-next"></div>
      </div>`;
      m.classList.add('show');
      m.onclick = null;
      $('#res-fact', m).onclick = () => { m.classList.remove('show'); this.showFact(level.factAfter); };
      $('#res-home', m).onclick = () => { m.classList.remove('show'); this.go('#/'); };
      const nextSlot = $('#res-next', m);
      const nb = document.createElement('button');
      nb.className = 'big-btn';
      nb.textContent = idx + 1 < LEVELS.length ? 'Next level →' : 'The end! 🎉';
      nb.onclick = () => {
        m.classList.remove('show');
        if (idx + 1 < LEVELS.length) this.go(`#/play/${LEVELS[idx + 1].id}`);
        else this.go('#/');
      };
      nextSlot.appendChild(nb);
      if (stars === 3) confetti(m);
      this.audio.stopFan();
    }

    // ---- animation loop ----
    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = rect.width * dpr;
      canvas.height = Math.min(340, rect.width * 0.8) * dpr;
      canvas.style.height = `${Math.min(340, rect.width * 0.8)}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);

    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = canvas.width / (Math.min(2, window.devicePixelRatio || 1));
      const h = canvas.height / (Math.min(2, window.devicePixelRatio || 1));
      const phys = currentPhys();
      const spinning = state.placed.length === 4 || !isBuild;
      if (spinning) {
        state.angle += (phys.outRpm / 60) * Math.PI * 2 * dt * 0.25; // visual slow-mo
        this.audio.setFan({ outRpm: phys.outRpm, blades: state.blades, flowM3min: phys.flowM3min, tipSpeed: phys.tipSpeed });
      }
      ctx.clearRect(0, 0, w, h);
      const geo = drawFan(ctx, w, h, {
        diameterCm: state.diameterCm, blades: state.blades, pitchDeg: state.pitch,
        angle: state.angle, gold: this.save.owned.includes('paint-gold'),
        placed: isBuild ? state.placed : null, outRpm: spinning ? phys.outRpm : 0,
        fanStyle: level.fanStyle,
      });
      if (spinning) {
        particles.emit(geo.cx, geo.cy, geo.R, phys.flowM3min, dt);
        particles.step(dt);
        particles.draw(ctx);
      }
      if (!state.done) updateReadouts();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
    this.screen = () => { ro.disconnect(); this.audio.stopFan(); };
    updateReadouts();
  }

  // -------------------------------------------------------- gear lab -----

  gearScreen(level, idx) {
    const wrap = document.createElement('main');
    wrap.className = 'level';
    wrap.innerHTML = `
      <div class="stage-wrap"><canvas id="stage"></canvas></div>
      <div class="gear-readout" id="readout">Place gears on the pegs, then press SPIN!</div>
      <div class="gear-goals" id="goals"></div>
      <div class="controls" id="controls"></div>
      <div class="level-actions" id="actions"></div>`;
    this.app.appendChild(wrap);

    const canvas = $('#stage', wrap);
    const ctx = canvas.getContext('2d');
    const pegs = Array.from({ length: level.pegCount }, () => ({ gears: [] }));
    let selectedTeeth = null;
    let layout = null;
    let spinning = false;
    let spinAngle = 0;
    let solved = false;

    const goalsWrap = $('#goals', wrap);
    goalsWrap.innerHTML = `
      <div class="goal"><span class="goal-star">🎯</span> <span>${goalText(level.target)}</span></div>
      ${level.stars.map((t, i) => `<div class="goal"><span class="goal-star">${'★'.repeat(i + 1)}</span> <span>${goalText(t)}</span></div>`).join('')}`;

    // gear tray
    const controls = $('#controls', wrap);
    controls.innerHTML = `
      <div class="tray" id="gear-tray">
        ${level.teeth.map((t) => `<button class="gear-chip" data-teeth="${t}"><span class="chip-gear">⚙</span>${t}</button>`).join('')}
      </div>
      <div class="gear-help" id="gear-help">${level.allowStack ? 'Tap a gear size, then tap a peg. Tap a peg twice to stack two gears (compound!). Tap a placed gear to remove it.' : 'Tap a gear size, then tap a peg. Tap a placed gear to remove it.'}</div>`;

    controls.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-teeth]');
      if (chip && !solved) {
        selectedTeeth = selectedTeeth === +chip.dataset.teeth ? null : +chip.dataset.teeth;
        for (const c of $$('.gear-chip', controls)) c.classList.toggle('selected', +c.dataset.teeth === selectedTeeth);
        this.audio.click();
        return;
      }
    });

    // canvas taps -> peg placement
    canvas.addEventListener('pointerup', (e) => {
      if (solved || !layout) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      // hit a drawn gear? -> remove it (most recently placed first)
      for (let k = layout.nodes.length - 1; k >= 0; k--) {
        const n = layout.nodes[k];
        if (n.gi < 0) continue;
        const rr = n.r + 10;
        if ((x - n.x) ** 2 + (y - n.y) ** 2 < rr * rr) {
          pegs[n.peg].gears.splice(n.gi, 1);
          this.audio.click();
          updateReadout();
          return;
        }
      }
      // hit a peg? -> place selected. Zones can overlap (big gear beside an
      // empty peg), so pick the CLOSEST matching peg, and if that one cannot
      // accept a gear, fall back to the nearest peg that can.
      if (selectedTeeth == null) return;
      const canAccept = (i) => pegs[i].gears.length === 0 || (pegs[i].gears.length === 1 && level.allowStack);
      let best = null;
      for (let i = 0; i < pegs.length; i++) {
        const zone = layout.pegZones[i];
        const dx = Math.abs(x - zone.x);
        const dy = Math.abs(y - layout.y);
        if (dx < zone.r + 14 && dy < zone.r + 22) {
          const d = dx + dy * 0.5;
          if (!best || d < best.d) best = { i, d };
        }
      }
      if (!best) return;
      let target = best.i;
      if (!canAccept(target)) {
        const alt = pegs.findIndex((p, i) => canAccept(i));
        if (alt < 0) {
          this.audio.error();
          this.toast('One gear per peg on this level!');
          return;
        }
        target = alt;
      }
      pegs[target].gears.push(selectedTeeth);
      this.audio.place();
      updateReadout();
    });

    function currentTrain() { return gearTrain(pegs); }

    function updateReadout() {
      const t = currentTrain();
      const el = $('#readout', wrap);
      const complete = pegs.every((p) => p.gears.length > 0);
      if (!complete) {
        el.textContent = 'Place a gear on every peg, then press SPIN!';
        el.className = 'gear-readout';
        return t;
      }
      if (!t.ok) {
        el.textContent = 'Hmm, that train does not connect. ' + t.reason + '.';
        el.className = 'gear-readout bad';
        return t;
      }
      const outRpm = level.motorRpm * t.speedRatio;
      el.textContent = `Output speed: ${Math.round(outRpm)} RPM ${t.direction === 1 ? '(same direction)' : '(flipped direction)'}`;
      el.className = 'gear-readout';
      return t;
    }

    // actions
    const actions = $('#actions', wrap);
    actions.innerHTML = `
      <button class="big-btn" id="spin-btn">🌀 SPIN!</button>
      <button class="big-btn secondary" id="hint-btn">💡 Hint</button>
      <button class="big-btn secondary" id="reset-btn">♻️ Reset</button>`;

    $('#reset-btn', actions).onclick = () => {
      if (solved) return;
      for (const p of pegs) p.gears = [];
      this.audio.click();
      updateReadout();
    };

    $('#hint-btn', actions).onclick = () => {
      if (solved) return;
      const sol = findGearSolution(level);
      if (!sol) { this.toast('No hint needed — you are close!'); return; }
      for (let i = 0; i < pegs.length; i++) pegs[i].gears = [...sol[i].gears];
      this.audio.coin();
      this.toast('Hint placed. Now press SPIN and watch the speeds!');
      updateReadout();
    };

    $('#spin-btn', actions).onclick = () => {
      if (solved) return;
      const t = updateReadout();
      if (!t || !t.ok || !pegs.every((p) => p.gears.length > 0)) {
        this.audio.error();
        this.toast('Fill every peg first!');
        return;
      }
      spinning = true;
      const outRpm = level.motorRpm * t.speedRatio;
      // stars from the tightest tier met
      const phys = fanPhysics({
        motorRpm: level.motorRpm, diameterCm: level.loadDiameterCm || 40,
        blades: level.loadBlades || 5, pitchDeg: 25, speedRatio: t.speedRatio,
      });
      const stars = starsFor(level, phys, t);
      if (stars === 0) {
        this.audio.error();
        this.toast(`So close! Target was ${goalText(level.target)}. Try different gear sizes.`);
        setTimeout(() => { spinning = false; }, 1600);
        return;
      }
      solved = true;
      const coins = this.award(level.id, stars);
      if (stars >= 3) this.audio.fanfare(); else this.audio.success();
      this.audio.setFan({ outRpm: Math.min(outRpm, 1800), blades: 5, flowM3min: phys.flowM3min, tipSpeed: phys.tipSpeed });
      const m = $('#modal');
      m.innerHTML = `<div class="modal-card result">
        <div class="result-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <h3>${stars === 3 ? 'Gear master!' : 'The windmill spins!'}</h3>
        <p>Output: <b>${Math.round(outRpm)} RPM</b> from a ${level.motorRpm} RPM motor — ratio ${ratioText(t.speedRatio)}</p>
        <p class="coins-earn">+🪙 ${coins}</p>
        <button class="big-btn" id="res-fact">Science fact!</button>
        <button class="big-btn secondary" id="res-home">Home</button>
        <div id="res-next"></div>
      </div>`;
      m.classList.add('show');
      m.onclick = null;
      $('#res-fact', m).onclick = () => { m.classList.remove('show'); this.showFact(level.factAfter); };
      $('#res-home', m).onclick = () => { m.classList.remove('show'); this.go('#/'); };
      const nb = document.createElement('button');
      nb.className = 'big-btn';
      nb.textContent = idx + 1 < LEVELS.length ? 'Next level →' : 'The end! 🎉';
      nb.onclick = () => { m.classList.remove('show'); this.go(idx + 1 < LEVELS.length ? `#/play/${LEVELS[idx + 1].id}` : '#/'); };
      $('#res-next', m).appendChild(nb);
      if (stars === 3) confetti(m);
    };

    // animation
    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = rect.width * dpr;
      canvas.height = Math.min(300, rect.width * 0.72) * dpr;
      canvas.style.height = `${Math.min(300, rect.width * 0.72)}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);

    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const t = currentTrain();
      if (spinning || solved) spinAngle += dt * Math.PI * 1.2; // visual motor speed
      ctx.clearRect(0, 0, w, h);
      layout = drawGearTrain(ctx, w, h, {
        pegs, angle: spinAngle,
        omegas: t.ok ? t.omegas : null,
        selectedTeeth,
      });
      this._gearLayout = layout; // debug handle for smoke tests
      this._gearPegs = pegs;
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
    this.screen = () => { ro.disconnect(); this.audio.stopFan(); };
    updateReadout();
  }

  // ----------------------------------------------------------- sandbox ---

  showSandbox() {
    if (!sandboxUnlocked(this.save)) return this.showHome();
    this.header('Sandbox');
    const wrap = document.createElement('main');
    wrap.className = 'level';
    const ownedSizes = [30, 40, 50, 60].filter((d) => this.save.owned.includes(`blade-${d}`));
    const maxRpm = this.save.owned.includes('motor-turbo') ? 2400 : 1800;
    wrap.innerHTML = `
      <p class="brief">Free play! No goals, no stars. Build the most efficient fan you can and beat your records.</p>
      <div class="stage-wrap"><canvas id="stage"></canvas></div>
      <div class="gauges" id="gauges"></div>
      <div class="controls" id="controls">
        <div class="size-row" id="sizes">${ownedSizes.map((d) =>
          `<button class="chip ${d === 40 ? 'selected' : ''}" data-d="${d}">${d} cm</button>`).join('')}</div>
        ${sliderHTML('speed', 'Speed', 200, maxRpm, 1000, 'RPM')}
        ${sliderHTML('pitch', 'Blade angle', 10, 40, 25, '°')}
        ${sliderHTML('blades', 'Blades', 3, 7, 5, '')}
      </div>
      <div class="records" id="records"></div>`;
    this.app.appendChild(wrap);

    const state = { diameterCm: 40, rpm: 1000, pitch: 25, blades: 5, angle: 0 };
    const canvas = $('#stage', wrap);
    const ctx = canvas.getContext('2d');
    const particles = new WindParticles();

    $('#sizes', wrap).addEventListener('click', (e) => {
      const chip = e.target.closest('[data-d]');
      if (!chip) return;
      state.diameterCm = +chip.dataset.d;
      for (const c of $$('#sizes .chip', wrap)) c.classList.toggle('selected', c === chip);
      this.audio.click();
    });
    for (const input of $$('input[type=range]', wrap)) {
      input.addEventListener('input', () => {
        if (input.dataset.k === 'speed') state.rpm = +input.value;
        if (input.dataset.k === 'pitch') state.pitch = +input.value;
        if (input.dataset.k === 'blades') state.blades = +input.value;
      });
    }

    const gaugeWrap = $('#gauges', wrap);
    gaugeWrap.innerHTML = ['Air m³/min', 'Power W', 'Noise dB', 'Efficiency'].map((g, i) =>
      `<div class="gauge"><div class="gauge-val" id="gv-${i}">0</div><div class="gauge-bar"><div id="gb-${i}"></div></div><div class="gauge-label">${g}</div></div>`).join('');

    function phys() {
      return fanPhysics({ motorRpm: state.rpm, diameterCm: state.diameterCm, blades: state.blades, pitchDeg: state.pitch });
    }

    function updateReadouts() {
      const p = phys();
      const eff = p.flowM3min / Math.max(0.1, p.powerW) * 1000; // m³/min per kW-ish
      setGauge(0, p.flowM3min, 8, p.flowM3min.toFixed(1));
      setGauge(1, p.powerW, 500, Math.round(p.powerW));
      setGauge(2, p.noiseDb, 70, Math.round(p.noiseDb));
      setGauge(3, eff, 60, eff.toFixed(1));
      const sv = $('#val-speed'); if (sv) sv.textContent = `${state.rpm}RPM`;
      const pv = $('#val-pitch'); if (pv) pv.textContent = `${state.pitch}°`;
      const bv = $('#val-blades'); if (bv) bv.textContent = state.blades;
      // records
      if (!state.bestFlow100 || (p.powerW <= 100 && p.flowM3min > state.bestFlow100)) {
        if (p.powerW <= 100) state.bestFlow100 = p.flowM3min;
      }
      if (!state.bestEff || eff > state.bestEff) state.bestEff = eff;
      $('#records', wrap).innerHTML =
        `<div class="record">🏆 Best air under 100 W: <b>${(state.bestFlow100 || 0).toFixed(2)} m³/min</b></div>
         <div class="record">⚡ Best efficiency: <b>${(state.bestEff || 0).toFixed(1)}</b></div>`;
    }

    function setGauge(i, value, max, text) {
      $(`#gv-${i}`, gaugeWrap).textContent = text;
      $(`#gb-${i}`, gaugeWrap).style.width = `${Math.min(100, (value / max) * 100)}%`;
    }

    // seed records from the save, persist on exit
    state.bestFlow100 = this.save.best.bestFlow100 || 0;
    state.bestEff = this.save.best.bestEff || 0;
    const saveRecords = () => {
      this.save.best.bestFlow100 = Math.max(this.save.best.bestFlow100 || 0, state.bestFlow100 || 0);
      this.save.best.bestEff = Math.max(this.save.best.bestEff || 0, state.bestEff || 0);
      this.persist();
    };

    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = rect.width * dpr;
      canvas.height = Math.min(320, rect.width * 0.78) * dpr;
      canvas.style.height = `${Math.min(320, rect.width * 0.78)}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);

    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const p = phys();
      state.angle += (p.outRpm / 60) * Math.PI * 2 * dt * 0.25;
      this.audio.setFan({ outRpm: p.outRpm, blades: state.blades, flowM3min: p.flowM3min, tipSpeed: p.tipSpeed });
      ctx.clearRect(0, 0, w, h);
      const geo = drawFan(ctx, w, h, {
        diameterCm: state.diameterCm, blades: state.blades, pitchDeg: state.pitch,
        angle: state.angle, gold: this.save.owned.includes('paint-gold'),
        placed: null, outRpm: p.outRpm,
      });
      particles.emit(geo.cx, geo.cy, geo.R, p.flowM3min, dt);
      particles.step(dt);
      particles.draw(ctx);
      updateReadouts();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
    this.screen = () => { saveRecords(); ro.disconnect(); this.audio.stopFan(); };
  }
}

// ------------------------------------------------------------ helpers -----

function sliderHTML(key, label, min, max, value, unit) {
  return `<label class="slider-row" data-k="${key}">
    <span class="slider-label">${label}: <b id="val-${key}">${value}${unit}</b></span>
    <input type="range" min="${min}" max="${max}" step="${key === 'speed' ? 10 : 1}"
      value="${value}" data-k="${key}" aria-label="${label}">
  </label>`;
}

function goalText(t) {
  const bits = [];
  if (t.flowMin != null) bits.push(`air ≥ ${t.flowMin} m³/min`);
  if (t.flowMax != null) bits.push(`air ≤ ${t.flowMax} m³/min`);
  if (t.powerMax != null) bits.push(`power ≤ ${t.powerMax} W`);
  if (t.noiseMax != null) bits.push(`noise ≤ ${t.noiseMax} dB`);
  if (t.outRpmMin != null) bits.push(`speed ≥ ${t.outRpmMin} RPM`);
  if (t.outRpmMax != null) bits.push(`speed ≤ ${t.outRpmMax} RPM`);
  return bits.join(' and ');
}

function ratioText(r) {
  if (Math.abs(r - 1) < 0.01) return '1:1';
  if (r < 1) return `1:${Math.round(1 / r)}`;
  return `${Math.round(r)}:1`;
}

function factTitle(key) {
  return {
    motor: 'Motors and RPM', blades: 'Blades are tiny wings', cage: 'Why cages matter',
    base: 'Stay stable', gearSmall: 'Small gear, big gear', gearBig: 'Big gear, small gear',
    idler: 'The sneaky idler', compound: 'Compound gears', direction: 'Flip, flop, flip',
    flowSpeed: 'Fan law #1', flowSize: 'Fan law #2', powerLaw: 'Fan law #3',
    tipSpeed: 'Tip speed', noise: 'Where fan noise comes from', pitch: 'Blade angle = pitch',
    efficiency: 'Efficiency', cfm: 'CFM vs cubic metres', windmill: 'Windmills are reverse fans',
  }[key] || 'Science';
}

function partEmoji(p) {
  return { base: '🗿', motor: '⚡', blades: '🌀', cage: '🛡' }[p] || '🔧';
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function confetti(root) {
  const colors = ['#d97757', '#d9a441', '#7d9b76', '#8a7ba8', '#b5654a', '#6e8ca0'];
  for (let i = 0; i < 36; i++) {
    const c = document.createElement('div');
    c.className = 'confetti-bit';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = `${Math.random() * 0.8}s`;
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    root.appendChild(c);
    setTimeout(() => c.remove(), 2600);
  }
}