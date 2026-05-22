import { getAllAudioBlobs, saveAudioBlob } from "./audio-store.js";

/* ============================================================
   audio-engine.js — Web Audio engine for Looper
   - Procedural synth voices (no external samples needed)
   - Pattern-based clips (BPM-independent)
   - Look-ahead scheduler for sample-accurate timing
   - Per-track gain/mute/solo, master, metronome
   - Offline waveform pre-render for clip thumbnails
   ============================================================ */

(function () {
  // ---- Note helpers ----
  const NOTE_RE = /^([A-G])([b#]?)(-?\d)$/;
  const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteToFreq(name) {
    if (typeof name === "number") return name;
    const m = NOTE_RE.exec(name);
    if (!m) return 440;
    let n = NAMES[m[1]];
    if (m[2] === "#") n += 1;
    if (m[2] === "b") n -= 1;
    const midi = 12 + n + parseInt(m[3], 10) * 12;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // ---- Synth voices ----
  // Each voice creates oscillators/buffers that play at `when` and self-clean.
  function makeNoiseBuffer(ctx, dur = 1) {
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, Math.ceil(sr * dur), sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function voiceKick(ctx, dest, when, opts = {}) {
    const v = opts.vel ?? 1;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(140, when);
    o.frequency.exponentialRampToValueAtTime(38, when + 0.14);
    g.gain.setValueAtTime(0.001, when);
    g.gain.exponentialRampToValueAtTime(1.0 * v, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.32);
    o.connect(g).connect(dest);
    o.start(when); o.stop(when + 0.36);

    const c = ctx.createOscillator();
    const cg = ctx.createGain();
    c.type = "square"; c.frequency.value = 700;
    cg.gain.setValueAtTime(0.35 * v, when);
    cg.gain.exponentialRampToValueAtTime(0.001, when + 0.018);
    c.connect(cg).connect(dest);
    c.start(when); c.stop(when + 0.022);
  }

  function voiceSnare(ctx, dest, when, opts = {}) {
    const v = opts.vel ?? 1;
    const noise = ctx.createBufferSource();
    noise.buffer = ctx._noiseBuffer || (ctx._noiseBuffer = makeNoiseBuffer(ctx, 1));
    const ng = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 1500;
    ng.gain.setValueAtTime(0.7 * v, when);
    ng.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
    noise.connect(hp).connect(ng).connect(dest);
    noise.start(when); noise.stop(when + 0.22);

    const t = ctx.createOscillator();
    const tg = ctx.createGain();
    t.type = "triangle"; t.frequency.value = 220;
    tg.gain.setValueAtTime(0.001, when);
    tg.gain.exponentialRampToValueAtTime(0.5 * v, when + 0.003);
    tg.gain.exponentialRampToValueAtTime(0.001, when + 0.15);
    t.connect(tg).connect(dest);
    t.start(when); t.stop(when + 0.17);
  }

  function voiceHat(ctx, dest, when, opts = {}) {
    const v = opts.vel ?? 1;
    const open = opts.open ?? false;
    const noise = ctx.createBufferSource();
    noise.buffer = ctx._noiseBuffer || (ctx._noiseBuffer = makeNoiseBuffer(ctx, 1));
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 7000;
    const g = ctx.createGain();
    const dur = open ? 0.22 : 0.045;
    g.gain.setValueAtTime(0.35 * v, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    noise.connect(hp).connect(g).connect(dest);
    noise.start(when); noise.stop(when + dur + 0.02);
  }

  function voiceClave(ctx, dest, when, opts = {}) {
    const v = opts.vel ?? 1;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine"; o.frequency.value = opts.freq || 2500;
    g.gain.setValueAtTime(0.5 * v, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
    o.connect(g).connect(dest);
    o.start(when); o.stop(when + 0.06);
  }

  function voiceBass(ctx, dest, when, opts) {
    const v = opts.vel ?? 1;
    const dur = opts.dur || 0.3;
    const f = noteToFreq(opts.note || "C2");
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = f;
    o2.type = "square"; o2.frequency.value = f * 0.5;
    lp.type = "lowpass"; lp.frequency.value = 600 + 1400 * v; lp.Q.value = 4;
    g.gain.setValueAtTime(0.001, when);
    g.gain.exponentialRampToValueAtTime(0.45 * v, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.3 * v, when + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(dest);
    o.start(when); o2.start(when); o.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  }

  function voicePluck(ctx, dest, when, opts) {
    const v = opts.vel ?? 1;
    const dur = opts.dur || 0.3;
    const f = noteToFreq(opts.note || "C4");
    const o = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = f;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(3500, when);
    lp.frequency.exponentialRampToValueAtTime(500, when + dur * 0.9);
    lp.Q.value = 2;
    g.gain.setValueAtTime(0.001, when);
    g.gain.exponentialRampToValueAtTime(0.32 * v, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o.connect(lp).connect(g).connect(dest);
    o.start(when); o.stop(when + dur + 0.05);
  }

  function voicePad(ctx, dest, when, opts) {
    const v = opts.vel ?? 0.5;
    const dur = opts.dur || 2;
    const f = noteToFreq(opts.note || "C3");
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = "sawtooth"; o1.frequency.value = f;
    o2.type = "sawtooth"; o2.frequency.value = f * 1.003;
    lp.type = "lowpass"; lp.frequency.value = 1400; lp.Q.value = 1;
    g.gain.setValueAtTime(0.001, when);
    g.gain.linearRampToValueAtTime(0.15 * v, when + Math.min(0.4, dur * 0.3));
    g.gain.setValueAtTime(0.15 * v, when + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o1.connect(lp); o2.connect(lp); lp.connect(g).connect(dest);
    o1.start(when); o2.start(when); o1.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  }

  function voiceLead(ctx, dest, when, opts) {
    const v = opts.vel ?? 1;
    const dur = opts.dur || 0.3;
    const f = noteToFreq(opts.note || "C5");
    const o = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();
    o.type = "square"; o.frequency.value = f;
    lfo.frequency.value = 6; lfoGain.gain.value = 3;
    lfo.connect(lfoGain).connect(o.frequency);
    g.gain.setValueAtTime(0.001, when);
    g.gain.exponentialRampToValueAtTime(0.22 * v, when + 0.01);
    g.gain.setValueAtTime(0.22 * v, when + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o.connect(g).connect(dest);
    o.start(when); lfo.start(when); o.stop(when + dur + 0.05); lfo.stop(when + dur + 0.05);
  }

  const VOICES = {
    k: voiceKick, s: voiceSnare, h: voiceHat,
    oh: (c, d, w, o) => voiceHat(c, d, w, { ...o, open: true }),
    c: voiceClave,
    bass: voiceBass, pluck: voicePluck, pad: voicePad, lead: voiceLead,
  };

  // ---- Sample library (pattern = array of {b, i, n?, d?, v?}) ----
  // b: beat offset; i: instrument; n: note (pitched); d: duration in beats; v: velocity
  const SAMPLES = {
    "drums-four": {
      name: "Four-Floor", category: "drums", length: 4,
      pattern: [
        { b: 0, i: "k" }, { b: 1, i: "k" }, { b: 2, i: "k" }, { b: 3, i: "k" },
        { b: 0.5, i: "h", v: 0.4 }, { b: 1.5, i: "h", v: 0.4 },
        { b: 2.5, i: "h", v: 0.4 }, { b: 3.5, i: "h", v: 0.4 },
      ],
    },
    "drums-basic": {
      name: "Basic Beat", category: "drums", length: 4,
      pattern: [
        { b: 0, i: "k" }, { b: 1, i: "s" }, { b: 2, i: "k" }, { b: 2.75, i: "k", v: 0.7 }, { b: 3, i: "s" },
        { b: 0, i: "h", v: 0.5 }, { b: 0.5, i: "h", v: 0.35 }, { b: 1, i: "h", v: 0.5 }, { b: 1.5, i: "h", v: 0.35 },
        { b: 2, i: "h", v: 0.5 }, { b: 2.5, i: "h", v: 0.35 }, { b: 3, i: "h", v: 0.5 }, { b: 3.5, i: "h", v: 0.35 },
      ],
    },
    "drums-break": {
      name: "Breakbeat", category: "drums", length: 4,
      pattern: [
        { b: 0, i: "k" }, { b: 0.75, i: "k", v: 0.7 }, { b: 1, i: "s" },
        { b: 1.5, i: "k", v: 0.7 }, { b: 2.25, i: "k" }, { b: 2.5, i: "s", v: 0.5 },
        { b: 3, i: "s" }, { b: 3.5, i: "k", v: 0.7 },
        { b: 0.5, i: "h", v: 0.4 }, { b: 1.5, i: "h", v: 0.4 },
        { b: 2, i: "oh", v: 0.35 }, { b: 3.5, i: "h", v: 0.4 },
      ],
    },
    "hats-roll": {
      name: "Hat Roll", category: "drums", length: 4,
      pattern: Array.from({ length: 16 }, (_, i) => ({ b: i * 0.25, i: "h", v: 0.35 + (i % 2 === 0 ? 0.15 : 0) })),
    },
    "perc-clave": {
      name: "Clave", category: "drums", length: 4,
      pattern: [
        { b: 0, i: "c" }, { b: 0.75, i: "c", v: 0.7 },
        { b: 1.5, i: "c" }, { b: 2.5, i: "c" }, { b: 3, i: "c", v: 0.7 },
      ],
    },
    "bass-root": {
      name: "Bass — Cm", category: "bass", length: 4,
      pattern: [
        { b: 0, i: "bass", n: "C2", d: 0.4, v: 1 },
        { b: 1.5, i: "bass", n: "C2", d: 0.25, v: 0.7 },
        { b: 2, i: "bass", n: "Eb2", d: 0.5, v: 0.9 },
        { b: 3.5, i: "bass", n: "G1", d: 0.4, v: 0.8 },
      ],
    },
    "bass-walk": {
      name: "Bass Walk", category: "bass", length: 4,
      pattern: [
        { b: 0, i: "bass", n: "C2", d: 0.45 },
        { b: 1, i: "bass", n: "Eb2", d: 0.45 },
        { b: 2, i: "bass", n: "F2", d: 0.45 },
        { b: 3, i: "bass", n: "G2", d: 0.45 },
      ],
    },
    "pad-cm": {
      name: "Pad — Cm9", category: "pad", length: 4,
      pattern: [
        { b: 0, i: "pad", n: "C3", d: 4, v: 0.5 },
        { b: 0, i: "pad", n: "Eb3", d: 4, v: 0.4 },
        { b: 0, i: "pad", n: "G3", d: 4, v: 0.4 },
        { b: 0, i: "pad", n: "D4", d: 4, v: 0.3 },
      ],
    },
    "pad-ab": {
      name: "Pad — Ab", category: "pad", length: 4,
      pattern: [
        { b: 0, i: "pad", n: "Ab2", d: 4, v: 0.5 },
        { b: 0, i: "pad", n: "C3", d: 4, v: 0.4 },
        { b: 0, i: "pad", n: "Eb3", d: 4, v: 0.4 },
      ],
    },
    "arp-up": {
      name: "Arp Up", category: "lead", length: 4,
      pattern: [
        { b: 0, i: "pluck", n: "C4", d: 0.4 },
        { b: 0.5, i: "pluck", n: "Eb4", d: 0.4 },
        { b: 1, i: "pluck", n: "G4", d: 0.4 },
        { b: 1.5, i: "pluck", n: "Bb4", d: 0.4 },
        { b: 2, i: "pluck", n: "C5", d: 0.4 },
        { b: 2.5, i: "pluck", n: "Bb4", d: 0.4 },
        { b: 3, i: "pluck", n: "G4", d: 0.4 },
        { b: 3.5, i: "pluck", n: "Eb4", d: 0.4 },
      ],
    },
    "lead-riff": {
      name: "Lead Riff", category: "lead", length: 4,
      pattern: [
        { b: 0, i: "lead", n: "G4", d: 0.4 },
        { b: 0.5, i: "lead", n: "Bb4", d: 0.4 },
        { b: 1, i: "lead", n: "C5", d: 0.7 },
        { b: 2, i: "lead", n: "Bb4", d: 0.3 },
        { b: 2.5, i: "lead", n: "G4", d: 0.3 },
        { b: 3, i: "lead", n: "F4", d: 0.4 },
        { b: 3.5, i: "lead", n: "G4", d: 0.4 },
      ],
    },
    "chord-stab": {
      name: "Chord Stab", category: "lead", length: 4,
      pattern: [
        { b: 0, i: "pluck", n: "C4", d: 0.2, v: 0.8 },
        { b: 0, i: "pluck", n: "Eb4", d: 0.2, v: 0.8 },
        { b: 0, i: "pluck", n: "G4", d: 0.2, v: 0.8 },
        { b: 2, i: "pluck", n: "C4", d: 0.2, v: 0.8 },
        { b: 2, i: "pluck", n: "Eb4", d: 0.2, v: 0.8 },
        { b: 2, i: "pluck", n: "G4", d: 0.2, v: 0.8 },
      ],
    },
  };

  // ---- Engine ----
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.metGain = null;
      this.trackNodes = {}; // trackId -> { gain, analyser, peak }

      this.bpm = 120;
      this.playing = false;
      this.positionStart = 0; // beat at last play start
      this.contextStartTime = 0;
      this.position = 0;

      this.loopEnabled = true;
      this.loopStart = 0;
      this.loopEnd = 16;

      this.metronomeOn = true;
      this.metronomeVol = 0.4;
      this.masterVol = 0.85;

      this.tracks = []; // [{id, vol, pan, muted, solo}]
      this.clips = [];

      this.scheduleAhead = 0.12;
      this.tickMs = 25;
      this._interval = null;
      this._scheduledUpTo = 0; // beat cursor
      this._lastMetBeat = -1;

      this._listeners = new Set();
      this.samples = SAMPLES;
      this.waveCache = {}; // sampleId -> {peaks: Float32Array}

      this._activeSources = new Set(); // live audio BufferSourceNodes
      this._scheduledAudio = new Set(); // dedup keys for scheduled audio hits
    }

    async init() {
      if (this.ctx) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: "interactive" });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.masterVol;
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.master.connect(this.masterAnalyser).connect(this.ctx.destination);

      this.metGain = this.ctx.createGain();
      this.metGain.gain.value = this.metronomeVol;
      this.metGain.connect(this.master);

      await this._renderWaveforms();
      await this.loadStoredAudio();
    }

    // ---- Imported audio samples (wav/mp3) ----

    // Extract a 240-bin peaks array from a channel of PCM data.
    _computePeaks(data, N = 240) {
      const peaks = new Float32Array(N);
      if (!data || data.length === 0) return peaks;
      const samplesPerBin = Math.max(1, Math.floor(data.length / N));
      for (let i = 0; i < N; i++) {
        let max = 0;
        const start = i * samplesPerBin;
        const end = Math.min(data.length, start + samplesPerBin);
        for (let j = start; j < end; j++) {
          const v = Math.abs(data[j]);
          if (v > max) max = v;
        }
        peaks[i] = max;
      }
      return peaks;
    }

    // Audio clips loop at their natural duration; that duration in *beats*
    // depends on BPM, so re-derive `length` whenever the tempo changes.
    _refreshAudioSampleLengths() {
      for (const id in this.samples) {
        const s = this.samples[id];
        if (s && s.kind === "audio") {
          s.length = Math.max(0.25, (s.duration * this.bpm) / 60);
        }
      }
    }

    // Register a decoded AudioBuffer as a playable sample + waveform.
    registerAudioSample({ id, name, buffer }) {
      const data = buffer.numberOfChannels > 0 ? buffer.getChannelData(0) : null;
      const sample = {
        name,
        category: "audio",
        kind: "audio",
        buffer,
        duration: buffer.duration,
        length: Math.max(0.25, (buffer.duration * this.bpm) / 60),
      };
      this.samples[id] = sample;
      this.waveCache[id] = { peaks: this._computePeaks(data) };
      return sample;
    }

    // Decode a wav/mp3 File, register it, and persist the original blob.
    async importAudioFile(file) {
      await this.ensureRunning();
      const arrayBuf = await file.arrayBuffer();
      const buffer = await this.ctx.decodeAudioData(arrayBuf);
      const id = "aud_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
      const sample = this.registerAudioSample({ id, name: file.name, buffer });
      try { await saveAudioBlob(id, file.name, file); } catch (e) { /* storage unavailable */ }
      return { id, name: file.name, length: sample.length };
    }

    // Re-load + re-decode every audio file saved in IndexedDB.
    async loadStoredAudio() {
      let items = [];
      try { items = await getAllAudioBlobs(); } catch (e) { return; }
      for (const it of items) {
        try {
          const arrayBuf = await it.blob.arrayBuffer();
          const buffer = await this.ctx.decodeAudioData(arrayBuf);
          this.registerAudioSample({ id: it.id, name: it.name, buffer });
        } catch (e) { /* skip a file that no longer decodes */ }
      }
    }

    _trackSource(src) {
      this._activeSources.add(src);
      src.onended = () => this._activeSources.delete(src);
    }

    // Stop every audio buffer that is currently sounding (on stop/pause/seek).
    _stopAllAudio() {
      for (const s of this._activeSources) {
        try { s.stop(); } catch (e) {}
      }
      this._activeSources.clear();
    }

    // Render each sample offline to extract a peaks array for clip thumbnails.
    async _renderWaveforms() {
      const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const BPM = 120;
      for (const id of Object.keys(this.samples)) {
        const s = this.samples[id];
        const durBeats = s.length;
        const durSec = (durBeats / BPM) * 60 + 0.3;
        const oc = new Off(1, Math.ceil(44100 * durSec), 44100);
        const dest = oc.destination;
        for (const ev of s.pattern) {
          const v = VOICES[ev.i];
          if (!v) continue;
          const when = (ev.b / BPM) * 60;
          v(oc, dest, when, { vel: ev.v ?? 1, note: ev.n, dur: ev.d ? (ev.d / BPM) * 60 : undefined });
        }
        const buf = await oc.startRendering();
        const data = buf.getChannelData(0);
        const N = 240;
        const peaks = new Float32Array(N);
        const samplesPerBin = Math.floor(data.length / N);
        for (let i = 0; i < N; i++) {
          let max = 0;
          const start = i * samplesPerBin;
          const end = start + samplesPerBin;
          for (let j = start; j < end; j++) {
            const v = Math.abs(data[j]);
            if (v > max) max = v;
          }
          peaks[i] = max;
        }
        this.waveCache[id] = { peaks };
      }
    }

    addListener(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
    _emit() { for (const fn of this._listeners) fn(); }

    setState(s) {
      if (s.tracks) {
        this.tracks = s.tracks.map(t => ({ ...t }));
        // Build/refresh track audio nodes
        for (const t of this.tracks) this._ensureTrackNode(t);
      }
      if (s.clips) this.clips = s.clips.map(c => ({ ...c }));
      if (s.bpm != null) { this.bpm = s.bpm; this._refreshAudioSampleLengths(); }
      if (s.loopStart != null) this.loopStart = s.loopStart;
      if (s.loopEnd != null) this.loopEnd = s.loopEnd;
      if (s.loopEnabled != null) this.loopEnabled = s.loopEnabled;
      if (s.metronomeOn != null) this.metronomeOn = s.metronomeOn;
      if (s.metronomeVol != null) {
        this.metronomeVol = s.metronomeVol;
        if (this.metGain) this.metGain.gain.value = s.metronomeVol;
      }
      if (s.masterVol != null) {
        this.masterVol = s.masterVol;
        if (this.master) this.master.gain.value = s.masterVol;
      }
      this._applyTrackGains();
    }

    _ensureTrackNode(t) {
      if (!this.ctx) return;
      if (!this.trackNodes[t.id]) {
        const gain = this.ctx.createGain();
        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 256;
        gain.connect(analyser).connect(this.master);
        this.trackNodes[t.id] = { gain, analyser, peakArr: new Uint8Array(analyser.fftSize) };
      }
    }

    _applyTrackGains() {
      if (!this.ctx) return;
      const anySolo = this.tracks.some(t => t.solo);
      for (const t of this.tracks) {
        this._ensureTrackNode(t);
        const node = this.trackNodes[t.id];
        const audible = anySolo ? t.solo : !t.muted;
        node.gain.gain.setTargetAtTime(audible ? (t.vol ?? 0.8) : 0, this.ctx.currentTime, 0.01);
      }
    }

    getTrackLevel(trackId) {
      const node = this.trackNodes[trackId];
      if (!node) return 0;
      node.analyser.getByteTimeDomainData(node.peakArr);
      let max = 0;
      for (let i = 0; i < node.peakArr.length; i++) {
        const v = Math.abs(node.peakArr[i] - 128) / 128;
        if (v > max) max = v;
      }
      return max;
    }

    async ensureRunning() {
      if (!this.ctx) await this.init();
      if (this.ctx.state === "suspended") await this.ctx.resume();
    }

    async play() {
      await this.ensureRunning();
      if (this.playing) return;
      this.playing = true;
      this.positionStart = this.position;
      this.contextStartTime = this.ctx.currentTime;
      this._scheduledUpTo = this.position;
      this._lastMetBeat = Math.floor(this.position) - 1;
      this._scheduledAudio.clear();
      this._interval = setInterval(() => this._tick(), this.tickMs);
      this._scheduleAudioCatchUp(this.position);
      this._emit();
    }

    pause() {
      if (!this.playing) return;
      this.position = this.getCurrentBeat();
      this.playing = false;
      clearInterval(this._interval);
      this._interval = null;
      this._stopAllAudio();
      this._emit();
    }

    stop() {
      this.playing = false;
      clearInterval(this._interval);
      this._interval = null;
      this.position = this.loopEnabled ? this.loopStart : 0;
      this._stopAllAudio();
      this._scheduledAudio.clear();
      this._emit();
    }

    seek(beat) {
      this.position = Math.max(0, beat);
      if (this.playing) {
        this.positionStart = this.position;
        this.contextStartTime = this.ctx.currentTime;
        this._scheduledUpTo = this.position;
        this._lastMetBeat = Math.floor(this.position) - 1;
        this._stopAllAudio();
        this._scheduledAudio.clear();
        this._scheduleAudioCatchUp(this.position);
      }
      this._emit();
    }

    getCurrentBeat() {
      if (!this.playing || !this.ctx) return this.position;
      const elapsed = this.ctx.currentTime - this.contextStartTime;
      return this.positionStart + (elapsed * this.bpm) / 60;
    }

    setBPM(bpm) {
      if (this.playing) {
        // Resync: hold current position
        this.position = this.getCurrentBeat();
        this.positionStart = this.position;
        this.contextStartTime = this.ctx.currentTime;
      }
      this.bpm = bpm;
    }

    _beatToTime(beat) {
      // Convert an absolute beat to ctx time, using current play anchor
      const beatsFromStart = beat - this.positionStart;
      return this.contextStartTime + (beatsFromStart * 60) / this.bpm;
    }

    _tick() {
      if (!this.playing || !this.ctx) return;
      const nowBeat = this.getCurrentBeat();
      const ahead = this.scheduleAhead;
      const aheadBeats = (ahead * this.bpm) / 60;
      let endBeat = nowBeat + aheadBeats;

      // Handle loop wrap-around scheduling
      if (this.loopEnabled && nowBeat >= this.loopEnd) {
        // Hard wrap
        const overshoot = nowBeat - this.loopEnd;
        this.position = this.loopStart + overshoot;
        this.positionStart = this.position;
        this.contextStartTime = this.ctx.currentTime;
        this._scheduledUpTo = this.position;
        this._lastMetBeat = Math.floor(this.position) - 1;
        return;
      }

      // Schedule notes in [_scheduledUpTo, min(endBeat, loopEnd))
      let scheduleEnd = endBeat;
      if (this.loopEnabled) scheduleEnd = Math.min(scheduleEnd, this.loopEnd);

      this._scheduleRange(this._scheduledUpTo, scheduleEnd);
      this._scheduledUpTo = scheduleEnd;

      // If we're within ahead-window of loopEnd, also schedule the wrap-tail
      if (this.loopEnabled && endBeat > this.loopEnd) {
        const remainingBeats = endBeat - this.loopEnd;
        // Schedule from loopStart for remainingBeats — but anchor times to the post-wrap moment
        // We compute the ctx time for loopEnd
        const wrapTime = this._beatToTime(this.loopEnd);
        this._scheduleRangeAtAnchor(this.loopStart, this.loopStart + remainingBeats, wrapTime, this.loopStart);
      }
    }

    _scheduleRange(beatA, beatB) {
      if (beatB <= beatA) return;
      // Metronome
      if (this.metronomeOn) {
        const startTick = Math.ceil(beatA);
        const endTick = Math.floor(beatB - 0.0001);
        for (let bk = startTick; bk <= endTick; bk++) {
          if (bk <= this._lastMetBeat) continue;
          const t = this._beatToTime(bk);
          this._scheduleMetronome(t, bk % 4 === 0);
          this._lastMetBeat = bk;
        }
      }
      // Clips
      for (const clip of this.clips) {
        if (clip.muted) continue;
        const track = this.tracks.find(t => t.id === clip.trackId);
        if (!track) continue;
        const sample = this.samples[clip.sampleId];
        if (!sample) continue;
        const clipStart = clip.startBeat;
        const clipEnd = clip.startBeat + clip.lengthBeats;
        const overlapA = Math.max(beatA, clipStart);
        const overlapB = Math.min(beatB, clipEnd);
        if (overlapB <= overlapA) continue;
        const node = this.trackNodes[track.id];
        if (!node) continue;
        const dest = node.gain;
        if (sample.kind === "audio") {
          this._scheduleAudioClip(sample, clip, dest, overlapA, overlapB,
            (b) => this._beatToTime(b), this.loopEnabled ? this.loopEnd : Infinity);
          continue;
        }
        // For each iteration of the sample within overlap range
        for (const ev of sample.pattern) {
          // Find every absolute beat at which this event fires within overlap
          // ev.b is offset within sample; absolute = clipStart + n*sample.length + ev.b
          const firstN = Math.ceil((overlapA - clipStart - ev.b) / sample.length - 0.0001);
          const lastN = Math.floor((overlapB - clipStart - ev.b) / sample.length - 0.0001);
          for (let n = Math.max(0, firstN); n <= lastN; n++) {
            const absBeat = clipStart + n * sample.length + ev.b;
            if (absBeat >= clipEnd) break;
            const t = this._beatToTime(absBeat);
            if (t < this.ctx.currentTime - 0.01) continue;
            const fn = VOICES[ev.i];
            if (!fn) continue;
            fn(this.ctx, dest, t, {
              vel: ev.v ?? 1,
              note: ev.n,
              dur: ev.d ? (ev.d / this.bpm) * 60 : undefined,
            });
          }
        }
      }
    }

    // Used for the post-loop-wrap tail in the same scheduling pass
    _scheduleRangeAtAnchor(beatA, beatB, anchorTime, anchorBeat) {
      if (beatB <= beatA) return;
      const b2t = (beat) => anchorTime + ((beat - anchorBeat) * 60) / this.bpm;
      // Metronome
      if (this.metronomeOn) {
        const startTick = Math.ceil(beatA);
        const endTick = Math.floor(beatB - 0.0001);
        for (let bk = startTick; bk <= endTick; bk++) {
          this._scheduleMetronome(b2t(bk), bk % 4 === 0);
        }
      }
      for (const clip of this.clips) {
        if (clip.muted) continue;
        const track = this.tracks.find(t => t.id === clip.trackId);
        if (!track) continue;
        const sample = this.samples[clip.sampleId];
        if (!sample) continue;
        const clipStart = clip.startBeat;
        const clipEnd = clip.startBeat + clip.lengthBeats;
        const overlapA = Math.max(beatA, clipStart);
        const overlapB = Math.min(beatB, clipEnd);
        if (overlapB <= overlapA) continue;
        const node = this.trackNodes[track.id];
        if (!node) continue;
        const dest = node.gain;
        if (sample.kind === "audio") {
          this._scheduleAudioClip(sample, clip, dest, overlapA, overlapB, b2t, Infinity);
          continue;
        }
        for (const ev of sample.pattern) {
          const firstN = Math.ceil((overlapA - clipStart - ev.b) / sample.length - 0.0001);
          const lastN = Math.floor((overlapB - clipStart - ev.b) / sample.length - 0.0001);
          for (let n = Math.max(0, firstN); n <= lastN; n++) {
            const absBeat = clipStart + n * sample.length + ev.b;
            const t = b2t(absBeat);
            const fn = VOICES[ev.i];
            if (!fn) continue;
            fn(this.ctx, dest, t, {
              vel: ev.v ?? 1,
              note: ev.n,
              dur: ev.d ? (ev.d / this.bpm) * 60 : undefined,
            });
          }
        }
      }
    }

    _scheduleMetronome(when, accent) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = "sine";
      o.frequency.value = accent ? 1600 : 1100;
      g.gain.setValueAtTime(0.001, when);
      g.gain.exponentialRampToValueAtTime(accent ? 0.6 : 0.35, when + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
      o.connect(g).connect(this.metGain);
      o.start(when); o.stop(when + 0.07);
    }

    // Schedule an audio-buffer clip: start the buffer once per loop iteration
    // that falls inside [overlapA, overlapB). `b2t` maps a beat to ctx time;
    // `loopClampBeat` caps playback at the loop end so audio never bleeds past it.
    _scheduleAudioClip(sample, clip, dest, overlapA, overlapB, b2t, loopClampBeat) {
      const period = sample.length;
      if (!period || period <= 0 || !sample.buffer) return;
      const clipStart = clip.startBeat;
      const clipEnd = clip.startBeat + clip.lengthBeats;
      const stopBeat = Math.min(clipEnd, loopClampBeat);
      const stopTime = b2t(stopBeat);
      const firstN = Math.ceil((overlapA - clipStart) / period - 0.0001);
      const lastN = Math.floor((overlapB - clipStart) / period - 0.0001);
      for (let n = Math.max(0, firstN); n <= lastN; n++) {
        const absBeat = clipStart + n * period;
        if (absBeat >= clipEnd) break;
        const when = b2t(absBeat);
        if (when < this.ctx.currentTime - 0.01) continue;
        const key = clip.id + "@" + absBeat.toFixed(4);
        if (this._scheduledAudio.has(key)) continue;
        this._scheduledAudio.add(key);
        const src = this.ctx.createBufferSource();
        src.buffer = sample.buffer;
        src.connect(dest);
        src.start(when);
        if (when + sample.duration > stopTime) src.stop(Math.max(when, stopTime));
        this._trackSource(src);
      }
    }

    // When playback (re)starts inside an audio clip, start the iteration that
    // is already in progress from the correct offset so it isn't silent.
    _scheduleAudioCatchUp(P) {
      if (!this.ctx) return;
      for (const clip of this.clips) {
        if (clip.muted) continue;
        const sample = this.samples[clip.sampleId];
        if (!sample || sample.kind !== "audio" || !sample.buffer) continue;
        const track = this.tracks.find(t => t.id === clip.trackId);
        if (!track) continue;
        const node = this.trackNodes[track.id];
        if (!node) continue;
        const clipStart = clip.startBeat;
        const clipEnd = clipStart + clip.lengthBeats;
        if (P < clipStart || P >= clipEnd) continue;
        const period = sample.length;
        if (!period || period <= 0) continue;
        const n = Math.floor((P - clipStart) / period + 0.0001);
        const iterStartBeat = clipStart + n * period;
        const offsetBeats = P - iterStartBeat;
        if (offsetBeats < 0.001) continue; // on a boundary — the scheduler will catch it
        const offsetSec = (offsetBeats * 60) / this.bpm;
        if (offsetSec >= sample.duration) continue; // this iteration already finished
        const when = this.ctx.currentTime + 0.03;
        const src = this.ctx.createBufferSource();
        src.buffer = sample.buffer;
        src.connect(node.gain);
        src.start(when, offsetSec);
        let limitBeats = clipEnd - P;
        if (this.loopEnabled) limitBeats = Math.min(limitBeats, this.loopEnd - P);
        const limitSec = (limitBeats * 60) / this.bpm;
        if (limitSec < sample.duration - offsetSec) src.stop(when + Math.max(0, limitSec));
        this._scheduledAudio.add(clip.id + "@" + iterStartBeat.toFixed(4));
        this._trackSource(src);
      }
    }

    // Preview a clip's sample once (for adding clips, color-tagging, etc)
    previewSample(sampleId) {
      if (!this.ctx) return;
      const s = this.samples[sampleId];
      if (!s) return;
      const t0 = this.ctx.currentTime + 0.02;
      if (s.kind === "audio") {
        if (!s.buffer) return;
        const src = this.ctx.createBufferSource();
        src.buffer = s.buffer;
        src.connect(this.master);
        src.start(t0);
        if (s.duration > 4) src.stop(t0 + 4); // cap long previews
        this._trackSource(src);
        return;
      }
      for (const ev of s.pattern) {
        const t = t0 + (ev.b / this.bpm) * 60;
        const fn = VOICES[ev.i];
        if (!fn) continue;
        fn(this.ctx, this.master, t, {
          vel: ev.v ?? 1,
          note: ev.n,
          dur: ev.d ? (ev.d / this.bpm) * 60 : undefined,
        });
      }
    }
  }

  window.AudioEngine = AudioEngine;
  window.SAMPLES = SAMPLES;
})();
