/**
 * 純代碼 Web Audio API 動態音效合成器
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  public muted = false;
  public unlocked = false;

  // 海浪與颱風白噪音節點
  private oceanNoiseSrc: AudioBufferSourceNode | null = null;
  private oceanLfo: OscillatorNode | null = null;
  private oceanGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanLfoGain: GainNode | null = null;

  // 直升機旋翼音效節點
  private heliActive = false;
  private heliGain: GainNode | null = null;
  private heliOsc: OscillatorNode | null = null;
  private heliLfo: OscillatorNode | null = null;

  private lastSirenTime = 0;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.setupOceanNoise();
    this.setupHeliLoop();
    this.unlocked = true;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  private setupOceanNoise(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.4;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;

    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = "lowpass";
    this.oceanFilter.frequency.value = 320;
    this.oceanFilter.Q.value = 0.8;

    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0.14;

    const lfo = this.ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.18;
    this.oceanLfoGain = this.ctx.createGain();
    this.oceanLfoGain.gain.value = 125;

    lfo.connect(this.oceanLfoGain);
    this.oceanLfoGain.connect(this.oceanFilter.frequency);

    noiseSrc.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.masterGain);

    noiseSrc.start();
    lfo.start();
    this.oceanNoiseSrc = noiseSrc;
    this.oceanLfo = lfo;
  }

  public setStormMode(isStorm: boolean): void {
    if (!this.unlocked || !this.ctx || !this.oceanFilter || !this.oceanLfoGain || !this.oceanGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (isStorm) {
      this.oceanFilter.frequency.setTargetAtTime(860, now, 0.8);
      this.oceanLfoGain.gain.setTargetAtTime(340, now, 0.8);
      this.oceanGain.gain.setTargetAtTime(0.28, now, 0.8);
    } else {
      this.oceanFilter.frequency.setTargetAtTime(320, now, 1.0);
      this.oceanLfoGain.gain.setTargetAtTime(125, now, 1.0);
      this.oceanGain.gain.setTargetAtTime(0.14, now, 1.0);
    }
  }

  private setupHeliLoop(): void {
    if (!this.ctx || !this.masterGain) return;
    this.heliOsc = this.ctx.createOscillator();
    this.heliOsc.type = "triangle";
    this.heliOsc.frequency.value = 65;

    const chopFilter = this.ctx.createBiquadFilter();
    chopFilter.type = "lowpass";
    chopFilter.frequency.value = 260;

    const pulseGain = this.ctx.createGain();
    pulseGain.gain.value = 0.5;

    this.heliLfo = this.ctx.createOscillator();
    this.heliLfo.type = "sine";
    this.heliLfo.frequency.value = 14;

    const lfoAmp = this.ctx.createGain();
    lfoAmp.gain.value = 0.45;
    this.heliLfo.connect(lfoAmp);
    lfoAmp.connect(pulseGain.gain);

    this.heliGain = this.ctx.createGain();
    this.heliGain.gain.value = 0;

    this.heliOsc.connect(chopFilter);
    chopFilter.connect(pulseGain);
    pulseGain.connect(this.heliGain);
    this.heliGain.connect(this.masterGain);

    this.heliOsc.start();
    this.heliLfo.start();
  }

  public setHeliSound(active: boolean): void {
    if (!this.unlocked || !this.ctx || !this.heliGain) return;
    if (this.heliActive === active) return;
    this.heliActive = active;
    const now = this.ctx.currentTime;
    this.heliGain.gain.setTargetAtTime(active ? 0.16 : 0, now, 0.25);
  }

  public playSiren(duration = 2.5): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSirenTime < 2.2) return;
    this.lastSirenTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.08);

    const steps = 6;
    const stepDur = duration / steps;
    for (let i = 0; i < steps; i++) {
      const targetFreq = i % 2 === 0 ? 920 : 650;
      osc.frequency.linearRampToValueAtTime(targetFreq, now + (i + 1) * stepDur);
    }

    gain.gain.setValueAtTime(0.11, now + duration - 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  public playArrestBeep(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [1150, 1560].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      const t = now + idx * 0.085;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  public playUpgrade(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + idx * 0.065;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playCash(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [987.77, 1318.51].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + idx * 0.07;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playWarning(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.3].forEach((offset) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(160, now + offset);
      osc.frequency.linearRampToValueAtTime(125, now + offset + 0.22);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 450;

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.14, now + offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.26);
    });
  }

  public dispose(): void {
    try {
      this.oceanNoiseSrc?.stop();
      this.oceanLfo?.stop();
      this.heliOsc?.stop();
      this.heliLfo?.stop();
      if (this.ctx && this.ctx.state !== "closed") {
        void this.ctx.close();
      }
    } catch {
      // ignore audio teardown errors
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
