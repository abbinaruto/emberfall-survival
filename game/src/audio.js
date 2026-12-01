// EMBERFALL — audio.js: every sound is synthesized with WebAudio, no files.
// Wind, fire crackle, chops, pickups, wolf howls, hurt thuds and a small
// day/night motif. Audio starts on the first key or click (browsers require a
// gesture); M mutes everything.
'use strict';

const AudioSys = {
  ctx: null,
  master: null,
  muted: false,
  windGain: null,
  fireGain: null,
  _windSrc: null,
  _fireTimer: null,

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this._startWind();
      this._startFire();
    } catch (e) { /* audio unavailable: the game plays silent */ }
  },

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  },

  _noiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },

  _startWind() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(3);
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 320;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.05;
    src.connect(filt); filt.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
    this._windSrc = src;
  },

  // Fire crackle: a slow random popper, louder near a campfire.
  _startFire() {
    this.fireGain = this.ctx.createGain();
    this.fireGain.gain.value = 0;
    this.fireGain.connect(this.master);
    const pop = () => {
      if (!this.ctx) return;
      if (this.fireGain.gain.value > 0.01 && Math.random() < 0.7) {
        const t = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(900 + Math.random() * 1600, t);
        o.frequency.exponentialRampToValueAtTime(120, t + 0.05);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.12 * this.fireGain.gain.value * 4, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        o.connect(g); g.connect(this.fireGain);
        o.start(t); o.stop(t + 0.08);
      }
      this._fireTimer = setTimeout(pop, 60 + Math.random() * 160);
    };
    pop();
  },

  setWind(level) { if (this.windGain) this.windGain.gain.setTargetAtTime(0.03 + level * 0.09, this.ctx.currentTime, 0.5); },
  setFire(level) { if (this.fireGain) this.fireGain.gain.setTargetAtTime(level * 0.5, this.ctx.currentTime, 0.4); },

  // One-shot tone: (freq, dur, type, vol, slideTo?)
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  // One-shot filtered noise burst (chops, hits, footsteps).
  noise(dur, vol, freq) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(dur + 0.05);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.frequency.value = freq || 800; filt.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  },

  // Named game sounds.
  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'chop':   this.noise(0.09, 0.35, 500); this.tone(140, 0.08, 'triangle', 0.18); break;
      case 'pickup': this.tone(660, 0.09, 'sine', 0.2); setTimeout(() => this.tone(880, 0.12, 'sine', 0.2), 70); break;
      case 'craft':  this.tone(520, 0.1, 'triangle', 0.22); setTimeout(() => this.tone(780, 0.14, 'triangle', 0.22), 90); break;
      case 'build':  this.noise(0.16, 0.3, 300); this.tone(180, 0.16, 'triangle', 0.22, 90); break;
      case 'eat':    this.tone(300, 0.1, 'sine', 0.2, 420); setTimeout(() => this.tone(340, 0.1, 'sine', 0.18, 460), 110); break;
      case 'hurt':   this.tone(160, 0.22, 'sawtooth', 0.28, 70); this.noise(0.15, 0.3, 200); break;
      case 'swing':  this.noise(0.12, 0.2, 1400); break;
      case 'wolfHit':this.tone(220, 0.12, 'square', 0.2, 110); break;
      case 'quest':  this.tone(523, 0.12, 'sine', 0.22); setTimeout(() => this.tone(659, 0.12, 'sine', 0.22), 110); setTimeout(() => this.tone(784, 0.2, 'sine', 0.24), 220); break;
      case 'dawn':   this.tone(392, 0.3, 'sine', 0.18); setTimeout(() => this.tone(523, 0.3, 'sine', 0.18), 200); setTimeout(() => this.tone(659, 0.4, 'sine', 0.2), 400); break;
      case 'dusk':   this.tone(330, 0.35, 'sine', 0.18, 220); break;
      case 'win':    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.22), i * 160)); break;
      case 'lose':   [330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 'sine', 0.2), i * 220)); break;
      case 'howl': {
        // A rising wolf howl: sine sliding up, trembling down.
        const t = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(420, t);
        o.frequency.linearRampToValueAtTime(780, t + 0.7);
        o.frequency.linearRampToValueAtTime(620, t + 1.4);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.25);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
        o.connect(g); g.connect(this.master);
        o.start(t); o.stop(t + 1.55);
        break;
      }
      case 'click': this.tone(700, 0.05, 'square', 0.12); break;
      case 'error': this.tone(180, 0.15, 'square', 0.15, 120); break;
      default: break;
    }
  },
};

if (typeof module !== 'undefined') module.exports = { AudioSys };
