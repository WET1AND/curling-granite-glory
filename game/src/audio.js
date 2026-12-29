// Procedural WebAudio sound engine: sliding rumble, broom brushing noise, granite
// collision clacks, UI clicks and end-scoring horn. Zero audio files or network loads.

export class SoundEngine {
  constructor(muted = false) {
    this.muted = muted;
    this.ctx = null;
    this.master = null;
    this.rumbleGain = null;
    this.rumbleFilter = null;
    this.sweepGain = null;
    this.noiseBuffer = null;
  }

  // Called on first real user gesture so browsers never block the AudioContext.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(ctx.destination);

      // 2 seconds of loopable white noise.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let seed = 1337;
      for (let i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        data[i] = (seed / 1073741823.5) - 1;
      }
      this.noiseBuffer = buf;

      // Continuous sliding rumble chain.
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = buf;
      rumbleSrc.loop = true;
      this.rumbleFilter = ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 170;
      this.rumbleGain = ctx.createGain();
      this.rumbleGain.gain.value = 0;
      rumbleSrc.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.master);
      rumbleSrc.start();

      // Continuous broom swish chain.
      const sweepSrc = ctx.createBufferSource();
      sweepSrc.buffer = buf;
      sweepSrc.loop = true;
      sweepSrc.playbackRate.value = 1.6;
      const sweepFilter = ctx.createBiquadFilter();
      sweepFilter.type = 'bandpass';
      sweepFilter.frequency.value = 1500;
      sweepFilter.Q.value = 0.9;
      this.sweepGain = ctx.createGain();
      this.sweepGain.gain.value = 0;
      sweepSrc.connect(sweepFilter).connect(this.sweepGain).connect(this.master);
      sweepSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  updateLoops(maxSlideSpeed, sweepingActive, fastForward = false) {
    if (!this.ctx || !this.rumbleGain || !this.sweepGain) return;
    const t = this.ctx.currentTime;
    const rumbleLevel = Math.min(0.5, (maxSlideSpeed / 5) * 0.4) * (fastForward ? 0.7 : 1);
    const sweepLevel = sweepingActive ? 0.11 + 0.05 * Math.sin(t * 46) : 0;
    this.rumbleGain.gain.setTargetAtTime(rumbleLevel, t, 0.06);
    this.rumbleFilter.frequency.setTargetAtTime(120 + maxSlideSpeed * 48, t, 0.08);
    this.sweepGain.gain.setTargetAtTime(sweepLevel, t, 0.04);
  }

  clack(intensity = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = Math.min(0.9, 0.15 + intensity * 0.14);

    // Granite knock body (two inharmonic resonant partials).
    for (const [freq, dur, amp] of [[1650, 0.07, 0.7], [2680, 0.045, 0.45], [540, 0.09, 0.5]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * (0.97 + intensity * 0.01), t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.82, t + dur);
      gain.gain.setValueAtTime(vol * amp, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // Sharp impact transient from filtered noise.
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.8, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(hp).connect(ng).connect(this.master);
    src.start(t, 0.3);
    src.stop(t + 0.06);
  }

  tone(freq, duration = 0.12, type = 'sine', volume = 0.2, delay = 0) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  uiClick() {
    this.tone(720, 0.06, 'sine', 0.14);
  }

  releaseWhoosh() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(1100, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.45);
  }

  endHorn(won = true) {
    const notes = won ? [392, 494, 587, 784] : [330, 294, 262];
    notes.forEach((f, i) => this.tone(f, 0.45, 'sawtooth', 0.08, i * 0.12));
  }
}
