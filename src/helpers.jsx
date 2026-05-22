import React from "react";
/* helpers.jsx — constants, utils, hooks */

const CLIP_COLORS = [
  "#ff6b9d", // pink
  "#ffa07a", // peach
  "#ffc857", // amber
  "#b8e986", // lime
  "#7fdbff", // cyan
  "#6aa8ff", // blue
  "#b794f4", // violet
  "#ee6cd9", // magenta
];

const TRACK_COLORS = [
  "#ff6b9d", "#ffa07a", "#ffc857", "#b8e986",
  "#7fdbff", "#6aa8ff", "#b794f4", "#ee6cd9",
];

const SAMPLE_OPTIONS = [
  "drums-four", "drums-basic", "drums-break", "hats-roll", "perc-clave",
  "bass-root", "bass-walk", "pad-cm", "pad-ab", "arp-up", "lead-riff", "chord-stab",
];

let _uidCounter = Math.floor(Math.random() * 1000);
const uid = (prefix = "id") => `${prefix}_${Date.now().toString(36)}_${(_uidCounter++).toString(36)}`;

const snapBeat = (beat, division) => {
  if (!division || division <= 0) return beat;
  return Math.round(beat / division) * division;
};

const formatBars = (beat, beatsPerBar = 4) => {
  const bar = Math.floor(beat / beatsPerBar) + 1;
  const beatInBar = Math.floor(beat % beatsPerBar) + 1;
  const sixteenth = Math.floor((beat % 1) * 4) + 1;
  return `${bar}.${beatInBar}.${sixteenth}`;
};

const formatTime = (beat, bpm) => {
  const sec = (beat * 60) / bpm;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec * 1000) % 1000);
  return `${m}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0").slice(0, 2)}`;
};

// Animation-frame ticker — returns a counter that updates each RAF when `active`
function useRafTick(active) {
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!active) return;
    let raf;
    const loop = () => { setTick(t => t + 1); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return tick;
}

// Keyboard shortcut helper
function useKeyboard(handlers) {
  React.useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") {
        if (e.key !== "Escape") return;
      }
      const key = e.key.toLowerCase();
      const combo = (e.metaKey || e.ctrlKey ? "mod+" : "") + (e.shiftKey ? "shift+" : "") + key;
      const h = handlers[combo] || handlers[key] || handlers[e.key];
      if (h) {
        const prevent = h(e);
        if (prevent !== false) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlers]);
}

// Make a default starting session — a vibey 8-bar loop with 6 tracks
function buildDefaultSession() {
  const trackDefs = [
    { name: "DRUMS",  color: TRACK_COLORS[0] },
    { name: "PERC",   color: TRACK_COLORS[2] },
    { name: "BASS",   color: TRACK_COLORS[5] },
    { name: "PAD",    color: TRACK_COLORS[6] },
    { name: "ARP",    color: TRACK_COLORS[4] },
    { name: "LEAD",   color: TRACK_COLORS[7] },
  ];
  const tracks = trackDefs.map((t, i) => ({
    id: `t_${i + 1}`,
    name: t.name,
    color: t.color,
    vol: 0.8,
    pan: 0,
    muted: false,
    solo: false,
    armed: false,
  }));

  const clips = [];
  const add = (trackId, sampleId, startBeat, lengthBeats, color, name) => {
    clips.push({
      id: uid("c"),
      trackId,
      sampleId,
      startBeat,
      lengthBeats,
      color,
      name: name || "",
      muted: false,
    });
  };

  // 16-bar arrangement (64 beats)
  // Drums: basic for 4 bars, break for 2, basic for 2
  add("t_1", "drums-basic", 0,  16, "#ff6b9d", "Basic");
  add("t_1", "drums-break", 16, 8,  "#ee6cd9", "Break");
  add("t_1", "drums-basic", 24, 8,  "#ff6b9d", "Basic");

  // Perc: clave from bar 5
  add("t_2", "perc-clave", 16, 16, "#ffa07a", "Clave");
  add("t_2", "hats-roll",  28, 4,  "#ffc857", "Roll");

  // Bass: root for 8, walk for 8, root for 16
  add("t_3", "bass-root", 4,  12, "#7fdbff", "Cm");
  add("t_3", "bass-walk", 16, 8,  "#6aa8ff", "Walk");
  add("t_3", "bass-root", 24, 8,  "#7fdbff", "Cm");

  // Pad
  add("t_4", "pad-cm", 0,  16, "#b794f4", "Cm9");
  add("t_4", "pad-ab", 16, 8,  "#b8e986", "Ab");
  add("t_4", "pad-cm", 24, 8,  "#b794f4", "Cm9");

  // Arp
  add("t_5", "arp-up", 8,  16, "#7fdbff", "Arp");
  add("t_5", "chord-stab", 24, 8, "#ffc857", "Stab");

  // Lead
  add("t_6", "lead-riff", 20, 12, "#ee6cd9", "Riff");

  return {
    version: 1,
    bpm: 96,
    tracks,
    clips,
    loopStart: 0,
    loopEnd: 32,
    loopEnabled: true,
    metronomeOn: false,
    metronomeVol: 0.4,
    masterVol: 0.85,
    snapDivision: 0.25, // 16th notes
    zoom: 24, // pixels per beat
    selectedClipIds: [],
    selectedTrackId: "t_1",
  };
}

const SNAP_OPTIONS = [
  { label: "OFF",  value: 0 },
  { label: "1/1",  value: 4 },
  { label: "1/2",  value: 2 },
  { label: "1/4",  value: 1 },
  { label: "1/8",  value: 0.5 },
  { label: "1/16", value: 0.25 },
  { label: "1/32", value: 0.125 },
];

window.LOOPER_HELPERS = {
  CLIP_COLORS, TRACK_COLORS, SAMPLE_OPTIONS, SNAP_OPTIONS,
  uid, snapBeat, formatBars, formatTime,
  useRafTick, useKeyboard, buildDefaultSession,
};
