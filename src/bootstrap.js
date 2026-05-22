/* bootstrap.js — global-scope bridge
   ----------------------------------------------------------------
   Looper was originally authored as a set of classic <script> tags
   that all shared one global scope (React on `window`, components
   referencing each other as bare globals, etc.).

   Vite bundles every file as an isolated ES module, so we re-publish
   React and its hooks on `window` here. This file is imported first
   in main.jsx, which preserves the original "everything is global"
   contract without having to rewrite each component file.
   ---------------------------------------------------------------- */
import React from "react";
import * as ReactDOMClient from "react-dom/client";

window.React = React;
window.ReactDOM = ReactDOMClient;

// Several files use bare hook names (useState, useEffect, ...) that
// used to leak from one classic script into the next. Re-expose them.
const {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useReducer,
  useLayoutEffect,
} = React;

Object.assign(window, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useReducer,
  useLayoutEffect,
});
