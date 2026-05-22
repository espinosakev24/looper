import React from "react";
/* overlays.jsx — context menus, help overlay, status bar, toast */
const H_O = window.LOOPER_HELPERS;

function ContextMenu({ x, y, items, onClose, header, colors, currentColor, onColorPick, samples, currentSample, onSamplePick }) {
  const ref = useRef(null);
  useEffect(() => {
    const onDocClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    setTimeout(() => {
      document.addEventListener("mousedown", onDocClick);
    }, 0);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Position adjustment to keep on-screen
  const style = { left: x, top: y };
  const VW = window.innerWidth, VH = window.innerHeight;
  if (x + 220 > VW) style.left = VW - 220;
  if (y + 320 > VH) style.top = VH - 320;

  return (
    <div className="ctx" style={style} ref={ref}>
      {header && <div className="ctx-section">{header}</div>}
      {items.map((it, i) => {
        if (it.sep) return <div key={`s${i}`} className="ctx-sep" />;
        if (it.section) return <div key={`h${i}`} className="ctx-section">{it.section}</div>;
        return (
          <div
            key={i}
            className={"ctx-item" + (it.danger ? " danger" : "")}
            onClick={(e) => { e.stopPropagation(); it.onClick(); onClose(); }}
          >
            <span>{it.label}</span>
            {it.kbd && <span className="ctx-kbd">{it.kbd}</span>}
          </div>
        );
      })}
      {samples && (
        <React.Fragment>
          <div className="ctx-sep" />
          <div className="ctx-section">Sample</div>
          <div style={{ maxHeight: 200, overflowY: "auto", paddingBottom: 4 }}>
            {samples.map(s => (
              <div
                key={s.id}
                className="ctx-item"
                onClick={() => { onSamplePick(s.id); onClose(); }}
                style={s.id === currentSample ? { background: "var(--bg-4)" } : null}
              >
                <span>{s.name}</span>
                <span className="ctx-kbd">{s.category}</span>
              </div>
            ))}
          </div>
        </React.Fragment>
      )}
      {colors && (
        <React.Fragment>
          <div className="ctx-sep" />
          <div className="ctx-section">Color</div>
          <div className="color-row">
            {colors.map(c => (
              <div
                key={c}
                className={"color-swatch" + (c === currentColor ? " active" : "")}
                style={{ background: c }}
                onClick={() => { onColorPick(c); onClose(); }}
              />
            ))}
          </div>
        </React.Fragment>
      )}
    </div>
  );
}

function HelpOverlay({ onClose }) {
  const shortcuts = [
    { k: "Space", d: "Play / Pause" },
    { k: "Shift+Space", d: "Stop" },
    { k: "R", d: "Record (demo)" },
    { k: "L", d: "Toggle loop" },
    { k: "Shift+L", d: "Loop selection" },
    { k: "Drag ruler", d: "Set loop region" },
    { k: "M", d: "Toggle metronome" },
    { k: "S", d: "Split clip at playhead" },
    { k: "D", d: "Duplicate selected" },
    { k: "Delete", d: "Delete selected clips" },
    { k: "⌘/Ctrl Z", d: "Undo" },
    { k: "⌘/Ctrl Shift Z", d: "Redo" },
    { k: "⌘/Ctrl A", d: "Select all clips" },
    { k: "F", d: "Zoom to fit loop" },
    { k: "+ / -", d: "Zoom in / out" },
    { k: "↑ / ↓", d: "Select prev / next track" },
    { k: "Tab", d: "Cycle clip color" },
    { k: "?", d: "Show this help" },
    { k: "Esc", d: "Deselect / close menus" },
  ];
  return (
    <div className="help" onClick={onClose}>
      <div className="help-card" onClick={(e) => e.stopPropagation()}>
        <h2>
          <span>KEYBOARD SHORTCUTS</span>
          <span className="esc">Esc to close</span>
        </h2>
        <div className="help-grid">
          {shortcuts.map((s, i) => (
            <div key={i} className="help-row">
              <span className="desc">{s.d}</span>
              <span className="kbd">{s.k}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 18, fontSize: 11, color: "var(--text-3)", lineHeight: 1.5 }}>
          Double-click an empty lane to add a clip. Drag the rose loop brace on the ruler to set loop region. Right-click clips and tracks for more options.
        </div>
      </div>
    </div>
  );
}

function StatusBar({ state, engine, samples, clipCount, dispatch }) {
  H_O.useRafTick(engine.playing);
  const beat = engine.getCurrentBeat();
  const snapLabel = (H_O.SNAP_OPTIONS.find(s => s.value === state.snapDivision) || {}).label || "OFF";
  return (
    <div className="status">
      <div className="item">
        <span className={"dot" + (engine.playing ? " live" : "")} />
        <strong>{engine.playing ? "PLAYING" : "STOPPED"}</strong>
      </div>
      <div className="item accent">
        <strong>{H_O.formatBars(beat)}</strong>
      </div>
      <div className="item">TIME <strong>{H_O.formatTime(beat, state.bpm)}</strong></div>
      <div className="item">BPM <strong>{state.bpm}</strong></div>
      <div className="item">SNAP <strong>{snapLabel}</strong></div>
      <div className="item">LOOP <strong>{H_O.formatBars(state.loopStart)} – {H_O.formatBars(state.loopEnd)}</strong></div>
      <div className="item">TRACKS <strong>{state.tracks.length}</strong></div>
      <div className="item">CLIPS <strong>{clipCount}</strong></div>
      <div style={{ flex: 1 }} />
      <div className="item" style={{ gap: 8 }}>
        MASTER
        <input
          className="range accent"
          type="range" min={0} max={1} step={0.01}
          value={state.masterVol}
          onChange={(e) => dispatch({ type: "setMasterVol", value: parseFloat(e.target.value) })}
          style={{ width: 90 }}
        />
        <strong>{Math.round(state.masterVol * 100)}</strong>
      </div>
      <div className="item">{engine.ctx ? `${Math.round(engine.ctx.sampleRate / 1000)}kHz` : "off"}</div>
    </div>
  );
}

function Toast({ message }) {
  if (!message) return null;
  return <div className="toast">{message}</div>;
}

Object.assign(window, { ContextMenu, HelpOverlay, StatusBar, Toast });
