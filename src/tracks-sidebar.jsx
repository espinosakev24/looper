import React from "react";
/* tracks-sidebar.jsx — left column: track list with mute/solo/vol */
const H_T = window.LOOPER_HELPERS;

function TrackHeader({ track, idx, selected, onSelect, onUpdate, onContextMenu, level }) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef(null);

  const onNameDouble = (e) => {
    e.stopPropagation();
    setEditing(true);
    setTimeout(() => inputRef.current?.select(), 10);
  };
  const commitName = () => {
    setEditing(false);
  };

  const startVolDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startVol = track.vol;
    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const next = Math.max(0, Math.min(1.2, startVol + dx / 90));
      onUpdate({ vol: next });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const meterH = Math.min(36, level * 60);

  return (
    <div
      className={"track-header" + (selected ? " selected" : "")}
      style={{ "--track-color": track.color }}
      onClick={onSelect}
      onContextMenu={onContextMenu}
    >
      <div className="track-color" />
      <div className="track-header-body">
        <div className="track-row1">
          <span className="track-num">{String(idx + 1).padStart(2, "0")}</span>
          {editing ? (
            <input
              ref={inputRef}
              className="track-name"
              value={track.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") commitName();
              }}
              autoFocus
            />
          ) : (
            <div className="track-name" onDoubleClick={onNameDouble}>{track.name}</div>
          )}
          <button
            className={"pill mute" + (track.muted ? " on" : "")}
            onClick={(e) => { e.stopPropagation(); onUpdate({ muted: !track.muted }); }}
            title="Mute"
          >M</button>
          <button
            className={"pill solo" + (track.solo ? " on" : "")}
            onClick={(e) => { e.stopPropagation(); onUpdate({ solo: !track.solo }); }}
            title="Solo"
          >S</button>
        </div>
        <div className="track-row2">
          <input
            className="range accent vol-slider"
            type="range" min={0} max={1.2} step={0.01}
            value={track.vol}
            onChange={(e) => onUpdate({ vol: parseFloat(e.target.value) })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
          <span className="vol-readout">{Math.round(track.vol * 100)}</span>
        </div>
      </div>
      <div className="meter">
        <div className="meter-fill" style={{ height: `${meterH}px` }} />
      </div>
    </div>
  );
}

function TracksSidebar({ tracks, selectedTrackId, dispatch, engine, onAddTrack, onTrackContext, scrollRef }) {
  // RAF tick for meter updates while playing
  H_T.useRafTick(engine.playing);
  return (
    <div className="tracks-col">
      <div className="tracks-col-header">
        <div className="label">TRACKS · {tracks.length}</div>
        <button className="add-track" onClick={onAddTrack} title="Add track">{Icon.plus}</button>
      </div>
      <div className="headers-scroll" ref={scrollRef}>
        {tracks.map((t, i) => (
          <TrackHeader
            key={t.id}
            track={t}
            idx={i}
            selected={selectedTrackId === t.id}
            onSelect={() => dispatch({ type: "selectTrack", id: t.id })}
            onUpdate={(patch) => dispatch({ type: "updateTrack", id: t.id, patch })}
            onContextMenu={(e) => { e.preventDefault(); onTrackContext(e, t); }}
            level={engine.playing ? engine.getTrackLevel(t.id) : 0}
          />
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { TrackHeader, TracksSidebar });
