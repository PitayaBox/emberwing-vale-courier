// Synthesised sound: engine hum, wind, gate chimes and mail-drop whistles.
// WebAudio only, created after the first user gesture; M toggles mute.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === "undefined") return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = "square";
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buffer;
    this.wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.wind.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.wind.start();
  }

  update(throttle, speed, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? 52 + throttle * 96 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(this.muted || !running ? 0 : 0.05 + throttle * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(this.muted || !running ? 0 : Math.min(0.16, speed / 620), t, 0.15);
  }

  tone(freq, dur, type = "sine", gain = 0.22, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  gate(combo) {
    const base = 523 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.34, "sine", 0.24);
    this.tone(base * 1.5, 0.42, "sine", 0.2, null, 0.09);
    this.tone(base * 2, 0.5, "triangle", 0.14, null, 0.18);
  }

  delivered() {
    this.tone(784, 0.22, "triangle", 0.22);
    this.tone(1047, 0.4, "triangle", 0.22, null, 0.14);
  }

  drop() { this.tone(1400, 0.7, "sine", 0.1, 420); }
  thud() { this.tone(72, 0.4, "sine", 0.4, 38); }
  crash() {
    this.tone(120, 0.9, "sawtooth", 0.32, 30);
    this.tone(58, 1.1, "sine", 0.42, 26);
  }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.55, "triangle", 0.22, null, i * 0.16));
  }
}
