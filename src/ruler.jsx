import React from "react";
/* ruler.jsx — bar/beat ruler with loop brace */
const H_R = window.LOOPER_HELPERS;

function Ruler({ width, zoom, scrollLeft, loopStart, loopEnd, loopEnabled, onSeek, onLoopChange }) {
  const ref = useRef(null);

  // Determine spacing of bar labels by zoom
  let labelEvery = 1; // bars
  if (zoom < 10) labelEvery = 8;
  else if (zoom < 16) labelEvery = 4;
  else if (zoom < 28) labelEvery = 2;

  const totalBeats = width / zoom;
  const totalBars = Math.ceil(totalBeats / 4);

  const labels = [];
  for (let bar = 0; bar < totalBars; bar++) {
    if (bar % labelEvery === 0) {
      labels.push(
        <div key={`l${bar}`} className="ruler-label" style={{ left: bar * 4 * zoom }}>{bar + 1}</div>
      );
    }
  }

  // Ticks: bar lines (full height) and beat lines (half)
  const ticks = [];
  // Limit ticks to visible range + buffer for perf
  const visStart = Math.max(0, Math.floor(scrollLeft / zoom) - 8);
  const visEnd = Math.min(totalBeats, Math.ceil((scrollLeft + (ref.current?.clientWidth || 1600)) / zoom) + 8);
  for (let b = visStart; b <= visEnd; b++) {
    const x = b * zoom;
    if (b % 4 === 0) ticks.push(<div key={`tb${b}`} className="ruler-tick" style={{ left: x }} />);
    else ticks.push(<div key={`tb${b}`} className="ruler-tick beat" style={{ left: x }} />);
  }

  // Mouse down on ruler:
  // - Plain click (no drag) → seek to that beat
  // - Drag (>3px) → define a new loop region from start beat to current beat
  // - Drag on existing brace handles still resizes (they call onBraceMouseDown)
  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    const rect = ref.current.getBoundingClientRect();
    const startX = e.clientX;
    const startBeatRaw = (startX - rect.left + scrollLeft) / zoom;
    const snap = (b) => Math.round(b * 4) / 4; // 16th-note snap
    const startBeat = Math.max(0, snap(startBeatRaw));
    let dragged = false;

    const onMove = (ev) => {
      const dx = Math.abs(ev.clientX - startX);
      if (!dragged && dx > 3) dragged = true;
      if (!dragged) return;
      const curBeat = Math.max(0, snap((ev.clientX - rect.left + scrollLeft) / zoom));
      const a = Math.min(startBeat, curBeat);
      const b = Math.max(startBeat, curBeat);
      if (b - a >= 0.25) onLoopChange(a, b);
    };
    const onUp = (ev) => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (!dragged) {
        // Treat as click → seek
        onSeek(Math.max(0, startBeatRaw));
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Drag the loop brace
  const onBraceMouseDown = (e, mode) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = ref.current.getBoundingClientRect();
    const startX = e.clientX;
    const startBeat = (startX - rect.left + scrollLeft) / zoom;
    const orig = { start: loopStart, end: loopEnd };
    const onMove = (ev) => {
      const x = ev.clientX - rect.left + scrollLeft;
      const beat = Math.max(0, x / zoom);
      const snap = (b) => Math.round(b * 4) / 4; // 16th note snap
      if (mode === "move") {
        const delta = beat - startBeat;
        const len = orig.end - orig.start;
        let ns = snap(orig.start + delta);
        ns = Math.max(0, ns);
        onLoopChange(ns, ns + len);
      } else if (mode === "left") {
        let ns = snap(beat);
        ns = Math.max(0, Math.min(orig.end - 0.25, ns));
        onLoopChange(ns, orig.end);
      } else if (mode === "right") {
        let ne = snap(beat);
        ne = Math.max(orig.start + 0.25, ne);
        onLoopChange(orig.start, ne);
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="ruler" ref={ref} onMouseDown={handleMouseDown}>
      <div className="ruler-inner" style={{ width, transform: `translateX(${-scrollLeft}px)` }}>
        {ticks}
        {labels}
        {/* Loop brace */}
        <div
          className="loop-brace"
          style={{
            left: loopStart * zoom,
            width: (loopEnd - loopStart) * zoom,
            opacity: loopEnabled ? 0.95 : 0.4,
          }}
          onMouseDown={(e) => onBraceMouseDown(e, "move")}
        >
          <div className="loop-brace-handle l" onMouseDown={(e) => onBraceMouseDown(e, "left")} />
          <div className="loop-brace-handle r" onMouseDown={(e) => onBraceMouseDown(e, "right")} />
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { Ruler });
