/* main.jsx — Vite entry point
   ----------------------------------------------------------------
   These imports run in order. `bootstrap.js` must come first so that
   React (and the shared hooks) are on `window` before any component
   file evaluates. The remaining order mirrors the original
   index.html <script> tag order — each file publishes its exports
   onto `window`, and later files read them from there.
   ---------------------------------------------------------------- */
import "./bootstrap.js";
import "./styles.css";

import "./audio-engine.js";
import "./helpers.jsx";
import "./tweaks-panel.jsx";
import "./tweaks.jsx";
import "./transport-bar.jsx";
import "./tracks-sidebar.jsx";
import "./ruler.jsx";
import "./lanes.jsx";
import "./overlays.jsx";
import "./app.jsx";
