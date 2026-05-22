import React from "react";
/* lanes.jsx — timeline lanes, clips, drag/resize, grid bg, playhead */
const H_L = window.LOOPER_HELPERS;

// SVG waveform for a clip — repeats the sample's peaks across the clip length
function ClipWaveform({ peaks, sampleLength, clipLength, width, height }) {
  if (!peaks || !width) return null;
  // How many full sample tiles fit in the clip
  const tileWidth = (sampleLength / clipLength) * width;
  const tileCount = Math.ceil(clipLength / sampleLength);
  const points = [];
  // Build a single path by tiling the peaks array
  const totalPoints = Math.max(60, Math.floor(width / 2));
  const beatsPerPoint = clipLength / totalPoints;
  let d = "M0," + (height / 2);
  for (let i = 0; i < totalPoints; i++) {
    const beat = i * beatsPerPoint;
    const tileBeat = beat % sampleLength;
    const peakIdx = Math.floor((tileBeat / sampleLength) * peaks.length);
    const p = peaks[Math.min(peakIdx, peaks.length - 1)];
    const x = (i / totalPoints) * width;
    const y = height / 2 - p * (height / 2) * 0.9;
    d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
  }
  // Mirror down
  for (let i = totalPoints - 1; i >= 0; i--) {
    const beat = i * beatsPerPoint;
    const tileBeat = beat % sampleLength;
    const peakIdx = Math.floor((tileBeat / sampleLength) * peaks.length);
    const p = peaks[Math.min(peakIdx, peaks.length - 1)];
    const x = (i / totalPoints) * width;
    const y = height / 2 + p * (height / 2) * 0.9;
    d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
  }
  d += " Z";

  // Tile boundary lines (subtle dark)
  const tiles = [];
  for (let i = 1; i < tileCount; i++) {
    tiles.push(<line key={i} x1={i * tileWidth} y1={2} x2={i * tileWidth} y2={height - 2} stroke="rgba(0,0,0,0.22)" strokeWidth="1" strokeDasharray="2 2" />);
  }

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <path d={d} fill="rgba(0,0,0,0.42)" />
      {tiles}
    </svg>
  );
}

function Clip({
  clip, track, zoom, sample, peaks, selected, onSelect, onContextMenu,
  onMouseDown, height, outlined,
}) {
  const x = clip.startBeat * zoom;
  const w = clip.lengthBeats * zoom;
  return (
    <div
      className={"clip" + (outlined ? " outlined" : "") + (selected ? " selected" : "") + (clip.muted ? " muted" : "")}
      style={{
        left: x,
        width: w,
        "--clip-color": clip.color || track.color,
      }}
      onMouseDown={(e) => onMouseDown(e, clip, "move")}
      onClick={(e) => { e.stopPropagation(); onSelect(clip.id, e.shiftKey); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onContextMenu(e, clip); }}
    >
      <div className="clip-label">{clip.name || (sample ? sample.name : "Clip")}</div>
      <div className="clip-wave">
        <ClipWaveform
          peaks={peaks}
          sampleLength={sample?.length || 4}
          clipLength={clip.lengthBeats}
          width={Math.max(40, w)}
          height={height - 14}
        />
      </div>
      <div className="clip-resize l" onMouseDown={(e) => { e.stopPropagation(); onMouseDown(e, clip, "resize-l"); }} />
      <div className="clip-resize r" onMouseDown={(e) => { e.stopPropagation(); onMouseDown(e, clip, "resize-r"); }} />
    </div>
  );
}

// SVG grid background (bar/beat lines)
function GridBg({ width, height, zoom, trackHeight, numTracks }) {
  // Only draw bar lines + beat lines for the visible width.
  const lines = [];
  const totalBeats = Math.ceil(width / zoom);
  // Sub-beat (16th) lines only when zoom is dense enough
  const drawSub = zoom >= 28;
  for (let b = 0; b <= totalBeats; b++) {
    const x = b * zoom;
    let stroke = "var(--grid-beat)";
    let sw = 1;
    if (b % 4 === 0) { stroke = "var(--grid-bar)"; sw = 1; }
    lines.push(<line key={`v${b}`} x1={x} y1={0} x2={x} y2={height} stroke={stroke} strokeWidth={sw} />);
    if (drawSub && b < totalBeats) {
      for (let s = 1; s < 4; s++) {
        const xs = x + (s / 4) * zoom;
        lines.push(<line key={`vs${b}-${s}`} x1={xs} y1={0} x2={xs} y2={height} stroke="var(--grid-sub)" strokeWidth={1} />);
      }
    }
  }
  // Horizontal track lines
  for (let i = 1; i <= numTracks; i++) {
    const y = i * trackHeight;
    lines.push(<line key={`h${i}`} x1={0} y1={y} x2={width} y2={y} stroke="var(--line-soft)" strokeWidth={1} />);
  }
  return (
    <svg className="grid-bg" width={width} height={height}>
      {lines}
    </svg>
  );
}

