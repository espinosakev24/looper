import React from "react";
/* tweaks.jsx — Tweaks panel for Looper variations */

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "#f43f5e",
  "trackHeight": 64,
  "showWaveforms": true,
  "clipStyle": "solid",
  "rulerStyle": "compact",
  "gridContrast": 1.0
}/*EDITMODE-END*/;

function LooperTweaks({ tweaks, setTweak }) {
  // Apply tweaks via CSS custom props on :root
  React.useEffect(() => {
    const r = document.documentElement;
    r.style.setProperty("--accent", tweaks.accent);
    // Derive accent variants
    const hex = tweaks.accent.replace("#", "");
    const rgb = [0, 1, 2].map(i => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
    r.style.setProperty("--accent-dim", `rgba(${rgb.join(",")},0.18)`);
    r.style.setProperty("--accent-glow", `rgba(${rgb.join(",")},0.35)`);
    r.style.setProperty("--track-h", `${tweaks.trackHeight}px`);

    // Grid contrast
    const c = tweaks.gridContrast;
    r.style.setProperty("--grid-bar", `rgba(255,255,255,${0.08 * c})`);
    r.style.setProperty("--grid-beat", `rgba(255,255,255,${0.025 * c})`);
    r.style.setProperty("--grid-sub", `rgba(255,255,255,${0.008 * c})`);

    // Waveform visibility
    if (!tweaks.showWaveforms) {
      r.style.setProperty("--wave-opacity", "0");
    } else {
      r.style.setProperty("--wave-opacity", "1");
    }

    // Clip outline style
    if (tweaks.clipStyle === "outlined") {
      r.style.setProperty("--clip-fill", "transparent");
      r.style.setProperty("--clip-border", "var(--clip-color)");
    } else {
      r.style.setProperty("--clip-fill", "var(--clip-color)");
      r.style.setProperty("--clip-border", "transparent");
    }
  }, [tweaks]);

  return (
    <TweaksPanel>
      <TweakSection label="Accent" />
      <TweakColor
        label="Color"
        value={tweaks.accent}
        options={["#f43f5e", "#22d3ee", "#a3e635", "#fb923c", "#a78bfa", "#fafafa"]}
        onChange={(v) => setTweak("accent", v)}
      />

      <TweakSection label="Timeline" />
      <TweakRadio
        label="Track density"
        value={String(tweaks.trackHeight)}
        options={["48", "64", "84"]}
        onChange={(v) => setTweak("trackHeight", parseInt(v, 10))}
      />
      <TweakSlider
        label="Grid contrast"
        value={tweaks.gridContrast}
        min={0.4} max={2} step={0.1}
        onChange={(v) => setTweak("gridContrast", v)}
      />

      <TweakSection label="Clips" />
      <TweakToggle
        label="Waveforms"
        value={tweaks.showWaveforms}
        onChange={(v) => setTweak("showWaveforms", v)}
      />
      <TweakRadio
        label="Style"
        value={tweaks.clipStyle}
        options={["solid", "outlined"]}
        onChange={(v) => setTweak("clipStyle", v)}
      />
    </TweaksPanel>
  );
}

Object.assign(window, { LooperTweaks, TWEAK_DEFAULTS });
