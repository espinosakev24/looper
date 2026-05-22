import React from "react";
/* transport-bar.jsx — top bar: brand, transport buttons, BPM, metronome, zoom, snap */

const { useState, useRef, useEffect, useCallback } = React;
const H = window.LOOPER_HELPERS;

// ---- SVG icons ----
const Icon = {
  play: <svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 2 L11 7 L3 12 Z" fill="currentColor"/></svg>,
  pause: <svg width="14" height="14" viewBox="0 0 14 14"><rect x="3" y="2" width="3" height="10" fill="currentColor"/><rect x="8" y="2" width="3" height="10" fill="currentColor"/></svg>,
  stop: <svg width="14" height="14" viewBox="0 0 14 14"><rect x="3" y="3" width="8" height="8" fill="currentColor"/></svg>,
  record: <svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="4" fill="currentColor"/></svg>,
  loop: <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 5 a3 3 0 0 1 3-3 h4 a3 3 0 0 1 3 3 v0"/><path d="M12 9 a3 3 0 0 1 -3 3 h-4 a3 3 0 0 1 -3 -3 v0"/><path d="M10 1 l2 1.8 l-2 1.7" /><path d="M4 7.5 l-2 1.8 l2 1.7" /></svg>,
  metronome: <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M4 12 L5 3 L9 3 L10 12 Z"/><path d="M3.5 12 L10.5 12"/><path d="M7 4 L4.5 9"/></svg>,
  metronomeOff: <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M4 12 L5 3 L9 3 L10 12 Z" opacity="0.5"/><path d="M3.5 12 L10.5 12" opacity="0.5"/><path d="M2 2 L12 12" strokeWidth="1.8"/></svg>,
  zoomIn: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="5.5" cy="5.5" r="3.5"/><path d="M8 8 L11 11"/><path d="M5.5 4 v3 M4 5.5 h3"/></svg>,
  zoomOut: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="5.5" cy="5.5" r="3.5"/><path d="M8 8 L11 11"/><path d="M4 5.5 h3"/></svg>,
  help: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="6.5" cy="6.5" r="5"/><path d="M5 5 a1.5 1.5 0 0 1 3 0 c0 1 -1.5 1 -1.5 2.2 M6.5 9.5 v0.1"/></svg>,
  download: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6.5 1 v8 M3.5 6.5 L6.5 9.5 L9.5 6.5"/><path d="M2 11.5 h9"/></svg>,
  upload: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6.5 10 v-8 M3.5 4.5 L6.5 1.5 L9.5 4.5"/><path d="M2 11.5 h9"/></svg>,
  trash: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2.5 3.5 h8 M5 3.5 v-1.2 h3 v1.2 M3.5 3.5 l0.5 8 h5 l0.5 -8"/></svg>,
  plus: <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6.5 2 v9 M2 6.5 h9"/></svg>,
  audio: <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M2 6.4v1.2M4.5 3.5v7M7 1.5v11M9.5 4.5v5M12 6.4v1.2"/></svg>,
};

