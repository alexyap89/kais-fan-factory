// Kai's Fan Factory — WebAudio synth. No audio files; everything is generated.
// Motor hum pitch tracks blade-pass frequency (rpm/60 * blades), whoosh
// volume tracks air flow, plus small UI blips. Must be unlocked by a user
// gesture (call ensure() from a pointerdown handler).

export class FanAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.7;
    this._fan = null; // last setFan state, replayed on ensure()
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this._build();
    if (this._fan) this.setFan(this._fan);
  }

  _build() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.master.connect(c.destination);

    // Motor hum: sawtooth (blade-pass tone) + low sub sine, through a lowpass.
    this.humOsc = c.createOscillator();
    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.value = 60;
    this.subOsc = c.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 50;
    this.humFilter = c.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 420;
    this.humGain = c.createGain();
    this.humGain.gain.value = 0;
    this.humOsc.connect(this.humFilter);
    this.subOsc.connect(this.humFilter);
    this.humFilter.connect(this.humGain);
    this.humGain.connect(this.master);
    this.humOsc.start();
    this.subOsc.start();

    // Wind whoosh: looped white noise through a bandpass.
    const len = 2 * c.sampleRate;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseSrc = c.createBufferSource();
    this.noiseSrc.buffer = buf;
    this.noiseSrc.loop = true;
    this.whooshFilter = c.createBiquadFilter();
    this.whooshFilter.type = 'bandpass';
    this.whooshFilter.frequency.value = 500;
    this.whooshFilter.Q.value = 0.8;
    this.whooshGain = c.createGain();
    this.whooshGain.gain.value = 0;
    this.noiseSrc.connect(this.whooshFilter);
    this.whooshFilter.connect(this.whooshGain);
    this.whooshGain.connect(this.master);
    this.noiseSrc.start();
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) {
      this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
  }

  setVolume(v) {
    this.volume = v;
    if (this.master && this.enabled) {
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }
  }

  // state: { outRpm, blades, flowM3min, tipSpeed }
  setFan(state) {
    this._fan = state;
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const passFreq = Math.min(600, Math.max(24, (state.outRpm / 60) * state.blades));
    this.humOsc.frequency.setTargetAtTime(passFreq, t, 0.1);
    this.subOsc.frequency.setTargetAtTime(Math.max(24, passFreq / 2), t, 0.1);
    this.humGain.gain.setTargetAtTime(Math.min(0.1, (state.outRpm / 1800) * 0.1), t, 0.15);
    const wg = Math.min(0.3, (state.flowM3min / 5) * 0.3);
    this.whooshGain.gain.setTargetAtTime(wg, t, 0.2);
    this.whooshFilter.frequency.setTargetAtTime(300 + state.tipSpeed * 20, t, 0.2);
  }

  stopFan() {
    this._fan = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.humGain.gain.setTargetAtTime(0, t, 0.1);
    this.whooshGain.gain.setTargetAtTime(0, t, 0.15);
  }

  _blip(freq, dur, type = 'sine', gain = 0.15, when = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  click() { this._blip(880, 0.05, 'sine', 0.08); }
  place() { this._blip(520, 0.09, 'triangle', 0.14); }
  coin() { this._blip(1320, 0.07, 'square', 0.06); this._blip(1760, 0.09, 'square', 0.06, 0.07); }
  error() { this._blip(150, 0.22, 'square', 0.1); }
  success() {
    this._blip(523, 0.12, 'triangle', 0.14);
    this._blip(659, 0.12, 'triangle', 0.14, 0.11);
    this._blip(784, 0.2, 'triangle', 0.16, 0.22);
  }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this._blip(f, 0.16, 'triangle', 0.15, i * 0.12));
  }
}