import React from "react";
/* app.jsx — main App: state, engine wiring, persistence, shortcuts, mounting */
const H_A = window.LOOPER_HELPERS;
const STORAGE_KEY = "looper.session.v1";

function reducer(state, action) {
  switch (action.type) {
    case "setBPM":
      return { ...state, bpm: action.value };
    case "setLoopEnabled":
      return { ...state, loopEnabled: action.value };
    case "setLoop":
      return { ...state, loopStart: action.start, loopEnd: action.end };
    case "setMetronome":
      return { ...state, metronomeOn: action.value };
    case "setMetronomeVol":
      return { ...state, metronomeVol: action.value };
    case "setMasterVol":
      return { ...state, masterVol: action.value };
    case "setSnap":
      return { ...state, snapDivision: action.value };
    case "setZoom":
      return { ...state, zoom: action.value };

    case "selectTrack":
      return { ...state, selectedTrackId: action.id };
    case "addTrack": {
      const idx = state.tracks.length;
      const t = {
        id: H_A.uid("t"),
        name: `TRACK ${idx + 1}`,
        color: H_A.TRACK_COLORS[idx % H_A.TRACK_COLORS.length],
        vol: 0.8, pan: 0, muted: false, solo: false, armed: false,
      };
      return { ...state, tracks: [...state.tracks, t], selectedTrackId: t.id };
    }
    case "updateTrack": {
      return {
        ...state,
        tracks: state.tracks.map(t => t.id === action.id ? { ...t, ...action.patch } : t),
      };
    }
    case "deleteTrack": {
      const tracks = state.tracks.filter(t => t.id !== action.id);
      const clips = state.clips.filter(c => c.trackId !== action.id);
      return { ...state, tracks, clips, selectedTrackId: tracks[0]?.id || null };
    }
    case "duplicateTrack": {
      const t = state.tracks.find(x => x.id === action.id);
      if (!t) return state;
      const newId = H_A.uid("t");
      const newTrack = { ...t, id: newId, name: t.name + " (copy)" };
      const idx = state.tracks.findIndex(x => x.id === action.id);
      const tracks = [...state.tracks.slice(0, idx + 1), newTrack, ...state.tracks.slice(idx + 1)];
      const newClips = state.clips
        .filter(c => c.trackId === action.id)
        .map(c => ({ ...c, id: H_A.uid("c"), trackId: newId }));
      return { ...state, tracks, clips: [...state.clips, ...newClips], selectedTrackId: newId };
    }

    case "selectClips":
      return { ...state, selectedClipIds: action.ids };
    case "patchClips": {
      const map = new Map(action.patches.map(p => [p.id, p]));
      return {
        ...state,
        clips: state.clips.map(c => map.has(c.id) ? { ...c, ...map.get(c.id) } : c),
      };
    }
    case "updateClip": {
      return {
        ...state,
        clips: state.clips.map(c => c.id === action.id ? { ...c, ...action.patch } : c),
      };
    }
    case "createClip": {
      const id = H_A.uid("c");
      const trackId = action.trackId || state.selectedTrackId || state.tracks[0]?.id;
      if (!trackId) return state;
      const track = state.tracks.find(t => t.id === trackId);
      const sampleId = action.sampleId || H_A.SAMPLE_OPTIONS[0];
      const sample = window.SAMPLES[sampleId];
      const length = action.length || sample?.length || 4;
      const color = action.color || track?.color || H_A.CLIP_COLORS[0];
      const newClip = {
        id,
        trackId,
        sampleId,
        startBeat: action.startBeat || 0,
        lengthBeats: length,
        color,
        name: action.name || sample?.name || "Clip",
        muted: false,
      };
      return { ...state, clips: [...state.clips, newClip], selectedClipIds: [id] };
    }
    case "duplicateSelected": {
      if (state.selectedClipIds.length === 0) return state;
      const targets = state.clips.filter(c => state.selectedClipIds.includes(c.id));
      const dups = targets.map(c => ({
        ...c,
        id: H_A.uid("c"),
        startBeat: c.startBeat + c.lengthBeats,
      }));
      return { ...state, clips: [...state.clips, ...dups], selectedClipIds: dups.map(d => d.id) };
    }
    case "deleteSelected": {
      if (state.selectedClipIds.length === 0) return state;
      return {
        ...state,
        clips: state.clips.filter(c => !state.selectedClipIds.includes(c.id)),
        selectedClipIds: [],
      };
    }
    case "muteSelected": {
      if (state.selectedClipIds.length === 0) return state;
      const set = new Set(state.selectedClipIds);
      // toggle based on first selected
      const first = state.clips.find(c => set.has(c.id));
      const next = !first?.muted;
      return {
        ...state,
        clips: state.clips.map(c => set.has(c.id) ? { ...c, muted: next } : c),
      };
    }
    case "splitAtPlayhead": {
      const beat = action.beat;
      const newClips = [];
      const newSelected = [];
      for (const c of state.clips) {
        if (state.selectedClipIds.length > 0 && !state.selectedClipIds.includes(c.id)) {
          newClips.push(c);
          continue;
        }
        const end = c.startBeat + c.lengthBeats;
        if (beat > c.startBeat + 0.05 && beat < end - 0.05) {
          const left = { ...c, lengthBeats: beat - c.startBeat };
          const right = { ...c, id: H_A.uid("c"), startBeat: beat, lengthBeats: end - beat };
          newClips.push(left, right);
          newSelected.push(left.id, right.id);
        } else {
          newClips.push(c);
        }
      }
      return { ...state, clips: newClips, selectedClipIds: newSelected.length ? newSelected : state.selectedClipIds };
    }
    case "loopSelection": {
      const sel = state.clips.filter(c => state.selectedClipIds.includes(c.id));
      if (sel.length === 0) return state;
      const start = sel.reduce((m, c) => Math.min(m, c.startBeat), Infinity);
      const end = sel.reduce((m, c) => Math.max(m, c.startBeat + c.lengthBeats), 0);
      // Snap to 1/4 beats just to keep things tidy
      const s = Math.max(0, Math.round(start * 4) / 4);
      const e = Math.max(s + 0.25, Math.round(end * 4) / 4);
      return { ...state, loopStart: s, loopEnd: e, loopEnabled: true };
    }
    case "selectAll":
      return { ...state, selectedClipIds: state.clips.map(c => c.id) };
    case "cycleColor": {
      if (state.selectedClipIds.length === 0) return state;
      const sel = state.clips.filter(c => state.selectedClipIds.includes(c.id));
      const first = sel[0];
      const idx = H_A.CLIP_COLORS.indexOf(first.color);
      const next = H_A.CLIP_COLORS[(idx + 1) % H_A.CLIP_COLORS.length];
      return {
        ...state,
        clips: state.clips.map(c => state.selectedClipIds.includes(c.id) ? { ...c, color: next } : c),
      };
    }
    case "replaceState":
      return { ...action.state };
    default:
      return state;
  }
}