// Drag-to-scrub numeric field (BPM)
function ScrubField({ label, value, onChange, min = 20, max = 300, step = 1, decimals = 0, accent }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const ref = useRef(null);

  const startDrag = (e) => {
    if (editing) return;
    e.preventDefault();
    const startY = e.clientY;
    const startVal = value;
    const onMove = (ev) => {
      const dy = startY - ev.clientY;
      const sensitivity = ev.shiftKey ? 0.1 : 1;
      const next = Math.max(min, Math.min(max, startVal + dy * step * sensitivity));
      onChange(decimals ? Math.round(next * Math.pow(10, decimals)) / Math.pow(10, decimals) : Math.round(next));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const commit = () => {
    const n = parseFloat(draft);
    if (!isNaN(n)) onChange(Math.max(min, Math.min(max, n)));
    setEditing(false);
  };

  return (
    <div className="tp-field" onMouseDown={startDrag} onDoubleClick={() => { setEditing(true); setDraft(String(value)); setTimeout(() => ref.current?.select(), 10); }}>
      <div className="tp-field-label">{label}</div>
      {editing ? (
        <input
          ref={ref}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
          autoFocus
        />
      ) : (
        <div className={"tp-field-value" + (accent ? " accent" : "")}>{decimals ? value.toFixed(decimals) : value}</div>
      )}
    </div>
  );
}

function TapTempo({ onTap }) {
  const [flash, setFlash] = useState(false);
  const taps = useRef([]);
  const handle = () => {
    const t = performance.now();
    taps.current.push(t);
    // keep last 4
    if (taps.current.length > 4) taps.current.shift();
    // drop stale (>2s)
    taps.current = taps.current.filter((x) => t - x < 2400);
    if (taps.current.length >= 2) {
      const intervals = [];
      for (let i = 1; i < taps.current.length; i++) intervals.push(taps.current[i] - taps.current[i - 1]);
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const bpm = Math.round(60000 / avg);
      if (bpm >= 30 && bpm <= 300) onTap(bpm);
    }
    setFlash(true);
    setTimeout(() => setFlash(false), 90);
  };
  return <button className={"tp-tap" + (flash ? " flash" : "")} onClick={handle}>TAP</button>;
}

// Live time readout (position/bars) — re-renders on play tick
function TimeReadout({ engine, bpm }) {
  H.useRafTick(engine.playing);
  const beat = engine.getCurrentBeat();
  return (
    <div className="tp-field" style={{ cursor: "default", minWidth: 96 }}>
      <div className="tp-field-label">Position</div>
      <div className="tp-field-value accent">{H.formatBars(beat)}</div>
    </div>
  );
}

function Transport({
  engine, state, dispatch,
  onPlay, onStop, onRecord, onPause,
  onShowHelp, onExport, onImport, onImportAudio, onClear,
}) {
  const { bpm, loopEnabled, metronomeOn, metronomeVol, masterVol, snapDivision, zoom, recording } = state;

  return (
    <div className="transport">
      <div className="tp-brand">
        <div className="tp-brand-dot"></div>
        <div className="tp-brand-name">LOOPER</div>
      </div>

      {/* Transport buttons */}
      <div className="tp-group">
        <button
          className={"tp-btn accent" + (engine.playing ? " active" : "")}
          onClick={engine.playing ? onPause : onPlay}
          title={engine.playing ? "Pause (Space)" : "Play (Space)"}
        >{engine.playing ? Icon.pause : Icon.play}</button>
        <button className="tp-btn" onClick={onStop} title="Stop (Shift+Space)">{Icon.stop}</button>
        <button
          className={"tp-btn record" + (recording ? " active" : "")}
          onClick={onRecord}
          title="Record (R) — demo only"
        >{Icon.record}</button>
        <button
          className={"tp-btn" + (loopEnabled ? " active" : "")}
          onClick={() => dispatch({ type: "setLoopEnabled", value: !loopEnabled })}
          title="Loop (L)"
        >{Icon.loop}</button>
      </div>

      {/* BPM + Tap */}
      <ScrubField label="BPM" value={bpm} onChange={(v) => dispatch({ type: "setBPM", value: v })} min={40} max={240} step={1} />
      <TapTempo onTap={(bpm) => dispatch({ type: "setBPM", value: bpm })} />

      {/* Position + time */}
      <TimeReadout engine={engine} bpm={bpm} />

      {/* Metronome */}
      <div className="tp-met" title="Metronome">
        <button className={"met-toggle" + (metronomeOn ? " on" : "")} onClick={() => dispatch({ type: "setMetronome", value: !metronomeOn })}>
          {metronomeOn ? Icon.metronome : Icon.metronomeOff}
        </button>
        <input
          className="range accent slider"
          type="range" min={0} max={1} step={0.01}
          value={metronomeVol}
          onChange={(e) => dispatch({ type: "setMetronomeVol", value: parseFloat(e.target.value) })}
        />
      </div>

      <div className="spacer"></div>

      {/* Snap selector */}
      <select
        className="tp-select"
        value={String(snapDivision)}
        onChange={(e) => dispatch({ type: "setSnap", value: parseFloat(e.target.value) })}
        title="Snap"
      >
        {H.SNAP_OPTIONS.map(o => <option key={o.value} value={String(o.value)}>SNAP · {o.label}</option>)}
      </select>

      {/* Zoom */}
      <div className="tp-zoom">
        <button className="icon-btn" onClick={() => dispatch({ type: "setZoom", value: Math.max(8, zoom - 6) })}>{Icon.zoomOut}</button>
        <input
          className="range accent zoom-range"
          type="range" min={6} max={80} step={1}
          value={zoom}
          onChange={(e) => dispatch({ type: "setZoom", value: parseInt(e.target.value, 10) })}
          style={{ width: 64 }}
        />
        <button className="icon-btn" onClick={() => dispatch({ type: "setZoom", value: Math.min(80, zoom + 6) })}>{Icon.zoomIn}</button>
      </div>

      {/* Add audio */}
      <div className="tp-group">
        <button className="tp-btn" onClick={onImportAudio} title="Import audio file (WAV / MP3) — or drag one onto a track">{Icon.audio}</button>
      </div>

      {/* Session actions */}
      <div className="tp-group">
        <button className="tp-btn" onClick={onExport} title="Export session (JSON)">{Icon.download}</button>
        <button className="tp-btn" onClick={onImport} title="Import session">{Icon.upload}</button>
        <button className="tp-btn" onClick={onClear} title="Clear session">{Icon.trash}</button>
        <button className="tp-btn" onClick={onShowHelp} title="Help (?)">{Icon.help}</button>
      </div>
    </div>
  );
}

Object.assign(window, { Transport, Icon, ScrubField });