// Playhead that re-renders via RAF when playing
function Playhead({ engine, zoom, height }) {
  H_L.useRafTick(engine.playing);
  const beat = engine.getCurrentBeat();
  const x = beat * zoom;
  return (
    <div className="playhead" style={{ left: x, height }}>
      <div className="playhead-head" />
    </div>
  );
}

function Lanes({
  tracks, clips, selectedClipIds, selectedTrackId,
  zoom, engine, samples, waveCache, snapDivision,
  loopStart, loopEnd, loopEnabled,
  dispatch, onClipContext, onDropAudio, onLaneScroll, scrollRef,
  totalBeats, trackHeight, outlined,
}) {
  const innerWidth = totalBeats * zoom;
  const innerHeight = tracks.length * trackHeight;
  const wrapRef = useRef(null);

  // Marquee selection
  const [marquee, setMarquee] = useState(null);

  // True while an audio file is being dragged over the timeline
  const [audioDrag, setAudioDrag] = useState(false);

  // Drag state for clips
  const dragState = useRef(null);

  const beginClipDrag = (e, clip, mode) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const isSelected = selectedClipIds.includes(clip.id);
    if (!isSelected && !e.shiftKey) {
      dispatch({ type: "selectClips", ids: [clip.id] });
    } else if (!isSelected) {
      dispatch({ type: "selectClips", ids: [...selectedClipIds, clip.id] });
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const selectedSet = isSelected || e.shiftKey
      ? (isSelected ? selectedClipIds : [...selectedClipIds, clip.id])
      : [clip.id];
    const origClips = clips.filter(c => selectedSet.includes(c.id)).map(c => ({ ...c }));
    const trackIds = tracks.map(t => t.id);
    const startTrackIdx = trackIds.indexOf(clip.trackId);

    dragState.current = { mode, startX, startY, origClips, clip, startTrackIdx };

    const onMove = (ev) => {
      const ds = dragState.current;
      if (!ds) return;
      const dx = ev.clientX - ds.startX;
      const dBeats = dx / zoom;
      const snap = (b) => snapDivision > 0 ? Math.round(b / snapDivision) * snapDivision : b;
      const dy = ev.clientY - ds.startY;
      const dTracks = Math.round(dy / trackHeight);

      const patches = ds.origClips.map(orig => {
        if (mode === "move") {
          const newStart = Math.max(0, snap(orig.startBeat + dBeats));
          const trackIdx = trackIds.indexOf(orig.trackId);
          let newTrackIdx = Math.max(0, Math.min(trackIds.length - 1, trackIdx + dTracks));
          return { id: orig.id, startBeat: newStart, trackId: trackIds[newTrackIdx] };
        } else if (mode === "resize-l") {
          // Shrink from left: keep end fixed
          const end = orig.startBeat + orig.lengthBeats;
          let ns = Math.max(0, snap(orig.startBeat + dBeats));
          if (ns >= end - 0.25) ns = end - 0.25;
          return { id: orig.id, startBeat: ns, lengthBeats: end - ns };
        } else if (mode === "resize-r") {
          let nl = Math.max(0.25, snap(orig.lengthBeats + dBeats));
          return { id: orig.id, lengthBeats: nl };
        }
        return { id: orig.id };
      });
      dispatch({ type: "patchClips", patches });
    };
    const onUp = () => {
      dragState.current = null;
      dispatch({ type: "commitHistory" });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Empty-lane click → deselect; empty-lane drag → marquee
  const onWrapMouseDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest(".clip")) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const scrollLeft = scrollRef.current?.scrollLeft || 0;
    const scrollTop = scrollRef.current?.scrollTop || 0;
    const sx = e.clientX - rect.left + scrollLeft;
    const sy = e.clientY - rect.top + scrollTop;

    dispatch({ type: "selectClips", ids: [] });
    // Select track if click on lane
    const trackIdx = Math.floor(sy / trackHeight);
    if (trackIdx >= 0 && trackIdx < tracks.length) {
      dispatch({ type: "selectTrack", id: tracks[trackIdx].id });
    }

    let started = false;
    const onMove = (ev) => {
      const cx = ev.clientX - rect.left + scrollLeft;
      const cy = ev.clientY - rect.top + scrollTop;
      if (!started && Math.abs(cx - sx) + Math.abs(cy - sy) > 4) started = true;
      if (!started) return;
      const box = {
        left: Math.min(sx, cx),
        top: Math.min(sy, cy),
        width: Math.abs(cx - sx),
        height: Math.abs(cy - sy),
      };
      setMarquee(box);
      // Compute hit clips
      const beatA = box.left / zoom;
      const beatB = (box.left + box.width) / zoom;
      const trackA = Math.floor(box.top / trackHeight);
      const trackB = Math.floor((box.top + box.height) / trackHeight);
      const trackSet = new Set();
      for (let i = trackA; i <= trackB; i++) if (tracks[i]) trackSet.add(tracks[i].id);
      const hitIds = clips
        .filter(c => trackSet.has(c.trackId))
        .filter(c => !(c.startBeat + c.lengthBeats < beatA || c.startBeat > beatB))
        .map(c => c.id);
      dispatch({ type: "selectClips", ids: hitIds });
    };
    const onUp = () => {
      setMarquee(null);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Double-click on lane → create clip with selected sample
  const onWrapDoubleClick = (e) => {
    if (e.target.closest(".clip")) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const scrollLeft = scrollRef.current?.scrollLeft || 0;
    const scrollTop = scrollRef.current?.scrollTop || 0;
    const sx = e.clientX - rect.left + scrollLeft;
    const sy = e.clientY - rect.top + scrollTop;
    const trackIdx = Math.floor(sy / trackHeight);
    if (trackIdx < 0 || trackIdx >= tracks.length) return;
    const trackId = tracks[trackIdx].id;
    let beat = sx / zoom;
    if (snapDivision > 0) beat = Math.round(beat / snapDivision) * snapDivision;
    dispatch({ type: "createClip", trackId, startBeat: Math.max(0, beat) });
  };

  // File drag-and-drop → import the audio onto whichever track it lands on
  const onLaneDragOver = (e) => {
    if (!onDropAudio || !e.dataTransfer) return;
    const hasFile = Array.from(e.dataTransfer.items || []).some(it => it.kind === "file");
    if (!hasFile) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!audioDrag) setAudioDrag(true);
  };
  const onLaneDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setAudioDrag(false);
  };
  const onLaneDrop = (e) => {
    setAudioDrag(false);
    if (!onDropAudio || !e.dataTransfer) return;
    const files = Array.from(e.dataTransfer.files || [])
      .filter(f => f.type.startsWith("audio/") || /\.(wav|mp3|ogg|m4a|flac|aac)$/i.test(f.name));
    if (!files.length) return;
    e.preventDefault();
    const rect = wrapRef.current.getBoundingClientRect();
    const scrollLeft = scrollRef.current?.scrollLeft || 0;
    const scrollTop = scrollRef.current?.scrollTop || 0;
    const sx = e.clientX - rect.left + scrollLeft;
    const sy = e.clientY - rect.top + scrollTop;
    const trackIdx = Math.floor(sy / trackHeight);
    if (trackIdx < 0 || trackIdx >= tracks.length) return;
    let beat = sx / zoom;
    if (snapDivision > 0) beat = Math.round(beat / snapDivision) * snapDivision;
    onDropAudio(files, tracks[trackIdx].id, Math.max(0, beat));
  };

  return (
    <div
      className="lanes-scroll"
      ref={scrollRef}
      onScroll={(e) => onLaneScroll(e.currentTarget.scrollLeft, e.currentTarget.scrollTop)}
    >
      <div
        className={"lanes-inner" + (audioDrag ? " audio-drop" : "")}
        ref={wrapRef}
        style={{ width: innerWidth, height: innerHeight }}
        onMouseDown={onWrapMouseDown}
        onDoubleClick={onWrapDoubleClick}
        onDragOver={onLaneDragOver}
        onDragLeave={onLaneDragLeave}
        onDrop={onLaneDrop}
      >
        <GridBg width={innerWidth} height={innerHeight} zoom={zoom} trackHeight={trackHeight} numTracks={tracks.length} />

        {/* Loop region shading */}
        {loopEnabled && (
          <div
            className="loop-shade"
            style={{ left: loopStart * zoom, width: (loopEnd - loopStart) * zoom }}
          />
        )}

        {/* Lanes (selection highlight) */}
        {tracks.map((t, i) => (
          <div
            key={t.id}
            className={"lane" + (i % 2 === 1 ? " alt" : "") + (selectedTrackId === t.id ? " selected" : "")}
            style={{ top: i * trackHeight, height: trackHeight }}
          />
        ))}

        {/* Clips */}
        {clips.map(clip => {
          const trackIdx = tracks.findIndex(t => t.id === clip.trackId);
          if (trackIdx < 0) return null;
          const track = tracks[trackIdx];
          const sample = samples[clip.sampleId];
          const peaks = waveCache[clip.sampleId]?.peaks;
          return (
            <div
              key={clip.id}
              style={{ position: "absolute", left: 0, right: 0, top: trackIdx * trackHeight, height: trackHeight, pointerEvents: "none" }}
            >
              <div style={{ position: "relative", height: "100%", pointerEvents: "auto" }}>
                <Clip
                  clip={clip}
                  track={track}
                  zoom={zoom}
                  sample={sample}
                  peaks={peaks}
                  selected={selectedClipIds.includes(clip.id)}
                  onSelect={(id, additive) => dispatch({ type: "selectClips", ids: additive ? [...selectedClipIds, id] : [id] })}
                  onMouseDown={beginClipDrag}
                  onContextMenu={onClipContext}
                  height={trackHeight}
                  outlined={outlined}
                />
              </div>
            </div>
          );
        })}

        {/* Playhead */}
        <Playhead engine={engine} zoom={zoom} height={innerHeight} />

        {/* Marquee */}
        {marquee && (
          <div className="marquee" style={{ left: marquee.left, top: marquee.top, width: marquee.width, height: marquee.height }} />
        )}
      </div>
    </div>
  );
}

Object.assign(window, { Lanes, Clip, Playhead });
