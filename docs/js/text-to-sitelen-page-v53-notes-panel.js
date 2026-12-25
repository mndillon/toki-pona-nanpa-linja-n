import SitelenRenderer, { NanpaParser } from "./renderer-fontuploads-renderer-preview-bottom-detect-final-fixed-yearless-datetime.js?v=317";
import {
  createSitelenFontPairController,
  TEXT_FONT_OPTION_SITELEN,
  TEXT_FONT_OPTION_NANPA_LINJA_N
} from "./sitelen-font-pair-controller-merged-updated-font-label.js?v=30";

import { CartoucheApi } from './cartouche-api-v3-previewdesc.js?v=35';

// Loaded after the first render (or on first use): none of it is needed to
// draw sitelen pona. The voice API alone pulls in a second renderer copy.
let audioModules = null;
let audioModulesPromise = null;
function loadAudioModules() {
  if (!audioModulesPromise) {
    audioModulesPromise = Promise.all([
      import('./toki-pona-voice-api.js?v=92'),
      import('./sitelen-audio-plan.js?v=85')
    ]).then(([voiceApi, audioPlan]) => {
      audioModules = { ...audioPlan, createTokiPonaVoice: voiceApi.createTokiPonaVoice };
      return audioModules;
    }).catch((err) => {
      audioModulesPromise = null;
      throw err;
    });
  }
  return audioModulesPromise;
}

const PDF_LIB_URL = "./vendor/pdf-lib.min.js?v=49";
let pdfLibPromise = null;
function ensurePdfLibLoaded() {
  if (window.PDFLib) return Promise.resolve();
  if (!pdfLibPromise) {
    pdfLibPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PDF_LIB_URL;
      script.onload = () => resolve();
      script.onerror = () => {
        pdfLibPromise = null;
        script.remove();
        reject(new Error("PDF support could not be loaded. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return pdfLibPromise;
}

let pageMap = new Map();

"use strict";

function setStartupLoadingMessage(message) {
  const label = document.getElementById("loadingVeilLabel");
  if (label && message != null) label.textContent = String(message);
}

function hideStartupLoading() {
  document.body.classList.add("shellReady");

  try { window.__stopStartupLoadingIndicator?.(); } catch {}

  const veil = document.getElementById("loadingVeil");
  if (!veil) return;

  veil.classList.add("ready");

  window.setTimeout(() => {
try { veil.remove(); } catch {}
  }, 300);
}


const elSrStatus = document.getElementById("appSrStatus");
function announceStatus(msg) {
  if (!elSrStatus) return;
  elSrStatus.textContent = String(msg ?? "");
}
function showAlertAndAnnounce(msg) {
  const s = String(msg ?? "Unknown error");
  announceStatus(s);
  alert(s);
}
function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

const QUOTED_TEXT_FONT_DEBUG = true;
try {
  window.__ttsQuotedFontDebugInstalled = true;
  window.__ttsQuotedFontDebugVersion = "v6-hardcoded-liberation-face-fix";
  console.warn("[tts-quoted-font-debug] installed", {
    version: window.__ttsQuotedFontDebugVersion,
    href: window.location.href
  });
} catch {}

function quotedFontDebug(...args) {
  if (!QUOTED_TEXT_FONT_DEBUG) return;
  try { console.warn("[tts-quoted-font-debug]", ...args); } catch {}
}

function quotedFontWarn(...args) {
  try { console.warn("[tts-quoted-font-debug]", ...args); } catch {}
}

function quotedFontCloneForLog(value) {
  try { return JSON.parse(JSON.stringify(value)); }
  catch { return value; }
}

function quotedFontFaceForFamily(family, preset = null) {
  const fam = String(family ?? "").trim();
  if (!fam) return null;

  // HARD FIX: do not rely on preset.faces or controller state for the
  // built-in Liberation quoted-text aliases.  These must always resolve
  // to a concrete font file when the selected family is one of the
  // vector-safe Liberation families.
  const directFaceByFamily = {
    "TP-Vector-Liberation-Sans-Font": {
      family: "TP-Vector-Liberation-Sans-Font",
      url: "./fonts/LiberationSans-Regular.ttf",
      format: "truetype",
      sample: "Hello"
    },
    "TP-Vector-Liberation-Serif-Font": {
      family: "TP-Vector-Liberation-Serif-Font",
      url: "./fonts/LiberationSerif-Regular.ttf",
      format: "truetype",
      sample: "Hello"
    },
    "TP-Vector-Liberation-Mono-Font": {
      family: "TP-Vector-Liberation-Mono-Font",
      url: "./fonts/LiberationMono-Regular.ttf",
      format: "truetype",
      sample: "Hello"
    }
  };

  const directFace = directFaceByFamily[fam];
  if (directFace) {
    quotedFontDebug("quotedFontFaceForFamily DIRECT HARD-CODED VECTOR FACE", {
      family: fam,
      face: quotedFontCloneForLog(directFace)
    });
    return directFace;
  }

  const livePreset = preset || (() => { try { return getActiveFontPreset(); } catch { return null; } })();
  const selectKey = (() => {
    try { return document.getElementById("appScriptPresetSel")?.value || null; }
    catch { return null; }
  })();

  // IMPORTANT: getActiveFontPreset() may return a controller-normalized/dynamic
  // preset object that does not carry the static preset.faces array.  The
  // Liberation fallback faces live in RENDER_FONT_PRESETS, so search both the
  // live preset and the static registry entry.
  const candidates = [
    livePreset,
    livePreset?.key ? RENDER_FONT_PRESETS?.[livePreset.key] : null,
    selectKey ? RENDER_FONT_PRESETS?.[selectKey] : null
  ].filter(Boolean);

  const seen = new Set();
  for (const p of candidates) {
    if (seen.has(p)) continue;
    seen.add(p);
    const faces = Array.isArray(p?.faces) ? p.faces : [];
    const face = faces.find(face => String(face?.family ?? "") === fam);
    if (face) return face;
  }

  return null;
}

function quotedFontCssCheck(family, px = null, sample = "Hello") {
  try {
    if (!document.fonts || !family) return null;
    const size = Math.max(8, Number(px ?? getFontPx?.() ?? 56));
    return document.fonts.check(`${size}px "${family}"`, String(sample ?? "Hello"));
  } catch {
    return null;
  }
}

function quotedFontDebugState(label, extra = {}) {
  try {
    const preset = getActiveFontPreset?.();
    const optionKey = getSelectedTextFontOptionKey?.();
    const normalizedOptionKey = normalizeTextFontOptionKey?.(optionKey);
    const resolvedLiteralFamily = resolveLiteralFontFamily?.(optionKey, preset);
    const controllerRoles = sitelenFontController?.buildFontRoles?.();
    const face = quotedFontFaceForFamily(resolvedLiteralFamily, preset);
    quotedFontDebug(label, {
      selectedRaw: document.getElementById("appTextFontSel")?.value ?? null,
      optionKey,
      normalizedOptionKey,
      resolvedLiteralFamily,
      presetKey: preset?.key ?? null,
      presetLabel: preset?.label ?? null,
      face: face ? quotedFontCloneForLog(face) : null,
      fontCssCheck: quotedFontCssCheck(resolvedLiteralFamily, getFontPx?.(), face?.sample || "Hello"),
      controllerRoles: controllerRoles ? quotedFontCloneForLog(controllerRoles) : null,
      ...extra
    });
  } catch (err) {
    quotedFontWarn(label, "debug-state-failed", err);
  }
}




const FONT_FAMILY_TEXT = "TP-Nasin-Nanpa-Font";
const FONT_FAMILY_CARTOUCHE = "TP-Cartouche-Font";
const FONT_FAMILY_LITERAL = "Patrick-Head-Font";
const FONT_FAMILY_LITERAL_CARTOUCHE = "TP-Nasin-Nanpa-Literal-Cartouche-Font";
const FONT_FAMILY_LIBERATION_SANS = "TP-Vector-Liberation-Sans-Font";
const FONT_FAMILY_LIBERATION_SERIF = "TP-Vector-Liberation-Serif-Font";
const FONT_FAMILY_LIBERATION_MONO = "TP-Vector-Liberation-Mono-Font";

// Direct vector-safe face map for quoted-text browser-font aliases.
// This is deliberately independent of preset.faces/controller state so
// Arial/Times/Courier/system-ui can always resolve to real font files.
const VECTOR_SAFE_LITERAL_FONT_FACE_BY_FAMILY = Object.freeze({
  [FONT_FAMILY_LIBERATION_SANS]: {
    family: FONT_FAMILY_LIBERATION_SANS,
    url: "./fonts/LiberationSans-Regular.ttf",
    format: "truetype",
    sample: "Hello"
  },
  [FONT_FAMILY_LIBERATION_SERIF]: {
    family: FONT_FAMILY_LIBERATION_SERIF,
    url: "./fonts/LiberationSerif-Regular.ttf",
    format: "truetype",
    sample: "Hello"
  },
  [FONT_FAMILY_LIBERATION_MONO]: {
    family: FONT_FAMILY_LIBERATION_MONO,
    url: "./fonts/LiberationMono-Regular.ttf",
    format: "truetype",
    sample: "Hello"
  }
});

const RENDER_FONT_PRESETS = {
  nasinNanpa: {
    key: "nasinNanpa",
    label: "nasin nanpa predefined",
    parserMode: "sitelen-seli-kiwen",
    textFamily: FONT_FAMILY_TEXT,
    cartoucheFamily: FONT_FAMILY_CARTOUCHE,
    literalFamily: FONT_FAMILY_LITERAL,
    literalCartoucheFamily: FONT_FAMILY_LITERAL_CARTOUCHE,
    settings: {
      literalCartoucheRuleClipScale: 0.24985,
      literalCartoucheRuleClipStrategy: "leftCap",
      literalCartoucheLeftCapClipRatio: 0.90
    },
    literalOptions: [
      [TEXT_FONT_OPTION_SITELEN, "sitelen font"],
      [TEXT_FONT_OPTION_NANPA_LINJA_N, "nanpa-linja-n"],
      [FONT_FAMILY_LITERAL, "Patrick Hand"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Courier New", "Courier New"],
      ["system-ui", "system-ui"],
    ],
    pdfTextFontUrl: "./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-v5.otf",
    pdfCartoucheFontUrl: "./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-nanpa-linja-n-good-kasi.otf",
    faces: [
      {
        family: FONT_FAMILY_TEXT,
        url: "./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-v5.otf",
        format: "opentype",
        sample: String.fromCodePoint(0xF196C)
      },
      {
        family: FONT_FAMILY_LITERAL_CARTOUCHE,
        url: "./fonts/nasin-nanpa-4.0.2-Helvetica.otf",
        format: "opentype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_CARTOUCHE,
        url: "./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-nanpa-linja-n-good-kasi.otf",
        format: "opentype",
        sample: String.fromCodePoint(0xF1990)
      },
      {
        family: FONT_FAMILY_LITERAL,
        url: "./fonts/PatrickHand-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SANS,
        url: "./fonts/LiberationSans-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SERIF,
        url: "./fonts/LiberationSerif-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_MONO,
        url: "./fonts/LiberationMono-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      }
    ]
  },
  sitelenSeliKiwen: {
    key: "sitelenSeliKiwen",
    label: "sitelen seli kiwen predefined",
    parserMode: "sitelen-seli-kiwen",
    textFamily: "SSK-Juniko",
    cartoucheFamily: "SSK-Juniko-Cartouche",
    literalFamily: FONT_FAMILY_LITERAL,
    literalCartoucheFamily: "SSK-Juniko",
    settings: {
      literalCartoucheRuleClipScale: 0.0,
      literalCartoucheRuleClipStrategy: "none"
    },
    literalOptions: [
      [TEXT_FONT_OPTION_SITELEN, "sitelen font"],
      [TEXT_FONT_OPTION_NANPA_LINJA_N, "nanpa-linja-n"],
      [FONT_FAMILY_LITERAL, "Patrick Hand"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Courier New", "Courier New"],
      ["system-ui", "system-ui"],
    ],
    pdfTextFontUrl: "./fonts/sitelenselikiwenjuniko.ttf",
    pdfCartoucheFontUrl: "./fonts/sitelenselikiwenjuniko-nanpa-linja-n-good-kasi.ttf",
    faces: [
      {
        family: "SSK-Juniko",
        url: "./fonts/sitelenselikiwenjuniko.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF196C)
      },
      {
        family: "SSK-Juniko-Cartouche",
        url: "./fonts/sitelenselikiwenjuniko-nanpa-linja-n-good-kasi.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF1990)
      },
      {
        family: FONT_FAMILY_LITERAL,
        url: "./fonts/PatrickHand-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SANS,
        url: "./fonts/LiberationSans-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SERIF,
        url: "./fonts/LiberationSerif-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_MONO,
        url: "./fonts/LiberationMono-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      }
    ]
  },
  fairfaxHd: {
    key: "fairfaxHd",
    label: "FairfaxHD predefined",
    parserMode: "sitelen-seli-kiwen",
    textFamily: "fairfaxHd",
    cartoucheFamily: "fairfaxHd-Cartouche",
    literalFamily: FONT_FAMILY_LITERAL,
    literalCartoucheFamily: "fairfaxHd",
    settings: {
      literalCartoucheRuleClipScale: 0.9,
      literalCartoucheRuleClipStrategy: "compound"
    },
    literalOptions: [
      [TEXT_FONT_OPTION_SITELEN, "sitelen font"],
      [TEXT_FONT_OPTION_NANPA_LINJA_N, "nanpa-linja-n"],
      [FONT_FAMILY_LITERAL, "Patrick Hand"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Courier New", "Courier New"],
      ["system-ui", "system-ui"],
    ],
    pdfTextFontUrl: "./fonts/FairfaxHD.ttf",
    pdfCartoucheFontUrl: "./fonts/FairfaxHD-nanpa-linja-n-good-kasi.ttf",
    faces: [
      {
        family: "fairfaxHd",
        url: "./fonts/FairfaxHD.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF196C)
      },
      {
        family: "fairfaxHd-Cartouche",
        url: "./fonts/FairfaxHD-nanpa-linja-n-good-kasi.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF1990)
      },
      {
        family: FONT_FAMILY_LITERAL,
        url: "./fonts/PatrickHand-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SANS,
        url: "./fonts/LiberationSans-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SERIF,
        url: "./fonts/LiberationSerif-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_MONO,
        url: "./fonts/LiberationMono-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      }
    ]
  },
  fairfaxPonaHd: {
    key: "fairfaxPonaHd",
    label: "FairfaxPonaHD predefined",
    parserMode: "sitelen-seli-kiwen",
    textFamily: "fairfaxPonaHd",
    cartoucheFamily: "fairfaxPonaHd-Cartouche",
    literalFamily: FONT_FAMILY_LITERAL,
    literalCartoucheFamily: "fairfaxPonaHd",
    settings: {
      literalCartoucheRuleClipScale: 0.90,
      literalCartoucheRuleClipStrategy: "compound"
    },
    literalOptions: [
      [TEXT_FONT_OPTION_SITELEN, "sitelen font"],
      [TEXT_FONT_OPTION_NANPA_LINJA_N, "nanpa-linja-n"],
      [FONT_FAMILY_LITERAL, "Patrick Hand"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Courier New", "Courier New"],
      ["system-ui", "system-ui"],
    ],
    pdfTextFontUrl: "./fonts/FairfaxPonaHD.ttf",
    pdfCartoucheFontUrl: "./fonts/FairfaxPonaHD-nanpa-linja-n-good-kasi.ttf",
    faces: [
      {
        family: "fairfaxPonaHd",
        url: "./fonts/FairfaxPonaHD.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF196C)
      },
      {
        family: "fairfaxPonaHd-Cartouche",
        url: "./fonts/FairfaxPonaHD-nanpa-linja-n-good-kasi.ttf",
        format: "truetype",
        sample: String.fromCodePoint(0xF1990)
      },
      {
        family: FONT_FAMILY_LITERAL,
        url: "./fonts/PatrickHand-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SANS,
        url: "./fonts/LiberationSans-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_SERIF,
        url: "./fonts/LiberationSerif-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      },
      {
        family: FONT_FAMILY_LIBERATION_MONO,
        url: "./fonts/LiberationMono-Regular.ttf",
        format: "truetype",
        sample: "Hello"
      }
    ]
  }
};

let sitelenRenderer = null;
let sitelenRendererSignature = "";
let latestRenderPlan = null;
let latestRenderedCanvas = null;

let sitelenVectorExporter = null;
let sitelenVectorExporterPromise = null;
let sitelenVectorReady = false;

const VECTOR_DIAGNOSTIC_DEBUG = true;
const VECTOR_DIAG_IMPORTS = Object.freeze({
  renderer: "./js/renderer-fontuploads-renderer-preview-bottom-detect-final-fixed-yearless-datetime.js?v=317",
  fontController: "./js/sitelen-font-pair-controller-merged-updated-font-label.js?v=30",
  cartoucheApi: "./js/cartouche-api-v3-previewdesc.js?v=35",
  vectorExporter: "./js/sitelen-vector-exporter.js?v=178",
  vectorWasm: "./wasm/sitelen_vector_wasm.js?v=144"
});

function vectorDiag(...args) {
  if (!VECTOR_DIAGNOSTIC_DEBUG) return;
  try { console.info("[tts-vector-diagnostics]", ...args); } catch {}
}

function vectorDiagWarn(...args) {
  try { console.warn("[tts-vector-diagnostics]", ...args); } catch {}
}

function safeCloneForLog(value) {
  try { return JSON.parse(JSON.stringify(value)); }
  catch { return value; }
}

function setVectorButtonsEnabled(enabled) {
  const svgBtn = document.getElementById("appBtnDownloadSvg");
  const pdfBtn = document.getElementById("appBtnDownloadPdf");
  if (svgBtn) svgBtn.disabled = !enabled;
  if (pdfBtn) pdfBtn.disabled = !enabled;
}

function announceVectorStatus(msg) {
  vectorDiag("exporter status", msg);
  try { console.info("[vector-export]", msg); } catch {}
}

function getVectorWasmDebugEnabled() {
  return false;
}

const VECTOR_WASM_DEBUG_STORAGE_KEY = "tpVectorWasmDebugLogs";

function loadVectorWasmDebugEnabledFromStorage() {
  try {
    const raw = localStorage.getItem(VECTOR_WASM_DEBUG_STORAGE_KEY);
    if (raw == null) return null;
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
    return null;
  } catch { return null; }
}

function saveVectorWasmDebugEnabledToStorage(v) {
  try { localStorage.setItem(VECTOR_WASM_DEBUG_STORAGE_KEY, v ? "1" : "0"); } catch {}
}

function setVectorWasmDebugEnabled(v, { persist = true } = {}) {
  const b = !!v;
  const el = document.getElementById("appVectorWasmDebugEnable");
  if (el) el.checked = b;
  if (persist) saveVectorWasmDebugEnabledToStorage(b);
  if (sitelenVectorExporter && typeof sitelenVectorExporter.setDebugWasm === "function") {
    sitelenVectorExporter.setDebugWasm(b);
  }
  return b;
}

function setVectorExporterDebugFlag() {
  setVectorWasmDebugEnabled(getVectorWasmDebugEnabled());
}

function initVectorWasmDebugControl() {
  const saved = loadVectorWasmDebugEnabledFromStorage();
  // Default ON so useful logs appear immediately.
  setVectorWasmDebugEnabled(saved ?? true, { persist: false });
  try { console.info("[vector-export] debug initial", getVectorWasmDebugEnabled()); } catch {}
}

function summarizeRunsForVectorDebug(plan) {
  return (plan?.lines || []).flatMap((line, lineIndex) => (line?.runs || []).map((run, runIndex) => ({
    lineIndex,
    runIndex,
    kind: run?.kind,
    type: run?.type,
    renderMode: run?.renderMode,
    sourceKind: run?.sourceKind,
    fontRole: run?.fontRole,
    fontFamily: run?.fontFamily,
    fontPx: run?.fontPx,
    sourceText: run?.sourceText,
    encodedText: run?.encodedText,
    cpsHex: Array.isArray(run?.cps) ? run.cps.slice(0, 80).map(cp => "U+" + Number(cp).toString(16).toUpperCase()) : null,
    xPx: run?.xPx,
    drawXPx: run?.drawXPx,
    baselineYPx: run?.baselineYPx,
    yPx: run?.yPx,
    widthPx: run?.widthPx,
    heightPx: run?.heightPx,
    ascentPx: run?.ascentPx,
    descentPx: run?.descentPx,
    haloEnabled: run?.halo?.enabled,
    haloWidthPx: run?.halo?.widthPx,
    haloColor: run?.halo?.color,
    literalCartoucheRuleClipScale: run?.literalCartoucheRuleClipScale ?? run?._element?.literalCartoucheRuleClipScale ?? run?.element?.literalCartoucheRuleClipScale ?? null,
    literalCartoucheRuleClipStrategy: run?.literalCartoucheRuleClipStrategy ?? run?._element?.literalCartoucheRuleClipStrategy ?? run?.element?.literalCartoucheRuleClipStrategy ?? null,
  })));
}

function summarizeLiteralCartoucheRunsForVectorDebug(plan) {
  return summarizeRunsForVectorDebug(plan).filter(r =>
    r.kind === "cartouche" || /ABC|^"|"$/.test(String(r.sourceText || "")) || /cartouche/i.test(String(r.kind || ""))
  );
}

async function ensureVectorExporterReady() {
  if (sitelenVectorExporter && sitelenVectorReady) return sitelenVectorExporter;
  if (!sitelenVectorExporterPromise) {
    sitelenVectorExporterPromise = (async () => {
      vectorDiag("ensureVectorExporterReady START", { imports: VECTOR_DIAG_IMPORTS, location: window.location.href });
      const [renderer, { SitelenVectorExporter }] = await Promise.all([
        ensureRendererReady(),
        import('./sitelen-vector-exporter.js?v=178')
      ]);
      const ex = await SitelenVectorExporter.create({
        renderer,
        fontController: sitelenFontController,
        wasmModuleUrl: new URL(VECTOR_DIAG_IMPORTS.vectorWasm, window.location.href).href,
        onStatus: announceVectorStatus,
        debug: getVectorWasmDebugEnabled(),
        debugWasm: getVectorWasmDebugEnabled()
      });
      sitelenVectorExporter = ex;
      sitelenVectorReady = true;
      setVectorButtonsEnabled(true);
      vectorDiag("ensureVectorExporterReady END", {
        exporterDebug: ex?.debug,
        exporterDebugWasm: ex?.debugWasm,
        exporterClipScale: ex?.literalCartoucheRuleClipScale,
        exporterClipStrategy: ex?.literalCartoucheRuleClipStrategy,
        activePreset: safeCloneForLog(getActiveFontPreset()),
        fontRoles: safeCloneForLog(buildFontRoles()),
        activeFontPairSettings: safeCloneForLog(getActiveFontPairSettings())
      });
      return ex;
    })().catch((err) => {
      sitelenVectorExporterPromise = null;
      sitelenVectorReady = false;
      setVectorButtonsEnabled(false);
      vectorDiagWarn("ensureVectorExporterReady FAILED", err);
      throw err;
    });
  }
  return await sitelenVectorExporterPromise;
}

function startVectorExporterLoadInBackground() {
  setVectorButtonsEnabled(false);
  ensureVectorExporterReady()
    .then(() => vectorDiag("Vector export loaded."))
    .catch((err) => announceStatus(`Vector export unavailable: ${err?.message ?? String(err)}`));
}

const sitelenFontController = createSitelenFontPairController({
  registry: RENDER_FONT_PRESETS,
  scriptSelect: "appScriptPresetSel",
  textFontSelect: "appTextFontSel",
  storageKeyPrefix: "tp",
  defaultPresetKey: "nasinNanpa",
  defaultTextFontOption: FONT_FAMILY_LITERAL,
  lazyFontLoading: true,

  // Ensure uploaded/dynamic font presets also have a real Patrick Hand face.
  dynamicLiteralFace: {
    family: FONT_FAMILY_LITERAL,
    url: "./fonts/PatrickHand-Regular.ttf",
    format: "truetype",
    sample: "Hello"
  },

  onInvalidate: () => {
    sitelenRenderer = null;
    sitelenRendererSignature = "";
  }
});

function getTextFontSelect() {
  return document.getElementById("appTextFontSel");
}

function normalizeTextFontOptionKey(key) {
  return sitelenFontController.normalizeTextFontOptionKey(key);
}

function saveTextFontOptionToStorage(key) {
  sitelenFontController.saveTextFontOptionToStorage(key);
}

function loadTextFontOptionFromStorage() {
  return sitelenFontController.loadTextFontOptionFromStorage();
}

function populateTextFontSelectOptions() {
  sitelenFontController.populateTextSelectOptions();
}

function getSelectedTextFontOptionKey() {
  return sitelenFontController.getSelectedTextFontOptionKey();
}

function resolveVectorSafeLiteralFontFamily(optionKey, preset = getActiveFontPreset()) {
  const key = String(optionKey ?? "").trim();
  let resolved;
  if (key === "Arial") resolved = FONT_FAMILY_LIBERATION_SANS;
  else if (key === "system-ui") resolved = FONT_FAMILY_LIBERATION_SANS;
  else if (key === "Times New Roman") resolved = FONT_FAMILY_LIBERATION_SERIF;
  else if (key === "Courier New") resolved = FONT_FAMILY_LIBERATION_MONO;
  else resolved = sitelenFontController.resolveLiteralFontFamily(optionKey, preset);

  const face = quotedFontFaceForFamily(resolved, preset);
  quotedFontDebug("resolveVectorSafeLiteralFontFamily", {
    optionKey,
    normalizedOptionKey: normalizeTextFontOptionKey(optionKey),
    resolved,
    presetKey: preset?.key ?? null,
    presetLabel: preset?.label ?? null,
    face: quotedFontCloneForLog(face),
    fontCssCheck: quotedFontCssCheck(resolved, getFontPx?.(), face?.sample || "Hello")
  });
  return resolved;
}

function resolveLiteralFontFamily(optionKey = getSelectedTextFontOptionKey(), preset = getActiveFontPreset()) {
  return resolveVectorSafeLiteralFontFamily(optionKey, preset);
}

function setSelectedTextFontOption(key, { persist = true } = {}) {
  return sitelenFontController.setSelectedTextFontOption(key, { persist });
}

function applyTextFontOptionFromStorage() {
  sitelenFontController.populateTextSelectOptions();
  sitelenFontController.setSelectedTextFontOption(
    sitelenFontController.loadTextFontOptionFromStorage(),
    { persist: false }
  );
}

function getActiveFontPreset() {
  return sitelenFontController.getActivePreset();
}

function normalizeScriptPresetKey(key) {
  return sitelenFontController.normalizeScriptPresetKey(key);
}

function getScriptPresetSelect() {
  return document.getElementById("appScriptPresetSel");
}

function saveScriptPresetToStorage(key) {
  sitelenFontController.saveScriptPresetToStorage(key);
}

function loadScriptPresetFromStorage() {
  return sitelenFontController.loadScriptPresetFromStorage();
}

function setActiveFontPreset(key, { persist = true } = {}) {
  return sitelenFontController.setActivePreset(key, { persist });
}

function applyScriptPresetFromStorage() {
  sitelenFontController.setActivePreset(
    sitelenFontController.loadScriptPresetFromStorage(),
    { persist: false }
  );
}

function wireScriptPresetSelect() {
  const sel = getScriptPresetSelect();
  if (!sel) return;
  sel.addEventListener("change", async () => {
    try {
      setActiveFontPreset(sel.value);
      await renderFromTextarea();
      runWhenIdle(cacheActiveFontPair);
    } catch (e) {
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  });
}

function wireTextFontSelect() {
  const sel = getTextFontSelect();
  if (!sel) {
    quotedFontWarn("wireTextFontSelect missing #appTextFontSel");
    return;
  }
  populateTextFontSelectOptions();
  quotedFontDebug("wireTextFontSelect populated", {
    value: sel.value,
    options: Array.from(sel.options || []).map(o => ({ value: o.value, text: o.textContent }))
  });
  quotedFontDebugState("initial quoted font state after populate");
  const logSelectEvent = (eventName) => quotedFontDebug(`text font select ${eventName}`, {
    rawSelectValue: sel.value,
    selectedText: sel.options?.[sel.selectedIndex]?.textContent ?? null
  });
  sel.addEventListener("focus", () => logSelectEvent("focus"));
  sel.addEventListener("click", () => logSelectEvent("click"));
  sel.addEventListener("input", () => logSelectEvent("input"));
  sel.addEventListener("change", async () => {
    try {
      quotedFontDebug("text font select change START", { rawSelectValue: sel.value });
      setSelectedTextFontOption(sel.value);
      sitelenRenderer = null;
      sitelenRendererSignature = "";
      if (typeof sitelenFontController?.resetFontLoadState === "function") {
        sitelenFontController.resetFontLoadState();
      }
      quotedFontDebugState("after setSelectedTextFontOption", { rawSelectValue: sel.value });
      await renderFromTextarea();
      quotedFontDebugState("after renderFromTextarea", { rawSelectValue: sel.value });
    } catch (e) {
      quotedFontWarn("text font select change FAILED", e);
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  });
}

function buildFontRoles() {
  const preset = getActiveFontPreset();
  const optionKey = getSelectedTextFontOptionKey();
  const resolvedLiteralFamily = resolveLiteralFontFamily(optionKey, preset);
  const controllerRoles = sitelenFontController.buildFontRoles();
  const roles = {
    ...controllerRoles,
    literal: resolvedLiteralFamily,
    unknown: resolvedLiteralFamily
  };
  try {
    quotedFontDebug("buildFontRoles", {
      optionKey,
      resolvedLiteralFamily,
      presetKey: preset?.key ?? null,
      controllerRoles: quotedFontCloneForLog(controllerRoles),
      finalRoles: quotedFontCloneForLog(roles),
      face: quotedFontCloneForLog(quotedFontFaceForFamily(resolvedLiteralFamily, preset)),
      fontCssCheck: quotedFontCssCheck(resolvedLiteralFamily, getFontPx?.(), quotedFontFaceForFamily(resolvedLiteralFamily, preset)?.sample || "Hello")
    });
  } catch (err) {
    quotedFontWarn("buildFontRoles debug failed", err);
  }
  return roles;
}

const DEFAULT_CARTOUCHE_TALLY_SETTINGS = {
  cartoucheCommaTallyMarks: true,
  cartoucheTallyMode: "ucsur"
};

function normalizeCartoucheTallyMode(value) {
  const s = String(value || "").trim().toLowerCase();
  return (s === "comma" || s === "manual" || s === "ucsur")
    ? s
    : DEFAULT_CARTOUCHE_TALLY_SETTINGS.cartoucheTallyMode;
}

function collectOwnObjectsForFontExport(root, depth = 0, seen = new Set()) {
  if (!root || typeof root !== "object" || seen.has(root) || depth > 3) return [];
  seen.add(root);

  const out = [root];
  for (const key of [
    "preset", "pairRecord", "record", "settings", "activePreset", "activeRecord",
    "activePresetRecord", "selectedPairRecord", "selectedRecord", "currentPreset"
  ]) {
    const child = root[key];
    if (child && typeof child === "object") {
      out.push(...collectOwnObjectsForFontExport(child, depth + 1, seen));
    }
  }
  return out;
}

function getControllerFontExportObjects() {
  const out = [];
  const methods = [
    "getActivePresetRecord",
    "getActiveRecord",
    "getSelectedPairRecord",
    "getSelectedRecord",
    "getActivePairRecord",
    "getCurrentRecord",
    "getCurrentPreset"
  ];

  for (const name of methods) {
    try {
      if (typeof sitelenFontController?.[name] === "function") {
        const value = sitelenFontController[name]();
        if (value && typeof value === "object") out.push(value);
      }
    } catch (_) {}
  }

  for (const key of [
    "activePresetRecord",
    "activeRecord",
    "selectedPairRecord",
    "selectedRecord",
    "activePairRecord",
    "currentPreset",
    "preset"
  ]) {
    try {
      const value = sitelenFontController?.[key];
      if (value && typeof value === "object") out.push(value);
    } catch (_) {}
  }

  return out;
}

function getActiveFontPairSettings() {
  const preset = getActiveFontPreset() || {};
  const candidates = [preset, ...getControllerFontExportObjects()];
  const merged = { ...DEFAULT_CARTOUCHE_TALLY_SETTINGS };

  for (const obj of candidates.flatMap(o => collectOwnObjectsForFontExport(o))) {
    if (!obj || typeof obj !== "object") continue;
    if (obj.settings && typeof obj.settings === "object") Object.assign(merged, obj.settings);
    if (Object.prototype.hasOwnProperty.call(obj, "cartoucheCommaTallyMarks")) merged.cartoucheCommaTallyMarks = obj.cartoucheCommaTallyMarks;
    if (Object.prototype.hasOwnProperty.call(obj, "cartoucheTallyMode")) merged.cartoucheTallyMode = obj.cartoucheTallyMode;
  }

  return merged;
}

function buildCartoucheTallyParserConfig() {
  const settings = getActiveFontPairSettings();
  return {
    cartoucheCommaTallyMarks: settings.cartoucheCommaTallyMarks !== false,
    cartoucheTallyMode: normalizeCartoucheTallyMode(settings.cartoucheTallyMode)
  };
}

/* ============================
   Load fonts only when needed
   ----------------------------
   Every run in a render plan names the exact family it is drawn with. So the
   text is laid out off-screen, the families it really uses are checked, any
   missing ones are loaded, and it is laid out again. Nothing reaches the
   visible canvas until every family in its plan has a loaded font file.
   ============================ */
const SYSTEM_FONT_FAMILIES = new Set(["arial", "times new roman", "courier new", "system-ui"]);

function fontFaceForFamily(family) {
  return VECTOR_SAFE_LITERAL_FONT_FACE_BY_FAMILY[family]
    || (getActiveFontPreset()?.faces || []).find(face => face?.family === family)
    || sitelenFontController.findFaceByFamily(family);
}

function isFontFamilyReady(family) {
  if (SYSTEM_FONT_FAMILIES.has(String(family).toLowerCase())) return true;
  return sitelenFontController.isFaceLoaded(fontFaceForFamily(family));
}

function fontFamiliesUsedByPlan(plan) {
  const families = new Set();
  for (const line of (plan?.lines || [])) {
    for (const run of (line?.runs || [])) {
      if (run?.fontFamily) families.add(run.fontFamily);
    }
  }
  return [...families];
}

let fontLoadsInProgress = 0;
function setFontLoadStatus(message, { busy = false } = {}) {
  const el = document.getElementById("appFontLoadStatus");
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
  el.classList.toggle("isBusy", busy);
}

async function ensureFontFamiliesReady(families) {
  const missing = families.filter(family => !isFontFamilyReady(family));
  if (!missing.length) return;

  fontLoadsInProgress++;
  setFontLoadStatus("Loading font…", { busy: true });
  let failure = null;
  try {
    await Promise.all(missing.map(async (family) => {
      const face = fontFaceForFamily(family);
      if (!face?.url) throw new Error(`No font file is configured for "${family}".`);
      await sitelenFontController.ensureFaceLoaded(face);
    }));
    sitelenFontController.warmUpCanvasFonts(getFontPx(), missing);
  } catch (err) {
    failure = err;
    console.error("[fonts] required font failed to load:", err);
  } finally {
    fontLoadsInProgress--;
  }
  if (failure) {
    const message = "A font needed for this text could not be loaded, so the text was not drawn. Check your connection, then press Render to try again.";
    setFontLoadStatus(message);
    throw new Error(message, { cause: failure });
  }
  if (!fontLoadsInProgress) setFontLoadStatus("");
}

// attempt(renderer) must build from the current page state and return an object
// with a `plan`. It is repeated until every font family in that plan is loaded.
async function withRequiredFonts(attempt) {
  for (let pass = 0; pass < 8; pass++) {
    const renderer = await ensureRendererReady();
    const result = await attempt(renderer);
    const families = fontFamiliesUsedByPlan(result?.plan);
    if (families.every(isFontFamilyReady)) return result;
    await ensureFontFamiliesReady(families);
  }
  throw new Error("The font selection kept changing while the text was being drawn. Press Render to try again.");
}

// Resolves once the saved font choice and the proper-name database are known.
// Rendering earlier could use the wrong font or miss a proper name.
let markStartupStateReady;
const startupStateReady = new Promise(resolve => { markStartupStateReady = resolve; });

function runWhenIdle(task) {
  const run = () => {
    Promise.resolve().then(task).catch(err => console.warn("[background] task failed:", err));
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 3000 });
  else window.setTimeout(run, 300);
}

// Keep the selected font pair (only that one) in IndexedDB for the next visit.
function cacheActiveFontPair() {
  return sitelenFontController.cacheManifestPair(getActiveFontPreset()?.key);
}

function buildBaseRendererConfig({ includeHalo = true } = {}) {
  const preset = getActiveFontPreset();
  const haloEnabled = includeHalo && getHaloEnabled();
  const unknownHighlightEnabled = getUnknownHighlightEnabled();
  const relaxedNanpaLinjan = getRelaxedNanpaLinjanEnabled();
  const fontPx = getFontPx();
  const rolesForRendererConfig = buildFontRoles();
  const resolvedLiteralFamilyForConfig = resolveLiteralFontFamily(getSelectedTextFontOptionKey(), preset);
  quotedFontDebug("buildBaseRendererConfig", {
    includeHalo,
    fontPx,
    presetKey: preset?.key ?? null,
    relaxedNanpaLinjan,
    selectedTextFontOption: getSelectedTextFontOptionKey(),
    resolvedLiteralFamily: resolvedLiteralFamilyForConfig,
    rolesForRendererConfig: quotedFontCloneForLog(rolesForRendererConfig),
    face: quotedFontCloneForLog(quotedFontFaceForFamily(resolvedLiteralFamilyForConfig, preset)),
    fontCssCheck: quotedFontCssCheck(resolvedLiteralFamilyForConfig, fontPx)
  });

  return {
    layout: {
      fontPx,
      align: getAlignMode(),
      spacingPreset: getSpacingPreset(),
      paddingPx: 18
    },
    paint: {
      fillStyle: getFgHex(),
      halo: {
        enabled: haloEnabled,
        color: getHaloHex(),
        widthPx: haloEnabled ? haloWidthForPx(fontPx) : 0
      },
      unknownText: {
        style: "outline-box",
        colorMode: "auto",
        color: null,
        lineWidthPx: 1.5,
        paddingPx: 2,
        dash: false
      }
    },
    parser: {
      mode: preset.parserMode,
      literalStyle: "double-quote",
      extensionStyle: "ssk",
      cartoucheStyle: "ssk",
      numericMode: "compat",
      mixedStyle: "short",
      showUnknownText: unknownHighlightEnabled,
      abbreviateNumericCartouches: getNumericCartoucheAbbrevEnabled(),
      preserveNumericCartoucheBreaksInAbbreviation: getNumericCartoucheSpacersEnabled(),
      relaxedNanpaLinjanParsing: relaxedNanpaLinjan,
      relaxedNanpaLinjanRendering: relaxedNanpaLinjan,
      nanpaColonParsing: getDisplayNanpaFormatEnabled(),
      nanpaColonRendering: getDisplayNanpaFormatEnabled(),
      enableGenericNumericStartGlyphSyntax: getParseHeaderGlyphsEnabled(),
      nasinNanpaPona: getNasinNanpaPonaFormattingEnabled(),
      interpretDoubleQuotesAsTeTo: getInterpretDoubleQuotesAsTeToEnabled(),
      breakLinesAtFullStops: getBreakLinesAtFullStopsEnabled(),
      enableHexParsing: getEnableHexParsingEnabled(),
      enableBinaryParsing: getEnableBinaryParsingEnabled(),
      enableBinaryRendering: getEnableBinaryParsingEnabled(),
      ...buildCartoucheTallyParserConfig()
    },
    fonts: {
      roles: rolesForRendererConfig,
      settings: getActiveFontPairSettings()
    }
  };
}

function forceQuotedFontRolesAfterControllerMerge(config, reason = "") {
  const roles = buildFontRoles();
  const out = config || {};
  out.fonts = out.fonts || {};
  out.fonts.roles = {
    ...(out.fonts.roles || {}),
    literal: roles.literal,
    unknown: roles.unknown
  };
  quotedFontDebug("forceQuotedFontRolesAfterControllerMerge", {
    reason,
    selectedTextFontOption: getSelectedTextFontOptionKey(),
    finalLiteral: out.fonts.roles.literal,
    finalUnknown: out.fonts.roles.unknown,
    finalRoles: quotedFontCloneForLog(out.fonts.roles)
  });
  return out;
}

function mergeRendererConfigWithFontController(baseConfig) {
  let merged = baseConfig;
  if (typeof sitelenFontController?.buildRendererConfig === "function") {
    merged = sitelenFontController.buildRendererConfig({ baseConfig });
  }
  return forceQuotedFontRolesAfterControllerMerge(merged, "mergeRendererConfigWithFontController");
}

function buildRendererInitConfig() {
  return mergeRendererConfigWithFontController(buildBaseRendererConfig({ includeHalo: false }));
}

function buildRendererCallConfig({ includeHalo = true } = {}) {
  return mergeRendererConfigWithFontController(buildBaseRendererConfig({ includeHalo }));
}

function getRendererSignature() {
  const preset = getActiveFontPreset();
  const roles = buildFontRoles();
  return JSON.stringify({
    preset: preset.key,
    parserMode: preset.parserMode,
    roles,
    cartoucheTally: buildCartoucheTallyParserConfig(),
    abbreviateNumericCartouches: getNumericCartoucheAbbrevEnabled(),
    preserveNumericCartoucheBreaksInAbbreviation: getNumericCartoucheSpacersEnabled(),
    relaxedNanpaLinjan: getRelaxedNanpaLinjanEnabled(),
    displayNanpaFormat: getDisplayNanpaFormatEnabled(),
    parseHeaderGlyphs: getParseHeaderGlyphsEnabled(),
    nasinNanpaPona: getNasinNanpaPonaFormattingEnabled(),
    enableHexParsing: getEnableHexParsingEnabled(),
    enableBinaryParsing: getEnableBinaryParsingEnabled(),
    enableBinaryRendering: getEnableBinaryParsingEnabled()
  });
}

async function ensureRendererReady() {
  await startupStateReady;
  // The sitelen pona font itself is always needed; the rest depends on the text.
  await ensureFontFamiliesReady([getActiveFontPreset().textFamily]);
  const signature = getRendererSignature();
  if (sitelenRenderer && sitelenRendererSignature === signature) return sitelenRenderer;
  sitelenRenderer = await SitelenRenderer.create(buildRendererInitConfig());
  sitelenRendererSignature = signature;
  return sitelenRenderer;
}

const FG_COLOR_STORAGE_KEY = "tpFgHex";
const FG_COLOR_QUERY_PARAM = "fg"; // optional: "#RRGGBB" (e.g. %23112233)

function clampByte(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return null;
  const i = Math.round(x);
  if (i < 0) return 0;
  if (i > 255) return 255;
  return i;
}

function byteToHex2(n) {
  const s = (n | 0).toString(16).toUpperCase();
  return (s.length === 1) ? ("0" + s) : s;
}

function rgbToHex(r, g, b) {
  return "#" + byteToHex2(r) + byteToHex2(g) + byteToHex2(b);
}

function parseRgbCsv(s) {
  const raw = String(s ?? "").trim();
  if (!raw) return null;
  const parts = raw.split(",").map(p => p.trim()).filter(Boolean);
  if (parts.length !== 3) return null;
  const r = clampByte(parts[0]);
  const g = clampByte(parts[1]);
  const b = clampByte(parts[2]);
  if (r == null || g == null || b == null) return null;
  return { r, g, b };
}

/**
 * Accepts:
 *  - "#RRGGBB" (any case)
 *  - "R,G,B"   (legacy, decimal 0..255)
 * Returns "#RRGGBB" uppercase, or null.
 */
function normalizeHexColor(s) {
  const raw = String(s ?? "").trim();
  if (!raw) return null;

  // Modern hex
  const m = /^#([0-9a-f]{6})$/i.exec(raw);
  if (m) return ("#" + m[1].toUpperCase());

  // Legacy CSV "R,G,B"
  const rgb = parseRgbCsv(raw);
  if (rgb) return rgbToHex(rgb.r, rgb.g, rgb.b);

  return null;
}


function readFgHexFromQuery() {
  try {
const params = new URLSearchParams(window.location.search || "");
return normalizeHexColor(params.get(FG_COLOR_QUERY_PARAM));
  } catch {
return null;
  }
}

function loadFgHexFromStorage() {
  try {
return normalizeHexColor(localStorage.getItem(FG_COLOR_STORAGE_KEY));
  } catch {
return null;
  }
}

function saveFgHexToStorage(hex) {
  try { localStorage.setItem(FG_COLOR_STORAGE_KEY, hex); } catch {}
}

function getFgHex() {
  const pick = document.getElementById("appFgPick");
  return normalizeHexColor(pick?.value) ?? "#000000";
}

function setFgHex(hex) {
  const pick = document.getElementById("appFgPick");
  const h = normalizeHexColor(hex) ?? "#000000";
  if (pick) pick.value = h;
  saveFgHexToStorage(h);
  return h;
}

function initFgColorControls() {
  const q = readFgHexFromQuery();
  if (q) { setFgHex(q); return; }

  const s = loadFgHexFromStorage();
  if (s) { setFgHex(s); return; }

  setFgHex("#000000");
}

function wireFgColorControls() {
  const pick = document.getElementById("appFgPick");
  if (!pick) return;

  // Use "input" for live updates while dragging; use "change" for updates on close.
  pick.addEventListener("input", async () => {
try {
  const hex = getFgHex();
  saveFgHexToStorage(hex);
  await renderFromTextarea();
} catch (e) {
  showAlertAndAnnounce(e?.message ?? String(e));
}
  });
}



const BACKGROUND_ENABLED_STORAGE_KEY = "tpBackgroundEnabled";
const BACKGROUND_COLOR_STORAGE_KEY = "tpBackgroundHex";
const BACKGROUND_DEFAULT_ENABLED = false;
const BACKGROUND_DEFAULT_HEX = "#FFFFFF";

function loadBackgroundEnabledFromStorage() {
  try {
const raw = localStorage.getItem(BACKGROUND_ENABLED_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveBackgroundEnabledToStorage(v) {
  try { localStorage.setItem(BACKGROUND_ENABLED_STORAGE_KEY, v ? "1" : "0"); } catch {}
}

function loadBackgroundHexFromStorage() {
  try { return normalizeHexColor(localStorage.getItem(BACKGROUND_COLOR_STORAGE_KEY)); }
  catch { return null; }
}

function saveBackgroundHexToStorage(hex) {
  try { localStorage.setItem(BACKGROUND_COLOR_STORAGE_KEY, hex); } catch {}
}

function getBackgroundEnabled() {
  const el = document.getElementById("appBackgroundEnable");
  return !!el?.checked;
}

function getBackgroundHex() {
  const pick = document.getElementById("appBackgroundPick");
  return normalizeHexColor(pick?.value) ?? BACKGROUND_DEFAULT_HEX;
}

function updateBackgroundStatusLabel() {
  const status = document.getElementById("appBackgroundStatus");
  if (!status) return;

  if (getBackgroundEnabled()) {
const hex = getBackgroundHex();
status.innerHTML = `(Background: <span class="mono">${hex}</span>)<span class="tpLine">(kule monsi li lon)</span>`;
  } else {
status.innerHTML = `(Transparent background)<span class="tpLine">(poka sitelen li lon ala)</span>`;
  }
}

function setBackgroundEnabled(v, { persist = true } = {}) {
  const el = document.getElementById("appBackgroundEnable");
  const b = !!v;
  if (el) el.checked = b;
  if (persist) saveBackgroundEnabledToStorage(b);
  updateBackgroundStatusLabel();
  return b;
}

function setBackgroundHex(hex, { persist = true } = {}) {
  const pick = document.getElementById("appBackgroundPick");
  const h = normalizeHexColor(hex) ?? BACKGROUND_DEFAULT_HEX;
  if (pick) pick.value = h;
  if (persist) saveBackgroundHexToStorage(h);
  updateBackgroundStatusLabel();
  return h;
}

function initBackgroundControls() {
  setBackgroundEnabled(
loadBackgroundEnabledFromStorage() ?? BACKGROUND_DEFAULT_ENABLED,
{ persist: false }
  );
  setBackgroundHex(
loadBackgroundHexFromStorage() ?? BACKGROUND_DEFAULT_HEX,
{ persist: false }
  );
  updateBackgroundStatusLabel();
}

function wireBackgroundControls() {
  const enabledEl = document.getElementById("appBackgroundEnable");
  const pick = document.getElementById("appBackgroundPick");

  enabledEl?.addEventListener("change", async () => {
try {
  setBackgroundEnabled(enabledEl.checked);
  await renderFromTextarea();
} catch (e) {
  showAlertAndAnnounce(e?.message ?? String(e));
}
  });

  pick?.addEventListener("input", async () => {
try {
  setBackgroundHex(getBackgroundHex());
  await renderFromTextarea();
} catch (e) {
  showAlertAndAnnounce(e?.message ?? String(e));
}
  });
}

function paintConfiguredBackgroundBehindCanvas(canvas) {
  if (!canvas || !getBackgroundEnabled()) return;
  const width = Math.max(1, Number(canvas.width) || 1);
  const height = Math.max(1, Number(canvas.height) || 1);
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  // The renderer has already drawn its transparent canvas. destination-over
  // adds the selected color beneath every existing glyph, cartouche, halo,
  // and unknown-text highlight without modifying the render plan or geometry.
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = getBackgroundHex();
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}


const NASIN_NANPA_PONA_FORMATTING_STORAGE_KEY = "tpNasinNanpaPonaFormatting";
const NASIN_NANPA_PONA_FORMATTING_DEFAULT_ENABLED = false;

function loadNasinNanpaPonaFormattingFromStorage() {
  try {
const raw = localStorage.getItem(NASIN_NANPA_PONA_FORMATTING_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveNasinNanpaPonaFormattingToStorage(value) {
  try {
localStorage.setItem(
  NASIN_NANPA_PONA_FORMATTING_STORAGE_KEY,
  value ? "1" : "0"
);
  } catch {}
}

function getNasinNanpaPonaFormattingEnabled() {
  const el = document.getElementById("appNasinNanpaPonaFormattingEnable");
  return !!el?.checked;
}

function setNasinNanpaPonaFormattingEnabled(value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById("appNasinNanpaPonaFormattingEnable");
  if (el) el.checked = enabled;
  if (persist) saveNasinNanpaPonaFormattingToStorage(enabled);
  return enabled;
}

function applyNasinNanpaPonaFormattingFromStorage() {
  setNasinNanpaPonaFormattingEnabled(
loadNasinNanpaPonaFormattingFromStorage() ?? NASIN_NANPA_PONA_FORMATTING_DEFAULT_ENABLED,
{ persist: false }
  );
}

function wireNasinNanpaPonaFormattingToggle() {
  const el = document.getElementById("appNasinNanpaPonaFormattingEnable");
  if (!el) return;

  el.addEventListener("change", async () => {
try {
  setNasinNanpaPonaFormattingEnabled(el.checked);
  if (el.checked) {
    trackUsage("text-to-sitelen-nasin-nanpa-pona-formatting-enabled");
  } else {
    trackUsage("text-to-sitelen-nasin-nanpa-pona-formatting-disabled");
  }
  sitelenRenderer = null;
  sitelenRendererSignature = "";
  await renderFromTextarea();
} catch (error) {
  showAlertAndAnnounce(error?.message ?? String(error));
}
  });
}



const RENDER_OPTIONS_PANEL_COLLAPSED_STORAGE_KEY = "tpRenderOptionsPanelCollapsed";
const RENDER_OPTIONS_PANEL_DEFAULT_COLLAPSED = true;

function loadRenderOptionsPanelCollapsed() {
  try {
const raw = localStorage.getItem(RENDER_OPTIONS_PANEL_COLLAPSED_STORAGE_KEY);
if (raw === "true" || raw === "1") return true;
if (raw === "false" || raw === "0") return false;
  } catch {}
  return RENDER_OPTIONS_PANEL_DEFAULT_COLLAPSED;
}

function saveRenderOptionsPanelCollapsed(collapsed) {
  try {
localStorage.setItem(
  RENDER_OPTIONS_PANEL_COLLAPSED_STORAGE_KEY,
  collapsed ? "true" : "false"
);
  } catch {}
}

function setRenderOptionsPanelExpanded(expanded, { persist = true } = {}) {
  const panel = document.getElementById("appRenderOptionsPanel");
  const toggle = document.getElementById("appRenderOptionsToggle");
  const content = document.getElementById("appRenderOptionsContent");
  const action = document.getElementById("appRenderOptionsAction");
  if (!panel || !toggle || !content) return;

  const isExpanded = !!expanded;
  content.hidden = !isExpanded;
  toggle.setAttribute("aria-expanded", String(isExpanded));
  panel.classList.toggle("is-collapsed", !isExpanded);
  if (action) action.textContent = isExpanded ? "Hide" : "Show";
  if (persist) saveRenderOptionsPanelCollapsed(!isExpanded);
}

function initRenderOptionsPanel() {
  const toggle = document.getElementById("appRenderOptionsToggle");
  if (!toggle) return;

  setRenderOptionsPanelExpanded(!loadRenderOptionsPanelCollapsed(), { persist: false });
  toggle.addEventListener("click", () => {
const expanded = toggle.getAttribute("aria-expanded") === "true";
setRenderOptionsPanelExpanded(!expanded, { persist: true });
  });
}


const NOTES_PANEL_COLLAPSED_STORAGE_KEY = "tpNotesPanelCollapsed";
const NOTES_PANEL_DEFAULT_COLLAPSED = true;

function loadNotesPanelCollapsed() {
  try {
    const raw = localStorage.getItem(NOTES_PANEL_COLLAPSED_STORAGE_KEY);
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
  } catch {}
  return NOTES_PANEL_DEFAULT_COLLAPSED;
}

function saveNotesPanelCollapsed(collapsed) {
  try {
    localStorage.setItem(
      NOTES_PANEL_COLLAPSED_STORAGE_KEY,
      collapsed ? "true" : "false"
    );
  } catch {}
}

function getNotesPanelElements() {
  // The explicit .notes class identifies this exact help panel. No heading-text
  // scanning or broad container guessing is used.
  const panel = document.querySelector(".help.notes");
  if (!panel) return null;

  const toggle = panel.querySelector("#appNotesToggle");
  const content = panel.querySelector("#appNotesContent");
  const action = panel.querySelector("#appNotesAction");
  const icon = panel.querySelector("#appNotesToggleIcon");

  if (!toggle || !content) return null;
  return { panel, toggle, content, action, icon };
}

function setNotesPanelExpanded(expanded, { persist = true } = {}) {
  const parts = getNotesPanelElements();
  if (!parts) return;

  const isExpanded = !!expanded;
  parts.content.hidden = !isExpanded;
  parts.toggle.setAttribute("aria-expanded", String(isExpanded));
  parts.panel.classList.toggle("is-collapsed", !isExpanded);

  if (parts.action) parts.action.textContent = isExpanded ? "Hide" : "Show";
  if (parts.icon) parts.icon.textContent = isExpanded ? "▾" : "▸";
  if (persist) saveNotesPanelCollapsed(!isExpanded);
}

function initNotesPanel() {
  const parts = getNotesPanelElements();
  if (!parts) return;

  setNotesPanelExpanded(!loadNotesPanelCollapsed(), { persist: false });
  parts.toggle.addEventListener("click", () => {
    const isExpanded = parts.toggle.getAttribute("aria-expanded") === "true";
    setNotesPanelExpanded(!isExpanded, { persist: true });
  });
}

const SILENCE_TE_TO_AUDIO_STORAGE_KEY = "tpSilenceTeToAudio";
const SOUND_OUT_PHONOTACTIC_UNKNOWNS_STORAGE_KEY = "tpSoundOutPhonotacticUnknownWords";
const INTERPRET_DOUBLE_QUOTES_AS_TE_TO_STORAGE_KEY = "tpInterpretDoubleQuotesAsTeTo";

const SILENCE_TE_TO_AUDIO_DEFAULT_ENABLED = true;
const SOUND_OUT_PHONOTACTIC_UNKNOWNS_DEFAULT_ENABLED = true;
const INTERPRET_DOUBLE_QUOTES_AS_TE_TO_DEFAULT_ENABLED = false;

function loadBooleanFlagFromStorage(key) {
  try {
const raw = localStorage.getItem(key);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
  } catch {}
  return null;
}

function saveBooleanFlagToStorage(key, value) {
  try { localStorage.setItem(key, value ? "1" : "0"); } catch {}
}

const COPY_FONT_SPECIFIC_CODES_STORAGE_KEY = "tpCopyFontSpecificCodes";
const COPY_FONT_SPECIFIC_CODES_DEFAULT_ENABLED = true;

function getCopyFontSpecificCodesEnabled() {
  return !!document.getElementById("appCopyFontSpecificCodesEnable")?.checked;
}

function setCopyFontSpecificCodesEnabled(value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById("appCopyFontSpecificCodesEnable");
  if (el) el.checked = enabled;
  if (persist) saveBooleanFlagToStorage(COPY_FONT_SPECIFIC_CODES_STORAGE_KEY, enabled);
  return enabled;
}

function applyCopyFontSpecificCodesFromStorage() {
  setCopyFontSpecificCodesEnabled(
    loadBooleanFlagFromStorage(COPY_FONT_SPECIFIC_CODES_STORAGE_KEY) ?? COPY_FONT_SPECIFIC_CODES_DEFAULT_ENABLED,
    { persist: false }
  );
}

function wireCopyFontSpecificCodesToggle() {
  const el = document.getElementById("appCopyFontSpecificCodesEnable");
  el?.addEventListener("change", () => {
    setCopyFontSpecificCodesEnabled(el.checked);
    clearRenderedUnicodeSelection();
    refreshRenderedLatinPreview();
  });
}

function getSilenceTeToAudioEnabled() {
  return !!document.getElementById("appSilenceTeToAudioEnable")?.checked;
}

function getSoundOutPhonotacticUnknownWordsEnabled() {
  return !!document.getElementById("appSoundOutPhonotacticUnknownWordsEnable")?.checked;
}

function getInterpretDoubleQuotesAsTeToEnabled() {
  return !!document.getElementById("appInterpretDoubleQuotesAsTeToEnable")?.checked;
}

function setAudioParserFlag(id, storageKey, value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById(id);
  if (el) el.checked = enabled;
  if (persist) saveBooleanFlagToStorage(storageKey, enabled);
  return enabled;
}

function applyAudioParserFlagsFromStorage() {
  setAudioParserFlag(
"appSilenceTeToAudioEnable",
SILENCE_TE_TO_AUDIO_STORAGE_KEY,
loadBooleanFlagFromStorage(SILENCE_TE_TO_AUDIO_STORAGE_KEY) ?? SILENCE_TE_TO_AUDIO_DEFAULT_ENABLED,
{ persist: false }
  );
  setAudioParserFlag(
"appSoundOutPhonotacticUnknownWordsEnable",
SOUND_OUT_PHONOTACTIC_UNKNOWNS_STORAGE_KEY,
loadBooleanFlagFromStorage(SOUND_OUT_PHONOTACTIC_UNKNOWNS_STORAGE_KEY) ?? SOUND_OUT_PHONOTACTIC_UNKNOWNS_DEFAULT_ENABLED,
{ persist: false }
  );
  setAudioParserFlag(
"appInterpretDoubleQuotesAsTeToEnable",
INTERPRET_DOUBLE_QUOTES_AS_TE_TO_STORAGE_KEY,
loadBooleanFlagFromStorage(INTERPRET_DOUBLE_QUOTES_AS_TE_TO_STORAGE_KEY) ?? INTERPRET_DOUBLE_QUOTES_AS_TE_TO_DEFAULT_ENABLED,
{ persist: false }
  );
}

function wireAudioParserFlags() {
  const silenceEl = document.getElementById("appSilenceTeToAudioEnable");
  const unknownEl = document.getElementById("appSoundOutPhonotacticUnknownWordsEnable");
  const quoteEl = document.getElementById("appInterpretDoubleQuotesAsTeToEnable");

  silenceEl?.addEventListener("change", () => {
setAudioParserFlag(silenceEl.id, SILENCE_TE_TO_AUDIO_STORAGE_KEY, silenceEl.checked);
resetTextToSitelenAudio({ announce: false });
updateTextAudioButtons();
  });

  unknownEl?.addEventListener("change", () => {
setAudioParserFlag(unknownEl.id, SOUND_OUT_PHONOTACTIC_UNKNOWNS_STORAGE_KEY, unknownEl.checked);
resetTextToSitelenAudio({ announce: false });
updateTextAudioButtons();
  });

  quoteEl?.addEventListener("change", async () => {
try {
  setAudioParserFlag(quoteEl.id, INTERPRET_DOUBLE_QUOTES_AS_TE_TO_STORAGE_KEY, quoteEl.checked);
  resetTextToSitelenAudio({ announce: false });
  sitelenRenderer = null;
  sitelenRendererSignature = "";
  await renderFromTextarea();
  updateTextAudioButtons();
} catch (error) {
  showAlertAndAnnounce(error?.message ?? String(error));
}
  });
}

const BREAK_LINES_AT_FULL_STOPS_STORAGE_KEY = "tpBreakLinesAtFullStops";
const BREAK_LINES_AT_FULL_STOPS_DEFAULT_ENABLED = true;

function getBreakLinesAtFullStopsEnabled() {
  return !!document.getElementById("appBreakLinesAtFullStopsEnable")?.checked;
}

function applyBreakLinesAtFullStopsFromStorage() {
  const enabled = loadBooleanFlagFromStorage(BREAK_LINES_AT_FULL_STOPS_STORAGE_KEY)
?? BREAK_LINES_AT_FULL_STOPS_DEFAULT_ENABLED;
  const el = document.getElementById("appBreakLinesAtFullStopsEnable");
  if (el) el.checked = enabled;
}

function wireBreakLinesAtFullStopsToggle() {
  const el = document.getElementById("appBreakLinesAtFullStopsEnable");
  el?.addEventListener("change", async () => {
try {
  saveBooleanFlagToStorage(BREAK_LINES_AT_FULL_STOPS_STORAGE_KEY, el.checked);
  resetTextToSitelenAudio({ announce: false });
  await renderFromTextarea();
  updateTextAudioButtons();
} catch (error) {
  showAlertAndAnnounce(error?.message ?? String(error));
}
  });
}

const DISPLAY_NANPA_FORMAT_STORAGE_KEY = "tpDisplayNanpaFormat";
const DISPLAY_NANPA_FORMAT_DEFAULT_ENABLED = true;

function getDisplayNanpaFormatEnabled() {
  return !!document.getElementById("appDisplayNanpaFormatEnable")?.checked;
}

function setDisplayNanpaFormatEnabled(value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById("appDisplayNanpaFormatEnable");
  if (el) el.checked = enabled;
  if (persist) saveBooleanFlagToStorage(DISPLAY_NANPA_FORMAT_STORAGE_KEY, enabled);
  return enabled;
}

function applyDisplayNanpaFormatFromStorage() {
  setDisplayNanpaFormatEnabled(
    loadBooleanFlagFromStorage(DISPLAY_NANPA_FORMAT_STORAGE_KEY)
      ?? DISPLAY_NANPA_FORMAT_DEFAULT_ENABLED,
    { persist: false }
  );
}

function wireDisplayNanpaFormatToggle() {
  const el = document.getElementById("appDisplayNanpaFormatEnable");
  el?.addEventListener("change", async () => {
    try {
      setDisplayNanpaFormatEnabled(el.checked);
      resetTextToSitelenAudio({ announce: false });
      sitelenRenderer = null;
      sitelenRendererSignature = "";
      await renderFromTextarea();
      updateTextAudioButtons();
    } catch (error) {
      showAlertAndAnnounce(error?.message ?? String(error));
    }
  });
}

const PARSE_HEADER_GLYPHS_STORAGE_KEY = "tpParseHeaderGlyphs";
const PARSE_HEADER_GLYPHS_DEFAULT_ENABLED = true;

function getParseHeaderGlyphsEnabled() {
  return !!document.getElementById("appParseHeaderGlyphsEnable")?.checked;
}

function setParseHeaderGlyphsEnabled(value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById("appParseHeaderGlyphsEnable");
  if (el) el.checked = enabled;
  if (persist) saveBooleanFlagToStorage(PARSE_HEADER_GLYPHS_STORAGE_KEY, enabled);
  return enabled;
}

function applyParseHeaderGlyphsFromStorage() {
  setParseHeaderGlyphsEnabled(
    loadBooleanFlagFromStorage(PARSE_HEADER_GLYPHS_STORAGE_KEY)
      ?? PARSE_HEADER_GLYPHS_DEFAULT_ENABLED,
    { persist: false }
  );
}

function wireParseHeaderGlyphsToggle() {
  const el = document.getElementById("appParseHeaderGlyphsEnable");
  el?.addEventListener("change", async () => {
    try {
      setParseHeaderGlyphsEnabled(el.checked);
      resetTextToSitelenAudio({ announce: false });
      sitelenRenderer = null;
      sitelenRendererSignature = "";
      await renderFromTextarea();
      updateTextAudioButtons();
    } catch (error) {
      showAlertAndAnnounce(error?.message ?? String(error));
    }
  });
}

const ENABLE_HEX_PARSING_STORAGE_KEY = "tpEnableHexParsing";
const ENABLE_HEX_PARSING_DEFAULT_ENABLED = true;

function getEnableHexParsingEnabled() {
  return !!document.getElementById("appEnableHexParsingEnable")?.checked;
}

function applyEnableHexParsingFromStorage() {
  const enabled = loadBooleanFlagFromStorage(ENABLE_HEX_PARSING_STORAGE_KEY)
    ?? ENABLE_HEX_PARSING_DEFAULT_ENABLED;
  const el = document.getElementById("appEnableHexParsingEnable");
  if (el) el.checked = enabled;
}

function wireEnableHexParsingToggle() {
  const el = document.getElementById("appEnableHexParsingEnable");
  el?.addEventListener("change", async () => {
    try {
      saveBooleanFlagToStorage(ENABLE_HEX_PARSING_STORAGE_KEY, el.checked);
      resetTextToSitelenAudio({ announce: false });
      sitelenRenderer = null;
      sitelenRendererSignature = "";
      await renderFromTextarea();
      updateTextAudioButtons();
    } catch (error) {
      showAlertAndAnnounce(error?.message ?? String(error));
    }
  });
}

const ENABLE_BINARY_PARSING_STORAGE_KEY = "tpEnableBinaryParsing";
// Keep the page default exactly aligned with the current hex parsing default.
const ENABLE_BINARY_PARSING_DEFAULT_ENABLED = ENABLE_HEX_PARSING_DEFAULT_ENABLED;

function getEnableBinaryParsingEnabled() {
  return !!document.getElementById("appEnableBinaryParsingEnable")?.checked;
}

function applyEnableBinaryParsingFromStorage() {
  const enabled = loadBooleanFlagFromStorage(ENABLE_BINARY_PARSING_STORAGE_KEY)
    ?? ENABLE_BINARY_PARSING_DEFAULT_ENABLED;
  const el = document.getElementById("appEnableBinaryParsingEnable");
  if (el) el.checked = enabled;
}

function wireEnableBinaryParsingToggle() {
  const el = document.getElementById("appEnableBinaryParsingEnable");
  el?.addEventListener("change", async () => {
    try {
      saveBooleanFlagToStorage(ENABLE_BINARY_PARSING_STORAGE_KEY, el.checked);
      resetTextToSitelenAudio({ announce: false });
      sitelenRenderer = null;
      sitelenRendererSignature = "";
      await renderFromTextarea();
      updateTextAudioButtons();
    } catch (error) {
      showAlertAndAnnounce(error?.message ?? String(error));
    }
  });
}

const HALO_ENABLED_STORAGE_KEY = "tpHaloEnabled";
const HALO_COLOR_STORAGE_KEY   = "tpHaloHex";

const HALO_WIDTH_STORAGE_KEY   = "tpHaloWidthPx"; // 0 => auto

// default values
const HALO_DEFAULT_WIDTH = 0;

// default values
const HALO_DEFAULT_ENABLED = false;
const HALO_DEFAULT_HEX = "#FFFFFF";

const UNKNOWN_HIGHLIGHT_ENABLED_STORAGE_KEY = "tpUnknownHighlightEnabled";
const UNKNOWN_HIGHLIGHT_DEFAULT_ENABLED = true;

function loadUnknownHighlightEnabledFromStorage() {
  try {
const raw = localStorage.getItem(UNKNOWN_HIGHLIGHT_ENABLED_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveUnknownHighlightEnabledToStorage(v) {
  try { localStorage.setItem(UNKNOWN_HIGHLIGHT_ENABLED_STORAGE_KEY, v ? "1" : "0"); } catch {}
}

function getUnknownHighlightEnabled() {
  const el = document.getElementById("appUnknownHighlightEnable");
  return !!el?.checked;
}

function setUnknownHighlightEnabled(v) {
  const el = document.getElementById("appUnknownHighlightEnable");
  const b = !!v;
  if (el) el.checked = b;
  saveUnknownHighlightEnabledToStorage(b);
  return b;
}

const NUMERIC_CARTOUCHE_ABBREV_STORAGE_KEY = "tpAbbreviateNumericCartouches";
const NUMERIC_CARTOUCHE_ABBREV_DEFAULT_ENABLED = true;

function loadNumericCartoucheAbbrevFromStorage() {
  try {
const raw = localStorage.getItem(NUMERIC_CARTOUCHE_ABBREV_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveNumericCartoucheAbbrevToStorage(v) {
  try { localStorage.setItem(NUMERIC_CARTOUCHE_ABBREV_STORAGE_KEY, v ? "1" : "0"); } catch {}
}

function getNumericCartoucheAbbrevEnabled() {
  const el = document.getElementById("appNumericCartoucheAbbrevEnable");
  return !!el?.checked;
}

function setNumericCartoucheAbbrevEnabled(v) {
  const el = document.getElementById("appNumericCartoucheAbbrevEnable");
  const b = !!v;
  if (el) el.checked = b;
  saveNumericCartoucheAbbrevToStorage(b);
  return b;
}

function applyNumericCartoucheAbbrevFromStorage() {
  const saved = loadNumericCartoucheAbbrevFromStorage();
  setNumericCartoucheAbbrevEnabled(saved ?? NUMERIC_CARTOUCHE_ABBREV_DEFAULT_ENABLED);
}

function wireNumericCartoucheAbbrevToggle() {
  const el = document.getElementById("appNumericCartoucheAbbrevEnable");
  if (!el) return;
  el.addEventListener("change", async () => {
try {
  setNumericCartoucheAbbrevEnabled(el.checked);
  await renderFromTextarea();
} catch (e) {
  showAlertAndAnnounce(e?.message ?? String(e));
}
  });
}

const NUMERIC_CARTOUCHE_SPACERS_STORAGE_KEY = "tpShowSpacersInAbbreviatedCartouches";
const NUMERIC_CARTOUCHE_SPACERS_DEFAULT_ENABLED = true;

function loadNumericCartoucheSpacersFromStorage() {
  try {
const raw = localStorage.getItem(NUMERIC_CARTOUCHE_SPACERS_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveNumericCartoucheSpacersToStorage(value) {
  try {
localStorage.setItem(
  NUMERIC_CARTOUCHE_SPACERS_STORAGE_KEY,
  value ? "1" : "0"
);
  } catch {}
}

function getNumericCartoucheSpacersEnabled() {
  const el = document.getElementById("appNumericCartoucheSpacersEnable");
  return !!el?.checked;
}

function setNumericCartoucheSpacersEnabled(value, { persist = true } = {}) {
  const enabled = !!value;
  const el = document.getElementById("appNumericCartoucheSpacersEnable");
  if (el) el.checked = enabled;
  if (persist) saveNumericCartoucheSpacersToStorage(enabled);
  return enabled;
}

function applyNumericCartoucheSpacersFromStorage() {
  setNumericCartoucheSpacersEnabled(
loadNumericCartoucheSpacersFromStorage() ?? NUMERIC_CARTOUCHE_SPACERS_DEFAULT_ENABLED,
{ persist: false }
  );
}

function wireNumericCartoucheSpacersToggle() {
  const el = document.getElementById("appNumericCartoucheSpacersEnable");
  if (!el) return;

  el.addEventListener("change", async () => {
try {
  setNumericCartoucheSpacersEnabled(el.checked);
  await renderFromTextarea();
} catch (error) {
  showAlertAndAnnounce(error?.message ?? String(error));
}
  });
}

const NANPA_RELAXED_MODE_STORAGE_KEY = "tpNanpaRelaxedMode";
const NANPA_RELAXED_MODE_DEFAULT = "relaxed";

function normalizeNanpaRelaxedMode(value) {
  const s = String(value ?? "").trim().toLowerCase();
  return (s === "strict" || s === "relaxed")
    ? s
    : NANPA_RELAXED_MODE_DEFAULT;
}

function loadNanpaRelaxedModeFromStorage() {
  try {
const raw = localStorage.getItem(NANPA_RELAXED_MODE_STORAGE_KEY);
return raw == null ? null : normalizeNanpaRelaxedMode(raw);
  } catch {
return null;
  }
}

function saveNanpaRelaxedModeToStorage(value) {
  try { localStorage.setItem(NANPA_RELAXED_MODE_STORAGE_KEY, normalizeNanpaRelaxedMode(value)); } catch {}
}

function getNanpaRelaxedMode() {
  const sel = document.getElementById("appNanpaRelaxedModeSel");
  return normalizeNanpaRelaxedMode(sel?.value ?? NANPA_RELAXED_MODE_DEFAULT);
}

function getRelaxedNanpaLinjanEnabled() {
  return getNanpaRelaxedMode() === "relaxed";
}

function setNanpaRelaxedMode(value, { persist = true } = {}) {
  const mode = normalizeNanpaRelaxedMode(value);
  const sel = document.getElementById("appNanpaRelaxedModeSel");
  if (sel) sel.value = mode;
  if (persist) saveNanpaRelaxedModeToStorage(mode);
  return mode;
}

function applyNanpaRelaxedModeFromStorage() {
  setNanpaRelaxedMode(loadNanpaRelaxedModeFromStorage() ?? NANPA_RELAXED_MODE_DEFAULT, { persist: false });
}

function wireNanpaRelaxedModeSelect() {
  const sel = document.getElementById("appNanpaRelaxedModeSel");
  if (!sel) return;
  sel.addEventListener("change", async () => {
try {
  setNanpaRelaxedMode(sel.value);
  sitelenRenderer = null;
  sitelenRendererSignature = "";
  await renderFromTextarea();
} catch (e) {
  showAlertAndAnnounce(e?.message ?? String(e));
}
  });
}


function loadHaloEnabledFromStorage() {
  try {
const raw = localStorage.getItem(HALO_ENABLED_STORAGE_KEY);
if (raw == null) return null;
if (raw === "1" || raw === "true") return true;
if (raw === "0" || raw === "false") return false;
return null;
  } catch {
return null;
  }
}

function saveHaloEnabledToStorage(v) {
  try { localStorage.setItem(HALO_ENABLED_STORAGE_KEY, v ? "1" : "0"); } catch {}
}

function getHaloEnabled() {
  const el = document.getElementById("appHaloEnable");
  return !!el?.checked;
}

function setHaloEnabled(v) {
  const el = document.getElementById("appHaloEnable");
  const b = !!v;
  if (el) el.checked = b;
  saveHaloEnabledToStorage(b);
  return b;
}

function loadHaloHexFromStorage() {
  try { return normalizeHexColor(localStorage.getItem(HALO_COLOR_STORAGE_KEY)); }
  catch { return null; }
}

function saveHaloHexToStorage(hex) {
  try { localStorage.setItem(HALO_COLOR_STORAGE_KEY, hex); } catch {}
}


function loadHaloWidthFromStorage(){
  try{
const raw = localStorage.getItem(HALO_WIDTH_STORAGE_KEY);
if (raw == null) return null;
const n = Math.round(Number(raw));
if (!Number.isFinite(n) || n < 0) return null;
return n;
  } catch {
return null;
  }
}

function saveHaloWidthToStorage(px){
  try { localStorage.setItem(HALO_WIDTH_STORAGE_KEY, String(Math.max(0, Math.round(Number(px) || 0)))); } catch {}
}

function getHaloWidthOverridePx(){
  const el = document.getElementById("appHaloWidthSel");
  const n = Math.round(Number(el?.value ?? 0));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function setHaloWidthOverridePx(px){
  const el = document.getElementById("appHaloWidthSel");
  const n = Math.max(0, Math.round(Number(px) || 0));
  if (el) el.value = String(n);
  saveHaloWidthToStorage(n);
  return n;
}


function updateHaloWidthControlEnabled(){
  const widthEl = document.getElementById("appHaloWidthSel");
  if (!widthEl) return;
  widthEl.disabled = !getHaloEnabled();
}

function getHaloHex() {
  const pick = document.getElementById("appHaloPick");
  return normalizeHexColor(pick?.value) ?? HALO_DEFAULT_HEX;
}

function setHaloHex(hex) {
  const pick = document.getElementById("appHaloPick");
  const h = normalizeHexColor(hex) ?? HALO_DEFAULT_HEX;
  if (pick) pick.value = h;
  saveHaloHexToStorage(h);
  return h;
}

function initHaloControls() {
  const en = loadHaloEnabledFromStorage();
  setHaloEnabled(en ?? HALO_DEFAULT_ENABLED);

  const hx = loadHaloHexFromStorage();
  setHaloHex(hx ?? HALO_DEFAULT_HEX);

  const hw = loadHaloWidthFromStorage();
  setHaloWidthOverridePx(hw ?? HALO_DEFAULT_WIDTH);
  updateHaloWidthControlEnabled();

  const unknown = loadUnknownHighlightEnabledFromStorage();
  setUnknownHighlightEnabled(unknown ?? UNKNOWN_HIGHLIGHT_DEFAULT_ENABLED);
}

function wireHaloControls() {
  const en = document.getElementById("appHaloEnable");
  const pick = document.getElementById("appHaloPick");
  const widthEl = document.getElementById("appHaloWidthSel");
  const unknownEl = document.getElementById("appUnknownHighlightEnable");

  if (en) {
en.addEventListener("change", async () => {
  try {
    setHaloEnabled(en.checked);
    updateHaloWidthControlEnabled();
    await renderFromTextarea();
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});
  }

  if (pick) {
pick.addEventListener("input", async () => {
  try {
    const hex = getHaloHex();
    saveHaloHexToStorage(hex);
    await renderFromTextarea();
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});
  }

  if (widthEl) {
widthEl.addEventListener("change", async () => {
  try {
    // clamp + save
    setHaloWidthOverridePx(widthEl.value);
    // Only affects rendering when halo is enabled, but rerender regardless.
    await renderFromTextarea();
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});
  }

  if (unknownEl) {
unknownEl.addEventListener("change", async () => {
  try {
    setUnknownHighlightEnabled(unknownEl.checked);
    await renderFromTextarea();
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});
  }
}




/* ============================
   Font size selection (remember + query param)
   ============================ */
const FONT_SIZE_STORAGE_KEY = "tpFontPx";
const FONT_SIZE_QUERY_PARAM = "fontPx";
const FONT_SIZE_QUERY_PARAM_ALIAS = "fontSize";
const FONT_SIZE_ALLOWED = [8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 80, 88, 96, 104, 120, 144];

function clampAllowedFontPx(px) {
  const n = Number(px);
  if (!Number.isFinite(n)) return null;
  const i = Math.round(n);
  if (FONT_SIZE_ALLOWED.includes(i)) return i;
  if (i >= 8 && i <= 220) return i;
  return null;
}

function getFontPx() {
  const sel = document.getElementById("appFontSizeSel");
  const v = sel ? sel.value : "";
  const px = clampAllowedFontPx(v);
  return px ?? 56;
}

function setFontPx(px) {
  const val = clampAllowedFontPx(px) ?? 56;
  const sel = document.getElementById("appFontSizeSel");
  if (sel) {
    const exists = Array.from(sel.options).some(o => Number(o.value) === val);
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = String(val);
      opt.textContent = `${val} px`;
      sel.appendChild(opt);
    }
    sel.value = String(val);
  }
  try { localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(val)); } catch {}
  return val;
}

function readFontPxFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search || "");
    const raw = params.get(FONT_SIZE_QUERY_PARAM) ?? params.get(FONT_SIZE_QUERY_PARAM_ALIAS) ?? "";
    const val = clampAllowedFontPx(raw);
    return val;
  } catch {
    return null;
  }
}

function loadFontPxFromStorage() {
  try {
    const raw = localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    const val = clampAllowedFontPx(raw);
    return val;
  } catch {
    return null;
  }
}

function applyFontPxFromQueryOrStorage() {
  const q = readFontPxFromQuery();
  if (q != null) { setFontPx(q); return; }
  const s = loadFontPxFromStorage();
  if (s != null) setFontPx(s);
  else setFontPx(56);
}

function wireFontSizeSelect() {
  const sel = document.getElementById("appFontSizeSel");
  if (!sel) return;
  sel.addEventListener("change", async () => {
    try {
      setFontPx(sel.value);
      sitelenFontController.resetFontLoadState();
      await renderFromTextarea();
    } catch (e) {
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  });
}

const ALIGN_STORAGE_KEY = "tpAlignMode";

function loadAlignFromStorage(){
  try{
    const v = String(localStorage.getItem(ALIGN_STORAGE_KEY) ?? "").toLowerCase();
    return (v === "left" || v === "center" || v === "right") ? v : null;
  } catch {
    return null;
  }
}

function saveAlignToStorage(v){
  try { localStorage.setItem(ALIGN_STORAGE_KEY, v); } catch {}
}

function setAlignMode(v){
  const mode = (v === "center" || v === "right") ? v : "left";
  const sel = document.getElementById("appAlignSel");
  if (sel) sel.value = mode;
  saveAlignToStorage(mode);
  return mode;
}

function applyAlignFromStorage(){
  const s = loadAlignFromStorage();
  if (s) setAlignMode(s);
  else setAlignMode("left");
}



function getAlignMode(){
  const sel = document.getElementById("appAlignSel");
  const v = String(sel?.value ?? "left");
  return (v === "center" || v === "right") ? v : "left";
}

function alignFactor(mode){
  if (mode === "center") return 0.5;
  if (mode === "right") return 1.0;
  return 0.0;
}

function wireAlignSelect(){
  const sel = document.getElementById("appAlignSel");
  if (!sel) return;
  sel.addEventListener("change", async () => {
    try {
      setAlignMode(sel.value);
      await renderFromTextarea();
    } catch (e) {
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  });
}

const SPACING_PRESET_STORAGE_KEY = "tpSpacingPreset";
const SPACING_PRESET_DEFAULT = "default";
const SPACING_PRESET_ALLOWED = new Set(["default", "compact", "comfortable"]);

function normalizeSpacingPreset(value) {
  const s = String(value ?? "").trim().toLowerCase();
  return SPACING_PRESET_ALLOWED.has(s) ? s : SPACING_PRESET_DEFAULT;
}

function loadSpacingPresetFromStorage() {
  try {
    const raw = localStorage.getItem(SPACING_PRESET_STORAGE_KEY);
    return raw == null ? null : normalizeSpacingPreset(raw);
  } catch {
    return null;
  }
}

function saveSpacingPresetToStorage(value) {
  try { localStorage.setItem(SPACING_PRESET_STORAGE_KEY, normalizeSpacingPreset(value)); } catch {}
}

function getSpacingPreset() {
  const sel = document.getElementById("appSpacingPresetSel");
  return normalizeSpacingPreset(sel?.value ?? SPACING_PRESET_DEFAULT);
}

function setSpacingPreset(value, { persist = true } = {}) {
  const preset = normalizeSpacingPreset(value);
  const sel = document.getElementById("appSpacingPresetSel");
  if (sel) sel.value = preset;
  if (persist) saveSpacingPresetToStorage(preset);
  return preset;
}

function applySpacingPresetFromStorage() {
  setSpacingPreset(loadSpacingPresetFromStorage() ?? SPACING_PRESET_DEFAULT, { persist: false });
}

function wireSpacingPresetSelect() {
  const sel = document.getElementById("appSpacingPresetSel");
  if (!sel) return;
  sel.addEventListener("change", async () => {
    try {
      setSpacingPreset(sel.value);
      await renderFromTextarea();
    } catch (e) {
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  });
}

const WORD_GAP_PX  = 12;
const LINE_GAP_PX  = 18;

function wordGapForPx(px){
  const p = Math.max(8, Number(px ?? 56));
  return Math.max(2, Math.min(24, Math.round(p * 0.22)));  // ~22% of font size
}

function cartoucheLeadGapForPx(fontPx){
  // smaller than normal word gap; tune these
  const p = Math.max(8, Number(fontPx ?? 56));
  return Math.max(0, Math.round(p * 0.08)); // e.g. ~8% of font size
}

function lineGapForPx(px){
  const p = Math.max(8, Number(px ?? 56));
  return Math.max(4, Math.min(40, Math.round(p * 0.32)));  // ~32% of font size
}

const CARTOUCHE_START_CP = 0xF1990;
const CARTOUCHE_END_CP   = 0xF1991;

// Long "pi { ... }" container glyphs
const LONG_PI_START_CP = 0xF1993;  // 0xF1997;  // // START OF LONG PI
const LONG_PI_EXT_CP   =  0xF1994; // 0xF1998;  //  // COMBINING LONG PI EXTENSION

function tokenHasOpenCurly(tok) {
  return String(tok ?? "").includes("{");
}

function tokenHasCloseCurly(tok) {
  return String(tok ?? "").includes("}");
}

function extractCurlyContentFromTokens(tokens, startIdx) {
  let j = startIdx;
  while (j < tokens.length && !tokenHasCloseCurly(tokens[j])) j++;
  if (j >= tokens.length) return null; // no closing brace

  const joined = tokens.slice(startIdx, j + 1).join(" ");
  const open = joined.indexOf("{");
  const close = joined.lastIndexOf("}");
  if (open < 0 || close < 0 || close <= open) return null;

  const inner = joined.slice(open + 1, close).trim();
  return { inner, endIndex: j };
}

// Letters-only normalization (used by number-phrase parsing etc.)
function normalizeTpWord(raw) { return String(raw ?? "").toLowerCase().replace(/[^a-z]/g, ""); }

// NEW: glyph-key normalization (used for WORD_TO_UCSUR_CP lookups)
// Keeps: a-z plus ^ < > : , . and middle dot ·
function normalizeTpGlyphKey(raw) {
  return String(raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z^<>:,.·]/g, "");
}

function parseKnownTpWords(innerText) {
  // UPDATED: accept known glyph-keys, not just letters-only words
  const raw = String(innerText ?? "");
  const parts = raw.split(/\s+/).map(normalizeTpGlyphKey).filter(Boolean);
  const known = parts.filter(w => WORD_TO_UCSUR_CP[w] != null);
  return known;
}




   

/* ============================
   Remember Traditional/Uniform + query param
   ============================ */
const NL_MODE_STORAGE_KEY = "nlMode";
const NL_MODE_QUERY_PARAM = "nlMode";
const NL_MODE_QUERY_PARAM_ALIAS = "cartoucheDisplay";

function getNanpaLinjanMode() {
  //const el = document.querySelector('input[name="appNlMode"]:checked');
  //return (el && (el.value === "uniform" || el.value === "traditional")) ? el.value : "traditional";
  return "uniform";
}

function setNanpaLinjanMode(mode) {
  const v = (mode === "uniform") ? "uniform" : "traditional";
  const target = document.querySelector(`input[name="appNlMode"][value="${v}"]`);
  if (target) target.checked = true;
  try { localStorage.setItem(NL_MODE_STORAGE_KEY, v); } catch {}
}

function loadNanpaLinjanModeFromStorage() {
  try {
    const v = localStorage.getItem(NL_MODE_STORAGE_KEY);
    if (v === "uniform" || v === "traditional") setNanpaLinjanMode(v);
  } catch {}
}

function readNanpaLinjanModeFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search || "");
    const raw =
      params.get(NL_MODE_QUERY_PARAM) ??
      params.get(NL_MODE_QUERY_PARAM_ALIAS) ??
      "";
    const v = String(raw).toLowerCase().trim();
    if (v === "uniform" || v === "traditional") return v;
  } catch {}
  return null;
}

function applyNanpaLinjanModeFromQueryOrStorage() {
  const q = readNanpaLinjanModeFromQuery();
  if (q) { setNanpaLinjanMode(q); return; }
  loadNanpaLinjanModeFromStorage();
}

function wireNanpaLinjanModeRadios() {
  const radios = document.querySelectorAll('input[name="appNlMode"]');
  radios.forEach(r => {
    r.addEventListener("change", async () => {
      try {
        setNanpaLinjanMode(getNanpaLinjanMode());
        await renderFromTextarea();
      } catch (e) {
        showAlertAndAnnounce(e?.message ?? String(e));
      }
    });
  });
}

/* ============================
   Optional default input from query param (not remembered)
   ============================ */
const INPUT_TEXT_QUERY_PARAM = "text";
const INPUT_TEXT_QUERY_PARAM_ALIAS = "input";

function readDefaultInputFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search || "");
    const raw = params.get(INPUT_TEXT_QUERY_PARAM) ?? params.get(INPUT_TEXT_QUERY_PARAM_ALIAS);
    if (raw == null) return null;

    const s = String(raw);
    if (!s.trim()) return null;

    return s.replace(/\\n/g, "\n");
  } catch {
    return null;
  }
}

function applyDefaultInputFromQuery() {
  const s = readDefaultInputFromQuery();
  if (s == null) return;
  if (elTextIn) elTextIn.value = s;
}

function normalizeNonDrawableSourceTokensForRendererInput(rawText) {
  const raw = String(rawText ?? "");

  // The renderer now recognizes standalone "zz" directly and emits U+3000
  // IDEOGRAPHIC SPACE itself. Preserve the user's source text exactly here.
  // In particular, do not wrap zz/U+3000 in synthetic double quotes: doing so
  // makes the renderer's optional "interpret double quotes as te/to" mode
  // incorrectly manufacture te/to around a spacing token the user never quoted.
  return raw;
}

const TTS_PREPARE_INPUT_DEBUG_PREFIX = "[tts-prepareInput]";
let ttsPrepareInputCallSeq = 0;

function ttsPrepareShortString(value, limit = 2000) {
  const s = String(value ?? "");
  if (s.length <= limit) return s;
  return s.slice(0, limit) + `…<+${s.length - limit} chars>`;
}

function ttsPrepareSummarizeMapValue(value) {
  if (value == null) return value;
  if (typeof value !== "object") return value;
  return {
    input: ttsPrepareShortString(value.input, 800),
    inputForceNormal: ttsPrepareShortString(value.inputForceNormal, 800),
    forceNormal: !!value.forceNormal,
    requiresAtDb: !!value.requiresAtDb
  };
}

function ttsPrepareFlatValue(value) {
  if (value == null) return String(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); }
  catch { return JSON.stringify(String(value)); }
}

function ttsPrepareFlatPayload(payload) {
  if (!payload || typeof payload !== "object") return payload == null ? "" : `value=${ttsPrepareFlatValue(payload)}`;
  return Object.entries(payload)
    .map(([key, value]) => `${key}=${ttsPrepareFlatValue(value)}`)
    .join(" ");
}

function ttsPrepareExtractAtDbLookups(rawText) {
  const out = [];
  const text = String(rawText ?? "");
  const re = /\S+@db\b/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const rawToken = m[0];
    const cleanKey = rawToken.slice(0, -3).replace(/_/g, " ");
    let mapHasKey = false;
    let mapValueSummary = undefined;
    try {
      mapHasKey = !!pageMap?.has?.(cleanKey);
      if (mapHasKey) mapValueSummary = ttsPrepareSummarizeMapValue(pageMap.get(cleanKey));
    } catch (err) {
      mapValueSummary = { error: err?.message ?? String(err) };
    }
    out.push({
      rawToken,
      cleanKey,
      index: m.index,
      end: m.index + rawToken.length,
      mapHasKey,
      mapValueSummary
    });
  }
  return out;
}

function ttsPrepareFirstAtDbFlatFields(lookups) {
  const first = Array.isArray(lookups) && lookups.length ? lookups[0] : null;
  return {
    atDbLookupCount: Array.isArray(lookups) ? lookups.length : 0,
    atDb0RawToken: first?.rawToken ?? null,
    atDb0CleanKey: first?.cleanKey ?? null,
    atDb0MapHasKey: first?.mapHasKey ?? null,
    atDb0MapValue: first?.mapValueSummary ?? null
  };
}

function ttsPrepareLog(label, payload) {
  try {
    console.warn(`${TTS_PREPARE_INPUT_DEBUG_PREFIX} label=${JSON.stringify(label)} ${ttsPrepareFlatPayload(payload)}`);
  } catch {}
}

function prepareRendererInputFromRawText(rawText, { context = "unknown" } = {}) {
  const callId = ++ttsPrepareInputCallSeq;
  const rawInput = String(rawText ?? "");
  const controlTokenNormalizedInput = normalizeNonDrawableSourceTokensForRendererInput(rawInput);
  const atDbLookupsBeforePrepare = ttsPrepareExtractAtDbLookups(controlTokenNormalizedInput);

  ttsPrepareLog("START", {
    callId,
    context,
    rawInput: ttsPrepareShortString(rawInput),
    controlTokenNormalizedInput: ttsPrepareShortString(controlTokenNormalizedInput),
    rawInputLength: rawInput.length,
    controlTokenNormalizedInputLength: controlTokenNormalizedInput.length,
    pageMapSize: pageMap?.size ?? null,
    pageMapHasNemen: pageMap?.has?.("Nemen") ?? null,
    pageMapValueNemen: pageMap?.has?.("Nemen") ? ttsPrepareSummarizeMapValue(pageMap.get("Nemen")) : null,
    ...ttsPrepareFirstAtDbFlatFields(atDbLookupsBeforePrepare),
    atDbLookupsBeforePrepare
  });

  let preparedInput;
  try {
    preparedInput = CartoucheApi.prepareInput(controlTokenNormalizedInput, pageMap);
  } catch (err) {
    ttsPrepareLog("ERROR", {
      callId,
      context,
      error: err?.message ?? String(err),
      stack: err?.stack ?? null
    });
    throw err;
  }

  const resultPayload = {
    callId,
    context,
    preparedInput: ttsPrepareShortString(preparedInput),
    preparedInputLength: String(preparedInput ?? "").length,
    changedByControlTokenNormalization: controlTokenNormalizedInput !== rawInput,
    changedByCartouchePrepareInput: preparedInput !== controlTokenNormalizedInput,
    stillContainsAtDb: /@db\b/.test(String(preparedInput ?? ""))
  };

  ttsPrepareLog("END", resultPayload);
  try {
    window.__TTS_LAST_PREPARE_INPUT__ = {
      ...resultPayload,
      rawInput,
      controlTokenNormalizedInput,
      atDbLookupsBeforePrepare
    };
  } catch {}

  return preparedInput;
}

function prepareRendererInputFromTextareaValue() {
  return prepareRendererInputFromRawText(String(elTextIn?.value ?? ""), { context: "prepareRendererInputFromTextareaValue" });
}

/* ============================
   Word → UCSUR map
   ============================ */
const WORD_TO_UCSUR_CP = {
  "a": 0xF1900, "akesi": 0xF1901, "ala": 0xF1902, "alasa": 0xF1903,
  "ale": 0xF1904, "ali": 0xF1904, "anpa": 0xF1905, "ante": 0xF1906, "anu": 0xF1907,
  "awen": 0xF1908, "e": 0xF1909, "en": 0xF190A, "esun": 0xF190B, "ijo": 0xF190C,
  "ike": 0xF190D, "ilo": 0xF190E, "insa": 0xF190F, "jaki": 0xF1910, "jan": 0xF1911,
  "jelo": 0xF1912, "jo": 0xF1913, "kala": 0xF1914, "kalama": 0xF1915, "kama": 0xF1916,
  "kasi": 0xF1917, "ken": 0xF1918, "kepeken": 0xF1919, "kili": 0xF191A, "kiwen": 0xF191B,
  "ko": 0xF191C, "kon": 0xF191D, "kule": 0xF191E, "kulupu": 0xF191F, "kute": 0xF1920,
  "la": 0xF1921, "lape": 0xF1922, "laso": 0xF1923, "lawa": 0xF1924, "len": 0xF1925,
  "lete": 0xF1926, "li": 0xF1927, "lili": 0xF1928, "linja": 0xF1929, "lipu": 0xF192A,
  "loje": 0xF192B, "lon": 0xF192C, "luka": 0xF192D, "lukin": 0xF192E, "lupa": 0xF192F,
  "ma": 0xF1930, "mama": 0xF1931, "mani": 0xF1932, "meli": 0xF1933, "mi": 0xF1934,
  "mije": 0xF1935, "moku": 0xF1936, "moli": 0xF1937, "monsi": 0xF1938, "mu": 0xF1939,
  "mun": 0xF193A, "musi": 0xF193B, "mute": 0xF193C, "nanpa": 0xF193D, "nasa": 0xF193E,
  "nasin": 0xF193F, "nena": 0xF1940,
  "ni": 0xF1941,

  "nimi": 0xF1942, "noka": 0xF1943,
  "o": 0xF1944, "olin": 0xF1945, "ona": 0xF1946, "open": 0xF1947, "pakala": 0xF1948,
  "pali": 0xF1949, "palisa": 0xF194A, "pan": 0xF194B, "pana": 0xF194C, "pi": 0xF194D,
  "pilin": 0xF194E, "pimeja": 0xF194F, "pini": 0xF1950, "pipi": 0xF1951, "poka": 0xF1952,
  "poki": 0xF1953, "pona": 0xF1954, "pu": 0xF1955, "sama": 0xF1956, "seli": 0xF1957,
  "selo": 0xF1958, "seme": 0xF1959,
  "sewi": 0xF195A,
 
  "sijelo":0xF195B, "sike": 0xF195C, "sin": 0xF195D,
  "sina": 0xF195E, "sinpin": 0xF195F, "sitelen": 0xF1960, "sona": 0xF1961, "soweli": 0xF1962,
  "su": 0xF19A6,
  "suli": 0xF1963, "suno": 0xF1964, "supa": 0xF1965, "suwi": 0xF1966, "tan": 0xF1967,
  "taso": 0xF1968, "tawa": 0xF1969, "telo": 0xF196A, "tenpo": 0xF196B, "toki": 0xF196C,
  "tomo": 0xF196D, "tu": 0xF196E, "unpa": 0xF196F, "uta": 0xF1970, "utala": 0xF1971,
  "walo": 0xF1972, "wan": 0xF1973, "waso": 0xF1974, "wawa": 0xF1975, "weka": 0xF1976,
  "wile": 0xF1977, "namako": 0xF1978, "kin": 0xF1979, "oko": 0xF197A, "kipisi": 0xF197B,
  "leko": 0xF197C, "monsuta": 0xF197D, "tonsi": 0xF197E, "jasima": 0xF197F,
  "kijetesantakalu": 0xF1980, "soko": 0xF1981, "meso": 0xF1982, "epiku": 0xF1983,
  "kokosila": 0xF1984, "lanpan": 0xF1985, "n": 0xF1986, "misikeke": 0xF1987, "ku": 0xF1988,
  "pake": 0xF19A0, "apeja": 0xF19A1, "majuna": 0xF19A2, "powe": 0xF19A3,
    "linluwi":0xF19A4,
  
     "sewi^": 0xF198C,
  "ni>": 0xF198B,
  "ni^": 0xF198A,
  "ni<": 0xF1989,
  
  // punctuation / helpers
  "·": 0xF199C, ":": 0xF199D, ",": 0xF199E,
  "ota": 0xF199C, "kolon": 0xF199D, "koma": 0xF199E,
 

  // NEW: full stop (requested)
  ".": 0xF199C
};
//


function isKnownTpWord(w) { return WORD_TO_UCSUR_CP[w] != null; }

/* ============================
   Glyph-token normalization
   ============================ */
function normalizeTpGlyphToken(raw) {
  const s0 = String(raw ?? "").trim().toLowerCase();
  if (!s0) return "";

  // keep pure punctuation tokens
  if (s0 === ":" || s0 === "·" || s0 === "," || s0 === ".") return s0;

  const stripped = s0.replace(/^[^a-z^<>:,.·]+|[^a-z^<>:,.·]+$/g, "");
  if (!stripped) return "";

  return normalizeTpGlyphKey(stripped);
}

function isKnownTpGlyphToken(t) { return WORD_TO_UCSUR_CP[t] != null; }

/* ============================
   Nanpa-linja-n mappings
   ============================ */
const NANPA_LINJA_N_WORD_TO_CP = {
  "nanpa": 0xF193D,
  "nasa":  0xF193E,
  "nasin": 0xF193F,
  "nena":  0xF1940,
  "ni":    0xF1941,
  "nimi":  0xF1942,
  "noka":  0xF1943,

  "esun":  0xF190B,
  "en":    0xF190A,
  "e":     0xF1909,

  "o":     0xF1944,
  "ona":   0xF1946,
  "ota":   0xF199C,
  "open":  0xF1947,

  "kulupu":0xF191F,
  "kipisi": 0xF197B,

  "ijo":   0xF190C,
  "wan":   0xF1973,
  "tu":    0xF196E,
  "seli":  0xF1957,
  "awen":  0xF1908,
  "luka":  0xF192D,
  "utala": 0xF1971,
  "mun":   0xF193A,
  "pipi":  0xF1951,
  "jo":    0xF1913,

    // time delimiter support (cartouche path)
  "kolon": 0xF199D,
  ":":     0xF199D
};

const CP_NANPA = NANPA_LINJA_N_WORD_TO_CP["nanpa"];
const CP_NENA  = NANPA_LINJA_N_WORD_TO_CP["nena"];
const CP_EN    = NANPA_LINJA_N_WORD_TO_CP["en"];

const UNIFORM_TO_NENA = new Set([
  NANPA_LINJA_N_WORD_TO_CP["nasa"],
  NANPA_LINJA_N_WORD_TO_CP["nasin"],
  NANPA_LINJA_N_WORD_TO_CP["ni"],
  NANPA_LINJA_N_WORD_TO_CP["nimi"],
  NANPA_LINJA_N_WORD_TO_CP["noka"],
  NANPA_LINJA_N_WORD_TO_CP["nena"]
]);

const UNIFORM_TO_EN = new Set([
  NANPA_LINJA_N_WORD_TO_CP["e"],
  NANPA_LINJA_N_WORD_TO_CP["en"],
  NANPA_LINJA_N_WORD_TO_CP["esun"]
]);

function uniformizeNanpaLinjanCartoucheCps(cps) {
  const a = Array.from(cps ?? []);
  if (a.length === 0) return a;

  for (let i = 0; i < a.length; i++) {
    const cp = a[i];

    if (cp === CP_NANPA) {
      if (i !== 0 && i !== a.length - 1) a[i] = CP_NENA;
      continue;
    }
    if (UNIFORM_TO_NENA.has(cp)) { a[i] = CP_NENA; continue; }
    if (UNIFORM_TO_EN.has(cp))   { a[i] = CP_EN; continue; }
  }
  return a;
}

const DIGIT_TOKENS = new Set(["NI","WE","TE","SE","NA","LE","NU","ME","PE","JE"]);
const TOKEN_PREFIXES = ["KEKEKE","KEKE","KE","NONONO","NONO","OK","NE","NO"];

function nanpaCapsHasAtLeastOneDigitToken(tokens) {
  for (const t of (tokens ?? [])) {
    if (DIGIT_TOKENS.has(t)) return true;
  }
  return false;
}

function tokenizeNanpaCaps(caps) {
  if (caps == null) throw new Error("caps must be a string");
  const s = String(caps).trim().toUpperCase();
  if (!s) throw new Error("caps is empty");
  if (!s.endsWith("N")) throw new Error("nanpa-caps must end with final terminator 'N'");
  if (!s.startsWith("NE")) throw new Error("nanpa-caps must start with 'NE'");

  const tokens = [];
  let i = 0;
  const end = s.length;

  while (i < end - 1) {
    let matched = null;
    for (const pref of TOKEN_PREFIXES) {
      if (s.startsWith(pref, i)) { matched = pref; break; }
    }
    if (matched != null) { tokens.push(matched); i += matched.length; continue; }

    if (i + 2 <= end - 1) {
      const two = s.slice(i, i + 2);
      if (DIGIT_TOKENS.has(two)) { tokens.push(two); i += 2; continue; }
    }

    throw new Error(`Invalid tokenization at position ${i} in caps string "${caps}"`);
  }

  tokens.push("N");
  return tokens;
}

function isValidNanpaLinjanProperName(raw) {
  const s = String(raw ?? "").replace(/\s+/g, "");
  if (!s) return false;
  if (!/^[a-zA-Z]+$/.test(s)) return false;
  if (!/[nN]$/.test(s)) return false;

  const core = s.slice(0, -1);
  if (core.length < 2 || (core.length % 2) !== 0) return false;

  const caps = core.toUpperCase() + "N";
  if (!caps.startsWith("NE")) return false;

  try { tokenizeNanpaCaps(caps); return true; }
  catch { return false; }
}

const NUMBER_CODE_LETTER_TO_PAIR = {
  "I":"NI","W":"WE","T":"TE","S":"SE","A":"NA",
  "L":"LE","U":"NU","M":"ME","P":"PE","J":"JE"
};

function normalizeNumberCodeInput(raw) {
  return String(raw ?? "").trim().replace(/\s+/g, "");
}

function tryParseNanpaLinjanNumberCodeToCaps(raw) {
  const s0 = normalizeNumberCodeInput(raw);
  if (!s0) return null;
  if (!s0.toUpperCase().startsWith("#~")) return null;

  // CHANGED: body must be let, not const
  let body = s0.slice(2).toUpperCase();
  if (!body) throw new Error("Number code '#~' must have letters after it.");
  if (!/^[A-Z]+$/.test(body)) throw new Error("Number code may only contain letters A–Z after '#~'.");

  // NEW: treat trailing "OK" as percent marker token (not O-then-K operators)
  let hasPercent = false;
  if (body.endsWith("OK")) {
    hasPercent = true;
    body = body.slice(0, -2);
    if (!body) throw new Error("Number code '#~' cannot be only 'OK' (no numeric content).");
  }

  const tokens = ["NE"];
  let i = 0;

  function ensureNEBeforeOperatorRun() {
    if (tokens[tokens.length - 1] !== "NE") tokens.push("NE");
  }

  while (i < body.length) {
    const ch = body[i];

    if (ch === "O") {
      let j = i;
      while (j < body.length && body[j] === "O") j++;
      const count = j - i;
      if (count < 1 || count > 3) throw new Error("Invalid run of 'O' in number code (max 3).");

      if (count === 1) {
        if (i === 0) tokens.push("NO");
        else tokens.push("NO","NE");
      } else {
        tokens.push("NO".repeat(count)); // NONO / NONONO
      }

      i = j;
      continue;
    }

    if (ch === "K") {
      let j = i;
      while (j < body.length && body[j] === "K") j++;
      const count = j - i;
      if (count < 1 || count > 3) throw new Error("Invalid run of 'K' in number code (max 3).");

      ensureNEBeforeOperatorRun();
      tokens.push("KE".repeat(count)); // KE / KEKE / KEKEKE
      i = j;
      continue;
    }

    const pair = NUMBER_CODE_LETTER_TO_PAIR[ch];
    if (!pair) throw new Error(`Invalid letter '${ch}' in number code.`);
    tokens.push(pair);
    i += 1;
  }

  // NEW: insert OK *before* final N terminator
  if (hasPercent) tokens.push("OK");

  tokens.push("N");

  const caps = tokens.join("");
  tokenizeNanpaCaps(caps);
  return { caps };
}

const TOKEN_TO_DIGIT_CHAR = {
  "NI":"0","WE":"1","TE":"2","SE":"3","NA":"4",
  "LE":"5","NU":"6","ME":"7","PE":"8","JE":"9"
};

const TOKEN_TO_DIGIT_WORD = {
  "NI":"ijo","WE":"wan","TE":"tu","SE":"seli","NA":"awen",
  "LE":"luka","NU":"utala","ME":"mun","PE":"pipi","JE":"jo"
};

const WORD_FOR_NEGATIVE_SIGN = "ona";

function nanpaCapsTokensToTpWords(tokens, { mode = "traditional" } = {}) {
  if (!tokens || tokens.length === 0) return [];

  const uniform = (mode === "uniform");
  const out = [];

  const E_WORD = uniform ? "en" : "esun";
  const E_WORD_FOR_NE_AFTER_START = uniform ? "en" : "e";
  const N_WORD = uniform ? "nena" : "nasa";

  const N_WORD_DECIMAL_POINT = uniform ? "nena" : "ni";
  const N_WORD_FRACTION = "nena";
  const N_END_WORD = "nanpa";

  let afterStartingNe = false;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];

    if (t === "NE") {
      if (out.length === 0) {
        out.push("nanpa", E_WORD);
        afterStartingNe = true;
      } else {
        out.push(N_WORD, E_WORD_FOR_NE_AFTER_START);
        afterStartingNe = false;
      }
      continue;
    }

    if (DIGIT_TOKENS.has(t)) {
      afterStartingNe = false;
      const digitWord = TOKEN_TO_DIGIT_WORD[t];
      if (t === "NI" || t === "NA" || t === "NU") out.push(N_WORD, digitWord);
      else out.push(digitWord, E_WORD);
      continue;
    }

    if (t === "NO") {
      if (afterStartingNe) {
        out.push(N_WORD, WORD_FOR_NEGATIVE_SIGN);
        afterStartingNe = false;
        continue;
      }

      const nxt = (i + 1 < tokens.length) ? tokens[i + 1] : null;
      if (nxt === "NE") {
        out.push(N_WORD_DECIMAL_POINT, "o", N_WORD, E_WORD_FOR_NE_AFTER_START);
        afterStartingNe = false;
        i += 1;
        continue;
      }

      out.push(N_WORD_DECIMAL_POINT, "o");
      afterStartingNe = false;
      continue;
    }

    if (t === "NONO") {
      out.push("nena","o","nena","o");
      afterStartingNe = false;
      continue;
    }

    if (t === "NONONO") {
      out.push(N_WORD,"o",N_WORD,"o",N_WORD,"o");
      afterStartingNe = false;
      continue;
    }

    if (t === "KE") { out.push("kulupu", E_WORD_FOR_NE_AFTER_START); afterStartingNe=false; continue; }
    if (t === "KEKE") { out.push("kulupu",E_WORD_FOR_NE_AFTER_START,"kulupu",E_WORD_FOR_NE_AFTER_START); afterStartingNe=false; continue; }
    if (t === "KEKEKE") { out.push("kulupu",E_WORD_FOR_NE_AFTER_START,"kulupu",E_WORD_FOR_NE_AFTER_START,"kulupu",E_WORD_FOR_NE_AFTER_START); afterStartingNe=false; continue; }

    if (t === "N") { out.push(N_END_WORD); afterStartingNe=false; continue; }

    throw new Error(`Unknown token "${t}"`);
  }

  return out;
}

// Time cartouche: rewrite the NE+KE delimiter expansion so the glyph shows kolon (:) not kulupu.
// This preserves the surrounding "NE scaffolding" (nena/en ... join) and only swaps the delimiter word.
function replaceTimeSeparatorsTpWords(tpWords, mode) {
  const join = (mode === "uniform") ? "en" : "e";
  const nWord = (mode === "uniform") ? "nena" : "nasa";
  const pattern = [nWord, join, "kulupu", join];

  const out = [];
  for (let i = 0; i < tpWords.length; ) {
    const isMatch =
      i + pattern.length <= tpWords.length &&
      pattern.every((w, k) => tpWords[i + k] === w);

    if (isMatch) {
      // IMPORTANT: output "nena en kolon en" (or "nasa e kolon e"), not just "kolon"
      out.push(nWord, join, "kolon", join);
      i += pattern.length;
    } else {
      out.push(tpWords[i]);
      i += 1;
    }
  }
  return out;
}

function nanpaCapsToNanpaLinjanCodepoints(caps, { mode = "traditional", isTime = false } = {}) {
  const tokens = tokenizeNanpaCaps(caps);
  if (!nanpaCapsHasAtLeastOneDigitToken(tokens)) return null;

  // Consume OK as a flag (your earlier change)
  let hasPercent = false;
  const tokensNoOk = [];
  for (const t of tokens) {
    if (t === "OK") { hasPercent = true; continue; }
    tokensNoOk.push(t);
  }

        
  const tpWords = nanpaCapsTokensToTpWords(tokensNoOk, { mode });
  const tpWordsFinal = isTime ? replaceTimeSeparatorsTpWords(tpWords, mode) : tpWords;


  const cps = [];
  for (const w of tpWordsFinal) {
    const cp = NANPA_LINJA_N_WORD_TO_CP[w];
    if (cp == null) return null;
    cps.push(cp);
  }

  // Keep existing uniformization behavior
  const out = (mode === "uniform") ? uniformizeNanpaLinjanCartoucheCps(cps) : cps;

  // NEW: mode-aware percent marker (insert before final "nanpa")
  if (hasPercent) {
    const suffixWords = (mode === "uniform")
      ? ["nena", "open", "kipisi", "en"]
      : ["noka", "open", "kipisi", "e"];   // FIX: noka (not nasa)

    const suffixCps = [];
    for (const w of suffixWords) {
      const cp = NANPA_LINJA_N_WORD_TO_CP[w];
      if (cp == null) return null;
      suffixCps.push(cp);
    }

    // Insert before the closing nanpa, if present
    const lastNanpaIdx = out.lastIndexOf(CP_NANPA);
    if (lastNanpaIdx >= 0) out.splice(lastNanpaIdx, 0, ...suffixCps);
    else out.push(...suffixCps);
  }


  return out;
}



function tryDecodeNanpaLinjanIdentifierToCodepoints(rawText, { mode = "traditional" } = {}) {
  const s = String(rawText ?? "").trim();
  if (!s) return null;

  try {
    const parsed = tryParseNanpaLinjanNumberCodeToCaps(s);
    if (parsed?.caps) {
      const isTime = nanpaCapsIsValidTimeOrDate(parsed.caps);
      return nanpaCapsToNanpaLinjanCodepoints(parsed.caps, { mode, isTime });
    }
  } catch {
    return null;
  }

  if (!isValidNanpaLinjanProperName(s)) return null;

  const compact = s.replace(/\s+/g, "");
  const core = compact.slice(0, -1);

  const coreUpper = core.toUpperCase();
  let caps;

  // NEW: trailing NOKE => OKN
  if (coreUpper.endsWith("NOKE")) {
    const base = coreUpper.slice(0, -4);
    if (!base) return null;
    caps = base + "OKN";
  } else {
    caps = coreUpper + "N";
  }

  const isTime = nanpaCapsIsValidTimeOrDate(caps);
  return nanpaCapsToNanpaLinjanCodepoints(caps, { mode, isTime });

}

/* ============================================================
   Decimal recognizer + caps encoder
   ============================================================ */
const VULGAR_FRACTIONS = new Map([
  ["¼", [1, 4]], ["½", [1, 2]], ["¾", [3, 4]],
  ["⅐", [1, 7]], ["⅑", [1, 9]], ["⅒", [1, 10]],
  ["⅓", [1, 3]], ["⅔", [2, 3]],
  ["⅕", [1, 5]], ["⅖", [2, 5]], ["⅗", [3, 5]], ["⅘", [4, 5]],
  ["⅙", [1, 6]], ["⅚", [5, 6]],
  ["⅛", [1, 8]], ["⅜", [3, 8]], ["⅝", [5, 8]], ["⅞", [7, 8]],
  ["↉", [0, 3]],
]);

function normalizeVulgarFractionInput(raw) {
  if (raw == null) return "";
  let s = String(raw).trim();
  if (!s) return s;

  s = s.replace(/\u2044/g, "/");

  let found = null;
  for (const ch of s) {
    if (VULGAR_FRACTIONS.has(ch)) { found = ch; break; }
  }
  if (!found) return s;

  const lastChar = s.slice(-1);
  if (!VULGAR_FRACTIONS.has(lastChar)) {
    throw new Error("Vulgar fraction characters must appear at the end (e.g., 9¾ or ¾).");
  }

  if (s.slice(1).includes("-")) {
    throw new Error("Only one negative sign is allowed, and it must be at the start.");
  }

  const [num, den] = VULGAR_FRACTIONS.get(lastChar);
  const prefixRaw = s.slice(0, -1).trim();

  if (!prefixRaw) return `${num}/${den}`;

  const isNeg = prefixRaw.startsWith("-");
  const prefix = isNeg ? prefixRaw.slice(1).trim() : prefixRaw;

  if (!prefix) return `-${num}/${den}`;

  return isNeg ? `-${prefix}+${num}/${den}` : `${prefix}+${num}/${den}`;
}

function looksLikeNanpaCaps(s) {
  if (!s) return false;
  const t = String(s).trim();
  if (!t) return false;
  if (!/^[A-Za-z]+[Nn]$/.test(t)) return false;
  return t.slice(0, 2).toUpperCase() === "NE";
}

function groupFractionDigitsOnly(s, decimalChar=".", groupSize=3, sepChar="_") {
  const str = String(s);
  const idx = str.indexOf(decimalChar);
  if (idx < 0) return str;

  const left = str.slice(0, idx);
  const right = str.slice(idx + 1);

  let i = 0;
  while (i < right.length && /[0-9]/.test(right[i])) i++;
  const fracDigits = right.slice(0, i);
  const suffix = right.slice(i);

  if (fracDigits.length <= groupSize) return str;
  if (sepChar && fracDigits.includes(sepChar)) return str;

  const groups = [];
  for (let j = 0; j < fracDigits.length; j += groupSize) {
    groups.push(fracDigits.slice(j, j + groupSize));
  }
  return `${left}${decimalChar}${groups.join(sepChar)}${suffix}`;
}

function normalizeLooseSeparators(raw) {
  if (raw == null) return "";
  let s = String(raw);

  s = s.replace(/[−‒–—]/g, "-");

  const isNeg = s.startsWith("-");
  const head = isNeg ? "-" : "";
  const rest = isNeg ? s.slice(1) : s;

  let r = rest.replace(/\s+/g, " ");
  r = r.replace(/-+/g, "-");

  return (head + r).trim();
}

const DEC_DIGIT_TO_TOKEN = {
  "0": "NI", "1": "WE", "2": "TE", "3": "SE", "4": "NA",
  "5": "LE", "6": "NU", "7": "ME", "8": "PE", "9": "JE",
};


function normalizeDateTimeInput(raw) {
  let s = String(raw ?? "").trim();

  // dates/times: remove internal whitespace
  s = s.replace(/\s+/g, "");

  // Normalize common unicode variants (copy/paste-safe)
  // Hyphen/minus variants -> "-"
  s = s.replace(/[\u2010\u2011\u2012\u2013\u2014\u2212\uFE63\uFF0D]/g, "-");
  // Slash variants -> "/"
  s = s.replace(/[\u2044\u2215\uFF0F]/g, "/");
  // Fullwidth colon -> ":"
  s = s.replace(/[\uFF1A]/g, ":");

  return s;
}

/* ============================================================
  Time recognizer (HH:MM[:SS]) + caps encoder
  ============================================================ */
function tryParseTimeParts(raw) {
  const s = String(raw ?? "").trim();
  const m = s.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/);
  if (!m) return null;

  const hhStr = m[1];
  const mmStr = m[2];
  const ssStr = (m[3] != null) ? m[3] : null;

  const hh = parseInt(hhStr, 10);
  if (!Number.isFinite(hh) || hh < 0 || hh > 59) return null;

  return { hhStr, mmStr, ssStr };
}

function encodeDigitsOnly(digits) {
  const s = String(digits ?? "");
  if (!/^\d+$/.test(s)) throw new Error(`Expected only digits, got "${digits}"`);
  let out = "";
  for (const ch of s) {
    const tok = DEC_DIGIT_TO_TOKEN[ch];
    if (!tok) throw new Error(`Unsupported digit "${ch}"`);
    out += tok;
  }
  return out;
}


// ============================
// Date support (YYYY{sep}MM{sep}DD)
// ============================
// Valid formats:
// - YYYY-MM-DD, YYYY/MM/DD, YYYY:MM:DD
// Constraints:
// - YYYY exactly 4 digits (0000-9999 allowed)
// - MM 01-12
// - DD 01-31
function tryParseDateParts(raw) {
  const s = normalizeDateTimeInput(raw);
  const m = s.match(/^(\d{4})([:\/-])(\d{2})\2(\d{2})$/);
  if (!m) return null;

  const yyyyStr = m[1];
  const mmStr = m[3];
  const ddStr = m[4];

  const mm = parseInt(mmStr, 10);
  const dd = parseInt(ddStr, 10);

  if (!(mm >= 1 && mm <= 12)) return null;
  if (!(dd >= 1 && dd <= 31)) return null;

  return { yyyyStr, mmStr, ddStr };
}

function dateStrToNanpaCaps(raw) {
  const parts = tryParseDateParts(raw);
  if (!parts) return null;

  let caps = "NE";
  caps += encodeDigitsOnly(parts.yyyyStr);
  caps += "NEKE";
  caps += encodeDigitsOnly(parts.mmStr);
  caps += "NEKE";
  caps += encodeDigitsOnly(parts.ddStr);
  caps += "N";

  tokenizeNanpaCaps(caps); // sanity-check
  return caps;
}

// Returns nanpa-caps for a valid time, else null.
// We encode delimiters as NEKE so that:
//  - Proper-name / caps pipeline stays consistent ("...Eke...")
//  - We can later rewrite KE -> kolon when rendering time cartouches
function timeStrToNanpaCaps(raw) {
  const parts = tryParseTimeParts(raw);
  if (!parts) return null;

  let caps = "NE";
  caps += encodeDigitsOnly(parts.hhStr);
  caps += "NEKE";
  caps += encodeDigitsOnly(parts.mmStr);

  if (parts.ssStr != null) {
    caps += "NEKE";
    caps += encodeDigitsOnly(parts.ssStr);
  }

  caps += "N";
  tokenizeNanpaCaps(caps); // sanity-check
  return caps;
}

function nanpaCapsLooksLikeTime(caps){
  let tokens;
  try { tokens = tokenizeNanpaCaps(caps); } catch { return false; }
  if (!tokens || tokens.length < 1) return false;

  // Must start NE ... end N
  if (tokens[0] !== "NE") return false;
  if (tokens[tokens.length - 1] !== "N") return false;

  // Disallow operators that cannot appear in time encoding
  for (const t of tokens){
    if (t === "NO" || t === "NONO" || t === "NONONO" || t === "OK") return false;
    if (t === "KEKE" || t === "KEKEKE") return false;
  }

  // Parse pattern:
  // NE  (H digits: 1–2 digit tokens)
  // NE KE (delimiter)
  // (MM digits: exactly 2 digit tokens)
  // [ NE KE (delimiter) (SS digits: exactly 2 digit tokens) ]
  // N
  let i = 1;

  // hours digits: 1 or 2 digit tokens
  let hCount = 0;
  while (i < tokens.length && DIGIT_TOKENS.has(tokens[i]) && hCount < 2){
    hCount++; i++;
  }
  if (hCount < 1) return false;

  // delimiter 1
  if (tokens[i] !== "NE") return false; i++;
  if (tokens[i] !== "KE") return false; i++;

  // minutes: exactly 2 digit tokens
  if (!DIGIT_TOKENS.has(tokens[i])) return false; i++;
  if (!DIGIT_TOKENS.has(tokens[i])) return false; i++;

  // optional seconds
  if (tokens[i] === "NE"){
    i++;
    if (tokens[i] !== "KE") return false; i++;
    if (!DIGIT_TOKENS.has(tokens[i])) return false; i++;
    if (!DIGIT_TOKENS.has(tokens[i])) return false; i++;
  }

  // must now be at final N
  return i === tokens.length - 1;
}

function nanpaCapsDecodeTimeStrict(caps) {
  let tokens;
  try { tokens = tokenizeNanpaCaps(String(caps).trim().toUpperCase()); }
  catch { return null; }

  if (tokens[0] !== "NE") return null;
  if (tokens[tokens.length - 1] !== "N") return null;

  let i = 1;

  function readDigitChar() {
    const t = tokens[i];
    const w = TOKEN_TO_DIGIT_WORD[t];
    if (!w) return null;

    // Reverse map: token -> digit char
    // NI 0, WE 1, TE 2, SE 3, NA 4, LE 5, NU 6, ME 7, PE 8, JE 9
    const map = { NI:"0", WE:"1", TE:"2", SE:"3", NA:"4", LE:"5", NU:"6", ME:"7", PE:"8", JE:"9" };
    const ch = map[t];
    if (!ch) return null;

    i += 1;
    return ch;
  }

  // HH: 1–2 digits
  const h1 = readDigitChar(); if (h1 == null) return null;
  let h2 = null;
  if (i < tokens.length && DIGIT_TOKENS.has(tokens[i])) h2 = readDigitChar();
  const hhStr = (h2 == null) ? h1 : (h1 + h2);

  // delimiter 1
  if (tokens[i] !== "NE") return null; i++;
  if (tokens[i] !== "KE") return null; i++;

  // MM: exactly 2 digits
  const m1 = readDigitChar(); if (m1 == null) return null;
  const m2 = readDigitChar(); if (m2 == null) return null;
  const mmStr = m1 + m2;

  // optional seconds
  let ssStr = null;
  if (tokens[i] === "NE") {
    i++;
    if (tokens[i] !== "KE") return null; i++;
    const s1 = readDigitChar(); if (s1 == null) return null;
    const s2 = readDigitChar(); if (s2 == null) return null;
    ssStr = s1 + s2;
  }

  // must end at final N
  if (i !== tokens.length - 1) return null;

  // Range check
  const hh = parseInt(hhStr, 10);
  const mm = parseInt(mmStr, 10);
  const ss = (ssStr == null) ? null : parseInt(ssStr, 10);

  if (!(hh >= 0 && hh <= 59)) return null;
  if (!(mm >= 0 && mm <= 59)) return null;
  if (ss != null && !(ss >= 0 && ss <= 59)) return null;

  return { hh, mm, ss };
}

function nanpaCapsIsValidTime(caps) {
  return nanpaCapsDecodeTimeStrict(caps) != null;
}

function nanpaCapsDecodeDateStrict(caps) {
  let tokens;
  try { tokens = tokenizeNanpaCaps(String(caps).trim().toUpperCase()); }
  catch { return null; }

  if (tokens[0] !== "NE") return null;
  if (tokens[tokens.length - 1] !== "N") return null;

  // Pattern:
  // NE (YYYY digits: 4) NE KE (MM digits: 2) NE KE (DD digits: 2) N
  let i = 1;

  function readDigit() {
    const t = tokens[i];
    const ch = TOKEN_TO_DIGIT_CHAR[t];
    if (ch == null) return null;
    i += 1;
    return ch;
  }

  // YYYY: exactly 4 digits
  const y1 = readDigit(); if (y1 == null) return null;
  const y2 = readDigit(); if (y2 == null) return null;
  const y3 = readDigit(); if (y3 == null) return null;
  const y4 = readDigit(); if (y4 == null) return null;

  // delimiter 1
  if (tokens[i] !== "NE") return null; i++;
  if (tokens[i] !== "KE") return null; i++;

  // MM: exactly 2 digits
  const m1 = readDigit(); if (m1 == null) return null;
  const m2 = readDigit(); if (m2 == null) return null;
  const mmStr = m1 + m2;

  // delimiter 2
  if (tokens[i] !== "NE") return null; i++;
  if (tokens[i] !== "KE") return null; i++;

  // DD: exactly 2 digits
  const d1 = readDigit(); if (d1 == null) return null;
  const d2 = readDigit(); if (d2 == null) return null;
  const ddStr = d1 + d2;

  // must end at final N
  if (i !== tokens.length - 1) return null;

  const mm = parseInt(mmStr, 10);
  const dd = parseInt(ddStr, 10);

  if (!(mm >= 1 && mm <= 12)) return null;
  if (!(dd >= 1 && dd <= 31)) return null;

  return { mm, dd };
}

function nanpaCapsIsValidDate(caps) {
  return nanpaCapsDecodeDateStrict(caps) != null;
}

function nanpaCapsIsValidTimeOrDate(caps) {
  return nanpaCapsIsValidTime(caps) || nanpaCapsIsValidDate(caps);
}

function findTimeSequencesWithCaps(text) {
  const s = String(text ?? "");
  if (!s) return [];

  // No lookbehind: capture a non-digit boundary (or start-of-string) in group 1,
  // and the time itself in group 2.
  const re = /(^|[^0-9])(\d{1,2}:[0-5]\d(?::[0-5]\d)?)(?!\d)/g;

  const out = [];
  let m;
  while ((m = re.exec(s)) !== null) {
    // With the boundary-capture regex, the time is in group 2.
    const lead = m[1] ?? "";
    const raw = m[2];
    if (!raw) continue;

    // m.index points at the start of the whole match (including the lead char),
    // so we offset by the captured lead length.
    const start = (m.index | 0) + String(lead).length;
    const end = start + raw.length;

    const caps = timeStrToNanpaCaps(raw);
    if (caps != null) out.push({ kind: "time", match: raw, index: start, end, caps });
  }
  return out;
}

function findDateSequencesWithCaps(text) {
  const s = String(text ?? "");
  if (!s) return [];

  // No lookbehind: boundary in group 1, date in group 2.
  // Accept "-", "/", ":" (and unicode variants after normalization occurs inside dateStrToNanpaCaps).
  const re = /(^|[^0-9])(\d{4}[:\/-]\d{2}[:\/-]\d{2})(?!\d)/g;

  const out = [];
  let m;
  while ((m = re.exec(s)) !== null) {
    const lead = m[1] ?? "";
    const raw = m[2];
    if (!raw) continue;

    const start = (m.index | 0) + String(lead).length;
    const end = start + raw.length;

    const caps = dateStrToNanpaCaps(raw);
    if (caps != null) out.push({ kind: "date", match: raw, index: start, end, caps });
  }
  return out;
}

function numberStrToNanpaCaps(
  s,
  { thousandsChar = ",", groupFractionTriplets = true, fractionGroupSize = 3 } = {}
) {
  if (s == null) throw new Error("s must be a string");
  let raw = normalizeLooseSeparators(String(s));
  if (!raw) throw new Error("Empty value cannot be encoded");

  if (groupFractionTriplets) {
    raw = groupFractionDigitsOnly(raw, ".", fractionGroupSize, "_");
  }

  function stripFinalTerminator(segCaps) {
    if (!segCaps) return segCaps;
    if (!segCaps.endsWith("N")) throw new Error(`Segment caps did not end with 'N': ${segCaps}`);
    return segCaps.slice(0, -1);
  }

  function encodeSingleNumberSegment(segment, includeInitialNe) {
    let seg = String(segment).trim();
    if (seg === "") throw new Error(`Empty numeric segment in ${s}`);

    if (seg.slice(0, 1).toUpperCase() === "N") {
      seg = seg.slice(1).trim();
      if (seg === "") throw new Error(`Missing numeric part after leading 'N' prefix in ${s}`);
    }

    const out = [];
    if (includeInitialNe) out.push("NE");

    function pushNene() {
      const L = out.length;
      if (L >= 2 && out[L-2] === "NE" && out[L-1] === "NE") return;
      out.push("NE", "NE");
    }

    if (seg.startsWith("-")) {
      if (seg.startsWith("-.")) seg = "-0." + seg.slice(2);
      out.push("NO");
      seg = seg.slice(1).trim();
    }

    let magnitudeSuffixKeCount = 0;
    if (seg.length > 0) {
      const last = seg.slice(-1);
      if (last === "k" || last === "T" || last === "M" || last === "B") {
        magnitudeSuffixKeCount =
          (last === "k") ? 1 :
          (last === "M") ? 2 :
          (last === "B") ? 3 : 4;
        seg = seg.slice(0, -1).trim();
        if (!seg) throw new Error(`Missing numeric part before magnitude suffix ${last} in ${s}`);
      }
    }

    if ((seg.match(/\./g) || []).length > 1) {
      throw new Error(`Invalid numeric segment with multiple decimals: ${segment}`);
    }

    let intPart = seg;
    let fracPart = "";
    let hasDecimal = false;
    if (seg.includes(".")) {
      [intPart, fracPart] = seg.split(".", 2);
      hasDecimal = true;
    }

    let ip = String(intPart ?? "").trim();
    if (ip === "") ip = "0";

    const intHasThousandsComma = (thousandsChar && ip.includes(thousandsChar));
    const hasLooseSep = /[ -]/.test(ip);

    if (hasLooseSep) {
      let ip2 = String(ip)
        .replace(/\s+/g, " ")
        .replace(/-+/g, "-")
        .trim();

      ip2 = ip2.replace(/^[ -]+/, "").replace(/[ -]+$/, "");
      if (ip2 === "") ip2 = "0";

      for (const ch of ip2) {
        if (/\d/.test(ch)) { out.push(DEC_DIGIT_TO_TOKEN[ch]); continue; }
        if (ch === " " || ch === "-") { pushNene(); continue; }
        if (thousandsChar && ch === thousandsChar) { out.push("NE","KE"); continue; }
        throw new Error(`Unsupported character "${ch}" in integer part of "${s}"`);
      }
    } else {
      const groups = thousandsChar ? ip.split(thousandsChar) : [ip];
      for (const g of groups) {
        if (g === "" || !/^\d+$/.test(g)) throw new Error(`Invalid integer group "${g}" in "${s}"`);
      }

      let trailingZeroGroups = 0;
      for (let k = groups.length - 1; k >= 1; k--) {
        const g = groups[k];
        if (g.length === 3 && g === "000") trailingZeroGroups += 1;
        else break;
      }

      for (const d of groups[0]) out.push(DEC_DIGIT_TO_TOKEN[d]);

      const nGroups = groups.length;
      const lastNonTrailingIdx = nGroups - trailingZeroGroups;

      for (let idx = 1; idx < lastNonTrailingIdx; idx++) {
        out.push("NE","KE");
        for (const d of groups[idx]) out.push(DEC_DIGIT_TO_TOKEN[d]);
      }

      if (trailingZeroGroups > 0) {
        out.push("NE");
        let remaining = trailingZeroGroups;
        while (remaining > 0) {
          const chunk = Math.min(3, remaining);
          if (out[out.length - 1] !== "NE") out.push("NE");
          out.push("KE".repeat(chunk));
          remaining -= chunk;
          if (remaining > 0) out.push("NE");
        }
      }
    }

    if (hasDecimal) {
      out.push("NO","NE");

      if (!fracPart) throw new Error(`Missing fraction digits after '.' in "${s}"`);

      for (const ch of fracPart) {
        if (/\d/.test(ch)) { out.push(DEC_DIGIT_TO_TOKEN[ch]); continue; }
        if (ch === "_") { pushNene(); continue; }
        if (ch === ",") { pushNene(); continue; }
        if (ch === " " || ch === "-") { pushNene(); continue; }
        throw new Error(`Unsupported character "${ch}" in fraction part of "${s}"`);
      }
    }

    if (magnitudeSuffixKeCount > 0) {
      out.push("NE");
      let remaining = magnitudeSuffixKeCount;
      while (remaining > 0) {
        const chunk = Math.min(3, remaining);
        if (out[out.length - 1] !== "NE") out.push("NE");
        out.push("KE".repeat(chunk));
        remaining -= chunk;
        if (remaining > 0) out.push("NE");
      }
    }

    out.push("N");
    return out.join("");
  }

  if (raw.includes("+")) {
    const [left, right] = raw.split("+", 2);
    let leftCaps = encodeSingleNumberSegment(left, true);

    if (!right.includes("/")) throw new Error(`Mixed number must contain '/' after '+': ${s}`);
    const [num, den] = right.split("/", 2);

    let numCaps = encodeSingleNumberSegment(num, false);
    let denCaps = encodeSingleNumberSegment(den, false);

    leftCaps = stripFinalTerminator(leftCaps);
    numCaps = stripFinalTerminator(numCaps);

    return leftCaps + "NONONO" + numCaps + "NONO" + denCaps;
  }

  if (raw.includes("/")) {
    const [num, den] = raw.split("/", 2);
    let numCaps = encodeSingleNumberSegment(num, true);
    let denCaps = encodeSingleNumberSegment(den, false);
    numCaps = stripFinalTerminator(numCaps);
    return numCaps + "NONO" + denCaps;
  }

  return encodeSingleNumberSegment(raw, true);
}

function decimalStringToCaps(rawDecimal, opts = {}) {
  // NEW: support trailing percent sign and inject OK into caps
  let raw = String(rawDecimal ?? "").trim();
  let percent = false;

  // Allow optional whitespace before %
  if (/%$/.test(raw)) {
    percent = true;
    raw = raw.replace(/\s*%\s*$/g, "").trim();
  }

  const normalized = normalizeVulgarFractionInput(raw);

  const baseCaps = looksLikeNanpaCaps(normalized)
    ? normalized.toUpperCase()
    : numberStrToNanpaCaps(normalized, opts);

  // Inject OK before final N (so tokenizer remains valid)
  const caps = percent
    ? (baseCaps.slice(0, -1) + "OKN")
    : baseCaps;

  tokenizeNanpaCaps(caps);
  return caps;
}


function findDecimalSequencesWithCaps(text, opts = {}) {
  const original = String(text ?? "");
  if (!original) return [];

  const s = original.replace(/[−‒–—]/g, "-");

  const vulgarChars = "¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞↉";
  const re = new RegExp(
    String.raw`(?<![A-Za-z0-9])` +
    String.raw`(` +
      String.raw`-?\s*\d*\s*[${vulgarChars}]` +
      "|" +
      String.raw`-?\s*\d[\d, _-]*\s*\+\s*\d[\d, _-]*\s*\/\s*\d[\d, _-]*` +
      "|" +
      String.raw`-?\s*\d[\d, _-]*\s*\/\s*\d[\d, _-]*` +
      "|" +
      String.raw`-?\s*(?:\d[\d, _-]*|\.\d+)(?:\.\d[\d, _-]*)?(?:[kMTB])?` +
    String.raw`)` +
    String.raw`(?:\s*%)?` +          // NEW
    String.raw`(?![A-Za-z0-9]|[.,_-]\d)`,
    "g"
  );

  const results = [];
  let m;

  while ((m = re.exec(s)) !== null) {
    const rawMatch = m[0]; // includes optional trailing %
    if (!rawMatch) continue;

    let candidate = rawMatch.trim().replace(/[)\]}.,;:!?]+$/g, "").trim();
    if (!candidate) continue;
    if (candidate === "-" || candidate === "+") continue;

    const rel = rawMatch.indexOf(candidate);
    const start = (rel >= 0) ? (m.index + rel) : m.index;
    const end = start + candidate.length;

    try {
      const caps = decimalStringToCaps(candidate, {
        thousandsChar: ",",
        groupFractionTriplets: true,
        fractionGroupSize: 3,
        ...opts,
      });
      results.push({ kind: "decimal", match: candidate, index: start, end, caps });


    } catch {
      // ignore
    }
  }

  results.sort((a, b) => a.index - b.index || b.end - a.end);
  const filtered = [];
  let lastEnd = -1;
  for (const r of results) {
    if (r.index < lastEnd) continue;
    filtered.push(r);
    lastEnd = r.end;
  }
  return filtered;
}

/* ============================================================
   #~ code and proper-name scanners
   ============================================================ */
function findNumberCodeSequencesWithCaps(text) {
  const s = String(text ?? "");
  if (!s) return [];

  const re = /#~[A-Za-z]+/g;
  const out = [];
  let m;

  while ((m = re.exec(s)) !== null) {
    const raw = m[0];
    if (!raw) continue;

    const start = m.index | 0;
    const end = start + raw.length;

    try {
      const parsed = tryParseNanpaLinjanNumberCodeToCaps(raw);
      if (parsed?.caps) out.push({ kind: "code", index: start, end, caps: parsed.caps });
    } catch {
      // ignore invalid codes
    }
  }

  return out;
}

function findNanpaLinjanProperNameSequencesWithCaps(text) {
  const s = String(text ?? "");
  if (!s) return [];

  const re = /(^|[^A-Za-z])((?:ne)[A-Za-z]*(?:\s+[A-Za-z]{2,}){0,20}[A-Za-z]*[nN])(?![A-Za-z])/gi;

  const hits = [];
  let m;

  while ((m = re.exec(s)) !== null) {
    const lead = m[1] ?? "";
    const rawMatch = m[2] ?? "";
    if (!rawMatch) continue;

    const start = (m.index | 0) + lead.length;
    const end = start + rawMatch.length;

    const compact = rawMatch.replace(/\s+/g, "");
    if (compact.length < 5) continue;
    if (!isValidNanpaLinjanProperName(compact)) continue;

   // compact ends with 'n' by regex + validation
    let core = compact.slice(0, -1);

    // NEW: if the identifier ends with "...noken" (i.e. core ends with "noke"),
    // treat that as the percent marker and inject OK into caps.
    // We also remove the trailing "noke" from the core so it doesn't get treated
    // as part of the numeric name-encoding.
    let hasPercent = false;
    if (/noke$/i.test(core)) {
      hasPercent = true;
      core = core.slice(0, -4); // drop the trailing "noke"
      if (core.length < 2) continue; // avoid degenerate cases
    }

    // Build caps. If percent, inject OK before final N.
    const coreCaps = core.toUpperCase();
    const caps = hasPercent ? (coreCaps + "OKN") : (coreCaps + "N");

    hits.push({ kind: "name", index: start, end, caps });

  }

  return hits;
}

/* ============================================================
   Nanpa-linja-n TP number-phrase scanner in plain text
   ============================================================ */
function findNanpaLinjanTpPhraseSequences(text) {
  const s = String(text ?? "");
  if (!s) return [];

  const tokens = [];
  const reTok = /\S+/g;
  let m;
  while ((m = reTok.exec(s)) !== null) {
    const raw = m[0];
    tokens.push({
      raw,
      norm: normalizeTpWord(raw),
      start: m.index,
      end: (m.index + raw.length)
    });
  }
  if (tokens.length < 3) return [];

  const digitWords = new Set(
    Object.values(TOKEN_TO_DIGIT_WORD).filter(w => NANPA_LINJA_N_WORD_TO_CP[w] != null)
  );

  const hits = [];
  for (let i = 0; i < tokens.length - 2; i++) {
    if (tokens[i].norm !== "nanpa") continue;
    const n1 = tokens[i + 1]?.norm;
    if (!(n1 === "esun" || n1 === "en")) continue;

    let bestJ = -1;
    let bestWords = null;

    for (let j = i + 2; j < tokens.length; j++) {
      if (tokens[j].norm !== "nanpa") continue;

      const words = [];
      let allOk = true;
      let hasDigit = false;

      for (let k = i; k <= j; k++) {
        const w = tokens[k].norm;
        if (!w) { allOk = false; break; }
        if (NANPA_LINJA_N_WORD_TO_CP[w] == null) { allOk = false; break; }
        if (k >= i + 2 && k <= j - 1 && digitWords.has(w)) hasDigit = true;
        words.push(w);
      }

      if (!allOk || !hasDigit) continue;

      bestJ = j;
      bestWords = words;
    }

    if (bestJ >= 0 && bestWords) {
      hits.push({
        kind: "tpPhrase",
        index: tokens[i].start,
        end: tokens[bestJ].end,
        words: bestWords
      });
      i = bestJ;
    }
  }

  return hits;
}

function mergeAndGreedyFilterHits(allHits) {
  const hits = Array.from(allHits ?? []).filter(h =>
    h &&
    Number.isFinite(h.index) &&
    Number.isFinite(h.end) &&
    h.end > h.index &&
    (h.caps || (Array.isArray(h.words) && h.words.length > 0))
  );

  function priority(kind) {
    if (kind === "decimal") return 4;
    if (kind === "time") return 4;
    if (kind === "date") return 4;
    if (kind === "tpPhrase") return 3;
    if (kind === "code") return 2;
    return 1;
  }

  hits.sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    const la = (a.end - a.index);
    const lb = (b.end - b.index);
    if (la !== lb) return lb - la;
    return priority(b.kind) - priority(a.kind);
  });

  const out = [];
  let lastEnd = -1;

  for (const h of hits) {
    if (h.index < lastEnd) continue;
    out.push(h);
    lastEnd = h.end;
  }

  return out;
}

/* ============================
   TP phrase helpers
   ============================ */
function tryParseNanpaLinjanTpPhraseWords(inputWords) {
  const words = Array.from(inputWords ?? []).map(normalizeTpWord).filter(Boolean);

  if (words.length < 3) return null;
  if (words[0] !== "nanpa") return null;
  if (!(words[1] === "esun" || words[1] === "en")) return null;
  if (words[words.length - 1] !== "nanpa") return null;

  for (const w of words) {
    if (NANPA_LINJA_N_WORD_TO_CP[w] == null) return null;
  }

  const digitWords = new Set(
    Object.values(TOKEN_TO_DIGIT_WORD).filter(w => NANPA_LINJA_N_WORD_TO_CP[w] != null)
  );

  const payload = words.slice(2, -1);
  const hasDigit = payload.some(w => digitWords.has(w));
  if (!hasDigit) return null;

  return { words };
}

function nanpaLinjanWordsToCodepoints(words, { mode = "traditional" } = {}) {
  const cps = [];
  for (const w0 of (words ?? [])) {
    const w = normalizeTpWord(w0);
    const cp = NANPA_LINJA_N_WORD_TO_CP[w];
    if (cp == null) return null;
    cps.push(cp);
  }
  if (mode === "uniform") return uniformizeNanpaLinjanCartoucheCps(cps);
  return cps;
}

function tpWordsToCodepoints(wordsOrTokens) {
  const cps = [];
  for (const w of (wordsOrTokens ?? [])) {
    const cp = WORD_TO_UCSUR_CP[w];
    if (cp != null) cps.push(cp);
  }
  return cps;
}

function setTextQuality(ctx) {
  try { ctx.textRendering = "optimizeLegibility"; } catch (_) {}
  try { ctx.fontKerning = "normal"; } catch (_) {}
}

function haloWidthForPx(px) {
  const p = Math.max(8, Number(px ?? 56));
  const autoWidth = Math.max(2, Math.min(24, Math.round(p * 0.10)));
  const override = getHaloWidthOverridePx();
  // 0 = auto.
  if (override <= 0) return autoWidth;
  // Manual value is capped so it cannot become absurdly large
  // relative to the current font size.
  return Math.min(override, Math.max(autoWidth, Math.round(p * 0.18)));
}


function drawTextWithOptionalHalo(ctx, text, x, yBaseline, { px, fontFamily, fillCss }) {
  const haloEnabled = getHaloEnabled();
  const haloCss = getHaloHex();

  ctx.font = `${px}px "${fontFamily}"`;
  setTextQuality(ctx);
  quotedFontDebug("drawTextWithOptionalHalo", {
    text: String(text ?? ""),
    x,
    yBaseline,
    px,
    fontFamily,
    canvasFont: ctx.font,
    fontCssCheck: quotedFontCssCheck(fontFamily, px, text || "Hello"),
    face: quotedFontCloneForLog(quotedFontFaceForFamily(fontFamily, getActiveFontPreset()))
  });

  if (haloEnabled) {
    ctx.save();
    ctx.strokeStyle = haloCss;
    ctx.lineWidth = haloWidthForPx(px);
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.strokeText(text, x, yBaseline);
    ctx.restore();
  }

  ctx.fillStyle = fillCss;
  ctx.fillText(text, x, yBaseline);
}

/* ============================
   Random letters → glyphs
   ============================ */
function buildLetterBuckets() {
  const buckets = new Map();
  for (const w of Object.keys(WORD_TO_UCSUR_CP)) {
    const k = String(w);
    if (!k) continue;
    const first = k[0].toLowerCase();
    if (!/^[a-z]$/.test(first)) continue;
    if (!buckets.has(first)) buckets.set(first, []);
    buckets.get(first).push(k);
  }
  return buckets;
}
const LETTER_BUCKETS = buildLetterBuckets();

function randInt(n) {
  if (n <= 0) return 0;
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

function randomGlyphCpForLetter(letter) {
  const l = String(letter ?? "").toLowerCase();
  const arr = LETTER_BUCKETS.get(l);
  if (!arr || arr.length === 0) return null;

  // Exclude convenience punctuation-words from random output
  const banned = new Set(["ota", "kolon", "koma"]);
  const filtered = arr.filter(w => !banned.has(w));

  if (filtered.length === 0) return null;

  const word = filtered[randInt(filtered.length)];
  return WORD_TO_UCSUR_CP[word] ?? null;
}

function lettersToRandomGlyphCps(letters) {
  const cps = [];
  const s = String(letters ?? "").toLowerCase().replace(/[^a-z]/g, "");
  for (const ch of s) {
    const cp = randomGlyphCpForLetter(ch);
    if (cp != null) cps.push(cp);
  }
  return cps;
}

function splitLineIntoSegments(line) {
  const s = String(line ?? "");
  const out = [];
  let i = 0;
  let start = 0;

  function pushText(a, b) {
    if (b > a) out.push({ kind: "text", value: s.slice(a, b) });
  }

  while (i < s.length) {
    const ch = s[i];

    // Bracket: [...]
    if (ch === "[") {
      const j = s.indexOf("]", i + 1);
      if (j < 0) break; // treat rest as text below
      pushText(start, i);
      out.push({ kind: "bracket", value: s.slice(i + 1, j) });
      i = j + 1;
      start = i;
      continue;
    }

    // Quote: "..." or “...”
    if (ch === '"' || ch === "“") {
      const openCh = ch;
      const closeCh = (openCh === "“") ? "”" : '"';

      let j = i + 1;
      let found = false;
      while (j < s.length) {
        const cj = s[j];
        const isClose =
          (cj === closeCh) ||
          (openCh === "“" && cj === '"') ||
          (openCh === '"' && cj === "”");

        if (isClose && s[j - 1] !== "\\") { found = true; break; }
        j++;
      }
      if (!found) break;

      pushText(start, i);
      out.push({ kind: "quote", value: s.slice(i + 1, j) });
      i = j + 1;
      start = i;
      continue;
    }

    i++;
  }

  // trailing text
  pushText(start, s.length);
  return out;
}

function pushGapIfNeeded(elements, px) {
  if (elements.length === 0) return;
  const last = elements[elements.length - 1];
  if (last && last.type === "gap") return;
  elements.push({ type: "gap", px: px });
}

function renderFontCartoucheToCanvas(canvas, innerCps, { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss }) {
  if (!canvas) throw new Error("renderFontCartoucheToCanvas: canvas missing");
  if (!innerCps || innerCps.length === 0) return { w: 0, h: 0, baselineY: 0 };

  const px = fontPx;
  const pad = padPx;
  const fam = fontFamily || FONT_FAMILY_TEXT;

  const run =
    String.fromCodePoint(CARTOUCHE_START_CP) +
    innerCps.map(cp => String.fromCodePoint(cp)).join("") +
    String.fromCodePoint(CARTOUCHE_END_CP);

  const ctx = canvas.getContext("2d");
  ctx.textBaseline = "alphabetic";
  ctx.font = `${px}px "${fam}"`;
  setTextQuality(ctx);
  const m = ctx.measureText(run);

  const ascent  = (m.actualBoundingBoxAscent  != null) ? m.actualBoundingBoxAscent  : Math.ceil(px * 0.95);
  const descent = (m.actualBoundingBoxDescent != null) ? m.actualBoundingBoxDescent : Math.ceil(px * 0.35);

  const left  = (m.actualBoundingBoxLeft  != null) ? m.actualBoundingBoxLeft  : 0;
  const right = (m.actualBoundingBoxRight != null) ? m.actualBoundingBoxRight : Math.ceil(m.width);

  const haloW = haloEnabled ? haloWidthForPx(px) : 0;

  //const w = Math.max(1, Math.ceil(left + right + pad * 2));
  //const h = Math.max(1, Math.ceil(ascent + descent + pad * 2));
  const w = Math.max(1, Math.ceil(left + right + pad * 2 + haloW * 2));
  const h = Math.max(1, Math.ceil(ascent + descent + pad * 2 + haloW * 2));

  canvas.width = w;
  canvas.height = h;

  const ctx2 = canvas.getContext("2d", { alpha: true });
  ctx2.clearRect(0, 0, w, h);
  ctx2.textBaseline = "alphabetic";
  ctx2.font = `${px}px "${fam}"`;
  setTextQuality(ctx2);

  //ctx2.fillStyle = fgCss || "#111";

  //const x = pad + left;
  //const baselineY = pad + ascent;
  const x = pad + left + haloW;
  const baselineY = pad + ascent + haloW;

  //ctx2.fillText(run, x, baselineY);

  if (haloEnabled) {
    ctx2.save();
    ctx2.strokeStyle = haloCss || "#FFFFFF";
    ctx2.lineWidth = haloWidthForPx(px);
    ctx2.lineJoin = "round";
    ctx2.miterLimit = 2;
    ctx2.strokeText(run, x, baselineY);
    ctx2.restore();
  }

  ctx2.fillStyle = fgCss || "#111";
  ctx2.fillText(run, x, baselineY);

  //return { w, h, baselineY };
  return { w, h, baselineY, inkAscent: Math.ceil(ascent), inkDescent: Math.ceil(descent), haloW, pad };
}

function makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily, fgCss }) {
  if (!cps || cps.length === 0) return;
  pushGapIfNeeded(elements, cartoucheLeadGapForPx(fontPx));

  const cart = document.createElement("canvas");
  const padPx = Math.max(4, Math.round(fontPx * 0.11));

  const haloEnabled = getHaloEnabled();
  const haloCss = getHaloHex();

  const r = renderFontCartoucheToCanvas(cart, cps, { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss });
  if ((r.w | 0) <= 0 || (r.h | 0) <= 0) return;

  const baselineY = r.baselineY | 0;

  //const ascent = baselineY;
  //const descent = (r.h | 0) - baselineY;
  const ascent = r.inkAscent ?? baselineY;
  const descent = r.inkDescent ?? ((r.h | 0) - baselineY);

  elements.push({
    type: "cartouche",
    cps: Array.from(cps),   // <-- ADD THIS
    canvas: cart,
    w: r.w,
    h: r.h,
    baselineY,
    ascent,
    descent,
    fontFamily: fontFamily || FONT_FAMILY_TEXT
  });
}

function makeRunElementFromCodepoints(elements, cps, { fontPx, fontFamily }) {
  if (!cps || cps.length === 0) return;
  pushGapIfNeeded(elements, wordGapForPx(fontPx));

  elements.push({
    type: "run",
    cps: Array.from(cps),
    px: fontPx,
    fontFamily: fontFamily || FONT_FAMILY_TEXT
  });
}

function renderTpWordsFromText(text, elements, { fontPx, mode }) {
  const rawTokens = String(text ?? "").trim().split(/\s+/).filter(Boolean);

  function emitPunctGlyph(ch) {
    // UPDATED: allow : · , .
    if (ch !== ":" && ch !== "·" && ch !== "," && ch !== ".") return false;
    const cp = WORD_TO_UCSUR_CP[ch];
    if (cp == null) return false;
    pushGapIfNeeded(elements, wordGapForPx(fontPx));
    elements.push({ type: "glyph", cp, px: fontPx, fontFamily: FONT_FAMILY_TEXT });
    return true;
  }

  function splitTokenPunct(tok) {
    const s = String(tok ?? "");
    if (!s) return { lead: "", core: "", trail: "" };

    // Decide whether this token should keep '.' and ',' inside the core
    // (e.g. 12,340.57 or .06 or -0.5)
    const numericLike =
      /[0-9]/.test(s) ||
      /^-?\.\d/.test(s) ||
      /^-?\d/.test(s);

    // Core characters:
    // - always: letters/digits, #~, ^<> (compound glyph keys like ni<)
    // - numericLike: also allow decimal/thousands punctuation (., _) and '-' inside
    const coreChar = numericLike
      ? /[#~A-Za-z0-9^<>.,_-]/
      : /[#~A-Za-z0-9^<>]/;

    let a = 0;
    let b = s.length;

    // Trim leading non-core chars into "lead"
    while (a < b && !coreChar.test(s[a])) a++;

    // Trim trailing non-core chars into "trail"
    while (b > a && !coreChar.test(s[b - 1])) b--;

    // EXTRA: even for numericLike tokens, strip common sentence punctuation at the end
    // so "12,340.57." => core "12,340.57" + trail "."
    while (b > a && /[)\]}.,;:!?]+$/.test(s.slice(b - 1, b))) b--;

    return { lead: s.slice(0, a), core: s.slice(a, b), trail: s.slice(b) };
  }


  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    const normTok = normalizeTpWord(tok);

    if (normTok === "pi") {
      const nextTok = rawTokens[i + 1];
      if (nextTok != null && tokenHasOpenCurly(nextTok)) {
        const extracted = extractCurlyContentFromTokens(rawTokens, i + 1);

        if (extracted && extracted.inner != null) {
          const innerWords = parseKnownTpWords(extracted.inner);

          if (innerWords.length >= 2) {
            const cps = [];
            cps.push(LONG_PI_START_CP);
            cps.push(WORD_TO_UCSUR_CP[innerWords[0]]);

            for (let k = 1; k < innerWords.length; k++) {
              cps.push(LONG_PI_EXT_CP);
              cps.push(WORD_TO_UCSUR_CP[innerWords[k]]);
            }

            makeRunElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_TEXT });
            i = extracted.endIndex;
            continue;
          }
        }
      }
    }

    const { lead, core, trail } = splitTokenPunct(tok);
    for (const ch of lead) emitPunctGlyph(ch);

    const trimmed = core;

    if (trimmed) {
      const idCps =
        tryDecodeNanpaLinjanIdentifierToCodepoints(trimmed, { mode }) ??
        tryDecodeNanpaLinjanIdentifierToCodepoints(trimmed.replace(/\s+/g, ""), { mode });

      if (idCps && idCps.length) {
        makeCartoucheElementFromCodepoints(elements, idCps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE });
        for (const ch of trail) emitPunctGlyph(ch);
        continue;
      }
    }

    // numeric/time cartouche fallback:
    // If the token contains digits, try to render it as a nanpa-linja-n cartouche
    // before falling back to glyph-key normalization (which strips digits).
    if (trimmed && /[0-9]/.test(trimmed)) {
      // 1) Time-like: allow optional quotes around ':' so 23":"45 => 23:45
      const timeCandidate = trimmed
        .replace(/"\s*:\s*"/g, ":")
        .replace(/"\s*:\s*/g, ":")
        .replace(/\s*:\s*"/g, ":");

      const timeCaps = (typeof timeStrToNanpaCaps === "function")
        ? timeStrToNanpaCaps(timeCandidate)
        : null;

      if (timeCaps) {
        const cps = nanpaCapsToNanpaLinjanCodepoints(timeCaps, { mode, isTime: true });
        if (cps && cps.length) {
          makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE });
          for (const ch of trail) emitPunctGlyph(ch);
          continue;
        }
      }

      // 2) Decimal/integer-like: try the existing decimal parser (it already accepts integers)
      try {
        const caps = decimalStringToCaps(trimmed, {
          thousandsChar: ",",
          groupFractionTriplets: true,
          fractionGroupSize: 3
        });
        const cps = nanpaCapsToNanpaLinjanCodepoints(caps, { mode });
        if (cps && cps.length) {
          makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE });
          for (const ch of trail) emitPunctGlyph(ch);
          continue;
        }
      } catch {
        // not a valid numeric; fall through to normal glyph handling
      }
    }

    // UPDATED: use glyph-key normalization for WORD_TO_UCSUR_CP lookup
    const glyphKey = normalizeTpGlyphKey(trimmed);
    if (glyphKey && WORD_TO_UCSUR_CP[glyphKey] != null) {
      pushGapIfNeeded(elements, wordGapForPx(fontPx));
      elements.push({ type: "glyph", cp: WORD_TO_UCSUR_CP[glyphKey], px: fontPx, fontFamily: FONT_FAMILY_TEXT });
    }

    for (const ch of trail) emitPunctGlyph(ch);
  }
}

function parseTextSegmentToElements(segmentText, elements, { fontPx }) {
  const mode = getNanpaLinjanMode();
  const s = String(segmentText ?? "");
  if (!s.trim()) return;

  const timeHits = findTimeSequencesWithCaps(s);
  const dateHits = findDateSequencesWithCaps(s);
  const decHits = findDecimalSequencesWithCaps(s);
  const codeHits = findNumberCodeSequencesWithCaps(s);
  const nameHits = findNanpaLinjanProperNameSequencesWithCaps(s);
  const phraseHits = findNanpaLinjanTpPhraseSequences(s);

  const hits = mergeAndGreedyFilterHits([...timeHits, ...dateHits, ...decHits, ...phraseHits, ...codeHits, ...nameHits]);

  if (!hits || hits.length === 0) {
    renderTpWordsFromText(s, elements, { fontPx, mode });
    return;
  }

  let pos = 0;

  for (const h of hits) {
    const a = Math.max(0, h.index | 0);
    const b = Math.max(a, h.end | 0);

    if (a > pos) {
      renderTpWordsFromText(s.slice(pos, a), elements, { fontPx, mode });
    }

    const fgCss = getFgHex(); 

    if (h.kind === "tpPhrase") {
      const cps = nanpaLinjanWordsToCodepoints(h.words, { mode });
      if (cps && cps.length) {
        makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
      } else {
        renderTpWordsFromText(s.slice(a, b), elements, { fontPx, mode });
      }
    } else {
      const isTimeLike = (h.kind === "time") || (h.kind === "date") || nanpaCapsIsValidTimeOrDate(h.caps);
      const cps = nanpaCapsToNanpaLinjanCodepoints(h.caps, { mode, isTime: isTimeLike });
      if (cps && cps.length) {
        makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
      } else {
        renderTpWordsFromText(s.slice(a, b), elements, { fontPx, mode });
      }
    }

    pos = b;
  }

  if (pos < s.length) {
    renderTpWordsFromText(s.slice(pos), elements, { fontPx, mode });
  }
}

function unescapeQuotedText(raw){
  const s = String(raw ?? "");
  let out = "";
  for (let i = 0; i < s.length; i++){
    const ch = s[i];
    if (ch !== "\\") { out += ch; continue; }
    if (i + 1 >= s.length) { out += "\\"; break; }

    const n = s[i + 1];
    if (n === '"') { out += '"'; i++; continue; }
    if (n === "\\") { out += "\\"; i++; continue; }
    if (n === "t") { out += "    "; i++; continue; }     // keep your current behavior
    if (n === "n") { out += "\n"; i++; continue; }       // optional
    // unknown escape: keep the char literally (don’t drop anything)
    out += n;
    i++;
  }
  return out;
}

function parseQuoteSegmentToElements(quoteContent, elements, { fontPx }) {
  const literal = unescapeQuotedText(quoteContent);

  // IMPORTANT: preserve spaces exactly (do NOT trim)
  if (literal.length === 0) return;

  // Add a boundary gap before the quoted literal ONLY if this is not line-start.
  if (elements.length > 0) {
    pushGapIfNeeded(elements, wordGapForPx(fontPx));
  }

  // IMPORTANT: quoted text should not auto-inject word gaps; it should render literally
  const quotedFontOptionKey = getSelectedTextFontOptionKey();
  const quotedFontFamily = resolveLiteralFontFamily(quotedFontOptionKey, getActiveFontPreset());
  quotedFontDebug("parseQuoteSegmentToElements", {
    quoteContent,
    literal,
    fontPx,
    quotedFontOptionKey,
    quotedFontFamily,
    face: quotedFontCloneForLog(quotedFontFaceForFamily(quotedFontFamily, getActiveFontPreset())),
    fontCssCheck: quotedFontCssCheck(quotedFontFamily, fontPx, literal || "Hello")
  });
  makeLiteralTextElement(elements, literal, {
    fontPx,
    fontFamily: quotedFontFamily,
    addLeadingGap: false,
    isQuoted: true, // <-- NEW
  });
}

function parseBracketSegmentToElements(bracketContent, elements, { fontPx }) {
  const content = String(bracketContent ?? "").trim();
  if (!content) return;

  const mode = getNanpaLinjanMode();
  const fgCss = getFgHex();
 
  try {
    const dateCaps = dateStrToNanpaCaps(content);
    if (dateCaps != null) {
      const cpsDate = nanpaCapsToNanpaLinjanCodepoints(dateCaps, { mode, isTime: true });
      if (cpsDate && cpsDate.length) {
        makeCartoucheElementFromCodepoints(elements, cpsDate, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
        return;
      }
    }

    const timeCaps = timeStrToNanpaCaps(content);
    if (timeCaps != null) {
      const cpsTime = nanpaCapsToNanpaLinjanCodepoints(timeCaps, { mode, isTime: true });
      if (cpsTime && cpsTime.length) {
        makeCartoucheElementFromCodepoints(elements, cpsTime, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
        return;
      }
    }

    const caps = decimalStringToCaps(content, { thousandsChar: ",", groupFractionTriplets: true, fractionGroupSize: 3 });
    const cps = nanpaCapsToNanpaLinjanCodepoints(caps, { mode });
    if (cps && cps.length) {
      makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
      return;
    }
  } catch {}

  const wordsRaw = content.split(/\s+/).filter(Boolean);
  const words = wordsRaw.map(normalizeTpWord).filter(Boolean);

  const parsedNumber = tryParseNanpaLinjanTpPhraseWords(words);
  if (parsedNumber) {
    const cps = nanpaLinjanWordsToCodepoints(parsedNumber.words, { mode });
    if (cps) makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
    return;
  }

  const idCps =
    tryDecodeNanpaLinjanIdentifierToCodepoints(content, { mode }) ??
    tryDecodeNanpaLinjanIdentifierToCodepoints(content.replace(/\s+/g, ""), { mode });

  if (idCps && idCps.length) {
    makeCartoucheElementFromCodepoints(elements, idCps, { fontPx, fontFamily: FONT_FAMILY_CARTOUCHE, fgCss });
    return;
  }

  const glyphTokens = wordsRaw.map(normalizeTpGlyphToken).filter(Boolean);
  if (glyphTokens.length >= 1 && glyphTokens.every(isKnownTpGlyphToken)) {
    makeCartoucheElementFromCodepoints(elements, tpWordsToCodepoints(glyphTokens), { fontPx, fontFamily: FONT_FAMILY_TEXT, fgCss });
    return;
  }

  makeCartoucheElementFromCodepoints(elements, lettersToRandomGlyphCps(content), { fontPx, fontFamily: FONT_FAMILY_TEXT, fgCss });
}

function lineToElements(line, { fontPx }) {
  let s = String(line ?? "");

  const segs = splitLineIntoSegments(s);
  const elements = [];

  for (const seg of segs) {
    if (seg.kind === "text") {
      parseTextSegmentToElements(seg.value, elements, { fontPx });
    } else if (seg.kind === "bracket") {
      parseBracketSegmentToElements(seg.value, elements, { fontPx });
    } else if (seg.kind === "quote") {
      parseQuoteSegmentToElements(seg.value, elements, { fontPx });
    }
  }

  while (elements.length > 0 && elements[elements.length - 1].type === "gap") elements.pop();
  return elements;
}

function measureTextRun(ctx, text, px, fontFamily) {
  const chars = String(text ?? "");
  ctx.font = `${px}px "${fontFamily}"`;
  setTextQuality(ctx);
  const m = ctx.measureText(chars);
  quotedFontDebug("measureTextRun", {
    text: chars,
    px,
    fontFamily,
    canvasFont: ctx.font,
    measuredWidth: m.width,
    actualBoundingBoxAscent: m.actualBoundingBoxAscent ?? null,
    actualBoundingBoxDescent: m.actualBoundingBoxDescent ?? null,
    fontCssCheck: quotedFontCssCheck(fontFamily, px, chars || "Hello"),
    face: quotedFontCloneForLog(quotedFontFaceForFamily(fontFamily, getActiveFontPreset()))
  });

  const ascent  = (m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8));
  const descent = (m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2));
  const w = Math.ceil(m.width);

  return {
    chars,
    ascent,
    descent,
    left: 0,
    w,
    h: Math.ceil(ascent + descent),
    px,
    fontFamily
  };
}

function makeLiteralTextElement(elements, text, { fontPx, fontFamily, addLeadingGap = true, isQuoted = false }) {
  const s = String(text ?? "");
  if (!s) return;

  if (addLeadingGap) {
    pushGapIfNeeded(elements, wordGapForPx(fontPx));
  }

  const finalFontFamily = fontFamily || FONT_FAMILY_LITERAL;
  quotedFontDebug("makeLiteralTextElement", {
    text: s,
    fontPx,
    requestedFontFamily: fontFamily ?? null,
    finalFontFamily,
    isQuoted: !!isQuoted,
    face: quotedFontCloneForLog(quotedFontFaceForFamily(finalFontFamily, getActiveFontPreset())),
    fontCssCheck: quotedFontCssCheck(finalFontFamily, fontPx, s || "Hello")
  });

  elements.push({
    type: "text",
    text: s,
    px: fontPx,
    fontFamily: finalFontFamily,
    isQuoted: !!isQuoted, // <-- NEW
  });
}

function measureGlyph(ctx, cp, px, fontFamily) {
  const ch = String.fromCodePoint(cp);
  ctx.font = `${px}px "${fontFamily}"`;
  setTextQuality(ctx);
  const m = ctx.measureText(ch);

  const ascent  = m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8);
  const descent = m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2);

  const left = m.actualBoundingBoxLeft ?? 0;
  const right = m.actualBoundingBoxRight ?? Math.ceil(m.width);
  const tightW = Math.ceil(left + right);

  return { ch, ascent, descent, left, w: tightW, h: Math.ceil(ascent + descent), px, fontFamily };
}

function measureRun(ctx, cps, px, fontFamily) {
  const chars = (cps ?? []).map(cp => String.fromCodePoint(cp)).join("");
  ctx.font = `${px}px "${fontFamily}"`;
  setTextQuality(ctx);
  const m = ctx.measureText(chars);

  const ascent  = m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8);
  const descent = m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2);

  const left = m.actualBoundingBoxLeft ?? 0;
  const right = m.actualBoundingBoxRight ?? Math.ceil(m.width);
  const tightW = Math.ceil(left + right);

  return { chars, ascent, descent, left, w: tightW, h: Math.ceil(ascent + descent), px, fontFamily };
}

const PX_TO_PT = 72 / 96; // 0.75

function measureChars(ctx, chars, px, fontFamily){
  ctx.font = `${px}px "${fontFamily}"`;
  setTextQuality(ctx);

  const m = ctx.measureText(chars);

  const ascent  = (m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8));
  const descent = (m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2));

  // PDF layout: use advance width only; bbox-left/right causes clipping bugs
  const w = Math.ceil(m.width);

  return { chars, ascent, descent, left: 0, w, h: Math.ceil(ascent + descent), px, fontFamily };
}

// Build the cartouche text run directly (so PDF can draw it as text)
function cartoucheCpsToRunString(innerCps){
  return (
    String.fromCodePoint(CARTOUCHE_START_CP) +
    (innerCps ?? []).map(cp => String.fromCodePoint(cp)).join("") +
    String.fromCodePoint(CARTOUCHE_END_CP)
  );
}




function renderAllLinesToCanvas(outCanvas, linesElements, { fontPx }) {
  const pad = 18;
  const lineGap = lineGapForPx(fontPx);
  const tmp = document.createElement("canvas");
  const ctx = tmp.getContext("2d");
  ctx.textBaseline = "alphabetic";

  const haloOn = getHaloEnabled();
  const haloExtra = haloOn ? haloWidthForPx(fontPx) : 0;

  const measuredLines = [];
  let maxLineW = 0;
  let totalH = 0;

  for (const lineEls of linesElements) {
    let w = 0;
    let maxAscent = 0;
    let maxDescent = 0;

    const measuredEls = [];

    for (const el of lineEls) {
      if (el.type === "text") {
        const fam = el.fontFamily || FONT_FAMILY_LITERAL;
        const r = measureTextRun(ctx, el.text, el.px ?? fontPx, fam);
        measuredEls.push({ ...el, m: r });
        w += r.w;

        if (r.ascent + haloExtra > maxAscent) maxAscent = r.ascent + haloExtra;
        if (r.descent + haloExtra > maxDescent) maxDescent = r.descent + haloExtra;
        continue;
      }

      if (el.type === "gap") {
        measuredEls.push(el);
        w += Math.max(0, el.px | 0);
        continue;
      }

      if (el.type === "glyph") {
        const fam = el.fontFamily || FONT_FAMILY_TEXT;
        const g = measureGlyph(ctx, el.cp, el.px ?? fontPx, fam);
        measuredEls.push({ ...el, m: g });
        w += g.w;

        if (g.ascent + haloExtra > maxAscent) maxAscent = g.ascent + haloExtra;
        if (g.descent + haloExtra > maxDescent) maxDescent = g.descent + haloExtra;
        continue;
      }

      if (el.type === "run") {
        const fam = el.fontFamily || FONT_FAMILY_TEXT;
        const r = measureRun(ctx, el.cps, el.px ?? fontPx, fam);
        measuredEls.push({ ...el, m: r });
        w += r.w;

        if (r.ascent + haloExtra > maxAscent) maxAscent = r.ascent + haloExtra;
        if (r.descent + haloExtra > maxDescent) maxDescent = r.descent + haloExtra;
        continue;
      }

      if (el.type === "cartouche") {
        // IMPORTANT: include cartouche in measured elements and line width
        measuredEls.push(el);
        w += (el.w | 0);

        // Cap how much cartouche can inflate line height
        const a0 = el.ascent ?? Math.ceil((el.h | 0) * 0.7);
        const d0 = el.descent ?? Math.ceil((el.h | 0) * 0.3);

        const allowance = Math.max(2, Math.round(fontPx * 0.08)); // 8% extra
        const capA = Math.ceil(fontPx * 0.80) + allowance;
        const capD = Math.ceil(fontPx * 0.20) + allowance;

        const aCapped = Math.min(a0, capA) + haloExtra;
        maxAscent = Math.max(maxAscent, aCapped);
        const dCapped = Math.min(d0, capD) + haloExtra;
        maxDescent = Math.max(maxDescent, dCapped);
        continue;
      }
    }

    const lineBoxH = Math.max(maxAscent + maxDescent, fontPx);
    measuredLines.push({ measuredEls, w, lineBoxH, maxAscent, maxDescent });

    if (w > maxLineW) maxLineW = w;
    totalH += lineBoxH;
  }

  totalH += Math.max(0, (measuredLines.length - 1) * lineGap);

  const outW = Math.max(1, Math.ceil(maxLineW + pad * 2));
  const outH = Math.max(1, Math.ceil(totalH + pad * 2));

  outCanvas.width = outW;
  outCanvas.height = outH;

  const outCtx = outCanvas.getContext("2d", { alpha: true });
  outCtx.clearRect(0, 0, outW, outH);
  outCtx.textBaseline = "alphabetic";
  outCtx.fillStyle = getFgHex();
  const fgCss = getFgHex();
  setTextQuality(outCtx);

  let y = pad;

  for (let li = 0; li < measuredLines.length; li++) {
    const L = measuredLines[li];

    const mode = getAlignMode();
    const f = alignFactor(mode);
    const lineOffset = Math.max(0, (maxLineW - L.w) * f);
    let x = pad + lineOffset;

    const glyphBaseline = y + L.maxAscent;

    for (const el of L.measuredEls) {
      if (el.type === "text") {
        const m = el.m;
        const fam = el.fontFamily || FONT_FAMILY_LITERAL;
        //outCtx.font = `${(el.px ?? fontPx)}px "${fam}"`;
        //outCtx.fillText(m.chars, x, glyphBaseline);
        drawTextWithOptionalHalo(outCtx, m.chars, x, glyphBaseline, {
          px: (el.px ?? fontPx),
          fontFamily: fam,
          fillCss: fgCss
        });
        x += m.w;
        continue;
      }

      if (el.type === "gap") { x += Math.max(0, el.px | 0); continue; }

      if (el.type === "glyph") {
        const m = el.m;
        const fam = el.fontFamily || FONT_FAMILY_TEXT;
        //outCtx.font = `${(el.px ?? fontPx)}px "${fam}"`;
        //const drawX = x + (m.left ?? 0);
        //outCtx.fillText(m.ch, drawX, glyphBaseline);
        const drawX = x + (m.left ?? 0);
        drawTextWithOptionalHalo(outCtx, m.ch, drawX, glyphBaseline, {
          px: (el.px ?? fontPx),
          fontFamily: fam,
          fillCss: fgCss
        });
        x += m.w;
        continue;
      }

      if (el.type === "run") {
        const m = el.m;
        const fam = el.fontFamily || FONT_FAMILY_TEXT;
        //outCtx.font = `${(el.px ?? fontPx)}px "${fam}"`;
        //const drawX = x + (m.left ?? 0);
        //outCtx.fillText(m.chars, drawX, glyphBaseline);
        const drawX = x + (m.left ?? 0);
        drawTextWithOptionalHalo(outCtx, m.chars, drawX, glyphBaseline, {
          px: (el.px ?? fontPx),
          fontFamily: fam,
          fillCss: fgCss
        });
        x += m.w;
        continue;
      }

      if (el.type === "cartouche") {
        const by = (el.baselineY != null) ? (el.baselineY | 0) : Math.floor((el.h | 0) * 0.75);
        const drawY = glyphBaseline - by;
        outCtx.drawImage(el.canvas, x, drawY);
        x += el.w;
        continue;
      }
    }

    y += L.lineBoxH;
    if (li < measuredLines.length - 1) y += lineGap;
  }
}

function safeFilenamePart(s) {
  const t = String(s ?? "").trim();
  if (!t) return "sitelen";
  return t.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "sitelen";
}

function localIsoDateTimeToMinute(date = new Date()) {
  const pad2 = value => String(value).padStart(2, "0");
  return [
    String(date.getFullYear()).padStart(4, "0"),
    pad2(date.getMonth() + 1),
    pad2(date.getDate())
  ].join("-") + "T" + [
    pad2(date.getHours()),
    pad2(date.getMinutes())
  ].join("-");
}

function addLocalIsoMinuteSuffixToFilename(filename, date = new Date()) {
  const raw = String(filename ?? "").trim() || "download";
  const suffix = localIsoDateTimeToMinute(date);
  const dotIndex = raw.lastIndexOf(".");

  if (dotIndex > 0) {
    return `${raw.slice(0, dotIndex)}-${suffix}${raw.slice(dotIndex)}`;
  }
  return `${raw}-${suffix}`;
}

function downloadTextAsFile(text, { filename = "input.txt" } = {}) {
  const blob = new Blob([String(text ?? "")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = addLocalIsoMinuteSuffixToFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readFileAsText(file) {
  // Modern browsers: file.text()
  if (file && typeof file.text === "function") return await file.text();

  // Fallback
  return await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result ?? ""));
    fr.onerror = () => reject(fr.error || new Error("Failed to read file"));
    fr.readAsText(file);
  });
}


function downloadCanvasAsTransparentPng(canvas, { filenameBase = "sitelen", scale = 1 } = {}) {
  if (!canvas) throw new Error("Canvas not found.");

  const w = canvas.width | 0;
  const h = canvas.height | 0;
  if (w <= 0 || h <= 0) throw new Error("Canvas is empty (nothing to download yet).");

  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.floor(w * scale));
  out.height = Math.max(1, Math.floor(h * scale));

  const ctx = out.getContext("2d", { alpha: true });
  ctx.clearRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvas, 0, 0, out.width, out.height);

  const filename = safeFilenamePart(filenameBase) + ".png";

  if (out.toBlob) {
    out.toBlob((blob) => {
      if (!blob) throw new Error("PNG export failed (no blob).");
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = addLocalIsoMinuteSuffixToFilename(filename);
      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
    return;
  }

  const dataUrl = out.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = addLocalIsoMinuteSuffixToFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
}


async function canvasToPngBytes(canvas){
  if (!canvas || typeof canvas.toBlob !== "function") {
    throw new Error("canvasToPngBytes expected an HTMLCanvasElement.");
  }

  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("toBlob failed"));
      blob.arrayBuffer().then(resolve).catch(reject);
    }, "image/png");
  });
}

const PDF_CARTOUCHE_SCALE = 6;//3; // 2 or 3 is usually enough

function buildCartoucheCanvasForPdf(cartEl, { fontPx } = {}){
  const basePx = Math.max(8, Number(fontPx ?? cartEl?.px ?? getFontPx() ?? 56));
  const guardPx = Math.max(8, Math.ceil(basePx * 0.14));

  // Use the renderer-produced cartouche canvas as the source of truth.
  // This preserves renderer-library behavior such as manual tally drawing.
  // The previous PDF path used run.widthPx/run.heightPx as the clipping box;
  // those are layout metrics and can be tighter than the actual bitmap ink.
  if (cartEl?.canvas && cartEl.canvas.width > 0 && cartEl.canvas.height > 0) {
    const src = cartEl.canvas;
    const guarded = document.createElement("canvas");
    guarded.width = Math.max(1, (src.width | 0) + guardPx * 2);
    guarded.height = Math.max(1, (src.height | 0) + guardPx * 2);

    const gctx = guarded.getContext("2d", { alpha: true });
    gctx.clearRect(0, 0, guarded.width, guarded.height);
    gctx.drawImage(src, guardPx, guardPx);

    return {
      canvas: guarded,
      w: guarded.width,
      h: guarded.height,
      baselineY: Math.max(0, Number(cartEl.baselineY ?? Math.ceil(src.height * 0.75))) + guardPx,
      leftPad: guardPx,
      topPad: guardPx,
      source: "renderer-cartouche-canvas-with-pdf-guard"
    };
  }

  // Fallback only: if no renderer canvas exists, redraw from codepoints.
  // This branch should be rare on the current renderer path.
  const scale = PDF_CARTOUCHE_SCALE;
  const c = document.createElement("canvas");
  const px = Math.round(basePx * scale);
  const basePadPx = Math.max(4, Math.round(basePx * 0.11));
  const padPx = Math.round(basePadPx * scale);
  const fam = cartEl?.fontFamily || FONT_FAMILY_CARTOUCHE;
  const fgCss = getFgHex();

  const r = renderFontCartoucheToCanvas(
    c,
    Array.from(cartEl?.cps ?? []),
    {
      fontPx: px,
      padPx,
      fontFamily: fam,
      fgCss,
      haloEnabled: false,
      haloCss: "#FFFFFF",
    }
  );

  const guardHi = guardPx * scale;
  const guarded = document.createElement("canvas");
  guarded.width = Math.max(1, c.width + guardHi * 2);
  guarded.height = Math.max(1, c.height + guardHi * 2);

  const gctx = guarded.getContext("2d", { alpha: true });
  gctx.clearRect(0, 0, guarded.width, guarded.height);
  gctx.drawImage(c, guardHi, guardHi);

  return {
    canvas: guarded,
    w: Math.round(guarded.width / scale),
    h: Math.round(guarded.height / scale),
    baselineY: Math.round(((r.baselineY | 0) + guardHi) / scale),
    leftPad: guardPx,
    topPad: guardPx,
    source: "fallback-redraw-with-pdf-guard"
  };
}

const PDF_QUOTED_TEXT_SCALE = 6; // 4–6. 6 is crisp but bigger PDFs.

function buildQuotedTextCanvasForPdf(txt, { px, fontFamily, fgCss }) {
  const scale = PDF_QUOTED_TEXT_SCALE;

  const basePx = Math.max(8, Number(px ?? 56));
  const pxHi = Math.round(basePx * scale);

  // Tiny padding so strokes don't clip
  const basePad = Math.max(0, Math.round(basePx * 0.02));
  const padHi = Math.round(basePad * scale);

  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  ctx.font = `${pxHi}px "${fontFamily}"`;
  setTextQuality(ctx);

  const s = String(txt ?? "");
  const m = ctx.measureText(s);

  // Use advance width (m.width) rather than ink bounds so that
  // whitespace-only runs (including the ideographic-space U+3000 glyph)
  // keep their correct advance even when they carry no ink.
  const ascentHi  = m.actualBoundingBoxAscent  ?? Math.ceil(pxHi * 0.8);
  const descentHi = m.actualBoundingBoxDescent ?? Math.ceil(pxHi * 0.2);
  const wHi = Math.max(1, Math.ceil(m.width) + padHi * 2);
  const hHi = Math.max(1, Math.ceil(ascentHi + descentHi) + padHi * 2);

  c.width = wHi;
  c.height = hHi;

  const ctx2 = c.getContext("2d", { alpha: true });
  ctx2.clearRect(0, 0, wHi, hHi);
  ctx2.textBaseline = "alphabetic";
  ctx2.font = `${pxHi}px "${fontFamily}"`;
  setTextQuality(ctx2);

  const xHi = padHi;
  const baselineYHi = padHi + ascentHi;

  ctx2.fillStyle = fgCss || "#000";
  ctx2.fillText(s, xHi, baselineYHi);

  return {
    canvas: c,
    w: Math.round(wHi / scale),
    h: Math.round(hHi / scale),
    baselineY: Math.round(baselineYHi / scale),
  };
}

function buildNonCartoucheRunCanvasForPdf(run) {
  const el = run?._element;
  if (!el) throw new Error("Missing run element for PDF export.");

  const txt =
    (typeof run?.encodedText === "string" && run.encodedText.length)
      ? run.encodedText
      : (Array.isArray(run?.cps) && run.cps.length)
        ? String.fromCodePoint(...run.cps)
        : (el.type === "glyph" && Number.isFinite(el.cp))
          ? String.fromCodePoint(el.cp)
          : (Array.isArray(el.cps) && el.cps.length)
            ? String.fromCodePoint(...el.cps)
            : (typeof el.text === "string" ? el.text : "");

  const fam = run?.fontFamily || el.fontFamily || FONT_FAMILY_TEXT;
  const px = Number(run?.fontPx ?? el.px ?? getFontPx() ?? 56);

  return buildQuotedTextCanvasForPdf(txt, {
    px,
    fontFamily: fam,
    fgCss: getFgHex()
  });
}

async function exportRenderedToPdf(){
  await ensurePdfLibLoaded();
  const { PDFDocument } = window.PDFLib;

  const baseFontPx = getFontPx();
  const { plan } = await withRequiredFonts(async (renderer) => ({
    plan: await renderer.buildRenderPlan({
      input: prepareRendererInputFromTextareaValue(),
      ...buildRendererCallConfig({ includeHalo: false })
    })
  }));

  const hasRuns = Array.isArray(plan?.lines) && plan.lines.some(
    line => Array.isArray(line?.runs) && line.runs.length > 0
  );
  if (!hasRuns) throw new Error("Nothing to export (no recognized words).");

  latestRenderPlan = plan;

  // Compute actual uncapped bounds from plan runs.
  // This avoids relying on plan.heightPx when cartouche line metrics were capped.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // Build the actual PDF bitmap for each run before calculating bounds.
  // The bitmap size, not the renderer's logical advance width, is what can clip.
  const pdfRunCache = new WeakMap();

  for (const line of (plan.lines || [])) {
    for (const run of (line.runs || [])) {
      const el = run?._element;
      if (!el) continue;

      let pdfRun;
      let x;
      let y;

      if (el.type === "cartouche") {
        pdfRun = buildCartoucheCanvasForPdf(el, { fontPx: run?.fontPx ?? baseFontPx });
        pdfRunCache.set(run, pdfRun);

        x = Number(run?.xPx ?? 0) - Number(pdfRun.leftPad ?? 0);
        const baselineYPx = Number.isFinite(Number(run?.baselineYPx))
          ? Number(run.baselineYPx)
          : Number(run?.yPx ?? 0) + Number(el?.baselineY ?? pdfRun.baselineY ?? 0);
        y = baselineYPx - Number(pdfRun.baselineY ?? 0);
      } else {
        pdfRun = await buildNonCartoucheRunCanvasForPdf(run, renderer);
        pdfRunCache.set(run, pdfRun);

        x = Number(run?.drawXPx ?? run?.xPx ?? 0);
        const baselineYPx = Number(run?.baselineYPx ?? 0);
        y = baselineYPx - Number(pdfRun.baselineY ?? 0);
      }

      const w = Math.max(1, Number(pdfRun.w || 0), Number(run.widthPx || 0));
      const h = Math.max(1, Number(pdfRun.h || 0));

      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x + w > maxX) maxX = x + w;
      if (y + h > maxY) maxY = y + h;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    throw new Error("Nothing to export (no drawable runs).");
  }

  const pdfPadPx = Math.max(8, Math.ceil(baseFontPx * 0.12));
  const contentLeftPx = Math.floor(minX);
  const contentTopPx = Math.floor(minY);
  const contentRightPx = Math.ceil(maxX);
  const contentBottomPx = Math.ceil(maxY);

  const pageWidthPx = Math.max(1, (contentRightPx - contentLeftPx) + pdfPadPx * 2);
  const pageHeightPx = Math.max(1, (contentBottomPx - contentTopPx) + pdfPadPx * 2);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([pageWidthPx * PX_TO_PT, pageHeightPx * PX_TO_PT]);

  for (const line of (plan.lines || [])) {
    for (const run of (line.runs || [])) {
      const el = run?._element;
      if (!el) continue;

      let pdfRun = pdfRunCache.get(run);
      let destXPx;
      let destTopPx;

      if (el.type === "cartouche") {
        if (!pdfRun) pdfRun = buildCartoucheCanvasForPdf(el, { fontPx: run?.fontPx ?? baseFontPx });

        destXPx = ((Number(run.xPx || 0) - Number(pdfRun.leftPad ?? 0)) - contentLeftPx) + pdfPadPx;
        const baselineYPx = Number.isFinite(Number(run?.baselineYPx))
          ? Number(run.baselineYPx)
          : Number(run?.yPx ?? 0) + Number(el?.baselineY ?? pdfRun.baselineY ?? 0);
        destTopPx = ((baselineYPx - Number(pdfRun.baselineY ?? 0)) - contentTopPx) + pdfPadPx;
      } else {
        if (!pdfRun) pdfRun = await buildNonCartoucheRunCanvasForPdf(run, renderer);

        destXPx = (Number(run.drawXPx ?? run.xPx ?? 0) - contentLeftPx) + pdfPadPx;
        destTopPx = ((Number(run.baselineYPx ?? 0) - Number(pdfRun.baselineY ?? 0)) - contentTopPx) + pdfPadPx;
      }

      const destWPx = Math.max(1, Number(pdfRun.w || 0), Number(run.widthPx || 0));
      const destHPx = Math.max(1, Number(pdfRun.h || 0));

      const pngBytes = await canvasToPngBytes(pdfRun.canvas);
      const png = await pdfDoc.embedPng(pngBytes);

      page.drawImage(png, {
        x: destXPx * PX_TO_PT,
        y: (pageHeightPx - (destTopPx + destHPx)) * PX_TO_PT,
        width: destWPx * PX_TO_PT,
        height: destHPx * PX_TO_PT,
      });
    }
  }

  const bytes = await pdfDoc.save();
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = addLocalIsoMinuteSuffixToFilename("sitelen.pdf");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


function getLiteralFontExportFilename(preset = getActiveFontPreset()) {
  const optionKey = getSelectedTextFontOptionKey();
  if (optionKey === TEXT_FONT_OPTION_SITELEN) return String((preset?.pdfTextFontUrl || "").split("/").pop() || "");
  if (optionKey === TEXT_FONT_OPTION_NANPA_LINJA_N) return String((preset?.pdfCartoucheFontUrl || "").split("/").pop() || "");
  if (optionKey === "Patrick-Head-Font") return "PatrickHand-Regular.ttf";
  if (optionKey === "Arial") return "LiberationSans-Regular.ttf";
  if (optionKey === "Times New Roman") return "LiberationSerif-Regular.ttf";
  if (optionKey === "Courier New") return "LiberationMono-Regular.ttf";
  if (optionKey === "system-ui") return "LiberationSans-Regular.ttf";
  return "PatrickHand-Regular.ttf";
}

function getUnicodeJsonFontMap() {
  const optionKey = getSelectedTextFontOptionKey();

  const basename = (url) => {
    const s = String(url ?? "").trim().replace(/[?#].*$/g, "");
    if (!s || /^(blob|data):/i.test(s)) return "";
    const i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(i + 1) : s;
  };

  const presetKey = document.getElementById("appScriptPresetSel")?.value;
  const staticPreset = RENDER_FONT_PRESETS[presetKey];
  const livePreset = getActiveFontPreset() || {};
  const livePresetKey = String(livePreset?.key || presetKey || "");

  // The renderer uses the controller's live preset. For manifest-backed and
  // uploaded presets, resolve export filenames from that same active pair
  // record rather than from the page's older static bootstrap preset.
  const pairRecordCandidates = [
    livePreset?.__pairRecord,
    ...getControllerFontExportObjects().flatMap(obj => [
      obj?.__pairRecord,
      obj?.pairRecord,
      obj?.record,
      obj
    ])
  ].filter(obj => obj && typeof obj === "object");

  const matchingPairRecords = pairRecordCandidates.filter(pr => {
    const recordKey = String(pr?.fontKey || pr?.key || pr?.presetKey || "");
    const keyMatches = livePresetKey && recordKey && recordKey === livePresetKey;
    const familiesMatch =
      String(pr?.baseFamily || "") === String(livePreset?.textFamily || "") &&
      String(pr?.companionFamily || "") === String(livePreset?.cartoucheFamily || "");
    return keyMatches || familiesMatch;
  });

  const activePairRecord = matchingPairRecords.find(pr =>
    pr?.baseFilename || pr?.companionFilename || pr?.baseUrl || pr?.companionUrl
  ) || matchingPairRecords[0] || livePreset?.__pairRecord || null;

  const textFontFile = String(
    activePairRecord?.baseFilename ||
    basename(activePairRecord?.baseUrl) ||
    basename(livePreset?.pdfTextFontUrl) ||
    livePreset?.textFamily ||
    "uploaded-font.ttf"
  );

  const cartoucheFontFile = String(
    activePairRecord?.companionFilename ||
    basename(activePairRecord?.companionUrl) ||
    basename(livePreset?.pdfCartoucheFontUrl) ||
    livePreset?.cartoucheFamily ||
    "uploaded-font-nanpa-linja-n.ttf"
  );

  let literalFontFile = "PatrickHand-Regular.ttf";
  if (optionKey === TEXT_FONT_OPTION_SITELEN) {
    literalFontFile = textFontFile;
  } else if (optionKey === TEXT_FONT_OPTION_NANPA_LINJA_N) {
    literalFontFile = cartoucheFontFile;
  } else if (optionKey === "Patrick-Head-Font") {
    literalFontFile = "PatrickHand-Regular.ttf";
  } else if (optionKey === "Arial") {
    literalFontFile = "LiberationSans-Regular.ttf";
  } else if (optionKey === "Times New Roman") {
    literalFontFile = "LiberationSerif-Regular.ttf";
  } else if (optionKey === "Courier New") {
    literalFontFile = "LiberationMono-Regular.ttf";
  } else if (optionKey === "system-ui") {
    literalFontFile = "LiberationSans-Regular.ttf";
  } else {
    literalFontFile = optionKey || "PatrickHand-Regular.ttf";
  }

  const literalCartoucheFamily = String(livePreset?.literalCartoucheFamily || livePreset?.textFamily || "");
  let literalCartoucheFontFile = textFontFile;
  if (literalCartoucheFamily && literalCartoucheFamily === String(livePreset?.cartoucheFamily || "")) {
    literalCartoucheFontFile = cartoucheFontFile;
  } else if (literalCartoucheFamily && literalCartoucheFamily === String(livePreset?.literalFamily || "") && literalCartoucheFamily === "Patrick-Head-Font") {
    literalCartoucheFontFile = "PatrickHand-Regular.ttf";
  } else if (activePairRecord) {
    const pairLiteralCartoucheFamily = String(activePairRecord?.literalCartoucheFamily || activePairRecord?.literalCartoucheFontFamily || "");
    if (literalCartoucheFamily === pairLiteralCartoucheFamily && (activePairRecord?.literalCartoucheFilename || activePairRecord?.literalCartoucheUrl)) {
      literalCartoucheFontFile = String(activePairRecord?.literalCartoucheFilename || basename(activePairRecord?.literalCartoucheUrl));
    } else if (literalCartoucheFamily === String(activePairRecord?.companionFamily || "")) {
      literalCartoucheFontFile = String(activePairRecord?.companionFilename || basename(activePairRecord?.companionUrl) || cartoucheFontFile);
    } else if (literalCartoucheFamily === String(activePairRecord?.baseFamily || "")) {
      literalCartoucheFontFile = String(activePairRecord?.baseFilename || basename(activePairRecord?.baseUrl) || textFontFile);
    } else {
      literalCartoucheFontFile = literalCartoucheFamily || textFontFile;
    }
  } else if (staticPreset) {
    // Static preset is only a compatibility fallback when there is no active
    // pair record (for example if manifest hydration has not happened).
    const face = Array.isArray(staticPreset.faces) ? staticPreset.faces.find(f => String(f?.family || "") === literalCartoucheFamily) : null;
    literalCartoucheFontFile = basename(face?.url) || textFontFile;
  }

  const result = {
    "1": textFontFile,
    "2": cartoucheFontFile
  };

  if (literalFontFile && literalFontFile !== result["1"] && literalFontFile !== result["2"]) {
    result["3"] = literalFontFile;
  }

  if (literalCartoucheFontFile && literalCartoucheFontFile !== result["1"] && literalCartoucheFontFile !== result["2"] && literalCartoucheFontFile !== result["3"]) {
    result["4"] = literalCartoucheFontFile;
  }

  return result;
}

function buildUnicodeJsonFontFamilyToId() {
  const preset = getActiveFontPreset();
  const literalFamily = resolveLiteralFontFamily(getSelectedTextFontOptionKey(), preset);
  const literalCartoucheFamily = String(preset?.literalCartoucheFamily || preset?.textFamily || "");

  const map = new Map([
    [preset.textFamily, "1"],
    [preset.cartoucheFamily, "2"]
  ]);

  if (literalFamily !== preset.textFamily && literalFamily !== preset.cartoucheFamily) {
    map.set(literalFamily, "3");
  }

  if (literalCartoucheFamily && !map.has(literalCartoucheFamily)) {
    map.set(literalCartoucheFamily, "4");
  }

  return map;
}

function stringToCodepoints(text) {
  return Array.from(String(text ?? "")).map(ch => ch.codePointAt(0)).filter(cp => Number.isFinite(cp));
}

function formatCodepointsUPlus(cps) {
  return (Array.isArray(cps) ? cps : [])
    .filter(cp => Number.isFinite(cp))
    .map(cp => `U+${cp.toString(16).toUpperCase()}`)
    .join(" ");
}

function codepointsToRawUnicodeString(cps) {
  const arr = Array.isArray(cps) ? cps.filter(cp => Number.isFinite(cp)) : [];
  return arr.length ? String.fromCodePoint(...arr) : "";
}

function getUnicodeJsonRunType(run) {
  const role = String(run?.fontRole ?? "").toLowerCase();
  const mode = String(run?.renderMode ?? "").toLowerCase();
  const kind = String(run?.kind ?? "").toLowerCase();
  const sourceKind = String(run?.sourceKind ?? "").toLowerCase();

  if (role === "literalcartouche") return "literalCartouche";
  if (role === "literal" || kind === "text" || sourceKind === "quote") return "literal";
  if (sourceKind === "bracket") return "cartouche";
  if (role === "time" || mode === "time") return "time";
  if (role === "date" || mode === "date") return "date";
  if (role === "number" || mode === "number") return "number";
  if (kind === "cartouche" || role === "cartouche" || mode === "cartouche") return "cartouche";
  return "text";
}

const CARTOUCHE_TALLY_CP = 0xF199E;

function tryBuildUnicodeJsonCartoucheCodepointsFromSource(run) {
  const sourceKind = String(run?.sourceKind || "").toLowerCase();
  if (sourceKind !== "bracket") return null;

  let source = String(run?.sourceText ?? "");
  if (!source) return null;
  source = source.trim();
  if (source.startsWith("[") && source.endsWith("]")) source = source.slice(1, -1);
  if (!source.includes(",") && !source.includes(String.fromCodePoint(CARTOUCHE_TALLY_CP))) return null;

  const cps = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const cp = ch.codePointAt(0);

    if (/\s/.test(ch)) { i += ch.length; continue; }
    if (ch === "," || cp === CARTOUCHE_TALLY_CP) {
      cps.push(CARTOUCHE_TALLY_CP);
      i += ch.length;
      continue;
    }
    if (ch === ":" || ch === "." || ch === "·") {
      const punctCp = WORD_TO_UCSUR_CP[ch];
      if (punctCp == null) return null;
      cps.push(punctCp);
      i += ch.length;
      continue;
    }
    if (/[A-Za-z^<>]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z^<>]/.test(source[j])) j++;
      const token = normalizeTpGlyphToken(source.slice(i, j));
      const wordCp = WORD_TO_UCSUR_CP[token];
      if (wordCp == null) return null;
      cps.push(wordCp);
      i = j;
      continue;
    }
    return null;
  }

  return cps.length ? [CARTOUCHE_START_CP, ...cps, CARTOUCHE_END_CP] : null;
}

function getUnicodeJsonRunCodepoints(run) {
  if (run?.kind === "cartouche") {
    const sourceCps = tryBuildUnicodeJsonCartoucheCodepointsFromSource(run);
    if (sourceCps) return sourceCps;

    const inner = Array.isArray(run?._element?.cps) ? run._element.cps.slice() : (Array.isArray(run?.cps) ? run.cps.slice() : []);
    return [CARTOUCHE_START_CP, ...inner, CARTOUCHE_END_CP];
  }
  if (Array.isArray(run?.cps) && run.cps.length) return run.cps.slice();
  const text = (run?.encodedText != null) ? String(run.encodedText) : String(run?.sourceText ?? "");
  return stringToCodepoints(text);
}

// Unicode JSON only: preserve a fractional glyph's visible suffix in the
// reconstructible codepoint stream. ASCII fractions are encoded as their
// equivalent single Unicode vulgar fractions; the original spelling remains
// available in each JSON run's input field.
const UNICODE_JSON_FRACTION_SUFFIXES = Object.freeze({
  "¼": "¼", "⅓": "⅓", "½": "½", "⅔": "⅔", "¾": "¾",
  "1/4": "¼", "1/3": "⅓", "1/2": "½", "2/3": "⅔", "3/4": "¾"
});
const UNICODE_JSON_FRACTION_CP_SET = new Set(
  Object.values(UNICODE_JSON_FRACTION_SUFFIXES).map(ch => ch.codePointAt(0))
);

function readUnicodeJsonFractionSuffix(source, index) {
  // A fraction follows the glyph directly, or after exactly one ASCII space.
  const match = /^( ?)(¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)/.exec(source.slice(index));
  if (!match) return null;
  const next = source[index + match[0].length] || "";
  // Do not silently treat 1/22 or 1/2/3 as an accepted fractional suffix.
  if (/^[0-9/]/.test(next)) return null;
  return { cp: UNICODE_JSON_FRACTION_SUFFIXES[match[2]].codePointAt(0), length: match[0].length };
}

function tryBuildUnicodeJsonFractionalCartoucheCodepointsFromSource(run) {
  if (String(run?.sourceKind ?? "").toLowerCase() !== "bracket") return null;
  let source = String(run?.sourceText ?? "").trim();
  if (source.startsWith("[") && source.endsWith("]")) source = source.slice(1, -1);
  if (!/[¼⅓½⅔¾]|[123]\/[234]/.test(source)) return null;

  const cps = [];
  let sawFraction = false;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const cp = source.codePointAt(i);
    if (/\s/.test(ch)) { i += ch.length; continue; }
    if (ch === "," || cp === CARTOUCHE_TALLY_CP) {
      cps.push(CARTOUCHE_TALLY_CP);
      i += ch.length;
      continue;
    }

    let glyphCp = null;
    if (ch === ":" || ch === "." || ch === "·") {
      glyphCp = WORD_TO_UCSUR_CP[ch];
      i += ch.length;
    } else if (/[A-Za-z^<>]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z^<>]/.test(source[j])) j++;
      const token = normalizeTpGlyphToken(source.slice(i, j));
      glyphCp = token === "zz" ? 0x3000 : WORD_TO_UCSUR_CP[token];
      i = j;
    } else {
      return null;
    }
    if (glyphCp == null) return null;
    cps.push(glyphCp);

    const fraction = readUnicodeJsonFractionSuffix(source, i);
    if (fraction) {
      cps.push(fraction.cp);
      i += fraction.length;
      sawFraction = true;
    }
  }
  return sawFraction ? [CARTOUCHE_START_CP, ...cps, CARTOUCHE_END_CP] : null;
}

function getUnicodeJsonExportRunCodepoints(run) {
  const cps = getUnicodeJsonRunCodepoints(run);
  // Mixed numeric runs carry canonical literal spans and a native Latin
  // shaping program. Preserve the actual fractional controls on numeric
  // glyphs only; a fraction in quoted text is literal, not a scale control.
  const semantic=clipboardRunProperty(run,"numericSemantic");
  if (clipboardRunProperty(run,"isMixedCartouche") &&
      (semantic?.isLiteralHead || semantic?.isLiteralTail)) {
    const literal=clipboardRunProperty(run,"literalHeadSpan") || clipboardRunProperty(run,"literalTailSpan");
    const renderCps=clipboardFontRunCps(run);
    if (literal) return cps.flatMap((cp,i)=>{
      if (i===0 || i===cps.length-1 || (i>=literal.start && i<literal.end)) return [cp];
      const fraction=clipboardFractionForGlyph(run,i,renderCps);
      return fraction ? [cp,UNICODE_JSON_FRACTION_SUFFIXES[fraction].codePointAt(0)] : [cp];
    });
  }

  // Numeric cartouches are visually rendered with a half-height "nanpa"
  // heading and separator colon. Preserve those *implicit* fractional glyph
  // sizes in Unicode JSON even when the original input is just digits.
  // Restrict this to the conventional leading [nanpa: sequence; do not
  // annotate the digits, final "nanpa", or unrelated cartouches.
  if (getUnicodeJsonRunType(run) === "number" &&
      cps[0] === CARTOUCHE_START_CP && cps[1] === WORD_TO_UCSUR_CP.nanpa) {
    const scaled = cps.slice();
    const halfCp = 0x00BD;
    let colonIndex = 2;
    if (scaled[colonIndex] === halfCp) colonIndex++;
    if (scaled[colonIndex] === WORD_TO_UCSUR_CP[":"]) {
      if (colonIndex === 2) {
        scaled.splice(2, 0, halfCp);
        colonIndex++;
      }
      if (scaled[colonIndex + 1] !== halfCp) scaled.splice(colonIndex + 1, 0, halfCp);
      return scaled;
    }
  }

  if (String(run?.sourceKind ?? "").toLowerCase() === "bracket" && run?.kind === "cartouche") {
    return tryBuildUnicodeJsonFractionalCartoucheCodepointsFromSource(run) || cps;
  }

  // Keep date/quote and every other run type unchanged.
  // A normal glyph (including a compound) may carry a fractional suffix;
  // a spacing-control run can do the same for the zz ideographic space.
  const kind = String(run?.kind ?? "").toLowerCase();
  const sourceKind = String(run?.sourceKind ?? "").toLowerCase();
  if (sourceKind === "quote") return cps;
  const isZz = cps.length === 1 && cps[0] === 0x3000 && kind === "text";
  if (kind !== "glyph" && !isZz) return cps;
  const source = String(run?.sourceText ?? "").trim();
  const match = /^(.*?)( ?)(¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)$/.exec(source);
  if (!match || !match[1] || (!isZz && !/[A-Za-z:.·^<>]$/.test(match[1]))) return cps;
  if (isZz && match[1] !== "zz") return cps;
  const fractionCp = UNICODE_JSON_FRACTION_SUFFIXES[match[3]].codePointAt(0);
  if (cps.includes(fractionCp)) return cps;
  // If the canonical run already contains any suffix, don't duplicate it.
  if (cps.some(cp => UNICODE_JSON_FRACTION_CP_SET.has(cp))) return cps;
  const result = cps.slice();
  let insertAt = result.length;
  while (insertAt > 0 && result[insertAt - 1] === CARTOUCHE_TALLY_CP) insertAt--;
  result.splice(insertAt, 0, fractionCp);
  return result;
}

function getFontSpecificRenderedRunCodepoints(run) {
  if (!run || typeof run !== "object") return [];

  const isCartouche = String(run?.kind ?? run?._element?.type ?? "").toLowerCase() === "cartouche";
  const candidates = isCartouche
    ? [run?.renderFullCps, run?._element?.renderFullCps, run?.renderCps, run?._element?.renderCps]
    : [run?.renderCps, run?._element?.renderCps];

  for (const candidate of candidates) {
    if (!Array.isArray(candidate) || !candidate.length) continue;
    const cps = candidate.map(Number);
    if (cps.every(cp => Number.isFinite(cp))) return cps;
  }

  // Identity/direct-UCSUR runs and older plans fall back to the existing
  // canonical/Common codepoint reconstruction.
  return getUnicodeJsonRunCodepoints(run);
}

function getRenderedUnicodeCopyRunCodepoints(run) {
  return getCopyFontSpecificCodesEnabled()
    ? getFontSpecificRenderedRunCodepoints(run)
    : getUnicodeJsonRunCodepoints(run);
}

function getUnicodeJsonRunInput(run) {
  const sourceKind = String(run?.sourceKind ?? "").toLowerCase();
  if (run?.sourceText != null && String(run.sourceText).length) {
    const text = String(run.sourceText);
    if (sourceKind === "bracket") return `[${text}]`;
    return text;
  }
  if (run?.encodedText != null && String(run.encodedText).length) return String(run.encodedText);
  return "";
}

function titleCaseUnicodeJsonCartoucheProperName(value) {
  return String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.length ? (word[0].toUpperCase() + word.slice(1)) : word)
    .join(" ");
}

function stripUnicodeJsonCartoucheBrackets(value) {
  const text = String(value ?? "").trim();
  return text.startsWith("[") && text.endsWith("]")
    ? text.slice(1, -1).trim()
    : text;
}

function tryUnicodeJsonNanpaTpPhraseToCaps(value) {
  const words = String(value ?? "")
    .trim()
    .split(/\s+/)
    .map(word => word.toLowerCase().replace(/[^a-z]/g, ""))
    .filter(Boolean);

  if (words.length < 3 || words[0] !== "nanpa" || words[words.length - 1] !== "nanpa") return null;
  if (words[1] !== "en" && words[1] !== "esun") return null;

  const body = words.slice(2, -1);
  const relaxed = getRelaxedNanpaLinjanEnabled();

  const abbreviatedDigitToken = {
    ijo: "NI",
    wan: relaxed ? "WA" : "WE",
    tu: relaxed ? "TU" : "TE",
    seli: "SE",
    awen: "NA",
    luka: relaxed ? "LU" : "LE",
    utala: "NU",
    mun: relaxed ? "MU" : "ME",
    pipi: relaxed ? "PI" : "PE",
    jo: "JE"
  };

  if (body.length && body.every(word => abbreviatedDigitToken[word])) {
    return "NE" + body.map(word => abbreviatedDigitToken[word]).join("") + "N";
  }

  const patterns = [
    [["nena", "o", "nena", "o", "nena", "o"], "NONONO"],
    [["nasa", "o", "nasa", "o", "nasa", "o"], "NONONO"],
    [["nena", "open", "kipisi", "en"], "OK"],
    [["noka", "open", "kipisi", "e"], "OK"],
    [["nena", "open", "kin", "open"], "NOKO"],
    [["nena", "en", "kasi", "en"], "NEKE"],
    [["nasa", "e", "kasi", "e"], "NEKE"],
    [["nena", "en", "kala", "open"], "NEKO"],
    [["nasa", "e", "kala", "open"], "NEKO"],
    [["nena", "o", "nena", "en"], "NONE"],
    [["ni", "o", "nasa", "e"], "NONE"],
    [["nena", "o", "nena", "o"], "NONO"],
    [["nasa", "o", "nasa", "o"], "NONO"],

    [["wan", "ala"], "WA"],
    [["tu", "uta"], "TU"],
    [["luka", "uta"], "LU"],
    [["mun", "uta"], "MU"],
    [["pipi", "ike"], "PI"],

    [["nena", "ijo"], "NI"],
    [["nasa", "ijo"], "NI"],
    [["wan", "en"], "WE"],
    [["wan", "esun"], "WE"],
    [["tu", "en"], "TE"],
    [["tu", "esun"], "TE"],
    [["seli", "en"], "SE"],
    [["seli", "esun"], "SE"],
    [["nena", "awen"], "NA"],
    [["nasa", "awen"], "NA"],
    [["luka", "en"], "LE"],
    [["luka", "esun"], "LE"],
    [["nena", "utala"], "NU"],
    [["nasa", "utala"], "NU"],
    [["mun", "en"], "ME"],
    [["mun", "esun"], "ME"],
    [["pipi", "en"], "PE"],
    [["pipi", "esun"], "PE"],
    [["jo", "en"], "JE"],
    [["jo", "esun"], "JE"],

    [["nena", "ona"], "NO"],
    [["nasa", "ona"], "NO"],
    [["nena", "o"], "NO"],
    [["ni", "o"], "NO"],
    [["nena", "en"], "NE"],
    [["nasa", "e"], "NE"],
    [["kulupu", "en"], "KE"],
    [["kulupu", "e"], "KE"]
  ].sort((a, b) => b[0].length - a[0].length);

  const memo = new Map();
  function decodeFrom(index) {
    if (index === body.length) return "";
    if (memo.has(index)) return memo.get(index);

    for (const [patternWords, token] of patterns) {
      if (index + patternWords.length > body.length) continue;
      let matches = true;
      for (let offset = 0; offset < patternWords.length; offset++) {
        if (body[index + offset] !== patternWords[offset]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;

      const rest = decodeFrom(index + patternWords.length);
      if (rest != null) {
        const decoded = token + rest;
        memo.set(index, decoded);
        return decoded;
      }
    }

    memo.set(index, null);
    return null;
  }

  const bodyCaps = decodeFrom(0);
  return bodyCaps == null ? null : ("NE" + bodyCaps + "N");
}

function normalizeUnicodeJsonOrdinaryCartoucheGlyphWord(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return null;

  if (raw === "zz") return { kind: "wordBreak" };
  if (raw === "," || raw === "koma" || raw === String.fromCodePoint(CARTOUCHE_TALLY_CP)) {
    return { kind: "tally" };
  }

  const punctuationWord = {
    ".": "ota",
    "·": "ota",
    ":": "kolon"
  }[raw];
  if (punctuationWord) {
    return { kind: "glyph", letters: punctuationWord, glyphKey: raw };
  }

  const alias = {
    ni01: { glyphKey: "ni", letters: "ni" },
    ni02: { glyphKey: "ni>", letters: "ni" },
    ni03: { glyphKey: "ni^", letters: "ni" },
    ni04: { glyphKey: "ni<", letters: "ni" },
    sewi01: { glyphKey: "sewi", letters: "sewi" },
    sewi02: { glyphKey: "sewi^", letters: "sewi" }
  }[raw];
  if (alias) return { kind: "glyph", ...alias };

  const glyphKey = raw.replace(/[^a-z^<>]/g, "");
  if (!glyphKey) return null;

  const knownSpecialGlyphKey = glyphKey === "te" || glyphKey === "to";
  if (!knownSpecialGlyphKey && WORD_TO_UCSUR_CP[glyphKey] == null) return null;

  const letters = glyphKey.replace(/[^a-z]/g, "");
  if (!letters) return null;

  return { kind: "glyph", glyphKey, letters };
}

function tokenizeUnicodeJsonOrdinaryCartouche(value) {
  const source = String(value ?? "");
  const tallyCharacter = String.fromCodePoint(CARTOUCHE_TALLY_CP);
  const tokens = [];
  let current = "";

  function flushCurrent() {
    if (current) tokens.push(current);
    current = "";
  }

  for (const ch of Array.from(source)) {
    if (/\s/.test(ch)) {
      flushCurrent();
      continue;
    }

    if (ch === "," || ch === tallyCharacter) {
      flushCurrent();
      tokens.push(ch);
      continue;
    }

    if (ch === "." || ch === "·" || ch === ":") {
      flushCurrent();
      tokens.push(ch);
      continue;
    }

    current += ch;
  }

  flushCurrent();
  return tokens;
}

function tryDecodeUnicodeJsonOrdinaryCartoucheProperName(value) {
  const tokens = tokenizeUnicodeJsonOrdinaryCartouche(value);
  if (!tokens.length) return null;

  const properNameWords = [[]];
  let previousGlyph = null;
  let glyphCount = 0;

  for (const token of tokens) {
    const decoded = normalizeUnicodeJsonOrdinaryCartoucheGlyphWord(token);
    if (!decoded) return null;

    if (decoded.kind === "wordBreak") {
      if (properNameWords[properNameWords.length - 1].length) properNameWords.push([]);
      previousGlyph = null;
      continue;
    }

    if (decoded.kind === "tally") {
      if (previousGlyph) previousGlyph.tallyCount += 1;
      continue;
    }

    const glyph = {
      letters: decoded.letters,
      tallyCount: 0
    };
    properNameWords[properNameWords.length - 1].push(glyph);
    previousGlyph = glyph;
    glyphCount += 1;
  }

  if (!glyphCount) return null;

  const decodedWords = properNameWords
    .map(glyphs => glyphs
      .map(glyph => glyph.letters.slice(0, Math.max(1, 1 + glyph.tallyCount)))
      .join(""))
    .filter(Boolean);

  if (!decodedWords.length) return null;
  return titleCaseUnicodeJsonCartoucheProperName(decodedWords.join(" "));
}

function getUnicodeJsonCartoucheProperName(run) {
  const semantic=clipboardRunProperty(run,"numericSemantic");
  // The parser already produced the exact proper name. Title-casing it
  // would alter case and whitespace in a quoted head or tail.
  if (semantic?.isLiteralHead || semantic?.isLiteralTail) return semantic.properName;
  const type = getUnicodeJsonRunType(run);
  if (type !== "number" && type !== "cartouche") return null;

  const input = stripUnicodeJsonCartoucheBrackets(getUnicodeJsonRunInput(run));
  if (!input) return null;

  const role = String(run?.fontRole ?? "").toLowerCase();
  const isNumericCartouche = type === "number" || role === "number";

  if (isNumericCartouche) {
    const parserOptions = {
      numericMode: getNanpaLinjanMode(),
      mixedStyle: "short",
      relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanEnabled(),
      relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanEnabled(),
      nanpaColonParsing: getDisplayNanpaFormatEnabled(),
      nanpaColonRendering: getDisplayNanpaFormatEnabled()
    };

    try {
      const parsed = NanpaParser.parseNumber(input, parserOptions);
      if (parsed?.properName) return titleCaseUnicodeJsonCartoucheProperName(parsed.properName);
    } catch {}

    try {
      const caps = tryUnicodeJsonNanpaTpPhraseToCaps(input);
      if (caps) {
        return NanpaParser.splitCapsToProperName(caps, {
          titleCase: true,
          relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanEnabled(),
          nanpaColonParsing: getDisplayNanpaFormatEnabled(),
          nanpaColonRendering: getDisplayNanpaFormatEnabled()
        });
      }
    } catch {}

    return null;
  }

  const sourceKind = String(run?.sourceKind ?? "").toLowerCase();
  if (sourceKind !== "bracket") {
    return titleCaseUnicodeJsonCartoucheProperName(input);
  }

  return tryDecodeUnicodeJsonOrdinaryCartoucheProperName(input)
    ?? titleCaseUnicodeJsonCartoucheProperName(input);
}

function serializeUnicodeJsonImageValue(value) {
  const desc = value || {};
  const parts = [];
  if (desc.src != null) parts.push(JSON.stringify(String(desc.src)));
  if (desc.w != null) parts.push(`w=${String(desc.w)}`);
  if (desc.h != null) parts.push(`h=${String(desc.h)}`);
  if (desc.valign != null && String(desc.valign) !== "baseline") parts.push(`valign=${JSON.stringify(String(desc.valign))}`);
  if (desc.wriggle != null && Number(desc.wriggle) !== 8) parts.push(`wriggle=${String(desc.wriggle)}`);
  if (desc.transparent != null) parts.push(`transparent=${String(!!desc.transparent)}`);
  if (desc.alt != null) parts.push(`alt=${JSON.stringify(String(desc.alt))}`);
  return `img(${parts.join(", ")})`;
}

function getUnicodeJsonRunSourceStart(run) {
  return Number.isFinite(run?.sourceStart) ? Number(run.sourceStart) : null;
}

function getUnicodeJsonRunSourceEnd(run) {
  return Number.isFinite(run?.sourceEnd) ? Number(run.sourceEnd) : null;
}



function getUnicodeJsonWhitespaceGapText(segmentSource, from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return "";
  if (typeof segmentSource === "string" && from >= 0 && to <= segmentSource.length) {
    const gap = segmentSource.slice(from, to);
    if (/^\s+$/.test(gap)) return gap;
    return null;
  }
  return to > from ? " ".repeat(to - from) : "";
}

function getUnicodeJsonAstSegmentSourceText(plan, lineIndex, sourceKind, sourceSegmentIndex) {
  const children = Array.isArray(plan?.ast?.lines?.[lineIndex]?.children)
    ? plan.ast.lines[lineIndex].children
    : null;
  if (!children || !Number.isFinite(sourceSegmentIndex) || sourceSegmentIndex < 0 || sourceSegmentIndex >= children.length) return "";
  const seg = children[sourceSegmentIndex];
  if (!seg || String(seg.kind || "") !== String(sourceKind || "")) return "";
  if (seg.kind === "text") return String(seg.value || "");
  if (seg.kind === "bracket") return `[${String(seg.value || "")}]`;
  if (seg.kind === "quote") return `"${String(seg.value || "")}"`;
  if (seg.kind === "rawUcsur") return String(seg.value || "");
  if (seg.kind === "image") {
    const v = seg.value || {};
    const parts = [JSON.stringify(String(v.src || ""))];
    if (v.w != null) parts.push(`w=${v.w}`);
    if (v.h != null) parts.push(`h=${v.h}`);
    if (v.alt != null) parts.push(`alt=${JSON.stringify(String(v.alt))}`);
    if (v.valign != null && String(v.valign) !== "baseline") parts.push(`valign=${JSON.stringify(String(v.valign))}`);
    if (v.wriggle != null && Number(v.wriggle) !== 8) parts.push(`wriggle=${Number(v.wriggle)}`);
    if (v.transparent != null) parts.push(`transparent=${Boolean(v.transparent)}`);
    return `img(${parts.join(", ")})`;
  }
  return "";
}
 
async function mergeConsecutiveUnicodeJsonTextRuns(runs) {
  const merged = [];
  for (const run of runs) {
    const prev = merged.length ? merged[merged.length - 1] : null;
    const sameSegment = !!prev
      && prev.__sourceKind === run.__sourceKind
      && prev.__sourceSegmentIndex === run.__sourceSegmentIndex;
    const segmentSource = sameSegment
      ? String(prev.__segmentSourceText || run.__segmentSourceText || "")
      : "";
    const sameSourceSpan = !!prev
      && Number.isFinite(prev.sourceStart)
      && Number.isFinite(prev.sourceEnd)
      && Number.isFinite(run.sourceStart)
      && Number.isFinite(run.sourceEnd)
      && prev.sourceStart === run.sourceStart
      && prev.sourceEnd === run.sourceEnd;
    const gapText = (prev && sameSegment)
      ? (sameSourceSpan
          ? ""
          : getUnicodeJsonWhitespaceGapText(segmentSource, prev.sourceEnd, run.sourceStart))
      : null;
    const canMerge = !!prev
      && prev.type === "text"
      && run.type === "text"
      && prev.font === run.font
      && prev.__sourceKind === "text"
      && run.__sourceKind === "text"
      && sameSegment
      && gapText !== null;

    if (!canMerge) {
      merged.push({ ...run });
      continue;
    }

    // A parser transformation may emit several glyph runs from one source
    // expression. Those runs intentionally share the same source span and
    // sourceText. Preserve that input once while combining the output cps.
    if (!sameSourceSpan) {
      prev.input = `${prev.input || ""}${gapText}${run.input || ""}`;
    }
    prev.codepoints = prev.codepoints && run.codepoints
      ? `${prev.codepoints} ${run.codepoints}`
      : (prev.codepoints || run.codepoints || "");
    prev.unicode = `${prev.unicode || ""}${gapText}${run.unicode || ""}`;
    prev.commonSitelenPonaCharacterNames = await decodeUnicodeStringToTpShortcuts(prev.unicode);

    if (prev.sourceStart == null && run.sourceStart != null) prev.sourceStart = run.sourceStart;
    if (!sameSourceSpan) {
      if (run.sourceEnd != null) prev.sourceEnd = run.sourceEnd;
      else if (prev.sourceEnd == null) prev.sourceEnd = null;
    }
  }
  return merged.map(run => {
    const out = { ...run };
    delete out.__sourceKind;
    delete out.__sourceSegmentIndex;
    delete out.__segmentSourceText;
    return out;
  });
}

 let __wordToUcsurCpCache = null;
let __cpToTpNameCache = null;

async function loadWordToUcsurCpMapFromRendererSource() {
  if (__wordToUcsurCpCache && typeof __wordToUcsurCpCache === "object") {
return __wordToUcsurCpCache;
  }

  const rendererUrl = new URL("./renderer-fontuploads-renderer-preview-bottom-detect-final-fixed-yearless-datetime.js?v=317", import.meta.url);
  const res = await fetch(rendererUrl.href, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load renderer source: ${res.status}`);

  const js = await res.text();

  const marker = "const WORD_TO_UCSUR_CP =";
  const start = js.indexOf(marker);
  if (start < 0) throw new Error("WORD_TO_UCSUR_CP not found in renderer source.");

  const braceStart = js.indexOf("{", start);
  if (braceStart < 0) throw new Error("WORD_TO_UCSUR_CP object start not found.");

  let depth = 0;
  let braceEnd = -1;
  let inString = false;
  let stringQuote = "";
  let escaped = false;

  for (let i = braceStart; i < js.length; i++) {
const ch = js[i];

if (inString) {
  if (escaped) {
    escaped = false;
  } else if (ch === "\\") {
    escaped = true;
  } else if (ch === stringQuote) {
    inString = false;
    stringQuote = "";
  }
  continue;
}

if (ch === '"' || ch === "'" || ch === "`") {
  inString = true;
  stringQuote = ch;
  continue;
}

if (ch === "{") {
  depth++;
} else if (ch === "}") {
  depth--;
  if (depth === 0) {
    braceEnd = i;
    break;
  }
}
  }

  if (braceEnd < 0) throw new Error("WORD_TO_UCSUR_CP object end not found.");

  const objectLiteral = js.slice(braceStart, braceEnd + 1);
  const wordToCp = Function(`"use strict"; return (${objectLiteral});`)();

  if (!wordToCp || typeof wordToCp !== "object") {
throw new Error("Failed to parse WORD_TO_UCSUR_CP.");
  }

  __wordToUcsurCpCache = wordToCp;
  return __wordToUcsurCpCache;
}

async function getCpToTpNameMap() {
  if (__cpToTpNameCache instanceof Map) return __cpToTpNameCache;

  const src = await loadWordToUcsurCpMapFromRendererSource();
  const out = new Map();

  for (const [name, cp] of Object.entries(src)) {
if (!Number.isInteger(cp)) continue;

// Keep ordinary readable toki pona names as preferred decode labels.
if (!out.has(cp) && /^[a-z][a-z0-9_^<>-]*$/i.test(name)) {
  out.set(cp, String(name));
}
  }

  // Unicode JSON uses the numbered Latin aliases for alternative ni and sewi
  // glyphs. This changes only commonSitelenPonaCharacterNames; the exported
  // codepoints, raw Unicode, parser aliases, and renderer output are unchanged.
  const preferredAlternativeExportNames = Object.freeze({
"ni>": "ni02",
"ni^": "ni03",
"ni<": "ni04",
"sewi^": "sewi02"
  });

  for (const [glyphKey, exportName] of Object.entries(preferredAlternativeExportNames)) {
const cp = src[glyphKey];
if (Number.isInteger(cp)) out.set(cp, exportName);
  }

  // Export punctuation as standard characters. Keep te/to because they are
  // recognised Common Sitelen Pona names for the corner quotation marks.
  out.set(0xF199C, ".");
  out.set(0xF199D, ":");
  out.set(0xF199E, ",");
  out.set(0x300C, "te");
  out.set(0x300D, "to");

  __cpToTpNameCache = out;
  return __cpToTpNameCache;
}

console.log("initial bridge object:", globalThis.__bridgeWordToUcsurCp);


const CONTROL_CP_TO_SHORTCUT = new Map([
  [0x200D, "&"],
  [0xF1995, "+"],
  [0xF1996, "&"],
  [0xF1990, "["],
  [0xF1991, "]"],
  [0xF199E, ","],
  [0xF1993, "{"],
  [0xF1994, "}"],
  [0xF1997, "("],
  [0xF1998, ")"],
  [0xF199A, "{"],
  [0xF199B, "}"]
]);

async function decodeUnicodeStringToTpShortcuts(unicode) {
  const cpToName = await getCpToTpNameMap();
  const chars = Array.from(String(unicode ?? ""));
  let out = "";
  let prevWasWord = false;

  for (let index = 0; index < chars.length; index++) {
const ch = chars[index];
const cp = ch.codePointAt(0);
const prevCp = index ? chars[index - 1].codePointAt(0) : null;
const nextCp = index + 1 < chars.length ? chars[index + 1].codePointAt(0) : null;
const fractionalHost = prevCp === 0x3000 || prevCp === 0x200D ||
  (prevCp >= 0xF1900 && prevCp <= 0xF198F) ||
  [0xF1992, 0xF1995, 0xF1996, 0xF1999, 0xF199C, 0xF199D].includes(prevCp);

let piece = null;
let isWord = false;
let joinsPreviousGlyph = false;

if (cp === 0x3000 && UNICODE_JSON_FRACTION_CP_SET.has(nextCp)) {
  piece = "zz";
  isWord = true;
} else if (UNICODE_JSON_FRACTION_CP_SET.has(cp) && fractionalHost) {
  piece = ch;
  isWord = true;
  joinsPreviousGlyph = true;
} else if (/\s/.test(ch)) {
  piece = ch;
  isWord = false;
} else if (cpToName.has(cp)) {
  piece = cpToName.get(cp);
  isWord = /^[a-z][a-z0-9_^<>-]*$/i.test(piece);
} else if (CONTROL_CP_TO_SHORTCUT.has(cp)) {
  piece = CONTROL_CP_TO_SHORTCUT.get(cp);
  isWord = false;
} else {
  piece = `U+${cp.toString(16).toUpperCase()}`;
  isWord = false;
}

if (out && prevWasWord && isWord && !joinsPreviousGlyph) out += " ";
out += piece;
prevWasWord = isWord;
  }

  return out;
}

async function buildUnicodeJsonLineRuns(plan, line, lineIndex, familyToId, preset) {
  const lineRuns = Array.isArray(line?.runs) ? line.runs.filter(run => run && run.kind !== "gap") : [];

  const exportedRuns = await Promise.all(lineRuns.map(async run => {
const fontFamily = String(run?.fontFamily || "");
const cps = getUnicodeJsonExportRunCodepoints(run);
let fontId = familyToId.get(fontFamily);
if (!fontId) {
  if (fontFamily === preset.textFamily) fontId = "1";
  else if (fontFamily === preset.cartoucheFamily) fontId = "2";
  else if (fontFamily === preset.literalFamily) fontId = "3";
  else if (fontFamily === String(preset.literalCartoucheFamily || preset.textFamily || "")) fontId = "4";
  else fontId = "1";
}

const sourceKind = String(run?.sourceKind || "");
const sourceSegmentIndex = Number.isFinite(run?.sourceSegmentIndex) ? Number(run.sourceSegmentIndex) : null;
const unicode = codepointsToRawUnicodeString(cps);
const type = getUnicodeJsonRunType(run);
const input = getUnicodeJsonRunInput(run);
const cartoucheProperName = getUnicodeJsonCartoucheProperName(run);

return {
  font: fontId,
  type,
  input,
  ...(cartoucheProperName ? { cartoucheProperName } : {}),
  sourceStart: getUnicodeJsonRunSourceStart(run),
  sourceEnd: getUnicodeJsonRunSourceEnd(run),
  codepoints: formatCodepointsUPlus(cps),
  unicode,
  commonSitelenPonaCharacterNames: (clipboardRunProperty(run,"numericSemantic")?.isLiteralHead || clipboardRunProperty(run,"numericSemantic")?.isLiteralTail)
    ? clipboardSerializeRun(run) : await decodeUnicodeStringToTpShortcuts(unicode),
  __sourceKind: sourceKind,
  __sourceSegmentIndex: sourceSegmentIndex,
  __segmentSourceText: getUnicodeJsonAstSegmentSourceText(plan, lineIndex, sourceKind, sourceSegmentIndex)
};
  }));

  return await mergeConsecutiveUnicodeJsonTextRuns(exportedRuns);
}

function buildUnicodeCpToTpNameMap() {
  const out = new Map();

  // Existing renderer map: toki pona word -> UCSUR cp
  const wordToCp = (globalThis.__bridgeWordToUcsurCp && typeof globalThis.__bridgeWordToUcsurCp === "object")
    ? globalThis.__bridgeWordToUcsurCp
    : {};

  for (const [name, cp] of Object.entries(wordToCp)) {
    if (!Number.isInteger(cp)) continue;

    // Keep the first plain word mapping as the preferred readable decode.
    // This avoids odd aliases replacing the basic word.
    if (!out.has(cp) && /^[a-z][a-z0-9_^<>-]*$/i.test(name)) {
      out.set(cp, String(name));
    }
  }

  return out;
}

const UNICODE_CONTROL_CP_TO_NAME = new Map([
  [0x200D, "&"],

  [0xF1990, "["],
  [0xF1991, "]"],
  [0xF199E, ","],

  [0xF1992, "<combining cartouche extension>"],
  [0xF1993, "<start long pi>"],
  [0xF1994, "<combining long pi extension>"],

  [0xF1995, "-"],
  [0xF1996, "+"],
  [0xF1997, "("],
  [0xF1998, ")"],

  [0xF1999, "<combining long glyph extension>"],
  [0xF199A, "{"],
  [0xF199B, "}"],
]);

let __unicodeCpToTpNameMapCache = null;

function getUnicodeCpToTpNameMap() {
  if (!__unicodeCpToTpNameMapCache) {
    __unicodeCpToTpNameMapCache = buildUnicodeCpToTpNameMap();
  }
  return __unicodeCpToTpNameMapCache;
}

function decodeUnicodeStringToTpNames(unicode) {
  const s = String(unicode ?? "");
  const wordMap = getUnicodeCpToTpNameMap();

  const parts = [];
  let prevWasWord = false;

  for (const ch of Array.from(s)) {
    const cp = ch.codePointAt(0);

    let name = null;
    let isWord = false;

    if (wordMap.has(cp)) {
      name = wordMap.get(cp);
      isWord = true;
    } else if (UNICODE_CONTROL_CP_TO_NAME.has(cp)) {
      name = UNICODE_CONTROL_CP_TO_NAME.get(cp);
      isWord = false;
    } else {
      name = `U+${cp.toString(16).toUpperCase()}`;
      isWord = false;
    }

    if (parts.length && prevWasWord && isWord) {
      parts.push(" ");
    }

    parts.push(name);
    prevWasWord = isWord;
  }

  return parts.join("");
}

async function serializeRenderPlanToUnicodeJson(plan) {
  const fontMap = getUnicodeJsonFontMap();
  const familyToId = buildUnicodeJsonFontFamilyToId();
  const preset = getActiveFontPreset();
  const sourceLines = typeof plan?.ast?.normalizedInput === "string"
? String(plan.ast.normalizedInput).split(/\n/)
: [];

  const lines = Array.isArray(plan?.lines)
? await Promise.all(plan.lines.map(async (line, lineIndex) => ({
    runs: await buildUnicodeJsonLineRuns(plan, line, lineIndex, familyToId, preset)
  })))
: [];

  return {
fonts: fontMap,
lines
  };
}

async function buildLatestUnicodeJsonExportObject() {
  const { plan } = await withRequiredFonts(async (renderer) => ({
    plan: await renderer.buildRenderPlan({
      input: prepareRendererInputFromTextareaValue(),
      ...buildRendererCallConfig({ includeHalo: true })
    })
  }));
  const hasRuns = Array.isArray(plan?.lines) && plan.lines.some(line => Array.isArray(line?.runs) && line.runs.length > 0);
  if (!hasRuns) throw new Error("Nothing to export (no recognized words).");
  latestRenderPlan = plan;
  return await serializeRenderPlanToUnicodeJson(plan);
}

async function exportRenderedToUnicodeJson() {
  const payload = await buildLatestUnicodeJsonExportObject();
  const json = JSON.stringify(payload, null, 2);
  downloadTextAsFile(json, { filename: `${getExportFilenameBase()}-unicode.json` });
}

async function fetchFontBytes(url){
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch font: ${url} (${res.status})`);
  return await res.arrayBuffer();
}

async function embedPdfFonts(){
  return null;
}

const elTextIn = document.getElementById("appTextIn");
const outCanvas = document.getElementById("appOutCanvas");
const selectionHighlightCanvas = document.getElementById("appSelectionHighlightCanvas");
const selectedRenderedSelectionIds = new Set();
let renderedUnicodeSelectionAnchorId = null;
const btnRender = document.getElementById("appBtnRender");
const btnDownload = document.getElementById("appBtnDownloadPng");

const TEXT_AUDIO_SPEED_STORAGE_KEY = "tpTextToSitelenAudioSpeed";
const TEXT_AUDIO_SPEED_DEFAULT = 0.75;
const TEXT_AUDIO_OPTIONS = Object.freeze([
{
value: 0.75,
label: "Fast",
syllableGapSeconds: 0.010,
linePauseSeconds: 0.35
  },
  { value: 1.00, label: "Normal", syllableGapSeconds: 0.200, linePauseSeconds: 0.350 },
  { value: 2.25, label: "Slow", syllableGapSeconds: 0.700, linePauseSeconds: 0.800 },
  { value: 4.00, label: "Very slow", syllableGapSeconds: 1.402, linePauseSeconds: 1.250 }
]);

let textToSitelenVoicePromise = null;
let textAudioBusy = false;
let textAudioGeneration = 0;
let textAudioState = "stopped";
let textAudioSession = null;
let textWavExportBusy = false;

const audioLineHighlightCanvas = document.getElementById("appAudioLineHighlightCanvas");
const audioHighlightCanvas = document.getElementById("appAudioHighlightCanvas");
let textAudioHighlightedLineKey = null;
let textAudioHighlightedLineRectSignature = "";

function normalizeTextAudioSpeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return TEXT_AUDIO_SPEED_DEFAULT;
  const opt = TEXT_AUDIO_OPTIONS.find(item => Math.abs(item.value - n) < 0.001);
  return opt ? opt.value : TEXT_AUDIO_SPEED_DEFAULT;
}

function loadTextAudioSpeedFromStorage() {
  try {
    const raw = localStorage.getItem(TEXT_AUDIO_SPEED_STORAGE_KEY);
    return raw == null ? TEXT_AUDIO_SPEED_DEFAULT : normalizeTextAudioSpeed(raw);
  } catch {
    return TEXT_AUDIO_SPEED_DEFAULT;
  }
}

function saveTextAudioSpeedToStorage(value) {
  const v = normalizeTextAudioSpeed(value);
  try { localStorage.setItem(TEXT_AUDIO_SPEED_STORAGE_KEY, String(v)); } catch {}
  return v;
}

function getTextAudioSpeedSelects() {
  return [
    document.getElementById("appTextAudioSpeedSelMain"),
    document.getElementById("appTextAudioSpeedSelPop")
  ].filter(Boolean);
}

function selectedTextAudioOption() {
  const selectValue = getTextAudioSpeedSelects()[0]?.value;
  const speed = normalizeTextAudioSpeed(selectValue ?? loadTextAudioSpeedFromStorage());
  return TEXT_AUDIO_OPTIONS.find(item => Math.abs(item.value - speed) < 0.001) || TEXT_AUDIO_OPTIONS[0];
}

function populateTextAudioSpeedSelect(select, selectedValue) {
  if (!select) return;
  const selected = normalizeTextAudioSpeed(selectedValue);
  select.innerHTML = TEXT_AUDIO_OPTIONS.map(opt => {
    const value = opt.value.toFixed(2);
    const isSelected = Math.abs(opt.value - selected) < 0.001 ? " selected" : "";
    return `<option value="${value}"${isSelected}>${opt.label}</option>`;
  }).join("");
}

function setTextAudioSpeed(value, { persist = true } = {}) {
  const v = normalizeTextAudioSpeed(value);
  for (const sel of getTextAudioSpeedSelects()) sel.value = v.toFixed(2);
  if (persist) saveTextAudioSpeedToStorage(v);
  return v;
}

function initTextAudioControls() {
  const selected = loadTextAudioSpeedFromStorage();
  for (const sel of getTextAudioSpeedSelects()) {
    populateTextAudioSpeedSelect(sel, selected);
    sel.addEventListener("change", () => {
      resetTextToSitelenAudio({ announce: false });
      setTextAudioSpeed(sel.value);
    });
  }
  setTextAudioSpeed(selected, { persist: false });
  updateTextAudioButtons();
}

function getTextAudioToggleButtons() {
  return [
    document.getElementById("appBtnPlayTextAudioMain"),
    document.getElementById("appBtnPlayTextAudioPop")
  ].filter(Boolean);
}

function setTextAudioButtonsDisabled(disabled) {
  for (const btn of getTextAudioToggleButtons()) btn.disabled = !!disabled;
}

function updateTextAudioButtons() {
  const isPlaying = textAudioState === "playing";
  const isPaused = textAudioState === "paused";
  const isBuilding = textAudioState === "building";

  for (const btn of getTextAudioToggleButtons()) {
    btn.disabled = !!textAudioBusy;
    if (isPlaying) {
      btn.textContent = "⏸️";
      btn.title = "Pause input audio";
      btn.setAttribute("aria-label", "Pause input audio");
    } else {
      btn.textContent = "🤖🔊";
      btn.title = isPaused
        ? "Continue input audio"
        : (isBuilding ? "Preparing input audio" : "Read input audio using the current audio flags");
      btn.setAttribute(
        "aria-label",
        isPaused
          ? "Continue input audio"
          : (isBuilding ? "Preparing input audio" : "Read input audio using the current audio flags")
      );
    }
  }
}

function setTextAudioState(state) {
  textAudioState = state;
  updateTextAudioButtons();
}

async function getTextToSitelenVoice() {
  if (!textToSitelenVoicePromise) {
    textToSitelenVoicePromise = loadAudioModules().then(m => m.createTokiPonaVoice());
    textToSitelenVoicePromise.catch(() => { textToSitelenVoicePromise = null; });
  }
  return textToSitelenVoicePromise;
}


function setTextWavExportBusy(busy) {
  textWavExportBusy = !!busy;
  const btn = document.getElementById("appBtnDownloadWav");
  if (btn) {
    btn.disabled = textWavExportBusy;
    btn.setAttribute("aria-busy", textWavExportBusy ? "true" : "false");
  }
}

function concatenateTextAudioEntriesForWav(entries) {
  const usable = Array.from(entries || []).filter(entry =>
    entry && entry.samples && Number(entry.samples.length) > 0
  );
  if (!usable.length) throw new Error("No audio samples were produced.");

  const sampleRate = Math.round(Number(usable[0].sampleRate));
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error("The generated audio has an invalid sample rate.");
  }

  const chunks = [];
  let totalSamples = 0;
  for (let i = 0; i < usable.length; i++) {
    const entry = usable[i];
    const entrySampleRate = Math.round(Number(entry.sampleRate));
    if (entrySampleRate !== sampleRate) {
      throw new Error(`Cannot combine audio entries with different sample rates (${sampleRate} and ${entrySampleRate}).`);
    }

    const samples = entry.samples instanceof Float32Array
      ? entry.samples
      : Float32Array.from(entry.samples || []);
    chunks.push(samples);
    totalSamples += samples.length;

    // Match normal playback: include the entry's scheduled pause only when
    // another spoken entry follows. Do not append trailing silence.
    if (i < usable.length - 1) {
      const pauseSeconds = Math.max(0, Number(entry.pauseAfterSeconds) || 0);
      const pauseSamples = Math.max(0, Math.round(pauseSeconds * sampleRate));
      if (pauseSamples > 0) {
        chunks.push(new Float32Array(pauseSamples));
        totalSamples += pauseSamples;
      }
    }
  }

  const combined = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  return { samples: combined, sampleRate };
}

function encodeMonoPcm16Wav(samples, sampleRate) {
  const pcm = samples instanceof Float32Array
    ? samples
    : Float32Array.from(samples || []);
  const rate = Math.round(Number(sampleRate));
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid WAV sample rate.");

  const bytesPerSample = 2;
  const dataBytes = pcm.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  function writeAscii(offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  }

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);       // PCM format chunk size
  view.setUint16(20, 1, true);        // PCM
  view.setUint16(22, 1, true);        // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let byteOffset = 44;
  for (let i = 0; i < pcm.length; i++, byteOffset += 2) {
    const clamped = Math.max(-1, Math.min(1, Number(pcm[i]) || 0));
    const signed = clamped < 0
      ? Math.round(clamped * 0x8000)
      : Math.round(clamped * 0x7FFF);
    view.setInt16(byteOffset, signed, true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function downloadInputTranscriptWav() {
  if (textWavExportBusy) return;

  const raw = String(elTextIn?.value ?? "");
  if (!raw.trim()) {
    announceStatus("Nothing to export as WAV.");
    return;
  }

  setTextWavExportBusy(true);
  resetTextToSitelenAudio({ announce: false });
  announceStatus("Preparing WAV transcript…");

  try {
    const renderer = await ensureRendererReady();
    const rendererConfig = buildRendererCallConfig({ includeHalo: false });
    const option = selectedTextAudioOption();
    const voice = await getTextToSitelenVoice();

    const result = await audioModules.buildSitelenSentenceAudioBuffersFromRawText({
      rawText: raw,
      pageMap,
      renderer,
      rendererConfig,
      CartoucheApi,
      NanpaParser,
      nanpaLinjanMode: getNanpaLinjanMode(),
      mixedStyle: "short",
      relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanEnabled(),
      relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanEnabled(),
      nanpaColonParsing: getDisplayNanpaFormatEnabled(),
      nanpaColonRendering: getDisplayNanpaFormatEnabled(),
      silenceTeToAudio: getSilenceTeToAudioEnabled(),
      soundOutPhonotacticUnknownWords: getSoundOutPhonotacticUnknownWordsEnabled(),
      interpretDoubleQuotesAsTeTo: getInterpretDoubleQuotesAsTeToEnabled(),
      voice,
      renderOptions: {
        synthesis_mode: "reference_audio",
        pauseScale: option.value,
        syllableGapSeconds: option.syllableGapSeconds
      },
      linePauseSeconds: option.linePauseSeconds,
      shouldCancel: () => false
    });

    if (result?.status === "no-speech") {
      throw new Error("No readable Toki Pona text was found for the WAV transcript.");
    }
    if (result?.status === "no-samples") {
      throw new Error("No audio samples were produced for the WAV transcript.");
    }

    const entries = Array.isArray(result?.entries) ? result.entries : [];
    const combined = concatenateTextAudioEntriesForWav(entries);
    const wavBlob = encodeMonoPcm16Wav(combined.samples, combined.sampleRate);
    downloadBlobAsFile(wavBlob, `${getExportFilenameBase()}-transcript.wav`);

    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    const skippedSummary = audioModules.summarizeSkippedAudio(skipped);
    announceStatus(
      `Downloaded WAV transcript. Speed: ${option.label}.` +
      (skippedSummary ? ` Skipped: ${skippedSummary}.` : "")
    );
  } finally {
    setTextWavExportBusy(false);
  }
}

function syncTextAudioHighlightCanvasSize() {
  if (!outCanvas) return false;
  const width = Math.max(1, Number(outCanvas.width) || 1);
  const height = Math.max(1, Number(outCanvas.height) || 1);
  let resized = false;
  for (const canvas of [audioLineHighlightCanvas, audioHighlightCanvas]) {
    if (!canvas) continue;
    if (canvas.width !== width) {
      canvas.width = width;
      resized = true;
    }
    if (canvas.height !== height) {
      canvas.height = height;
      resized = true;
    }
  }
  if (resized) {
    textAudioHighlightedLineKey = null;
    textAudioHighlightedLineRectSignature = "";
  }
  return resized;
}

function clearTextAudioActiveHighlight() {
  if (!audioHighlightCanvas) return;
  syncTextAudioHighlightCanvasSize();
  const ctx = audioHighlightCanvas.getContext("2d", { alpha: true });
  ctx.clearRect(0, 0, audioHighlightCanvas.width, audioHighlightCanvas.height);
}

function clearTextAudioLineHighlight() {
  textAudioHighlightedLineKey = null;
  textAudioHighlightedLineRectSignature = "";
  if (!audioLineHighlightCanvas) return;
  syncTextAudioHighlightCanvasSize();
  const ctx = audioLineHighlightCanvas.getContext("2d", { alpha: true });
  ctx.clearRect(0, 0, audioLineHighlightCanvas.width, audioLineHighlightCanvas.height);
}

function clearTextAudioHighlight() {
  clearTextAudioActiveHighlight();
  clearTextAudioLineHighlight();
}

function isSentenceBoundaryAt(text, index) {
  const s = String(text ?? "");
  const ch = s[index];
  if (ch === "!" || ch === "?") return true;
  if (ch !== ".") return false;
  const prev = index > 0 ? s[index - 1] : "";
  const next = index + 1 < s.length ? s[index + 1] : "";
  return !( /\d/.test(prev) && /\d/.test(next) );
}

function visualSentenceBoundaryInfo(run) {
  const kind = String(run?.kind ?? "").toLowerCase();
  const sourceKind = String(run?.sourceKind ?? "").toLowerCase();
  if (
    kind === "cartouche" ||
    sourceKind === "bracket" ||
    sourceKind === "quote" ||
    run?.isQuoted ||
    run?.isUnrecognized
  ) return { count: 0, hasTail: false };

  const text = String(run?.sourceText ?? run?.encodedText ?? "");
  if (!text) return { count: 0, hasTail: true };

  let count = 0;
  let lastBoundaryEnd = -1;
  for (let i = 0; i < text.length; i++) {
    if (!isSentenceBoundaryAt(text, i)) continue;
    count += 1;
    let end = i + 1;
    while (end < text.length && ".!?".includes(text[end]) && isSentenceBoundaryAt(text, end)) end += 1;
    lastBoundaryEnd = end;
    i = end - 1;
  }
  return {
    count,
    hasTail: count === 0 || String(text.slice(lastBoundaryEnd)).trim().length > 0
  };
}

const highlightRunInkRectCache = new WeakMap();
let highlightRunMeasureCanvas = null;

function highlightFiniteNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function highlightRunElement(run) {
  return run?._element || run?.element || {};
}

function highlightRunCodepoints(run) {
  const el = highlightRunElement(run);
  const direct = Array.isArray(run?.cps) ? run.cps : el?.cps;
  if (Array.isArray(direct) && direct.length) {
    return direct.map(Number).filter(Number.isFinite);
  }
  const cp = highlightFiniteNumber(run?.cp, el?.cp);
  return cp == null ? [] : [cp];
}

function highlightRunText(run) {
  const el = highlightRunElement(run);
  const cps = highlightRunCodepoints(run);
  if (cps.length) {
    try { return String.fromCodePoint(...cps); }
    catch {}
  }
  const encoded = String(run?.encodedText ?? el?.text ?? "");
  if (encoded.length) return encoded;
  return String(run?.sourceText ?? el?.sourceText ?? "");
}

function isCartoucheHighlightRun(run) {
  const el = highlightRunElement(run);
  return String(run?.kind ?? "").toLowerCase() === "cartouche" ||
    String(el?.type ?? "").toLowerCase() === "cartouche";
}

function measuredHighlightInkRect(run) {
  if (!run || isCartoucheHighlightRun(run)) return null;
  if (highlightRunInkRectCache.has(run)) return highlightRunInkRectCache.get(run);

  const el = highlightRunElement(run);
  const text = highlightRunText(run);
  const drawX = highlightFiniteNumber(run?.drawXPx, el?.drawXPx, run?.xPx, el?.xPx);
  const baselineY = highlightFiniteNumber(run?.baselineYPx, el?.baselineYPx);
  const fontPx = Math.max(1, highlightFiniteNumber(run?.fontPx, el?.px, latestRenderPlan?.fontPx, getFontPx()) || 1);
  const fontFamily = String(run?.fontFamily ?? el?.fontFamily ?? "sans-serif");

  let rect = null;
  if (text && drawX != null && baselineY != null) {
    try {
      if (!highlightRunMeasureCanvas) highlightRunMeasureCanvas = document.createElement("canvas");
      const ctx = highlightRunMeasureCanvas.getContext("2d");
      if (ctx) {
        ctx.textBaseline = "alphabetic";
        ctx.font = `${fontPx}px "${fontFamily.replace(/"/g, "").replace(/\\/g, "")}"`;
        setTextQuality(ctx);
        const metrics = ctx.measureText(text);
        const left = highlightFiniteNumber(metrics?.actualBoundingBoxLeft, 0) || 0;
        const right = highlightFiniteNumber(metrics?.actualBoundingBoxRight, metrics?.width, 0) || 0;
        const ascent = highlightFiniteNumber(metrics?.actualBoundingBoxAscent, run?.ascentPx, el?.ascentPx, fontPx * 0.8) || 0;
        const descent = highlightFiniteNumber(metrics?.actualBoundingBoxDescent, run?.descentPx, el?.descentPx, fontPx * 0.2) || 0;
        const width = Math.max(0, left + right);
        const height = Math.max(0, ascent + descent);
        if (width > 0 && height > 0) {
          rect = {
            x: drawX - left,
            y: baselineY - ascent,
            width,
            height
          };
        }
      }
    } catch {}
  }

  highlightRunInkRectCache.set(run, rect);
  return rect;
}

function rectForRun(run) {
  if (!run) return null;
  const el = highlightRunElement(run);
  const width = Math.max(1, highlightFiniteNumber(run?.widthPx, el?.widthPx, el?.w, 1) || 1);
  const height = Math.max(1, highlightFiniteNumber(run?.heightPx, el?.heightPx, el?.h, 1) || 1);
  const y = highlightFiniteNumber(run?.yPx, el?.yPx, 0) || 0;
  const audioLayout = Array.isArray(run?.audioGlyphLayout)
    ? run.audioGlyphLayout
    : el?.audioGlyphLayout;

  // An adapted run's audioGlyphLayout is expressed relative to the renderer's
  // declared run box. Do not remeasure the canonical UCSUR sequence against a
  // legacy font: that sequence is not what the browser drew.
  if (!isCartoucheHighlightRun(run) && Array.isArray(audioLayout) && audioLayout.length) {
    const x = highlightFiniteNumber(
      run?.xPx,
      el?.xPx,
      run?.drawXPx,
      el?.drawXPx,
      0
    ) || 0;
    return { x, y, width, height };
  }

  // Cartouches are positioned by their layout box. Ordinary glyph/text runs
  // are drawn at drawXPx, which already includes the visual width of any
  // preceding literal or unknown runs on the same rendered line.
  if (isCartoucheHighlightRun(run)) {
    const x = highlightFiniteNumber(
      run?.xPx,
      el?.xPx,
      run?.drawXPx,
      el?.drawXPx,
      0
    ) || 0;
    return { x, y, width, height };
  }

  // Prefer the actual measured ink rectangle at the real drawing position.
  // Do not union this with xPx: xPx may be segment-local after a literal and
  // would stretch the active highlight back towards the wrong position.
  const inkRect = measuredHighlightInkRect(run);
  if (inkRect) return inkRect;

  const x = highlightFiniteNumber(
    run?.drawXPx,
    el?.drawXPx,
    run?.xPx,
    el?.xPx,
    0
  ) || 0;
  return { x, y, width, height };
}

function lineRectForRun(run) {
  if (!run) return null;
  const activeRect = rectForRun(run);
  if (!activeRect) return null;
  if (isCartoucheHighlightRun(run)) return activeRect;

  const el = highlightRunElement(run);
  const drawX = highlightFiniteNumber(
    run?.drawXPx,
    el?.drawXPx,
    run?.xPx,
    el?.xPx
  );
  const width = Math.max(1, highlightFiniteNumber(run?.widthPx, el?.widthPx, el?.w, activeRect.width, 1) || 1);
  const y = highlightFiniteNumber(run?.yPx, el?.yPx, activeRect.y, 0) || 0;
  const height = Math.max(1, highlightFiniteNumber(run?.heightPx, el?.heightPx, el?.h, activeRect.height, 1) || 1);

  // The active highlight follows visible ink. The line highlight must also
  // include the complete rendered advance, so it reaches the end of literals,
  // unknown text, and the final glyph instead of stopping at tight ink bounds.
  const advanceRect = drawX == null ? null : { x: drawX, y, width, height };
  return unionRects([activeRect, advanceRect]);
}

function visibleHighlightRun(run) {
  if (!run) return false;
  const el = highlightRunElement(run);
  const kind = String(run?.kind ?? el?.kind ?? el?.type ?? "").toLowerCase();
  if (kind === "gap") return false;

  const rect = rectForRun(run);
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;

  // A spacing-only text/control run has advance but no visible ink. Quoted
  // literals containing any visible character remain included in full.
  const cps = highlightRunCodepoints(run);
  const text = highlightRunText(run);
  if ((kind === "text" || String(el?.type ?? "").toLowerCase() === "text") &&
      !cps.length && !String(text).trim()) {
    return false;
  }
  return true;
}

function usableHighlightRun(run) {
  if (!visibleHighlightRun(run)) return false;
  const el = highlightRunElement(run);
  const kind = String(run?.kind ?? el?.kind ?? el?.type ?? "").toLowerCase();
  const sourceKind = String(run?.sourceKind ?? el?.sourceKind ?? "").toLowerCase();
  if (
    kind === "image" ||
    sourceKind === "quote" ||
    run?.isQuoted ||
    el?.isQuoted
  ) return false;
  return true;
}

function sentenceRectFromRuns(line, runs) {
  const visible = (runs || []).filter(visibleHighlightRun);
  const rect = unionRects(visible.map(lineRectForRun));
  if (!rect) return null;
  const lineY = highlightFiniteNumber(line?.yPx, rect.y);
  const lineHeight = highlightFiniteNumber(line?.heightPx, rect.height);
  const y = lineY == null ? rect.y : lineY;
  const height = Math.max(1, lineHeight == null ? rect.height : lineHeight);
  return { x: rect.x, y, width: rect.width, height };
}

function buildVisualSentenceHighlightMap(plan) {
  const map = new Map();
  const lines = Array.isArray(plan?.lines) ? plan.lines : [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const runs = Array.isArray(line?.runs) ? line.runs : [];
    let sentenceIndexInLine = 0;
    let currentRuns = [];

    const flush = () => {
      const rect = sentenceRectFromRuns(line, currentRuns);
      if (rect) map.set(`${lineIndex}:${sentenceIndexInLine}`, rect);
      currentRuns = [];
    };

    for (const run of runs) {
      if (visibleHighlightRun(run)) currentRuns.push(run);
      const info = visualSentenceBoundaryInfo(run);
      for (let boundaryIndex = 0; boundaryIndex < info.count; boundaryIndex++) {
        flush();
        sentenceIndexInLine += 1;
        if (boundaryIndex < info.count - 1 || info.hasTail) {
          if (visibleHighlightRun(run)) currentRuns = [run];
        }
      }
    }

    if (currentRuns.length) flush();
  }

  return map;
}

function fallbackHighlightRectForLine(plan, lineIndex) {
  const line = plan?.lines?.[lineIndex];
  if (!line) return null;
  const visibleRuns = Array.isArray(line.runs) ? line.runs.filter(visibleHighlightRun) : [];
  const visibleRect = sentenceRectFromRuns(line, visibleRuns);

  const lineWidth = Number(line.widthPx);
  const lineHeight = Number(line.heightPx);
  const declaredLineRect = Number.isFinite(lineWidth) && lineWidth > 0 &&
    Number.isFinite(lineHeight) && lineHeight > 0
    ? {
        x: Number(line.xPx ?? visibleRect?.x ?? 0),
        y: Number(line.yPx ?? visibleRect?.y ?? 0),
        width: lineWidth,
        height: lineHeight
      }
    : null;

  // Use both the renderer's complete line box and the actual visible-run
  // extents. This keeps literal runs in the whole-line highlight and also
  // preserves any glyph ink or cartouche edge outside the nominal line box.
  return unionRects([declaredLineRect, visibleRect]);
}

function audioLookupRunKeys(run, fallbackRunIndex, lineIndex) {
  const runIndex = Number.isFinite(Number(run?.runIndex))
    ? Number(run.runIndex)
    : Number(fallbackRunIndex);
  const keys = [];
  if (run?.id != null) keys.push(String(run.id));
  if (Number.isFinite(runIndex)) {
    keys.push(`L${lineIndex}R${runIndex}`);
    keys.push(`${lineIndex}:${runIndex}`);
  }
  return [...new Set(keys)];
}

function buildAudioRunLookup(plan) {
  const lookup = new Map();
  const lines = Array.isArray(plan?.lines) ? plan.lines : [];
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const runs = Array.isArray(lines[lineIndex]?.runs) ? lines[lineIndex].runs : [];
    for (let runIndex = 0; runIndex < runs.length; runIndex++) {
      const run = runs[runIndex];
      for (const key of audioLookupRunKeys(run, runIndex, lineIndex)) lookup.set(key, run);
    }
  }
  return lookup;
}

function normalizeHighlightSpeechText(value) {
  return String(value ?? "")
    .replace(/'/g, "")
    .replace(/[^A-Za-z]/g, "")
    .toLowerCase();
}

function cloneHighlightVisualTargets(targets) {
  return Array.isArray(targets)
    ? targets.map(target => ({
        ...target,
        componentIndices: Array.isArray(target?.componentIndices)
          ? target.componentIndices.slice()
          : []
      }))
    : [];
}

function visualSpeechUnitsForHighlight(plan, rawText) {
  const extracted = audioModules.extractSpeechSegmentsFromRenderPlan(plan, {
    sourceInput: rawText,
    rawInput: rawText,
    NanpaParser,
    nanpaParser: NanpaParser,
    nanpaLinjanMode: getNanpaLinjanMode(),
    mixedStyle: "short",
    relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanEnabled(),
    relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanEnabled(),
    nanpaColonParsing: getDisplayNanpaFormatEnabled(),
    nanpaColonRendering: getDisplayNanpaFormatEnabled(),
    silenceTeToAudio: getSilenceTeToAudioEnabled(),
    soundOutPhonotacticUnknownWords: getSoundOutPhonotacticUnknownWordsEnabled(),
    interpretDoubleQuotesAsTeTo: getInterpretDoubleQuotesAsTeToEnabled()
  });

  const out = [];
  const segments = Array.from(extracted?.segments || []);
  for (let sourceSegmentIndex = 0; sourceSegmentIndex < segments.length; sourceSegmentIndex++) {
    const segment = segments[sourceSegmentIndex];
    const units = Array.from(segment?.speechUnits || []);
    for (let segmentSpeechUnitIndex = 0; segmentSpeechUnitIndex < units.length; segmentSpeechUnitIndex++) {
      const unit = units[segmentSpeechUnitIndex];
      out.push({
        text: unit?.text ?? unit?.timingText ?? "",
        kind: String(unit?.kind ?? ""),
        sourceSegmentIndex,
        segmentSpeechUnitIndex,
        lineIndex: Number(segment?.lineIndex),
        sentenceIndexInLine: Number(segment?.sentenceIndexInLine),
        visualTargets: cloneHighlightVisualTargets(unit?.visualTargets)
      });
    }
  }
  return out;
}

function isSpokenAudioHighlightEntry(entry) {
  return entry?.speechUnitKind !== "audio-gap" &&
    entry?.speechUnitKind !== "terminal-pause" &&
    !!normalizeHighlightSpeechText(entry?.speechUnitText ?? entry?.text ?? "");
}

function audioHighlightSentenceKey(value) {
  const lineIndex = Number(value?.lineIndex);
  const sentenceIndexInLine = Number(value?.sentenceIndexInLine);
  return Number.isFinite(lineIndex) && Number.isFinite(sentenceIndexInLine)
    ? `${lineIndex}:${sentenceIndexInLine}`
    : null;
}

function bindAudioEntryToVisualUnit(entry, visualUnit, mode) {
  return {
    ...entry,
    lineIndex: Number.isFinite(visualUnit?.lineIndex)
      ? visualUnit.lineIndex
      : entry?.lineIndex,
    sentenceIndexInLine: Number.isFinite(visualUnit?.sentenceIndexInLine)
      ? visualUnit.sentenceIndexInLine
      : entry?.sentenceIndexInLine,
    sourceSegmentIndex: Number.isFinite(visualUnit?.sourceSegmentIndex)
      ? visualUnit.sourceSegmentIndex
      : entry?.sourceSegmentIndex,
    segmentSpeechUnitIndex: Number.isFinite(visualUnit?.segmentSpeechUnitIndex)
      ? visualUnit.segmentSpeechUnitIndex
      : entry?.segmentSpeechUnitIndex,
    visualTargets: cloneHighlightVisualTargets(visualUnit?.visualTargets),
    visualBindingResolved: true,
    visualBindingMode: mode
  };
}

function bindAudioEntriesToVisualSpeechUnits(entries, plan, rawText) {
  const visualUnits = visualSpeechUnitsForHighlight(plan, rawText);
  const rebound = Array.from(entries || []).map(entry => ({ ...entry }));
  const claimedVisualUnits = new Set();
  const boundAudioEntries = new Set();

  const bind = (entryIndex, visualIndex, mode) => {
    if (!Number.isInteger(entryIndex) || !Number.isInteger(visualIndex)) return false;
    if (entryIndex < 0 || entryIndex >= rebound.length) return false;
    if (visualIndex < 0 || visualIndex >= visualUnits.length) return false;
    if (claimedVisualUnits.has(visualIndex)) return false;
    rebound[entryIndex] = bindAudioEntryToVisualUnit(rebound[entryIndex], visualUnits[visualIndex], mode);
    claimedVisualUnits.add(visualIndex);
    boundAudioEntries.add(entryIndex);
    return true;
  };

  // First bind sentence-by-sentence. When both independently built render plans
  // expose the same number of spoken units for a visible sentence, ordinal
  // position is authoritative. This avoids relying on rewritten/synthesized text
  // such as numeric proper names or DB-expanded cartouches.
  const visualBySentence = new Map();
  for (let visualIndex = 0; visualIndex < visualUnits.length; visualIndex++) {
    const key = audioHighlightSentenceKey(visualUnits[visualIndex]);
    if (key == null) continue;
    if (!visualBySentence.has(key)) visualBySentence.set(key, []);
    visualBySentence.get(key).push(visualIndex);
  }

  const audioBySentence = new Map();
  for (let entryIndex = 0; entryIndex < rebound.length; entryIndex++) {
    const entry = rebound[entryIndex];
    if (!isSpokenAudioHighlightEntry(entry)) continue;
    const key = audioHighlightSentenceKey(entry);
    if (key == null) continue;
    if (!audioBySentence.has(key)) audioBySentence.set(key, []);
    audioBySentence.get(key).push(entryIndex);
  }

  for (const [key, entryIndices] of audioBySentence.entries()) {
    const visualIndices = visualBySentence.get(key) || [];
    if (!entryIndices.length || entryIndices.length !== visualIndices.length) continue;
    for (let index = 0; index < entryIndices.length; index++) {
      bind(entryIndices[index], visualIndices[index], "sentence-ordinal");
    }
  }

  // If sentence counts differ, use the stable segment/unit coordinates carried
  // by the audio plan. The text check prevents a shifted segment from binding to
  // a different spoken unit after preparation changed sentence structure.
  const visualByStableKey = new Map();
  for (let visualIndex = 0; visualIndex < visualUnits.length; visualIndex++) {
    if (claimedVisualUnits.has(visualIndex)) continue;
    const unit = visualUnits[visualIndex];
    const segmentIndex = Number(unit?.sourceSegmentIndex);
    const unitIndex = Number(unit?.segmentSpeechUnitIndex);
    if (!Number.isFinite(segmentIndex) || !Number.isFinite(unitIndex)) continue;
    visualByStableKey.set(`${segmentIndex}:${unitIndex}`, visualIndex);
  }

  for (let entryIndex = 0; entryIndex < rebound.length; entryIndex++) {
    if (boundAudioEntries.has(entryIndex)) continue;
    const entry = rebound[entryIndex];
    if (!isSpokenAudioHighlightEntry(entry)) continue;
    const segmentIndex = Number(entry?.sourceSegmentIndex);
    const unitIndex = Number(entry?.segmentSpeechUnitIndex);
    if (!Number.isFinite(segmentIndex) || !Number.isFinite(unitIndex)) continue;
    const visualIndex = visualByStableKey.get(`${segmentIndex}:${unitIndex}`);
    if (!Number.isInteger(visualIndex) || claimedVisualUnits.has(visualIndex)) continue;
    const wantedText = normalizeHighlightSpeechText(entry?.speechUnitText ?? entry?.text ?? "");
    const visualText = normalizeHighlightSpeechText(visualUnits[visualIndex]?.text ?? "");
    if (wantedText && visualText && wantedText !== visualText) continue;
    bind(entryIndex, visualIndex, "segment-unit");
  }

  // Guarded legacy fallback: match only unused current-plan units, preferring
  // the same sentence and kind. Never retain a stale visualTargets array from
  // the audio-only render plan when no current-plan match can be proven.
  let globalVisualCursor = 0;
  for (let entryIndex = 0; entryIndex < rebound.length; entryIndex++) {
    if (boundAudioEntries.has(entryIndex)) continue;
    const entry = rebound[entryIndex];
    if (!isSpokenAudioHighlightEntry(entry)) continue;

    const wantedText = normalizeHighlightSpeechText(entry?.speechUnitText ?? entry?.text ?? "");
    const wantedKind = String(entry?.speechUnitKind ?? "");
    const wantedSentenceKey = audioHighlightSentenceKey(entry);
    let matchIndex = -1;

    const findMatch = ({ sameSentence, sameKind }) => {
      for (let visualIndex = globalVisualCursor; visualIndex < visualUnits.length; visualIndex++) {
        if (claimedVisualUnits.has(visualIndex)) continue;
        const candidate = visualUnits[visualIndex];
        if (sameSentence && audioHighlightSentenceKey(candidate) !== wantedSentenceKey) continue;
        if (sameKind && wantedKind && String(candidate?.kind ?? "") !== wantedKind) continue;
        if (normalizeHighlightSpeechText(candidate?.text ?? "") !== wantedText) continue;
        return visualIndex;
      }
      return -1;
    };

    matchIndex = findMatch({ sameSentence: true, sameKind: true });
    if (matchIndex < 0) matchIndex = findMatch({ sameSentence: true, sameKind: false });
    if (matchIndex < 0) matchIndex = findMatch({ sameSentence: false, sameKind: true });
    if (matchIndex < 0) matchIndex = findMatch({ sameSentence: false, sameKind: false });

    if (matchIndex >= 0) {
      bind(entryIndex, matchIndex, "guarded-text-fallback");
      globalVisualCursor = Math.max(globalVisualCursor, matchIndex + 1);
      continue;
    }

    rebound[entryIndex] = {
      ...entry,
      visualTargets: [],
      visualBindingResolved: false,
      visualBindingMode: "unresolved"
    };
  }

  return rebound;
}


function syncRenderedSelectionCanvasSize() {
  if (!selectionHighlightCanvas || !outCanvas) return;
  const width = Math.max(1, Number(outCanvas.width) || 1);
  const height = Math.max(1, Number(outCanvas.height) || 1);
  if (selectionHighlightCanvas.width !== width) selectionHighlightCanvas.width = width;
  if (selectionHighlightCanvas.height !== height) selectionHighlightCanvas.height = height;
}

function clearRenderedUnicodeSelection({ announce = false } = {}) {
  selectedRenderedSelectionIds.clear();
  renderedUnicodeSelectionAnchorId = null;
  if (selectionHighlightCanvas) {
    syncRenderedSelectionCanvasSize();
    const ctx = selectionHighlightCanvas.getContext("2d", { alpha: true });
    ctx?.clearRect(0, 0, selectionHighlightCanvas.width, selectionHighlightCanvas.height);
  }
  if (announce) announceStatus("Rendered Unicode selection cleared.");
}

function renderedUnicodeSelectionRectForRun(run) {
  if (!run) return null;
  const el = highlightRunElement(run);

  const width = Math.max(
    1,
    highlightFiniteNumber(run?.widthPx, el?.widthPx, el?.w, 1) || 1
  );
  const height = Math.max(
    1,
    highlightFiniteNumber(run?.heightPx, el?.heightPx, el?.h, 1) || 1
  );
  const y = highlightFiniteNumber(run?.yPx, el?.yPx, 0) || 0;

  // buildRenderPlan() already measured the exact text/codepoint stream that
  // was rendered. Its xPx is the left edge of the run's measured visible box.
  // drawXPx is the Canvas text origin after the font's actualBoundingBoxLeft
  // offset has been applied, so using drawXPx as the highlight origin shifts
  // narrow punctuation (especially comma/colon/middle-dot forms) sideways by
  // the glyph's left side bearing. Use xPx for the selection/hit rectangle and
  // keep drawXPx only as a compatibility fallback for older render plans.
  const x = highlightFiniteNumber(
    run?.xPx,
    el?.xPx,
    run?.drawXPx,
    el?.drawXPx,
    0
  );

  return { x: x || 0, y, width, height };
}

function drawRenderedUnicodeSelections(selections) {
  if (!selectionHighlightCanvas) return;
  syncRenderedSelectionCanvasSize();
  const ctx = selectionHighlightCanvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  ctx.clearRect(0, 0, selectionHighlightCanvas.width, selectionHighlightCanvas.height);

  for (const selection of (selections || [])) {
    if (!selection) continue;
    const runs = Array.isArray(selection.runs)
      ? selection.runs.filter(Boolean)
      : [];
    if (!runs.length) continue;

    // Keep distinct logical selections distinct. Within each logical selection,
    // draw one rectangle per rendered line (for example a grouped quoted section).
    const runsByLine = new Map();
    for (const run of runs) {
      const lineKey = Number.isFinite(Number(run?.lineIndex)) ? Number(run.lineIndex) : 0;
      if (!runsByLine.has(lineKey)) runsByLine.set(lineKey, []);
      runsByLine.get(lineKey).push(run);
    }

    for (const lineRuns of runsByLine.values()) {
      const rect = unionRects(lineRuns.map(renderedUnicodeSelectionRectForRun));
      if (!rect) continue;
      const maxFontPx = Math.max(
        8,
        ...lineRuns.map(run => Number(run?.fontPx) || Number(latestRenderPlan?.fontPx) || getFontPx())
      );
      const padding = Math.max(2, Math.round(maxFontPx * 0.055));
      const x = Math.max(0, Number(rect.x) - padding);
      const y = Math.max(0, Number(rect.y) - padding);
      const width = Math.min(selectionHighlightCanvas.width - x, Number(rect.width) + padding * 2);
      const height = Math.min(selectionHighlightCanvas.height - y, Number(rect.height) + padding * 2);
      if (width <= 0 || height <= 0) continue;

      const radius = Math.max(3, Math.min(10, Math.round(height * 0.14)));
      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, width, height, radius);
      else ctx.rect(x, y, width, height);
      ctx.fillStyle = "rgba(70, 130, 180, 0.25)";
      ctx.fill();
      ctx.strokeStyle = "rgba(17, 17, 17, 0.88)";
      ctx.lineWidth = Math.max(1, Math.round(maxFontPx * 0.025));
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawRenderedUnicodeSelection(selection) {
  drawRenderedUnicodeSelections(selection ? [selection] : []);
}
function renderedCanvasPointFromPointerEvent(event) {
  if (!outCanvas) return null;
  const bounds = outCanvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;

  const style = getComputedStyle(outCanvas);
  const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;
  const borderRight = Number.parseFloat(style.borderRightWidth) || 0;
  const borderTop = Number.parseFloat(style.borderTopWidth) || 0;
  const borderBottom = Number.parseFloat(style.borderBottomWidth) || 0;
  const displayedWidth = Math.max(1, bounds.width - borderLeft - borderRight);
  const displayedHeight = Math.max(1, bounds.height - borderTop - borderBottom);
  const localX = Number(event.clientX) - bounds.left - borderLeft;
  const localY = Number(event.clientY) - bounds.top - borderTop;

  return {
    x: Math.max(0, Math.min(outCanvas.width, localX * outCanvas.width / displayedWidth)),
    y: Math.max(0, Math.min(outCanvas.height, localY * outCanvas.height / displayedHeight))
  };
}

function isRenderedLiteralTextRun(run) {
  if (!run || String(run.kind ?? "").toLowerCase() !== "text") return false;
  return !!run.isQuoted || String(run.sourceKind ?? "").toLowerCase() === "quote";
}

function isRenderedQuotedSectionRun(run) {
  return !!run && (
    !!run.isQuoted ||
    String(run.sourceKind ?? "").toLowerCase() === "quote"
  );
}

function isRenderedInterpretedQuoteRun(run) {
  return !!run && (
    !!run.interpretedQuote ||
    String(run.sourceKind ?? "").toLowerCase() === "interpretedquote"
  );
}

function isRenderedUnknownTextRun(run) {
  return !!run && String(run.kind ?? "").toLowerCase() === "text" && !!run.isUnrecognized;
}

function isRenderedRunUnicodeCopyable(run) {
  if (!run || run.kind === "gap") return false;
  if (run.imageAlt || run?._element?.isImage) return false;

  // Text runs are selectable only when they are quoted literal text or an
  // explicitly rendered unknown token. This avoids making invisible
  // spacing-control text such as the zz/U+3000 run selectable.
  if (String(run.kind ?? "").toLowerCase() === "text" &&
      !isRenderedLiteralTextRun(run) &&
      !isRenderedUnknownTextRun(run)) {
    return false;
  }

  const cps = getUnicodeJsonRunCodepoints(run);
  return Array.isArray(cps) && cps.length > 0 && cps.every(cp => Number.isFinite(Number(cp)));
}

function getAllRenderedRuns(plan = latestRenderPlan) {
  return (plan?.lines || []).flatMap(line => (line?.runs || []).filter(Boolean));
}

function renderedRunStableId(run) {
  return String(run?.id ?? `${run?.lineIndex ?? ""}:${run?.runIndex ?? ""}`);
}

function renderedLiteralSelectionKey(run) {
  const lineIndex = Number.isFinite(Number(run?.lineIndex)) ? Number(run.lineIndex) : "";
  const segmentIndex = Number.isFinite(Number(run?.sourceSegmentIndex))
    ? Number(run.sourceSegmentIndex)
    : `${run?.sourceStart ?? ""}:${run?.sourceEnd ?? ""}`;
  return `literal:L${lineIndex}:S${segmentIndex}`;
}

function renderedLiteralRunsForRun(run) {
  const key = renderedLiteralSelectionKey(run);
  return getAllRenderedRuns().filter(candidate =>
    isRenderedQuotedSectionRun(candidate) && renderedLiteralSelectionKey(candidate) === key
  );
}

function quoteDelimiterCodepoint(run, propertyName) {
  const value = run?.[propertyName] ?? run?._element?.[propertyName];
  if (typeof value !== "string" || !value.length) return null;
  const cp = value.codePointAt(0);
  return Number.isFinite(cp) ? cp : null;
}

function renderedLiteralCodepoints(runs) {
  const ordered = Array.from(runs || []);
  const out = [];
  const first = ordered[0] || null;
  const last = ordered[ordered.length - 1] || first;
  const openCp = quoteDelimiterCodepoint(first, "quoteOpenChar");
  const closeCp = quoteDelimiterCodepoint(last, "quoteCloseChar");
  if (openCp != null) out.push(openCp);
  for (const run of ordered) {
    const cps = getRenderedUnicodeCopyRunCodepoints(run);
    if (Array.isArray(cps)) out.push(...cps);
  }
  if (closeCp != null) out.push(closeCp);
  return out;
}

function renderedInterpretedQuoteSelectionKey(run) {
  const lineIndex = Number.isFinite(Number(run?.lineIndex)) ? Number(run.lineIndex) : "";
  const segmentIndex = Number.isFinite(Number(run?.sourceSegmentIndex))
    ? Number(run.sourceSegmentIndex)
    : `${run?.sourceStart ?? ""}:${run?.sourceEnd ?? ""}`;
  return `interpreted-quote:L${lineIndex}:S${segmentIndex}`;
}

function renderedInterpretedQuoteRunsForRun(run) {
  const key = renderedInterpretedQuoteSelectionKey(run);
  return getAllRenderedRuns().filter(candidate =>
    isRenderedInterpretedQuoteRun(candidate) && renderedInterpretedQuoteSelectionKey(candidate) === key
  );
}

function renderedRunSequenceCodepoints(runs) {
  const out = [];
  for (const candidate of (runs || [])) {
    const cps = getRenderedUnicodeCopyRunCodepoints(candidate);
    if (Array.isArray(cps)) out.push(...cps);
  }
  return out;
}

/* ============================================================
   Automatic non-cartouche nasin nanpa pona selection expansion
   ============================================================ */
const NASIN_NANPA_PONA_SELECTION_WORD_BY_CP = new Map([
  [WORD_TO_UCSUR_CP.weka, "weka"],
  [WORD_TO_UCSUR_CP.ala, "ala"],
  [WORD_TO_UCSUR_CP.ale, "ale"],
  [WORD_TO_UCSUR_CP.mute, "mute"],
  [WORD_TO_UCSUR_CP.luka, "luka"],
  [WORD_TO_UCSUR_CP.tu, "tu"],
  [WORD_TO_UCSUR_CP.wan, "wan"]
]);

const NASIN_NANPA_PONA_ADDITIVE_VALUE = Object.freeze({
  mute: 20,
  luka: 5,
  tu: 2,
  wan: 1
});

function canonicalNasinNanpaPonaGroupWords(value) {
  let remaining = Number(value);
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > 99) return null;

  const words = [];
  while (remaining >= 20) { words.push("mute"); remaining -= 20; }
  while (remaining >= 5) { words.push("luka"); remaining -= 5; }
  while (remaining >= 2) { words.push("tu"); remaining -= 2; }
  if (remaining === 1) words.push("wan");
  return words;
}

function isCanonicalNasinNanpaPonaGroup(words) {
  const group = Array.from(words || []);
  if (!group.length) return false;

  let value = 0;
  for (const word of group) {
    const amount = NASIN_NANPA_PONA_ADDITIVE_VALUE[word];
    if (!Number.isFinite(amount)) return false;
    value += amount;
  }

  const canonical = canonicalNasinNanpaPonaGroupWords(value);
  return !!canonical && canonical.length === group.length &&
    canonical.every((word, index) => word === group[index]);
}

function splitNasinNanpaPonaGroups(words) {
  const groups = [[]];
  for (const word of (words || [])) {
    if (word === "ale") groups.push([]);
    else groups[groups.length - 1].push(word);
  }
  return groups;
}

function isValidNasinNanpaPonaIntegerWords(words) {
  const integerWords = Array.from(words || []);
  if (integerWords.length === 1 && integerWords[0] === "ala") return true;
  if (!integerWords.length || integerWords.includes("ala") || integerWords.includes("weka")) return false;

  const groups = splitNasinNanpaPonaGroups(integerWords);
  if (!groups.length || groups[0].length === 0) return false;

  // Empty groups after the first represent zero-valued base-100 positions.
  return groups.every(group => group.length === 0 || isCanonicalNasinNanpaPonaGroup(group));
}

function isValidNasinNanpaPonaFractionWords(words) {
  const fractionWords = Array.from(words || []);
  if (!fractionWords.length || fractionWords.includes("ala") || fractionWords.includes("weka")) return false;

  const groups = splitNasinNanpaPonaGroups(fractionWords);
  if (!groups.length || groups[groups.length - 1].length === 0) return false;

  // A leading or internal empty group retains a zero base-100 position.
  return groups.every(group => group.length === 0 || isCanonicalNasinNanpaPonaGroup(group));
}

function isValidCompleteNasinNanpaPonaWords(words) {
  let body = Array.from(words || []);
  if (!body.length) return false;

  let negative = false;
  if (body[0] === "weka") {
    negative = true;
    body = body.slice(1);
  }
  if (!body.length || body.includes("weka")) return false;

  // Complete zero is canonical only without a negative marker.
  if (body.length === 1 && body[0] === "ala") return !negative;

  if (body[0] === "ala") {
    // Zero integer part followed by the decimal-point ala.
    if (body.length < 3 || body[1] !== "ala") return false;
    return isValidNasinNanpaPonaFractionWords(body.slice(2));
  }

  const decimalIndex = body.indexOf("ala");
  if (decimalIndex < 0) return isValidNasinNanpaPonaIntegerWords(body);
  if (body.indexOf("ala", decimalIndex + 1) >= 0) return false;

  return isValidNasinNanpaPonaIntegerWords(body.slice(0, decimalIndex)) &&
    isValidNasinNanpaPonaFractionWords(body.slice(decimalIndex + 1));
}

function nasinNanpaPonaSelectionWordForRun(run) {
  // This feature deliberately excludes cartouches, long-pi runs, literal
  // text, unknown text, and every multi-codepoint run.
  if (!run || String(run.kind ?? "").toLowerCase() !== "glyph") return null;
  const cps = getUnicodeJsonRunCodepoints(run);
  if (!Array.isArray(cps) || cps.length !== 1) return null;
  return NASIN_NANPA_PONA_SELECTION_WORD_BY_CP.get(Number(cps[0])) || null;
}

function getExpandedNasinNanpaPonaSelectionForRun(run) {
  const selectedWord = nasinNanpaPonaSelectionWordForRun(run);
  if (!selectedWord || !latestRenderPlan) return null;

  const lineIndex = Number(run?.lineIndex);
  const line = (latestRenderPlan.lines || []).find(candidate => Number(candidate?.lineIndex) === lineIndex);
  const lineRuns = Array.isArray(line?.runs) ? line.runs.filter(Boolean) : [];
  const selectedIndex = lineRuns.indexOf(run);
  if (selectedIndex < 0) return null;

  let blockStart = selectedIndex;
  while (blockStart > 0 && nasinNanpaPonaSelectionWordForRun(lineRuns[blockStart - 1])) blockStart--;

  let blockEnd = selectedIndex;
  while (blockEnd + 1 < lineRuns.length && nasinNanpaPonaSelectionWordForRun(lineRuns[blockEnd + 1])) blockEnd++;

  let best = null;
  for (let start = blockStart; start <= selectedIndex; start++) {
    for (let end = selectedIndex; end <= blockEnd; end++) {
      const candidateRuns = lineRuns.slice(start, end + 1);
      const candidateWords = candidateRuns.map(nasinNanpaPonaSelectionWordForRun);
      if (!candidateWords.every(Boolean) || !isValidCompleteNasinNanpaPonaWords(candidateWords)) continue;

      const length = candidateRuns.length;
      if (!best || length > best.length ||
          (length === best.length && start === selectedIndex && best.start !== selectedIndex)) {
        best = { start, end, length, runs: candidateRuns, words: candidateWords };
      }
    }
  }

  if (!best || best.runs.length < 2) return null;

  const cps = [];
  for (const candidateRun of best.runs) {
    const canonicalRunCps = getUnicodeJsonRunCodepoints(candidateRun);
    if (!Array.isArray(canonicalRunCps) || canonicalRunCps.length !== 1) return null;

    const copyRunCps = getRenderedUnicodeCopyRunCodepoints(candidateRun);
    if (!Array.isArray(copyRunCps) || !copyRunCps.length) return null;
    cps.push(...copyRunCps);
  }

  return {
    id: `nasin-nanpa-pona:L${lineIndex}:R${renderedRunStableId(best.runs[0])}-${renderedRunStableId(best.runs[best.runs.length - 1])}`,
    type: "nasinNanpaPona",
    description: "nasin nanpa pona number",
    runs: best.runs,
    cps
  };
}

function getRenderedUnicodeSelectionForRun(run) {
  if (!isRenderedRunUnicodeCopyable(run)) return null;

  if (isRenderedQuotedSectionRun(run)) {
    const runs = renderedLiteralRunsForRun(run);
    const cps = renderedLiteralCodepoints(runs);
    if (!cps.length) return null;
    return {
      id: renderedLiteralSelectionKey(run),
      type: "literal",
      description: "quoted section",
      runs,
      cps
    };
  }

  if (isRenderedInterpretedQuoteRun(run)) {
    const runs = renderedInterpretedQuoteRunsForRun(run);
    const cps = renderedRunSequenceCodepoints(runs);
    if (!cps.length) return null;
    return {
      id: renderedInterpretedQuoteSelectionKey(run),
      type: "interpretedQuote",
      description: "te/to quotation section",
      runs,
      cps
    };
  }

  const expandedNasinNanpaPona = getExpandedNasinNanpaPonaSelectionForRun(run);
  if (expandedNasinNanpaPona) return expandedNasinNanpaPona;

  const cps = getRenderedUnicodeCopyRunCodepoints(run);
  if (!Array.isArray(cps) || !cps.length) return null;
  return {
    id: `run:${renderedRunStableId(run)}`,
    type: isRenderedUnknownTextRun(run) ? "unknown" : "run",
    description: isRenderedUnknownTextRun(run) ? "unknown text" : null,
    runs: [run],
    cps
  };
}


function renderedUnicodeSelectionLineIndex(selection) {
  const lineIndexes = (selection?.runs || [])
    .map(run => Number(run?.lineIndex))
    .filter(Number.isFinite);
  return lineIndexes.length ? Math.min(...lineIndexes) : 0;
}

function getRenderedUnicodeLogicalSelectionsInDocumentOrder() {
  if (!latestRenderPlan) return [];
  const out = [];
  const seen = new Set();

  for (const line of (latestRenderPlan.lines || [])) {
    for (const run of (line?.runs || [])) {
      if (!isRenderedRunUnicodeCopyable(run)) continue;
      const selection = getRenderedUnicodeSelectionForRun(run);
      if (!selection?.id || seen.has(selection.id)) continue;
      seen.add(selection.id);
      out.push(selection);
    }
  }
  return out;
}

function selectedRenderedUnicodeSelectionsInDocumentOrder(catalog = null) {
  const selections = Array.isArray(catalog)
    ? catalog
    : getRenderedUnicodeLogicalSelectionsInDocumentOrder();
  return selections.filter(selection => selectedRenderedSelectionIds.has(selection.id));
}

function setRenderedUnicodeSelectionRange(anchorId, targetId, catalog) {
  const selections = Array.isArray(catalog) ? catalog : [];
  const anchorIndex = selections.findIndex(selection => selection.id === anchorId);
  const targetIndex = selections.findIndex(selection => selection.id === targetId);
  if (anchorIndex < 0 || targetIndex < 0) return false;

  selectedRenderedSelectionIds.clear();
  const first = Math.min(anchorIndex, targetIndex);
  const last = Math.max(anchorIndex, targetIndex);
  for (let index = first; index <= last; index++) {
    selectedRenderedSelectionIds.add(selections[index].id);
  }
  return true;
}

function isTopLevelRenderedZzSpacingControlRun(run) {
  if (!run || run.kind === "gap") return false;

  const sourceKind = String(run?.sourceKind ?? run?._element?.sourceKind ?? "").trim().toLowerCase();
  if (sourceKind === "quote" || sourceKind === "interpretedquote" || sourceKind === "bracket") return false;

  const source = String(run?.sourceText ?? run?._element?.sourceText ?? "").trim().toLowerCase();
  const encoded = String(run?.encodedText ?? run?._element?.encodedText ?? "").trim().toLowerCase();
  if (source === "zz" || encoded === "zz") return true;

  const cps = getUnicodeJsonRunCodepoints(run);
  return Array.isArray(cps) && cps.length === 1 && Number(cps[0]) === 0x3000;
}

function renderedAstSegmentRawText(segment) {
  if (!segment || typeof segment !== "object") return null;
  const kind = String(segment.kind ?? "");
  if (kind === "text") return String(segment.value ?? "");
  if (kind === "bracket") return `[${String(segment.value ?? "")}]`;
  if (kind === "quote") {
    const open = String(segment.openQuote ?? '"');
    const close = String(segment.closeQuote ?? (open === "“" ? "”" : '"'));
    return `${open}${String(segment.value ?? "")}${close}`;
  }
  if (kind === "rawUcsur") return String(segment.value ?? "");
  return null;
}

function renderedRunAbsoluteSourceRange(run, lineIndex) {
  if (!latestRenderPlan || !run) return null;

  const astLine = latestRenderPlan?.ast?.lines?.[lineIndex];
  const lineSource = String(astLine?.sourceText ?? "");
  const children = Array.isArray(astLine?.children) ? astLine.children : null;
  if (!children || !lineSource) return null;

  const sourceKind = String(run?.sourceKind ?? run?._element?.sourceKind ?? "");
  const sourceSegmentIndex = Number(run?.sourceSegmentIndex ?? run?._element?.sourceSegmentIndex);
  const localStart = Number(run?.sourceStart ?? run?._element?.sourceStart);
  const localEnd = Number(run?.sourceEnd ?? run?._element?.sourceEnd);
  if (!Number.isInteger(sourceSegmentIndex) ||
      sourceSegmentIndex < 0 ||
      sourceSegmentIndex >= children.length ||
      !Number.isFinite(localStart) ||
      !Number.isFinite(localEnd) ||
      localEnd < localStart) {
    return null;
  }

  let cursor = 0;
  for (let index = 0; index < children.length; index++) {
    const segment = children[index];
    const rawText = renderedAstSegmentRawText(segment);
    if (rawText == null) return null;

    let rawStart = lineSource.indexOf(rawText, cursor);
    if (rawStart < 0) {
      // The AST is derived from this exact line, so cursor is the safest
      // non-destructive fallback when a transformed segment cannot be found.
      rawStart = cursor;
      if (lineSource.slice(rawStart, rawStart + rawText.length) !== rawText) return null;
    }
    const rawEnd = rawStart + rawText.length;

    if (index === sourceSegmentIndex) {
      const kind = String(segment?.kind ?? "");
      const content = String(segment?.value ?? "");
      const runKindMatchesSegment =
        sourceKind === kind ||
        (sourceKind.toLowerCase() === "interpretedquote" && kind === "quote");

      if (!runKindMatchesSegment) return null;

      let contentStart = rawStart;
      if (kind === "bracket" || kind === "quote") contentStart += 1;

      // A bracket/quote run that spans the complete content logically represents
      // the complete delimited source segment. Include the delimiters so a
      // following/preceding " zz " gap can be sliced exactly across segments.
      if ((kind === "bracket" || kind === "quote") &&
          localStart <= 0 &&
          localEnd >= content.length) {
        return { start: rawStart, end: rawEnd, lineSource };
      }

      const start = contentStart + localStart;
      const end = contentStart + localEnd;
      if (start < rawStart || end > rawEnd || end < start) return null;
      return { start, end, lineSource };
    }

    cursor = rawEnd;
  }

  return null;
}

function renderedUnicodeSpacingControlsBetweenSelections(previousSelection, selection) {
  if (!latestRenderPlan || !previousSelection || !selection) return [];

  const previousLineIndex = renderedUnicodeSelectionLineIndex(previousSelection);
  const lineIndex = renderedUnicodeSelectionLineIndex(selection);
  if (previousLineIndex !== lineIndex) return [];

  const line = (latestRenderPlan.lines || []).find(candidate => Number(candidate?.lineIndex) === Number(lineIndex));
  const lineRuns = Array.isArray(line?.runs) ? line.runs.filter(Boolean) : [];
  if (!lineRuns.length) return [];

  const previousRuns = Array.isArray(previousSelection.runs) ? previousSelection.runs : [];
  const currentRuns = Array.isArray(selection.runs) ? selection.runs : [];
  if (!previousRuns.length || !currentRuns.length) return [];

  let previousEndIndex = -1;
  for (const run of previousRuns) previousEndIndex = Math.max(previousEndIndex, lineRuns.indexOf(run));

  let currentStartIndex = lineRuns.length;
  for (const run of currentRuns) {
    const index = lineRuns.indexOf(run);
    if (index >= 0) currentStartIndex = Math.min(currentStartIndex, index);
  }

  if (previousEndIndex < 0 || currentStartIndex >= lineRuns.length || currentStartIndex <= previousEndIndex) return [];

  const spacingControlRuns = [];
  for (let index = previousEndIndex + 1; index < currentStartIndex; index++) {
    const run = lineRuns[index];
    if (isTopLevelRenderedZzSpacingControlRun(run)) spacingControlRuns.push(run);
  }
  if (!spacingControlRuns.length) return [];

  // Prefer the exact source substring between the two selected items. This
  // preserves the user's representation and only the whitespace that was
  // actually typed: "zz", " zz ", tabs around zz, or literal U+3000.
  const previousBoundaryRun = lineRuns[previousEndIndex];
  const currentBoundaryRun = lineRuns[currentStartIndex];
  // First try an absolute source-line slice. Unlike the older segment-local
  // path, this also preserves exact spaces around zz/U+3000 when the selected
  // items are separated by bracket/quote/text segment boundaries.
  const previousAbsoluteRange = renderedRunAbsoluteSourceRange(previousBoundaryRun, lineIndex);
  const currentAbsoluteRange = renderedRunAbsoluteSourceRange(currentBoundaryRun, lineIndex);
  if (previousAbsoluteRange &&
      currentAbsoluteRange &&
      previousAbsoluteRange.lineSource === currentAbsoluteRange.lineSource &&
      currentAbsoluteRange.start >= previousAbsoluteRange.end) {
    const exactSourceGap = previousAbsoluteRange.lineSource.slice(
      previousAbsoluteRange.end,
      currentAbsoluteRange.start
    );
    const withoutSpacingControls = exactSourceGap
      .replace(/zz/gi, "")
      .replace(/\u3000/g, "");
    if ((/zz/i.test(exactSourceGap) || exactSourceGap.includes("\u3000")) &&
        /^\s*$/.test(withoutSpacingControls)) {
      return stringToCodepoints(exactSourceGap);
    }
  }

  const previousSourceKind = String(previousBoundaryRun?.sourceKind ?? previousBoundaryRun?._element?.sourceKind ?? "");
  const currentSourceKind = String(currentBoundaryRun?.sourceKind ?? currentBoundaryRun?._element?.sourceKind ?? "");
  const previousSegmentIndex = Number(previousBoundaryRun?.sourceSegmentIndex ?? previousBoundaryRun?._element?.sourceSegmentIndex);
  const currentSegmentIndex = Number(currentBoundaryRun?.sourceSegmentIndex ?? currentBoundaryRun?._element?.sourceSegmentIndex);
  const previousSourceEnd = Number(previousBoundaryRun?.sourceEnd ?? previousBoundaryRun?._element?.sourceEnd);
  const currentSourceStart = Number(currentBoundaryRun?.sourceStart ?? currentBoundaryRun?._element?.sourceStart);

  if (previousSourceKind === currentSourceKind &&
      Number.isFinite(previousSegmentIndex) &&
      previousSegmentIndex === currentSegmentIndex &&
      Number.isFinite(previousSourceEnd) &&
      Number.isFinite(currentSourceStart) &&
      currentSourceStart >= previousSourceEnd) {
    const segmentSource = getUnicodeJsonAstSegmentSourceText(
      latestRenderPlan,
      lineIndex,
      previousSourceKind,
      previousSegmentIndex
    );
    if (segmentSource && currentSourceStart <= segmentSource.length) {
      const exactSourceGap = segmentSource.slice(previousSourceEnd, currentSourceStart);
      const withoutSpacingControls = exactSourceGap
        .replace(/zz/gi, "")
        .replace(/\u3000/g, "");
      if ((/zz/i.test(exactSourceGap) || exactSourceGap.includes("\u3000")) && /^\s*$/.test(withoutSpacingControls)) {
        return stringToCodepoints(exactSourceGap);
      }
    }
  }

  // Fallback for older/transformed plans without usable source-span metadata:
  // preserve the control token itself, but never invent surrounding spaces.
  const cps = [];
  for (const run of spacingControlRuns) {
    const sourceText = String(run?.sourceText ?? run?._element?.sourceText ?? "");
    const encodedText = String(run?.encodedText ?? run?._element?.encodedText ?? "");
    if (sourceText.trim().toLowerCase() === "zz") {
      cps.push(...stringToCodepoints(sourceText));
      continue;
    }
    if (encodedText.trim().toLowerCase() === "zz") {
      cps.push(...stringToCodepoints(encodedText));
      continue;
    }
    if (sourceText.includes("\u3000") && /^\s*$/.test(sourceText.replace(/\u3000/g, ""))) {
      cps.push(...stringToCodepoints(sourceText));
      continue;
    }
    if (encodedText.includes("\u3000") && /^\s*$/.test(encodedText.replace(/\u3000/g, ""))) {
      cps.push(...stringToCodepoints(encodedText));
      continue;
    }
    cps.push(0x3000);
  }
  return cps;
}

// Clipboard only: convert the displayed glyph stream to Latin ligature input.
// Do not change canonical codepoints, render plans, selection identities or JSON export.
const CLIPBOARD_WORD_BY_CP = new Map();
for (const [word, cp] of Object.entries(WORD_TO_UCSUR_CP)) {
  if (/^[a-z][a-z0-9^<>]*$/.test(word) && !CLIPBOARD_WORD_BY_CP.has(cp)) {
    CLIPBOARD_WORD_BY_CP.set(cp, word);
  }
}
for (const [cp, word] of [
  [0xF19A5, "kiki"], [0xF199C, "."], [0xF199D, ":"], [0xF199E, ","],
  [0x300C, "te"], [0x300D, "to"], [0xF19B4, "te"], [0xF19B5, "to"], [0x3000, "zz"]
]) CLIPBOARD_WORD_BY_CP.set(cp, word);
const CLIPBOARD_JOINERS = new Map([[0x200D, "&"], [0xF1995, "-"], [0xF1996, "+"]]);
const CLIPBOARD_PRIVATE_USE = /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
// Same preferred named references as renderer v306. Retain existing references
// verbatim; only encode directly entered symbols within literal delimiters.
const CLIPBOARD_LITERAL_REFERENCES = new Map([[8766,"&ac;"],[8776,"&ap;"],[8518,"&dd;"],[8519,"&ee;"],[10906,"&eg;"],[10905,"&el;"],[8807,"&gE;"],[8805,"&ge;"],[8811,"&gg;"],[8823,"&gl;"],[62,"&gt;"],[8520,"&ii;"],[8712,"&in;"],[8806,"&lE;"],[8804,"&le;"],[8822,"&lg;"],[8810,"&ll;"],[60,"&lt;"],[8723,"&mp;"],[956,"&mu;"],[8800,"&ne;"],[8715,"&ni;"],[957,"&nu;"],[8744,"&or;"],[960,"&pi;"],[177,"&pm;"],[8826,"&pr;"],[8478,"&rx;"],[8827,"&sc;"],[8472,"&wp;"],[8768,"&wr;"],[958,"&xi;"],[8517,"&DD;"],[8921,"&Gg;"],[8465,"&Im;"],[8920,"&Ll;"],[924,"&Mu;"],[925,"&Nu;"],[10836,"&Or;"],[928,"&Pi;"],[10939,"&Pr;"],[8476,"&Re;"],[10940,"&Sc;"],[926,"&Xi;"],[8767,"&acd;"],[38,"&amp;"],[8743,"&and;"],[8736,"&ang;"],[10864,"&apE;"],[8778,"&ape;"],[42,"&ast;"],[8869,"&bot;"],[8745,"&cap;"],[967,"&chi;"],[8746,"&cup;"],[176,"&deg;"],[168,"&die;"],[247,"&div;"],[10902,"&egs;"],[8467,"&ell;"],[10901,"&els;"],[331,"&eng;"],[951,"&eta;"],[240,"&eth;"],[10892,"&gEl;"],[10886,"&gap;"],[8923,"&gel;"],[10878,"&ges;"],[10898,"&glE;"],[10917,"&gla;"],[10916,"&glj;"],[8809,"&gnE;"],[10888,"&gne;"],[8660,"&iff;"],[8747,"&int;"],[10891,"&lEg;"],[10885,"&lap;"],[10923,"&lat;"],[8922,"&leg;"],[10877,"&les;"],[10897,"&lgE;"],[8808,"&lnE;"],[10887,"&lne;"],[8624,"&lsh;"],[8614,"&map;"],[8487,"&mho;"],[8739,"&mid;"],[8777,"&nap;"],[8817,"&nge;"],[8815,"&ngt;"],[8956,"&nis;"],[8816,"&nle;"],[8814,"&nlt;"],[172,"&not;"],[8832,"&npr;"],[8833,"&nsc;"],[35,"&num;"],[10689,"&ogt;"],[937,"&Omega;"],[10688,"&olt;"],[10845,"&ord;"],[10843,"&orv;"],[8741,"&par;"],[966,"&phi;"],[982,"&piv;"],[10931,"&prE;"],[10927,"&pre;"],[968,"&psi;"],[174,"&reg;"],[961,"&rho;"],[8625,"&rsh;"],[10932,"&scE;"],[10928,"&sce;"],[8764,"&sim;"],[10922,"&smt;"],[47,"&sol;"],[8834,"&sub;"],[8721,"&sum;"],[8835,"&sup;"],[964,"&tau;"],[8868,"&top;"],[165,"&yen;"],[10835,"&And;"],[8914,"&Cap;"],[8493,"&Cfr;"],[935,"&Chi;"],[8915,"&Cup;"],[8711,"&Del;"],[330,"&ENG;"],[208,"&ETH;"],[919,"&Eta;"],[94,"&Hat;"],[8460,"&Hfr;"],[8748,"&Int;"],[10988,"&Not;"],[934,"&Phi;"],[936,"&Psi;"],[929,"&Rho;"],[8912,"&Sub;"],[8913,"&Sup;"],[932,"&Tau;"],[8897,"&Vee;"],[8488,"&Zfr;"],[10844,"&andd;"],[10842,"&andv;"],[10660,"&ange;"],[120146,"&aopf;"],[8779,"&apid;"],[39,"&apos;"],[228,"&auml;"],[10989,"&bNot;"],[946,"&beta;"],[8502,"&beth;"],[120147,"&bopf;"],[8765,"&bsim;"],[92,"&bsol;"],[8226,"&bull;"],[8782,"&bump;"],[267,"&cdot;"],[162,"&cent;"],[10691,"&cirE;"],[8791,"&cire;"],[8705,"&comp;"],[8773,"&cong;"],[120148,"&copf;"],[169,"&copy;"],[10959,"&csub;"],[10960,"&csup;"],[8659,"&dArr;"],[8595,"&darr;"],[8208,"&dash;"],[8900,"&diam;"],[120149,"&dopf;"],[10742,"&dsol;"],[8785,"&eDot;"],[8790,"&ecir;"],[279,"&edot;"],[8195,"&emsp;"],[8194,"&ensp;"],[120150,"&eopf;"],[8917,"&epar;"],[949,"&epsilon;"],[8495,"&escr;"],[8770,"&esim;"],[235,"&euml;"],[8364,"&euro;"],[33,"&excl;"],[402,"&fnof;"],[120151,"&fopf;"],[8916,"&fork;"],[289,"&gdot;"],[10890,"&gnap;"],[120152,"&gopf;"],[8458,"&gscr;"],[8819,"&gsim;"],[10919,"&gtcc;"],[189,"&half;"],[8596,"&harr;"],[8463,"&hbar;"],[120153,"&hopf;"],[8887,"&imof;"],[120154,"&iopf;"],[953,"&iota;"],[239,"&iuml;"],[120155,"&jopf;"],[120156,"&kopf;"],[8656,"&lArr;"],[10216,"&lang;"],[8592,"&larr;"],[10925,"&late;"],[123,"&lcub;"],[8626,"&ldsh;"],[10889,"&lnap;"],[120157,"&lopf;"],[10731,"&lozf;"],[40,"&lpar;"],[8818,"&lsim;"],[91,"&lsqb;"],[10918,"&ltcc;"],[175,"&macr;"],[10971,"&mlcp;"],[8230,"&mldr;"],[120158,"&mopf;"],[160,"&nbsp;"],[10819,"&ncap;"],[10818,"&ncup;"],[8954,"&nisd;"],[8229,"&nldr;"],[8740,"&nmid;"],[120159,"&nopf;"],[8742,"&npar;"],[8769,"&nsim;"],[8836,"&nsub;"],[8837,"&nsup;"],[8825,"&ntgl;"],[8824,"&ntlg;"],[8859,"&oast;"],[8858,"&ocir;"],[10808,"&odiv;"],[8857,"&odot;"],[8750,"&oint;"],[10678,"&omid;"],[120160,"&oopf;"],[10679,"&opar;"],[170,"&ordf;"],[186,"&ordm;"],[10838,"&oror;"],[8500,"&oscr;"],[8856,"&osol;"],[246,"&ouml;"],[182,"&para;"],[8706,"&part;"],[981,"&phiv;"],[43,"&plus;"],[120161,"&popf;"],[10935,"&prap;"],[10933,"&prnE;"],[8719,"&prod;"],[8733,"&prop;"],[10764,"&qint;"],[120162,"&qopf;"],[34,"&quot;"],[8658,"&rArr;"],[10217,"&rang;"],[8594,"&rarr;"],[125,"&rcub;"],[8627,"&rdsh;"],[1009,"&rhov;"],[120163,"&ropf;"],[41,"&rpar;"],[93,"&rsqb;"],[10936,"&scap;"],[10934,"&scnE;"],[8901,"&sdot;"],[167,"&sect;"],[59,"&semi;"],[8771,"&sime;"],[10910,"&simg;"],[10909,"&siml;"],[10924,"&smte;"],[10692,"&solb;"],[120164,"&sopf;"],[10949,"&subE;"],[8838,"&sube;"],[185,"&sup1;"],[178,"&sup2;"],[179,"&sup3;"],[10950,"&supE;"],[8839,"&supe;"],[8749,"&tint;"],[120165,"&topf;"],[8796,"&trie;"],[8657,"&uArr;"],[8593,"&uarr;"],[120166,"&uopf;"],[965,"&upsilon;"],[252,"&uuml;"],[8661,"&vArr;"],[10984,"&vBar;"],[8597,"&varr;"],[124,"&vert;"],[120167,"&vopf;"],[120168,"&wopf;"],[8898,"&xcap;"],[8899,"&xcup;"],[8955,"&xnis;"],[120169,"&xopf;"],[120170,"&yopf;"],[255,"&yuml;"],[380,"&zdot;"],[950,"&zeta;"],[120171,"&zopf;"],[120120,"&Aopf;"],[196,"&Auml;"],[10983,"&Barv;"],[914,"&Beta;"],[120121,"&Bopf;"],[8492,"&Bscr;"],[266,"&Cdot;"],[8450,"&Copf;"],[8609,"&Darr;"],[120123,"&Dopf;"],[278,"&Edot;"],[120124,"&Eopf;"],[8496,"&Escr;"],[10867,"&Esim;"],[203,"&Euml;"],[120125,"&Fopf;"],[8497,"&Fscr;"],[288,"&Gdot;"],[120126,"&Gopf;"],[8461,"&Hopf;"],[8459,"&Hscr;"],[304,"&Idot;"],[120128,"&Iopf;"],[921,"&Iota;"],[8464,"&Iscr;"],[207,"&Iuml;"],[120129,"&Jopf;"],[120130,"&Kopf;"],[10218,"&Lang;"],[8606,"&Larr;"],[120131,"&Lopf;"],[8466,"&Lscr;"],[120132,"&Mopf;"],[8499,"&Mscr;"],[8469,"&Nopf;"],[120134,"&Oopf;"],[214,"&Ouml;"],[8473,"&Popf;"],[8474,"&Qopf;"],[10219,"&Rang;"],[8608,"&Rarr;"],[8477,"&Ropf;"],[8475,"&Rscr;"],[120138,"&Sopf;"],[8730,"&Sqrt;"],[8902,"&Star;"],[120139,"&Topf;"],[8607,"&Uarr;"],[120140,"&Uopf;"],[978,"&Upsi;"],[220,"&Uuml;"],[10987,"&Vbar;"],[8214,"&Vert;"],[120141,"&Vopf;"],[120142,"&Wopf;"],[120143,"&Xopf;"],[120144,"&Yopf;"],[376,"&Yuml;"],[379,"&Zdot;"],[918,"&Zeta;"],[8484,"&Zopf;"],[226,"&acirc;"],[180,"&acute;"],[230,"&aelig;"],[8501,"&aleph;"],[945,"&alpha;"],[257,"&amacr;"],[10815,"&amalg;"],[8735,"&angrt;"],[197,"&Aring;"],[261,"&aogon;"],[229,"&aring;"],[10769,"&awint;"],[8780,"&bcong;"],[8222,"&bdquo;"],[1014,"&bepsi;"],[8271,"&bsemi;"],[8909,"&bsime;"],[10693,"&bsolb;"],[10926,"&bumpE;"],[8783,"&bumpe;"],[8257,"&caret;"],[10829,"&ccaps;"],[265,"&ccirc;"],[10828,"&ccups;"],[184,"&cedil;"],[58,"&colon;"],[44,"&comma;"],[8629,"&crarr;"],[10961,"&csube;"],[10962,"&csupe;"],[8943,"&ctdot;"],[8926,"&cuepr;"],[8927,"&cuesc;"],[10821,"&cupor;"],[8910,"&cuvee;"],[8911,"&cuwed;"],[8753,"&cwint;"],[8867,"&dashv;"],[8650,"&ddarr;"],[948,"&delta;"],[8643,"&dharl;"],[8642,"&dharr;"],[8946,"&disin;"],[8784,"&doteq;"],[8945,"&dtdot;"],[8693,"&duarr;"],[10871,"&eDDot;"],[234,"&ecirc;"],[8786,"&efDot;"],[275,"&emacr;"],[8709,"&empty;"],[281,"&eogon;"],[10865,"&eplus;"],[1013,"&epsiv;"],[8801,"&equiv;"],[8787,"&erDot;"],[8707,"&exist;"],[64256,"&fflig;"],[64257,"&filig;"],[64258,"&fllig;"],[10969,"&forkv;"],[8260,"&frasl;"],[947,"&gamma;"],[285,"&gcirc;"],[10921,"&gescc;"],[8503,"&gimel;"],[8935,"&gnsim;"],[96,"&grave;"],[10894,"&gsime;"],[10896,"&gsiml;"],[10874,"&gtcir;"],[8919,"&gtdot;"],[8621,"&harrw;"],[293,"&hcirc;"],[8703,"&hoarr;"],[238,"&icirc;"],[161,"&iexcl;"],[8489,"&iiota;"],[307,"&ijlig;"],[299,"&imacr;"],[305,"&imath;"],[437,"&imped;"],[8734,"&infin;"],[303,"&iogon;"],[10812,"&iprod;"],[8953,"&isinE;"],[8948,"&isins;"],[309,"&jcirc;"],[567,"&jmath;"],[954,"&kappa;"],[8666,"&lAarr;"],[10641,"&langd;"],[171,"&laquo;"],[8676,"&larrb;"],[10635,"&lbrke;"],[8220,"&ldquo;"],[10920,"&lescc;"],[8637,"&lhard;"],[8636,"&lharu;"],[8647,"&llarr;"],[8934,"&lnsim;"],[10220,"&loang;"],[8701,"&loarr;"],[10214,"&lobrk;"],[10629,"&lopar;"],[8646,"&lrarr;"],[8651,"&lrhar;"],[8895,"&lrtri;"],[10893,"&lsime;"],[10895,"&lsimg;"],[8216,"&lsquo;"],[10873,"&ltcir;"],[8918,"&ltdot;"],[8884,"&ltrie;"],[8762,"&mDDot;"],[8212,"&mdash;"],[181,"&micro;"],[8722,"&minus;"],[8888,"&mumap;"],[329,"&napos;"],[8775,"&ncong;"],[8211,"&ndash;"],[8663,"&neArr;"],[8599,"&nearr;"],[8821,"&ngsim;"],[8654,"&nhArr;"],[8622,"&nharr;"],[10994,"&nhpar;"],[8653,"&nlArr;"],[8602,"&nlarr;"],[8820,"&nlsim;"],[8938,"&nltri;"],[8713,"&notin;"],[8716,"&notni;"],[8655,"&nrArr;"],[8603,"&nrarr;"],[8939,"&nrtri;"],[8772,"&nsime;"],[8840,"&nsube;"],[8841,"&nsupe;"],[8199,"&numsp;"],[8662,"&nwArr;"],[8598,"&nwarr;"],[244,"&ocirc;"],[8861,"&odash;"],[339,"&oelig;"],[10687,"&ofcir;"],[10677,"&ohbar;"],[8634,"&olarr;"],[10686,"&olcir;"],[8254,"&oline;"],[333,"&omacr;"],[969,"&omega;"],[10681,"&operp;"],[8853,"&oplus;"],[8635,"&orarr;"],[11005,"&parsl;"],[8862,"&plusb;"],[10866,"&pluse;"],[163,"&pound;"],[8828,"&prcue;"],[8242,"&prime;"],[10937,"&prnap;"],[8830,"&prsim;"],[63,"&quest;"],[8667,"&rAarr;"],[10642,"&rangd;"],[10661,"&range;"],[187,"&raquo;"],[8677,"&rarrb;"],[8605,"&rarrw;"],[8758,"&ratio;"],[10636,"&rbrke;"],[8221,"&rdquo;"],[8641,"&rhard;"],[8640,"&rharu;"],[8644,"&rlarr;"],[8652,"&rlhar;"],[10990,"&rnmid;"],[10221,"&roang;"],[8702,"&roarr;"],[10215,"&robrk;"],[10630,"&ropar;"],[8649,"&rrarr;"],[8217,"&rsquo;"],[8885,"&rtrie;"],[8218,"&sbquo;"],[8829,"&sccue;"],[349,"&scirc;"],[10938,"&scnap;"],[8831,"&scsim;"],[8865,"&sdotb;"],[10854,"&sdote;"],[8664,"&seArr;"],[8600,"&searr;"],[8726,"&setmn;"],[963,"&sigma;"],[10912,"&simgE;"],[10911,"&simlE;"],[8774,"&simne;"],[8851,"&sqcap;"],[8852,"&sqcup;"],[8847,"&sqsub;"],[8848,"&sqsup;"],[10955,"&subnE;"],[8842,"&subne;"],[10956,"&supnE;"],[8843,"&supne;"],[8665,"&swArr;"],[8601,"&swarr;"],[223,"&szlig;"],[952,"&theta;"],[254,"&thorn;"],[215,"&times;"],[8482,"&trade;"],[10701,"&trisb;"],[8812,"&twixt;"],[251,"&ucirc;"],[8645,"&udarr;"],[8639,"&uharl;"],[8638,"&uharr;"],[363,"&umacr;"],[371,"&uogon;"],[8846,"&uplus;"],[367,"&uring;"],[8944,"&utdot;"],[8648,"&uuarr;"],[10985,"&vBarv;"],[8872,"&vDash;"],[8866,"&vdash;"],[8794,"&veeeq;"],[8882,"&vltri;"],[8883,"&vrtri;"],[373,"&wcirc;"],[10752,"&xodot;"],[375,"&ycirc;"],[198,"&AElig;"],[194,"&Acirc;"],[913,"&Alpha;"],[256,"&Amacr;"],[260,"&Aogon;"],[264,"&Ccirc;"],[8759,"&Colon;"],[10799,"&Cross;"],[10980,"&Dashv;"],[916,"&Delta;"],[202,"&Ecirc;"],[274,"&Emacr;"],[280,"&Eogon;"],[10869,"&Equal;"],[915,"&Gamma;"],[284,"&Gcirc;"],[292,"&Hcirc;"],[306,"&IJlig;"],[206,"&Icirc;"],[298,"&Imacr;"],[302,"&Iogon;"],[308,"&Jcirc;"],[922,"&Kappa;"],[338,"&OElig;"],[212,"&Ocirc;"],[332,"&Omacr;"],[8243,"&Prime;"],[348,"&Scirc;"],[931,"&Sigma;"],[222,"&THORN;"],[920,"&Theta;"],[219,"&Ucirc;"],[362,"&Umacr;"],[370,"&Uogon;"],[366,"&Uring;"],[8875,"&VDash;"],[8873,"&Vdash;"],[372,"&Wcirc;"],[8896,"&Wedge;"],[374,"&Ycirc;"],[225,"&aacute;"],[259,"&abreve;"],[224,"&agrave;"],[10837,"&andand;"],[8737,"&angmsd;"],[8738,"&angsph;"],[10863,"&apacir;"],[227,"&atilde;"],[8893,"&barvee;"],[8757,"&becaus;"],[8904,"&bowtie;"],[10697,"&boxbox;"],[8245,"&bprime;"],[166,"&brvbar;"],[263,"&cacute;"],[10820,"&capand;"],[10827,"&capcap;"],[10823,"&capcup;"],[10816,"&capdot;"],[269,"&ccaron;"],[231,"&ccedil;"],[10991,"&cirmid;"],[8788,"&colone;"],[64,"&commat;"],[8728,"&compfn;"],[8720,"&coprod;"],[8471,"&copysr;"],[8630,"&cularr;"],[10822,"&cupcap;"],[10826,"&cupcup;"],[8845,"&cupdot;"],[8631,"&curarr;"],[164,"&curren;"],[8224,"&dagger;"],[8504,"&daleth;"],[271,"&dcaron;"],[8903,"&divonx;"],[36,"&dollar;"],[273,"&dstrok;"],[233,"&eacute;"],[10862,"&easter;"],[283,"&ecaron;"],[8789,"&ecolon;"],[232,"&egrave;"],[10904,"&egsdot;"],[10903,"&elsdot;"],[8196,"&emsp13;"],[8197,"&emsp14;"],[10723,"&eparsl;"],[61,"&equals;"],[8799,"&equest;"],[64259,"&ffilig;"],[64260,"&ffllig;"],[8704,"&forall;"],[188,"&frac14;"],[190,"&frac34;"],[501,"&gacute;"],[989,"&gammad;"],[287,"&gbreve;"],[10880,"&gesdot;"],[10900,"&gesles;"],[10645,"&gtlPar;"],[8202,"&hairsp;"],[8889,"&hercon;"],[8763,"&homtht;"],[8213,"&horbar;"],[295,"&hstrok;"],[8259,"&hybull;"],[237,"&iacute;"],[236,"&igrave;"],[10716,"&iinfin;"],[8453,"&incare;"],[8890,"&intcal;"],[191,"&iquest;"],[8947,"&isinsv;"],[297,"&itilde;"],[1008,"&kappav;"],[311,"&kcedil;"],[312,"&kgreen;"],[314,"&lacute;"],[955,"&lambda;"],[8617,"&larrhk;"],[8619,"&larrlp;"],[8610,"&larrtl;"],[318,"&lcaron;"],[316,"&lcedil;"],[10879,"&lesdot;"],[10899,"&lesges;"],[320,"&lmidot;"],[10797,"&loplus;"],[8727,"&lowast;"],[95,"&lowbar;"],[10643,"&lparlt;"],[8249,"&lsaquo;"],[322,"&lstrok;"],[8907,"&lthree;"],[8905,"&ltimes;"],[10646,"&ltrPar;"],[10793,"&mcomma;"],[10992,"&midcir;"],[183,"&middot;"],[8863,"&minusb;"],[8760,"&minusd;"],[8871,"&models;"],[8879,"&nVDash;"],[8878,"&nVdash;"],[324,"&nacute;"],[328,"&ncaron;"],[326,"&ncedil;"],[8802,"&nequiv;"],[8708,"&nexist;"],[8940,"&nltrie;"],[8928,"&nprcue;"],[8941,"&nrtrie;"],[8929,"&nsccue;"],[241,"&ntilde;"],[8470,"&numero;"],[8877,"&nvDash;"],[8876,"&nvdash;"],[243,"&oacute;"],[337,"&odblac;"],[10684,"&odsold;"],[242,"&ograve;"],[8854,"&ominus;"],[8886,"&origof;"],[248,"&oslash;"],[245,"&otilde;"],[8855,"&otimes;"],[10995,"&parsim;"],[37,"&percnt;"],[46,"&period;"],[8240,"&permil;"],[8724,"&plusdo;"],[10789,"&plusdu;"],[8936,"&prnsim;"],[8880,"&prurel;"],[8200,"&puncsp;"],[8279,"&qprime;"],[341,"&racute;"],[8618,"&rarrhk;"],[8620,"&rarrlp;"],[8611,"&rarrtl;"],[345,"&rcaron;"],[343,"&rcedil;"],[10798,"&roplus;"],[10644,"&rpargt;"],[8250,"&rsaquo;"],[8908,"&rthree;"],[8906,"&rtimes;"],[347,"&sacute;"],[353,"&scaron;"],[351,"&scedil;"],[8937,"&scnsim;"],[962,"&sigmaf;"],[10858,"&simdot;"],[10803,"&smashp;"],[8849,"&sqsube;"],[8850,"&sqsupe;"],[10941,"&subdot;"],[10951,"&subsim;"],[10965,"&subsub;"],[10963,"&subsup;"],[10942,"&supdot;"],[10952,"&supsim;"],[10964,"&supsub;"],[10966,"&supsup;"],[357,"&tcaron;"],[355,"&tcedil;"],[8756,"&there4;"],[977,"&thetav;"],[8201,"&thinsp;"],[8864,"&timesb;"],[10800,"&timesd;"],[10993,"&topcir;"],[8244,"&tprime;"],[359,"&tstrok;"],[250,"&uacute;"],[365,"&ubreve;"],[369,"&udblac;"],[249,"&ugrave;"],[361,"&utilde;"],[10652,"&vangrt;"],[8891,"&veebar;"],[8942,"&vellip;"],[10847,"&wedbar;"],[8793,"&wedgeq;"],[10753,"&xoplus;"],[10754,"&xotime;"],[10758,"&xsqcup;"],[10756,"&xuplus;"],[253,"&yacute;"],[378,"&zacute;"],[382,"&zcaron;"],[193,"&Aacute;"],[258,"&Abreve;"],[192,"&Agrave;"],[195,"&Atilde;"],[262,"&Cacute;"],[268,"&Ccaron;"],[199,"&Ccedil;"],[10868,"&Colone;"],[8751,"&Conint;"],[8781,"&CupCap;"],[8225,"&Dagger;"],[270,"&Dcaron;"],[272,"&Dstrok;"],[201,"&Eacute;"],[282,"&Ecaron;"],[200,"&Egrave;"],[988,"&Gammad;"],[286,"&Gbreve;"],[290,"&Gcedil;"],[294,"&Hstrok;"],[205,"&Iacute;"],[204,"&Igrave;"],[296,"&Itilde;"],[310,"&Kcedil;"],[313,"&Lacute;"],[923,"&Lambda;"],[317,"&Lcaron;"],[315,"&Lcedil;"],[319,"&Lmidot;"],[321,"&Lstrok;"],[323,"&Nacute;"],[327,"&Ncaron;"],[325,"&Ncedil;"],[209,"&Ntilde;"],[211,"&Oacute;"],[336,"&Odblac;"],[210,"&Ograve;"],[216,"&Oslash;"],[213,"&Otilde;"],[10807,"&Otimes;"],[340,"&Racute;"],[344,"&Rcaron;"],[342,"&Rcedil;"],[346,"&Sacute;"],[352,"&Scaron;"],[350,"&Scedil;"],[356,"&Tcaron;"],[354,"&Tcedil;"],[358,"&Tstrok;"],[218,"&Uacute;"],[364,"&Ubreve;"],[368,"&Udblac;"],[217,"&Ugrave;"],[360,"&Utilde;"],[10982,"&Vdashl;"],[8874,"&Vvdash;"],[221,"&Yacute;"],[377,"&Zacute;"],[381,"&Zcaron;"],[8894,"&angrtvb;"],[10672,"&bemptyv;"],[10832,"&ccupssm;"],[10674,"&cemptyv;"],[10690,"&cirscir;"],[10861,"&congdot;"],[10673,"&demptyv;"],[10662,"&dwangle;"],[10872,"&equivDD;"],[10882,"&gesdoto;"],[10876,"&gtquest;"],[8949,"&isindot;"],[10639,"&lbrksld;"],[10637,"&lbrkslu;"],[10881,"&lesdoto;"],[10804,"&lotimes;"],[10875,"&ltquest;"],[10794,"&minusdu;"],[8951,"&notinvb;"],[8950,"&notinvc;"],[8958,"&notnivb;"],[8957,"&notnivc;"],[10772,"&npolint;"],[8930,"&nsqsube;"],[8931,"&nsqsupe;"],[10718,"&nvinfin;"],[10683,"&olcross;"],[959,"&omicron;"],[10839,"&orslope;"],[8241,"&pertenk;"],[8462,"&planckh;"],[10786,"&pluscir;"],[10790,"&plussim;"],[10791,"&plustwo;"],[10774,"&quatint;"],[10638,"&rbrksld;"],[10640,"&rbrkslu;"],[10805,"&rotimes;"],[10788,"&simplus;"],[10947,"&subedot;"],[10945,"&submult;"],[10943,"&subplus;"],[10968,"&supdsub;"],[10948,"&supedot;"],[10185,"&suphsol;"],[10967,"&suphsub;"],[10946,"&supmult;"],[10944,"&supplus;"],[10970,"&topfork;"],[10809,"&triplus;"],[10811,"&tritime;"],[10663,"&uwangle;"],[10650,"&vzigzag;"],[8669,"&zigrarr;"],[8752,"&Cconint;"],[917,"&Epsilon;"],[927,"&Omicron;"],[933,"&Upsilon;"],[10840,"&andslope;"],[10664,"&angmsdaa;"],[10665,"&angmsdab;"],[10666,"&angmsdac;"],[10667,"&angmsdad;"],[10668,"&angmsdae;"],[10669,"&angmsdaf;"],[10670,"&angmsdag;"],[10671,"&angmsdah;"],[10653,"&angrtvbd;"],[8755,"&awconint;"],[10184,"&bsolhsub;"],[10825,"&capbrcup;"],[10768,"&cirfnint;"],[10824,"&cupbrcap;"],[8754,"&cwconint;"],[10725,"&eqvparsl;"],[10765,"&fpartint;"],[10884,"&gesdotol;"],[10717,"&infintie;"],[10775,"&intlarhk;"],[10676,"&laemptyv;"],[10883,"&lesdotor;"],[8613,"&mapstoup;"],[10806,"&otimesas;"],[10787,"&plusacir;"],[10773,"&pointint;"],[10675,"&raemptyv;"],[10770,"&rppolint;"],[10702,"&rtriltri;"],[10771,"&scpolint;"],[10724,"&smeparsl;"],[10801,"&timesbar;"],[10810,"&triminus;"],[10913,"&LessLess;"],[8813,"&NotCupCap;"],[8615,"&mapstodown;"],[8612,"&mapstoleft;"],[8287,"&MediumSpace;"],[10740,"&RuleDelayed;"],[10914,"&GreaterGreater;"],[10703,"&LeftTriangleBar;"],[10704,"&RightTriangleBar;"]]);

function clipboardAssertNoPrivateUse(text) {
  const match = CLIPBOARD_PRIVATE_USE.exec(text);
  if (match) throw new Error(`No Latin ligature encoding for U+${match[0].codePointAt(0).toString(16).toUpperCase()}. Clipboard unchanged.`);
  return text;
}

function clipboardRunProperty(run, name) {
  return run?.[name] ?? run?._element?.[name];
}

function clipboardCanonicalRunCps(run) {
  const full = clipboardRunProperty(run, "canonicalFullCps");
  if (Array.isArray(full) && full.length) return full.slice();
  return getUnicodeJsonRunCodepoints(run);
}

function clipboardFontRunCps(run) {
  // Old scientific aliases are private-use encodings of Latin characters.
  // The renderer explicitly retains their original Latin sequence.
  const unaliased = clipboardRunProperty(run, "unaliasedRenderCps");
  if (Array.isArray(unaliased) && unaliased.length) return unaliased.slice();
  return getFontSpecificRenderedRunCodepoints(run);
}

function clipboardFractionForGlyph(run, canonicalIndex, renderCps) {
  const markers = clipboardRunProperty(run, "cartoucheVulgarScaleMarkers");
  const marker = Array.isArray(markers) ? markers.find(m => m.canonicalIndex === canonicalIndex)?.marker : null;
  if (UNICODE_JSON_FRACTION_CP_SET.has(marker)) return String.fromCodePoint(marker);
  const span = clipboardRunProperty(run, "canonicalToRenderSpans")?.[canonicalIndex];
  if (span && Number.isInteger(span.renderStart) && Number.isInteger(span.renderEnd)) {
    const text = codepointsToRawUnicodeString(renderCps.slice(span.renderStart, span.renderEnd));
    const match = /(¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)$/.exec(text);
    if (match) return match[1];
  }
  return "";
}

const CLIPBOARD_GLYPH_NAMES = new Set([...CLIPBOARD_WORD_BY_CP.values(), "ni02", "ni03", "ni04", "sewi02", "sewi1"]);
const CLIPBOARD_GLYPH_NAMES_LONGEST = [...CLIPBOARD_GLYPH_NAMES].filter(w=>/^[a-z]/.test(w)).sort((a,b)=>b.length-a.length);
function clipboardSeparateGlyphWords(token) {
  if (CLIPBOARD_GLYPH_NAMES.has(token)) return token;
  // Only split a complete known sequence; do not alter an unknown word or
  // the user's literal text. Longest match first, with backtracking if needed.
  const solved = new Map([[token.length, []]]);
  for (let i=token.length-1;i>=0;i--) {
    for (const word of CLIPBOARD_GLYPH_NAMES_LONGEST) {
      if (token.startsWith(word,i) && solved.has(i+word.length)) {
        solved.set(i,[word,...solved.get(i+word.length)]); break;
      }
    }
  }
  return solved.has(0) ? solved.get(0).join(" ") : token;
}

function clipboardSerializeLiteralSyntax(text) {
  // Quoted literal payload is not Toki Pona syntax. Keep ASCII spaces,
  // existing HTML entities, case and escape sequences exactly as supplied.
  // Normalise separators only outside the quoted sections.
  let out = "", quoted = false, escaped = false;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i), ch = String.fromCodePoint(cp);
    i += ch.length;
    if (escaped) { out += ch; escaped = false; continue; }
    if (quoted && ch === "\\") { out += ch; escaped = true; continue; }
    if (ch === '"' || ch === '“' || ch === '”') {
      if (!quoted && out && !/[\s[(]$/.test(out)) out += " ";
      out += '"';
      quoted = !quoted;
      if (!quoted && /^[a-z]/i.test(text.slice(i))) out += " ";
      continue;
    }
    if (quoted) {
      out += cp > 127 ? (CLIPBOARD_LITERAL_REFERENCES.get(cp) || ch) : ch;
    } else if (/\s/u.test(ch)) {
      if (out && !out.endsWith(" ")) out += " ";
    } else if (CLIPBOARD_WORD_BY_CP.has(cp) && cp > 127) {
      const word = CLIPBOARD_WORD_BY_CP.get(cp);
      if (word !== "," && out && !/[\s[(+&-]$/.test(out)) out += " ";
      out += word;
      const next = text.codePointAt(i);
      if (word !== "," && next != null && ![0xF199E,0xF1991,0x5D,0x2C].includes(next) && !UNICODE_JSON_FRACTION_CP_SET.has(next) && !/^[\s+&-]/.test(text.slice(i))) out += " ";
    } else if (/[a-z]/.test(ch)) {
      const token = ch + (/^[a-z]*(?:[0-9]{2}|[<>^])?/.exec(text.slice(i))?.[0] || "");
      i += token.length - 1;
      out += clipboardSeparateGlyphWords(token);
    } else {
      out += ch;
    }
  }
  return clipboardAssertNoPrivateUse(out);
}

function clipboardSerializeCanonicalCps(cps, run = null, renderCps = []) {
  let out = "", needSpace = false, deprecatedPi = false;
  const manualTallies = clipboardRunProperty(run, "manualTallies");
  const cartouche = cps[0] === CARTOUCHE_START_CP;
  const appendGlyph = text => {
    if (needSpace && out && !/\s$/.test(out)) out += " ";
    out += text;
    needSpace = true;
  };
  for (let i = 0; i < cps.length; i++) {
    const cp = Number(cps[i]);
    if (cp === 0xF1993) { appendGlyph("pi"); out += "("; needSpace = false; deprecatedPi = true; continue; }
    if (cp === 0xF1994 || cp === 0xF1992 || cp === 0xF1999) continue;
    if (CLIPBOARD_JOINERS.has(cp)) { out += CLIPBOARD_JOINERS.get(cp); needSpace = false; continue; }
    if (cp === 0xF1990 || cp === 0xF199A) {
      if (needSpace) out += " ";
      out += cp === 0xF1990 ? "[" : "{"; needSpace = false; continue;
    }
    if (cp === 0xF1997) { out += "("; needSpace = false; continue; }
    if (cp === 0xF1991 || cp === 0xF1998 || cp === 0xF199B) {
      out += cp === 0xF1991 ? "]" : cp === 0xF1998 ? ")" : "}";
      // A reverse long glyph's closing brace attaches to the following head.
      needSpace = cp !== 0xF199B; continue;
    }
    if (cp === CARTOUCHE_TALLY_CP || (cartouche && cp === 0x2C)) { out += ","; continue; }
    if (UNICODE_JSON_FRACTION_CP_SET.has(cp)) { out += String.fromCodePoint(cp); continue; }
    if (cp === 0x22 || cp === 0x201C || cp === 0x201D) {
      // A mixed canonical sequence can contain literal text between quotes.
      // Do not interpret that text as words or punctuation.
      let j = i + 1, escaped = false;
      for (; j < cps.length; j++) {
        if (escaped) { escaped = false; continue; }
        if (cps[j] === 0x5C) { escaped = true; continue; }
        if ([0x22, 0x201C, 0x201D].includes(cps[j])) break;
      }
      if (j < cps.length) {
        appendGlyph(clipboardSerializeLiteralSyntax(codepointsToRawUnicodeString(cps.slice(i, j + 1))));
        i = j; continue;
      }
    }
    const word = CLIPBOARD_WORD_BY_CP.get(cp);
    if (word != null) {
      const marker = UNICODE_JSON_FRACTION_CP_SET.has(cps[i + 1]) ? "" : clipboardFractionForGlyph(run, i, renderCps);
      appendGlyph(word + marker);
      const tallies = cartouche ? Number(manualTallies?.[i - 1]) || 0 : 0;
      if (tallies > 0) out += ",".repeat(Math.min(8, tallies));
      continue;
    }
    const ch = String.fromCodePoint(cp);
    clipboardAssertNoPrivateUse(ch);
    if (/\s/u.test(ch)) { if (out && !out.endsWith(" ")) out += " "; needSpace = false; }
    else appendGlyph(ch);
  }
  if (deprecatedPi) out += ")";
  return clipboardAssertNoPrivateUse(out);
}

function clipboardSerializeRun(run) {
  const canonical = clipboardCanonicalRunCps(run);
  const renderCps = clipboardFontRunCps(run);
  const renderText = codepointsToRawUnicodeString(renderCps);
  const isMixed = !!clipboardRunProperty(run, "isMixedCartouche");
  const isHtmlQuote = !!clipboardRunProperty(run, "htmlQuotedLiteralsApplied");
  const role = String(clipboardRunProperty(run, "fontRole") || "").toLowerCase();
  const isLiteralCartouche = !!clipboardRunProperty(run, "isLiteralCartouche") || role === "literalcartouche";
  const isContainer = isMixed || canonical.some(cp => [0xF1990,0xF1993,0xF1997,0xF199A].includes(cp));

  // Mixed cartouches already have a Latin font-facing stream with correct
  // abbreviation, fractional suffixes and named references. Use it in both
  // modes; canonical numeric glyphs omit the scaling information.
  if ((isMixed || isHtmlQuote) && renderText && !CLIPBOARD_PRIVATE_USE.test(renderText)) {
    return clipboardSerializeLiteralSyntax(renderText);
  }
  if (isMixed && renderText && renderText.startsWith("[")) {
    return clipboardSerializeLiteralSyntax(renderText);
  }
  if (isLiteralCartouche) {
    const inner = canonical.filter(cp => ![0xF1990,0xF1991,0xF1992].includes(cp));
    const text = codepointsToRawUnicodeString(inner).replace(/\\/g,"\\\\").replace(/"/g,'\\"');
    return clipboardSerializeLiteralSyntax('["' + text + '"]');
  }
  if (isRenderedQuotedSectionRun(run) || isRenderedUnknownTextRun(run)) {
    return clipboardAssertNoPrivateUse(codepointsToRawUnicodeString(canonical));
  }
  // Font-specific non-standard Latin encodings for containers (legacy
  // underscore, plus-prefixed long pi etc.) are intentional. Keep them.
  // Outside containers use the standard glyph name regardless of the option.
  if (getCopyFontSpecificCodesEnabled() && isContainer && renderText && !CLIPBOARD_PRIVATE_USE.test(renderText) &&
      !canonical.includes(0x3000) &&
      !(Array.isArray(clipboardRunProperty(run,"manualTallies")) && clipboardRunProperty(run,"manualTallies").some(n=>n>0))) {
    // Normal cartouche/long-pi sequences can be reconstructed from their
    // glyphs with explicit word boundaries. Preserve unusual adapter syntax.
    const standard = clipboardSerializeCanonicalCps(canonical, run, renderCps);
    if (renderText.replace(/\s/g, "") !== standard.replace(/\s/g, "")) return clipboardAssertNoPrivateUse(renderText);
    return standard;
  }
  return clipboardSerializeCanonicalCps(canonical, run, renderCps);
}

function clipboardSpacingText(cps) {
  // U+3000 is a visual spacing control, not a word separator. Encode as zz.
  const text = codepointsToRawUnicodeString(cps).replace(/\u3000/g, "zz");
  const controls = text.match(/zz/gi) || [];
  return controls.length ? " " + controls.map(() => "zz").join(" ") + " " : " ";
}

function renderedUnicodeSelectionClipboardText(selection) {
  if (!selection || !Array.isArray(selection.cps) || !selection.cps.length) return "";
  const runs = Array.isArray(selection.runs) ? selection.runs.filter(Boolean) : [];
  if (selection.type === "literal") {
    // A native HTML quote run already contains its delimiters. Avoid adding
    // a duplicate pair from renderedLiteralCodepoints(). Other literal
    // sections retain the exact existing selection, including whitespace.
    if (runs.length && runs.every(run => clipboardRunProperty(run,"htmlQuotedLiteralsApplied"))) {
      return runs.map(clipboardSerializeRun).join("");
    }
    return clipboardAssertNoPrivateUse(codepointsToRawUnicodeString(selection.cps));
  }
  if (selection.type === "unknown") return clipboardAssertNoPrivateUse(codepointsToRawUnicodeString(selection.cps));
  if (!runs.length) return clipboardSerializeCanonicalCps(selection.cps);
  let out = "", previous = null;
  for (const run of runs) {
    const text = clipboardSerializeRun(run);
    if (!text) continue;
    const current = { type: "run", runs: [run], cps: getRenderedUnicodeCopyRunCodepoints(run) };
    if (previous) {
      const spacing = renderedUnicodeSpacingControlsBetweenSelections(previous, current);
      out += spacing.length ? clipboardSpacingText(spacing) : " ";
    }
    out += text;
    previous = current;
  }
  return out;
}

function buildRenderedUnicodeSelectionClipboardText(selections) {
  const ordered = Array.from(selections || []).filter(selection =>
    selection && Array.isArray(selection.cps) && selection.cps.length
  );
  let previousSelection = null, previousLineIndex = null, out = "";
  for (const selection of ordered) {
    const text = renderedUnicodeSelectionClipboardText(selection);
    if (!text) continue;
    const lineIndex = renderedUnicodeSelectionLineIndex(selection);
    if (previousLineIndex != null && lineIndex !== previousLineIndex) {
      out += "\n".repeat(Math.max(1, Math.round(Number(lineIndex) - Number(previousLineIndex))));
    } else if (previousSelection) {
      const spacing = renderedUnicodeSpacingControlsBetweenSelections(previousSelection, selection);
      out += spacing.length ? clipboardSpacingText(spacing) : " ";
    }
    out += text;
    previousSelection = selection;
    previousLineIndex = lineIndex;
  }
  return clipboardAssertNoPrivateUse(out);
}

// Passive view of the committed canvas. Never use an independently built export
// plan, never cancel a render, and never cache a Latin transcript while hidden.
const RENDERED_LATIN_PANEL_STORAGE_KEY = "tpRenderedLatinPanelCollapsed";
let renderedLatinPreview = null; // actual canvas elements, not serialized text
let renderedLatinRevision = 0; // panel-only generation; never controls rendering

function renderedLatinPanelIsOpen() {
  const content = document.getElementById("appRenderedLatinContent");
  return !!content && !content.hidden;
}

function setRenderedLatinOutput(text, status = "") {
  const area = document.getElementById("appRenderedLatinText");
  const value = renderedLatinPanelIsOpen() ? String(text ?? "") : "";
  if (area) area.value = value;
  for (const id of ["appBtnCopyRenderedLatin", "appBtnDownloadRenderedLatin"]) {
    const button = document.getElementById(id);
    if (button) button.disabled = !value.trim();
  }
  const message = document.getElementById("appRenderedLatinStatus");
  if (message) message.textContent = renderedLatinPanelIsOpen() ? status : "";
}

function handleRenderedLatinError(error) {
  // Even an unexpected panel DOM/clipboard failure must not escape to the page.
  try { setRenderedLatinOutput("", "Unable to produce rendered Latin text."); } catch (_) {}
  try { console.warn("[rendered-latin] panel operation failed", error); } catch (_) {}
}

function safelyRunRenderedLatinPanel(task) {
  try { return task(); } catch (error) { handleRenderedLatinError(error); }
}

function setRenderedLatinPanelExpanded(expanded, { persist = true } = {}) {
  safelyRunRenderedLatinPanel(() => {
    const panel = document.getElementById("appRenderedLatinPanel");
    const toggle = document.getElementById("appRenderedLatinToggle");
    const content = document.getElementById("appRenderedLatinContent");
    const action = document.getElementById("appRenderedLatinAction");
    if (!panel || !toggle || !content) return;
    renderedLatinRevision += 1;
    content.hidden = !expanded;
    setRenderedLatinOutput("");
    toggle.setAttribute("aria-expanded", String(!!expanded));
    panel.classList.toggle("is-collapsed", !expanded);
    if (action) action.textContent = expanded ? "Hide" : "Show";
    if (persist) {
      try { localStorage.setItem(RENDERED_LATIN_PANEL_STORAGE_KEY, expanded ? "false" : "true"); } catch (_) {}
    }
    if (expanded) refreshRenderedLatinPreview();
  });
}

// Called immediately before the existing canvas is changed. If that operation
// fails, no old snapshot or transcript can survive a partial canvas update.
function clearRenderedLatinCanvasSnapshot() {
  renderedLatinPreview = null;
  renderedLatinRevision += 1;
  safelyRunRenderedLatinPanel(() => setRenderedLatinOutput(""));
}

// Called only after the existing canvas commit succeeds, in actual commit
// order (not request order). Capture even when collapsed, but do not serialize.
function commitRenderedLatinCanvasSnapshot(rendered) {
  clearRenderedLatinCanvasSnapshot();
  safelyRunRenderedLatinPanel(() => {
    if (rendered && !Array.isArray(rendered.linesElements)) throw new Error("Rendered elements are unavailable.");
    renderedLatinPreview = rendered ? { linesElements: rendered.linesElements } : null;
    if (renderedLatinPanelIsOpen()) refreshRenderedLatinPreview();
  });
}

function renderedLatinRunFromElement(el) {
  const canonical = Array.isArray(el.canonicalCps) ? el.canonicalCps :
    Array.isArray(el.cps) ? el.cps : Number.isInteger(el.cp) ? [el.cp] : [];
  const cps = el.type === "text" ? stringToCodepoints(el.text) : canonical;
  const full = el.type === "cartouche" ?
    (Array.isArray(el.canonicalFullCps) ? el.canonicalFullCps : [CARTOUCHE_START_CP, ...cps, CARTOUCHE_END_CP]) : null;
  return { ...el, kind: el.type, cps, canonicalFullCps: full,
    encodedText: el.type === "text" ? el.text : null,
    renderCps: Array.isArray(el.renderCps) ? el.renderCps : Number.isInteger(el.renderCp) ? [el.renderCp] : cps };
}

function serializeRenderedLatinPreview(rendered) {
  if (!Array.isArray(rendered?.linesElements)) throw new Error("Rendered elements are unavailable.");
  let omittedImages = 0;
  const lines = rendered.linesElements.map(elements => {
    const parts = [];
    for (const el of elements) {
      if (!el || el.type === "gap") continue;
      if (el.isImage) { omittedImages++; continue; }
      if (!["text", "glyph", "run", "cartouche"].includes(el.type)) continue;
      const run = renderedLatinRunFromElement(el);
      let text;
      if (el.type === "text") {
        // Use the actually painted literal, not the pre-transformation source.
        text = String(el.text ?? "");
        if (el.isQuoted || el.sourceKind === "quote") {
          text = '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
        } else if (isTopLevelRenderedZzSpacingControlRun(run) || /^\u3000+$/u.test(text)) {
          text = text.includes("\u3000") ? Array.from(text).map(() => "zz").join(" ") : "zz";
        }
      } else if (el.sourceKind === "nativeAsciiQuotedCartouche") {
        text = clipboardSerializeLiteralSyntax(codepointsToRawUnicodeString(run.cps));
      } else {
        // The established serializer preserves actual abbreviated cartouches,
        // fraction markers, ligatures, literal heads/tails and font codes.
        text = clipboardSerializeRun(run);
      }
      if (text) parts.push(clipboardAssertNoPrivateUse(text));
    }
    return parts.join(" ");
  });
  return { text: clipboardAssertNoPrivateUse(lines.join("\n")), omittedImages };
}

function refreshRenderedLatinPreview() {
  safelyRunRenderedLatinPanel(() => {
    renderedLatinRevision += 1;
    setRenderedLatinOutput("");
    if (!renderedLatinPanelIsOpen()) return;
    if (!renderedLatinPreview) {
      setRenderedLatinOutput("", "No rendered text available.");
      return;
    }
    const { text, omittedImages } = serializeRenderedLatinPreview(renderedLatinPreview);
    const note = omittedImages ? ` ${omittedImages} embedded image(s) omitted (no Latin text representation).` : "";
    setRenderedLatinOutput(text, (text.trim() ? "Matches the current preview." : "No Latin text in the current preview.") + note);
  });
}

function initRenderedLatinPanel() {
  safelyRunRenderedLatinPanel(() => {
    setRenderedLatinPanelExpanded(!(loadBooleanFlagFromStorage(RENDERED_LATIN_PANEL_STORAGE_KEY) ?? true), { persist: false });
    const toggle = document.getElementById("appRenderedLatinToggle");
    toggle?.addEventListener("click", () => safelyRunRenderedLatinPanel(() =>
      setRenderedLatinPanelExpanded(!renderedLatinPanelIsOpen())));
    const currentText = () => renderedLatinPanelIsOpen() && renderedLatinPreview
      ? String(document.getElementById("appRenderedLatinText")?.value ?? "") : "";
    document.getElementById("appBtnCopyRenderedLatin")?.addEventListener("click", async () => {
      const revision = renderedLatinRevision;
      try {
        const value = currentText();
        if (!value.trim()) return;
        await copyRenderedUnicodeText(value);
        if (revision === renderedLatinRevision && renderedLatinPanelIsOpen()) {
          document.getElementById("appRenderedLatinStatus").textContent = "Copied rendered Latin Toki Pona.";
        }
      } catch (error) {
        if (revision === renderedLatinRevision) handleRenderedLatinError(error);
      }
    });
    document.getElementById("appBtnDownloadRenderedLatin")?.addEventListener("click", () => safelyRunRenderedLatinPanel(() => {
      const value = currentText();
      if (!value.trim()) return;
      downloadTextAsFile(value, { filename: `${getExportFilenameBase()}-rendered-latin.txt` });
      document.getElementById("appRenderedLatinStatus").textContent = "Downloaded rendered Latin Toki Pona.";
    }));
  });
}

function renderedUnicodeSelectionLineCount(selections) {
  return new Set((selections || []).map(renderedUnicodeSelectionLineIndex)).size;
}
function renderedRunHitRect(run) {
  const rect = renderedUnicodeSelectionRectForRun(run);
  if (!rect) return null;
  const fontPx = Math.max(8, Number(run.fontPx) || Number(latestRenderPlan?.fontPx) || getFontPx());
  const padding = Math.max(5, Math.round(fontPx * 0.12));
  return {
    x: Number(rect.x) - padding,
    y: Number(rect.y) - padding,
    width: Number(rect.width) + padding * 2,
    height: Number(rect.height) + padding * 2,
    visualRect: rect
  };
}

function findRenderedUnicodeRunAtPoint(point) {
  if (!point || !latestRenderPlan) return null;
  const candidates = [];

  for (const line of (latestRenderPlan.lines || [])) {
    for (const run of (line?.runs || [])) {
      if (!isRenderedRunUnicodeCopyable(run)) continue;
      const hit = renderedRunHitRect(run);
      if (!hit) continue;
      if (
        point.x < hit.x ||
        point.x > hit.x + hit.width ||
        point.y < hit.y ||
        point.y > hit.y + hit.height
      ) continue;

      const visual = hit.visualRect;
      const centreX = Number(visual.x) + Number(visual.width) / 2;
      const centreY = Number(visual.y) + Number(visual.height) / 2;
      const distanceSquared = Math.pow(point.x - centreX, 2) + Math.pow(point.y - centreY, 2);
      candidates.push({
        run,
        distanceSquared,
        area: Math.max(1, Number(visual.width) * Number(visual.height))
      });
    }
  }

  candidates.sort((a, b) => a.distanceSquared - b.distanceSquared || a.area - b.area);
  return candidates[0]?.run || null;
}

function fallbackCopyRenderedUnicode(text) {
  const textarea = document.createElement("textarea");
  textarea.value = String(text ?? "");
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-100000px";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let copied = false;
  try { copied = document.execCommand("copy"); }
  finally { textarea.remove(); }
  if (!copied) throw new Error("The browser did not allow clipboard access.");
}

async function copyRenderedUnicodeText(text) {
  const value = String(text ?? "");
  if (!value) throw new Error("There is no Unicode text to copy.");
  if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(value);
    return;
  }
  fallbackCopyRenderedUnicode(value);
}

function renderedUnicodeSelectionDescription(run, cps, selection = null) {
  if (selection?.description) return selection.description;
  if (String(run?.kind ?? "").toLowerCase() === "cartouche") return "cartouche";
  if (cps.includes(LONG_PI_START_CP)) return "long pi";
  if (cps.length === 1) return "glyph";
  return "glyph sequence";
}

async function handleRenderedUnicodePointerUp(event) {
  if (!outCanvas || !latestRenderPlan) return;
  if (event.pointerType === "mouse" && Number(event.button) !== 0) return;

  const point = renderedCanvasPointFromPointerEvent(event);
  const run = findRenderedUnicodeRunAtPoint(point);

  if (!run) {
    if (selectedRenderedSelectionIds.size > 0 || renderedUnicodeSelectionAnchorId != null) clearRenderedUnicodeSelection({ announce: true });
    return;
  }

  const clickedSelection = getRenderedUnicodeSelectionForRun(run);
  if (!clickedSelection) return;

  const catalog = getRenderedUnicodeLogicalSelectionsInDocumentOrder();
  const selection = catalog.find(candidate => candidate.id === clickedSelection.id) || clickedSelection;
  const ctrlToggle = !!(event.ctrlKey || event.metaKey);
  const shiftRange = !!event.shiftKey && !ctrlToggle;

  if (shiftRange) {
    // Shift selects one contiguous logical range from the most recent plain-click
    // anchor. Repeated Shift-clicks therefore extend or contract the same range.
    if (!renderedUnicodeSelectionAnchorId ||
        !setRenderedUnicodeSelectionRange(renderedUnicodeSelectionAnchorId, selection.id, catalog)) {
      selectedRenderedSelectionIds.clear();
      selectedRenderedSelectionIds.add(selection.id);
      renderedUnicodeSelectionAnchorId = selection.id;
    }
  } else if (ctrlToggle) {
    // Ctrl/Command toggles exactly this logical selection and deliberately leaves
    // the Shift anchor unchanged.
    if (selectedRenderedSelectionIds.has(selection.id)) selectedRenderedSelectionIds.delete(selection.id);
    else selectedRenderedSelectionIds.add(selection.id);
  } else {
    // Preserve the previous single-selection toggle-off behavior for a second
    // ordinary click on the sole selected logical item.
    if (selectedRenderedSelectionIds.size === 1 && selectedRenderedSelectionIds.has(selection.id)) {
      clearRenderedUnicodeSelection({ announce: true });
      return;
    }
    selectedRenderedSelectionIds.clear();
    selectedRenderedSelectionIds.add(selection.id);
    renderedUnicodeSelectionAnchorId = selection.id;
  }

  const selectedSelections = selectedRenderedUnicodeSelectionsInDocumentOrder(catalog);
  drawRenderedUnicodeSelections(selectedSelections);

  if (!selectedSelections.length) {
    // A Ctrl/Command toggle can intentionally remove the final selected item.
    // Keep the Shift anchor intact, but do not replace the clipboard with empty text.
    announceStatus("Rendered Unicode selection cleared.");
    return;
  }

  const canonicalDescriptionCps = getUnicodeJsonRunCodepoints(run);
  const description = renderedUnicodeSelectionDescription(run, canonicalDescriptionCps, selection);

  try {
    const unicodeText = buildRenderedUnicodeSelectionClipboardText(selectedSelections);
    await copyRenderedUnicodeText(unicodeText);
    if (selectedSelections.length === 1) {
      announceStatus(`Copied ${description}: ${formatCodepointsUPlus(stringToCodepoints(unicodeText))}`);
    } else {
      const lineCount = renderedUnicodeSelectionLineCount(selectedSelections);
      announceStatus(`Copied ${selectedSelections.length} rendered selections${lineCount > 1 ? ` across ${lineCount} lines` : ""}.`);
    }
  } catch (error) {
    clearRenderedUnicodeSelection();
    const failureDescription = selectedSelections.length === 1 ? `selected ${description}` : "rendered selection";
    showAlertAndAnnounce(`Could not copy the ${failureDescription}: ${error?.message ?? String(error)}`);
  }
}
function wireRenderedUnicodeCopy() {
  if (!outCanvas) return;
  outCanvas.addEventListener("pointerup", handleRenderedUnicodePointerUp);
  elTextIn?.addEventListener("input", () => clearRenderedUnicodeSelection());
}

function unionRects(rects) {
  const usable = (rects || []).filter(rect =>
    rect &&
    Number.isFinite(Number(rect.x)) &&
    Number.isFinite(Number(rect.y)) &&
    Number(rect.width) > 0 &&
    Number(rect.height) > 0
  );
  if (!usable.length) return null;
  const x1 = Math.min(...usable.map(rect => Number(rect.x)));
  const y1 = Math.min(...usable.map(rect => Number(rect.y)));
  const x2 = Math.max(...usable.map(rect => Number(rect.x) + Number(rect.width)));
  const y2 = Math.max(...usable.map(rect => Number(rect.y) + Number(rect.height)));
  return { x: x1, y: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) };
}

const audioComponentRectCache = new WeakMap();
let audioComponentMeasureCanvas = null;

function audioRunCodepoints(run) {
  const direct = Array.isArray(run?.cps) ? run.cps : run?._element?.cps;
  if (Array.isArray(direct) && direct.length) return direct.map(Number).filter(Number.isFinite);
  if (Number.isFinite(Number(run?._element?.cp))) return [Number(run._element.cp)];
  return [];
}

function measuredComponentRectsForRun(run, base, cps) {
  if (!audioComponentMeasureCanvas) audioComponentMeasureCanvas = document.createElement("canvas");
  const ctx = audioComponentMeasureCanvas.getContext("2d");
  const fontPx = Math.max(1, Number(run.fontPx) || Number(latestRenderPlan?.fontPx) || getFontPx());
  const fontFamily = String(run.fontFamily || "sans-serif").replace(/"/g, "").replace(/\\/g, "");
  ctx.font = `${fontPx}px "${fontFamily}"`;
  ctx.textBaseline = "alphabetic";

  const positions = [0];
  let prefix = "";
  for (const cp of cps) {
    prefix += String.fromCodePoint(cp);
    const width = Number(ctx.measureText(prefix)?.width);
    positions.push(Number.isFinite(width) ? Math.max(0, width) : positions[positions.length - 1]);
  }
  const totalAdvance = Math.max(1, positions[positions.length - 1]);
  const minimumWidth = Math.max(2, Math.min(base.width, fontPx * 0.12));

  return cps.map((_cp, index) => {
    let x1 = base.x + (positions[index] / totalAdvance) * base.width;
    let x2 = base.x + (positions[index + 1] / totalAdvance) * base.width;
    if (!Number.isFinite(x1) || !Number.isFinite(x2)) {
      x1 = base.x + (index / cps.length) * base.width;
      x2 = base.x + ((index + 1) / cps.length) * base.width;
    }
    if (x2 < x1) [x1, x2] = [x2, x1];
    if (x2 - x1 < minimumWidth) {
      const center = (x1 + x2) / 2;
      x1 = Math.max(base.x, center - minimumWidth / 2);
      x2 = Math.min(base.x + base.width, center + minimumWidth / 2);
    }
    return { x: x1, y: base.y, width: Math.max(1, x2 - x1), height: base.height };
  });
}

function componentRectsForRun(run) {
  if (!run || !usableHighlightRun(run)) return [];
  const cached = audioComponentRectCache.get(run);
  if (cached) return cached;

  const base = rectForRun(run);
  const cps = audioRunCodepoints(run);
  if (!base || !cps.length) {
    const fallback = base ? [base] : [];
    audioComponentRectCache.set(run, fallback);
    return fallback;
  }
  if (cps.length === 1) {
    const single = [base];
    audioComponentRectCache.set(run, single);
    return single;
  }

  const audioLayout = Array.isArray(run.audioGlyphLayout)
    ? run.audioGlyphLayout
    : run?._element?.audioGlyphLayout;
  let rects = [];
  if (Array.isArray(audioLayout) && audioLayout.length === cps.length) {
    rects = audioLayout.map(item => ({
      x: base.x + Math.max(0, Number(item.x) || 0),
      y: base.y + Math.max(0, Number(item.y) || 0),
      width: Math.max(1, Number(item.width) || 1),
      height: Math.max(1, Number(item.height) || base.height)
    }));
  } else {
    rects = measuredComponentRectsForRun(run, base, cps);
  }

  audioComponentRectCache.set(run, rects);
  return rects;
}

function activeRectsForEntry(entry, runLookup) {
  const out = [];
  for (const target of (entry?.visualTargets || [])) {
    const targetLineIndex = Number(target?.lineIndex);
    const targetRunIndex = Number(target?.runIndex);
    const run =
      runLookup.get(String(target?.runId ?? "")) ||
      (Number.isFinite(targetLineIndex) && Number.isFinite(targetRunIndex)
        ? runLookup.get(`L${targetLineIndex}R${targetRunIndex}`) ||
          runLookup.get(`${targetLineIndex}:${targetRunIndex}`)
        : null);
    if (!run || !usableHighlightRun(run)) continue;
    const indices = Array.isArray(target?.componentIndices)
      ? target.componentIndices.map(Number).filter(Number.isFinite)
      : [];
    const components = componentRectsForRun(run);

    if (!indices.length || !components.length) {
      const fallback = rectForRun(run);
      if (fallback) out.push(fallback);
      continue;
    }

    const componentRects = indices
      .filter(index => index >= 0 && index < components.length)
      .map(index => components[index]);
    const merged = unionRects(componentRects);
    if (merged) out.push(merged);
    else {
      const fallback = rectForRun(run);
      if (fallback) out.push(fallback);
    }
  }
  return out;
}

function attachVisualRectsToAudioEntries(entries, plan) {
  const sentenceMap = buildVisualSentenceHighlightMap(plan);
  const runLookup = buildAudioRunLookup(plan);
  return (entries || []).map(entry => {
    const sentenceRect =
      sentenceMap.get(`${entry.lineIndex}:${entry.sentenceIndexInLine}`) ||
      fallbackHighlightRectForLine(plan, entry.lineIndex);
    const lineRect = fallbackHighlightRectForLine(plan, entry.lineIndex) || sentenceRect;
    const activeRects = activeRectsForEntry(entry, runLookup);
    const isAudioGap = entry?.speechUnitKind === "audio-gap" || entry?.speechUnitKind === "terminal-pause";
    const suppressActiveHighlight = entry?.suppressActiveHighlight === true;
    const preciseVisualTargetResolved = suppressActiveHighlight || isAudioGap || activeRects.length > 0;
    return {
      ...entry,
      visualRect: sentenceRect,
      lineVisualRect: lineRect,
      preciseVisualTargetResolved,
      activeVisualRects: suppressActiveHighlight
        ? []
        : (activeRects.length ? activeRects : (isAudioGap ? [] : (sentenceRect ? [sentenceRect] : [])))
    };
  });
}

function drawRoundedHighlightRect(ctx, rect, {
  padding,
  fillStyle,
  strokeStyle = null,
  lineWidth = 1
} = {}) {
  if (!rect) return;
  const x = Math.max(0, Number(rect.x) - padding);
  const y = Math.max(0, Number(rect.y) - padding);
  const width = Math.min(audioHighlightCanvas.width - x, Number(rect.width) + padding * 2);
  const height = Math.min(audioHighlightCanvas.height - y, Number(rect.height) + padding * 2);
  if (width <= 0 || height <= 0) return;

  const radius = Math.max(3, Math.min(10, Math.round(height * 0.14)));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, width, height, radius);
  else ctx.rect(x, y, width, height);
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function textAudioLineKeyForEntry(entry) {
  const lineIndex = Number(entry?.lineIndex);
  return Number.isFinite(lineIndex) ? String(lineIndex) : null;
}

function textAudioRectSignature(rect) {
  if (!rect) return "";
  return [rect.x, rect.y, rect.width, rect.height]
    .map(value => Number(value).toFixed(3))
    .join(":");
}

function drawTextAudioLineHighlight(entry) {
  if (!audioLineHighlightCanvas) return;
  syncTextAudioHighlightCanvasSize();

  const lineRect = entry?.lineVisualRect || entry?.visualRect;
  const lineKey = textAudioLineKeyForEntry(entry);
  const rectSignature = textAudioRectSignature(lineRect);
  if (!lineRect || lineKey == null) {
    clearTextAudioLineHighlight();
    return;
  }
  if (
    textAudioHighlightedLineKey === lineKey &&
    textAudioHighlightedLineRectSignature === rectSignature
  ) return;

  const ctx = audioLineHighlightCanvas.getContext("2d", { alpha: true });
  ctx.clearRect(0, 0, audioLineHighlightCanvas.width, audioLineHighlightCanvas.height);
  const fontPx = latestRenderPlan?.fontPx || getFontPx();
  ctx.save();
  drawRoundedHighlightRect(ctx, lineRect, {
    padding: Math.max(1, Math.round(fontPx * 0.035)),
    fillStyle: "rgba(255, 214, 10, 0.16)",
    strokeStyle: "rgba(17, 17, 17, 0.78)",
    lineWidth: Math.max(1, Math.round(fontPx * 0.018))
  });
  ctx.restore();
  textAudioHighlightedLineKey = lineKey;
  textAudioHighlightedLineRectSignature = rectSignature;
}

function drawTextAudioHighlight(entry) {
  drawTextAudioLineHighlight(entry);
  clearTextAudioActiveHighlight();
  if (!audioHighlightCanvas) return;

  const ctx = audioHighlightCanvas.getContext("2d", { alpha: true });
  const fontPx = latestRenderPlan?.fontPx || getFontPx();
  const activeRects = Array.isArray(entry?.activeVisualRects) ? entry.activeVisualRects : [];

  ctx.save();
  for (const rect of activeRects) {
    drawRoundedHighlightRect(ctx, rect, {
      padding: Math.max(2, Math.round(fontPx * 0.05)),
      fillStyle: "rgba(255, 214, 10, 0.42)",
      strokeStyle: "rgba(17, 17, 17, 0.82)",
      lineWidth: Math.max(1, Math.round(fontPx * 0.025))
    });
  }
  ctx.restore();
}

function cancelTextAudioHighlightFrame(session) {
  if (!session?.highlightFrame) return;
  cancelAnimationFrame(session.highlightFrame);
  session.highlightFrame = null;
  session.activeHighlightEntryIndex = null;
}

function cancelTextAudioSource(session) {
  cancelTextAudioHighlightFrame(session);
  if (!session?.currentSource) return;
  const source = session.currentSource;
  session.currentSource = null;
  session.currentPlaybackGroup = null;
  try { source.onended = null; } catch {}
  try { source.stop(); } catch {}
  try { source.disconnect(); } catch {}
}

function cancelTextAudioGap(session) {
  if (!session?.gapTimer) return;
  clearTimeout(session.gapTimer);
  session.gapTimer = null;
}

function resetTextToSitelenAudio({ announce = false, message = "Audio stopped." } = {}) {
  textAudioGeneration += 1;
  const session = textAudioSession;
  if (session) {
    cancelTextAudioSource(session);
    cancelTextAudioGap(session);
  }
  textAudioSession = null;
  textAudioBusy = false;
  setTextAudioState("stopped");
  clearTextAudioHighlight();

  const voicePromise = textToSitelenVoicePromise;
  if (voicePromise) {
    voicePromise
      .then(voice => audioModules.stopSitelenAudioPlayback({ voice }))
      .catch(() => {});
  }
  if (announce) announceStatus(message);
}

function completeTextAudioPlayback(generation) {
  if (generation !== textAudioGeneration) return;
  const session = textAudioSession;
  if (session) {
    cancelTextAudioSource(session);
    cancelTextAudioGap(session);
  }
  textAudioSession = null;
  setTextAudioState("stopped");
  clearTextAudioHighlight();
  announceStatus("Audio finished.");
}

function getOrCreateEntryAudioBuffer(session, entry) {
  if (entry._audioBuffer) return entry._audioBuffer;
  const ctx = session.voice.getAudioContext();
  const buffer = ctx.createBuffer(1, entry.samples.length, entry.sampleRate);
  buffer.copyToChannel(entry.samples, 0);
  entry._audioBuffer = buffer;
  return buffer;
}

function isNanpaReferencePhraseEntry(entry) {
  return !!entry?.renderedAsNanpaReferencePhrase && !!entry?.numericCartoucheRunId;
}

function collectNanpaReferencePhraseGroup(session, startIndex) {
  const entries = session?.entries || [];
  const first = entries[startIndex];
  if (!isNanpaReferencePhraseEntry(first)) return null;

  const runId = String(first.numericCartoucheRunId);
  const phrase = String(first.numericCartouchePhrase || "");
  let endIndex = startIndex;
  while (endIndex < entries.length) {
    const candidate = entries[endIndex];
    if (!isNanpaReferencePhraseEntry(candidate)) break;
    if (String(candidate.numericCartoucheRunId) !== runId) break;
    if (String(candidate.numericCartouchePhrase || "") !== phrase) break;
    endIndex += 1;
  }
  if (endIndex <= startIndex) return null;

  return {
    startIndex,
    endIndex,
    runId,
    phrase,
    entries: entries.slice(startIndex, endIndex),
    pauseAfterSeconds: Math.max(0, Number(entries[endIndex - 1]?.pauseAfterSeconds) || 0)
  };
}

function getOrCreateNanpaReferencePhraseBuffer(session, group) {
  const first = group?.entries?.[0];
  const cache = first?._nanpaReferencePhraseBuffer;
  if (cache && cache.endIndex === group.endIndex) return cache;

  const sampleRate = Math.round(Number(first?.sampleRate));
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error("Invalid numeric-cartouche audio sample rate.");
  }

  const offsetsSeconds = [];
  let totalSamples = 0;
  for (const entry of group.entries) {
    if (Math.round(Number(entry.sampleRate)) !== sampleRate) {
      throw new Error("Numeric-cartouche audio entries use different sample rates.");
    }
    offsetsSeconds.push(totalSamples / sampleRate);
    totalSamples += Number(entry.samples?.length) || 0;
  }

  const combined = new Float32Array(totalSamples);
  let cursor = 0;
  for (const entry of group.entries) {
    const samples = entry.samples instanceof Float32Array
      ? entry.samples
      : Float32Array.from(entry.samples || []);
    combined.set(samples, cursor);
    cursor += samples.length;
  }

  const ctx = session.voice.getAudioContext();
  const buffer = ctx.createBuffer(1, combined.length, sampleRate);
  buffer.copyToChannel(combined, 0);
  const prepared = {
    endIndex: group.endIndex,
    buffer,
    offsetsSeconds,
    totalDurationSeconds: combined.length / sampleRate
  };
  if (first) first._nanpaReferencePhraseBuffer = prepared;
  return prepared;
}

function entryIndexForNanpaPhraseOffset(group, prepared, offsetSeconds) {
  const offset = Math.max(0, Number(offsetSeconds) || 0);
  let localIndex = prepared.offsetsSeconds.length - 1;
  for (let index = 0; index < prepared.offsetsSeconds.length; index++) {
    const nextStart = index + 1 < prepared.offsetsSeconds.length
      ? prepared.offsetsSeconds[index + 1]
      : prepared.totalDurationSeconds;
    if (offset < nextStart || index === prepared.offsetsSeconds.length - 1) {
      localIndex = index;
      break;
    }
  }
  return group.startIndex + Math.max(0, localIndex);
}

function isTextAudioGapEntry(entry) {
  return entry?.speechUnitKind === "audio-gap";
}

function isTextAudioTerminalPauseEntry(entry) {
  return entry?.speechUnitKind === "terminal-pause";
}

function findNextSpokenTextAudioEntry(entries, startIndex) {
  for (let index = Math.max(0, Number(startIndex) || 0); index < (entries?.length || 0); index++) {
    const entry = entries[index];
    if (!isTextAudioGapEntry(entry) && !isTextAudioTerminalPauseEntry(entry)) return entry;
  }
  return null;
}

function drawTimedTextAudioEntry(entry) {
  if (isTextAudioGapEntry(entry)) {
    // A syllable/word gap is still part of the current rendered line.
    // Remove only the moving unit highlight so the line highlight does not flash.
    clearTextAudioActiveHighlight();
  } else if (isTextAudioTerminalPauseEntry(entry)) {
    clearTextAudioHighlight();
  } else {
    drawTextAudioHighlight(entry);
  }
}

function updateNanpaReferencePhraseHighlight(session, group, prepared, offsetSeconds) {
  const entryIndex = entryIndexForNanpaPhraseOffset(group, prepared, offsetSeconds);
  if (session.activeHighlightEntryIndex === entryIndex) return;
  session.activeHighlightEntryIndex = entryIndex;
  drawTimedTextAudioEntry(session.entries[entryIndex]);
}

function startNanpaReferencePhraseHighlightLoop(session, group, prepared, source) {
  cancelTextAudioHighlightFrame(session);
  const ctx = session.voice.getAudioContext();

  const tick = () => {
    if (!textAudioSession || textAudioSession !== session) return;
    if (session.generation !== textAudioGeneration) return;
    if (session.currentSource !== source || textAudioState !== "playing") return;

    const offset = session.sourceStartedOffset + Math.max(0, ctx.currentTime - session.sourceStartedAt);
    updateNanpaReferencePhraseHighlight(session, group, prepared, offset);
    if (offset < prepared.totalDurationSeconds) {
      session.highlightFrame = requestAnimationFrame(tick);
    }
  };

  updateNanpaReferencePhraseHighlight(session, group, prepared, session.sourceStartedOffset);
  session.highlightFrame = requestAnimationFrame(tick);
}

function scheduleTextAudioGap(seconds) {
  const session = textAudioSession;
  if (!session || session.generation !== textAudioGeneration) return;

  const gapSeconds = Math.max(0, Number(seconds) || 0);
  if (gapSeconds <= 0) {
    session.inGap = false;
    session.remainingGapSeconds = 0;
    playCurrentTextAudioEntry();
    return;
  }

  session.inGap = true;
  session.remainingGapSeconds = gapSeconds;
  session.gapStartedAtMs = performance.now();
  clearTextAudioActiveHighlight();
  setTextAudioState("playing");
  session.gapTimer = setTimeout(() => {
    if (!textAudioSession || session !== textAudioSession || session.generation !== textAudioGeneration) return;
    session.gapTimer = null;
    session.inGap = false;
    session.remainingGapSeconds = 0;
    playCurrentTextAudioEntry();
  }, Math.max(0, Math.round(gapSeconds * 1000)));
}

function playCurrentTextAudioEntry() {
  const session = textAudioSession;
  if (!session || session.generation !== textAudioGeneration) return;
  if (session.currentIndex >= session.entries.length) {
    completeTextAudioPlayback(session.generation);
    return;
  }

  const entry = session.entries[session.currentIndex];
  const nanpaGroup = collectNanpaReferencePhraseGroup(session, session.currentIndex);
  const preparedNanpaGroup = nanpaGroup
    ? getOrCreateNanpaReferencePhraseBuffer(session, nanpaGroup)
    : null;
  const buffer = preparedNanpaGroup
    ? preparedNanpaGroup.buffer
    : getOrCreateEntryAudioBuffer(session, entry);
  const offset = Math.max(0, Math.min(Number(session.currentOffsetSeconds) || 0, Math.max(0, buffer.duration - 0.001)));
  const ctx = session.voice.getAudioContext();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);

  session.currentSource = source;
  session.currentBuffer = buffer;
  session.currentPlaybackGroup = nanpaGroup;
  session.sourceStartedAt = ctx.currentTime;
  session.sourceStartedOffset = offset;
  session.inGap = false;
  session.remainingGapSeconds = 0;
  if (nanpaGroup) {
    startNanpaReferencePhraseHighlightLoop(session, nanpaGroup, preparedNanpaGroup, source);
  } else {
    drawTimedTextAudioEntry(entry);
  }
  setTextAudioState("playing");

  source.onended = () => {
    if (!textAudioSession || session !== textAudioSession) return;
    if (session.generation !== textAudioGeneration) return;
    if (session.currentSource !== source || textAudioState !== "playing") return;

    cancelTextAudioHighlightFrame(session);
    session.currentSource = null;
    try { source.disconnect(); } catch {}
    session.currentBuffer = null;
    session.currentPlaybackGroup = null;
    session.currentOffsetSeconds = 0;
    clearTextAudioActiveHighlight();

    const pauseAfterSeconds = nanpaGroup
      ? nanpaGroup.pauseAfterSeconds
      : Math.max(0, Number(entry.pauseAfterSeconds) || 0);
    const completedEntry = nanpaGroup
      ? nanpaGroup.entries[nanpaGroup.entries.length - 1]
      : entry;
    session.currentIndex = nanpaGroup
      ? nanpaGroup.endIndex
      : session.currentIndex + 1;

    if (session.currentIndex >= session.entries.length) {
      completeTextAudioPlayback(session.generation);
      return;
    }

    const nextSpokenEntry = findNextSpokenTextAudioEntry(session.entries, session.currentIndex);
    const completedLineKey = textAudioLineKeyForEntry(completedEntry);
    const nextLineKey = textAudioLineKeyForEntry(nextSpokenEntry);
    if (completedLineKey == null || nextLineKey !== completedLineKey) {
      clearTextAudioLineHighlight();
    }

    scheduleTextAudioGap(pauseAfterSeconds);
  };

  source.start(0, offset);
}

function pauseTextToSitelenAudio() {
  const session = textAudioSession;
  if (!session || textAudioState !== "playing") return;

  if (session.inGap) {
    const elapsed = Math.max(0, (performance.now() - session.gapStartedAtMs) / 1000);
    session.remainingGapSeconds = Math.max(0, session.remainingGapSeconds - elapsed);
    cancelTextAudioGap(session);
    setTextAudioState("paused");
    announceStatus("Audio paused between sentences.");
    return;
  }

  if (session.currentSource) {
    const ctx = session.voice.getAudioContext();
    const elapsed = Math.max(0, ctx.currentTime - session.sourceStartedAt);
    session.currentOffsetSeconds = Math.min(
      session.currentBuffer?.duration || Number.POSITIVE_INFINITY,
      session.sourceStartedOffset + elapsed
    );
    cancelTextAudioSource(session);
  }
  setTextAudioState("paused");
  announceStatus("Audio paused.");
}

function resumeTextToSitelenAudio() {
  const session = textAudioSession;
  if (!session || textAudioState !== "paused") return;
  if (session.inGap) scheduleTextAudioGap(session.remainingGapSeconds);
  else playCurrentTextAudioEntry();
  announceStatus("Audio resumed.");
}

function stopTextToSitelenAudio() {
  resetTextToSitelenAudio({ announce: true });
}

async function startTextToSitelenAudio() {
  if (textAudioBusy) return;

  const generation = ++textAudioGeneration;
  textAudioBusy = true;
  setTextAudioState("building");
  setTextAudioButtonsDisabled(true);
  clearTextAudioHighlight();

  try {
    const raw = String(elTextIn?.value ?? "");
    if (!raw.trim()) {
      announceStatus("Nothing to read.");
      setTextAudioState("stopped");
      return;
    }

    // Prevent an already-scheduled typing render from invalidating the
    // playback generation immediately after the user presses Play.
    if (typeof _autoRenderTimer !== "undefined" && _autoRenderTimer) {
      clearTimeout(_autoRenderTimer);
      _autoRenderTimer = null;
    }

    await renderFromTextarea({ preserveAudio: true });
    if (generation !== textAudioGeneration) return;

    const renderer = await ensureRendererReady();
    const rendererConfig = buildRendererCallConfig({ includeHalo: false });
    const option = selectedTextAudioOption();
    const voice = await getTextToSitelenVoice();

    const result = await audioModules.buildSitelenSentenceAudioBuffersFromRawText({
      rawText: raw,
      pageMap,
      renderer,
      rendererConfig,
      CartoucheApi,
      NanpaParser,
      nanpaLinjanMode: getNanpaLinjanMode(),
      mixedStyle: "short",
      relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanEnabled(),
      relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanEnabled(),
      nanpaColonParsing: getDisplayNanpaFormatEnabled(),
      nanpaColonRendering: getDisplayNanpaFormatEnabled(),
      silenceTeToAudio: getSilenceTeToAudioEnabled(),
      soundOutPhonotacticUnknownWords: getSoundOutPhonotacticUnknownWordsEnabled(),
      interpretDoubleQuotesAsTeTo: getInterpretDoubleQuotesAsTeToEnabled(),
      voice,
      renderOptions: {
        synthesis_mode: "reference_audio",
        pauseScale: option.value,
        syllableGapSeconds: option.syllableGapSeconds
      },
      linePauseSeconds: option.linePauseSeconds,
      shouldCancel: () => generation !== textAudioGeneration
    });

    if (result?.cancelled || generation !== textAudioGeneration) return;

    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    const visuallyBoundEntries = bindAudioEntriesToVisualSpeechUnits(
      result?.entries || [],
      latestRenderPlan,
      raw
    );
    const entries = attachVisualRectsToAudioEntries(
      visuallyBoundEntries,
      latestRenderPlan
    );
    try {
      window.__TTS_LAST_TEXT_AUDIO_LINES__ = {
        lines: [...(result?.audioPlan?.speechLines || [])],
        skipped: [...skipped],
        audioInput: result?.audioPlan?.audioInput ?? ""
      };
      window.__TTS_LAST_TEXT_AUDIO_SENTENCES__ = {
        entries: entries.map(entry => ({
          text: entry.text,
          renderText: entry.renderText,
          lineIndex: entry.lineIndex,
          sentenceIndexInLine: entry.sentenceIndexInLine,
          durationSeconds: entry.durationSeconds,
          pauseAfterSeconds: entry.pauseAfterSeconds,
          speechUnitKind: entry.speechUnitKind,
          speechUnitText: entry.speechUnitText,
          sourceSegmentIndex: entry.sourceSegmentIndex,
          segmentSpeechUnitIndex: entry.segmentSpeechUnitIndex,
          wholeNumericPunctuationWord: entry.wholeNumericPunctuationWord,
          renderedAsWholeSegment: entry.renderedAsWholeSegment,
          visualBindingResolved: entry.visualBindingResolved,
          visualBindingMode: entry.visualBindingMode,
          preciseVisualTargetResolved: entry.preciseVisualTargetResolved,
          visualTargets: entry.visualTargets,
          visualRect: entry.visualRect,
          activeVisualRects: entry.activeVisualRects
        })),
        skipped: [...skipped],
        audioInput: result?.audioPlan?.audioInput ?? ""
      };
    } catch {}

    const unresolvedHighlightEntries = entries.filter(entry =>
      isSpokenAudioHighlightEntry(entry) &&
      entry?.suppressActiveHighlight !== true &&
      entry?.preciseVisualTargetResolved !== true
    );
    if (unresolvedHighlightEntries.length) {
      try {
        console.warn("[tts-audio-highlight] unresolved precise visual targets", unresolvedHighlightEntries.map(entry => ({
          text: entry?.speechUnitText ?? entry?.text ?? "",
          kind: entry?.speechUnitKind ?? "",
          lineIndex: entry?.lineIndex,
          sentenceIndexInLine: entry?.sentenceIndexInLine,
          sourceSegmentIndex: entry?.sourceSegmentIndex,
          segmentSpeechUnitIndex: entry?.segmentSpeechUnitIndex,
          visualBindingMode: entry?.visualBindingMode ?? null
        })));
      } catch {}
    }

    if (result?.status === "no-speech") {
      announceStatus("No readable Toki Pona text found for audio.");
      setTextAudioState("stopped");
      return;
    }
    if (result?.status === "no-samples" || !entries.length) {
      announceStatus("No audio samples were produced.");
      setTextAudioState("stopped");
      return;
    }

    textAudioSession = {
      generation,
      voice,
      entries,
      currentIndex: 0,
      currentOffsetSeconds: 0,
      currentSource: null,
      currentBuffer: null,
      sourceStartedAt: 0,
      sourceStartedOffset: 0,
      inGap: false,
      remainingGapSeconds: 0,
      gapStartedAtMs: 0,
      gapTimer: null,
      currentPlaybackGroup: null,
      highlightFrame: null,
      activeHighlightEntryIndex: null
    };

    const skippedSummary = audioModules.summarizeSkippedAudio(skipped);
    announceStatus(`Playing input audio. Highlight units: ${entries.length}. Speed: ${option.label}.${skippedSummary ? " Skipped: " + skippedSummary + "." : ""}`);
    playCurrentTextAudioEntry();
  } catch (e) {
    if (generation === textAudioGeneration) {
      resetTextToSitelenAudio({ announce: false });
      showAlertAndAnnounce(e?.message ?? String(e));
    }
  } finally {
    if (generation === textAudioGeneration) {
      textAudioBusy = false;
      if (textAudioState === "building") setTextAudioState("stopped");
      updateTextAudioButtons();
    }
  }
}

function toggleTextToSitelenAudio() {
  if (textAudioState === "playing") {
    pauseTextToSitelenAudio();
    return;
  }
  if (textAudioState === "paused") {
    resumeTextToSitelenAudio();
    return;
  }
  startTextToSitelenAudio();
}

function wireTextAudioControls() {
  document.getElementById("appBtnPlayTextAudioMain")?.addEventListener("click", toggleTextToSitelenAudio);
  document.getElementById("appBtnPlayTextAudioPop")?.addEventListener("click", toggleTextToSitelenAudio);
  document.getElementById("appBtnStopTextAudioMain")?.addEventListener("click", stopTextToSitelenAudio);
  document.getElementById("appBtnStopTextAudioPop")?.addEventListener("click", stopTextToSitelenAudio);

  // Any edit invalidates the prepared buffers and the saved resume offset.
  elTextIn?.addEventListener("input", () => resetTextToSitelenAudio({ announce: false }));
}

async function renderFromTextarea({ preserveAudio = false } = {}) {
  if (!preserveAudio) resetTextToSitelenAudio({ announce: false });
  const { hasAnyText, rendered, plan } = await withRequiredFonts(async (renderer) => {
    // Read inside the attempt: the text or options may change during a font load.
    const input = prepareRendererInputFromTextareaValue();
    const config = buildRendererCallConfig({ includeHalo: true });

    const parsed = await renderer.parseInput({
      input,
      parser: config.parser
    });
    const hasLines = Array.isArray(parsed?.ast?.lines) && parsed.ast.lines.length > 0;
    const hasAnyText = hasLines && parsed.ast.lines.some(line => Array.isArray(line?.children) && line.children.some(child => String(child?.value ?? "").trim().length > 0));
    if (!hasAnyText) return { hasAnyText, rendered: null, plan: null };

    // Off-screen. The visible canvas is painted below, once the fonts are certain.
    const rendered = await renderer.renderTextToNewCanvas({ input, ...config });
    const plan = await renderer.buildRenderPlan({ input, ast: rendered.ast, ...config });
    return { hasAnyText, rendered, plan };
  });
  if (!fontLoadsInProgress) setFontLoadStatus("");

  if (!hasAnyText) {
    clearRenderedLatinCanvasSnapshot();
    outCanvas.width = 1;
    outCanvas.height = 1;
    outCanvas.getContext("2d").clearRect(0, 0, 1, 1);
    paintConfiguredBackgroundBehindCanvas(outCanvas);
    syncTextAudioHighlightCanvasSize();
    clearTextAudioHighlight();
    clearRenderedUnicodeSelection();
    latestRenderPlan = null;
    latestRenderedCanvas = null;
    announceStatus("Nothing to render (no recognized words).");
    commitRenderedLatinCanvasSnapshot(null);
    return;
  }

  clearRenderedLatinCanvasSnapshot();
  outCanvas.width = rendered.canvas.width;
  outCanvas.height = rendered.canvas.height;
  const ctx = outCanvas.getContext("2d", { alpha: true });
  ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);
  ctx.drawImage(rendered.canvas, 0, 0);
  paintConfiguredBackgroundBehindCanvas(outCanvas);
  syncTextAudioHighlightCanvasSize();
  clearTextAudioHighlight();
  clearRenderedUnicodeSelection();

  latestRenderPlan = plan;
  latestRenderedCanvas = rendered.canvas;

  const hex = getFgHex();
  const haloOn = getHaloEnabled();
  const haloHex = getHaloHex();
  const backgroundOn = getBackgroundEnabled();
  const backgroundHex = getBackgroundHex();
  const preset = getActiveFontPreset();
  announceStatus(`Rendered sitelen pona. Mode: ${getNanpaLinjanMode()}. Nanpa relaxed: ${getNanpaRelaxedMode()}. Font: ${getFontPx()}px. Renderer font family: ${preset.label}. Color: ${hex}. Halo: ${haloOn ? "on" : "off"}${haloOn ? " " + haloHex : ""}. Background: ${backgroundOn ? backgroundHex : "transparent"}.`);
  commitRenderedLatinCanvasSnapshot(rendered);
}



async function buildCurrentVectorExportPlan({ includeHalo = true, forceZeroHaloWidth = false } = {}) {
  const debug = getVectorWasmDebugEnabled();
  vectorDiag("buildCurrentVectorExportPlan START", { includeHalo, fontPx: getFontPx() });
  const rawInput = String(elTextIn.value ?? "");
  const controlTokenNormalizedInput = normalizeNonDrawableSourceTokensForRendererInput(rawInput);
  const input = prepareRendererInputFromRawText(rawInput, { context: "buildCurrentVectorExportPlan" });
  const config = buildRendererCallConfig({ includeHalo });
  if (forceZeroHaloWidth && config?.paint?.halo) config.paint.halo.widthPx = 0;
  const preset = getActiveFontPreset();
  const exportArgsPreview = {
    paddingPx: Math.max(18, Math.ceil(getFontPx() * 0.20)),
    fallbackWidthPx: outCanvas?.width || null,
    fallbackHeightPx: outCanvas?.height || null,
    debugWasm: getVectorWasmDebugEnabled()
  };
  vectorDiag("pre-build state", {
    rawInput,
    controlTokenNormalizedInput,
    preparedInput: input,
    rawInputLength: rawInput.length,
    preparedInputLength: String(input || "").length,
    presetKey: preset?.key,
    presetLabel: preset?.label,
    presetSettings: safeCloneForLog(preset?.settings),
    activeFontPairSettings: safeCloneForLog(getActiveFontPairSettings()),
    fontRoles: safeCloneForLog(buildFontRoles()),
    rendererSignature: getRendererSignature(),
    config: safeCloneForLog(config),
    exportArgsPreview,
    outCanvas: { width: outCanvas?.width, height: outCanvas?.height }
  });
  const { plan } = await withRequiredFonts(async (renderer) => ({
    plan: await renderer.buildRenderPlan({ input, ...config })
  }));

  // Defensive cleanup: if any renderer/exporter path still creates visible unknown
  // runs from standalone "zz", remove those runs before SVG/PDF/PNG export.
  // "zz" is a source-control spacing token, not drawable text.
  for (const line of (plan?.lines || [])) {
    if (!Array.isArray(line?.runs)) continue;
    line.runs = line.runs.filter(run => {
      const source = String(run?.sourceText ?? "").trim().toLowerCase();
      const encoded = String(run?.encodedText ?? "").trim().toLowerCase();
      const role = String(run?.fontRole ?? "").trim().toLowerCase();
      const kind = String(run?.kind ?? "").trim().toLowerCase();

      const isUnknownLike =
        role === "unknown" ||
        kind === "unknown" ||
        kind === "text";

      const isStandaloneZz =
        source === "zz" ||
        encoded === "zz";

      return !(isUnknownLike && isStandaloneZz);
    });
  }

  const rawRuns = (plan?.lines || []).flatMap(line => line?.runs || []);
  const runSummary = summarizeRunsForVectorDebug(plan);
  const literalCartoucheRuns = summarizeLiteralCartoucheRunsForVectorDebug(plan);
  vectorDiag("build plan result", {
    lineCount: plan?.lines?.length || 0,
    rawRunCount: rawRuns.length,
    widthPx: plan?.widthPx,
    heightPx: plan?.heightPx,
    astNormalizedInput: plan?.ast?.normalizedInput,
    exportArgsPreview
  });
  console.table(runSummary.slice(0, 250));
  console.table(literalCartoucheRuns);
  window.__TTS_VECTOR_DEBUG_LAST_PLAN__ = plan;
  window.__TTS_VECTOR_DEBUG_LAST_SUMMARY__ = {
    rawInput,
    controlTokenNormalizedInput,
    preparedInput: input,
    preset: safeCloneForLog(preset),
    config: safeCloneForLog(config),
    exportArgsPreview,
    runSummary,
    literalCartoucheRuns
  };
  const hasRuns = Array.isArray(plan?.lines) && plan.lines.some(
    line => Array.isArray(line?.runs) && line.runs.some(run => run && run.kind !== "gap")
  );
  if (!hasRuns) throw new Error("Nothing to export (no drawable runs). ");
  latestRenderPlan = plan;
  return plan;
}

function downloadBlobAsFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = addLocalIsoMinuteSuffixToFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}


// Unknown-highlight export overlay.
// Design constraints:
// - Do not redraw unknown text here; the vector exporter remains responsible for text.
// - Draw only the outline rectangle, using the renderer run geometry.
// - Do not affect known glyphs, quoted literal text, cartouches, or spacing/control tokens.
function isUnknownTextExportRun(run) {
  if (!run || !getUnknownHighlightEnabled()) return false;

  const el = run?._element || {};
  const fontRole = String(run?.fontRole ?? el?.fontRole ?? "").trim().toLowerCase();
  const sourceKind = String(run?.sourceKind ?? el?.sourceKind ?? "").trim().toLowerCase();
  const renderMode = String(run?.renderMode ?? el?.renderMode ?? "").trim().toLowerCase();
  const kind = String(run?.kind ?? el?.kind ?? "").trim().toLowerCase();
  const type = String(run?.type ?? el?.type ?? "").trim().toLowerCase();
  const source = String(run?.sourceText ?? el?.sourceText ?? "").trim();
  const encoded = String(run?.encodedText ?? el?.text ?? "").trim();
  const sourceLower = source.toLowerCase();
  const encodedLower = encoded.toLowerCase();

  // zz is a non-drawable spacing/control token. It is never unknown text.
  if (sourceLower === "zz" || encodedLower === "zz") return false;

  // These are deliberate non-unknown forms.
  if (run?.kind === "cartouche" || el?.type === "cartouche") return false;
  if (run?.kind === "glyph" || el?.type === "glyph") return false;
  if (run?.kind === "gap" || el?.type === "gap") return false;
  if (Array.isArray(run?.cps) && run.cps.length) return false;

  // Quoted/literal text is intentional user text, not unknown text.
  if (el?.isQuoted || sourceKind === "quote" || renderMode === "quote") return false;

  // Strong metadata from the renderer, when present.
  if (
    fontRole === "unknown" ||
    sourceKind === "unknown" ||
    renderMode === "unknown" ||
    kind === "unknown" ||
    type === "unknown"
  ) return true;

  // Some renderer versions emit unknown plain-text as a normal text run using
  // the unknown/literal font, without setting kind/fontRole to "unknown".
  // In this page, unquoted text runs in a text source segment with no codepoints
  // are the unknown-text output that needs the outline-box.  Known sitelen words,
  // numbers, cartouches, and quoted text do not arrive here as this shape.
  const isPlainTextRun =
    (kind === "text" || type === "text" || el?.type === "text") &&
    (sourceKind === "text" || sourceKind === "") &&
    !Array.isArray(run?.cps);

  return isPlainTextRun && (source.length > 0 || encoded.length > 0);
}

function unknownHighlightExportPaddingPx() {
  const raw = Number(buildRendererCallConfig({ includeHalo: false })?.paint?.unknownText?.paddingPx ?? 2);
  return Number.isFinite(raw) ? Math.max(0, raw) : 2;
}

function unknownHighlightExportLineWidthPx() {
  const raw = Number(buildRendererCallConfig({ includeHalo: false })?.paint?.unknownText?.lineWidthPx ?? 1.5);
  return Number.isFinite(raw) ? Math.max(0.1, raw) : 1.5;
}

function unknownHighlightExportStrokeHex() {
  const configured = normalizeHexColor(buildRendererCallConfig({ includeHalo: false })?.paint?.unknownText?.color);
  // Match the renderer's default unknown-text warning color. Do not fall back
  // to the foreground text color, because that makes the highlight rectangle
  // look like ordinary black text strokes in SVG/PDF exports.
  return configured || "#FF0000";
}

function finiteNumberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function unknownTextForGeometry(run) {
  const el = run?._element || {};
  const encoded = String(run?.encodedText ?? el?.text ?? "");
  if (encoded.length > 0) return encoded;
  return String(run?.sourceText ?? el?.sourceText ?? "");
}

function measureUnknownTextInkGeometry(run, { x, baselineY, fallbackWidth, fallbackAscent, fallbackDescent }) {
  const text = unknownTextForGeometry(run);
  if (!text) return null;

  const el = run?._element || {};
  const fontPx = Math.max(1, Number(run?.fontPx ?? el?.px ?? getFontPx() ?? 56));
  const fontFamily = String(run?.fontFamily ?? el?.fontFamily ?? buildFontRoles()?.unknown ?? FONT_FAMILY_LITERAL);

  try {
    const canvas = measureUnknownTextInkGeometry._canvas || (measureUnknownTextInkGeometry._canvas = document.createElement("canvas"));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.textBaseline = "alphabetic";
    ctx.font = `${fontPx}px "${fontFamily}"`;
    setTextQuality(ctx);
    const m = ctx.measureText(text);

    const left = Number.isFinite(Number(m.actualBoundingBoxLeft)) ? Number(m.actualBoundingBoxLeft) : 0;
    const right = Number.isFinite(Number(m.actualBoundingBoxRight)) ? Number(m.actualBoundingBoxRight) : Number(m.width ?? fallbackWidth ?? 0);
    const ascent = Number.isFinite(Number(m.actualBoundingBoxAscent)) ? Number(m.actualBoundingBoxAscent) : Number(fallbackAscent ?? fontPx * 0.8);
    const descent = Number.isFinite(Number(m.actualBoundingBoxDescent)) ? Number(m.actualBoundingBoxDescent) : Number(fallbackDescent ?? fontPx * 0.2);

    const width = Math.max(0, left + right);
    const height = Math.max(0, ascent + descent);
    if (width > 0 && height > 0 && Number.isFinite(baselineY)) {
      return {
        x: x - left,
        y: baselineY - ascent,
        width,
        height,
        source: "canvas-actual-ink-bounds"
      };
    }
  } catch (_) {}

  return null;
}

function unknownTextRunGeometry(run) {
  const el = run?._element || {};
  const x = finiteNumberOrNull(run?.drawXPx ?? run?.xPx ?? el?.drawXPx ?? el?.xPx);
  const width = finiteNumberOrNull(run?.widthPx ?? el?.widthPx ?? el?.w);
  if (x == null || width == null || width <= 0) return null;

  const baselineY = finiteNumberOrNull(run?.baselineYPx ?? el?.baselineYPx);
  const ascent = finiteNumberOrNull(run?.ascentPx ?? el?.ascentPx);
  const descent = finiteNumberOrNull(run?.descentPx ?? el?.descentPx) ?? 0;

  // The highlight must surround the actual rendered unknown text ink, not the
  // text advance origin or a line box. Canvas TextMetrics uses the same font
  // and baseline model as the renderer, so it supplies the missing left-bearing
  // and real ascent/descent that the exporter plan does not expose directly.
  if (baselineY != null) {
    const ink = measureUnknownTextInkGeometry(run, {
      x,
      baselineY,
      fallbackWidth: width,
      fallbackAscent: ascent,
      fallbackDescent: descent
    });
    if (ink) return ink;
  }

  if (baselineY != null && ascent != null && ascent > 0) {
    return { x, y: baselineY - ascent, width, height: ascent + Math.max(0, descent), source: "fallback-baseline-ascent-descent" };
  }

  const yPx = finiteNumberOrNull(run?.yPx ?? el?.yPx);
  const heightPx = finiteNumberOrNull(run?.heightPx ?? el?.heightPx ?? el?.h);
  if (yPx != null && heightPx != null && heightPx > 0) {
    return { x, y: yPx, width, height: heightPx, source: "fallback-yPx-heightPx" };
  }

  return null;
}

function collectUnknownHighlightRectsFromPlan(plan, { exportPaddingPx = 0 } = {}) {
  if (!getUnknownHighlightEnabled()) return [];
  const pad = unknownHighlightExportPaddingPx();
  // The exported unknown text lands between the raw plan coordinate space and
  // the fully padded SVG/PDF document coordinate space.  Using the full
  // exporter padding shifted the rectangle down/right; using zero shifted it
  // up/left.  Apply the midpoint correction only to unknown highlight
  // rectangles so the overlay tracks the rendered unknown run without
  // changing any exporter, parser, cartouche, or text drawing behavior.
  const exportPad = Math.max(0, Number(exportPaddingPx || 0)) * 0.5;
  const rects = [];

  for (const line of (plan?.lines || [])) {
    for (const run of (line?.runs || [])) {
      if (!isUnknownTextExportRun(run)) continue;
      const g = unknownTextRunGeometry(run);
      if (!g) continue;

      rects.push({
        x: exportPad + g.x - pad,
        y: exportPad + g.y - pad,
        width: g.width + pad * 2,
        height: g.height + pad * 2,
        geometrySource: g.source,
        sourceText: String(run?.sourceText ?? run?._element?.sourceText ?? ""),
        encodedText: String(run?.encodedText ?? run?._element?.text ?? "")
      });
    }
  }

  return rects;
}

function escapeSvgAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatSvgNumber(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "0";
  return String(Math.round(x * 1000) / 1000);
}


function svgStageDimensionsFromText(svgText) {
  try {
    const doc = new DOMParser().parseFromString(String(svgText ?? ""), "image/svg+xml");
    if (doc.querySelector("parsererror")) return null;
    const root = doc.documentElement;
    if (!root || String(root.localName || "").toLowerCase() !== "svg") return null;

    const parseLength = value => {
      const m = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?\s*$/i.exec(String(value ?? ""));
      if (!m) return null;
      const n = Number(m[1]);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    const viewBox = String(root.getAttribute("viewBox") || "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const hasUsableViewBox =
      viewBox.length >= 4 &&
      viewBox.every(Number.isFinite) &&
      viewBox[2] > 0 &&
      viewBox[3] > 0;

    // SVG child coordinates use viewBox user units when a viewBox exists.
    // Fall back to the numeric viewport width/height only when there is no
    // usable viewBox. This also keeps the PDF DOM conversion correct when
    // viewport dimensions and viewBox dimensions differ.
    if (hasUsableViewBox) {
      return { x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3] };
    }

    const width = parseLength(root.getAttribute("width"));
    const height = parseLength(root.getAttribute("height"));
    if (!(width > 0 && height > 0)) return null;
    return { x: 0, y: 0, width, height };
  } catch {
    return null;
  }
}

async function injectBackgroundRectIntoSvgBlob(svgBlob) {
  if (!getBackgroundEnabled()) return svgBlob;

  const svgText = await svgBlob.text();
  const dimensions = svgStageDimensionsFromText(svgText);
  if (!dimensions) {
    throw new Error("Unable to determine SVG dimensions for the enabled background.");
  }

  const svgStart = svgText.search(/<svg\b/i);
  if (svgStart < 0) throw new Error("SVG root element is missing.");
  const svgOpenEnd = svgText.indexOf(">", svgStart);
  if (svgOpenEnd < 0) throw new Error("SVG root opening tag is incomplete.");

  const rect = `<rect data-tts-background="1" x="${formatSvgNumber(dimensions.x)}" y="${formatSvgNumber(dimensions.y)}" width="${formatSvgNumber(dimensions.width)}" height="${formatSvgNumber(dimensions.height)}" fill="${escapeSvgAttr(getBackgroundHex())}" />`;
  const out = svgText.slice(0, svgOpenEnd + 1) + rect + svgText.slice(svgOpenEnd + 1);
  return new Blob([out], { type: "image/svg+xml;charset=utf-8" });
}

async function injectUnknownHighlightRectsIntoSvgBlob(svgBlob, plan, { exportPaddingPx = 0 } = {}) {
  const rects = collectUnknownHighlightRectsFromPlan(plan, { exportPaddingPx });
  window.__TTS_VECTOR_DEBUG_LAST_UNKNOWN_RECTS__ = rects;
  if (!rects.length) return svgBlob;

  const svgText = await svgBlob.text();
  const stroke = unknownHighlightExportStrokeHex();
  const lineWidth = unknownHighlightExportLineWidthPx();
  const overlay = [
    `<g data-tts-unknown-highlight-rects="1" fill="none" stroke="${escapeSvgAttr(stroke)}" stroke-width="${formatSvgNumber(lineWidth)}" vector-effect="non-scaling-stroke">`,
    ...rects.map(r => `<rect data-source="${escapeSvgAttr(r.sourceText || r.encodedText || "")}" x="${formatSvgNumber(r.x)}" y="${formatSvgNumber(r.y)}" width="${formatSvgNumber(r.width)}" height="${formatSvgNumber(r.height)}" />`),
    `</g>`
  ].join("");

  // Draw after the exporter content so the outline is visible, but do not redraw text.
  const closeSvg = svgText.lastIndexOf("</svg>");
  if (closeSvg >= 0) {
    const out = svgText.slice(0, closeSvg) + overlay + svgText.slice(closeSvg);
    return new Blob([out], { type: "image/svg+xml;charset=utf-8" });
  }

  const svgOpenEnd = svgText.indexOf(">", svgText.indexOf("<svg"));
  if (svgOpenEnd < 0) return svgBlob;
  const out = svgText.slice(0, svgOpenEnd + 1) + overlay + svgText.slice(svgOpenEnd + 1);
  return new Blob([out], { type: "image/svg+xml;charset=utf-8" });
}

function hexToPdfRgb(hex) {
  const h = normalizeHexColor(hex) || "#000000";
  const r = parseInt(h.slice(1, 3), 16) / 255;
  const g = parseInt(h.slice(3, 5), 16) / 255;
  const b = parseInt(h.slice(5, 7), 16) / 255;
  return window.PDFLib.rgb(r, g, b);
}

async function exportVectorPdfBlobWithUnknownHighlightRects(exporter, args, plan) {
  const rects = collectUnknownHighlightRectsFromPlan(plan, { exportPaddingPx: args.paddingPx });
  window.__TTS_VECTOR_DEBUG_LAST_UNKNOWN_RECTS__ = rects;
  if (!rects.length) {
    await exporter.downloadPdf({
      ...args,
      filename: addLocalIsoMinuteSuffixToFilename(
        args.filename || `${getExportFilenameBase()}-vector.pdf`
      )
    });
    return;
  }

  if (!window.PDFLib) throw new Error("pdf-lib not loaded.");
  if (typeof exporter.exportTextToPdfBlob !== "function") {
    throw new Error("Vector PDF blob export is unavailable, so unknown highlight rectangles cannot be overlaid without changing the PDF export architecture.");
  }

  const basePdfBlob = await exporter.exportTextToPdfBlob(args);
  const basePdfBytes = await basePdfBlob.arrayBuffer();
  const pdfDoc = await window.PDFLib.PDFDocument.load(basePdfBytes);
  const page = pdfDoc.getPage(0);
  const pageHeightPt = page.getHeight();
  const borderColor = hexToPdfRgb(unknownHighlightExportStrokeHex());
  const borderWidth = unknownHighlightExportLineWidthPx() * PX_TO_PT;

  for (const r of rects) {
    page.drawRectangle({
      x: r.x * PX_TO_PT,
      y: pageHeightPt - ((r.y + r.height) * PX_TO_PT),
      width: r.width * PX_TO_PT,
      height: r.height * PX_TO_PT,
      borderColor,
      borderWidth,
      opacity: 1,
      borderOpacity: 1
    });
  }

  const outBytes = await pdfDoc.save();
  downloadBlobAsFile(new Blob([outBytes], { type: "application/pdf" }), args.filename || `${getExportFilenameBase()}-vector.pdf`);
}

async function svgBlobToPngBlob(svgBlob, { scale = 1 } = {}) {
  const svgText = await svgBlob.text();
  window.__TTS_VECTOR_DEBUG_LAST_SVG_TEXT__ = svgText;
  vectorDiag("SVG blob before PNG rasterization", {
    byteLength: svgBlob.size,
    charLength: svgText.length,
    svgHead: svgText.slice(0, 1000),
    containsClipPath: svgText.includes("clipPath"),
    containsDebugAttrs: svgText.includes("data-debug"),
    overhangProbe: (svgText.match(/clipPath|data-debug|literal|cartouche|ABC/g) || []).slice(0, 100)
  });
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("SVG-to-PNG rasterization failed."));
      img.src = url;
    });
    const w = Math.max(1, Math.ceil((img.naturalWidth || img.width || outCanvas?.width || 1) * scale));
    const h = Math.max(1, Math.ceil((img.naturalHeight || img.height || outCanvas?.height || 1) * scale));
    vectorDiag("SVG image decoded for PNG", { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, drawWidth: w, drawHeight: h, scale });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { alpha: true });
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("PNG export failed (no blob)."));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}


// ============================================================
// SVG -> PDF vector conversion for text-to-sitelen
// ------------------------------------------------------------
// PDF export deliberately uses the exact SVG text produced by
// buildCurrentVectorSvgBlob(), which is also the source for PNG.
// This keeps SVG, PNG, and PDF in the same geometry pipeline and avoids
// the older exporter-internal PDF path that could use stale command data.
// ============================================================
const TTS_SVG_PDF_PT_PER_PX = 72 / 96;

function ttsSvgPdfClamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(n) || 0));
}

function ttsSvgPdfCssMap(styleText){
  const out = {};
  String(styleText || "").split(";").forEach(part => {
    const idx = part.indexOf(":");
    if (idx <= 0) return;
    out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  });
  return out;
}

function ttsSvgPdfAttr(node, name, inheritedValue = undefined){
  if (!node || !node.getAttribute) return inheritedValue;
  const direct = node.getAttribute(name);
  if (direct != null && direct !== "") return direct;
  const style = ttsSvgPdfCssMap(node.getAttribute("style") || "");
  return style[name] ?? inheritedValue;
}

function ttsSvgPdfNumber(value, fallback = 0){
  const m = String(value ?? "").trim().match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i);
  if (!m) return fallback;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : fallback;
}

function ttsSvgPdfNumberList(value){
  return String(value ?? "").match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/ig)?.map(Number).filter(Number.isFinite) || [];
}

function ttsSvgPdfMatrixMultiply(a, b){
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function ttsSvgPdfTranslate(tx, ty){ return [1, 0, 0, 1, Number(tx) || 0, Number(ty) || 0]; }
function ttsSvgPdfScale(sx, sy = sx){ return [Number(sx) || 0, 0, 0, Number(sy) || 0, 0, 0]; }
function ttsSvgPdfRotate(degValue){
  const a = (Number(degValue) || 0) * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, 0, 0];
}

function ttsSvgPdfParseTransform(transformText){
  let m = [1, 0, 0, 1, 0, 0];
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/ig;
  let hit;
  while ((hit = re.exec(String(transformText || ""))) !== null){
    const kind = hit[1].toLowerCase();
    const nums = ttsSvgPdfNumberList(hit[2]);
    let t = [1, 0, 0, 1, 0, 0];
    if (kind === "matrix" && nums.length >= 6) {
      t = nums.slice(0, 6);
    } else if (kind === "translate") {
      t = ttsSvgPdfTranslate(nums[0] || 0, nums.length > 1 ? nums[1] : 0);
    } else if (kind === "scale") {
      t = ttsSvgPdfScale(nums[0] ?? 1, nums.length > 1 ? nums[1] : (nums[0] ?? 1));
    } else if (kind === "rotate") {
      if (nums.length >= 3) {
        t = ttsSvgPdfMatrixMultiply(ttsSvgPdfMatrixMultiply(ttsSvgPdfTranslate(nums[1], nums[2]), ttsSvgPdfRotate(nums[0])), ttsSvgPdfTranslate(-nums[1], -nums[2]));
      } else {
        t = ttsSvgPdfRotate(nums[0] || 0);
      }
    }
    m = ttsSvgPdfMatrixMultiply(m, t);
  }
  return m;
}

function ttsSvgPdfMatrixPoint(m, x, y){
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

function ttsSvgPdfTransformedPointToPdfPath(m, x, y){
  const p = ttsSvgPdfMatrixPoint(m, x, y);
  // pdf-lib drawSvgPath applies the SVG-style Y inversion when opts.y is
  // set to page height, so do not pre-flip Y here.
  return { x: p.x * TTS_SVG_PDF_PT_PER_PX, y: p.y * TTS_SVG_PDF_PT_PER_PX };
}

function ttsSvgPdfMatrixApproxScale(m){
  const sx = Math.hypot(Number(m?.[0] || 0), Number(m?.[1] || 0));
  const sy = Math.hypot(Number(m?.[2] || 0), Number(m?.[3] || 0));
  const vals = [sx, sy].filter(v => Number.isFinite(v) && v > 0);
  if (!vals.length) return 1;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function ttsSvgPdfTokenizePathData(d){
  const tokens = [];
  const re = /([AaCcHhLlMmQqSsTtVvZz])|([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/g;
  let m;
  while ((m = re.exec(String(d || ""))) !== null) {
    if (m[1]) tokens.push({ type: "cmd", value: m[1] });
    else tokens.push({ type: "num", value: Number(m[2]) });
  }
  return tokens;
}

function ttsSvgPdfTransformPathDataToPdfPath(d, matrix){
  const tokens = ttsSvgPdfTokenizePathData(d);
  let i = 0;
  let cmd = "";
  let cx = 0, cy = 0;
  let sx = 0, sy = 0;
  const out = [];

  function hasNum(){ return i < tokens.length && tokens[i].type === "num"; }
  function readNum(){
    if (!hasNum()) return null;
    return tokens[i++].value;
  }
  function peekCmd(){ return i < tokens.length && tokens[i].type === "cmd" ? tokens[i].value : null; }
  function emitPoint(prefix, x, y){
    const p = ttsSvgPdfTransformedPointToPdfPath(matrix, x, y);
    out.push(`${prefix} ${formatSvgNumber(p.x)} ${formatSvgNumber(p.y)}`);
  }

  while (i < tokens.length) {
    const nextCmd = peekCmd();
    if (nextCmd) { cmd = tokens[i++].value; }
    if (!cmd) break;

    const lower = cmd.toLowerCase();
    const rel = cmd === lower;

    if (lower === "z") {
      out.push("Z");
      cx = sx; cy = sy;
      cmd = "";
      continue;
    }

    if (lower === "m") {
      let first = true;
      while (hasNum()) {
        const x0 = readNum(); const y0 = readNum();
        if (x0 == null || y0 == null) break;
        const x = rel ? cx + x0 : x0;
        const y = rel ? cy + y0 : y0;
        emitPoint(first ? "M" : "L", x, y);
        cx = x; cy = y;
        if (first) { sx = x; sy = y; first = false; }
        if (peekCmd()) break;
      }
      continue;
    }

    if (lower === "l") {
      while (hasNum()) {
        const x0 = readNum(); const y0 = readNum();
        if (x0 == null || y0 == null) break;
        const x = rel ? cx + x0 : x0;
        const y = rel ? cy + y0 : y0;
        emitPoint("L", x, y);
        cx = x; cy = y;
        if (peekCmd()) break;
      }
      continue;
    }

    if (lower === "h") {
      while (hasNum()) {
        const x0 = readNum(); if (x0 == null) break;
        const x = rel ? cx + x0 : x0;
        emitPoint("L", x, cy);
        cx = x;
        if (peekCmd()) break;
      }
      continue;
    }

    if (lower === "v") {
      while (hasNum()) {
        const y0 = readNum(); if (y0 == null) break;
        const y = rel ? cy + y0 : y0;
        emitPoint("L", cx, y);
        cy = y;
        if (peekCmd()) break;
      }
      continue;
    }

    if (lower === "c") {
      while (hasNum()) {
        const x1 = readNum(), y1 = readNum(), x2 = readNum(), y2 = readNum(), x = readNum(), y = readNum();
        if ([x1, y1, x2, y2, x, y].some(v => v == null)) break;
        const ax1 = rel ? cx + x1 : x1;
        const ay1 = rel ? cy + y1 : y1;
        const ax2 = rel ? cx + x2 : x2;
        const ay2 = rel ? cy + y2 : y2;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        const p1 = ttsSvgPdfTransformedPointToPdfPath(matrix, ax1, ay1);
        const p2 = ttsSvgPdfTransformedPointToPdfPath(matrix, ax2, ay2);
        const p = ttsSvgPdfTransformedPointToPdfPath(matrix, ax, ay);
        out.push(`C ${formatSvgNumber(p1.x)} ${formatSvgNumber(p1.y)} ${formatSvgNumber(p2.x)} ${formatSvgNumber(p2.y)} ${formatSvgNumber(p.x)} ${formatSvgNumber(p.y)}`);
        cx = ax; cy = ay;
        if (peekCmd()) break;
      }
      continue;
    }

    if (lower === "q") {
      while (hasNum()) {
        const x1 = readNum(), y1 = readNum(), x = readNum(), y = readNum();
        if ([x1, y1, x, y].some(v => v == null)) break;
        const ax1 = rel ? cx + x1 : x1;
        const ay1 = rel ? cy + y1 : y1;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        const p1 = ttsSvgPdfTransformedPointToPdfPath(matrix, ax1, ay1);
        const p = ttsSvgPdfTransformedPointToPdfPath(matrix, ax, ay);
        out.push(`Q ${formatSvgNumber(p1.x)} ${formatSvgNumber(p1.y)} ${formatSvgNumber(p.x)} ${formatSvgNumber(p.y)}`);
        cx = ax; cy = ay;
        if (peekCmd()) break;
      }
      continue;
    }

    console.warn("[tts-svg-pdf] unsupported SVG path command omitted", { cmd, d: String(d || "").slice(0, 160) });
    break;
  }

  return out.join(" ");
}

function ttsSvgPdfNodeMatrix(node, isRootSvg = false){
  let m = [1, 0, 0, 1, 0, 0];
  const tag = String(node?.localName || "").toLowerCase();
  if (tag === "svg") {
    const x = isRootSvg ? 0 : ttsSvgPdfNumber(node.getAttribute("x"), 0);
    const y = isRootSvg ? 0 : ttsSvgPdfNumber(node.getAttribute("y"), 0);
    const w = ttsSvgPdfNumber(node.getAttribute("width"), 0);
    const h = ttsSvgPdfNumber(node.getAttribute("height"), 0);
    const vb = ttsSvgPdfNumberList(node.getAttribute("viewBox"));
    m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfTranslate(x, y));
    if (vb.length >= 4 && w > 0 && h > 0 && vb[2] > 0 && vb[3] > 0) {
      const par = String(node.getAttribute("preserveAspectRatio") || "xMidYMid meet").trim();
      if (/none/i.test(par)) {
        m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfScale(w / vb[2], h / vb[3]));
        m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfTranslate(-vb[0], -vb[1]));
      } else {
        const scale = Math.min(w / vb[2], h / vb[3]);
        let ox = 0, oy = 0;
        if (/xMid/i.test(par)) ox = (w - vb[2] * scale) / 2;
        else if (/xMax/i.test(par)) ox = (w - vb[2] * scale);
        if (/YMid/i.test(par)) oy = (h - vb[3] * scale) / 2;
        else if (/YMax/i.test(par)) oy = (h - vb[3] * scale);
        m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfTranslate(ox, oy));
        m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfScale(scale, scale));
        m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfTranslate(-vb[0], -vb[1]));
      }
    }
  }
  const tr = node?.getAttribute?.("transform");
  if (tr) m = ttsSvgPdfMatrixMultiply(m, ttsSvgPdfParseTransform(tr));
  return m;
}

function ttsSvgPdfColor(css, inheritedOpacity = 1){
  const PDFLib = window.PDFLib;
  if (!PDFLib) return null;
  let s = String(css ?? "").trim();
  if (!s || s === "none" || s === "transparent") return null;
  let opacity = inheritedOpacity;
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex){
    let h = hex[1];
    if (h.length === 3) h = h.split("").map(ch => ch + ch).join("");
    return {
      color: PDFLib.rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255),
      opacity
    };
  }
  const rgb = s.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb){
    const nums = rgb[1].split(",").map(x => Number(String(x).trim())).filter(Number.isFinite);
    if (nums.length >= 3){
      if (nums.length >= 4) opacity *= ttsSvgPdfClamp(nums[3], 0, 1);
      return { color: PDFLib.rgb(ttsSvgPdfClamp(nums[0], 0, 255) / 255, ttsSvgPdfClamp(nums[1], 0, 255) / 255, ttsSvgPdfClamp(nums[2], 0, 255) / 255), opacity };
    }
  }
  if (s.toLowerCase() === "black") return { color: PDFLib.rgb(0, 0, 0), opacity };
  if (s.toLowerCase() === "white") return { color: PDFLib.rgb(1, 1, 1), opacity };
  return null;
}

function ttsSvgPdfRectPath(node){
  const x = ttsSvgPdfNumber(node.getAttribute("x"), 0);
  const y = ttsSvgPdfNumber(node.getAttribute("y"), 0);
  const w = ttsSvgPdfNumber(node.getAttribute("width"), 0);
  const h = ttsSvgPdfNumber(node.getAttribute("height"), 0);
  if (!(w > 0 && h > 0)) return "";
  return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
}

function ttsSvgPdfLinePath(node){
  const x1 = ttsSvgPdfNumber(node.getAttribute("x1"), 0);
  const y1 = ttsSvgPdfNumber(node.getAttribute("y1"), 0);
  const x2 = ttsSvgPdfNumber(node.getAttribute("x2"), 0);
  const y2 = ttsSvgPdfNumber(node.getAttribute("y2"), 0);
  return `M ${x1} ${y1} L ${x2} ${y2}`;
}

function ttsSvgPdfResolveUrlId(value){
  const s = String(value || "").trim();
  const m = s.match(/^url\(\s*['"]?#([^'")]+)['"]?\s*\)$/i);
  return m ? m[1] : "";
}

function ttsSvgPdfBuildClipPathMap(svgDoc){
  const out = new Map();
  for (const cp of Array.from(svgDoc.querySelectorAll("clipPath[id]"))) {
    const id = cp.getAttribute("id") || "";
    if (!id) continue;
    const rect = cp.querySelector("rect");
    if (rect) {
      out.set(id, {
        kind: "rect",
        x: ttsSvgPdfNumber(rect.getAttribute("x"), 0),
        y: ttsSvgPdfNumber(rect.getAttribute("y"), 0),
        w: Math.max(0, ttsSvgPdfNumber(rect.getAttribute("width"), 0)),
        h: Math.max(0, ttsSvgPdfNumber(rect.getAttribute("height"), 0))
      });
      continue;
    }
    const path = cp.querySelector("path[d]");
    if (path) out.set(id, { kind: "path", d: String(path.getAttribute("d") || "") });
  }
  return out;
}

function ttsSvgPdfPointToPdfOperatorCoords(p, stageH){
  return {
    x: Number(p.x || 0) * TTS_SVG_PDF_PT_PER_PX,
    y: (Number(stageH || 0) - Number(p.y || 0)) * TTS_SVG_PDF_PT_PER_PX
  };
}

function ttsSvgPdfPushClipForCurrentNode(node, page, matrix, clipPathMap, stageH){
  const P = window.PDFLib || {};
  const clipRef = ttsSvgPdfAttr(node, "clip-path", "");
  const clipId = ttsSvgPdfResolveUrlId(clipRef);
  if (!clipId) return false;
  const clipDef = clipPathMap?.get?.(clipId);
  if (!clipDef) {
    try { console.warn("[tts-svg-pdf] missing clipPath definition", { clipRef, clipId }); } catch {}
    return false;
  }

  if (!(page && typeof page.pushOperators === "function" &&
        P.pushGraphicsState && P.popGraphicsState && P.clip && P.endPath &&
        P.moveTo && P.lineTo && P.closePath)) {
    try { console.warn("[tts-svg-pdf] pdf-lib clipping operators unavailable; SVG clip-path omitted", { clipId }); } catch {}
    return false;
  }

  const ops = [P.pushGraphicsState()];

  if (clipDef.kind === "rect") {
    const x = clipDef.x;
    const y = clipDef.y;
    const w = clipDef.w;
    const h = clipDef.h;
    if (!(w > 0 && h > 0)) return false;
    const pts = [
      ttsSvgPdfPointToPdfOperatorCoords(ttsSvgPdfMatrixPoint(matrix, x, y), stageH),
      ttsSvgPdfPointToPdfOperatorCoords(ttsSvgPdfMatrixPoint(matrix, x + w, y), stageH),
      ttsSvgPdfPointToPdfOperatorCoords(ttsSvgPdfMatrixPoint(matrix, x + w, y + h), stageH),
      ttsSvgPdfPointToPdfOperatorCoords(ttsSvgPdfMatrixPoint(matrix, x, y + h), stageH)
    ];
    ops.push(P.moveTo(pts[0].x, pts[0].y));
    ops.push(P.lineTo(pts[1].x, pts[1].y));
    ops.push(P.lineTo(pts[2].x, pts[2].y));
    ops.push(P.lineTo(pts[3].x, pts[3].y));
    ops.push(P.closePath());
  } else {
    try { console.warn("[tts-svg-pdf] non-rect clipPath omitted", { clipId }); } catch {}
    return false;
  }

  ops.push(P.clip());
  ops.push(P.endPath());
  page.pushOperators(...ops);
  return true;
}

function ttsSvgPdfCanUseOperators(){
  const P = window.PDFLib || {};
  return !!(
    P.pushGraphicsState && P.popGraphicsState && P.concatTransformationMatrix &&
    P.clip && P.endPath && P.moveTo && P.lineTo && P.closePath
  );
}

async function ttsDrawSvgDomNodeToPdf(node, pdfDoc, page, matrix, inherited, stageH, clipPathMap, isRootSvg = false){
  if (!node || node.nodeType !== 1) return;
  const tag = String(node.localName || "").toLowerCase();
  if (tag === "defs" || tag === "clippath" || tag === "title" || tag === "desc") return;

  const ownMatrix = ttsSvgPdfNodeMatrix(node, isRootSvg);
  const nextMatrix = ttsSvgPdfMatrixMultiply(matrix, ownMatrix);
  const opacityAttr = ttsSvgPdfAttr(node, "opacity", null);
  const nextOpacity = inherited.opacity * (opacityAttr == null ? 1 : ttsSvgPdfClamp(Number(opacityAttr), 0, 1));
  const nextStyle = {
    fill: ttsSvgPdfAttr(node, "fill", inherited.fill),
    stroke: ttsSvgPdfAttr(node, "stroke", inherited.stroke),
    strokeWidth: ttsSvgPdfAttr(node, "stroke-width", inherited.strokeWidth),
    opacity: nextOpacity,
  };

  const didPushClip = ttsSvgPdfPushClipForCurrentNode(node, page, nextMatrix, clipPathMap, stageH);
  try {
    if (tag === "path" || tag === "rect" || tag === "line"){
      const d = tag === "path" ? String(node.getAttribute("d") || "") : (tag === "rect" ? ttsSvgPdfRectPath(node) : ttsSvgPdfLinePath(node));
      if (d.trim()){
        const transformedD = ttsSvgPdfTransformPathDataToPdfPath(d, nextMatrix);
        const fill = ttsSvgPdfColor(nextStyle.fill, nextStyle.opacity);
        const stroke = ttsSvgPdfColor(nextStyle.stroke, nextStyle.opacity);
        const scaleForStroke = ttsSvgPdfMatrixApproxScale(nextMatrix);
        const borderWidth = Math.max(0, ttsSvgPdfNumber(nextStyle.strokeWidth, 1) * scaleForStroke * TTS_SVG_PDF_PT_PER_PX);
        const opts = { x: 0, y: stageH * TTS_SVG_PDF_PT_PER_PX };
        if (fill) { opts.color = fill.color; opts.opacity = fill.opacity; }
        if (stroke && borderWidth > 0) { opts.borderColor = stroke.color; opts.borderOpacity = stroke.opacity; opts.borderWidth = borderWidth; }
        if (transformedD.trim() && (fill || (stroke && borderWidth > 0))){
          page.drawSvgPath(transformedD, opts);
        }
      }
      return;
    }

    for (const child of Array.from(node.childNodes || [])){
      await ttsDrawSvgDomNodeToPdf(child, pdfDoc, page, nextMatrix, nextStyle, stageH, clipPathMap, false);
    }
  } finally {
    if (didPushClip) {
      try { page.pushOperators(window.PDFLib.popGraphicsState()); } catch (_) {}
    }
  }
}

async function ttsSvgTextToPdfBlob(svgText){
  if (!window.PDFLib) throw new Error("pdf-lib is not loaded. Check ./vendor/pdf-lib.min.js is available.");
  if (typeof window.PDFLib.PDFDocument?.create !== "function") throw new Error("pdf-lib PDFDocument is unavailable.");
  if (!ttsSvgPdfCanUseOperators()) throw new Error("pdf-lib operator helpers are unavailable; cannot preserve SVG clip paths in PDF.");

  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  const parseErr = doc.querySelector("parsererror");
  if (parseErr) throw new Error("SVG could not be parsed for PDF export.");
  const rootSvg = doc.documentElement;
  const vb = ttsSvgPdfNumberList(rootSvg.getAttribute("viewBox"));
  const stageW = Math.max(1, ttsSvgPdfNumber(rootSvg.getAttribute("width"), vb.length >= 4 ? vb[2] : 1));
  const stageH = Math.max(1, ttsSvgPdfNumber(rootSvg.getAttribute("height"), vb.length >= 4 ? vb[3] : 1));
  const pdfDoc = await window.PDFLib.PDFDocument.create();
  const page = pdfDoc.addPage([stageW * TTS_SVG_PDF_PT_PER_PX, stageH * TTS_SVG_PDF_PT_PER_PX]);
  const clipPathMap = ttsSvgPdfBuildClipPathMap(doc);
  await ttsDrawSvgDomNodeToPdf(rootSvg, pdfDoc, page, [1, 0, 0, 1, 0, 0], { fill: "black", stroke: "none", strokeWidth: 1, opacity: 1 }, stageH, clipPathMap, true);
  const bytes = await pdfDoc.save();
  return new Blob([bytes], { type: "application/pdf" });
}

async function buildCurrentVectorSvgBlob({ includeHalo = true } = {}) {
  vectorDiag("buildCurrentVectorSvgBlob START", { includeHalo });
  const exporter = await ensureVectorExporterReady();
  const plan = await buildCurrentVectorExportPlan({ includeHalo });
  const args = {
    plan,
    paddingPx: Math.max(18, Math.ceil(getFontPx() * 0.20)),
    fallbackWidthPx: outCanvas?.width || null,
    fallbackHeightPx: outCanvas?.height || null,
    debugWasm: getVectorWasmDebugEnabled(),
    filename: `${getExportFilenameBase()}-vector.svg`
  };
  vectorDiag("exportTextToSvgBlob args", {
    paddingPx: args.paddingPx,
    fallbackWidthPx: args.fallbackWidthPx,
    fallbackHeightPx: args.fallbackHeightPx,
    debugWasm: args.debugWasm,
    filename: args.filename,
    exporterClipScale: exporter?.literalCartoucheRuleClipScale,
    exporterClipStrategy: exporter?.literalCartoucheRuleClipStrategy
  });
  const rawBlob = await exporter.exportTextToSvgBlob(args);
  // Insert the optional full-stage background before all exported vector
  // content. PNG rasterizes this SVG and PDF converts this same SVG DOM,
  // so all three export formats share the identical background rectangle.
  const backgroundBlob = await injectBackgroundRectIntoSvgBlob(rawBlob);
  // SVG coordinates from exportTextToSvgBlob already include the exporter padding.
  // Do not apply the PDF half-padding correction here; PNG is rasterized
  // from this same SVG, so SVG/PNG must use the unshifted rectangle boxes.
  const blob = await injectUnknownHighlightRectsIntoSvgBlob(backgroundBlob, plan, { exportPaddingPx: 0 });
  vectorDiag("buildCurrentVectorSvgBlob END", { blobSize: blob?.size, blobType: blob?.type });
  return blob;
}

async function exportRenderedToVectorSvg() {
  vectorDiag("Download SVG click START");
  const svgBlob = await buildCurrentVectorSvgBlob({ includeHalo: true });
  downloadBlobAsFile(svgBlob, `${getExportFilenameBase()}-vector.svg`);
  vectorDiag("Download SVG click END");
}

async function exportRenderedToVectorPng() {
  vectorDiag("Download PNG via SVG START");
  const svgBlob = await buildCurrentVectorSvgBlob({ includeHalo: true });
  const pngBlob = await svgBlobToPngBlob(svgBlob, { scale: 1 });
  vectorDiag("Download PNG via SVG END", { pngBlobSize: pngBlob?.size });
  downloadBlobAsFile(pngBlob, `${getExportFilenameBase()}-vector.png`);
}

async function exportRenderedToVectorPdf() {
  vectorDiag("Download PDF via SVG path conversion START");
  await ensurePdfLibLoaded();
  if (typeof window.PDFLib?.PDFDocument?.create !== "function") throw new Error("pdf-lib PDFDocument is unavailable.");

  const svgBlob = await buildCurrentVectorSvgBlob({ includeHalo: true });
  const svgText = await svgBlob.text();
  window.__TTS_VECTOR_DEBUG_LAST_PDF_SVG_TEXT__ = svgText;

  const pathElementCount = (svgText.match(/<path\b/g) || []).length;
  vectorDiag("PDF source SVG shared with SVG export", {
    byteLength: svgBlob.size,
    charLength: svgText.length,
    containsPath: svgText.includes("<path"),
    pathElementCount,
    containsClipPath: svgText.includes("clipPath")
  });

  if (!pathElementCount) {
    throw new Error("PDF vector export aborted: source SVG contains no <path> elements.");
  }

  // Keep PDF vector. Do not rasterize SVG to PNG here.
  // SVG export writes the SVG path data directly.
  // PNG export rasterizes that SVG because PNG is a bitmap format.
  // PDF export converts that same SVG DOM into PDF path operators.
  const pdfBlob = await ttsSvgTextToPdfBlob(svgText);
  downloadBlobAsFile(pdfBlob, `${getExportFilenameBase()}-vector.pdf`);
  vectorDiag("Download PDF via SVG path conversion END", {
    svgBlobSize: svgBlob?.size,
    pdfBlobSize: pdfBlob?.size,
    pathElementCount
  });
}

let _autoRenderTimer = null;
function scheduleAutoRender() {
  if (_autoRenderTimer) clearTimeout(_autoRenderTimer);
  _autoRenderTimer = setTimeout(async () => {
    try { await renderFromTextarea(); }
    catch (e) { console.warn("[auto-render] failed:", e); }
  }, 90);
}


// ============================================================
// IndexedDB: persist last text input for #appTextIn
// - autosave (debounced)
// - restore on page load
// ============================================================

const TEXT_DRAFT_DB = "text-to-sitelen";
const TEXT_DRAFT_STORE = "kv";
const TEXT_DRAFT_KEY = "draft:textIn:v1";

function openTextDraftDb(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(TEXT_DRAFT_DB, 1);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TEXT_DRAFT_STORE)){
        db.createObjectStore(TEXT_DRAFT_STORE);
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetTextDraft(){
  const db = await openTextDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TEXT_DRAFT_STORE, "readonly");
    const store = tx.objectStore(TEXT_DRAFT_STORE);
    const req = store.get(TEXT_DRAFT_KEY);

    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);

    tx.oncomplete = () => db.close();
    tx.onerror = () => { try { db.close(); } catch {} };
  });
}

async function idbSetTextDraft(value){
  const db = await openTextDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TEXT_DRAFT_STORE, "readwrite");
    const store = tx.objectStore(TEXT_DRAFT_STORE);
    const req = store.put(String(value ?? ""), TEXT_DRAFT_KEY);

    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);

    tx.oncomplete = () => db.close();
    tx.onerror = () => { try { db.close(); } catch {} };
  });
}

// Debounced autosave
let _autoSaveTimer = null;
function scheduleAutoSaveTextDraft(value){
  if (_autoSaveTimer) clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(() => {
    idbSetTextDraft(value).catch((e) => console.warn("[idb autosave] failed:", e));
  }, 250);
}

const FloatingTextInEditor = {
  root: null,
  header: null,
  title: null,
  ta: null,
  closeBtn: null,
  popBtn: null,

  isOpen: false,
  sourceTextarea: null,

  dragging: false,
  dragPointerId: null,
  startX: 0,
  startY: 0,
  startLeft: 0,
  startTop: 0,

  suppressSync: false,
};

function clampFloatingTextInEditorToViewport() {
  const S = FloatingTextInEditor;
  if (!S.root) return;

  const rect = S.root.getBoundingClientRect();
  const maxLeft = Math.max(0, window.innerWidth - rect.width);
  const maxTop  = Math.max(0, window.innerHeight - rect.height);

  const curLeft = parseFloat(S.root.style.left || "0");
  const curTop  = parseFloat(S.root.style.top || "0");

  S.root.style.left = `${Math.max(0, Math.min(curLeft, maxLeft))}px`;
  S.root.style.top  = `${Math.max(0, Math.min(curTop, maxTop))}px`;
}

function syncFloatingTextInEditorFromSource(value) {
  const S = FloatingTextInEditor;
  if (!S.isOpen || !S.ta) return;
  if (S.suppressSync) return;

  const v = String(value ?? "");
  if (S.ta.value === v) return;

  S.suppressSync = true;
  S.ta.value = v;
  S.suppressSync = false;
}

function closeFloatingTextInEditor() {
  const S = FloatingTextInEditor;
  if (!S.root) return;

  S.root.classList.remove("show");
  S.root.setAttribute("aria-hidden", "true");
  S.isOpen = false;
}

function openFloatingTextInEditor() {
  const S = FloatingTextInEditor;
  if (!S.root || !S.ta || !S.sourceTextarea) return;

  S.isOpen = true;
  if (S.title) S.title.textContent = "Input";
  S.ta.value = String(S.sourceTextarea.value || "");

  S.root.classList.add("show");
  S.root.setAttribute("aria-hidden", "false");
  clampFloatingTextInEditorToViewport();

  S.ta.focus();
}

function initFloatingTextInEditor() {
  const S = FloatingTextInEditor;

  S.root = document.getElementById("appFloatingTextInEditor");
  S.header = document.getElementById("appFloatingTextInEditorHeader");
  S.title = document.getElementById("appFloatingTextInEditorTitle");
  S.ta = document.getElementById("appFloatingTextInEditorTextarea");
  S.closeBtn = document.getElementById("appBtnCloseFloatingTextInEditor");
  S.popBtn = document.getElementById("appBtnPopoutTextIn");
  S.sourceTextarea = elTextIn;

  if (!S.root || !S.header || !S.ta || !S.sourceTextarea) return;

  if (S.popBtn) {
    S.popBtn.addEventListener("click", () => {
      if (S.isOpen) closeFloatingTextInEditor();
      else openFloatingTextInEditor();
    });
  }

  const bigToggleBtn = document.getElementById("appBtnTogglePopoutMain");
  if (bigToggleBtn) {
    bigToggleBtn.addEventListener("click", () => {
      if (S.isOpen) closeFloatingTextInEditor();
      else openFloatingTextInEditor();
    });
  }

  if (S.closeBtn) {
    S.closeBtn.addEventListener("click", () => closeFloatingTextInEditor());
      // Optional: stop the header drag handler from grabbing this pointerdown
    S.closeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  }

  // Main -> popup sync
  S.sourceTextarea.addEventListener("input", () => {
    syncFloatingTextInEditorFromSource(S.sourceTextarea.value);

    // NEW: autosave draft to IndexedDB (debounced)
    scheduleAutoSaveTextDraft(S.sourceTextarea.value);

    // Auto feedback on typing
    scheduleAutoRender();
  });

  // Popup -> main sync
  S.ta.addEventListener("input", () => {
    if (!S.sourceTextarea) return;
    if (S.suppressSync) return;

    S.suppressSync = true;
    S.sourceTextarea.value = S.ta.value;
    S.suppressSync = false;

    // Trigger the main textarea listeners (autosave + autorender + popup sync)
    S.sourceTextarea.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // Dragging (pointer-based)
  S.header.addEventListener("pointerdown", (e) => {
    // If the user clicked an interactive control in the header (Close button),
    // do NOT begin dragging and do NOT preventDefault (otherwise click is cancelled).
    if (e.target && e.target.closest && e.target.closest("button, a, input, select, textarea")) {
      return;
    }

    // Only left click / primary contact
    if (e.button != null && e.button !== 0) return;

    S.dragging = true;
    S.dragPointerId = e.pointerId;

    const rect = S.root.getBoundingClientRect();
    S.startLeft = rect.left;
    S.startTop = rect.top;
    S.startX = e.clientX;
    S.startY = e.clientY;

    S.header.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });

  S.header.addEventListener("pointermove", (e) => {
    if (!S.dragging) return;
    if (S.dragPointerId != null && e.pointerId !== S.dragPointerId) return;

    const dx = e.clientX - S.startX;
    const dy = e.clientY - S.startY;

    S.root.style.left = `${S.startLeft + dx}px`;
    S.root.style.top  = `${S.startTop + dy}px`;
    clampFloatingTextInEditorToViewport();
  });

  function stopDrag(e) {
    if (!S.dragging) return;
    if (e && S.dragPointerId != null && e.pointerId !== S.dragPointerId) return;

    S.dragging = false;
    if (S.dragPointerId != null) {
      S.header.releasePointerCapture?.(S.dragPointerId);
    }
    S.dragPointerId = null;
  }

  S.header.addEventListener("pointerup", stopDrag);
  S.header.addEventListener("pointercancel", stopDrag);

  window.addEventListener("resize", () => clampFloatingTextInEditorToViewport());
}


function insertTextAtTextareaSelection(textarea, insertedText) {
  if (!textarea) return false;

  const text = String(insertedText ?? "");
  if (!text) return false;

  const value = String(textarea.value ?? "");
  const start = Number.isInteger(textarea.selectionStart) ? textarea.selectionStart : value.length;
  const end = Number.isInteger(textarea.selectionEnd) ? textarea.selectionEnd : start;
  const scrollTop = textarea.scrollTop;
  const scrollLeft = textarea.scrollLeft;

  textarea.setRangeText(text, start, end, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));

  try { textarea.focus({ preventScroll: true }); }
  catch { textarea.focus(); }
  textarea.scrollTop = scrollTop;
  textarea.scrollLeft = scrollLeft;
  return true;
}

function wireVulgarFractionInsertButtons() {
  const buttons = document.querySelectorAll(".vulgarFractionInsertButton[data-vulgar-fraction][data-vulgar-fraction-target]");

  buttons.forEach((button) => {
    // Preserve the textarea's selection/caret on pointer activation. Keyboard
    // activation still works normally and uses the textarea's retained selection.
    button.addEventListener("pointerdown", (event) => {
      if (event.button == null || event.button === 0) event.preventDefault();
    });

    button.addEventListener("click", () => {
      const targetId = button.dataset.vulgarFractionTarget;
      const fraction = button.dataset.vulgarFraction;
      const textarea = targetId ? document.getElementById(targetId) : null;
      insertTextAtTextareaSelection(textarea, fraction);
    });
  });
}

function applyNewInputTextWithPipeline(newText) {
  // Always write into the source textarea (#appTextIn), then trigger the existing pipeline:
  // - pop-out sync
  // - IndexedDB autosave (debounced)
  // - auto-render (debounced)
  elTextIn.value = String(newText ?? "");
  elTextIn.dispatchEvent(new Event("input", { bubbles: true }));
}

function getExportFilenameBase() {
  // You can make this smarter if you want (e.g. include date/time)
  return "sitelen-input";
}

function wireImportExportButtons() {
  const btnImportMain = document.getElementById("appBtnImportTextMain");
  const btnExportMain = document.getElementById("appBtnExportTextMain");
  const btnImportPop  = document.getElementById("appBtnImportTextPop");
  const btnExportPop  = document.getElementById("appBtnExportTextPop");

  const filePick = document.getElementById("appFilePickTextIn");
  if (!filePick) return;

  // Shared import routine (uses hidden <input type="file">)
  async function doImport() {
    // If there is already content, confirm overwrite
    const cur = String(elTextIn.value ?? "");
    if (cur.trim().length > 0) {
      const ok = confirm("Replace the current input text with the contents of a .txt file?");
      if (!ok) return;
    }

    // Reset so selecting the same file twice still triggers change
    filePick.value = "";
    filePick.click();
  }

  filePick.addEventListener("change", async () => {
    try {
      const f = filePick.files && filePick.files[0];
      if (!f) return;

      const txt = await readFileAsText(f);
      applyNewInputTextWithPipeline(txt);
      announceStatus("Imported text file.");
    } catch (e) {
      showAlertAndAnnounce(e?.message ?? String(e));
    } finally {
      filePick.value = "";
    }
  });

  // Export routine
  function doExport() {
    const txt = String(elTextIn.value ?? "");
    const filename = `${getExportFilenameBase()}.txt`;
    downloadTextAsFile(txt, { filename });
    announceStatus("Exported text file.");
  }

  btnImportMain?.addEventListener("click", doImport);
  btnImportPop?.addEventListener("click", doImport);

  btnExportMain?.addEventListener("click", doExport);
  btnExportPop?.addEventListener("click", doExport);
}


btnRender.addEventListener("click", async () => {
  try { await renderFromTextarea(); }
  catch (e) { showAlertAndAnnounce(e?.message ?? String(e)); }
});

btnDownload.addEventListener("click", async () => {
  try {
    await exportRenderedToVectorPng();
    announceStatus("Downloaded PNG from SVG vector paths. Diagnostics were logged to the console.");
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});


const btnDownloadSvg = document.getElementById("appBtnDownloadSvg");
const btnDownloadPdf = document.getElementById("appBtnDownloadPdf");
const btnDownloadWav = document.getElementById("appBtnDownloadWav");
const btnDownloadUnicodeJson = document.getElementById("appBtnDownloadUnicodeJson");

btnDownloadSvg?.addEventListener("click", async () => {
  try {
    await exportRenderedToVectorSvg();
    announceStatus("Downloaded SVG. Diagnostics were logged to the console.");
  } catch(e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});

btnDownloadPdf?.addEventListener("click", async () => {
  try{
    await exportRenderedToVectorPdf();
    announceStatus("Downloaded PDF from SVG vector paths. Diagnostics were logged to the console.");
  } catch(e){
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});

btnDownloadWav?.addEventListener("click", async () => {
  try {
    await downloadInputTranscriptWav();
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});

btnDownloadUnicodeJson?.addEventListener("click", async () => {
  try {
    await exportRenderedToUnicodeJson();
    announceStatus("Downloaded Unicode JSON.");
  } catch (e) {
    showAlertAndAnnounce(e?.message ?? String(e));
  }
});

const vectorDebugToggle = document.getElementById("appVectorWasmDebugEnable");
vectorDebugToggle?.addEventListener("change", () => {
  setVectorWasmDebugEnabled(vectorDebugToggle.checked, { persist: true });
  try { console.info("[vector-export] debugWasm", getVectorWasmDebugEnabled()); } catch {}
});


function setQueryParamOnLink(a, key, value) {
  if (!a) return;
  try {
    const u = new URL(a.getAttribute("href"), window.location.href);
    u.searchParams.set(key, value);
    a.setAttribute("href", u.pathname + "?" + u.searchParams.toString() + u.hash);
  } catch (e) {
    console.warn("[link] failed to set query param:", e);
  }
}

function updateExternalLinksWithCartoucheDisplay() {
  const mode = getNanpaLinjanMode();

  const calc = document.getElementById("appCalculatorLink");
  const rend = document.getElementById("appRendererLink");

  setQueryParamOnLink(calc, "cartoucheDisplay", mode);
  setQueryParamOnLink(rend, "cartoucheDisplay", mode);
}

function wireCartoucheDisplayLinks() {
  updateExternalLinksWithCartoucheDisplay();

  const radios = document.querySelectorAll('input[name="appNlMode"]');
  radios.forEach(r => {
    r.addEventListener("change", () => {
      updateExternalLinksWithCartoucheDisplay();
    });
  });

  const linkIds = ["appCalculatorLink", "appRendererLink"];
  for (const id of linkIds) {
    const a = document.getElementById(id);
    if (!a) continue;
    a.addEventListener("click", () => {
      updateExternalLinksWithCartoucheDisplay();
    });
  }
}

const DEFAULT_TP_TEXT = `toki&pona`;

const FONT_MANIFEST_URL = "./fonts/preloaded-font-pairs.manifest.json?v=19";

// A stalled request or browser database must not block the page forever.
const FONT_MANIFEST_TIMEOUT_MS = 15000;
const STARTUP_DB_TIMEOUT_MS = 5000;
function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} did not respond.`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

// Font menu and saved font choice. Downloads the manifest but no font files.
async function restoreFontSelection() {
  try {
    const manifest = await withTimeout(
      window.__ttsFontManifestFetch || fetchFontManifest(), FONT_MANIFEST_TIMEOUT_MS, "The font manifest");
    await withTimeout(
      sitelenFontController.registerManifestPairs({ manifest, manifestUrl: FONT_MANIFEST_URL }),
      STARTUP_DB_TIMEOUT_MS, "The font database");
  } catch (err) {
    // Offline or missing manifest: cached pairs and the static presets remain.
    console.warn("[fonts] manifest unavailable:", err);
  }
  try {
    // Matching cached pairs replace their site URLs; uploaded pairs are added.
    await withTimeout(
      sitelenFontController.hydrateDynamicPresetsFromDb({ force: true }), STARTUP_DB_TIMEOUT_MS, "The font database");
  } catch (err) {
    console.warn("[fonts] stored font pairs unavailable:", err);
  }
  applyScriptPresetFromStorage();
  applyTextFontOptionFromStorage();
}

async function fetchFontManifest() {
  const res = await fetch(FONT_MANIFEST_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`Font manifest request failed (${res.status}).`);
  return await res.json();
}

async function restoreTextDraft() {
  // Restore last draft from IndexedDB unless a ?text= / ?input= query param is supplying input.
  if (readDefaultInputFromQuery() != null || !elTextIn) return;
  try {
    // On a timeout the box stays empty, so a saved draft is not overwritten.
    const saved = await withTimeout(idbGetTextDraft(), STARTUP_DB_TIMEOUT_MS, "The draft database");
    if (saved != null && String(saved).length > 0) {
      elTextIn.value = String(saved);
      syncFloatingTextInEditorFromSource(elTextIn.value);
    } else {
      // Nothing saved -> set default sample
      elTextIn.value = DEFAULT_TP_TEXT;
      elTextIn.dispatchEvent(new Event("input", { bubbles: true }));
    }
  } catch (e) {
    console.warn("[idb restore] failed:", e);
  }
}

async function loadProperNamePageMap() {
  try {
    pageMap = await withTimeout(
      CartoucheApi.open({ lookup: true, nanpaParser: NanpaParser }).then(api => api.resolvePageMap()),
      STARTUP_DB_TIMEOUT_MS, "The proper-name database");
    try {
      ttsPrepareLog("PAGEMAP_LOADED", {
        pageMapSize: pageMap?.size ?? null,
        pageMapHasNemen: pageMap?.has?.("Nemen") ?? null,
        pageMapValueNemen: pageMap?.has?.("Nemen") ? ttsPrepareSummarizeMapValue(pageMap.get("Nemen")) : null,
        sampleKeys: Array.from(pageMap?.keys?.() || []).slice(0, 50)
      });
    } catch {}
  } catch (e) {
    console.warn('CartoucheApi load failed, continuing without:', e);
  }
}

function logInitialPageState() {
  vectorDiag("initial page state", {
    imports: VECTOR_DIAG_IMPORTS,
    activePreset: safeCloneForLog(getActiveFontPreset()),
    activeFontPairSettings: safeCloneForLog(getActiveFontPairSettings()),
    fontRoles: safeCloneForLog(buildFontRoles()),
    rendererSignature: getRendererSignature(),
    outCanvas: { width: outCanvas?.width, height: outCanvas?.height },
    localStorage: Object.fromEntries([
      "tpScriptPreset", "tpTextFontOption", "tpFontPx", "tpHaloEnabled", "tpHaloWidthPx",
      "tpHaloHex", "tpBackgroundEnabled", "tpBackgroundHex", "tpNasinNanpaPonaFormatting",
      "tpSilenceTeToAudio", "tpSoundOutPhonotacticUnknownWords", "tpInterpretDoubleQuotesAsTeTo",
      "tpBreakLinesAtFullStops"
    ].map(key => [key, localStorage.getItem(key)]))
  });
}

async function initializeTextToSitelenPage() {
  const scriptSelect = getScriptPresetSelect();
  const textFontSelect = getTextFontSelect();
  try {
    await sitelenFontController.ready;
    // The font menus are completed below; until then a choice could be lost.
    if (scriptSelect) scriptSelect.disabled = true;
    if (textFontSelect) textFontSelect.disabled = true;

    // --- 1. Everything that needs no font. The page is usable after this.
    initRenderOptionsPanel();
    initNotesPanel();
    initRenderedLatinPanel();

    applyNanpaLinjanModeFromQueryOrStorage();
    applyFontPxFromQueryOrStorage();
    applyAlignFromStorage();
    applyDefaultInputFromQuery();
    applyNumericCartoucheAbbrevFromStorage();
    applyNumericCartoucheSpacersFromStorage();
    applyNanpaRelaxedModeFromStorage();
    applyDisplayNanpaFormatFromStorage();
    applyParseHeaderGlyphsFromStorage();
    applyNasinNanpaPonaFormattingFromStorage();
    applyAudioParserFlagsFromStorage();
    applyBreakLinesAtFullStopsFromStorage();
    applyEnableHexParsingFromStorage();
    applyEnableBinaryParsingFromStorage();
    applyCopyFontSpecificCodesFromStorage();
    applySpacingPresetFromStorage();

    initFgColorControls();
    initBackgroundControls();
    initHaloControls();
    initTextAudioControls();
    initVectorWasmDebugControl();

    wireFgColorControls();
    wireBackgroundControls();
    wireHaloControls();
    wireNanpaLinjanModeRadios();
    wireFontSizeSelect();
    wireAlignSelect();
    wireSpacingPresetSelect();
    wireScriptPresetSelect();
    wireTextFontSelect();
    wireNumericCartoucheAbbrevToggle();
    wireNumericCartoucheSpacersToggle();
    wireNanpaRelaxedModeSelect();
    wireDisplayNanpaFormatToggle();
    wireParseHeaderGlyphsToggle();
    wireNasinNanpaPonaFormattingToggle();
    wireAudioParserFlags();
    wireBreakLinesAtFullStopsToggle();
    wireEnableHexParsingToggle();
    wireEnableBinaryParsingToggle();
    wireCopyFontSpecificCodesToggle();
    wireCartoucheDisplayLinks();
    wireTextAudioControls();
    wireRenderedUnicodeCopy();

    // The draft must be in place before the user can type over it.
    await restoreTextDraft();
    setFontLoadStatus("Loading font…", { busy: true });
    announceStatus("Loading fonts…");
  } catch (err) {
    console.error("[startup] page setup failed:", err);
  } finally {
    hideStartupLoading();
  }

  // --- 2. Which font, and which proper names. Renders wait for this.
  try {
    await Promise.all([restoreFontSelection(), loadProperNamePageMap()]);
  } catch (err) {
    console.error("[startup] font selection failed:", err);
  } finally {
    if (scriptSelect) scriptSelect.disabled = false;
    if (textFontSelect) textFontSelect.disabled = false;
    markStartupStateReady();
  }

  // --- 3. First render, loading exactly the fonts this text uses.
  clearTimeout(_autoRenderTimer);
  try {
    await renderFromTextarea();
  } catch (e) {
    console.warn("[startup] first render failed:", e);
    setFontLoadStatus(e?.message ?? String(e));
  }

  // --- 4. Exports, audio and the font cache, once the text is on screen.
  try { logInitialPageState(); } catch {} // diagnostics only; storage may be blocked
  runWhenIdle(() => {
    startVectorExporterLoadInBackground();
    return Promise.all([loadAudioModules(), cacheActiveFontPair()]);
  });
}

// Initialize pop-out editor after the DOM has been parsed.
initFloatingTextInEditor();
wireImportExportButtons();
wireVulgarFractionInsertButtons();

initializeTextToSitelenPage().catch((error) => {
  console.error("[startup] initialization failed", error);
  try {
    setStartupLoadingMessage("The page could not finish loading.");
    const reloadButton = document.getElementById("loadingVeilReload");
    if (reloadButton) reloadButton.hidden = false;
  } catch {}
});
