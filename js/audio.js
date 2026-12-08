(function (global) {
  'use strict';

  const STORAGE_MUTE_KEY = 'hyper_pong_muted_v1';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.muted = this._loadMutePreference();
    }

    _loadMutePreference() {
      try {
        return localStorage.getItem(STORAGE_MUTE_KEY) === 'true';
      } catch (_err) {
        return false;
      }
    }

    _saveMutePreference() {
      try {
        localStorage.setItem(STORAGE_MUTE_KEY, String(this.muted));
      } catch (_err) {
        // Ignore storage errors
      }
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.42;
        this.masterGain.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this._saveMutePreference();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    _connectPanned(node, pan) {
      if (!this.ctx || !this.masterGain) return;
      const clampedPan = Math.max(-0.9, Math.min(0.9, pan || 0));
      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = clampedPan;
        node.connect(panner);
        panner.connect(this.masterGain);
      } else {
        node.connect(this.masterGain);
      }
    }

    _tone({
      type = 'sine',
      freqStart = 440,
      freqEnd = 440,
      duration = 0.12,
      gain = 0.25,
      pan = 0,
      delay = 0,
    }) {
      if (this.muted || !this.unlock() || !this.ctx) return;

      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(amp);
      this._connectPanned(amp, pan);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playPaddleHit(pan = 0, speedRatio = 1, isSmash = false) {
      if (this.muted || !this.unlock()) return;
      const boost = Math.min(2.2, Math.max(0.8, speedRatio));
      const baseFreq = 290 + (boost - 1) * 210;

      // Crisp synth ping
      this._tone({
        type: 'triangle',
        freqStart: baseFreq * 1.45,
        freqEnd: baseFreq * 0.78,
        duration: 0.095,
        gain: isSmash ? 0.42 : 0.3,
        pan,
      });

      // Harmonic snap
      this._tone({
        type: 'sine',
        freqStart: baseFreq * 2.2,
        freqEnd: baseFreq * 1.1,
        duration: 0.06,
        gain: isSmash ? 0.24 : 0.14,
        pan,
      });

      if (isSmash) {
        // Sub-bass impact thump
        this._tone({
          type: 'sine',
          freqStart: 165,
          freqEnd: 46,
          duration: 0.18,
          gain: 0.45,
          pan,
        });
      }
    }

    playWallHit(pan = 0, speedRatio = 1) {
      if (this.muted || !this.unlock()) return;
      const f = 190 + (speedRatio - 1) * 70;
      this._tone({
        type: 'sine',
        freqStart: f * 1.25,
        freqEnd: f * 0.65,
        duration: 0.075,
        gain: 0.18,
        pan,
      });
    }

    playDash(pan = 0) {
      if (this.muted || !this.unlock()) return;
      this._tone({
        type: 'sawtooth',
        freqStart: 240,
        freqEnd: 680,
        duration: 0.12,
        gain: 0.16,
        pan,
      });
    }

    playServe() {
      if (this.muted || !this.unlock()) return;
      this._tone({
        type: 'sine',
        freqStart: 360,
        freqEnd: 720,
        duration: 0.12,
        gain: 0.18,
        pan: 0,
      });
    }

    playPowerup(isNegative = false) {
      if (this.muted || !this.unlock()) return;
      const notes = isNegative ? [520, 390, 290] : [523.25, 659.25, 880];
      notes.forEach((freq, idx) => {
        this._tone({
          type: 'triangle',
          freqStart: freq,
          freqEnd: freq * 1.04,
          duration: 0.12,
          gain: 0.2,
          delay: idx * 0.045,
        });
      });
    }

    playScore(scoredByLeft = true) {
      if (this.muted || !this.unlock()) return;
      const pan = scoredByLeft ? 0.55 : -0.55;
      // Bass impact
      this._tone({
        type: 'sine',
        freqStart: 130,
        freqEnd: 38,
        duration: 0.34,
        gain: 0.45,
        pan,
      });

      const chord = scoredByLeft ? [440, 554.37, 659.25] : [392, 466.16, 587.33];
      chord.forEach((freq, i) => {
        this._tone({
          type: 'triangle',
          freqStart: freq,
          freqEnd: freq,
          duration: 0.24,
          gain: 0.18,
          pan: 0,
          delay: 0.05 + i * 0.055,
        });
      });
    }

    playVictory(playerOneWon = true) {
      if (this.muted || !this.unlock()) return;
      const fanfare = playerOneWon
        ? [523.25, 659.25, 783.99, 1046.5]
        : [440, 523.25, 659.25, 880];

      fanfare.forEach((freq, idx) => {
        this._tone({
          type: 'triangle',
          freqStart: freq,
          freqEnd: freq * 1.01,
          duration: idx === fanfare.length - 1 ? 0.45 : 0.18,
          gain: 0.26,
          delay: idx * 0.09,
        });
      });
    }
  }

  global.PongApp = global.PongApp || {};
  global.PongApp.SoundEngine = SoundEngine;
})(window);
