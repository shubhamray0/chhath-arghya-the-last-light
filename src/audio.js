// Fully synthesised soundscape (Web Audio API). No audio files are downloaded.
// Layers: brown-noise river, filtered wind, distant temple bells, offering
// chimes, water pour/splash and a conch-like swell for the finale.

import { rand } from './utils.js';

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
const BELL_PARTIALS = [0.5, 1.0, 1.183, 1.506, 2.0, 2.514, 3.011];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.started = false;
    this.volume = 0.6;
    this.bellTimer = 6;
    this.riverGain = null;
    this.windGain = null;
    this.noiseBuffer = null;
    this.whiteBuffer = null;
    this._lastChime = 0;
  }

  async start() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.started = true;
      const ctx = this.ctx;

      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      // A gentle low-pass on the whole mix keeps the soundscape soft and warm.
      const shelf = ctx.createBiquadFilter();
      shelf.type = 'lowpass';
      shelf.frequency.value = 9000;
      shelf.Q.value = 0.4;
      this.master.connect(shelf);
      shelf.connect(ctx.destination);

      this.noiseBuffer = this._makeNoise(5.0, 'brown');
      this.whiteBuffer = this._makeNoise(4.0, 'white');

      // ----- River: slow brown-noise bed -----
      const river = ctx.createBufferSource();
      river.buffer = this.noiseBuffer;
      river.loop = true;
      const riverLP = ctx.createBiquadFilter();
      riverLP.type = 'lowpass';
      riverLP.frequency.value = 520;
      riverLP.Q.value = 0.5;
      const riverHP = ctx.createBiquadFilter();
      riverHP.type = 'highpass';
      riverHP.frequency.value = 70;
      this.riverGain = ctx.createGain();
      this.riverGain.gain.value = 0.34;
      river.connect(riverLP);
      riverLP.connect(riverHP);
      riverHP.connect(this.riverGain);
      this.riverGain.connect(this.master);
      river.start();

      // River lapping: band-passed noise with a slow swell.
      const lap = ctx.createBufferSource();
      lap.buffer = this.whiteBuffer;
      lap.loop = true;
      const lapBP = ctx.createBiquadFilter();
      lapBP.type = 'bandpass';
      lapBP.frequency.value = 1250;
      lapBP.Q.value = 0.9;
      const lapGain = ctx.createGain();
      lapGain.gain.value = 0.035;
      lap.connect(lapBP);
      lapBP.connect(lapGain);
      lapGain.connect(this.master);
      lap.start();
      const lapLfo = ctx.createOscillator();
      lapLfo.frequency.value = 0.17;
      const lapDepth = ctx.createGain();
      lapDepth.gain.value = 0.022;
      lapLfo.connect(lapDepth);
      lapDepth.connect(lapGain.gain);
      lapLfo.start();

      // ----- Dusk wind -----
      const wind = ctx.createBufferSource();
      wind.buffer = this.whiteBuffer;
      wind.loop = true;
      wind.playbackRate.value = 0.83;
      const windBP = ctx.createBiquadFilter();
      windBP.type = 'bandpass';
      windBP.frequency.value = 520;
      windBP.Q.value = 0.7;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.055;
      wind.connect(windBP);
      windBP.connect(this.windGain);
      this.windGain.connect(this.master);
      wind.start();
      const windLfo = ctx.createOscillator();
      windLfo.frequency.value = 0.07;
      const windLfoGain = ctx.createGain();
      windLfoGain.gain.value = 190;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windBP.frequency);
      windLfo.start();
      const windAmp = ctx.createOscillator();
      windAmp.frequency.value = 0.09;
      const windAmpGain = ctx.createGain();
      windAmpGain.gain.value = 0.025;
      windAmp.connect(windAmpGain);
      windAmpGain.connect(this.windGain.gain);
      windAmp.start();

      if (ctx.state === 'suspended') await ctx.resume();
      this.bellTimer = 5.5;
    } catch (err) {
      // Audio is nice-to-have; the game stays fully playable without it.
      console.warn('Audio unavailable:', err);
      this.ctx = null;
      this.started = false;
    }
  }

  _makeNoise(seconds, color) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (color === 'brown') {
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
    } else {
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * 0.6;
    }
    return buffer;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(enabled ? this.volume : 0, t, 0.08);
    if (enabled && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  _tone({ freq, type = 'sine', gain = 0.1, attack = 0.01, hold = 0, decay = 1.0, delay = 0, slideTo = null, pan = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + attack + hold + decay);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.setValueAtTime(Math.max(0.0002, gain), t0 + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + decay);
    osc.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.master);
    } else {
      g.connect(this.master);
    }
    osc.start(t0);
    osc.stop(t0 + attack + hold + decay + 0.08);
  }

  // Soft brass-bell collection chime; each offering gets its own note.
  chime(index = 0) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (now - this._lastChime < 0.035) return;
    this._lastChime = now;
    const f = PENTATONIC[index % PENTATONIC.length];
    this._tone({ freq: f, type: 'sine', gain: 0.16, attack: 0.006, decay: 1.5, pan: -0.15 });
    this._tone({ freq: f * 2, type: 'sine', gain: 0.06, attack: 0.004, decay: 0.9, delay: 0.01, pan: 0.2 });
    this._tone({ freq: f * 2.76, type: 'sine', gain: 0.025, attack: 0.004, decay: 0.55, delay: 0.015 });
    this._tone({ freq: f * 0.5, type: 'triangle', gain: 0.05, attack: 0.01, decay: 1.2 });
  }

  // Tiny bright cue when the closing ring enters the golden zone.
  goldenCue() {
    if (!this.ctx || !this.enabled) return;
    this._tone({ freq: 1568, type: 'sine', gain: 0.05, attack: 0.004, decay: 0.3, pan: -0.1 });
    this._tone({ freq: 2093, type: 'sine', gain: 0.028, attack: 0.004, decay: 0.22, delay: 0.02, pan: 0.15 });
  }

  // Distant temple bell with inharmonic partials.
  bell(volume = 0.2, fundamental = 174.6) {
    if (!this.ctx || !this.enabled) return;
    const ratios = BELL_PARTIALS;
    ratios.forEach((r, i) => {
      const g = volume * (i === 1 ? 0.55 : 0.28 / (1 + i * 0.35));
      const decay = 3.2 / (1 + i * 0.35);
      this._tone({ freq: fundamental * r, type: 'sine', gain: g, attack: 0.008, decay, pan: (i % 2 ? 1 : -1) * 0.25 });
    });
  }

  // Air rushing through the bamboo soop as the water is gathered.
  gather(seconds = 3.0) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(420, t0);
    bp.frequency.linearRampToValueAtTime(1150, t0 + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.25);
    g.gain.linearRampToValueAtTime(0.085, t0 + seconds * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + seconds + 0.25);
  }

  // Water leaving the soop in an arc.
  pour() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(1700, t0);
    bp.frequency.exponentialRampToValueAtTime(520, t0 + 1.0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + 1.25);
  }

  // Water meeting the river.
  splash(volume = 1.0) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.0;
    bp.frequency.setValueAtTime(2100, t0);
    bp.frequency.exponentialRampToValueAtTime(380, t0 + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16 * volume, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + 0.8);
    this._tone({ freq: 96, type: 'sine', gain: 0.12 * volume, attack: 0.02, decay: 0.3, slideTo: 62 });
  }

  // A conch-like ceremonial swell and a rising run of bells for the finale.
  conch() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.085, t0 + 0.55);
    g.gain.setValueAtTime(0.085, t0 + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.0);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, t0);
    lp.frequency.linearRampToValueAtTime(1150, t0 + 0.9);
    lp.frequency.linearRampToValueAtTime(760, t0 + 2.8);
    lp.Q.value = 1.2;
    g.connect(lp);
    lp.connect(this.master);

    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2;
    const vibGain = ctx.createGain();
    vibGain.gain.value = 2.4;
    vib.connect(vibGain);
    vib.start(t0);

    for (const [f, type, gain] of [
      [233.08, 'sawtooth', 0.34],
      [234.1, 'sawtooth', 0.25],
      [349.23, 'triangle', 0.28],
      [466.16, 'triangle', 0.1],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f * 0.985, t0);
      osc.frequency.linearRampToValueAtTime(f, t0 + 0.5);
      const og = ctx.createGain();
      og.gain.value = gain;
      vibGain.connect(osc.frequency);
      osc.connect(og);
      og.connect(g);
      osc.start(t0);
      osc.stop(t0 + 3.1);
    }
    vib.stop(t0 + 3.1);

    PENTATONIC.forEach((f, i) => {
      this._tone({ freq: f, type: 'sine', gain: 0.11, attack: 0.01, decay: 2.0, delay: 0.9 + i * 0.14, pan: (i % 2 ? 1 : -1) * 0.3 });
    });
  }

  // Called every frame; schedules an occasional far temple bell.
  update(dt, phase) {
    if (!this.ctx || !this.enabled) return;
    this.bellTimer -= dt;
    if (this.bellTimer <= 0) {
      this.bellTimer = phase === 'arghya' ? 8 + rand(Math.random, 0, 5) : 11 + rand(Math.random, 0, 8);
      this.bell(0.085, 155 + Math.random() * 22);
    }
  }
}