// History wrapper — undo/redo stacks
function useHistory(initial) {
  const [state, setState] = useState(initial);
  const history = useRef({ past: [], future: [] });
  const lastSnapshot = useRef(initial);

  const dispatch = useCallback((action) => {
    setState(prev => {
      const next = reducer(prev, action);
      // Snapshot for undo on history-worthy actions
      const HISTORY_ACTIONS = new Set([
        "addTrack", "deleteTrack", "duplicateTrack",
        "createClip", "duplicateSelected", "deleteSelected",
        "muteSelected", "splitAtPlayhead", "cycleColor",
        "updateClip", "commitHistory",
      ]);
      if (HISTORY_ACTIONS.has(action.type)) {
        history.current.past.push(lastSnapshot.current);
        if (history.current.past.length > 50) history.current.past.shift();
        history.current.future = [];
        lastSnapshot.current = next;
      }
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setState(prev => {
      if (history.current.past.length === 0) return prev;
      const last = history.current.past.pop();
      history.current.future.push(prev);
      lastSnapshot.current = last;
      return last;
    });
  }, []);

  const redo = useCallback(() => {
    setState(prev => {
      if (history.current.future.length === 0) return prev;
      const next = history.current.future.pop();
      history.current.past.push(prev);
      lastSnapshot.current = next;
      return next;
    });
  }, []);

  return [state, dispatch, undo, redo];
}

function App() {
  const engineRef = useRef(null);
  if (!engineRef.current) engineRef.current = new window.AudioEngine();
  const engine = engineRef.current;

  // Tweaks
  const [tweaks, setTweak] = useTweaks(window.TWEAK_DEFAULTS);

  // Load saved or default session
  const [initialSession] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.version === 1) {
          parsed.selectedClipIds = [];
          if (!parsed.selectedTrackId && parsed.tracks?.[0]) parsed.selectedTrackId = parsed.tracks[0].id;
          return parsed;
        }
      }
    } catch (e) {}
    return H_A.buildDefaultSession();
  });

  const [state, dispatch, undo, redo] = useHistory(initialSession);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [recording, setRecording] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [toast, setToast] = useState(null);
  const [ctx, setCtx] = useState(null); // {x, y, items, ...}
  const [engineReady, setEngineReady] = useState(false);

  // Engine init on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      await engine.init();
      if (!mounted) return;
      engine.setState({
        tracks: state.tracks,
        clips: state.clips,
        bpm: state.bpm,
        loopStart: state.loopStart,
        loopEnd: state.loopEnd,
        loopEnabled: state.loopEnabled,
        metronomeOn: state.metronomeOn,
        metronomeVol: state.metronomeVol,
        masterVol: state.masterVol,
      });
      setEngineReady(true);
    })();
    return () => { mounted = false; };
  }, []);

  // Sync state → engine
  useEffect(() => {
    if (!engineReady) return;
    engine.setState({
      tracks: state.tracks,
      clips: state.clips,
      bpm: state.bpm,
      loopStart: state.loopStart,
      loopEnd: state.loopEnd,
      loopEnabled: state.loopEnabled,
      metronomeOn: state.metronomeOn,
      metronomeVol: state.metronomeVol,
      masterVol: state.masterVol,
    });
  }, [state, engineReady]);

  // Force re-render when engine playback state changes
  const [, forceTick] = useState(0);
  useEffect(() => engine.addListener(() => forceTick(t => t + 1)), []);

  // Persistence
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const out = { ...state };
        delete out.selectedClipIds;
        out.version = 1;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
      } catch (e) {}
    }, 300);
    return () => clearTimeout(t);
  }, [state]);

  // Compute total beats (max of clip ends + buffer, min 64)
  const totalBeats = Math.max(
    64,
    Math.ceil((state.clips.reduce((m, c) => Math.max(m, c.startBeat + c.lengthBeats), 0) + 8) / 4) * 4,
    state.loopEnd + 4,
  );
  const trackHeight = tweaks.trackHeight || 64;

  // Scroll sync between sidebar and lanes
  const lanesScrollRef = useRef(null);
  const headersScrollRef = useRef(null);
  const onLaneScroll = (sl, st) => {
    setScrollLeft(sl);
    if (headersScrollRef.current && headersScrollRef.current.scrollTop !== st) {
      headersScrollRef.current.scrollTop = st;
    }
  };

  // Transport actions
  const onPlay = async () => { await engine.play(); };
  const onPause = () => engine.pause();
  const onStop = () => engine.stop();
  const onRecord = () => {
    setRecording(r => !r);
    setToast(recording ? "Recording stopped" : "Recording — demo only (no input wired)");
    setTimeout(() => setToast(null), 1800);
  };

  // Toast helper
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(t => (t === msg ? null : t)), 1600);
  };

  // Audio import — decode wav/mp3 files and drop them in as looping clips
  const addAudioFiles = async (files, trackId, startBeat) => {
    const tid = trackId || state.selectedTrackId || state.tracks[0]?.id;
    if (!tid || !files.length) return;
    let placeBeat = Math.max(0, startBeat || 0);
    let ok = 0, failed = 0;
    for (const file of files) {
      try {
        const { id, length } = await engine.importAudioFile(file);
        dispatch({ type: "createClip", trackId: tid, sampleId: id, startBeat: placeBeat, length });
        placeBeat += length;
        ok++;
      } catch (err) {
        failed++;
      }
    }
    if (ok && !failed) showToast(ok === 1 ? "Audio clip added" : `${ok} audio clips added`);
    else if (ok && failed) showToast(`${ok} added · ${failed} failed`);
    else showToast("Couldn't import — unsupported audio file");
  };

  const onImportAudio = () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "audio/*,.wav,.mp3,.ogg,.m4a,.flac,.aac";
    inp.multiple = true;
    inp.onchange = (e) => {
      addAudioFiles(Array.from(e.target.files || []), state.selectedTrackId, Math.floor(engine.getCurrentBeat()));
    };
    inp.click();
  };

  // Stop the browser from navigating away when a file is dropped on the page
  useEffect(() => {
    const prevent = (e) => e.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  // Export/Import
  const onExport = () => {
    const out = { ...state, version: 1 };
    delete out.selectedClipIds;
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `looper-session-${Date.now()}.json`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Session exported");
  };
  const onImport = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "application/json,.json";
    inp.onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const parsed = JSON.parse(r.result);
          if (!parsed.tracks || !parsed.clips) throw new Error("invalid");
          dispatch({ type: "replaceState", state: { ...parsed, selectedClipIds: [] } });
          showToast("Session imported");
        } catch (err) {
          showToast("Import failed — invalid session");
        }
      };
      r.readAsText(f);
    };
    inp.click();
  };
  const onClear = () => {
    if (!confirm("Clear all clips and tracks?")) return;
    dispatch({ type: "replaceState", state: H_A.buildDefaultSession() });
    showToast("Session reset");
  };

  // Context menu builders
  const openClipContext = (e, clip) => {
    if (!state.selectedClipIds.includes(clip.id)) dispatch({ type: "selectClips", ids: [clip.id] });
    const sel = [clip.id];
    setCtx({
      x: e.clientX, y: e.clientY,
      header: `CLIP · ${clip.name || ""}`,
      currentColor: clip.color,
      currentSample: clip.sampleId,
      onColorPick: (c) => dispatch({ type: "updateClip", id: clip.id, patch: { color: c } }),
      onSamplePick: (sid) => {
        const sample = window.SAMPLES[sid];
        dispatch({ type: "updateClip", id: clip.id, patch: { sampleId: sid, name: sample?.name || clip.name } });
        engine.previewSample(sid);
      },
      colors: H_A.CLIP_COLORS,
      samples: [
        ...H_A.SAMPLE_OPTIONS.map(id => ({ id, ...window.SAMPLES[id] })),
        ...Object.keys(window.SAMPLES)
          .filter(id => window.SAMPLES[id] && window.SAMPLES[id].kind === "audio")
          .map(id => ({ id, ...window.SAMPLES[id] })),
      ],
      items: [
        { label: "Duplicate", kbd: "D", onClick: () => dispatch({ type: "duplicateSelected" }) },
        { label: clip.muted ? "Unmute" : "Mute", onClick: () => dispatch({ type: "muteSelected" }) },
        { label: "Split at playhead", kbd: "S", onClick: () => dispatch({ type: "splitAtPlayhead", beat: engine.getCurrentBeat() }) },
        { label: "Loop this region", kbd: "⇧L", onClick: () => { dispatch({ type: "loopSelection" }); showToast("Loop set to selection"); } },
        { label: "Preview", onClick: () => engine.previewSample(clip.sampleId) },
        { sep: true },
        { label: "Delete", kbd: "Del", danger: true, onClick: () => dispatch({ type: "deleteSelected" }) },
      ],
    });
  };
  const openTrackContext = (e, track) => {
    setCtx({
      x: e.clientX, y: e.clientY,
      header: `TRACK · ${track.name}`,
      currentColor: track.color,
      onColorPick: (c) => dispatch({ type: "updateTrack", id: track.id, patch: { color: c } }),
      colors: H_A.TRACK_COLORS,
      items: [
        { label: "Duplicate track", onClick: () => dispatch({ type: "duplicateTrack", id: track.id }) },
        { label: "Add clip here", onClick: () => dispatch({ type: "createClip", trackId: track.id, startBeat: Math.floor(engine.getCurrentBeat()) }) },
        { sep: true },
        { label: "Delete track", danger: true, onClick: () => { if (confirm(`Delete "${track.name}" and ${state.clips.filter(c => c.trackId === track.id).length} clip(s)?`)) dispatch({ type: "deleteTrack", id: track.id }); } },
      ],
    });
  };

  // Keyboard shortcuts
  H_A.useKeyboard({
    " ": (e) => { if (e.shiftKey) engine.stop(); else if (engine.playing) engine.pause(); else engine.play(); },
    "r": () => onRecord(),
    "l": () => dispatch({ type: "setLoopEnabled", value: !state.loopEnabled }),
    "shift+l": () => {
      if (state.selectedClipIds.length === 0) {
        showToast("Select clips first to loop their region");
      } else {
        dispatch({ type: "loopSelection" });
        showToast("Loop set to selection");
      }
    },
    "m": () => dispatch({ type: "setMetronome", value: !state.metronomeOn }),
    "s": () => dispatch({ type: "splitAtPlayhead", beat: engine.getCurrentBeat() }),
    "d": () => dispatch({ type: "duplicateSelected" }),
    "delete": () => dispatch({ type: "deleteSelected" }),
    "backspace": () => dispatch({ type: "deleteSelected" }),
    "mod+z": () => undo(),
    "mod+shift+z": () => redo(),
    "mod+a": () => dispatch({ type: "selectAll" }),
    "f": () => {
      // Zoom to fit loop region in available width
      const ww = window.innerWidth - 240;
      const targetZoom = Math.max(6, Math.min(80, ww / Math.max(4, state.loopEnd - state.loopStart)));
      dispatch({ type: "setZoom", value: Math.round(targetZoom) });
      if (lanesScrollRef.current) lanesScrollRef.current.scrollLeft = state.loopStart * targetZoom;
    },
    "+": () => dispatch({ type: "setZoom", value: Math.min(80, state.zoom + 4) }),
    "=": () => dispatch({ type: "setZoom", value: Math.min(80, state.zoom + 4) }),
    "-": () => dispatch({ type: "setZoom", value: Math.max(6, state.zoom - 4) }),
    "tab": () => dispatch({ type: "cycleColor" }),
    "arrowup": () => {
      const idx = state.tracks.findIndex(t => t.id === state.selectedTrackId);
      const next = state.tracks[Math.max(0, idx - 1)];
      if (next) dispatch({ type: "selectTrack", id: next.id });
    },
    "arrowdown": () => {
      const idx = state.tracks.findIndex(t => t.id === state.selectedTrackId);
      const next = state.tracks[Math.min(state.tracks.length - 1, idx + 1)];
      if (next) dispatch({ type: "selectTrack", id: next.id });
    },
    "?": () => setShowHelp(true),
    "/": (e) => { if (e.shiftKey) setShowHelp(true); else return false; },
    "escape": () => { setShowHelp(false); setCtx(null); dispatch({ type: "selectClips", ids: [] }); },
  });

  return (
    <div className="app">
      <Transport
        engine={engine}
        state={{ ...state, recording }}
        dispatch={dispatch}
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onRecord={onRecord}
        onShowHelp={() => setShowHelp(true)}
        onExport={onExport}
        onImport={onImport}
        onImportAudio={onImportAudio}
        onClear={onClear}
      />

      <div className="workspace">
        <TracksSidebar
          tracks={state.tracks}
          selectedTrackId={state.selectedTrackId}
          dispatch={dispatch}
          engine={engine}
          onAddTrack={() => dispatch({ type: "addTrack" })}
          onTrackContext={openTrackContext}
          scrollRef={headersScrollRef}
        />

        <div className="timeline-col">
          <Ruler
            width={totalBeats * state.zoom}
            zoom={state.zoom}
            scrollLeft={scrollLeft}
            loopStart={state.loopStart}
            loopEnd={state.loopEnd}
            loopEnabled={state.loopEnabled}
            onSeek={(b) => engine.seek(b)}
            onLoopChange={(s, e) => dispatch({ type: "setLoop", start: s, end: e })}
          />
          <div className="lanes-wrap">
            <Lanes
              tracks={state.tracks}
              clips={state.clips}
              selectedClipIds={state.selectedClipIds}
              selectedTrackId={state.selectedTrackId}
              zoom={state.zoom}
              engine={engine}
              samples={window.SAMPLES}
              waveCache={engine.waveCache}
              snapDivision={state.snapDivision}
              loopStart={state.loopStart}
              loopEnd={state.loopEnd}
              loopEnabled={state.loopEnabled}
              dispatch={dispatch}
              onClipContext={openClipContext}
              onDropAudio={addAudioFiles}
              onLaneScroll={onLaneScroll}
              scrollRef={lanesScrollRef}
              outlined={tweaks.clipStyle === "outlined"}
              totalBeats={totalBeats}
              trackHeight={trackHeight}
            />
          </div>
        </div>
      </div>

      <StatusBar state={state} engine={engine} samples={window.SAMPLES} clipCount={state.clips.length} dispatch={dispatch} />

      {showHelp && <HelpOverlay onClose={() => setShowHelp(false)} />}
      {ctx && <ContextMenu {...ctx} onClose={() => setCtx(null)} />}
      {toast && <Toast message={toast} />}
      <LooperTweaks tweaks={tweaks} setTweak={setTweak} />
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
