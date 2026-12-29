const SitelenRenderer = (() => {
  let __coreReady = null;
  let __coreHost = null;

  // Bridge references to helpers defined inside the preserved core scope
  let __bridgeGetFontPx = null;
  let __bridgeMixedNumericDisplay = null;
  let __bridgeWordGapForPx = null;
  let __bridgePushGapIfNeeded = null;
  let __bridgeMakeRunElementFromCodepoints = null;
  let __bridgeParseTextSegmentToElements = null;
  let __bridgeParseQuoteSegmentToElements = null;
  let __bridgeParseInterpretedQuoteSegmentToElements = null;
  let __bridgeParseBracketSegmentToElements = null;
  let __bridgeFontsReadyForPx = null;
  let __bridgeWarmUpCanvasFontsOnce = null;
  let __bridgeRenderAllLinesToCanvas = null;
  let __bridgeDrawTextWithOptionalHalo = null;
  let __bridgeNormalizeTpGlyphKey = null;
  let __bridgeWordToUcsurCp = null;
  let __bridgeEmitRawUcsurCodepointsWithOptionalManualTallies = null;


  let __nanpaDebugSeq = 0;

  function nanpaDebugIsEnabled() {
    // Always-on instrumentation for diagnosing nanpa-linja-n numeric cartouche
    // parsing/render-run issues. No console setup calls are required.
    return true;
  }

  function nanpaDebugSafe(value, depth = 0) {
    if (value == null) return value;
    if (depth > 4) return "[max-depth]";
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
    if (Array.isArray(value)) return value.slice(0, 80).map(v => nanpaDebugSafe(v, depth + 1));
    if (typeof value === "object") {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (k === "canvas") { out[k] = "[canvas]"; continue; }
        if (k === "_element") { out[k] = nanpaDebugSafe(v, depth + 1); continue; }
        out[k] = nanpaDebugSafe(v, depth + 1);
      }
      return out;
    }
    return String(value);
  }

  function nanpaDebugEmit(label, payload = {}) {
    if (!nanpaDebugIsEnabled()) return;
    const entry = {
      seq: ++__nanpaDebugSeq,
      label: String(label || "nanpa-debug"),
      ts: new Date().toISOString(),
      payload: nanpaDebugSafe(payload)
    };
    try {
      globalThis.__NANPA_DEBUG_LOGS__ = globalThis.__NANPA_DEBUG_LOGS__ || [];
      globalThis.__NANPA_DEBUG_LOGS__.push(entry);
      if (globalThis.__NANPA_DEBUG_LOGS__.length > 2000) globalThis.__NANPA_DEBUG_LOGS__.shift();
    } catch (_) {}
    try { /* console.log(`[nanpa-debug:${entry.seq}] ${entry.label}`, entry.payload); */ } catch (_) {}
  }

  function nanpaDebugTable(label, rows) {
    if (!nanpaDebugIsEnabled()) return;
    nanpaDebugEmit(label, { rows });
    try { /* console.table(rows); */ } catch (_) {}
  }

  function nanpaDebugCps(cps) {
    return Array.from(cps || []).map(cp => {
      const n = Number(cp);
      return Number.isFinite(n) ? ("U+" + n.toString(16).toUpperCase().padStart(4, "0")) : String(cp);
    });
  }

  function nanpaDebugElementSummary(el) {
    if (!el || typeof el !== "object") return el;
    return {
      type: el.type || null,
      sourceText: el.sourceText ?? null,
      sourceStart: el.sourceStart ?? null,
      sourceEnd: el.sourceEnd ?? null,
      sourceKind: el.sourceKind ?? null,
      sourceSegmentIndex: el.sourceSegmentIndex ?? null,
      fontFamily: el.fontFamily || null,
      fontRole: el.fontRole || null,
      w: el.w ?? null,
      h: el.h ?? null,
      cp: el.cp != null ? nanpaDebugCps([el.cp])[0] : null,
      cps: Array.isArray(el.cps) ? nanpaDebugCps(el.cps) : null,
      manualTallies: Array.isArray(el.manualTallies) ? el.manualTallies.slice() : null,
      isLiteralCartouche: !!el.isLiteralCartouche,
      isQuoted: !!el.isQuoted,
      isUnrecognized: !!el.isUnrecognized
    };
  }

  try {
    globalThis.enableNanpaDebug = function enableNanpaDebug() {
      globalThis.__NANPA_DEBUG__ = true;
      try { globalThis.localStorage && globalThis.localStorage.setItem("nanpaDebug", "1"); } catch (_) {}
      // console.log("[nanpa-debug] enabled");
    };
    globalThis.disableNanpaDebug = function disableNanpaDebug() {
      globalThis.__NANPA_DEBUG__ = false;
      try { globalThis.localStorage && globalThis.localStorage.removeItem("nanpaDebug"); } catch (_) {}
      // console.log("[nanpa-debug] disabled");
    };
    globalThis.clearNanpaDebugLogs = function clearNanpaDebugLogs() {
      globalThis.__NANPA_DEBUG_LOGS__ = [];
      __nanpaDebugSeq = 0;
      // console.log("[nanpa-debug] logs cleared");
    };
    globalThis.copyNanpaDebugLogs = function copyNanpaDebugLogs() {
      const text = JSON.stringify(globalThis.__NANPA_DEBUG_LOGS__ || [], null, 2);
      if (globalThis.navigator?.clipboard?.writeText) {
        globalThis.navigator.clipboard.writeText(text).then(() => { /* console.log("[nanpa-debug] logs copied to clipboard"); */ });
      } else {
        // console.log(text);
      }
      return text;
    };
  } catch (_) {}

  nanpaDebugEmit("debug:init", {
    alwaysOn: true,
    note: "Nanpa parser/renderer debug logs are enabled automatically. Reproduce the render and copy console output."
  });


  function ensureDomReady() {
    if (document.body) return Promise.resolve();
    return new Promise((resolve) => {
      window.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
    });
  }

  function buildHiddenScaffold() {
    if (__coreHost) return __coreHost;
    const host = document.createElement('div');
    host.setAttribute('data-sitelen-renderer-core', 'true');
    host.style.cssText = 'position:fixed;left:-100000px;top:-100000px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    host.innerHTML = `
      <div id="srStatus" role="status"></div>
      <input id="fgPick" type="color" value="#111111" />
      <input id="haloPick" type="color" value="#FFFFFF" />
      <input id="haloEnable" type="checkbox" />
      <select id="haloWidthSel"><option value="0" selected>0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option></select>
      <select id="fontSizeSel">${[8,10,12,14,16,20,24,28,32,36,40,44,48,56,64,72,80,88,96,104,120,144].map(v => `<option value="${v}" ${v===56?'selected':''}>${v}</option>`).join('')}</select>
      <select id="alignSel"><option value="left" selected>left</option><option value="center">center</option><option value="right">right</option></select>
      <label><input type="radio" name="nlMode" value="traditional" checked />traditional</label>
      <label><input type="radio" name="nlMode" value="uniform" />uniform</label>
      <textarea id="textIn"></textarea>
      <canvas id="outCanvas" width="1" height="1"></canvas>
      <button id="btnRender" type="button">render</button>
      <button id="btnDownloadPng" type="button">png</button>
      <button id="btnDownloadPdf" type="button">pdf</button>
      <button id="btnImportTextMain" type="button">import</button>
      <button id="btnExportTextMain" type="button">export</button>
      <button id="btnImportTextPop" type="button">import</button>
      <button id="btnExportTextPop" type="button">export</button>
      <button id="btnPopoutTextIn" type="button">pop</button>
      <button id="btnCloseFloatingTextInEditor" type="button">close</button>
      <button id="btnTogglePopoutMain" type="button">toggle</button>
      <input id="filePickTextIn" type="file" />
      <a id="calculatorLink" href="#"></a>
      <a id="rendererLink" href="#"></a>
      <div id="floatingTextInEditor"></div>
      <div id="floatingTextInEditorHeader"></div>
      <textarea id="floatingTextInEditorTextarea"></textarea>
      <div id="floatingTextInEditorTitle"></div>
    `;
    document.body.appendChild(host);
    __coreHost = host;
    return host;
  }

  function parseCssSize(value, basePx) {
    if (value == null || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const s = String(value).trim();
    if (!s) return null;
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
    const em = s.match(/^(-?\d+(?:\.\d+)?)em$/i);
    if (em) return Number(em[1]) * basePx;
    const px = s.match(/^(-?\d+(?:\.\d+)?)px$/i);
    if (px) return Number(px[1]);
    return null;
  }

  function parseImgArgs(argText) {
    const parts = [];
    let cur = '';
    let quote = null;
    let esc = false;
    let depth = 0;
    for (let i = 0; i < argText.length; i++) {
      const ch = argText[i];
      if (esc) { cur += ch; esc = false; continue; }
      if (ch === '\\') { cur += ch; esc = true; continue; }
      if (quote) {
        cur += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '(') { depth++; cur += ch; continue; }
      if (ch === ')') { if (depth > 0) depth--; cur += ch; continue; }
      if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());

    const stripQuotes = (v) => {
      const s = String(v ?? '').trim();
      if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) {
        return s.slice(1, -1);
      }
      return s;
    };

    const out = { src: '', w: null, h: null, alt: null, valign: 'baseline', wriggle: 8, transparent: true };
    if (parts.length === 0) return out;
    const first = parts[0];
    if (first.includes('=')) {
      // handled below
    } else {
      out.src = stripQuotes(first);
    }

    for (const p of parts.slice(out.src ? 1 : 0)) {
      const eq = p.indexOf('=');
      if (eq < 0) continue;
      const key = p.slice(0, eq).trim();
      const val = stripQuotes(p.slice(eq + 1).trim());
      if (key === 'src') out.src = val;
      else if (key === 'w') out.w = val;
      else if (key === 'h') out.h = val;
      else if (key === 'alt') out.alt = val;
      else if (key === 'valign') out.valign = val;
      else if (key === 'wriggle') out.wriggle = Number(val);
      else if (key === 'transparent') out.transparent = !/^(false|0|no|off)$/i.test(String(val));
    }
    return out;
  }

  function isBackslashEscapedAt(text, index) {
    const s = String(text ?? '');
    let count = 0;
    for (let i = Number(index) - 1; i >= 0 && s[i] === '\\'; i--) count += 1;
    return (count % 2) === 1;
  }

  // Mixed-cartouche syntax (Fairfax V3). Quotation delimiters are lexical,
  // not part of the spoken head. Canonical stored heads retain ASCII quotes.
  // Fixed V5 supported WHATWG repertoire. No network or DOM HTML decoding.
  const HTML_CARTOUCHE_REFERENCES = new Map([["&AElig;",198],["&AMP;",38],["&Aacute;",193],["&Abreve;",258],["&Acirc;",194],["&Agrave;",192],["&Alpha;",913],["&Amacr;",256],["&And;",10835],["&Aogon;",260],["&Aopf;",120120],["&Aring;",197],["&Assign;",8788],["&Atilde;",195],["&Auml;",196],["&Backslash;",8726],["&Barv;",10983],["&Because;",8757],["&Bernoullis;",8492],["&Beta;",914],["&Bopf;",120121],["&Bscr;",8492],["&Bumpeq;",8782],["&COPY;",169],["&Cacute;",262],["&Cap;",8914],["&CapitalDifferentialD;",8517],["&Cayleys;",8493],["&Ccaron;",268],["&Ccedil;",199],["&Ccirc;",264],["&Cconint;",8752],["&Cdot;",266],["&Cedilla;",184],["&CenterDot;",183],["&Cfr;",8493],["&Chi;",935],["&CircleDot;",8857],["&CircleMinus;",8854],["&CirclePlus;",8853],["&CircleTimes;",8855],["&ClockwiseContourIntegral;",8754],["&CloseCurlyDoubleQuote;",8221],["&CloseCurlyQuote;",8217],["&Colon;",8759],["&Colone;",10868],["&Congruent;",8801],["&Conint;",8751],["&ContourIntegral;",8750],["&Copf;",8450],["&Coproduct;",8720],["&CounterClockwiseContourIntegral;",8755],["&Cross;",10799],["&Cup;",8915],["&CupCap;",8781],["&DD;",8517],["&Dagger;",8225],["&Darr;",8609],["&Dashv;",10980],["&Dcaron;",270],["&Del;",8711],["&Delta;",916],["&DiacriticalAcute;",180],["&DiacriticalGrave;",96],["&Diamond;",8900],["&DifferentialD;",8518],["&Dopf;",120123],["&Dot;",168],["&DotEqual;",8784],["&DoubleContourIntegral;",8751],["&DoubleDot;",168],["&DoubleDownArrow;",8659],["&DoubleLeftArrow;",8656],["&DoubleLeftRightArrow;",8660],["&DoubleLeftTee;",10980],["&DoubleRightArrow;",8658],["&DoubleRightTee;",8872],["&DoubleUpArrow;",8657],["&DoubleUpDownArrow;",8661],["&DoubleVerticalBar;",8741],["&DownArrow;",8595],["&DownArrowUpArrow;",8693],["&DownLeftVector;",8637],["&DownRightVector;",8641],["&DownTee;",8868],["&DownTeeArrow;",8615],["&Downarrow;",8659],["&Dstrok;",272],["&ENG;",330],["&ETH;",208],["&Eacute;",201],["&Ecaron;",282],["&Ecirc;",202],["&Edot;",278],["&Egrave;",200],["&Element;",8712],["&Emacr;",274],["&Eogon;",280],["&Eopf;",120124],["&Epsilon;",917],["&Equal;",10869],["&EqualTilde;",8770],["&Equilibrium;",8652],["&Escr;",8496],["&Esim;",10867],["&Eta;",919],["&Euml;",203],["&Exists;",8707],["&ExponentialE;",8519],["&Fopf;",120125],["&ForAll;",8704],["&Fouriertrf;",8497],["&Fscr;",8497],["&GT;",62],["&Gamma;",915],["&Gammad;",988],["&Gbreve;",286],["&Gcedil;",290],["&Gcirc;",284],["&Gdot;",288],["&Gg;",8921],["&Gopf;",120126],["&GreaterEqual;",8805],["&GreaterEqualLess;",8923],["&GreaterFullEqual;",8807],["&GreaterGreater;",10914],["&GreaterLess;",8823],["&GreaterSlantEqual;",10878],["&GreaterTilde;",8819],["&Gt;",8811],["&Hat;",94],["&Hcirc;",292],["&Hfr;",8460],["&HilbertSpace;",8459],["&Hopf;",8461],["&Hscr;",8459],["&Hstrok;",294],["&HumpDownHump;",8782],["&HumpEqual;",8783],["&IJlig;",306],["&Iacute;",205],["&Icirc;",206],["&Idot;",304],["&Ifr;",8465],["&Igrave;",204],["&Im;",8465],["&Imacr;",298],["&ImaginaryI;",8520],["&Implies;",8658],["&Int;",8748],["&Integral;",8747],["&Intersection;",8898],["&Iogon;",302],["&Iopf;",120128],["&Iota;",921],["&Iscr;",8464],["&Itilde;",296],["&Iuml;",207],["&Jcirc;",308],["&Jopf;",120129],["&Kappa;",922],["&Kcedil;",310],["&Kopf;",120130],["&LT;",60],["&Lacute;",313],["&Lambda;",923],["&Lang;",10218],["&Laplacetrf;",8466],["&Larr;",8606],["&Lcaron;",317],["&Lcedil;",315],["&LeftAngleBracket;",10216],["&LeftArrow;",8592],["&LeftArrowBar;",8676],["&LeftArrowRightArrow;",8646],["&LeftDoubleBracket;",10214],["&LeftDownVector;",8643],["&LeftRightArrow;",8596],["&LeftTee;",8867],["&LeftTeeArrow;",8612],["&LeftTriangle;",8882],["&LeftTriangleBar;",10703],["&LeftTriangleEqual;",8884],["&LeftUpVector;",8639],["&LeftVector;",8636],["&Leftarrow;",8656],["&Leftrightarrow;",8660],["&LessEqualGreater;",8922],["&LessFullEqual;",8806],["&LessGreater;",8822],["&LessLess;",10913],["&LessSlantEqual;",10877],["&LessTilde;",8818],["&Ll;",8920],["&Lleftarrow;",8666],["&Lmidot;",319],["&Lopf;",120131],["&LowerLeftArrow;",8601],["&LowerRightArrow;",8600],["&Lscr;",8466],["&Lsh;",8624],["&Lstrok;",321],["&Lt;",8810],["&MediumSpace;",8287],["&Mellintrf;",8499],["&MinusPlus;",8723],["&Mopf;",120132],["&Mscr;",8499],["&Mu;",924],["&Nacute;",323],["&Ncaron;",327],["&Ncedil;",325],["&NestedGreaterGreater;",8811],["&NestedLessLess;",8810],["&NonBreakingSpace;",160],["&Nopf;",8469],["&Not;",10988],["&NotCongruent;",8802],["&NotCupCap;",8813],["&NotDoubleVerticalBar;",8742],["&NotElement;",8713],["&NotEqual;",8800],["&NotExists;",8708],["&NotGreater;",8815],["&NotGreaterEqual;",8817],["&NotGreaterLess;",8825],["&NotGreaterTilde;",8821],["&NotLeftTriangle;",8938],["&NotLeftTriangleEqual;",8940],["&NotLess;",8814],["&NotLessEqual;",8816],["&NotLessGreater;",8824],["&NotLessTilde;",8820],["&NotPrecedes;",8832],["&NotPrecedesSlantEqual;",8928],["&NotReverseElement;",8716],["&NotRightTriangle;",8939],["&NotRightTriangleEqual;",8941],["&NotSquareSubsetEqual;",8930],["&NotSquareSupersetEqual;",8931],["&NotSubsetEqual;",8840],["&NotSucceeds;",8833],["&NotSucceedsSlantEqual;",8929],["&NotSupersetEqual;",8841],["&NotTilde;",8769],["&NotTildeEqual;",8772],["&NotTildeFullEqual;",8775],["&NotTildeTilde;",8777],["&NotVerticalBar;",8740],["&Ntilde;",209],["&Nu;",925],["&OElig;",338],["&Oacute;",211],["&Ocirc;",212],["&Odblac;",336],["&Ograve;",210],["&Omacr;",332],["&Omega;",937],["&Omicron;",927],["&Oopf;",120134],["&OpenCurlyDoubleQuote;",8220],["&OpenCurlyQuote;",8216],["&Or;",10836],["&Oslash;",216],["&Otilde;",213],["&Otimes;",10807],["&Ouml;",214],["&OverBar;",8254],["&PartialD;",8706],["&Phi;",934],["&Pi;",928],["&PlusMinus;",177],["&Poincareplane;",8460],["&Popf;",8473],["&Pr;",10939],["&Precedes;",8826],["&PrecedesEqual;",10927],["&PrecedesSlantEqual;",8828],["&PrecedesTilde;",8830],["&Prime;",8243],["&Product;",8719],["&Proportion;",8759],["&Proportional;",8733],["&Psi;",936],["&QUOT;",34],["&Qopf;",8474],["&REG;",174],["&Racute;",340],["&Rang;",10219],["&Rarr;",8608],["&Rcaron;",344],["&Rcedil;",342],["&Re;",8476],["&ReverseElement;",8715],["&ReverseEquilibrium;",8651],["&Rfr;",8476],["&Rho;",929],["&RightAngleBracket;",10217],["&RightArrow;",8594],["&RightArrowBar;",8677],["&RightArrowLeftArrow;",8644],["&RightDoubleBracket;",10215],["&RightDownVector;",8642],["&RightTee;",8866],["&RightTeeArrow;",8614],["&RightTriangle;",8883],["&RightTriangleBar;",10704],["&RightTriangleEqual;",8885],["&RightUpVector;",8638],["&RightVector;",8640],["&Rightarrow;",8658],["&Ropf;",8477],["&Rrightarrow;",8667],["&Rscr;",8475],["&Rsh;",8625],["&RuleDelayed;",10740],["&Sacute;",346],["&Sc;",10940],["&Scaron;",352],["&Scedil;",350],["&Scirc;",348],["&ShortDownArrow;",8595],["&ShortLeftArrow;",8592],["&ShortRightArrow;",8594],["&ShortUpArrow;",8593],["&Sigma;",931],["&SmallCircle;",8728],["&Sopf;",120138],["&Sqrt;",8730],["&SquareIntersection;",8851],["&SquareSubset;",8847],["&SquareSubsetEqual;",8849],["&SquareSuperset;",8848],["&SquareSupersetEqual;",8850],["&SquareUnion;",8852],["&Star;",8902],["&Sub;",8912],["&Subset;",8912],["&SubsetEqual;",8838],["&Succeeds;",8827],["&SucceedsEqual;",10928],["&SucceedsSlantEqual;",8829],["&SucceedsTilde;",8831],["&SuchThat;",8715],["&Sum;",8721],["&Sup;",8913],["&Superset;",8835],["&SupersetEqual;",8839],["&Supset;",8913],["&THORN;",222],["&TRADE;",8482],["&Tau;",932],["&Tcaron;",356],["&Tcedil;",354],["&Therefore;",8756],["&Theta;",920],["&ThinSpace;",8201],["&Tilde;",8764],["&TildeEqual;",8771],["&TildeFullEqual;",8773],["&TildeTilde;",8776],["&Topf;",120139],["&Tstrok;",358],["&Uacute;",218],["&Uarr;",8607],["&Ubreve;",364],["&Ucirc;",219],["&Udblac;",368],["&Ugrave;",217],["&Umacr;",362],["&UnderBar;",95],["&Union;",8899],["&UnionPlus;",8846],["&Uogon;",370],["&Uopf;",120140],["&UpArrow;",8593],["&UpArrowDownArrow;",8645],["&UpDownArrow;",8597],["&UpTee;",8869],["&UpTeeArrow;",8613],["&Uparrow;",8657],["&Updownarrow;",8661],["&UpperLeftArrow;",8598],["&UpperRightArrow;",8599],["&Upsi;",978],["&Upsilon;",933],["&Uring;",366],["&Utilde;",360],["&Uuml;",220],["&VDash;",8875],["&Vbar;",10987],["&Vdash;",8873],["&Vdashl;",10982],["&Vee;",8897],["&Verbar;",8214],["&Vert;",8214],["&VerticalBar;",8739],["&VerticalLine;",124],["&VerticalTilde;",8768],["&VeryThinSpace;",8202],["&Vopf;",120141],["&Vvdash;",8874],["&Wcirc;",372],["&Wedge;",8896],["&Wopf;",120142],["&Xi;",926],["&Xopf;",120143],["&Yacute;",221],["&Ycirc;",374],["&Yopf;",120144],["&Yuml;",376],["&Zacute;",377],["&Zcaron;",381],["&Zdot;",379],["&Zeta;",918],["&Zfr;",8488],["&Zopf;",8484],["&aacute;",225],["&abreve;",259],["&ac;",8766],["&acd;",8767],["&acirc;",226],["&acute;",180],["&aelig;",230],["&agrave;",224],["&alefsym;",8501],["&aleph;",8501],["&alpha;",945],["&amacr;",257],["&amalg;",10815],["&amp;",38],["&and;",8743],["&andand;",10837],["&andd;",10844],["&andslope;",10840],["&andv;",10842],["&ang;",8736],["&ange;",10660],["&angle;",8736],["&angmsd;",8737],["&angmsdaa;",10664],["&angmsdab;",10665],["&angmsdac;",10666],["&angmsdad;",10667],["&angmsdae;",10668],["&angmsdaf;",10669],["&angmsdag;",10670],["&angmsdah;",10671],["&angrt;",8735],["&angrtvb;",8894],["&angrtvbd;",10653],["&angsph;",8738],["&angst;",197],["&aogon;",261],["&aopf;",120146],["&ap;",8776],["&apE;",10864],["&apacir;",10863],["&ape;",8778],["&apid;",8779],["&apos;",39],["&approx;",8776],["&approxeq;",8778],["&aring;",229],["&ast;",42],["&asymp;",8776],["&asympeq;",8781],["&atilde;",227],["&auml;",228],["&awconint;",8755],["&awint;",10769],["&bNot;",10989],["&backcong;",8780],["&backepsilon;",1014],["&backprime;",8245],["&backsim;",8765],["&backsimeq;",8909],["&barvee;",8893],["&bcong;",8780],["&bdquo;",8222],["&becaus;",8757],["&because;",8757],["&bemptyv;",10672],["&bepsi;",1014],["&bernou;",8492],["&beta;",946],["&beth;",8502],["&between;",8812],["&bigcap;",8898],["&bigcup;",8899],["&bigodot;",10752],["&bigoplus;",10753],["&bigotimes;",10754],["&bigsqcup;",10758],["&biguplus;",10756],["&bigvee;",8897],["&bigwedge;",8896],["&blacklozenge;",10731],["&bopf;",120147],["&bot;",8869],["&bottom;",8869],["&bowtie;",8904],["&boxbox;",10697],["&boxminus;",8863],["&boxplus;",8862],["&boxtimes;",8864],["&bprime;",8245],["&brvbar;",166],["&bsemi;",8271],["&bsim;",8765],["&bsime;",8909],["&bsol;",92],["&bsolb;",10693],["&bsolhsub;",10184],["&bull;",8226],["&bullet;",8226],["&bump;",8782],["&bumpE;",10926],["&bumpe;",8783],["&bumpeq;",8783],["&cacute;",263],["&cap;",8745],["&capand;",10820],["&capbrcup;",10825],["&capcap;",10827],["&capcup;",10823],["&capdot;",10816],["&caret;",8257],["&ccaps;",10829],["&ccaron;",269],["&ccedil;",231],["&ccirc;",265],["&ccups;",10828],["&ccupssm;",10832],["&cdot;",267],["&cedil;",184],["&cemptyv;",10674],["&cent;",162],["&centerdot;",183],["&chi;",967],["&cirE;",10691],["&circeq;",8791],["&circlearrowleft;",8634],["&circlearrowright;",8635],["&circledR;",174],["&circledast;",8859],["&circledcirc;",8858],["&circleddash;",8861],["&cire;",8791],["&cirfnint;",10768],["&cirmid;",10991],["&cirscir;",10690],["&colon;",58],["&colone;",8788],["&coloneq;",8788],["&comma;",44],["&commat;",64],["&comp;",8705],["&compfn;",8728],["&complement;",8705],["&complexes;",8450],["&cong;",8773],["&congdot;",10861],["&conint;",8750],["&copf;",120148],["&coprod;",8720],["&copy;",169],["&copysr;",8471],["&crarr;",8629],["&csub;",10959],["&csube;",10961],["&csup;",10960],["&csupe;",10962],["&ctdot;",8943],["&cuepr;",8926],["&cuesc;",8927],["&cularr;",8630],["&cup;",8746],["&cupbrcap;",10824],["&cupcap;",10822],["&cupcup;",10826],["&cupdot;",8845],["&cupor;",10821],["&curarr;",8631],["&curlyeqprec;",8926],["&curlyeqsucc;",8927],["&curlyvee;",8910],["&curlywedge;",8911],["&curren;",164],["&curvearrowleft;",8630],["&curvearrowright;",8631],["&cuvee;",8910],["&cuwed;",8911],["&cwconint;",8754],["&cwint;",8753],["&dArr;",8659],["&dagger;",8224],["&daleth;",8504],["&darr;",8595],["&dash;",8208],["&dashv;",8867],["&dcaron;",271],["&dd;",8518],["&ddagger;",8225],["&ddarr;",8650],["&ddotseq;",10871],["&deg;",176],["&delta;",948],["&demptyv;",10673],["&dharl;",8643],["&dharr;",8642],["&diam;",8900],["&diamond;",8900],["&die;",168],["&digamma;",989],["&disin;",8946],["&div;",247],["&divide;",247],["&divideontimes;",8903],["&divonx;",8903],["&dollar;",36],["&dopf;",120149],["&doteq;",8784],["&doteqdot;",8785],["&dotminus;",8760],["&dotplus;",8724],["&dotsquare;",8865],["&downarrow;",8595],["&downdownarrows;",8650],["&downharpoonleft;",8643],["&downharpoonright;",8642],["&dsol;",10742],["&dstrok;",273],["&dtdot;",8945],["&duarr;",8693],["&dwangle;",10662],["&eDDot;",10871],["&eDot;",8785],["&eacute;",233],["&easter;",10862],["&ecaron;",283],["&ecir;",8790],["&ecirc;",234],["&ecolon;",8789],["&edot;",279],["&ee;",8519],["&efDot;",8786],["&eg;",10906],["&egrave;",232],["&egs;",10902],["&egsdot;",10904],["&el;",10905],["&ell;",8467],["&els;",10901],["&elsdot;",10903],["&emacr;",275],["&empty;",8709],["&emptyset;",8709],["&emptyv;",8709],["&emsp13;",8196],["&emsp14;",8197],["&emsp;",8195],["&eng;",331],["&ensp;",8194],["&eogon;",281],["&eopf;",120150],["&epar;",8917],["&eparsl;",10723],["&eplus;",10865],["&epsi;",949],["&epsilon;",949],["&epsiv;",1013],["&eqcirc;",8790],["&eqcolon;",8789],["&eqsim;",8770],["&eqslantgtr;",10902],["&eqslantless;",10901],["&equals;",61],["&equest;",8799],["&equiv;",8801],["&equivDD;",10872],["&eqvparsl;",10725],["&erDot;",8787],["&escr;",8495],["&esdot;",8784],["&esim;",8770],["&eta;",951],["&eth;",240],["&euml;",235],["&euro;",8364],["&excl;",33],["&exist;",8707],["&expectation;",8496],["&exponentiale;",8519],["&fallingdotseq;",8786],["&ffilig;",64259],["&fflig;",64256],["&ffllig;",64260],["&filig;",64257],["&fllig;",64258],["&fnof;",402],["&fopf;",120151],["&forall;",8704],["&fork;",8916],["&forkv;",10969],["&fpartint;",10765],["&frac12;",189],["&frac14;",188],["&frac34;",190],["&frasl;",8260],["&gE;",8807],["&gEl;",10892],["&gacute;",501],["&gamma;",947],["&gammad;",989],["&gap;",10886],["&gbreve;",287],["&gcirc;",285],["&gdot;",289],["&ge;",8805],["&gel;",8923],["&geq;",8805],["&geqq;",8807],["&geqslant;",10878],["&ges;",10878],["&gescc;",10921],["&gesdot;",10880],["&gesdoto;",10882],["&gesdotol;",10884],["&gesles;",10900],["&gg;",8811],["&ggg;",8921],["&gimel;",8503],["&gl;",8823],["&glE;",10898],["&gla;",10917],["&glj;",10916],["&gnE;",8809],["&gnap;",10890],["&gnapprox;",10890],["&gne;",10888],["&gneq;",10888],["&gneqq;",8809],["&gnsim;",8935],["&gopf;",120152],["&grave;",96],["&gscr;",8458],["&gsim;",8819],["&gsime;",10894],["&gsiml;",10896],["&gt;",62],["&gtcc;",10919],["&gtcir;",10874],["&gtdot;",8919],["&gtlPar;",10645],["&gtquest;",10876],["&gtrapprox;",10886],["&gtrdot;",8919],["&gtreqless;",8923],["&gtreqqless;",10892],["&gtrless;",8823],["&gtrsim;",8819],["&hArr;",8660],["&hairsp;",8202],["&half;",189],["&hamilt;",8459],["&harr;",8596],["&harrw;",8621],["&hbar;",8463],["&hcirc;",293],["&hellip;",8230],["&hercon;",8889],["&hoarr;",8703],["&homtht;",8763],["&hookleftarrow;",8617],["&hookrightarrow;",8618],["&hopf;",120153],["&horbar;",8213],["&hslash;",8463],["&hstrok;",295],["&hybull;",8259],["&hyphen;",8208],["&iacute;",237],["&icirc;",238],["&iexcl;",161],["&iff;",8660],["&igrave;",236],["&ii;",8520],["&iiiint;",10764],["&iiint;",8749],["&iinfin;",10716],["&iiota;",8489],["&ijlig;",307],["&imacr;",299],["&image;",8465],["&imagline;",8464],["&imagpart;",8465],["&imath;",305],["&imof;",8887],["&imped;",437],["&in;",8712],["&incare;",8453],["&infin;",8734],["&infintie;",10717],["&inodot;",305],["&int;",8747],["&intcal;",8890],["&integers;",8484],["&intercal;",8890],["&intlarhk;",10775],["&intprod;",10812],["&iogon;",303],["&iopf;",120154],["&iota;",953],["&iprod;",10812],["&iquest;",191],["&isin;",8712],["&isinE;",8953],["&isindot;",8949],["&isins;",8948],["&isinsv;",8947],["&isinv;",8712],["&itilde;",297],["&iuml;",239],["&jcirc;",309],["&jmath;",567],["&jopf;",120155],["&kappa;",954],["&kappav;",1008],["&kcedil;",311],["&kgreen;",312],["&kopf;",120156],["&lAarr;",8666],["&lArr;",8656],["&lE;",8806],["&lEg;",10891],["&lacute;",314],["&laemptyv;",10676],["&lagran;",8466],["&lambda;",955],["&lang;",10216],["&langd;",10641],["&langle;",10216],["&lap;",10885],["&laquo;",171],["&larr;",8592],["&larrb;",8676],["&larrhk;",8617],["&larrlp;",8619],["&larrtl;",8610],["&lat;",10923],["&late;",10925],["&lbrace;",123],["&lbrack;",91],["&lbrke;",10635],["&lbrksld;",10639],["&lbrkslu;",10637],["&lcaron;",318],["&lcedil;",316],["&lcub;",123],["&ldquo;",8220],["&ldquor;",8222],["&ldsh;",8626],["&le;",8804],["&leftarrow;",8592],["&leftarrowtail;",8610],["&leftharpoondown;",8637],["&leftharpoonup;",8636],["&leftleftarrows;",8647],["&leftrightarrow;",8596],["&leftrightarrows;",8646],["&leftrightharpoons;",8651],["&leftrightsquigarrow;",8621],["&leftthreetimes;",8907],["&leg;",8922],["&leq;",8804],["&leqq;",8806],["&leqslant;",10877],["&les;",10877],["&lescc;",10920],["&lesdot;",10879],["&lesdoto;",10881],["&lesdotor;",10883],["&lesges;",10899],["&lessapprox;",10885],["&lessdot;",8918],["&lesseqgtr;",8922],["&lesseqqgtr;",10891],["&lessgtr;",8822],["&lesssim;",8818],["&lg;",8822],["&lgE;",10897],["&lhard;",8637],["&lharu;",8636],["&ll;",8810],["&llarr;",8647],["&lmidot;",320],["&lnE;",8808],["&lnap;",10889],["&lnapprox;",10889],["&lne;",10887],["&lneq;",10887],["&lneqq;",8808],["&lnsim;",8934],["&loang;",10220],["&loarr;",8701],["&lobrk;",10214],["&looparrowleft;",8619],["&looparrowright;",8620],["&lopar;",10629],["&lopf;",120157],["&loplus;",10797],["&lotimes;",10804],["&lowast;",8727],["&lowbar;",95],["&lozf;",10731],["&lpar;",40],["&lparlt;",10643],["&lrarr;",8646],["&lrhar;",8651],["&lrtri;",8895],["&lsaquo;",8249],["&lsh;",8624],["&lsim;",8818],["&lsime;",10893],["&lsimg;",10895],["&lsqb;",91],["&lsquo;",8216],["&lsquor;",8218],["&lstrok;",322],["&lt;",60],["&ltcc;",10918],["&ltcir;",10873],["&ltdot;",8918],["&lthree;",8907],["&ltimes;",8905],["&ltquest;",10875],["&ltrPar;",10646],["&ltrie;",8884],["&mDDot;",8762],["&macr;",175],["&map;",8614],["&mapsto;",8614],["&mapstodown;",8615],["&mapstoleft;",8612],["&mapstoup;",8613],["&mcomma;",10793],["&mdash;",8212],["&measuredangle;",8737],["&mho;",8487],["&micro;",181],["&mid;",8739],["&midast;",42],["&midcir;",10992],["&middot;",183],["&minus;",8722],["&minusb;",8863],["&minusd;",8760],["&minusdu;",10794],["&mlcp;",10971],["&mldr;",8230],["&mnplus;",8723],["&models;",8871],["&mopf;",120158],["&mp;",8723],["&mstpos;",8766],["&mu;",956],["&multimap;",8888],["&mumap;",8888],["&nLeftarrow;",8653],["&nLeftrightarrow;",8654],["&nRightarrow;",8655],["&nVDash;",8879],["&nVdash;",8878],["&nabla;",8711],["&nacute;",324],["&nap;",8777],["&napos;",329],["&napprox;",8777],["&naturals;",8469],["&nbsp;",160],["&ncap;",10819],["&ncaron;",328],["&ncedil;",326],["&ncong;",8775],["&ncup;",10818],["&ndash;",8211],["&ne;",8800],["&neArr;",8663],["&nearr;",8599],["&nearrow;",8599],["&nequiv;",8802],["&nexist;",8708],["&nexists;",8708],["&nge;",8817],["&ngeq;",8817],["&ngsim;",8821],["&ngt;",8815],["&ngtr;",8815],["&nhArr;",8654],["&nharr;",8622],["&nhpar;",10994],["&ni;",8715],["&nis;",8956],["&nisd;",8954],["&niv;",8715],["&nlArr;",8653],["&nlarr;",8602],["&nldr;",8229],["&nle;",8816],["&nleftarrow;",8602],["&nleftrightarrow;",8622],["&nleq;",8816],["&nless;",8814],["&nlsim;",8820],["&nlt;",8814],["&nltri;",8938],["&nltrie;",8940],["&nmid;",8740],["&nopf;",120159],["&not;",172],["&notin;",8713],["&notinva;",8713],["&notinvb;",8951],["&notinvc;",8950],["&notni;",8716],["&notniva;",8716],["&notnivb;",8958],["&notnivc;",8957],["&npar;",8742],["&nparallel;",8742],["&npolint;",10772],["&npr;",8832],["&nprcue;",8928],["&nprec;",8832],["&nrArr;",8655],["&nrarr;",8603],["&nrightarrow;",8603],["&nrtri;",8939],["&nrtrie;",8941],["&nsc;",8833],["&nsccue;",8929],["&nshortmid;",8740],["&nshortparallel;",8742],["&nsim;",8769],["&nsime;",8772],["&nsimeq;",8772],["&nsmid;",8740],["&nspar;",8742],["&nsqsube;",8930],["&nsqsupe;",8931],["&nsub;",8836],["&nsube;",8840],["&nsubseteq;",8840],["&nsucc;",8833],["&nsup;",8837],["&nsupe;",8841],["&nsupseteq;",8841],["&ntgl;",8825],["&ntilde;",241],["&ntlg;",8824],["&ntriangleleft;",8938],["&ntrianglelefteq;",8940],["&ntriangleright;",8939],["&ntrianglerighteq;",8941],["&nu;",957],["&num;",35],["&numero;",8470],["&numsp;",8199],["&nvDash;",8877],["&nvdash;",8876],["&nvinfin;",10718],["&nwArr;",8662],["&nwarr;",8598],["&nwarrow;",8598],["&oacute;",243],["&oast;",8859],["&ocir;",8858],["&ocirc;",244],["&odash;",8861],["&odblac;",337],["&odiv;",10808],["&odot;",8857],["&odsold;",10684],["&oelig;",339],["&ofcir;",10687],["&ograve;",242],["&ogt;",10689],["&ohbar;",10677],["&ohm;",937],["&oint;",8750],["&olarr;",8634],["&olcir;",10686],["&olcross;",10683],["&oline;",8254],["&olt;",10688],["&omacr;",333],["&omega;",969],["&omicron;",959],["&omid;",10678],["&ominus;",8854],["&oopf;",120160],["&opar;",10679],["&operp;",10681],["&oplus;",8853],["&or;",8744],["&orarr;",8635],["&ord;",10845],["&order;",8500],["&orderof;",8500],["&ordf;",170],["&ordm;",186],["&origof;",8886],["&oror;",10838],["&orslope;",10839],["&orv;",10843],["&oscr;",8500],["&oslash;",248],["&osol;",8856],["&otilde;",245],["&otimes;",8855],["&otimesas;",10806],["&ouml;",246],["&par;",8741],["&para;",182],["&parallel;",8741],["&parsim;",10995],["&parsl;",11005],["&part;",8706],["&percnt;",37],["&period;",46],["&permil;",8240],["&perp;",8869],["&pertenk;",8241],["&phi;",966],["&phiv;",981],["&phmmat;",8499],["&pi;",960],["&pitchfork;",8916],["&piv;",982],["&planck;",8463],["&planckh;",8462],["&plankv;",8463],["&plus;",43],["&plusacir;",10787],["&plusb;",8862],["&pluscir;",10786],["&plusdo;",8724],["&plusdu;",10789],["&pluse;",10866],["&plusmn;",177],["&plussim;",10790],["&plustwo;",10791],["&pm;",177],["&pointint;",10773],["&popf;",120161],["&pound;",163],["&pr;",8826],["&prE;",10931],["&prap;",10935],["&prcue;",8828],["&pre;",10927],["&prec;",8826],["&precapprox;",10935],["&preccurlyeq;",8828],["&preceq;",10927],["&precnapprox;",10937],["&precneqq;",10933],["&precnsim;",8936],["&precsim;",8830],["&prime;",8242],["&primes;",8473],["&prnE;",10933],["&prnap;",10937],["&prnsim;",8936],["&prod;",8719],["&prop;",8733],["&propto;",8733],["&prsim;",8830],["&prurel;",8880],["&psi;",968],["&puncsp;",8200],["&qint;",10764],["&qopf;",120162],["&qprime;",8279],["&quaternions;",8461],["&quatint;",10774],["&quest;",63],["&questeq;",8799],["&quot;",34],["&rAarr;",8667],["&rArr;",8658],["&racute;",341],["&radic;",8730],["&raemptyv;",10675],["&rang;",10217],["&rangd;",10642],["&range;",10661],["&rangle;",10217],["&raquo;",187],["&rarr;",8594],["&rarrb;",8677],["&rarrhk;",8618],["&rarrlp;",8620],["&rarrtl;",8611],["&rarrw;",8605],["&ratio;",8758],["&rationals;",8474],["&rbrace;",125],["&rbrack;",93],["&rbrke;",10636],["&rbrksld;",10638],["&rbrkslu;",10640],["&rcaron;",345],["&rcedil;",343],["&rcub;",125],["&rdquo;",8221],["&rdquor;",8221],["&rdsh;",8627],["&real;",8476],["&realine;",8475],["&realpart;",8476],["&reals;",8477],["&reg;",174],["&rhard;",8641],["&rharu;",8640],["&rho;",961],["&rhov;",1009],["&rightarrow;",8594],["&rightarrowtail;",8611],["&rightharpoondown;",8641],["&rightharpoonup;",8640],["&rightleftarrows;",8644],["&rightleftharpoons;",8652],["&rightrightarrows;",8649],["&rightsquigarrow;",8605],["&rightthreetimes;",8908],["&risingdotseq;",8787],["&rlarr;",8644],["&rlhar;",8652],["&rnmid;",10990],["&roang;",10221],["&roarr;",8702],["&robrk;",10215],["&ropar;",10630],["&ropf;",120163],["&roplus;",10798],["&rotimes;",10805],["&rpar;",41],["&rpargt;",10644],["&rppolint;",10770],["&rrarr;",8649],["&rsaquo;",8250],["&rsh;",8625],["&rsqb;",93],["&rsquo;",8217],["&rsquor;",8217],["&rthree;",8908],["&rtimes;",8906],["&rtrie;",8885],["&rtriltri;",10702],["&rx;",8478],["&sacute;",347],["&sbquo;",8218],["&sc;",8827],["&scE;",10932],["&scap;",10936],["&scaron;",353],["&sccue;",8829],["&sce;",10928],["&scedil;",351],["&scirc;",349],["&scnE;",10934],["&scnap;",10938],["&scnsim;",8937],["&scpolint;",10771],["&scsim;",8831],["&sdot;",8901],["&sdotb;",8865],["&sdote;",10854],["&seArr;",8664],["&searr;",8600],["&searrow;",8600],["&sect;",167],["&semi;",59],["&setminus;",8726],["&setmn;",8726],["&shortmid;",8739],["&shortparallel;",8741],["&sigma;",963],["&sigmaf;",962],["&sigmav;",962],["&sim;",8764],["&simdot;",10858],["&sime;",8771],["&simeq;",8771],["&simg;",10910],["&simgE;",10912],["&siml;",10909],["&simlE;",10911],["&simne;",8774],["&simplus;",10788],["&slarr;",8592],["&smallsetminus;",8726],["&smashp;",10803],["&smeparsl;",10724],["&smid;",8739],["&smt;",10922],["&smte;",10924],["&sol;",47],["&solb;",10692],["&sopf;",120164],["&spar;",8741],["&sqcap;",8851],["&sqcup;",8852],["&sqsub;",8847],["&sqsube;",8849],["&sqsubset;",8847],["&sqsubseteq;",8849],["&sqsup;",8848],["&sqsupe;",8850],["&sqsupset;",8848],["&sqsupseteq;",8850],["&srarr;",8594],["&ssetmn;",8726],["&sstarf;",8902],["&straightepsilon;",1013],["&straightphi;",981],["&strns;",175],["&sub;",8834],["&subE;",10949],["&subdot;",10941],["&sube;",8838],["&subedot;",10947],["&submult;",10945],["&subnE;",10955],["&subne;",8842],["&subplus;",10943],["&subset;",8834],["&subseteq;",8838],["&subseteqq;",10949],["&subsetneq;",8842],["&subsetneqq;",10955],["&subsim;",10951],["&subsub;",10965],["&subsup;",10963],["&succ;",8827],["&succapprox;",10936],["&succcurlyeq;",8829],["&succeq;",10928],["&succnapprox;",10938],["&succneqq;",10934],["&succnsim;",8937],["&succsim;",8831],["&sum;",8721],["&sup1;",185],["&sup2;",178],["&sup3;",179],["&sup;",8835],["&supE;",10950],["&supdot;",10942],["&supdsub;",10968],["&supe;",8839],["&supedot;",10948],["&suphsol;",10185],["&suphsub;",10967],["&supmult;",10946],["&supnE;",10956],["&supne;",8843],["&supplus;",10944],["&supset;",8835],["&supseteq;",8839],["&supseteqq;",10950],["&supsetneq;",8843],["&supsetneqq;",10956],["&supsim;",10952],["&supsub;",10964],["&supsup;",10966],["&swArr;",8665],["&swarr;",8601],["&swarrow;",8601],["&szlig;",223],["&tau;",964],["&tcaron;",357],["&tcedil;",355],["&there4;",8756],["&therefore;",8756],["&theta;",952],["&thetasym;",977],["&thetav;",977],["&thickapprox;",8776],["&thicksim;",8764],["&thinsp;",8201],["&thkap;",8776],["&thksim;",8764],["&thorn;",254],["&times;",215],["&timesb;",8864],["&timesbar;",10801],["&timesd;",10800],["&tint;",8749],["&top;",8868],["&topcir;",10993],["&topf;",120165],["&topfork;",10970],["&tprime;",8244],["&trade;",8482],["&trianglelefteq;",8884],["&triangleq;",8796],["&trianglerighteq;",8885],["&trie;",8796],["&triminus;",10810],["&triplus;",10809],["&trisb;",10701],["&tritime;",10811],["&tstrok;",359],["&twixt;",8812],["&twoheadleftarrow;",8606],["&twoheadrightarrow;",8608],["&uArr;",8657],["&uacute;",250],["&uarr;",8593],["&ubreve;",365],["&ucirc;",251],["&udarr;",8645],["&udblac;",369],["&ugrave;",249],["&uharl;",8639],["&uharr;",8638],["&umacr;",363],["&uml;",168],["&uogon;",371],["&uopf;",120166],["&uparrow;",8593],["&updownarrow;",8597],["&upharpoonleft;",8639],["&upharpoonright;",8638],["&uplus;",8846],["&upsi;",965],["&upsih;",978],["&upsilon;",965],["&upuparrows;",8648],["&uring;",367],["&utdot;",8944],["&utilde;",361],["&uuarr;",8648],["&uuml;",252],["&uwangle;",10663],["&vArr;",8661],["&vBar;",10984],["&vBarv;",10985],["&vDash;",8872],["&vangrt;",10652],["&varepsilon;",1013],["&varkappa;",1008],["&varnothing;",8709],["&varphi;",981],["&varpi;",982],["&varpropto;",8733],["&varr;",8597],["&varrho;",1009],["&varsigma;",962],["&vartheta;",977],["&vartriangleleft;",8882],["&vartriangleright;",8883],["&vdash;",8866],["&vee;",8744],["&veebar;",8891],["&veeeq;",8794],["&vellip;",8942],["&verbar;",124],["&vert;",124],["&vltri;",8882],["&vopf;",120167],["&vprop;",8733],["&vrtri;",8883],["&vzigzag;",10650],["&wcirc;",373],["&wedbar;",10847],["&wedge;",8743],["&wedgeq;",8793],["&weierp;",8472],["&wopf;",120168],["&wp;",8472],["&wr;",8768],["&wreath;",8768],["&xcap;",8898],["&xcup;",8899],["&xi;",958],["&xnis;",8955],["&xodot;",10752],["&xopf;",120169],["&xoplus;",10753],["&xotime;",10754],["&xsqcup;",10758],["&xuplus;",10756],["&xvee;",8897],["&xwedge;",8896],["&yacute;",253],["&ycirc;",375],["&yen;",165],["&yopf;",120170],["&yuml;",255],["&zacute;",378],["&zcaron;",382],["&zdot;",380],["&zeetrf;",8488],["&zeta;",950],["&zigrarr;",8669],["&zopf;",120171]]);
  const HTML_CARTOUCHE_PREFERRED = new Map([[8766,"&ac;"],[8776,"&ap;"],[8518,"&dd;"],[8519,"&ee;"],[10906,"&eg;"],[10905,"&el;"],[8807,"&gE;"],[8805,"&ge;"],[8811,"&gg;"],[8823,"&gl;"],[62,"&gt;"],[8520,"&ii;"],[8712,"&in;"],[8806,"&lE;"],[8804,"&le;"],[8822,"&lg;"],[8810,"&ll;"],[60,"&lt;"],[8723,"&mp;"],[956,"&mu;"],[8800,"&ne;"],[8715,"&ni;"],[957,"&nu;"],[8744,"&or;"],[960,"&pi;"],[177,"&pm;"],[8826,"&pr;"],[8478,"&rx;"],[8827,"&sc;"],[8472,"&wp;"],[8768,"&wr;"],[958,"&xi;"],[8517,"&DD;"],[8921,"&Gg;"],[8465,"&Im;"],[8920,"&Ll;"],[924,"&Mu;"],[925,"&Nu;"],[10836,"&Or;"],[928,"&Pi;"],[10939,"&Pr;"],[8476,"&Re;"],[10940,"&Sc;"],[926,"&Xi;"],[8767,"&acd;"],[38,"&amp;"],[8743,"&and;"],[8736,"&ang;"],[10864,"&apE;"],[8778,"&ape;"],[42,"&ast;"],[8869,"&bot;"],[8745,"&cap;"],[967,"&chi;"],[8746,"&cup;"],[176,"&deg;"],[168,"&die;"],[247,"&div;"],[10902,"&egs;"],[8467,"&ell;"],[10901,"&els;"],[331,"&eng;"],[951,"&eta;"],[240,"&eth;"],[10892,"&gEl;"],[10886,"&gap;"],[8923,"&gel;"],[10878,"&ges;"],[10898,"&glE;"],[10917,"&gla;"],[10916,"&glj;"],[8809,"&gnE;"],[10888,"&gne;"],[8660,"&iff;"],[8747,"&int;"],[10891,"&lEg;"],[10885,"&lap;"],[10923,"&lat;"],[8922,"&leg;"],[10877,"&les;"],[10897,"&lgE;"],[8808,"&lnE;"],[10887,"&lne;"],[8624,"&lsh;"],[8614,"&map;"],[8487,"&mho;"],[8739,"&mid;"],[8777,"&nap;"],[8817,"&nge;"],[8815,"&ngt;"],[8956,"&nis;"],[8816,"&nle;"],[8814,"&nlt;"],[172,"&not;"],[8832,"&npr;"],[8833,"&nsc;"],[35,"&num;"],[10689,"&ogt;"],[937,"&Omega;"],[10688,"&olt;"],[10845,"&ord;"],[10843,"&orv;"],[8741,"&par;"],[966,"&phi;"],[982,"&piv;"],[10931,"&prE;"],[10927,"&pre;"],[968,"&psi;"],[174,"&reg;"],[961,"&rho;"],[8625,"&rsh;"],[10932,"&scE;"],[10928,"&sce;"],[8764,"&sim;"],[10922,"&smt;"],[47,"&sol;"],[8834,"&sub;"],[8721,"&sum;"],[8835,"&sup;"],[964,"&tau;"],[8868,"&top;"],[165,"&yen;"],[10835,"&And;"],[8914,"&Cap;"],[8493,"&Cfr;"],[935,"&Chi;"],[8915,"&Cup;"],[8711,"&Del;"],[330,"&ENG;"],[208,"&ETH;"],[919,"&Eta;"],[94,"&Hat;"],[8460,"&Hfr;"],[8748,"&Int;"],[10988,"&Not;"],[934,"&Phi;"],[936,"&Psi;"],[929,"&Rho;"],[8912,"&Sub;"],[8913,"&Sup;"],[932,"&Tau;"],[8897,"&Vee;"],[8488,"&Zfr;"],[10844,"&andd;"],[10842,"&andv;"],[10660,"&ange;"],[120146,"&aopf;"],[8779,"&apid;"],[39,"&apos;"],[228,"&auml;"],[10989,"&bNot;"],[946,"&beta;"],[8502,"&beth;"],[120147,"&bopf;"],[8765,"&bsim;"],[92,"&bsol;"],[8226,"&bull;"],[8782,"&bump;"],[267,"&cdot;"],[162,"&cent;"],[10691,"&cirE;"],[8791,"&cire;"],[8705,"&comp;"],[8773,"&cong;"],[120148,"&copf;"],[169,"&copy;"],[10959,"&csub;"],[10960,"&csup;"],[8659,"&dArr;"],[8595,"&darr;"],[8208,"&dash;"],[8900,"&diam;"],[120149,"&dopf;"],[10742,"&dsol;"],[8785,"&eDot;"],[8790,"&ecir;"],[279,"&edot;"],[8195,"&emsp;"],[8194,"&ensp;"],[120150,"&eopf;"],[8917,"&epar;"],[949,"&epsilon;"],[8495,"&escr;"],[8770,"&esim;"],[235,"&euml;"],[8364,"&euro;"],[33,"&excl;"],[402,"&fnof;"],[120151,"&fopf;"],[8916,"&fork;"],[289,"&gdot;"],[10890,"&gnap;"],[120152,"&gopf;"],[8458,"&gscr;"],[8819,"&gsim;"],[10919,"&gtcc;"],[189,"&half;"],[8596,"&harr;"],[8463,"&hbar;"],[120153,"&hopf;"],[8887,"&imof;"],[120154,"&iopf;"],[953,"&iota;"],[239,"&iuml;"],[120155,"&jopf;"],[120156,"&kopf;"],[8656,"&lArr;"],[10216,"&lang;"],[8592,"&larr;"],[10925,"&late;"],[123,"&lcub;"],[8626,"&ldsh;"],[10889,"&lnap;"],[120157,"&lopf;"],[10731,"&lozf;"],[40,"&lpar;"],[8818,"&lsim;"],[91,"&lsqb;"],[10918,"&ltcc;"],[175,"&macr;"],[10971,"&mlcp;"],[8230,"&mldr;"],[120158,"&mopf;"],[160,"&nbsp;"],[10819,"&ncap;"],[10818,"&ncup;"],[8954,"&nisd;"],[8229,"&nldr;"],[8740,"&nmid;"],[120159,"&nopf;"],[8742,"&npar;"],[8769,"&nsim;"],[8836,"&nsub;"],[8837,"&nsup;"],[8825,"&ntgl;"],[8824,"&ntlg;"],[8859,"&oast;"],[8858,"&ocir;"],[10808,"&odiv;"],[8857,"&odot;"],[8750,"&oint;"],[10678,"&omid;"],[120160,"&oopf;"],[10679,"&opar;"],[170,"&ordf;"],[186,"&ordm;"],[10838,"&oror;"],[8500,"&oscr;"],[8856,"&osol;"],[246,"&ouml;"],[182,"&para;"],[8706,"&part;"],[981,"&phiv;"],[43,"&plus;"],[120161,"&popf;"],[10935,"&prap;"],[10933,"&prnE;"],[8719,"&prod;"],[8733,"&prop;"],[10764,"&qint;"],[120162,"&qopf;"],[34,"&quot;"],[8658,"&rArr;"],[10217,"&rang;"],[8594,"&rarr;"],[125,"&rcub;"],[8627,"&rdsh;"],[1009,"&rhov;"],[120163,"&ropf;"],[41,"&rpar;"],[93,"&rsqb;"],[10936,"&scap;"],[10934,"&scnE;"],[8901,"&sdot;"],[167,"&sect;"],[59,"&semi;"],[8771,"&sime;"],[10910,"&simg;"],[10909,"&siml;"],[10924,"&smte;"],[10692,"&solb;"],[120164,"&sopf;"],[10949,"&subE;"],[8838,"&sube;"],[185,"&sup1;"],[178,"&sup2;"],[179,"&sup3;"],[10950,"&supE;"],[8839,"&supe;"],[8749,"&tint;"],[120165,"&topf;"],[8796,"&trie;"],[8657,"&uArr;"],[8593,"&uarr;"],[120166,"&uopf;"],[965,"&upsilon;"],[252,"&uuml;"],[8661,"&vArr;"],[10984,"&vBar;"],[8597,"&varr;"],[124,"&vert;"],[120167,"&vopf;"],[120168,"&wopf;"],[8898,"&xcap;"],[8899,"&xcup;"],[8955,"&xnis;"],[120169,"&xopf;"],[120170,"&yopf;"],[255,"&yuml;"],[380,"&zdot;"],[950,"&zeta;"],[120171,"&zopf;"],[120120,"&Aopf;"],[196,"&Auml;"],[10983,"&Barv;"],[914,"&Beta;"],[120121,"&Bopf;"],[8492,"&Bscr;"],[266,"&Cdot;"],[8450,"&Copf;"],[8609,"&Darr;"],[120123,"&Dopf;"],[278,"&Edot;"],[120124,"&Eopf;"],[8496,"&Escr;"],[10867,"&Esim;"],[203,"&Euml;"],[120125,"&Fopf;"],[8497,"&Fscr;"],[288,"&Gdot;"],[120126,"&Gopf;"],[8461,"&Hopf;"],[8459,"&Hscr;"],[304,"&Idot;"],[120128,"&Iopf;"],[921,"&Iota;"],[8464,"&Iscr;"],[207,"&Iuml;"],[120129,"&Jopf;"],[120130,"&Kopf;"],[10218,"&Lang;"],[8606,"&Larr;"],[120131,"&Lopf;"],[8466,"&Lscr;"],[120132,"&Mopf;"],[8499,"&Mscr;"],[8469,"&Nopf;"],[120134,"&Oopf;"],[214,"&Ouml;"],[8473,"&Popf;"],[8474,"&Qopf;"],[10219,"&Rang;"],[8608,"&Rarr;"],[8477,"&Ropf;"],[8475,"&Rscr;"],[120138,"&Sopf;"],[8730,"&Sqrt;"],[8902,"&Star;"],[120139,"&Topf;"],[8607,"&Uarr;"],[120140,"&Uopf;"],[978,"&Upsi;"],[220,"&Uuml;"],[10987,"&Vbar;"],[8214,"&Vert;"],[120141,"&Vopf;"],[120142,"&Wopf;"],[120143,"&Xopf;"],[120144,"&Yopf;"],[376,"&Yuml;"],[379,"&Zdot;"],[918,"&Zeta;"],[8484,"&Zopf;"],[226,"&acirc;"],[180,"&acute;"],[230,"&aelig;"],[8501,"&aleph;"],[945,"&alpha;"],[257,"&amacr;"],[10815,"&amalg;"],[8735,"&angrt;"],[197,"&Aring;"],[261,"&aogon;"],[229,"&aring;"],[10769,"&awint;"],[8780,"&bcong;"],[8222,"&bdquo;"],[1014,"&bepsi;"],[8271,"&bsemi;"],[8909,"&bsime;"],[10693,"&bsolb;"],[10926,"&bumpE;"],[8783,"&bumpe;"],[8257,"&caret;"],[10829,"&ccaps;"],[265,"&ccirc;"],[10828,"&ccups;"],[184,"&cedil;"],[58,"&colon;"],[44,"&comma;"],[8629,"&crarr;"],[10961,"&csube;"],[10962,"&csupe;"],[8943,"&ctdot;"],[8926,"&cuepr;"],[8927,"&cuesc;"],[10821,"&cupor;"],[8910,"&cuvee;"],[8911,"&cuwed;"],[8753,"&cwint;"],[8867,"&dashv;"],[8650,"&ddarr;"],[948,"&delta;"],[8643,"&dharl;"],[8642,"&dharr;"],[8946,"&disin;"],[8784,"&doteq;"],[8945,"&dtdot;"],[8693,"&duarr;"],[10871,"&eDDot;"],[234,"&ecirc;"],[8786,"&efDot;"],[275,"&emacr;"],[8709,"&empty;"],[281,"&eogon;"],[10865,"&eplus;"],[1013,"&epsiv;"],[8801,"&equiv;"],[8787,"&erDot;"],[8707,"&exist;"],[64256,"&fflig;"],[64257,"&filig;"],[64258,"&fllig;"],[10969,"&forkv;"],[8260,"&frasl;"],[947,"&gamma;"],[285,"&gcirc;"],[10921,"&gescc;"],[8503,"&gimel;"],[8935,"&gnsim;"],[96,"&grave;"],[10894,"&gsime;"],[10896,"&gsiml;"],[10874,"&gtcir;"],[8919,"&gtdot;"],[8621,"&harrw;"],[293,"&hcirc;"],[8703,"&hoarr;"],[238,"&icirc;"],[161,"&iexcl;"],[8489,"&iiota;"],[307,"&ijlig;"],[299,"&imacr;"],[305,"&imath;"],[437,"&imped;"],[8734,"&infin;"],[303,"&iogon;"],[10812,"&iprod;"],[8953,"&isinE;"],[8948,"&isins;"],[309,"&jcirc;"],[567,"&jmath;"],[954,"&kappa;"],[8666,"&lAarr;"],[10641,"&langd;"],[171,"&laquo;"],[8676,"&larrb;"],[10635,"&lbrke;"],[8220,"&ldquo;"],[10920,"&lescc;"],[8637,"&lhard;"],[8636,"&lharu;"],[8647,"&llarr;"],[8934,"&lnsim;"],[10220,"&loang;"],[8701,"&loarr;"],[10214,"&lobrk;"],[10629,"&lopar;"],[8646,"&lrarr;"],[8651,"&lrhar;"],[8895,"&lrtri;"],[10893,"&lsime;"],[10895,"&lsimg;"],[8216,"&lsquo;"],[10873,"&ltcir;"],[8918,"&ltdot;"],[8884,"&ltrie;"],[8762,"&mDDot;"],[8212,"&mdash;"],[181,"&micro;"],[8722,"&minus;"],[8888,"&mumap;"],[329,"&napos;"],[8775,"&ncong;"],[8211,"&ndash;"],[8663,"&neArr;"],[8599,"&nearr;"],[8821,"&ngsim;"],[8654,"&nhArr;"],[8622,"&nharr;"],[10994,"&nhpar;"],[8653,"&nlArr;"],[8602,"&nlarr;"],[8820,"&nlsim;"],[8938,"&nltri;"],[8713,"&notin;"],[8716,"&notni;"],[8655,"&nrArr;"],[8603,"&nrarr;"],[8939,"&nrtri;"],[8772,"&nsime;"],[8840,"&nsube;"],[8841,"&nsupe;"],[8199,"&numsp;"],[8662,"&nwArr;"],[8598,"&nwarr;"],[244,"&ocirc;"],[8861,"&odash;"],[339,"&oelig;"],[10687,"&ofcir;"],[10677,"&ohbar;"],[8634,"&olarr;"],[10686,"&olcir;"],[8254,"&oline;"],[333,"&omacr;"],[969,"&omega;"],[10681,"&operp;"],[8853,"&oplus;"],[8635,"&orarr;"],[11005,"&parsl;"],[8862,"&plusb;"],[10866,"&pluse;"],[163,"&pound;"],[8828,"&prcue;"],[8242,"&prime;"],[10937,"&prnap;"],[8830,"&prsim;"],[63,"&quest;"],[8667,"&rAarr;"],[10642,"&rangd;"],[10661,"&range;"],[187,"&raquo;"],[8677,"&rarrb;"],[8605,"&rarrw;"],[8758,"&ratio;"],[10636,"&rbrke;"],[8221,"&rdquo;"],[8641,"&rhard;"],[8640,"&rharu;"],[8644,"&rlarr;"],[8652,"&rlhar;"],[10990,"&rnmid;"],[10221,"&roang;"],[8702,"&roarr;"],[10215,"&robrk;"],[10630,"&ropar;"],[8649,"&rrarr;"],[8217,"&rsquo;"],[8885,"&rtrie;"],[8218,"&sbquo;"],[8829,"&sccue;"],[349,"&scirc;"],[10938,"&scnap;"],[8831,"&scsim;"],[8865,"&sdotb;"],[10854,"&sdote;"],[8664,"&seArr;"],[8600,"&searr;"],[8726,"&setmn;"],[963,"&sigma;"],[10912,"&simgE;"],[10911,"&simlE;"],[8774,"&simne;"],[8851,"&sqcap;"],[8852,"&sqcup;"],[8847,"&sqsub;"],[8848,"&sqsup;"],[10955,"&subnE;"],[8842,"&subne;"],[10956,"&supnE;"],[8843,"&supne;"],[8665,"&swArr;"],[8601,"&swarr;"],[223,"&szlig;"],[952,"&theta;"],[254,"&thorn;"],[215,"&times;"],[8482,"&trade;"],[10701,"&trisb;"],[8812,"&twixt;"],[251,"&ucirc;"],[8645,"&udarr;"],[8639,"&uharl;"],[8638,"&uharr;"],[363,"&umacr;"],[371,"&uogon;"],[8846,"&uplus;"],[367,"&uring;"],[8944,"&utdot;"],[8648,"&uuarr;"],[10985,"&vBarv;"],[8872,"&vDash;"],[8866,"&vdash;"],[8794,"&veeeq;"],[8882,"&vltri;"],[8883,"&vrtri;"],[373,"&wcirc;"],[10752,"&xodot;"],[375,"&ycirc;"],[198,"&AElig;"],[194,"&Acirc;"],[913,"&Alpha;"],[256,"&Amacr;"],[260,"&Aogon;"],[264,"&Ccirc;"],[8759,"&Colon;"],[10799,"&Cross;"],[10980,"&Dashv;"],[916,"&Delta;"],[202,"&Ecirc;"],[274,"&Emacr;"],[280,"&Eogon;"],[10869,"&Equal;"],[915,"&Gamma;"],[284,"&Gcirc;"],[292,"&Hcirc;"],[306,"&IJlig;"],[206,"&Icirc;"],[298,"&Imacr;"],[302,"&Iogon;"],[308,"&Jcirc;"],[922,"&Kappa;"],[338,"&OElig;"],[212,"&Ocirc;"],[332,"&Omacr;"],[8243,"&Prime;"],[348,"&Scirc;"],[931,"&Sigma;"],[222,"&THORN;"],[920,"&Theta;"],[219,"&Ucirc;"],[362,"&Umacr;"],[370,"&Uogon;"],[366,"&Uring;"],[8875,"&VDash;"],[8873,"&Vdash;"],[372,"&Wcirc;"],[8896,"&Wedge;"],[374,"&Ycirc;"],[225,"&aacute;"],[259,"&abreve;"],[224,"&agrave;"],[10837,"&andand;"],[8737,"&angmsd;"],[8738,"&angsph;"],[10863,"&apacir;"],[227,"&atilde;"],[8893,"&barvee;"],[8757,"&becaus;"],[8904,"&bowtie;"],[10697,"&boxbox;"],[8245,"&bprime;"],[166,"&brvbar;"],[263,"&cacute;"],[10820,"&capand;"],[10827,"&capcap;"],[10823,"&capcup;"],[10816,"&capdot;"],[269,"&ccaron;"],[231,"&ccedil;"],[10991,"&cirmid;"],[8788,"&colone;"],[64,"&commat;"],[8728,"&compfn;"],[8720,"&coprod;"],[8471,"&copysr;"],[8630,"&cularr;"],[10822,"&cupcap;"],[10826,"&cupcup;"],[8845,"&cupdot;"],[8631,"&curarr;"],[164,"&curren;"],[8224,"&dagger;"],[8504,"&daleth;"],[271,"&dcaron;"],[8903,"&divonx;"],[36,"&dollar;"],[273,"&dstrok;"],[233,"&eacute;"],[10862,"&easter;"],[283,"&ecaron;"],[8789,"&ecolon;"],[232,"&egrave;"],[10904,"&egsdot;"],[10903,"&elsdot;"],[8196,"&emsp13;"],[8197,"&emsp14;"],[10723,"&eparsl;"],[61,"&equals;"],[8799,"&equest;"],[64259,"&ffilig;"],[64260,"&ffllig;"],[8704,"&forall;"],[188,"&frac14;"],[190,"&frac34;"],[501,"&gacute;"],[989,"&gammad;"],[287,"&gbreve;"],[10880,"&gesdot;"],[10900,"&gesles;"],[10645,"&gtlPar;"],[8202,"&hairsp;"],[8889,"&hercon;"],[8763,"&homtht;"],[8213,"&horbar;"],[295,"&hstrok;"],[8259,"&hybull;"],[237,"&iacute;"],[236,"&igrave;"],[10716,"&iinfin;"],[8453,"&incare;"],[8890,"&intcal;"],[191,"&iquest;"],[8947,"&isinsv;"],[297,"&itilde;"],[1008,"&kappav;"],[311,"&kcedil;"],[312,"&kgreen;"],[314,"&lacute;"],[955,"&lambda;"],[8617,"&larrhk;"],[8619,"&larrlp;"],[8610,"&larrtl;"],[318,"&lcaron;"],[316,"&lcedil;"],[10879,"&lesdot;"],[10899,"&lesges;"],[320,"&lmidot;"],[10797,"&loplus;"],[8727,"&lowast;"],[95,"&lowbar;"],[10643,"&lparlt;"],[8249,"&lsaquo;"],[322,"&lstrok;"],[8907,"&lthree;"],[8905,"&ltimes;"],[10646,"&ltrPar;"],[10793,"&mcomma;"],[10992,"&midcir;"],[183,"&middot;"],[8863,"&minusb;"],[8760,"&minusd;"],[8871,"&models;"],[8879,"&nVDash;"],[8878,"&nVdash;"],[324,"&nacute;"],[328,"&ncaron;"],[326,"&ncedil;"],[8802,"&nequiv;"],[8708,"&nexist;"],[8940,"&nltrie;"],[8928,"&nprcue;"],[8941,"&nrtrie;"],[8929,"&nsccue;"],[241,"&ntilde;"],[8470,"&numero;"],[8877,"&nvDash;"],[8876,"&nvdash;"],[243,"&oacute;"],[337,"&odblac;"],[10684,"&odsold;"],[242,"&ograve;"],[8854,"&ominus;"],[8886,"&origof;"],[248,"&oslash;"],[245,"&otilde;"],[8855,"&otimes;"],[10995,"&parsim;"],[37,"&percnt;"],[46,"&period;"],[8240,"&permil;"],[8724,"&plusdo;"],[10789,"&plusdu;"],[8936,"&prnsim;"],[8880,"&prurel;"],[8200,"&puncsp;"],[8279,"&qprime;"],[341,"&racute;"],[8618,"&rarrhk;"],[8620,"&rarrlp;"],[8611,"&rarrtl;"],[345,"&rcaron;"],[343,"&rcedil;"],[10798,"&roplus;"],[10644,"&rpargt;"],[8250,"&rsaquo;"],[8908,"&rthree;"],[8906,"&rtimes;"],[347,"&sacute;"],[353,"&scaron;"],[351,"&scedil;"],[8937,"&scnsim;"],[962,"&sigmaf;"],[10858,"&simdot;"],[10803,"&smashp;"],[8849,"&sqsube;"],[8850,"&sqsupe;"],[10941,"&subdot;"],[10951,"&subsim;"],[10965,"&subsub;"],[10963,"&subsup;"],[10942,"&supdot;"],[10952,"&supsim;"],[10964,"&supsub;"],[10966,"&supsup;"],[357,"&tcaron;"],[355,"&tcedil;"],[8756,"&there4;"],[977,"&thetav;"],[8201,"&thinsp;"],[8864,"&timesb;"],[10800,"&timesd;"],[10993,"&topcir;"],[8244,"&tprime;"],[359,"&tstrok;"],[250,"&uacute;"],[365,"&ubreve;"],[369,"&udblac;"],[249,"&ugrave;"],[361,"&utilde;"],[10652,"&vangrt;"],[8891,"&veebar;"],[8942,"&vellip;"],[10847,"&wedbar;"],[8793,"&wedgeq;"],[10753,"&xoplus;"],[10754,"&xotime;"],[10758,"&xsqcup;"],[10756,"&xuplus;"],[253,"&yacute;"],[378,"&zacute;"],[382,"&zcaron;"],[193,"&Aacute;"],[258,"&Abreve;"],[192,"&Agrave;"],[195,"&Atilde;"],[262,"&Cacute;"],[268,"&Ccaron;"],[199,"&Ccedil;"],[10868,"&Colone;"],[8751,"&Conint;"],[8781,"&CupCap;"],[8225,"&Dagger;"],[270,"&Dcaron;"],[272,"&Dstrok;"],[201,"&Eacute;"],[282,"&Ecaron;"],[200,"&Egrave;"],[988,"&Gammad;"],[286,"&Gbreve;"],[290,"&Gcedil;"],[294,"&Hstrok;"],[205,"&Iacute;"],[204,"&Igrave;"],[296,"&Itilde;"],[310,"&Kcedil;"],[313,"&Lacute;"],[923,"&Lambda;"],[317,"&Lcaron;"],[315,"&Lcedil;"],[319,"&Lmidot;"],[321,"&Lstrok;"],[323,"&Nacute;"],[327,"&Ncaron;"],[325,"&Ncedil;"],[209,"&Ntilde;"],[211,"&Oacute;"],[336,"&Odblac;"],[210,"&Ograve;"],[216,"&Oslash;"],[213,"&Otilde;"],[10807,"&Otimes;"],[340,"&Racute;"],[344,"&Rcaron;"],[342,"&Rcedil;"],[346,"&Sacute;"],[352,"&Scaron;"],[350,"&Scedil;"],[356,"&Tcaron;"],[354,"&Tcedil;"],[358,"&Tstrok;"],[218,"&Uacute;"],[364,"&Ubreve;"],[368,"&Udblac;"],[217,"&Ugrave;"],[360,"&Utilde;"],[10982,"&Vdashl;"],[8874,"&Vvdash;"],[221,"&Yacute;"],[377,"&Zacute;"],[381,"&Zcaron;"],[8894,"&angrtvb;"],[10672,"&bemptyv;"],[10832,"&ccupssm;"],[10674,"&cemptyv;"],[10690,"&cirscir;"],[10861,"&congdot;"],[10673,"&demptyv;"],[10662,"&dwangle;"],[10872,"&equivDD;"],[10882,"&gesdoto;"],[10876,"&gtquest;"],[8949,"&isindot;"],[10639,"&lbrksld;"],[10637,"&lbrkslu;"],[10881,"&lesdoto;"],[10804,"&lotimes;"],[10875,"&ltquest;"],[10794,"&minusdu;"],[8951,"&notinvb;"],[8950,"&notinvc;"],[8958,"&notnivb;"],[8957,"&notnivc;"],[10772,"&npolint;"],[8930,"&nsqsube;"],[8931,"&nsqsupe;"],[10718,"&nvinfin;"],[10683,"&olcross;"],[959,"&omicron;"],[10839,"&orslope;"],[8241,"&pertenk;"],[8462,"&planckh;"],[10786,"&pluscir;"],[10790,"&plussim;"],[10791,"&plustwo;"],[10774,"&quatint;"],[10638,"&rbrksld;"],[10640,"&rbrkslu;"],[10805,"&rotimes;"],[10788,"&simplus;"],[10947,"&subedot;"],[10945,"&submult;"],[10943,"&subplus;"],[10968,"&supdsub;"],[10948,"&supedot;"],[10185,"&suphsol;"],[10967,"&suphsub;"],[10946,"&supmult;"],[10944,"&supplus;"],[10970,"&topfork;"],[10809,"&triplus;"],[10811,"&tritime;"],[10663,"&uwangle;"],[10650,"&vzigzag;"],[8669,"&zigrarr;"],[8752,"&Cconint;"],[917,"&Epsilon;"],[927,"&Omicron;"],[933,"&Upsilon;"],[10840,"&andslope;"],[10664,"&angmsdaa;"],[10665,"&angmsdab;"],[10666,"&angmsdac;"],[10667,"&angmsdad;"],[10668,"&angmsdae;"],[10669,"&angmsdaf;"],[10670,"&angmsdag;"],[10671,"&angmsdah;"],[10653,"&angrtvbd;"],[8755,"&awconint;"],[10184,"&bsolhsub;"],[10825,"&capbrcup;"],[10768,"&cirfnint;"],[10824,"&cupbrcap;"],[8754,"&cwconint;"],[10725,"&eqvparsl;"],[10765,"&fpartint;"],[10884,"&gesdotol;"],[10717,"&infintie;"],[10775,"&intlarhk;"],[10676,"&laemptyv;"],[10883,"&lesdotor;"],[8613,"&mapstoup;"],[10806,"&otimesas;"],[10787,"&plusacir;"],[10773,"&pointint;"],[10675,"&raemptyv;"],[10770,"&rppolint;"],[10702,"&rtriltri;"],[10771,"&scpolint;"],[10724,"&smeparsl;"],[10801,"&timesbar;"],[10810,"&triminus;"],[10913,"&LessLess;"],[8813,"&NotCupCap;"],[8615,"&mapstodown;"],[8612,"&mapstoleft;"],[8287,"&MediumSpace;"],[10740,"&RuleDelayed;"],[10914,"&GreaterGreater;"],[10703,"&LeftTriangleBar;"],[10704,"&RightTriangleBar;"]]);
  // Additive repertoire from the Fairfax Pona HTML expansion audit (572 names).
  // Keep the 43 unsupported names outside these maps until font support exists.
  // Existing forward and preferred reverse mappings remain unchanged.
  for (const [name, value] of [["&Acy;",1040],["&Afr;",120068],["&Ascr;",119964],["&Barwed;",8966],["&Bcy;",1041],["&Bfr;",120069],["&Breve;",728],["&CHcy;",1063],["&Cscr;",119966],["&DDotrahd;",10513],["&DJcy;",1026],["&DScy;",1029],["&DZcy;",1039],["&Dcy;",1044],["&Dfr;",120071],["&DiacriticalDot;",729],["&DiacriticalDoubleAcute;",733],["&DiacriticalTilde;",732],["&DoubleLongLeftArrow;",10232],["&DoubleLongLeftRightArrow;",10234],["&DoubleLongRightArrow;",10233],["&DownArrowBar;",10515],["&DownLeftRightVector;",10576],["&DownLeftTeeVector;",10590],["&DownLeftVectorBar;",10582],["&DownRightTeeVector;",10591],["&DownRightVectorBar;",10583],["&Dscr;",119967],["&Ecy;",1069],["&Efr;",120072],["&EmptySmallSquare;",9723],["&EmptyVerySmallSquare;",9643],["&Fcy;",1060],["&Ffr;",120073],["&FilledSmallSquare;",9724],["&FilledVerySmallSquare;",9642],["&GJcy;",1027],["&Gcy;",1043],["&Gfr;",120074],["&Gscr;",119970],["&HARDcy;",1066],["&Hacek;",711],["&HorizontalLine;",9472],["&IEcy;",1045],["&IOcy;",1025],["&Icy;",1048],["&Iukcy;",1030],["&Jcy;",1049],["&Jfr;",120077],["&Jscr;",119973],["&Jsercy;",1032],["&Jukcy;",1028],["&KHcy;",1061],["&KJcy;",1036],["&Kcy;",1050],["&Kfr;",120078],["&Kscr;",119974],["&LJcy;",1033],["&Lcy;",1051],["&LeftCeiling;",8968],["&LeftDownTeeVector;",10593],["&LeftDownVectorBar;",10585],["&LeftFloor;",8970],["&LeftRightVector;",10574],["&LeftTeeVector;",10586],["&LeftUpDownVector;",10577],["&LeftUpTeeVector;",10592],["&LeftUpVectorBar;",10584],["&LeftVectorBar;",10578],["&Lfr;",120079],["&LongLeftArrow;",10229],["&LongLeftRightArrow;",10231],["&LongRightArrow;",10230],["&Longleftarrow;",10232],["&Longleftrightarrow;",10234],["&Longrightarrow;",10233],["&Map;",10501],["&Mcy;",1052],["&Mfr;",120080],["&NJcy;",1034],["&Ncy;",1053],["&Nfr;",120081],["&NotEqualTilde;","\u2242\u0338"],["&NotGreaterFullEqual;","\u2267\u0338"],["&NotGreaterGreater;","\u226b\u0338"],["&NotGreaterSlantEqual;","\u2a7e\u0338"],["&NotHumpDownHump;","\u224e\u0338"],["&NotHumpEqual;","\u224f\u0338"],["&NotLeftTriangleBar;","\u29cf\u0338"],["&NotLessLess;","\u226a\u0338"],["&NotLessSlantEqual;","\u2a7d\u0338"],["&NotNestedGreaterGreater;","\u2aa2\u0338"],["&NotNestedLessLess;","\u2aa1\u0338"],["&NotPrecedesEqual;","\u2aaf\u0338"],["&NotRightTriangleBar;","\u29d0\u0338"],["&NotSquareSubset;","\u228f\u0338"],["&NotSquareSuperset;","\u2290\u0338"],["&NotSubset;","\u2282\u20d2"],["&NotSucceedsEqual;","\u2ab0\u0338"],["&NotSucceedsTilde;","\u227f\u0338"],["&NotSuperset;","\u2283\u20d2"],["&Nscr;",119977],["&Ocy;",1054],["&Ofr;",120082],["&Oscr;",119978],["&OverBrace;",9182],["&OverBracket;",9140],["&OverParenthesis;",9180],["&Pcy;",1055],["&Pfr;",120083],["&Pscr;",119979],["&Qfr;",120084],["&Qscr;",119980],["&RBarr;",10512],["&Rarrtl;",10518],["&Rcy;",1056],["&ReverseUpEquilibrium;",10607],["&RightCeiling;",8969],["&RightDownTeeVector;",10589],["&RightDownVectorBar;",10581],["&RightFloor;",8971],["&RightTeeVector;",10587],["&RightUpDownVector;",10575],["&RightUpTeeVector;",10588],["&RightUpVectorBar;",10580],["&RightVectorBar;",10579],["&RoundImplies;",10608],["&SHCHcy;",1065],["&SHcy;",1064],["&SOFTcy;",1068],["&Scy;",1057],["&Sfr;",120086],["&Square;",9633],["&Sscr;",119982],["&TSHcy;",1035],["&TScy;",1062],["&Tcy;",1058],["&Tfr;",120087],["&ThickSpace;","\u205f\u200a"],["&Tscr;",119983],["&Uarrocir;",10569],["&Ubrcy;",1038],["&Ucy;",1059],["&Ufr;",120088],["&UnderBrace;",9183],["&UnderBracket;",9141],["&UnderParenthesis;",9181],["&UpArrowBar;",10514],["&UpEquilibrium;",10606],["&Uscr;",119984],["&Vcy;",1042],["&VerticalSeparator;",10072],["&Vfr;",120089],["&Vscr;",119985],["&Wfr;",120090],["&Wscr;",119986],["&Xfr;",120091],["&Xscr;",119987],["&YAcy;",1071],["&YIcy;",1031],["&YUcy;",1070],["&Ycy;",1067],["&Yfr;",120092],["&Yscr;",119988],["&ZHcy;",1046],["&Zcy;",1047],["&Zscr;",119989],["&acE;","\u223e\u0333"],["&acy;",1072],["&afr;",120094],["&angzarr;",9084],["&ascr;",119990],["&barwed;",8965],["&barwedge;",8965],["&bbrk;",9141],["&bbrktbrk;",9142],["&bcy;",1073],["&bfr;",120095],["&bigcirc;",9711],["&bigstar;",9733],["&bigtriangledown;",9661],["&bigtriangleup;",9651],["&bkarow;",10509],["&blacksquare;",9642],["&blacktriangle;",9652],["&blacktriangledown;",9662],["&blacktriangleleft;",9666],["&blacktriangleright;",9656],["&blank;",9251],["&blk12;",9618],["&blk14;",9617],["&blk34;",9619],["&block;",9608],["&bne;","=\u20e5"],["&bnequiv;","\u2261\u20e5"],["&bnot;",8976],["&boxDL;",9559],["&boxDR;",9556],["&boxDl;",9558],["&boxDr;",9555],["&boxH;",9552],["&boxHD;",9574],["&boxHU;",9577],["&boxHd;",9572],["&boxHu;",9575],["&boxUL;",9565],["&boxUR;",9562],["&boxUl;",9564],["&boxUr;",9561],["&boxV;",9553],["&boxVH;",9580],["&boxVL;",9571],["&boxVR;",9568],["&boxVh;",9579],["&boxVl;",9570],["&boxVr;",9567],["&boxdL;",9557],["&boxdR;",9554],["&boxdl;",9488],["&boxdr;",9484],["&boxh;",9472],["&boxhD;",9573],["&boxhU;",9576],["&boxhd;",9516],["&boxhu;",9524],["&boxuL;",9563],["&boxuR;",9560],["&boxul;",9496],["&boxur;",9492],["&boxv;",9474],["&boxvH;",9578],["&boxvL;",9569],["&boxvR;",9566],["&boxvh;",9532],["&boxvl;",9508],["&boxvr;",9500],["&breve;",728],["&bscr;",119991],["&caron;",711],["&cfr;",120096],["&chcy;",1095],["&check;",10003],["&checkmark;",10003],["&cir;",9675],["&circ;",710],["&circledS;",9416],["&clubs;",9827],["&clubsuit;",9827],["&cross;",10007],["&cscr;",119992],["&cudarrl;",10552],["&cudarrr;",10549],["&cularrp;",10557],["&curarrm;",10556],["&cylcty;",9005],["&dHar;",10597],["&dbkarow;",10511],["&dblac;",733],["&dcy;",1076],["&dfisht;",10623],["&dfr;",120097],["&diamondsuit;",9830],["&diams;",9830],["&djcy;",1106],["&dlcorn;",8990],["&dlcrop;",8973],["&dot;",729],["&doublebarwedge;",8966],["&drbkarow;",10512],["&drcorn;",8991],["&drcrop;",8972],["&dscr;",119993],["&dscy;",1109],["&dtri;",9663],["&dtrif;",9662],["&duhar;",10607],["&dzcy;",1119],["&dzigrarr;",10239],["&ecy;",1101],["&efr;",120098],["&elinters;",9191],["&erarr;",10609],["&fcy;",1092],["&female;",9792],["&ffr;",120099],["&fjlig;","fj"],["&flat;",9837],["&fltns;",9649],["&frac13;",8531],["&frac15;",8533],["&frac16;",8537],["&frac18;",8539],["&frac23;",8532],["&frac25;",8534],["&frac35;",8535],["&frac38;",8540],["&frac45;",8536],["&frac56;",8538],["&frac58;",8541],["&frac78;",8542],["&frown;",8994],["&fscr;",119995],["&gcy;",1075],["&gfr;",120100],["&gjcy;",1107],["&gtrarr;",10616],["&hardcy;",1098],["&harrcir;",10568],["&hearts;",9829],["&heartsuit;",9829],["&hfr;",120101],["&hksearow;",10533],["&hkswarow;",10534],["&hscr;",119997],["&icy;",1080],["&iecy;",1077],["&ifr;",120102],["&iocy;",1105],["&iscr;",119998],["&iukcy;",1110],["&jcy;",1081],["&jfr;",120103],["&jscr;",119999],["&jsercy;",1112],["&jukcy;",1108],["&kcy;",1082],["&kfr;",120104],["&khcy;",1093],["&kjcy;",1116],["&kscr;",120000],["&lAtail;",10523],["&lBarr;",10510],["&lHar;",10594],["&larrbfs;",10527],["&larrfs;",10525],["&larrpl;",10553],["&larrsim;",10611],["&latail;",10521],["&lbarr;",10508],["&lbbrk;",10098],["&lceil;",8968],["&lcy;",1083],["&ldca;",10550],["&ldrdhar;",10599],["&ldrushar;",10571],["&lfisht;",10620],["&lfloor;",8970],["&lfr;",120105],["&lharul;",10602],["&lhblk;",9604],["&ljcy;",1113],["&llcorner;",8990],["&llhard;",10603],["&lltri;",9722],["&lmoust;",9136],["&lmoustache;",9136],["&longleftarrow;",10229],["&longleftrightarrow;",10231],["&longmapsto;",10236],["&longrightarrow;",10230],["&loz;",9674],["&lozenge;",9674],["&lrcorner;",8991],["&lrhard;",10605],["&lscr;",120001],["&ltlarr;",10614],["&ltri;",9667],["&ltrif;",9666],["&lurdshar;",10570],["&luruhar;",10598],["&male;",9794],["&malt;",10016],["&maltese;",10016],["&marker;",9646],["&mcy;",1084],["&mfr;",120106],["&mscr;",120002],["&nGg;","\u22d9\u0338"],["&nGt;","\u226b\u20d2"],["&nGtv;","\u226b\u0338"],["&nLl;","\u22d8\u0338"],["&nLt;","\u226a\u20d2"],["&nLtv;","\u226a\u0338"],["&nang;","\u2220\u20d2"],["&napE;","\u2a70\u0338"],["&napid;","\u224b\u0338"],["&natur;",9838],["&natural;",9838],["&nbump;","\u224e\u0338"],["&nbumpe;","\u224f\u0338"],["&ncongdot;","\u2a6d\u0338"],["&ncy;",1085],["&nearhk;",10532],["&nedot;","\u2250\u0338"],["&nesear;",10536],["&nesim;","\u2242\u0338"],["&nfr;",120107],["&ngE;","\u2267\u0338"],["&ngeqq;","\u2267\u0338"],["&ngeqslant;","\u2a7e\u0338"],["&nges;","\u2a7e\u0338"],["&njcy;",1114],["&nlE;","\u2266\u0338"],["&nleqq;","\u2266\u0338"],["&nleqslant;","\u2a7d\u0338"],["&nles;","\u2a7d\u0338"],["&notinE;","\u22f9\u0338"],["&notindot;","\u22f5\u0338"],["&nparsl;","\u2afd\u20e5"],["&npart;","\u2202\u0338"],["&npre;","\u2aaf\u0338"],["&npreceq;","\u2aaf\u0338"],["&nrarrc;","\u2933\u0338"],["&nrarrw;","\u219d\u0338"],["&nsce;","\u2ab0\u0338"],["&nscr;",120003],["&nsubE;","\u2ac5\u0338"],["&nsubset;","\u2282\u20d2"],["&nsubseteqq;","\u2ac5\u0338"],["&nsucceq;","\u2ab0\u0338"],["&nsupE;","\u2ac6\u0338"],["&nsupset;","\u2283\u20d2"],["&nsupseteqq;","\u2ac6\u0338"],["&nvHarr;",10500],["&nvap;","\u224d\u20d2"],["&nvge;","\u2265\u20d2"],["&nvgt;",">\u20d2"],["&nvlArr;",10498],["&nvle;","\u2264\u20d2"],["&nvlt;","<\u20d2"],["&nvltrie;","\u22b4\u20d2"],["&nvrArr;",10499],["&nvrtrie;","\u22b5\u20d2"],["&nvsim;","\u223c\u20d2"],["&nwarhk;",10531],["&nwnear;",10535],["&oS;",9416],["&ocy;",1086],["&ofr;",120108],["&ogon;",731],["&ovbar;",9021],["&pcy;",1087],["&pfr;",120109],["&phone;",9742],["&profalar;",9006],["&profline;",8978],["&profsurf;",8979],["&pscr;",120005],["&qfr;",120110],["&qscr;",120006],["&rAtail;",10524],["&rBarr;",10511],["&rHar;",10596],["&race;","\u223d\u0331"],["&rarrap;",10613],["&rarrbfs;",10528],["&rarrc;",10547],["&rarrfs;",10526],["&rarrpl;",10565],["&rarrsim;",10612],["&ratail;",10522],["&rbarr;",10509],["&rbbrk;",10099],["&rceil;",8969],["&rcy;",1088],["&rdca;",10551],["&rdldhar;",10601],["&rect;",9645],["&rfisht;",10621],["&rfloor;",8971],["&rfr;",120111],["&rharul;",10604],["&ring;",730],["&rmoust;",9137],["&rmoustache;",9137],["&rscr;",120007],["&rtri;",9657],["&rtrif;",9656],["&ruluhar;",10600],["&scy;",1089],["&searhk;",10533],["&seswar;",10537],["&sext;",10038],["&sfr;",120112],["&sfrown;",8994],["&sharp;",9839],["&shchcy;",1097],["&shcy;",1096],["&simrarr;",10610],["&smile;",8995],["&softcy;",1100],["&solbar;",9023],["&spades;",9824],["&spadesuit;",9824],["&squ;",9633],["&square;",9633],["&squarf;",9642],["&squf;",9642],["&sscr;",120008],["&ssmile;",8995],["&star;",9734],["&starf;",9733],["&subrarr;",10617],["&sung;",9834],["&suplarr;",10619],["&swarhk;",10534],["&swnwar;",10538],["&target;",8982],["&tbrk;",9140],["&tcy;",1090],["&telrec;",8981],["&tfr;",120113],["&tilde;",732],["&toea;",10536],["&topbot;",9014],["&tosa;",10537],["&triangle;",9653],["&triangledown;",9663],["&triangleleft;",9667],["&triangleright;",9657],["&tridot;",9708],["&trpezium;",9186],["&tscr;",120009],["&tscy;",1094],["&tshcy;",1115],["&uHar;",10595],["&ubrcy;",1118],["&ucy;",1091],["&udhar;",10606],["&ufisht;",10622],["&ufr;",120114],["&uhblk;",9600],["&ulcorn;",8988],["&ulcorner;",8988],["&ulcrop;",8975],["&ultri;",9720],["&urcorn;",8989],["&urcorner;",8989],["&urcrop;",8974],["&urtri;",9721],["&uscr;",120010],["&utri;",9653],["&utrif;",9652],["&vcy;",1074],["&vfr;",120115],["&vnsub;","\u2282\u20d2"],["&vnsup;","\u2283\u20d2"],["&vscr;",120011],["&wfr;",120116],["&wscr;",120012],["&xcirc;",9711],["&xdtri;",9661],["&xfr;",120117],["&xhArr;",10234],["&xharr;",10231],["&xlArr;",10232],["&xlarr;",10229],["&xmap;",10236],["&xrArr;",10233],["&xrarr;",10230],["&xscr;",120013],["&xutri;",9651],["&yacy;",1103],["&ycy;",1099],["&yfr;",120118],["&yicy;",1111],["&yscr;",120014],["&yucy;",1102],["&zcy;",1079],["&zfr;",120119],["&zhcy;",1078],["&zscr;",120015]]) HTML_CARTOUCHE_REFERENCES.set(name, value);
  for (const [cp, name] of [[9416,"&oS;"],[1040,"&Acy;"],[1072,"&acy;"],[120068,"&Afr;"],[120094,"&afr;"],[1041,"&Bcy;"],[1073,"&bcy;"],[120069,"&Bfr;"],[120095,"&bfr;"],[120096,"&cfr;"],[9675,"&cir;"],[1044,"&Dcy;"],[1076,"&dcy;"],[120071,"&Dfr;"],[120097,"&dfr;"],[729,"&dot;"],[1069,"&Ecy;"],[1101,"&ecy;"],[120072,"&Efr;"],[120098,"&efr;"],[1060,"&Fcy;"],[1092,"&fcy;"],[120073,"&Ffr;"],[120099,"&ffr;"],[1043,"&Gcy;"],[1075,"&gcy;"],[120074,"&Gfr;"],[120100,"&gfr;"],[120101,"&hfr;"],[1048,"&Icy;"],[1080,"&icy;"],[120102,"&ifr;"],[1049,"&Jcy;"],[1081,"&jcy;"],[120077,"&Jfr;"],[120103,"&jfr;"],[1050,"&Kcy;"],[1082,"&kcy;"],[120078,"&Kfr;"],[120104,"&kfr;"],[1051,"&Lcy;"],[1083,"&lcy;"],[120079,"&Lfr;"],[120105,"&lfr;"],[9674,"&loz;"],[10501,"&Map;"],[1052,"&Mcy;"],[1084,"&mcy;"],[120080,"&Mfr;"],[120106,"&mfr;"],[1053,"&Ncy;"],[1085,"&ncy;"],[120081,"&Nfr;"],[120107,"&nfr;"],[1054,"&Ocy;"],[1086,"&ocy;"],[120082,"&Ofr;"],[120108,"&ofr;"],[1055,"&Pcy;"],[1087,"&pcy;"],[120083,"&Pfr;"],[120109,"&pfr;"],[120084,"&Qfr;"],[120110,"&qfr;"],[1056,"&Rcy;"],[1088,"&rcy;"],[120111,"&rfr;"],[1057,"&Scy;"],[1089,"&scy;"],[120086,"&Sfr;"],[120112,"&sfr;"],[9633,"&squ;"],[1058,"&Tcy;"],[1090,"&tcy;"],[120087,"&Tfr;"],[120113,"&tfr;"],[1059,"&Ucy;"],[1091,"&ucy;"],[120088,"&Ufr;"],[120114,"&ufr;"],[1042,"&Vcy;"],[1074,"&vcy;"],[120089,"&Vfr;"],[120115,"&vfr;"],[120090,"&Wfr;"],[120116,"&wfr;"],[120091,"&Xfr;"],[120117,"&xfr;"],[1067,"&Ycy;"],[1099,"&ycy;"],[120092,"&Yfr;"],[120118,"&yfr;"],[1047,"&Zcy;"],[1079,"&zcy;"],[120119,"&zfr;"],[119964,"&Ascr;"],[119990,"&ascr;"],[9141,"&bbrk;"],[8976,"&bnot;"],[9552,"&boxH;"],[9472,"&boxh;"],[9553,"&boxV;"],[9474,"&boxv;"],[119991,"&bscr;"],[1063,"&CHcy;"],[1095,"&chcy;"],[710,"&circ;"],[119966,"&Cscr;"],[119992,"&cscr;"],[10597,"&dHar;"],[1026,"&DJcy;"],[1106,"&djcy;"],[119967,"&Dscr;"],[119993,"&dscr;"],[1029,"&DScy;"],[1109,"&dscy;"],[9663,"&dtri;"],[1039,"&DZcy;"],[1119,"&dzcy;"],[9837,"&flat;"],[119995,"&fscr;"],[1027,"&GJcy;"],[1107,"&gjcy;"],[119970,"&Gscr;"],[119997,"&hscr;"],[1045,"&IEcy;"],[1077,"&iecy;"],[1025,"&IOcy;"],[1105,"&iocy;"],[119998,"&iscr;"],[119973,"&Jscr;"],[119999,"&jscr;"],[1061,"&KHcy;"],[1093,"&khcy;"],[1036,"&KJcy;"],[1116,"&kjcy;"],[119974,"&Kscr;"],[120000,"&kscr;"],[10550,"&ldca;"],[10594,"&lHar;"],[1033,"&LJcy;"],[1113,"&ljcy;"],[120001,"&lscr;"],[9667,"&ltri;"],[9794,"&male;"],[10016,"&malt;"],[120002,"&mscr;"],[1034,"&NJcy;"],[1114,"&njcy;"],[119977,"&Nscr;"],[120003,"&nscr;"],[731,"&ogon;"],[119978,"&Oscr;"],[119979,"&Pscr;"],[120005,"&pscr;"],[119980,"&Qscr;"],[120006,"&qscr;"],[10551,"&rdca;"],[9645,"&rect;"],[10596,"&rHar;"],[730,"&ring;"],[120007,"&rscr;"],[9657,"&rtri;"],[10038,"&sext;"],[1064,"&SHcy;"],[1096,"&shcy;"],[9642,"&squf;"],[119982,"&Sscr;"],[120008,"&sscr;"],[9734,"&star;"],[9834,"&sung;"],[9140,"&tbrk;"],[10536,"&toea;"],[10537,"&tosa;"],[119983,"&Tscr;"],[120009,"&tscr;"],[1062,"&TScy;"],[1094,"&tscy;"],[10595,"&uHar;"],[119984,"&Uscr;"],[120010,"&uscr;"],[9653,"&utri;"],[119985,"&Vscr;"],[120011,"&vscr;"],[119986,"&Wscr;"],[120012,"&wscr;"],[10236,"&xmap;"],[119987,"&Xscr;"],[120013,"&xscr;"],[1071,"&YAcy;"],[1103,"&yacy;"],[1031,"&YIcy;"],[1111,"&yicy;"],[119988,"&Yscr;"],[120014,"&yscr;"],[1070,"&YUcy;"],[1102,"&yucy;"],[1046,"&ZHcy;"],[1078,"&zhcy;"],[119989,"&Zscr;"],[120015,"&zscr;"],[9251,"&blank;"],[9618,"&blk12;"],[9617,"&blk14;"],[9619,"&blk34;"],[9608,"&block;"],[9559,"&boxDL;"],[9558,"&boxDl;"],[9557,"&boxdL;"],[9488,"&boxdl;"],[9556,"&boxDR;"],[9555,"&boxDr;"],[9554,"&boxdR;"],[9484,"&boxdr;"],[9574,"&boxHD;"],[9572,"&boxHd;"],[9573,"&boxhD;"],[9516,"&boxhd;"],[9577,"&boxHU;"],[9575,"&boxHu;"],[9576,"&boxhU;"],[9524,"&boxhu;"],[9565,"&boxUL;"],[9564,"&boxUl;"],[9563,"&boxuL;"],[9496,"&boxul;"],[9562,"&boxUR;"],[9561,"&boxUr;"],[9560,"&boxuR;"],[9492,"&boxur;"],[9580,"&boxVH;"],[9579,"&boxVh;"],[9578,"&boxvH;"],[9532,"&boxvh;"],[9571,"&boxVL;"],[9570,"&boxVl;"],[9569,"&boxvL;"],[9508,"&boxvl;"],[9568,"&boxVR;"],[9567,"&boxVr;"],[9566,"&boxvR;"],[9500,"&boxvr;"],[728,"&Breve;"],[711,"&caron;"],[10003,"&check;"],[9827,"&clubs;"],[10007,"&cross;"],[733,"&dblac;"],[9830,"&diams;"],[9662,"&dtrif;"],[10607,"&duhar;"],[10609,"&erarr;"],[9649,"&fltns;"],[8994,"&frown;"],[1030,"&Iukcy;"],[1110,"&iukcy;"],[1028,"&Jukcy;"],[1108,"&jukcy;"],[10510,"&lBarr;"],[10508,"&lbarr;"],[10098,"&lbbrk;"],[8968,"&lceil;"],[9604,"&lhblk;"],[9722,"&lltri;"],[9666,"&ltrif;"],[9838,"&natur;"],[9021,"&ovbar;"],[9742,"&phone;"],[10547,"&rarrc;"],[10512,"&RBarr;"],[10511,"&rBarr;"],[10509,"&rbarr;"],[10099,"&rbbrk;"],[8969,"&rceil;"],[9656,"&rtrif;"],[9839,"&sharp;"],[8995,"&smile;"],[9733,"&starf;"],[732,"&tilde;"],[1035,"&TSHcy;"],[1115,"&tshcy;"],[1038,"&Ubrcy;"],[1118,"&ubrcy;"],[10606,"&udhar;"],[9600,"&uhblk;"],[9720,"&ultri;"],[9721,"&urtri;"],[9652,"&utrif;"],[9711,"&xcirc;"],[9661,"&xdtri;"],[10234,"&xhArr;"],[10231,"&xharr;"],[10232,"&xlArr;"],[10229,"&xlarr;"],[10233,"&xrArr;"],[10230,"&xrarr;"],[9651,"&xutri;"],[8966,"&Barwed;"],[8965,"&barwed;"],[9005,"&cylcty;"],[10623,"&dfisht;"],[8990,"&dlcorn;"],[8973,"&dlcrop;"],[8991,"&drcorn;"],[8972,"&drcrop;"],[9792,"&female;"],[8531,"&frac13;"],[8533,"&frac15;"],[8537,"&frac16;"],[8539,"&frac18;"],[8532,"&frac23;"],[8534,"&frac25;"],[8535,"&frac35;"],[8540,"&frac38;"],[8536,"&frac45;"],[8538,"&frac56;"],[8541,"&frac58;"],[8542,"&frac78;"],[10616,"&gtrarr;"],[1066,"&HARDcy;"],[1098,"&hardcy;"],[9829,"&hearts;"],[1032,"&Jsercy;"],[1112,"&jsercy;"],[10525,"&larrfs;"],[10553,"&larrpl;"],[10523,"&lAtail;"],[10521,"&latail;"],[10620,"&lfisht;"],[8970,"&lfloor;"],[10602,"&lharul;"],[10603,"&llhard;"],[9136,"&lmoust;"],[10605,"&lrhard;"],[10614,"&ltlarr;"],[9646,"&marker;"],[10532,"&nearhk;"],[10500,"&nvHarr;"],[10498,"&nvlArr;"],[10499,"&nvrArr;"],[10531,"&nwarhk;"],[10535,"&nwnear;"],[10613,"&rarrap;"],[10526,"&rarrfs;"],[10565,"&rarrpl;"],[10518,"&Rarrtl;"],[10524,"&rAtail;"],[10522,"&ratail;"],[10621,"&rfisht;"],[8971,"&rfloor;"],[10604,"&rharul;"],[9137,"&rmoust;"],[10533,"&searhk;"],[1065,"&SHCHcy;"],[1097,"&shchcy;"],[1068,"&SOFTcy;"],[1100,"&softcy;"],[9023,"&solbar;"],[9824,"&spades;"],[10534,"&swarhk;"],[10538,"&swnwar;"],[8982,"&target;"],[8981,"&telrec;"],[9014,"&topbot;"],[9708,"&tridot;"],[10622,"&ufisht;"],[8988,"&ulcorn;"],[8975,"&ulcrop;"],[8989,"&urcorn;"],[8974,"&urcrop;"],[9084,"&angzarr;"],[10552,"&cudarrl;"],[10549,"&cudarrr;"],[10557,"&cularrp;"],[10556,"&curarrm;"],[10568,"&harrcir;"],[10527,"&larrbfs;"],[10611,"&larrsim;"],[10599,"&ldrdhar;"],[10598,"&luruhar;"],[10528,"&rarrbfs;"],[10612,"&rarrsim;"],[10601,"&rdldhar;"],[10600,"&ruluhar;"],[10610,"&simrarr;"],[10617,"&subrarr;"],[10619,"&suplarr;"],[9142,"&bbrktbrk;"],[10513,"&DDotrahd;"],[10239,"&dzigrarr;"],[9191,"&elinters;"],[10571,"&ldrushar;"],[10570,"&lurdshar;"],[9006,"&profalar;"],[8978,"&profline;"],[8979,"&profsurf;"],[9186,"&trpezium;"],[10569,"&Uarrocir;"],[9182,"&OverBrace;"],[9183,"&UnderBrace;"],[10514,"&UpArrowBar;"],[10515,"&DownArrowBar;"],[10608,"&RoundImplies;"],[10586,"&LeftTeeVector;"],[10578,"&LeftVectorBar;"],[10587,"&RightTeeVector;"],[10579,"&RightVectorBar;"],[10574,"&LeftRightVector;"],[10592,"&LeftUpTeeVector;"],[10584,"&LeftUpVectorBar;"],[9180,"&OverParenthesis;"],[9723,"&EmptySmallSquare;"],[10577,"&LeftUpDownVector;"],[10588,"&RightUpTeeVector;"],[10580,"&RightUpVectorBar;"],[9181,"&UnderParenthesis;"],[10590,"&DownLeftTeeVector;"],[10582,"&DownLeftVectorBar;"],[9724,"&FilledSmallSquare;"],[10593,"&LeftDownTeeVector;"],[10585,"&LeftDownVectorBar;"],[10575,"&RightUpDownVector;"],[10072,"&VerticalSeparator;"],[10591,"&DownRightTeeVector;"],[10583,"&DownRightVectorBar;"],[10589,"&RightDownTeeVector;"],[10581,"&RightDownVectorBar;"],[10576,"&DownLeftRightVector;"],[9643,"&EmptyVerySmallSquare;"]]) HTML_CARTOUCHE_PREFERRED.set(cp, name);
  const HTML_CARTOUCHE_SEQUENCE_PREFERRED = new Map([["\u223e\u0333","&acE;"],["=\u20e5","&bne;"],["\u2267\u0338","&ngE;"],["\u22d9\u0338","&nGg;"],["\u226b\u20d2","&nGt;"],["\u2266\u0338","&nlE;"],["\u22d8\u0338","&nLl;"],["\u226a\u20d2","&nLt;"],["\u2220\u20d2","&nang;"],["\u2a70\u0338","&napE;"],["\u2a7e\u0338","&nges;"],["\u226b\u0338","&nGtv;"],["\u2a7d\u0338","&nles;"],["\u226a\u0338","&nLtv;"],["\u2aaf\u0338","&npre;"],["\u2ab0\u0338","&nsce;"],["\u224d\u20d2","&nvap;"],["\u2265\u20d2","&nvge;"],[">\u20d2","&nvgt;"],["\u2264\u20d2","&nvle;"],["<\u20d2","&nvlt;"],["\u223d\u0331","&race;"],["fj","&fjlig;"],["\u224b\u0338","&napid;"],["\u224e\u0338","&nbump;"],["\u2250\u0338","&nedot;"],["\u2242\u0338","&nesim;"],["\u2202\u0338","&npart;"],["\u2ac5\u0338","&nsubE;"],["\u2ac6\u0338","&nsupE;"],["\u223c\u20d2","&nvsim;"],["\u2282\u20d2","&vnsub;"],["\u2283\u20d2","&vnsup;"],["\u224f\u0338","&nbumpe;"],["\u22f9\u0338","&notinE;"],["\u2afd\u20e5","&nparsl;"],["\u2933\u0338","&nrarrc;"],["\u219d\u0338","&nrarrw;"],["\u2261\u20e5","&bnequiv;"],["\u22b4\u20d2","&nvltrie;"],["\u22b5\u20d2","&nvrtrie;"],["\u2a6d\u0338","&ncongdot;"],["\u22f5\u0338","&notindot;"],["\u205f\u200a","&ThickSpace;"],["\u228f\u0338","&NotSquareSubset;"],["\u227f\u0338","&NotSucceedsTilde;"],["\u2aa1\u0338","&NotNestedLessLess;"],["\u2290\u0338","&NotSquareSuperset;"],["\u29cf\u0338","&NotLeftTriangleBar;"],["\u29d0\u0338","&NotRightTriangleBar;"],["\u2aa2\u0338","&NotNestedGreaterGreater;"]]);
  function htmlReferenceAt(source, index) {
    if (source[index] !== '&') return null;
    const m = /^&[A-Za-z][A-Za-z0-9]*;/.exec(source.slice(index));
    const cp = m && HTML_CARTOUCHE_REFERENCES.get(m[0]);
    return cp == null ? null : { text:m[0], value:typeof cp === "string" ? cp : String.fromCodePoint(cp) };
  }
  function literalHtmlRenderText(ch, missing) {
    const cp = ch.codePointAt(0);
    // Leave ordinary ASCII literal artwork alone, except reserved syntax.
    if (cp >= 32 && cp <= 126 && !'&"\\<>[]'.includes(ch)) return ch;
    const name = HTML_CARTOUCHE_PREFERRED.get(cp);
    if (name) return name;
    missing.add(cp);
    return ch; // Lossless fallback; never invent a numeric reference or alias.
  }
  const MIXED_QUOTE_RE = /^["“”]$/u;
  const CURRENCY_HEAD_RE = /^\p{Sc}$/u;
  function readMixedLiteral(source, start = 0) {
    if (!MIXED_QUOTE_RE.test(source[start] || '')) return null;
    let value = '', valid = true; const tokens = [];
    for (let i = start + 1; i < source.length; i++) {
      const ch = source[i];
      if (ch === '\\') {
        const next = source[i + 1];
        if (next === '\\' || MIXED_QUOTE_RE.test(next || '')) {
          const decoded = next === '\\' ? '\\' : '"';
          tokens.push({text:source.slice(i,i+2),value:decoded}); value += decoded; i++; continue;
        }
        valid = false; tokens.push({text:ch,value:ch}); value += ch; continue;
      }
      if (MIXED_QUOTE_RE.test(ch)) return { value, end: i + 1, valid, tokens,
        head: quoteLiteralHead(value, tokens) };
      if (/[\r\n]/.test(ch)) return null;
      const ref = htmlReferenceAt(source,i);
      if (ref) { tokens.push(ref); value += ref.value; i += ref.text.length-1; continue; }
      const scalar = String.fromCodePoint(source.codePointAt(i));
      tokens.push({text:scalar,value:scalar}); value += scalar; i += scalar.length-1;
    }
    return null;
  }
  function quoteLiteralHead(value, tokens = []) {
    // Preserve decoded Unicode except where it would be reinterpreted as syntax.
    // In particular a literal &Omega; must round-trip without recursive decoding.
    const text = String(value); let out = '"';
    // fj is an ordinary ASCII letter pair unless the user explicitly requests
    // &fjlig;. Retain that explicit entity through canonicalization.
    const explicitFj = new Set(); let tokenOffset = 0;
    for (const token of tokens) {
      if (token.text === '&fjlig;') explicitFj.add(tokenOffset);
      tokenOffset += token.value.length;
    }
    for (let i=0;i<text.length;) {
      if (explicitFj.has(i)) { out += '&fjlig;'; i += 2; continue; }
      const ch=String.fromCodePoint(text.codePointAt(i));
      if (ch === '&' && htmlReferenceAt(text,i)) out += '&amp;';
      else if (ch === '“' || ch === '”') out += HTML_CARTOUCHE_PREFERRED.get(ch.codePointAt(0));
      else if (ch === '"' || ch === '\\') out += '\\'+ch;
      else out += ch;
      i+=ch.length;
    }
    return out+'"';
  }
  function isLiteralNumericHead(head) {
    const s = String(head || '');
    const q = readMixedLiteral(s);
    return !!(q && q.valid && q.value.length && q.end === s.length);
  }
  function readMixedCartouche(source, start = 0) {
    if (source[start] !== '[') return null;
    const sections = []; let pos = start + 1, ordinaryStart = pos;
    while (pos < source.length) {
      if (source[pos] === ']') {
        if (pos > ordinaryStart) sections.push({ kind: 'pona', text: source.slice(ordinaryStart, pos) });
        return { end: pos + 1, sections, hasLiteral: sections.some(x => x.kind === 'literal') };
      }
      if (MIXED_QUOTE_RE.test(source[pos])) {
        const q = readMixedLiteral(source, pos);
        if (!q) return null;
        if (pos > ordinaryStart) sections.push({ kind: 'pona', text: source.slice(ordinaryStart, pos) });
        sections.push({ kind: 'literal', text: source.slice(pos, q.end), ...q });
        pos = q.end; ordinaryStart = pos; continue;
      }
      pos++;
    }
    return null;
  }
  function stripMixedBodyScales(body) {
    return String(body).replace(/([a-z]+|:)[ \t]*(1\/4|1\/3|1\/2|2\/3|3\/4|[¼⅓½⅔¾])(?![0-9/])/gi, '$1');
  }
  // A conventional tail begins with a letter or degree sign; further letters,
  // marks and digits belong to the same literal. Other punctuation uses quotes.
  const CONVENTIONAL_LITERAL_TAIL_RE = /^([+\-−]?(?:(?:\d[\d,_-]*(?:\.\d[\d,_-]*)?|\.\d+)(?:[eE][+-]?\d+|\*10\^[+-]?\d+|\*10[+-]\d+|\+\d[\d,_-]*\/\d[\d,_-]*|\/\d[\d,_-]*|[¼½¾⅐-⅞↉])?|[¼½¾⅐-⅞↉])%?)([\p{L}°][\p{L}\p{M}\p{N}]*)(?![\p{L}\p{M}\p{N}_°])/u;
  function readConventionalLiteralTail(s) {
    const m = CONVENTIONAL_LITERAL_TAIL_RE.exec(s);
    if (!m || /^[kMBT]$/.test(m[2]) || /[,_-]$/.test(m[1])) return null;
    // Do not repurpose reserved radix notation, or silently truncate an
    // unquoted compound unit. Use explicit quoted tails for these cases.
    if (/^[+\-−]?0(?:[xX][0-9A-Fa-f]+|[bB][01]+)(?![\p{L}\p{N}])/u.test(s) ||
        /^(?:[\/^*·]|\.\d)/u.test(s.slice(m[0].length))) return null;
    return { tail: quoteLiteralHead(m[2]), value: m[2], inner: m[1],
      format: 'literal-tail-conventional', end: m[0].length };
  }

  function readLiteralNumericSyntax(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    // Head-preserving abbreviated code. Read the quote before looking for ~.
    if (s.startsWith('#~')) {
      const q = readMixedLiteral(s, 2);
      if (q && q.valid && q.value && s[q.end] === '~' && /^[+A-Za-z]+$/.test(s.slice(q.end + 1)))
        return { head: q.head, value: q.value, inner: '#~' + s.slice(q.end + 1), format: 'literal-code' };
      const m = /^#~([+A-Za-z]+)~/.exec(s);
      if (m) {
        const tail = readMixedLiteral(s,m[0].length);
        if (tail?.valid && tail.value && tail.end === s.length)
          return {tail:tail.head,value:tail.value,inner:'#~'+m[1],format:'literal-tail-code'};
      }
      return null;
    }
    if (s.startsWith('[')) {
      const cart = readMixedCartouche(s);
      if (!cart || cart.end !== s.length) return null;
      const parts = cart.sections.filter(x => x.kind === 'literal' || x.text.trim());
      if (parts.length === 2 && parts[0].kind === 'pona' && parts[1].kind === 'literal') {
        const q = parts[1];
        const body = stripMixedBodyScales(parts[0].text).trim();
        // A terminal nanpa distinguishes a numeric body from a mixed name.
        // Accept the old explicit heading, but validate a headless body by
        // restoring the virtual ordinary heading for the numeric parser.
        if (!q.valid || !q.value || !/\bnanpa$/i.test(body)) return null;
        const ordinaryBody = /^nanpa\s*:/i.test(body) ? body : 'nanpa : ' + body;
        return {tail:q.head,value:q.value,inner:'['+ordinaryBody+']',format:'literal-tail-cartouche'};
      }
      if (parts.length !== 2 || parts[0].kind !== 'literal' || parts[1].kind !== 'pona') return null;
      const q = parts[0];
      // Accept headed, compact and historical literal-plus-colon input.
      // Normalize to the ordinary numeric grammar independently of rendering.
      const body = stripMixedBodyScales(parts[1].text).trim().replace(/^:\s*/, '');
      const ordinaryBody = /^nanpa\s*:/i.test(body) ? body : 'nanpa : ' + body;
      if (!q.valid || !q.value || !/^[a-z]/i.test(body)) return null;
      return { head: q.head, value: q.value, inner: '[' + ordinaryBody + ']', format: 'literal-cartouche' };
    }
    const tailWrapper = /^\(([^()\r\n]+)\):/.exec(s);
    if (tailWrapper) {
      const tail = readMixedLiteral(s, tailWrapper[0].length);
      return tail?.valid && tail.value && tail.end === s.length
        ? {tail:tail.head,value:tail.value,inner:tailWrapper[1],format:'literal-tail-wrapper'} : null;
    }
    const q = readMixedLiteral(s);
    if (q) {
      if (!q.valid || !q.value) return null;
      const m = /^:\(([^()\r\n]+)\)$/.exec(s.slice(q.end));
      return m ? { head: q.head, value: q.value, inner: m[1], format: 'literal-wrapper' } : null;
    }
    const first = Array.from(s)[0];
    if (!CURRENCY_HEAD_RE.test(first || '')) {
      const tail = readConventionalLiteralTail(s);
      return tail?.end === s.length ? tail : null;
    }
    const rest = s.slice(first.length);
    const wrapper = /^:\(([^()\r\n]+)\)$/.exec(rest);
    if (!wrapper && !/^[+\-−.\d¼½¾⅐-⅞↉]/u.test(rest)) return null;
    return { head: quoteLiteralHead(first), value: first, inner: wrapper ? wrapper[1] : rest,
      format: wrapper ? 'literal-wrapper' : 'currency-prefix' };
  }
  // Scanner for text, before ordinary quoted-text segmentation. Complete
  // wrappers only; "EUR"123 is deliberately not a literal numeric expression.
  function literalNumericSpanAt(s, i) {
    const code = s.startsWith('#~', i);
    const q = readMixedLiteral(s, i + (code ? 2 : 0));
    if (code && !q) {
      const m = /^#~[+A-Za-z]+~/.exec(s.slice(i));
      if (m) {
        const tail = readMixedLiteral(s,i+m[0].length);
        if (tail?.valid && tail.value) return tail.end;
      }
    }
    if (s[i] === '(') {
      const m = /^\(([^()\r\n]+)\):/.exec(s.slice(i));
      if (m) {
        const tail = readMixedLiteral(s,i+m[0].length);
        if (tail?.valid && tail.value) return tail.end;
      }
    }
    if (q && q.valid && q.value) {
      const tail = s.slice(q.end);
      const m = code ? /^~[+A-Za-z]+(?![A-Za-z0-9_~])/.exec(tail) : /^:\([^()\r\n]+\)/.exec(tail);
      if (m) return q.end + m[0].length;
    }
    const first = String.fromCodePoint(s.codePointAt(i));
    if (!CURRENCY_HEAD_RE.test(first)) {
      // Do not start a number inside a word, date, time or currency token.
      if (!/^[+\-−.\d¼½¾⅐-⅞↉]$/u.test(first)) return -1;
      if (i > 0 && /[\p{L}\p{M}\p{N}_.:+\-−/\p{Sc}]$/u.test(s.slice(Math.max(0,i-2),i))) return -1;
      const tail = readConventionalLiteralTail(s.slice(i));
      return tail ? i + tail.end : -1;
    }
    const tail = s.slice(i + first.length);
    const wrapper = /^:\([^()\r\n]+\)/.exec(tail);
    if (wrapper) return i + first.length + wrapper[0].length;
    const num = /^[+\-−]?(?:(?:\d[\d,_-]*(?:\.\d[\d,_-]*)?|\.\d+)(?:[eE][+-]?\d+|\*10\^[+-]?\d+|\*10[+-]\d+|\+\d[\d,_-]*\/\d[\d,_-]*|\/\d[\d,_-]*|[kMTB]|[¼½¾⅐-⅞↉])?|[¼½¾⅐-⅞↉])%?(?![\p{L}\p{N}_/]|\.\d)/u.exec(tail);
    return num ? i + first.length + num[0].replace(/[, _-]+$/, '').length : -1;
  }

  // Only a complete, semantically valid expression is protected/segmented as
  // a literal number. Keep lexical recognition separate from validation so an
  // invalid wrapper falls through to the ordinary quote/text parser unchanged.
  function validatedLiteralNumericSpanAt(s, i, parser = {}) {
    if (parser.enableLiteralNumericHeads === false || !_npNanpaColonParsingFromOpts(parser)) return -1;
    const end = literalNumericSpanAt(s, i);
    if (end <= i) return -1;
    const parsed = NanpaParser.parseNumber(s.slice(i, end), parser);
    return parsed?.isLiteralHead === true || parsed?.isLiteralTail === true ? end : -1;
  }

  // Native ASCII quoted cartouches are a font-specific capability. This scanner
  // leaves the complete source byte-for-byte intact for OpenType shaping.
  function findNativeAsciiQuotedCartoucheEnd(source, openIndex) {
    if (!source.startsWith('["', openIndex)) return -1;
    let i = openIndex + 2;
    while (i < source.length - 1) {
      // Backslash only protects the two defined literal-font escape sequences.
      if (source[i] === '\\' && (source[i + 1] === '"' || source[i + 1] === '\\')) {
        i += 2;
        continue;
      }
      if (source[i] === '"' && source[i + 1] === ']') return i + 2;
      i += 1;
    }
    return -1;
  }

  // Standard V6 Ligatures capability; legacy fonts can explicitly opt out.
  // te/to interpretation retains ordinary TP parsing but protects explicit literal references.
  function useHtmlQuotedLiterals(parser = {}) {
    return parser.htmlQuotedLiterals === true && parser.interpretDoubleQuotesAsTeTo !== true;
  }

  function splitLineIntoAstSegments(line, nativeAsciiQuotedCartouches = false, parser = {}, scanImages = true) {
    const s = String(line ?? '');
    const out = [];
    let i = 0;
    let start = 0;
    const pushText = (a, b) => { if (b > a) out.push({ kind: 'text', value: s.slice(a, b) }); };
    while (i < s.length) {
      const ch = s[i];
      const literalEnd = validatedLiteralNumericSpanAt(s, i, parser);
      if (literalEnd > i) {
        pushText(start, i);
        out.push({kind: 'literalNumber', value: s.slice(i,literalEnd), sourceStart:i, sourceEnd:literalEnd});
        i = literalEnd; start = i; continue;
      }
      if (ch === '[') {
        const mixed = readMixedCartouche(s, i);
        if (mixed && mixed.hasLiteral) {
          const significant = mixed.sections.filter(x => x.kind === 'literal' || x.text.trim());
          const isPure = significant.length === 1 && significant[0].kind === 'literal';
          // Preserve existing [""] force-ordinary escape and old pure literal path.
          const forceOrdinary = s.startsWith('[""', i) && significant[0]?.value === '' && significant.every((x,j)=>j===0 || x.kind==='pona');
          if ((!forceOrdinary || (parser.mixedCartouches === true || parser.htmlCartoucheReferences === true)) && (!isPure || (parser.mixedCartouches === true || parser.htmlCartoucheReferences === true))) {
            pushText(start, i);
            out.push({kind:'mixedCartouche', value:s.slice(i,mixed.end), sourceStart:i, sourceEnd:mixed.end});
            i=mixed.end; start=i; continue;
          }
        }
      }
      if (nativeAsciiQuotedCartouches && s.startsWith('["', i) && !s.startsWith('[""]', i)) {
        const end = findNativeAsciiQuotedCartoucheEnd(s, i);
        if (end > i) {
          pushText(start, i);
          out.push({ kind: 'nativeAsciiQuotedCartouche', value: s.slice(i, end), sourceStart: i, sourceEnd: end });
          i = end; start = i; continue;
        }
      }
      if (ch === '[') {
        const j = s.indexOf(']', i + 1);
        if (j < 0) break;
        pushText(start, i);
        out.push({ kind: 'bracket', value: s.slice(i + 1, j) });
        i = j + 1; start = i; continue;
      }
      if (useHtmlQuotedLiterals(parser) && MIXED_QUOTE_RE.test(ch)) {
        const literal = readMixedLiteral(s,i);
        if (literal) {
          pushText(start,i);
          out.push({kind:'quote',value:s.slice(i+1,literal.end-1),openQuote:ch,
            closeQuote:s[literal.end-1],sourceStart:i,sourceEnd:literal.end});
          i=literal.end;start=i;continue;
        }
      }
      if (ch === '"' || ch === '“') {
        const openCh = ch;
        const closeCh = (openCh === '“') ? '”' : '"';
        let j = i + 1; let found = false;
        while (j < s.length) {
          const cj = s[j];
          const isClose = (cj === closeCh) || (openCh === '“' && cj === '"') || (openCh === '"' && cj === '”');
          if (isClose && !isBackslashEscapedAt(s, j)) { found = true; break; }
          j++;
        }
        if (!found) break;
        pushText(start, i);
        out.push({
          kind: 'quote',
          value: s.slice(i + 1, j),
          openQuote: openCh,
          closeQuote: s[j],
          sourceStart: i,
          sourceEnd: j + 1
        });
        i = j + 1; start = i; continue;
      }
      if (scanImages && s.startsWith('img(', i)) {
        let j = i + 4;
        let depth = 1;
        let quote = null;
        let esc = false;
        while (j < s.length) {
          const cj = s[j];
          if (esc) { esc = false; j++; continue; }
          if (cj === '\\') { esc = true; j++; continue; }
          if (quote) { if (cj === quote) quote = null; j++; continue; }
          if (cj === '"' || cj === "'") { quote = cj; j++; continue; }
          if (cj === '(') depth++;
          else if (cj === ')') { depth--; if (depth === 0) break; }
          j++;
        }
        if (j >= s.length) break;
        pushText(start, i);
        out.push({ kind: 'image', value: parseImgArgs(s.slice(i + 4, j)) });
        i = j + 1; start = i; continue;
      }
      i++;
    }
    pushText(start, s.length);
    return out;
  }

  const EARLY_TEXT_ALIAS_SUBSTITUTIONS = Object.freeze([
    ["'cartouche-start'", "["],
    ["'cartouche-end'", "]"],
    ["'zw-joiner'", "&"],
    ["'stack-joiner'", "-"],
    ["'nesting-joiner'", "+"],
    ["'ideographic-space'", " zz "],
    ["'long-start'", "("],
    ["'long-end'", ")"],
    ["'left-bracket'", " te "],
    ["'right-bracket'", " to "],
    ["'middle-dot'", "."],
    ["'colon'", ":"],
    ["'tally'", ","],
  ]);

  function replaceAllLiteral(haystack, needle, replacement) {
    return String(haystack ?? '').split(needle).join(replacement);
  }

  function preprocessTextAliases(input, parser = {}) {
    const s = String(input ?? '');
    // Only the new literal spans are protected from convenience aliases. The
    // established ordinary-text and ordinary-quotation paths are unchanged.
    const pieces = []; let pos = 0, start = 0;
    const apply = text => {
      for (const [needle, replacement] of EARLY_TEXT_ALIAS_SUBSTITUTIONS) {
        text = replaceAllLiteral(text, needle, replacement);
      }
      return text;
    };
    while (pos < s.length) {
      const cart = s[pos] === '[' ? readMixedCartouche(s,pos) : null;
      if (cart?.hasLiteral) {
        pieces.push(apply(s.slice(start,pos)), '[', ...cart.sections.map(section=>
          section.kind === 'literal' ? section.text : apply(section.text)), ']');
        start = pos = cart.end;
        continue;
      }
      const tailEnd = (s[pos] === '(' || s.startsWith('#~',pos)) ? validatedLiteralNumericSpanAt(s,pos,parser) : -1;
      if (tailEnd > pos) {
        pieces.push(apply(s.slice(start,pos)),s.slice(pos,tailEnd));
        start = pos = tailEnd; continue;
      }
      const q = readMixedLiteral(s,pos);
      if (q) {
        const literalStart = pos>=2 && s.slice(pos-2,pos)==='#~' ? pos-2 : pos;
        if (useHtmlQuotedLiterals(parser) || validatedLiteralNumericSpanAt(s,literalStart,parser)>pos) {
          pieces.push(apply(s.slice(start,pos)),s.slice(pos,q.end));
          start=q.end;
        }
        pos=q.end;
      } else pos++;
    }
    pieces.push(apply(s.slice(start)));
    return pieces.join('');
  }


  const STANDARD_SITELEN_PONA_ASCII_CORE_MODE = 'standard-sitelen-pona-ascii-core';
  const SITELEN_PONA_ASCII_EXTENDED_MODE = 'sitelen-pona-ascii-extended';

  function isStandardSitelenPonaAsciiCoreMode(parser = {}) {
    return String(parser?.mode || '') === STANDARD_SITELEN_PONA_ASCII_CORE_MODE;
  }

  function isSitelenPonaAsciiExtendedMode(parser = {}) {
    return String(parser?.mode || '') === SITELEN_PONA_ASCII_EXTENDED_MODE;
  }

  function normalizeAstInput(input, parser = {}) {
    // The strict standard ASCII core deliberately does not accept the renderer's
    // convenience text aliases (for example 'stack-joiner' or 'long-start').
    // Existing parser modes retain their previous alias preprocessing unchanged.
    const source = isStandardSitelenPonaAsciiCoreMode(parser)
      ? String(input ?? '')
      : preprocessTextAliases(input, parser);
    return source.replace(/\r\n/g, '\n');
  }

  function isUnicodeScalarValue(cp) {
    return Number.isInteger(cp) && cp >= 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF);
  }

  function parseUnicodeCodepointHex(hexText) {
    const hex = String(hexText ?? "");
    if (!/^[0-9A-Fa-f]{1,6}$/.test(hex)) {
      throw new Error(`Invalid Unicode code point hexadecimal value: "${hex}"`);
    }
    const cp = Number.parseInt(hex, 16);
    if (!isUnicodeScalarValue(cp)) {
      throw new Error(`Invalid Unicode scalar value U+${hex.toUpperCase()}`);
    }
    return cp;
  }

  // Locate explicit U+... runs in ordinary renderer text. Horizontal whitespace
  // between consecutive valid escapes belongs to the source syntax only and is
  // deliberately omitted from the emitted codepoint run.
  function findRawUnicodeCodepointSequences(input) {
    const s = String(input ?? "");
    if (!s) return [];

    const tokenRe = /U\+([0-9A-Fa-f]{1,6})(?![0-9A-Fa-f])/gi;
    const tokens = [];
    let m;
    while ((m = tokenRe.exec(s)) !== null) {
      const cp = parseUnicodeCodepointHex(m[1]);
      tokens.push({
        index: m.index,
        end: tokenRe.lastIndex,
        sourceText: m[0],
        cp
      });
    }
    if (!tokens.length) return [];

    const groups = [];
    let current = null;
    for (const tok of tokens) {
      if (
        current &&
        /^[ \t]*$/.test(s.slice(current.end, tok.index))
      ) {
        current.end = tok.end;
        current.cps.push(tok.cp);
        current.sourceText = s.slice(current.index, current.end);
        continue;
      }
      current = {
        kind: "rawCodepoints",
        index: tok.index,
        end: tok.end,
        sourceText: tok.sourceText,
        cps: [tok.cp]
      };
      groups.push(current);
    }
    return groups;
  }

  function parseCompleteUnicodeCodepointInput(input) {
    const raw = String(input ?? "").trim();
    if (!raw) return [];

    if (/U\+/i.test(raw)) {
      const hits = findRawUnicodeCodepointSequences(raw);
      if (!hits.length) throw new Error("No valid U+ Unicode code points were found.");

      let pos = 0;
      const cps = [];
      for (const hit of hits) {
        if (!/^[ \t\r\n]*$/.test(raw.slice(pos, hit.index))) {
          throw new Error(`Invalid text between Unicode code points: "${raw.slice(pos, hit.index)}"`);
        }
        cps.push(...hit.cps);
        pos = hit.end;
      }
      if (!/^[ \t\r\n]*$/.test(raw.slice(pos))) {
        throw new Error(`Invalid text after Unicode code points: "${raw.slice(pos)}"`);
      }
      return cps;
    }

    // Preserve the older whitespace-separated bare-hex API form.
    return raw.split(/\s+/).map(parseUnicodeCodepointHex);
  }

  const DEFAULT_RENDERER_PARSER_OPTIONS = Object.freeze({
    // Shared renderer default: preserve the caller's physical input lines.
    breakLinesAtFullStops: false,
    suppressLiteralNumericNanpaPrefix: false,
    mixedCartouches: true,
    htmlCartoucheReferences: true,
    htmlQuotedLiterals: true,
    scientificCartoucheAliases: false,
    cartoucheVulgarFractions: true,
    emulateLegacyCartoucheScaling: false,
    cartoucheCommaTallyMarks: true,
    cartoucheTallyMode: "ucsur"
  });

  // Resolve only the standard font capabilities here. Keep omitted values
  // distinct from explicit false, and retain the historical tally aliases.
  const STANDARD_FONT_OPTION_ALIASES = Object.freeze({
    mixedCartouches: [],
    htmlCartoucheReferences: [],
    htmlQuotedLiterals: [],
    scientificCartoucheAliases: [],
    cartoucheVulgarFractions: [],
    emulateLegacyCartoucheScaling: [],
    cartoucheCommaTallyMarks: ['commaTallyInCartouche', 'enableCartoucheCommaTally'],
    cartoucheTallyMode: ['cartoucheCommaTallyMode', 'tallyMode']
  });

  function resolveStandardFontOptions(...sources) {
    const resolved = {};
    for (const [key, aliases] of Object.entries(STANDARD_FONT_OPTION_ALIASES)) {
      for (const source of sources) {
        const value = [key, ...aliases].map(name => source?.[name]).find(v => v != null);
        if (value != null) { resolved[key] = value; break; }
      }
    }
    // Older explicit opt-ins still select their historical encoding unless
    // the caller explicitly requests the newer native capability as well.
    if (resolved.emulateLegacyCartoucheScaling === true && resolved.cartoucheVulgarFractions == null)
      resolved.cartoucheVulgarFractions = false;
    if (resolved.scientificCartoucheAliases === true) {
      if (resolved.htmlCartoucheReferences == null) resolved.htmlCartoucheReferences = false;
      if (resolved.htmlQuotedLiterals == null && resolved.htmlCartoucheReferences === false)
        resolved.htmlQuotedLiterals = false;
    }
    for (const key of Object.keys(STANDARD_FONT_OPTION_ALIASES)) {
      const value = resolved[key] ?? DEFAULT_RENDERER_PARSER_OPTIONS[key];
      resolved[key] = key === 'cartoucheTallyMode' ? normalizeCartoucheTallyMode(value)
        : key === 'cartoucheCommaTallyMarks' ? !!value : value === true;
    }
    return resolved;
  }

  function withStandardParserDefaults(parser = {}) {
    return { ...DEFAULT_RENDERER_PARSER_OPTIONS, ...(parser || {}), ...resolveStandardFontOptions(parser) };
  }

  function isSentenceFullStopAt(text, index) {
    const s = String(text ?? '');
    if (s[index] !== '.') return false;

    // A decimal point inside a number is not a sentence boundary. This covers
    // both ordinary decimals (1.25) and leading-decimal forms (.25 / -.25).
    const prev = index > 0 ? s[index - 1] : '';
    const next = index + 1 < s.length ? s[index + 1] : '';
    const isNumericDecimalPoint = /\d/.test(next) && (
      /\d/.test(prev) ||
      index === 0 ||
      /\s/.test(prev) ||
      /[+\-(,:=]/.test(prev) || CURRENCY_HEAD_RE.test(prev)
    );
    return !isNumericDecimalPoint;
  }

  function splitSourceLineAtFullStops(line, parser = {}) {
    const s = String(line ?? '');
    const out = [];
    let start = 0;
    let quoteOpen = '';
    let squareDepth = 0;
    let parenDepth = 0;
    let braceDepth = 0;

    for (let i = 0; i < s.length; i++) {
      const ch = s[i];

      if (quoteOpen) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        const isClose = ((squareDepth > 0 || useHtmlQuotedLiterals(parser)) && MIXED_QUOTE_RE.test(ch)) ||
          (quoteOpen === '“' && (ch === '”' || ch === '"')) ||
          (quoteOpen === '"' && (ch === '"' || ch === '”'));
        if (isClose) quoteOpen = '';
        continue;
      }

      if (squareDepth === 0 && (MIXED_QUOTE_RE.test(ch) || s.startsWith('#~',i) || CURRENCY_HEAD_RE.test(ch) || ch === '(' || /[+\-−.\d¼½¾⅐-⅞↉]/u.test(ch))) {
        const literalEnd = validatedLiteralNumericSpanAt(s,i,parser);
        if (literalEnd > i) { i = literalEnd - 1; continue; }
      }
      if (ch === '"' || ch === '“' || ((squareDepth > 0 || useHtmlQuotedLiterals(parser)) && ch === '”')) {
        quoteOpen = ch;
        continue;
      }
      if (ch === '[') { squareDepth += 1; continue; }
      if (ch === ']') { squareDepth = Math.max(0, squareDepth - 1); continue; }
      if (ch === '(') { parenDepth += 1; continue; }
      if (ch === ')') { parenDepth = Math.max(0, parenDepth - 1); continue; }
      if (ch === '{') { braceDepth += 1; continue; }
      if (ch === '}') { braceDepth = Math.max(0, braceDepth - 1); continue; }

      if (
        ch !== '.' ||
        squareDepth > 0 ||
        parenDepth > 0 ||
        braceDepth > 0 ||
        !isSentenceFullStopAt(s, i)
      ) continue;

      // Keep adjacent full stops together, so an ellipsis remains on one line.
      let end = i + 1;
      while (end < s.length && s[end] === '.' && isSentenceFullStopAt(s, end)) end += 1;
      out.push(s.slice(start, end));
      start = end;
      i = end - 1;
    }

    const tail = s.slice(start);
    if (tail.trim().length > 0 || out.length === 0) out.push(tail);
    return out;
  }


  // Common Sitelen Pona / UCSUR input normalization.
  //
  // IMPORTANT: this layer is deliberately opt-in by detection. If a line contains
  // no recognized CSP/UCSUR input code point, it returns the original string
  // unchanged and the existing Latin/ASCII parser path is used verbatim.
  //
  // The source textarea is never rewritten. This normalization exists only for
  // parser interpretation so output remains font-independent and can continue
  // through the existing canonical render-adapter pipeline.
  const CSP_INPUT_SPECIAL_CP = Object.freeze({
    CARTOUCHE_START: 0xF1990,
    CARTOUCHE_END: 0xF1991,
    CARTOUCHE_EXTENSION: 0xF1992,
    DEPRECATED_LONG_PI_START: 0xF1993,
    DEPRECATED_LONG_PI_EXTENSION: 0xF1994,
    STACKING_JOINER: 0xF1995,
    SCALING_JOINER: 0xF1996,
    LONG_START: 0xF1997,
    LONG_END: 0xF1998,
    DEPRECATED_LONG_EXTENSION: 0xF1999,
    REVERSE_LONG_START: 0xF199A,
    REVERSE_LONG_END: 0xF199B,
    MIDDLE_DOT: 0xF199C,
    COLON: 0xF199D,
    TALLY: 0xF199E,
    NI_LEFT: 0xF1989,
    NI_UP: 0xF198A,
    NI_RIGHT: 0xF198B,
    SEWI_ALT: 0xF198C,
    TE_PUA: 0xF19B4,
    TO_PUA: 0xF19B5,
    ZWJ: 0x200D,
    IDEOGRAPHIC_SPACE: 0x3000,
    LEFT_CORNER: 0x300C,
    RIGHT_CORNER: 0x300D
  });

  function cspInputWordForCodepoint(cp) {
    if (cp === CSP_INPUT_SPECIAL_CP.NI_LEFT) return "ni<";
    if (cp === CSP_INPUT_SPECIAL_CP.NI_UP) return "ni^";
    if (cp === CSP_INPUT_SPECIAL_CP.NI_RIGHT) return "ni>";
    if (cp === CSP_INPUT_SPECIAL_CP.SEWI_ALT) return "sewi^";
    if (cp === CSP_INPUT_SPECIAL_CP.LEFT_CORNER || cp === CSP_INPUT_SPECIAL_CP.TE_PUA) return "te";
    if (cp === CSP_INPUT_SPECIAL_CP.RIGHT_CORNER || cp === CSP_INPUT_SPECIAL_CP.TO_PUA) return "to";
    if (cp === CSP_INPUT_SPECIAL_CP.IDEOGRAPHIC_SPACE) return "zz";
    const byCp = preferredWordByCp();
    return byCp.get(cp) || null;
  }

  function cspInputTokenForCodepoint(cp) {
    const word = cspInputWordForCodepoint(cp);
    if (word) return { type: "word", text: word };

    switch (cp) {
      case CSP_INPUT_SPECIAL_CP.CARTOUCHE_START: return { type: "cartoucheStart", text: "[" };
      case CSP_INPUT_SPECIAL_CP.CARTOUCHE_END: return { type: "cartoucheEnd", text: "]" };
      case CSP_INPUT_SPECIAL_CP.CARTOUCHE_EXTENSION: return { type: "ignorableControl", text: "" };
      case CSP_INPUT_SPECIAL_CP.DEPRECATED_LONG_PI_START: return { type: "deprecatedLongPiStart", text: "" };
      case CSP_INPUT_SPECIAL_CP.DEPRECATED_LONG_PI_EXTENSION: return { type: "deprecatedLongPiExtension", text: "" };
      case CSP_INPUT_SPECIAL_CP.STACKING_JOINER: return { type: "joiner", text: "-" };
      case CSP_INPUT_SPECIAL_CP.SCALING_JOINER: return { type: "joiner", text: "+" };
      case CSP_INPUT_SPECIAL_CP.LONG_START: return { type: "longStart", text: "(" };
      case CSP_INPUT_SPECIAL_CP.LONG_END: return { type: "longEnd", text: ")" };
      case CSP_INPUT_SPECIAL_CP.DEPRECATED_LONG_EXTENSION: return { type: "ignorableControl", text: "" };
      case CSP_INPUT_SPECIAL_CP.REVERSE_LONG_START: return { type: "reverseStart", text: "{" };
      case CSP_INPUT_SPECIAL_CP.REVERSE_LONG_END: return { type: "reverseEnd", text: "}" };
      case CSP_INPUT_SPECIAL_CP.MIDDLE_DOT: return { type: "middleDot", text: "." };
      case CSP_INPUT_SPECIAL_CP.COLON: return { type: "colon", text: ":" };
      case CSP_INPUT_SPECIAL_CP.TALLY: return { type: "tally", text: "," };
      case CSP_INPUT_SPECIAL_CP.ZWJ: return { type: "joiner", text: "&" };
      default: return null;
    }
  }

  const CSP_INPUT_TRIGGER_RE = /[\u200D\u3000\u300C\u300D\u{F1900}-\u{F19FF}]/u;

  function hasPotentialCspUnicodeInput(text) {
    return CSP_INPUT_TRIGGER_RE.test(String(text ?? ""));
  }

  function containsRecognizedCspUnicodeInput(text) {
    const s = String(text ?? "");
    if (!hasPotentialCspUnicodeInput(s)) return false;
    for (const ch of Array.from(s)) {
      const cp = ch.codePointAt(0);
      if (
        cp !== CSP_INPUT_SPECIAL_CP.ZWJ &&
        cp !== CSP_INPUT_SPECIAL_CP.IDEOGRAPHIC_SPACE &&
        cp !== CSP_INPUT_SPECIAL_CP.LEFT_CORNER &&
        cp !== CSP_INPUT_SPECIAL_CP.RIGHT_CORNER &&
        !(cp >= 0xF1900 && cp <= 0xF19FF)
      ) continue;
      if (cspInputTokenForCodepoint(cp)) return true;
    }
    return false;
  }

  function cspTokenNeedsWordSeparator(left, right) {
    if (!left || !right) return false;
    if (left.type === "word" && right.type === "word") return true;
    if (left.type === "longEnd" && right.type === "word") return true;
    if (left.type === "cartoucheEnd" && right.type === "word") return true;
    if (left.type === "middleDot" && right.type === "word") return true;
    if (left.type === "tally" && right.type === "word") return true;
    return false;
  }

  function serializeCspUnicodeTokenRun(tokens) {
    const filtered = Array.from(tokens || []).filter(token => token && token.type !== "ignorableControl");
    if (!filtered.length) return "";

    // Deprecated long-pi encoding has an implicit pi head and no explicit end
    // marker. Re-express it using the current canonical ASCII long-glyph syntax.
    if (filtered[0].type === "deprecatedLongPiStart") {
      const cells = filtered.slice(1).filter(token => token.type !== "deprecatedLongPiExtension");
      let inner = "";
      let prev = null;
      for (const token of cells) {
        if (cspTokenNeedsWordSeparator(prev, token)) inner += " ";
        inner += token.text;
        prev = token;
      }
      return `pi(${inner})`;
    }

    let out = "";
    let prev = null;
    for (const token of filtered) {
      if (token.type === "deprecatedLongPiExtension") {
        if (out && !out.endsWith(" ")) out += " ";
        prev = null;
        continue;
      }

      if (token.type === "colon") {
        if (out && !out.endsWith(" ") && !out.endsWith("[")) out += " ";
        out += ":";
        prev = token;
        continue;
      }

      if (prev && prev.type === "colon") {
        if (out && !out.endsWith(" ")) out += " ";
      } else if (cspTokenNeedsWordSeparator(prev, token)) {
        if (out && !out.endsWith(" ")) out += " ";
      }

      out += token.text;
      prev = token;
    }
    return out;
  }

  function cspBoundaryNeedsSpace(leftText, rightText) {
    const left = String(leftText ?? "");
    const right = String(rightText ?? "");
    if (!left || !right) return false;
    const leftCh = left[left.length - 1];
    const rightCh = right[0];
    return /[A-Za-z0-9_^<>]/.test(leftCh) && /[A-Za-z0-9_^<>]/.test(rightCh);
  }

  function findProtectedQuotedEnd(s, start) {
    const openCh = s[start];
    if (openCh !== '"' && openCh !== '“') return -1;
    const closeCh = (openCh === '“') ? '”' : '"';
    let j = start + 1;
    while (j < s.length) {
      const ch = s[j];
      const isClose = (ch === closeCh) || (openCh === '“' && ch === '"') || (openCh === '"' && ch === '”');
      if (isClose && !isBackslashEscapedAt(s, j)) return j + 1;
      j += 1;
    }
    return -1;
  }

  function findProtectedImgEnd(s, start) {
    if (!s.startsWith("img(", start)) return -1;
    let j = start + 4;
    let depth = 1;
    let quote = null;
    let esc = false;
    while (j < s.length) {
      const ch = s[j];
      if (esc) { esc = false; j += 1; continue; }
      if (ch === "\\") { esc = true; j += 1; continue; }
      if (quote) { if (ch === quote) quote = null; j += 1; continue; }
      if (ch === '"' || ch === "'") { quote = ch; j += 1; continue; }
      if (ch === "(") depth += 1;
      else if (ch === ")") {
        depth -= 1;
        if (depth === 0) return j + 1;
      }
      j += 1;
    }
    return -1;
  }

  function canonicalizeCspUnicodeInputLine(input, parser = {}) {
    const source = String(input ?? "");
    if (!source || !containsRecognizedCspUnicodeInput(source)) {
      return { changed: false, text: source };
    }

    const pieces = [];
    const interpretedQuotes = parser?.interpretDoubleQuotesAsTeTo === true;
    let i = 0;
    let inCartouche = false;

    const pushRaw = (value) => {
      if (!value) return;
      pieces.push({ kind: "raw", text: value });
    };
    const pushConverted = (value) => {
      if (!value) return;
      pieces.push({ kind: "converted", text: value });
    };

    while (i < source.length) {
      const tailEnd = (source[i] === '(' || source.startsWith('#~',i)) ? validatedLiteralNumericSpanAt(source,i,parser) : -1;
      if (tailEnd > i) { pushRaw(source.slice(i,tailEnd)); i=tailEnd; continue; }
      const literalStart = i>=2 && source.slice(i-2,i)==='#~' ? i-2 : i;
      const validLiteralHead = MIXED_QUOTE_RE.test(source[i]) && validatedLiteralNumericSpanAt(source,literalStart,parser)>i;
      if (MIXED_QUOTE_RE.test(source[i]) && (inCartouche || validLiteralHead || useHtmlQuotedLiterals(parser) || (!interpretedQuotes && source[i] !== '”'))) {
        const end = inCartouche || validLiteralHead || useHtmlQuotedLiterals(parser)
          ? (readMixedLiteral(source,i)?.end ?? -1)
          : findProtectedQuotedEnd(source,i);
        if (end > i) {
          pushRaw(source.slice(i, end));
          i = end;
          continue;
        }
      }

      if (source.startsWith("img(", i)) {
        const end = findProtectedImgEnd(source, i);
        if (end > i) {
          pushRaw(source.slice(i, end));
          i = end;
          continue;
        }
      }

      const firstCp = source.codePointAt(i);
      if (firstCp === 0x5B || firstCp === CSP_INPUT_SPECIAL_CP.CARTOUCHE_START) inCartouche = true;
      if (firstCp === 0x5D || firstCp === CSP_INPUT_SPECIAL_CP.CARTOUCHE_END) inCartouche = false;
      const firstToken = cspInputTokenForCodepoint(firstCp);
      if (!firstToken) {
        const width = firstCp > 0xFFFF ? 2 : 1;
        pushRaw(source.slice(i, i + width));
        i += width;
        continue;
      }

      const tokens = [];
      let j = i;
      while (j < source.length) {
        const cp = source.codePointAt(j);
        const token = cspInputTokenForCodepoint(cp);
        if (!token) break;
        tokens.push(token);
        if (token.type === 'cartoucheStart') inCartouche = true;
        if (token.type === 'cartoucheEnd') inCartouche = false;
        j += cp > 0xFFFF ? 2 : 1;
      }
      pushConverted(serializeCspUnicodeTokenRun(tokens));
      i = j;
    }

    let out = "";
    for (let index = 0; index < pieces.length; index++) {
      const piece = pieces[index];
      const previous = pieces[index - 1] || null;
      // A raw vulgar-fraction marker belongs to the preceding glyph. The
      // next converted UCSUR word still requires its own Latin boundary.
      // Otherwise e¼ + tu becomes e¼tu and stripping the scale merges them.
      const afterGlyphFraction=previous?.kind==='raw' && piece.kind==='converted' &&
        /[¼⅓½⅔¾]$/u.test(previous.text) && /^[a-z]/i.test(piece.text);
      if (afterGlyphFraction || (previous && previous.kind !== piece.kind && cspBoundaryNeedsSpace(previous.text, piece.text))) {
        if (!out.endsWith(" ")) out += " ";
      }
      out += piece.text;
    }

    return { changed: out !== source, text: out };
  }

  function astFromInput(input, parser = {}) {
    const parserOptions = withStandardParserDefaults(parser);
    const normalized = normalizeAstInput(input, parserOptions);
    const lines = [];
    const sourceLines = normalized.split('\n');

    for (let sourceLineIndex = 0; sourceLineIndex < sourceLines.length; sourceLineIndex++) {
      const sourceLine = sourceLines[sourceLineIndex];
      const renderedSourceLines = parserOptions.breakLinesAtFullStops === true
        ? splitSourceLineAtFullStops(sourceLine, parserOptions)
        : [sourceLine];

      for (let sentenceIndexInSourceLine = 0; sentenceIndexInSourceLine < renderedSourceLines.length; sentenceIndexInSourceLine++) {
        const renderedSourceLine = renderedSourceLines[sentenceIndexInSourceLine];
        const cspNormalized = hasPotentialCspUnicodeInput(renderedSourceLine)
          ? canonicalizeCspUnicodeInputLine(renderedSourceLine, parserOptions)
          : { changed: false, text: renderedSourceLine };
        lines.push({
          type: 'line',
          index: lines.length,
          sourceLineIndex,
          sentenceIndexInSourceLine,
          sourceText: renderedSourceLine,
          ...(cspNormalized.changed ? { canonicalSourceText: cspNormalized.text, sourceEncoding: 'mixed-csp-unicode' } : {}),
          children: splitLineIntoAstSegments(
            cspNormalized.changed ? cspNormalized.text : renderedSourceLine,
            parserOptions.literalCartoucheEncoding === 'ascii-quoted', parserOptions
          )
        });
      }
    }

    return {
      type: 'document',
      normalizedInput: normalized,
      parserOptions: {
        breakLinesAtFullStops: parserOptions.breakLinesAtFullStops === true
      },
      lines
    };
  }

  async function loadImageElementCanvas(desc, fontPx) {
    const src = desc?.src ? String(desc.src) : '';
    if (!src) return null;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    if (!img.complete) await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;
    const targetH = parseCssSize(desc.h, fontPx) ?? (parseCssSize(desc.w, fontPx) ? null : fontPx);
    const targetW = parseCssSize(desc.w, fontPx) ?? null;
    let w = targetW;
    let h = targetH;
    if (w == null && h == null) h = fontPx;
    if (w == null) w = Math.max(1, Math.round((h * iw) / ih));
    if (h == null) h = Math.max(1, Math.round((w * ih) / iw));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const ctx = c.getContext('2d', { alpha: true });
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (desc?.transparent !== false) {
      const imageData = ctx.getImageData(0, 0, c.width, c.height);
      const d = imageData.data;
      const wriggle = Number.isFinite(desc?.wriggle) ? Math.max(0, Number(desc.wriggle)) : 8;
      const kr = d[0], kg = d[1], kb = d[2], ka = d[3];
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - kr) <= wriggle && Math.abs(d[i+1] - kg) <= wriggle && Math.abs(d[i+2] - kb) <= wriggle && Math.abs(d[i+3] - ka) <= Math.max(8, wriggle)) {
          d[i+3] = 0;
        }
      }
      ctx.putImageData(imageData, 0, 0);
    }
    return {
      type: 'cartouche',
      canvas: c,
      w: c.width,
      h: c.height,
      baselineY: desc?.valign === 'center' ? Math.round(c.height * 0.75) : c.height,
      ascent: desc?.valign === 'center' ? Math.round(c.height * 0.75) : c.height,
      descent: desc?.valign === 'center' ? Math.max(0, c.height - Math.round(c.height * 0.75)) : 0,
      imageAlt: desc?.alt || null,
      isImage: true
    };
  }


  let FONT_FAMILY_TEXT = "TP-Nasin-Nanpa-Font";
  let FONT_FAMILY_CARTOUCHE = "TP-Cartouche-Font";
  let FONT_FAMILY_NUMBER = "TP-Cartouche-Font";
  let FONT_FAMILY_LITERAL = "Patrick-Head-Font";
  let FONT_FAMILY_LITERAL_CARTOUCHE = "TP-Nasin-Nanpa-Font";
  let FONT_FAMILY_UNKNOWN = "Patrick-Head-Font";

  // OpenType cartouche scale convention used by the patched nanpa-linja-n fonts.
  // The font-pair controller registers these aliases from the same source font.
  // If an alias is absent (for example an unrelated/system font), Canvas falls
  // back to the unchanged base family in the same font stack.
  const CARTOUCHE_SCALE_SS12_ALIAS_SUFFIX = "--nanpa-cartouche-ss12";
  const CARTOUCHE_SCALE_SS13_ALIAS_SUFFIX = "--nanpa-cartouche-ss13";
  const CARTOUCHE_SCALE_HALF_MAX_PX = 18;
  const CARTOUCHE_SCALE_THIRD_MAX_PX = 29;

  // Keep the historical size-based stylistic-set selection code available,
  // but do not activate any OpenType stylistic-set alias by default. The
  // patched fonts now provide the intended cartouche scaling as their normal
  // no-feature behavior. Set this to true only if a caller deliberately wants
  // the legacy automatic ss12/ss13 size switching.
  const CARTOUCHE_SCALE_STYLISTIC_FEATURES_ENABLED = false;

  function cartoucheScaleAliasFamilyForPx(fontFamily, logicalFontPx) {
    const family = String(fontFamily || "").trim();
    if (!family) return family;
    // Fonts that use inline cartouche scaling (native vulgar-fraction mode or
    // renderer-side legacy emulation) must never combine it with ss12/ss13/ss14
    // aliases. The base family receives the inline scale-control stream directly.
    if (
      (typeof __cartoucheVulgarFractions !== "undefined" && __cartoucheVulgarFractions) ||
      (typeof __emulateLegacyCartoucheScaling !== "undefined" && __emulateLegacyCartoucheScaling)
    ) return family;
    if (!CARTOUCHE_SCALE_STYLISTIC_FEATURES_ENABLED) return family;

    const px = Math.max(8, Number(logicalFontPx ?? 56));
    if (px <= CARTOUCHE_SCALE_HALF_MAX_PX) return `${family}${CARTOUCHE_SCALE_SS12_ALIAS_SUFFIX}`;
    if (px <= CARTOUCHE_SCALE_THIRD_MAX_PX) return `${family}${CARTOUCHE_SCALE_SS13_ALIAS_SUFFIX}`;
    return family;
  }

  function canvasFontFamilyStack(fontFamily, logicalFontPx) {
    const family = String(fontFamily || "").trim();
    const alias = cartoucheScaleAliasFamilyForPx(family, logicalFontPx);
    if (!family || alias === family) return `"${family}"`;
    return `"${alias}", "${family}"`;
  }

  function canvasFontShorthand(renderPx, fontFamily, logicalFontPx = renderPx) {
    return `${renderPx}px ${canvasFontFamilyStack(fontFamily, logicalFontPx)}`;
  }

  const DEFAULT_FONT_RENDER_ADAPTER_ID = "identity";
  const __fontRenderAdapters = new Map();
  let __renderAdapterId = DEFAULT_FONT_RENDER_ADAPTER_ID;
  let __renderAdapterSettings = {};
  const DEFAULT_TEXT_RENDERING = "optimizeLegibility";
  // null preserves the historical implicit Canvas defaults in measurement paths.
  let __textRendering = null;

  function normalizeTextRendering(value) {
    return ["auto", "optimizeSpeed", "optimizeLegibility", "geometricPrecision"].includes(value)
      ? value : null;
  }

  function applyCanvasTextRendering(ctx, value) {
    if (value != null) {
      try { ctx.textRendering = value; } catch (_) {}
    }
  }

  function normalizeRenderAdapterId(value) {
    const id = String(value ?? "").trim();
    return id || DEFAULT_FONT_RENDER_ADAPTER_ID;
  }

  function cloneRenderAdapterSettings(value) {
    return (value && typeof value === "object" && !Array.isArray(value)) ? { ...value } : {};
  }

  function identityCanonicalToRenderSpans(canonicalCps) {
    return Array.from(canonicalCps || []).map((_cp, index) => ({
      canonicalIndex: index,
      renderStart: index,
      renderEnd: index + 1
    }));
  }

  function validateRenderCodepoints(value) {
    if (!Array.isArray(value) && !(value && typeof value[Symbol.iterator] === "function")) return null;
    const out = Array.from(value, cp => Number(cp));
    if (out.some(cp => !isUnicodeScalarValue(cp))) return null;
    return out;
  }

  function normalizeCanonicalToRenderSpans(value, canonicalLength, renderLength) {
    if (!Array.isArray(value) || value.length !== canonicalLength) return null;
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      const start = Number(item?.renderStart);
      const end = Number(item?.renderEnd);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > renderLength) return null;
      out.push({ canonicalIndex: i, renderStart: start, renderEnd: end });
    }
    return out;
  }

  function normalizeSyntheticCornerBrackets(value, canonicalLength, renderLength) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
      const canonicalIndex = Number(item?.canonicalIndex);
      const renderStart = Number(item?.renderStart);
      const renderEnd = Number(item?.renderEnd);
      const codepoint = Number(item?.codepoint);
      if (!Number.isInteger(canonicalIndex) || canonicalIndex < 0 || canonicalIndex >= canonicalLength) continue;
      if (!Number.isInteger(renderStart) || !Number.isInteger(renderEnd) || renderStart < 0 || renderEnd <= renderStart || renderEnd > renderLength) continue;
      if (codepoint !== 0x300C && codepoint !== 0x300D) continue;
      out.push({
        canonicalIndex,
        renderStart,
        renderEnd,
        codepoint,
        side: codepoint === 0x300D ? 'right' : 'left'
      });
    }
    return out;
  }

  function identityFontRenderAdapter({ canonicalCps }) {
    const cps = Array.from(canonicalCps || []);
    return {
      renderCps: cps,
      canonicalToRenderSpans: identityCanonicalToRenderSpans(cps)
    };
  }

  __fontRenderAdapters.set(DEFAULT_FONT_RENDER_ADAPTER_ID, identityFontRenderAdapter);

  // Built-in adapters for fonts whose OpenType input contract differs from
  // canonical Common Sitelen Pona. The parser remains font-independent: these
  // functions receive canonical code points only and translate at render time.
  const SP_CP = Object.freeze({
    CARTOUCHE_START: 0xF1990,
    CARTOUCHE_END: 0xF1991,
    CARTOUCHE_EXTENSION: 0xF1992,
    DEPRECATED_LONG_PI_START: 0xF1993,
    DEPRECATED_LONG_PI_EXTENSION: 0xF1994,
    STACKING_JOINER: 0xF1995,
    SCALING_JOINER: 0xF1996,
    LONG_START: 0xF1997,
    LONG_END: 0xF1998,
    DEPRECATED_LONG_EXTENSION: 0xF1999,
    REVERSE_LONG_START: 0xF199A,
    REVERSE_LONG_END: 0xF199B,
    MIDDLE_DOT: 0xF199C,
    COLON: 0xF199D,
    TALLY: 0xF199E,
    ZWJ: 0x200D,
    IDEOGRAPHIC_SPACE: 0x3000,
    LEFT_CORNER: 0x300C,
    RIGHT_CORNER: 0x300D,
    NI: 0xF1941,
    NI_LEFT: 0xF1989,
    NI_UP: 0xF198A,
    NI_RIGHT: 0xF198B,
    SEWI: 0xF195A,
    SEWI_ALT: 0xF198C,
    JAKI: 0xF1910,
    KO: 0xF191C,
    PI: 0xF194D,
    LON: 0xF192C,
    MAJUNA: 0xF19A2,
    LINLUWI: 0xF19A4,
    KIKI: 0xF19A5,
    SU: 0xF19A6
  });

  const SP_JOINERS = new Set([SP_CP.ZWJ, SP_CP.STACKING_JOINER, SP_CP.SCALING_JOINER]);
  const SP_PREFERRED_WORD_NAMES = Object.freeze([
    'a','akesi','ala','alasa','ale','anpa','ante','anu','awen','e','en','esun','ijo','ike','ilo','insa','jaki','jan','jelo','jo','kala','kalama','kama','kasi','ken','kepeken','kili','kiwen','ko','kon','kule','kulupu','kute','la','lape','laso','lawa','len','lete','li','lili','linja','lipu','loje','lon','luka','lukin','lupa','ma','mama','mani','meli','mi','mije','moku','moli','monsi','mu','mun','musi','mute','nanpa','nasa','nasin','nena','ni','nimi','noka','o','olin','ona','open','pakala','pali','palisa','pan','pana','pi','pilin','pimeja','pini','pipi','poka','poki','pona','pu','sama','seli','selo','seme','sewi','sijelo','sike','sin','sina','sinpin','sitelen','sona','soweli','suli','suno','supa','suwi','tan','taso','tawa','telo','tenpo','toki','tomo','tu','unpa','uta','utala','walo','wan','waso','wawa','weka','wile','namako','kin','oko','kipisi','leko','monsuta','tonsi','jasima','kijetesantakalu','soko','meso','epiku','kokosila','lanpan','n','misikeke','ku','pake','apeja','majuna','powe','linluwi','kiki','su'
  ]);
  let __preferredWordByCp = null;
  const __fontRenderAdapterWarnings = new Set();

  function warnFontRenderAdapterOnce(adapterId, message) {
    const key = `${adapterId}:${message}`;
    if (__fontRenderAdapterWarnings.has(key)) return;
    __fontRenderAdapterWarnings.add(key);
    try { /* console.warn(`[font-render-adapter:${adapterId}] ${message}`); */ } catch (_) {}
  }

  function preferredWordByCp() {
    if (__preferredWordByCp) return __preferredWordByCp;
    const out = new Map();
    const source = (__bridgeWordToUcsurCp && typeof __bridgeWordToUcsurCp === 'object')
      ? __bridgeWordToUcsurCp
      : {};
    for (const word of SP_PREFERRED_WORD_NAMES) {
      const cp = Number(source[word]);
      if (isUnicodeScalarValue(cp) && !out.has(cp)) out.set(cp, word);
    }
    __preferredWordByCp = out;
    return out;
  }

  function stringToCodepoints(text) {
    return Array.from(String(text ?? ''), ch => ch.codePointAt(0));
  }

  function createMappedRenderBuilder(canonicalLength) {
    const renderCps = [];
    const spans = Array.from({ length: canonicalLength }, (_unused, canonicalIndex) => ({
      canonicalIndex,
      renderStart: null,
      renderEnd: null
    }));

    function attach(indices, start, end) {
      for (const rawIndex of (indices || [])) {
        const index = Number(rawIndex);
        if (!Number.isInteger(index) || index < 0 || index >= spans.length) continue;
        const span = spans[index];
        span.renderStart = span.renderStart == null ? start : Math.min(span.renderStart, start);
        span.renderEnd = span.renderEnd == null ? end : Math.max(span.renderEnd, end);
      }
    }

    return {
      get length() { return renderCps.length; },
      append(text, indices = []) {
        const start = renderCps.length;
        renderCps.push(...stringToCodepoints(text));
        attach(indices, start, renderCps.length);
      },
      appendCodepoints(cps, indices = []) {
        const start = renderCps.length;
        renderCps.push(...Array.from(cps || [], cp => Number(cp)));
        attach(indices, start, renderCps.length);
      },
      mark(indices = []) {
        attach(indices, renderCps.length, renderCps.length);
      },
      finish() {
        let cursor = 0;
        for (const span of spans) {
          if (span.renderStart == null || span.renderEnd == null) {
            span.renderStart = cursor;
            span.renderEnd = cursor;
          } else {
            cursor = span.renderEnd;
          }
        }
        return { renderCps, canonicalToRenderSpans: spans };
      }
    };
  }

  function splitCanonicalCells(cps, start = 0, end = cps.length) {
    const cells = [];
    let i = start;
    while (i < end) {
      const cp = cps[i];
      if (
        cp === SP_CP.CARTOUCHE_EXTENSION ||
        cp === SP_CP.DEPRECATED_LONG_EXTENSION ||
        cp === SP_CP.DEPRECATED_LONG_PI_EXTENSION ||
        cp === SP_CP.LONG_START ||
        cp === SP_CP.LONG_END ||
        cp === SP_CP.REVERSE_LONG_START ||
        cp === SP_CP.REVERSE_LONG_END
      ) {
        cells.push({ indices: [i], cps: [cp], controlOnly: true });
        i += 1;
        continue;
      }
      const indices = [i];
      const cellCps = [cp];
      i += 1;
      while (i + 1 < end && SP_JOINERS.has(cps[i])) {
        indices.push(i, i + 1);
        cellCps.push(cps[i], cps[i + 1]);
        i += 2;
      }
      cells.push({ indices, cps: cellCps, controlOnly: false });
    }
    return cells;
  }

  function replacementForUnsupported(settings = {}) {
    const configured = Number(settings.unsupportedReplacementCodepoint);
    return isUnicodeScalarValue(configured) ? configured : 0xFFFD;
  }

  function appendUnsupported(builder, index, cp, adapterId, settings, reason = 'unsupported code point') {
    warnFontRenderAdapterOnce(adapterId, `${reason}: U+${Number(cp).toString(16).toUpperCase()}`);
    builder.appendCodepoints([replacementForUnsupported(settings)], [index]);
  }

  function legacyWordEncoding(cp, kind, settings = {}) {
    if (cp === SP_CP.MIDDLE_DOT) return '.';
    if (cp === SP_CP.COLON) return ':';
    if (cp === SP_CP.IDEOGRAPHIC_SPACE) return kind === 'linja-lipamanka' ? 'zz' : '  ';

    if (cp === SP_CP.NI_LEFT) {
      if (kind === 'linja-sike') return 'ni';
      if (kind === 'linja-lipamanka') return 'ni';
      return 'ni';
    }
    if (cp === SP_CP.NI_UP) {
      if (kind === 'linja-sike') return 'ni^';
      if (kind === 'linja-lipamanka') return 'ni';
      return 'ni';
    }
    if (cp === SP_CP.NI_RIGHT) {
      if (kind === 'linja-sike') return 'ni>';
      if (kind === 'linja-lipamanka') return 'ni';
      return 'ni';
    }
    if (cp === SP_CP.SEWI_ALT) {
      if (kind === 'linja-sike') return 'sewi1';
      return 'sewi';
    }
    if (
      (cp === SP_CP.LEFT_CORNER || cp === SP_CP.RIGHT_CORNER) &&
      (kind === 'linja-pona' || kind === 'linja-sike') &&
      String(settings.cornerBracketMode || '').trim().toLowerCase() === 'synthetic'
    ) {
      return String.fromCodePoint(cp);
    }
    if ((kind === 'linja-pona' || kind === 'linja-sike') && settings.nativeCartouches === true && (cp === SP_CP.LEFT_CORNER || cp === SP_CP.RIGHT_CORNER)) return String.fromCodePoint(cp);
    if (cp === SP_CP.LEFT_CORNER && kind === 'linja-lipamanka') return 'te';
    if (cp === SP_CP.RIGHT_CORNER && kind === 'linja-lipamanka') return 'to';

    const word = preferredWordByCp().get(cp) || null;
    if (!word) return null;

    if (kind === 'linja-pona' && (cp === SP_CP.KIKI || (cp === SP_CP.MAJUNA && settings.supportsMajuna !== true))) {
      return null;
    }
    if (kind === 'linja-lipamanka' && cp === SP_CP.KIKI) {
      return null;
    }
    return word;
  }

  function appendLegacyCell(builder, cell, kind, adapterId, settings = {}) {
    const cps = cell.cps;
    const indices = cell.indices;
    if (cell.controlOnly) {
      builder.mark(indices);
      return true;
    }
    let pos = 0;
    while (pos < cps.length) {
      const cp = cps[pos];
      const canonicalIndex = indices[pos];
      const text = legacyWordEncoding(cp, kind, settings);
      if (text == null) appendUnsupported(builder, canonicalIndex, cp, adapterId, settings, 'font has no reliable glyph input');
      else builder.append(text, [canonicalIndex]);
      pos += 1;
      if (pos < cps.length) {
        const joiner = cps[pos];
        const joinerIndex = indices[pos];
        let operator = '-';
        if (kind === 'linja-lipamanka') {
          if (joiner === SP_CP.STACKING_JOINER) operator = '+';
          else if (joiner === SP_CP.SCALING_JOINER) operator = '-';
          else operator = String(settings.genericCompoundOperator || '-').slice(0, 1) || '-';
        }
        builder.append(operator, [joinerIndex]);
        pos += 1;
      }
    }
    return true;
  }

  function findCurrentLongGlyph(cps) {
    const start = cps.indexOf(SP_CP.LONG_START);
    if (start <= 0) return null;
    const end = cps.indexOf(SP_CP.LONG_END, start + 1);
    if (end < 0) return null;
    return { headIndex: start - 1, startIndex: start, endIndex: end };
  }

  function hasReverseLongGlyphControls(cps) {
    return cps.includes(SP_CP.REVERSE_LONG_START) || cps.includes(SP_CP.REVERSE_LONG_END);
  }

  function hasCanonicalLongGlyphControls(cps) {
    const source = Array.from(cps || []).map(Number);
    return source.some(cp =>
      cp === SP_CP.DEPRECATED_LONG_PI_START ||
      cp === SP_CP.DEPRECATED_LONG_PI_EXTENSION ||
      cp === SP_CP.LONG_START ||
      cp === SP_CP.LONG_END ||
      cp === SP_CP.REVERSE_LONG_START ||
      cp === SP_CP.REVERSE_LONG_END ||
      cp === SP_CP.DEPRECATED_LONG_EXTENSION
    );
  }

  function normalizeLongGlyphPresentation(value) {
    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'connected' || normalized === 'decomposed') return normalized;
    return null;
  }

  function attachLongGlyphPresentation(result, presentation) {
    const normalized = normalizeLongGlyphPresentation(presentation);
    if (normalized && result && typeof result === 'object') result.longGlyphPresentation = normalized;
    return result;
  }

  function appendLegacyOrdinaryFallback(builder, cps, kind, adapterId, settings = {}) {
    let emittedCellCount = 0;
    for (const cell of splitCanonicalCells(cps)) {
      if (cell.controlOnly) {
        builder.mark(cell.indices);
        continue;
      }
      if (emittedCellCount > 0) builder.append(' ');
      appendLegacyCell(builder, cell, kind, adapterId, settings);
      emittedCellCount += 1;
    }
  }

  function adaptLegacyLinja(canonicalCps, kind, context = {}) {
    const adapterId = kind === 'linja-pona' ? 'linja-pona-legacy-v1' : 'linja-sike-legacy-v1';
    const settings = context.settings || {};
    const maxLongPiCells = Math.max(1, Math.min(3, Math.trunc(Number(settings.maxLongPiCells) || 3)));
    const cps = Array.from(canonicalCps || []);
    const builder = createMappedRenderBuilder(cps.length);

    function finishLegacyResult(longGlyphPresentation = null) {
      const result = attachLongGlyphPresentation(builder.finish(), longGlyphPresentation);
      if (String(settings.cornerBracketMode || '').trim().toLowerCase() !== 'synthetic') return result;
      const syntheticCornerBrackets = [];
      for (let canonicalIndex = 0; canonicalIndex < cps.length; canonicalIndex++) {
        const codepoint = cps[canonicalIndex];
        if (codepoint !== SP_CP.LEFT_CORNER && codepoint !== SP_CP.RIGHT_CORNER) continue;
        const span = result.canonicalToRenderSpans[canonicalIndex];
        if (!span || span.renderEnd <= span.renderStart) continue;
        syntheticCornerBrackets.push({
          canonicalIndex,
          renderStart: span.renderStart,
          renderEnd: span.renderEnd,
          codepoint,
          side: codepoint === SP_CP.RIGHT_CORNER ? 'right' : 'left'
        });
      }
      if (syntheticCornerBrackets.length) result.syntheticCornerBrackets = syntheticCornerBrackets;
      return result;
    }

    const isCartouche = cps.length >= 2 && cps[0] === SP_CP.CARTOUCHE_START && cps[cps.length - 1] === SP_CP.CARTOUCHE_END;
    if (isCartouche && (kind === 'linja-pona' || kind === 'linja-sike') && settings.nativeCartouches === true) {
      return identityFontRenderAdapter({ canonicalCps: cps });
    }
    if (isCartouche) {
      builder.append('[', [0]);
      const cells = splitCanonicalCells(cps, 1, cps.length - 1);
      for (const cell of cells) {
        if (cell.controlOnly) { builder.mark(cell.indices); continue; }
        builder.append('_', [cell.indices[0]]);
        appendLegacyCell(builder, cell, kind, adapterId, settings);
      }
      builder.append(']', [cps.length - 1]);
      return finishLegacyResult();
    }

    const longGlyph = findCurrentLongGlyph(cps);
    if (longGlyph) {
      const headCp = cps[longGlyph.headIndex];
      const cells = splitCanonicalCells(cps, longGlyph.startIndex + 1, longGlyph.endIndex);
      const usableCells = cells.filter(cell => !cell.controlOnly);
      const hasReverseLong = hasReverseLongGlyphControls(cps);
      if (!hasReverseLong && headCp === SP_CP.PI && usableCells.length >= 1 && usableCells.length <= maxLongPiCells) {
        builder.append('pi', [longGlyph.headIndex]);
        if (kind === 'linja-pona') {
          builder.append('+'.repeat(usableCells.length), [longGlyph.startIndex]);
          usableCells.forEach((cell, index) => {
            if (index > 0) builder.append(' ');
            appendLegacyCell(builder, cell, kind, adapterId, settings);
          });
        } else {
          builder.append('+', [longGlyph.startIndex]);
          usableCells.forEach(cell => {
            builder.append('__', [cell.indices[0]]);
            appendLegacyCell(builder, cell, kind, adapterId, settings);
          });
        }
        builder.mark([longGlyph.endIndex]);
        for (let i = 0; i < cps.length; i++) {
          if (i < longGlyph.headIndex || i > longGlyph.endIndex) {
            const text = legacyWordEncoding(cps[i], kind, settings);
            if (text == null) appendUnsupported(builder, i, cps[i], adapterId, settings);
            else builder.append(text, [i]);
          }
        }
        return finishLegacyResult('connected');
      }

      warnFontRenderAdapterOnce(adapterId, 'unsupported, reverse, or overlong long glyph rendered as ordinary cells');
      appendLegacyOrdinaryFallback(builder, cps, kind, adapterId, settings);
      return finishLegacyResult('decomposed');
    }

    // Basic normalization of the deprecated combining long-pi syntax.
    if (cps[0] === SP_CP.DEPRECATED_LONG_PI_START) {
      const cells = splitCanonicalCells(cps, 1, cps.length);
      const usableCells = cells.filter(cell => !cell.controlOnly);
      builder.append('pi', [0]);
      if (kind === 'linja-pona') builder.append('+'.repeat(Math.max(1, Math.min(maxLongPiCells, usableCells.length))), [0]);
      else builder.append('+', [0]);
      usableCells.slice(0, maxLongPiCells).forEach((cell, index) => {
        if (kind === 'linja-pona') { if (index > 0) builder.append(' '); }
        else builder.append('__', [cell.indices[0]]);
        appendLegacyCell(builder, cell, kind, adapterId, settings);
      });
      return finishLegacyResult('connected');
    }

    appendLegacyOrdinaryFallback(builder, cps, kind, adapterId, settings);
    return finishLegacyResult();
  }

  function nasinSitelenPuMonoMapCp(cp) {
    if (cp === SP_CP.NI_LEFT || cp === SP_CP.NI_UP || cp === SP_CP.NI_RIGHT) return SP_CP.NI;
    if (cp === SP_CP.SEWI_ALT) return SP_CP.SEWI;
    if (cp === SP_CP.MIDDLE_DOT) return '.'.codePointAt(0);
    if (cp === SP_CP.COLON) return ':'.codePointAt(0);
    if ((cp >= 0xF1900 && cp <= 0xF1988) || (cp >= 0xF19A0 && cp <= 0xF19A3) || cp === SP_CP.LINLUWI || cp === SP_CP.SU || cp === SP_CP.CARTOUCHE_START || cp === SP_CP.CARTOUCHE_END || cp === SP_CP.IDEOGRAPHIC_SPACE || cp === SP_CP.LEFT_CORNER || cp === SP_CP.RIGHT_CORNER) return cp;
    return null;
  }

  function nasinSitelenPuMonoAdapter({ canonicalCps, settings = {} }) {
    const adapterId = 'nasin-sitelen-pu-mono-v1';
    const cps = Array.from(canonicalCps || []);
    const builder = createMappedRenderBuilder(cps.length);
    for (let i = 0; i < cps.length; i++) {
      const cp = cps[i];
      if (SP_JOINERS.has(cp) || cp === SP_CP.LONG_START || cp === SP_CP.LONG_END || cp === SP_CP.REVERSE_LONG_START || cp === SP_CP.REVERSE_LONG_END || cp === SP_CP.CARTOUCHE_EXTENSION || cp === SP_CP.DEPRECATED_LONG_PI_START || cp === SP_CP.DEPRECATED_LONG_PI_EXTENSION || cp === SP_CP.DEPRECATED_LONG_EXTENSION) {
        builder.mark([i]);
        continue;
      }
      if (cp === SP_CP.TALLY) {
        //appendUnsupported(builder, i, cp, adapterId, settings, 'combining tally requires renderer manual-tally mode');
        if (settings.nativeTallies === true) {
            builder.appendCodepoints([cp], [i]);
        } else {
            appendUnsupported(builder, i, cp, adapterId, settings,
                'combining tally requires renderer manual-tally mode');
        }continue;
      }
      const mapped = nasinSitelenPuMonoMapCp(cp);
      if (mapped == null) appendUnsupported(builder, i, cp, adapterId, settings, 'font maps this code point to a placeholder or lacks it');
      else builder.appendCodepoints([mapped], [i]);
    }
    return attachLongGlyphPresentation(
      builder.finish(),
      hasCanonicalLongGlyphControls(cps) ? 'decomposed' : null
    );
  }

  function lipamankaCpNeedsTranslation(cp, settings = {}) {
    if (SP_JOINERS.has(cp) || cp === SP_CP.MIDDLE_DOT || cp === SP_CP.COLON || cp === SP_CP.TALLY || cp === SP_CP.NI_LEFT || cp === SP_CP.NI_UP || cp === SP_CP.NI_RIGHT || cp === SP_CP.SEWI_ALT || cp === SP_CP.LEFT_CORNER || cp === SP_CP.RIGHT_CORNER || cp === SP_CP.IDEOGRAPHIC_SPACE) return true;
    if (cp === SP_CP.KIKI || (cp > 0xF19A3 && cp !== SP_CP.LINLUWI && cp !== SP_CP.SU)) return true;
    if (settings.deterministicAlternates !== false && (cp === SP_CP.JAKI || cp === SP_CP.KO)) return true;
    return false;
  }

  function lipamankaSequenceNeedsTranslation(cps, settings = {}) {
    if (cps.some(cp => lipamankaCpNeedsTranslation(cp, settings))) return true;
    if (hasReverseLongGlyphControls(cps)) return true;

    const longGlyph = findCurrentLongGlyph(cps);
    if (!longGlyph) return false;
    const headCp = cps[longGlyph.headIndex];
    return headCp !== SP_CP.PI && headCp !== SP_CP.LON;
  }

  function linjaLipamankaAdapter({ canonicalCps, settings = {} }) {
    const adapterId = 'linja-lipamanka-v1';
    const cps = Array.from(canonicalCps || []);
    if (settings.nativeCartouches === true && cps.length >= 2 &&
        cps[0] === SP_CP.CARTOUCHE_START && cps[cps.length - 1] === SP_CP.CARTOUCHE_END) {
      return identityFontRenderAdapter({ canonicalCps: cps });
    }
    if (!lipamankaSequenceNeedsTranslation(cps, settings)) {
      return identityFontRenderAdapter({ canonicalCps: cps });
    }

    const builder = createMappedRenderBuilder(cps.length);
    const isCartouche = cps.length >= 2 && cps[0] === SP_CP.CARTOUCHE_START && cps[cps.length - 1] === SP_CP.CARTOUCHE_END;
    if (isCartouche) {
      builder.append('[', [0]);
      const cells = splitCanonicalCells(cps, 1, cps.length - 1).filter(cell => !cell.controlOnly);
      cells.forEach((cell, index) => {
        if (index > 0) builder.append(' ');
        appendLegacyCell(builder, cell, 'linja-lipamanka', adapterId, settings);
      });
      builder.append(']', [cps.length - 1]);
      return builder.finish();
    }

    const longGlyph = findCurrentLongGlyph(cps);
    if (longGlyph) {
      const headCp = cps[longGlyph.headIndex];
      const headName = legacyWordEncoding(headCp, 'linja-lipamanka', settings);
      const supportedHead = headCp === SP_CP.PI || headCp === SP_CP.LON;
      const hasReverseLong = hasReverseLongGlyphControls(cps);
      const cells = splitCanonicalCells(cps, longGlyph.startIndex + 1, longGlyph.endIndex).filter(cell => !cell.controlOnly);
      if (!hasReverseLong && supportedHead && headName) {
        builder.append(headName, [longGlyph.headIndex]);
        builder.append('(', [longGlyph.startIndex]);
        cells.forEach((cell, index) => {
          if (index > 0) builder.append(' ');
          appendLegacyCell(builder, cell, 'linja-lipamanka', adapterId, settings);
        });
        builder.append(')', [longGlyph.endIndex]);
        return attachLongGlyphPresentation(builder.finish(), 'connected');
      }
      warnFontRenderAdapterOnce(adapterId, 'unsupported long-glyph head rendered as ordinary glyphs');
    }

    appendLegacyOrdinaryFallback(builder, cps, 'linja-lipamanka', adapterId, settings);
    return attachLongGlyphPresentation(
      builder.finish(),
      hasCanonicalLongGlyphControls(cps) ? 'decomposed' : null
    );
  }

  __fontRenderAdapters.set('linja-pona-legacy-v1', args => adaptLegacyLinja(args.canonicalCps, 'linja-pona', args));
  __fontRenderAdapters.set('linja-sike-legacy-v1', args => adaptLegacyLinja(args.canonicalCps, 'linja-sike', args));
  __fontRenderAdapters.set('nasin-sitelen-pu-mono-v1', nasinSitelenPuMonoAdapter);
  __fontRenderAdapters.set('linja-lipamanka-v1', linjaLipamankaAdapter);

  function registerFontRenderAdapter(id, adapter) {
    const normalizedId = normalizeRenderAdapterId(id);
    if (normalizedId === DEFAULT_FONT_RENDER_ADAPTER_ID) {
      throw new Error('The built-in "identity" render adapter cannot be replaced.');
    }
    if (typeof adapter !== "function") throw new TypeError("Render adapter must be a function.");
    __fontRenderAdapters.set(normalizedId, adapter);
    return normalizedId;
  }

  function unregisterFontRenderAdapter(id) {
    const normalizedId = normalizeRenderAdapterId(id);
    if (normalizedId === DEFAULT_FONT_RENDER_ADAPTER_ID) return false;
    return __fontRenderAdapters.delete(normalizedId);
  }

  function hasFontRenderAdapter(id) {
    return __fontRenderAdapters.has(normalizeRenderAdapterId(id));
  }

  function adaptCanonicalCodepointsForFont(canonicalCps, context = {}) {
    const canonical = validateRenderCodepoints(Array.from(canonicalCps || []));
    if (!canonical) throw new Error("Canonical render code points must be valid Unicode scalar values.");

    const requestedId = normalizeRenderAdapterId(context.renderAdapterId ?? __renderAdapterId);
    const sourceKind = String(context.sourceKind || "").toLowerCase();
    const rawUnicodeExact = sourceKind === "rawucsur" && context.adaptRawUnicode !== true && __renderAdapterSettings.adaptRawUnicode !== true;
    const bypass = context.bypassRenderAdapter === true || context.isLiteral === true || context.isLiteralCartouche === true || rawUnicodeExact;
    const adapter = bypass
      ? identityFontRenderAdapter
      : (__fontRenderAdapters.get(requestedId) || identityFontRenderAdapter);
    const effectiveId = bypass || !__fontRenderAdapters.has(requestedId)
      ? DEFAULT_FONT_RENDER_ADAPTER_ID
      : requestedId;

    try {
      const rawResult = adapter({
        canonicalCps: canonical.slice(),
        renderAdapterId: effectiveId,
        settings: cloneRenderAdapterSettings(__renderAdapterSettings),
        ...context
      });
      const result = Array.isArray(rawResult) ? { renderCps: rawResult } : (rawResult || {});
      const renderCps = validateRenderCodepoints(result.renderCps);
      if (!renderCps || (canonical.length > 0 && renderCps.length === 0)) throw new Error("Render adapter returned an invalid or empty code-point sequence.");
      const spans = normalizeCanonicalToRenderSpans(result.canonicalToRenderSpans, canonical.length, renderCps.length)
        || (renderCps.length === canonical.length ? identityCanonicalToRenderSpans(canonical) : canonical.map((_cp, index) => ({ canonicalIndex: index, renderStart: 0, renderEnd: renderCps.length })));
      const syntheticCornerBrackets = normalizeSyntheticCornerBrackets(
        result.syntheticCornerBrackets,
        canonical.length,
        renderCps.length
      );
      const longGlyphPresentation = normalizeLongGlyphPresentation(result.longGlyphPresentation)
        || (hasCanonicalLongGlyphControls(canonical) ? 'connected' : null);
      return {
        canonicalCps: canonical,
        renderCps,
        canonicalToRenderSpans: spans,
        syntheticCornerBrackets,
        longGlyphPresentation,
        renderAdapterId: effectiveId,
        requestedRenderAdapterId: requestedId,
        usedFallback: effectiveId !== requestedId
      };
    } catch (error) {
      try { /* console.warn(`[font-render-adapter] ${requestedId} failed; using identity.`, error); */ } catch (_) {}
      return {
        canonicalCps: canonical,
        renderCps: canonical.slice(),
        canonicalToRenderSpans: identityCanonicalToRenderSpans(canonical),
        syntheticCornerBrackets: [],
        longGlyphPresentation: hasCanonicalLongGlyphControls(canonical) ? 'connected' : null,
        renderAdapterId: DEFAULT_FONT_RENDER_ADAPTER_ID,
        requestedRenderAdapterId: requestedId,
        usedFallback: true
      };
    }
  }

  function getElementCanonicalCps(el) {
    if (!el || typeof el !== "object") return [];
    if (Array.isArray(el.canonicalCps)) return el.canonicalCps;
    if (Array.isArray(el.cps)) return el.cps;
    if (Number.isInteger(el.cp)) return [el.cp];
    return [];
  }

  function getElementRenderCps(el) {
    if (!el || typeof el !== "object") return [];
    if (Array.isArray(el.renderCps)) return el.renderCps;
    if (Number.isInteger(el.renderCp)) return [el.renderCp];
    return getElementCanonicalCps(el);
  }

  function getSyntheticCornerBracketCodepoint(el) {
    if (!el || typeof el !== 'object') return null;
    const instructions = Array.isArray(el.syntheticCornerBrackets) ? el.syntheticCornerBrackets : [];
    if (instructions.length !== 1) return null;
    const cp = Number(instructions[0]?.codepoint);
    const canonical = getElementCanonicalCps(el);
    if (canonical.length !== 1 || canonical[0] !== cp) return null;
    return (cp === SP_CP.LEFT_CORNER || cp === SP_CP.RIGHT_CORNER) ? cp : null;
  }

  function measureSyntheticCornerBracket(fontPx, codepoint) {
    const px = Math.max(1, Number(fontPx) || 1);
    const w = Math.max(1, Math.ceil(px * 0.36));
    const h = Math.max(1, Math.ceil(px * 0.76));
    const isRight = Number(codepoint) === SP_CP.RIGHT_CORNER;
    const lift = isRight ? 0 : Math.max(4, px * 0.18);
    const yTopFromBaseline = -(h * 0.82) - lift;
    const yBottomFromBaseline = yTopFromBaseline + h;
    return {
      chars: String.fromCodePoint(Number(codepoint)),
      ascent: Math.max(0, -yTopFromBaseline),
      descent: Math.max(0, yBottomFromBaseline),
      left: 0,
      w,
      h,
      px,
      syntheticCornerBracket: true,
      codepoint: Number(codepoint)
    };
  }

  function drawSyntheticCornerBracket(ctx, codepoint, x, baseline, {
    fontPx,
    widthPx,
    heightPx,
    fillCss = '#111111',
    halo = null
  } = {}) {
    if (!ctx) return;
    const cp = Number(codepoint);
    if (cp !== SP_CP.LEFT_CORNER && cp !== SP_CP.RIGHT_CORNER) return;
    const px = Math.max(1, Number(fontPx) || 1);
    const isRight = cp === SP_CP.RIGHT_CORNER;
    const strokeW = px <= 12 ? Math.max(1.0, px * 0.065) : Math.max(2.5, px * 0.065);
    const runW = Math.max(Number(widthPx) || 0, px * 0.36);
    const runH = Math.max(Number(heightPx) || 0, px * 0.76);
    const pad = Math.max(0.5, strokeW * 0.5);
    const xLeft = Number(x) + pad;
    const xRight = Number(x) + runW - pad;
    let yTop = Number(baseline) - runH * 0.82;
    if (!isRight) yTop -= Math.max(4, px * 0.18);
    const yBottom = yTop + runH;
    const arm = Math.max(px * 0.26, Math.min(runW * 0.82, px * 0.48));

    ctx.save();
    ctx.beginPath();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    if (isRight) {
      ctx.moveTo(xRight - arm + strokeW * 0.5, yBottom - strokeW * 0.5);
      ctx.lineTo(xRight - strokeW * 0.5, yBottom - strokeW * 0.5);
      ctx.lineTo(xRight - strokeW * 0.5, yTop + strokeW * 0.5);
    } else {
      ctx.moveTo(xLeft + strokeW * 0.5, yBottom - strokeW * 0.5);
      ctx.lineTo(xLeft + strokeW * 0.5, yTop + strokeW * 0.5);
      ctx.lineTo(xLeft + arm - strokeW * 0.5, yTop + strokeW * 0.5);
    }

    const haloInfo = halo && typeof halo === 'object' ? halo : {};
    const haloEnabled = haloInfo.enabled === true && Number(haloInfo.widthPx) > 0;
    if (haloEnabled) {
      ctx.strokeStyle = String(haloInfo.color || '#FFFFFF');
      ctx.lineWidth = strokeW + Math.max(0, Number(haloInfo.widthPx) || 0) * 2;
      ctx.stroke();
    }
    ctx.strokeStyle = String(fillCss || '#111111');
    ctx.lineWidth = strokeW;
    ctx.stroke();
    ctx.restore();
  }

  function captureRenderFontState() {
    return {
      text: FONT_FAMILY_TEXT,
      cartouche: FONT_FAMILY_CARTOUCHE,
      number: FONT_FAMILY_NUMBER,
      literal: FONT_FAMILY_LITERAL,
      literalCartouche: FONT_FAMILY_LITERAL_CARTOUCHE,
      unknown: FONT_FAMILY_UNKNOWN,
      mixedStyle: __mixedStyle,
      showUnknownText: __showUnknownText,
      cartoucheCommaTallyMarks: __cartoucheCommaTallyMarks,
      cartoucheTallyMode: __cartoucheTallyMode,
      cartoucheVulgarFractions: __cartoucheVulgarFractions,
      emulateLegacyCartoucheScaling: __emulateLegacyCartoucheScaling,
      manualTallySmallFontLiftPx: __manualTallySmallFontLiftPx,
      manualTallySmallFontMaxPx: __manualTallySmallFontMaxPx,
      unknownTextDisplay: { ...__unknownTextDisplay },
      renderSpacing: { ...__renderSpacing },
      abbreviateNumericCartouches: __abbreviateNumericCartouches,
      preserveNumericCartoucheBreaksInAbbreviation: __preserveNumericCartoucheBreaksInAbbreviation,
      autoCartoucheStandaloneProperNames: __autoCartoucheStandaloneProperNames,
      relaxedNanpaLinjanParsing: __relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: __relaxedNanpaLinjanRendering,
      nanpaColonParsing: __nanpaColonParsing,
      nanpaColonRendering: __nanpaColonRendering,
      numericCartoucheStartGlyph: __numericCartoucheStartGlyph,
      enableGenericNumericStartGlyphSyntax: __enableGenericNumericStartGlyphSyntax,
      enableTemporalNumericHeads: __enableTemporalNumericHeads,
      enableHexParsing: __enableHexParsing,
      enableBinaryParsing: __enableBinaryParsing,
      enableBinaryRendering: __enableBinaryRendering,
      nasinNanpaPona: __nasinNanpaPona,
      renderAdapterId: __renderAdapterId,
      renderAdapterSettings: cloneRenderAdapterSettings(__renderAdapterSettings),
      textRendering: __textRendering,
    };
  }

  function restoreRenderFontState(state) {
    if (!state) return;
    FONT_FAMILY_TEXT = state.text || FONT_FAMILY_TEXT;
    FONT_FAMILY_CARTOUCHE = state.cartouche || FONT_FAMILY_CARTOUCHE;
    FONT_FAMILY_NUMBER = state.number || FONT_FAMILY_NUMBER;
    FONT_FAMILY_LITERAL = state.literal || FONT_FAMILY_LITERAL;
    FONT_FAMILY_LITERAL_CARTOUCHE = state.literalCartouche || state.text || FONT_FAMILY_LITERAL_CARTOUCHE;
    FONT_FAMILY_UNKNOWN = state.unknown || FONT_FAMILY_UNKNOWN;
    if (state.mixedStyle === "short" || state.mixedStyle === "long") __mixedStyle = state.mixedStyle;
    __showUnknownText = !!state.showUnknownText;
    if (state.cartoucheCommaTallyMarks != null) __cartoucheCommaTallyMarks = !!state.cartoucheCommaTallyMarks;
    if (state.cartoucheTallyMode != null) __cartoucheTallyMode = normalizeCartoucheTallyMode(state.cartoucheTallyMode);
    __cartoucheVulgarFractions = state.cartoucheVulgarFractions === true;
    __emulateLegacyCartoucheScaling = state.emulateLegacyCartoucheScaling === true;
    __manualTallySmallFontLiftPx = normalizeOptionalNonNegativeNumber(state.manualTallySmallFontLiftPx);
    __manualTallySmallFontMaxPx = normalizePositiveNumber(state.manualTallySmallFontMaxPx, 12);
    __unknownTextDisplay = {
      style: "outline-box",
      colorMode: "auto",
      color: null,
      lineWidthPx: 1.5,
      paddingPx: 2,
      dash: false,
      ...(state.unknownTextDisplay || {})
    };
    __renderSpacing = { ...DEFAULT_RENDER_SPACING, ...(state.renderSpacing || {}) };
    __abbreviateNumericCartouches = !!state.abbreviateNumericCartouches;
    __preserveNumericCartoucheBreaksInAbbreviation = !!state.preserveNumericCartoucheBreaksInAbbreviation;
    __autoCartoucheStandaloneProperNames = !!state.autoCartoucheStandaloneProperNames;
    __relaxedNanpaLinjanParsing = !!state.relaxedNanpaLinjanParsing;
    __relaxedNanpaLinjanRendering = !!state.relaxedNanpaLinjanRendering;
    __nanpaColonParsing = !!state.nanpaColonParsing;
    __nanpaColonRendering = !!state.nanpaColonRendering;
    __numericCartoucheStartGlyph = normalizeNumericCartoucheStartGlyph(state.numericCartoucheStartGlyph);
    __enableGenericNumericStartGlyphSyntax = state.enableGenericNumericStartGlyphSyntax === true;
    __enableTemporalNumericHeads = state.enableTemporalNumericHeads !== false;
    __enableHexParsing = !!state.enableHexParsing;
    __enableBinaryParsing = !!state.enableBinaryParsing;
    __enableBinaryRendering = !!state.enableBinaryRendering;
    __nasinNanpaPona = !!state.nasinNanpaPona;
    __renderAdapterId = normalizeRenderAdapterId(state.renderAdapterId);
    __renderAdapterSettings = cloneRenderAdapterSettings(state.renderAdapterSettings);
    __textRendering = normalizeTextRendering(state.textRendering);
  }

  let __renderConfigScopeQueue = Promise.resolve();

  // mixedStyle lives in outer scope so applyRenderConfig can set it
  // and astToLineElements / lineToElements can read it via getMixedStyle()
  let __mixedStyle = "short";
  let __showUnknownText = false;

  // Numeric/date/time cartouche display abbreviation.
  // Shared-library default is abbreviated; callers may explicitly set false
  // to request the full nanpa-linja-n cartouche output.
  let __abbreviateNumericCartouches = true;

 // When abbreviation is enabled, a full-cartouche break sequence
  // "nena e nena e" may be represented by one visible "e" codepoint.
  // This option defaults to false. Set it explicitly to true to show the
  // internal break as "e" in abbreviated numeric cartouches.
  let __preserveNumericCartoucheBreaksInAbbreviation = false;

  // Optional fallback for standalone capitalized proper-name words outside [].
  // Default to true preserves the existing unknown-text behavior.
  let __autoCartoucheStandaloneProperNames = true;

  // Relaxed nanpa-linja-n recognition/rendering. Shared-library defaults are
  // relaxed/relaxed; callers may explicitly set either flag false.
  let __relaxedNanpaLinjanParsing = true;
  let __relaxedNanpaLinjanRendering = true;

  // Nanpa-format decimal head syntax is enabled by default. Rendering implies
  // parsing so the renderer never emits syntax that the same configuration
  // rejects. Callers may explicitly set the corresponding flags false.
  let __nanpaColonParsing = true;
  let __nanpaColonRendering = true;

  // Optional opening-marker override for decimal/date/time numeric cartouches.
  // Hexadecimal and binary use fixed paired markers (nasa...nasa and
  // noka...noka) so their number systems remain visually distinct. Invalid
  // override values are ignored and the semantic default is used.
  const ALLOWED_NUMERIC_CARTOUCHE_START_GLYPHS = new Set([
    "nanpa", "tenpo", "suno", "toki"
  ]);
  // Typed time-scale *positions*: ordinary durations keep the Nanpa head.
  // These are enabled by default whenever nanpa-format parsing is enabled.
  const TEMPORAL_NUMERIC_POSITION_HEADS = new Set(["sike", "mun", "ilo", "meso", "lili", "sitelen"]);
  let __enableTemporalNumericHeads = true;

  function temporalNumericHeadEnabled(head, enabled = true) {
    return enabled !== false && TEMPORAL_NUMERIC_POSITION_HEADS.has(String(head || "").toLowerCase());
  }

  // #~head~code is an additive head-preserving numeric-code form. Reserved
  // binary, hexadecimal and coordinate systems retain their own grammars.
  function numericCodeExplicitHeadIsValid(head, temporalEnabled = true) {
    const h = String(head || "").toLowerCase();
    if (temporalNumericHeadEnabled(h, temporalEnabled)) return true;
    if (TEMPORAL_NUMERIC_POSITION_HEADS.has(h)) return false;
    if (["ma", "lon", "nasa", "noka"].includes(h)) return false;
    const cp = _NP_WORD_TO_UCSUR_CP[h];
    return Number.isInteger(cp) && cp >= 0xF1900 && cp <= 0xF19FF &&
      !(cp >= 0xF1990 && cp <= 0xF199E);
  }

  function numericHeadCodeFromLegacy(code, head, semanticKind = null) {
    const h = String(head || "").toLowerCase();
    if (!h || h === "nanpa" || !/^#~/.test(String(code || ""))) return code;
    // Legacy date and time codes have established implicit suno/tenpo heads.
    if ((h === "suno" && semanticKind === "date") ||
        (h === "tenpo" && semanticKind === "time")) return code;
    return `#~${h}~${String(code).slice(2)}`;
  }

  let __numericCartoucheStartGlyph = null;

  function normalizeNumericCartoucheStartGlyph(value) {
    const glyph = String(value ?? "").trim().toLowerCase();
    return ALLOWED_NUMERIC_CARTOUCHE_START_GLYPHS.has(glyph) ? glyph : null;
  }
  function resolveNumericCartoucheStartGlyph(requested, semanticDefault = "nanpa") {
    return normalizeNumericCartoucheStartGlyph(requested) || semanticDefault;
  }

  // Generic per-expression numeric start-glyph syntax is opt-in. When enabled,
  // <glyph>:(<one complete numeric expression>) preserves the inner expression's
  // semantic type and changes only the rendered nanpa-format starting glyph.
  // Existing ma:/lon: coordinate tuples are independent and retain precedence.
  let __enableGenericNumericStartGlyphSyntax = false;

  // Hexadecimal recognition is opt-in. This flag affects parsing only; once a
  // source span has been classified as hexadecimal, its semantic run always
  // renders as hexadecimal. Re-parsing source text applies the current flag.
  let __enableHexParsing = false;

  // Binary recognition/rendering is opt-in. Both stored flags default false.
  // Rendering implies parsing, matching the established nanpa-colon flag model:
  // once a binary source has been classified, its semantic run renders as binary.
  let __enableBinaryParsing = false;
  let __enableBinaryRendering = false;

  // Optional conversion of eligible plain Arabic integer/decimal expressions
  // to ordinary Toki Pona words using nasin nanpa pona. Default false preserves
  // every existing numeric/cartouche code path.
  let __nasinNanpaPona = false;

  // Controls only ordinary, non-numeric, non-quoted cartouche parsing.
  // When true:  [meli,,] may produce cartouche tally marks.
  // When false: commas are separators/ignored and never emit/draw tally marks.
  // Outside cartouches, commas are never translated to tally marks.
  let __cartoucheCommaTallyMarks = DEFAULT_RENDERER_PARSER_OPTIONS.cartoucheCommaTallyMarks;

  // How comma/tally input inside an ordinary cartouche is rendered:
  //   "ucsur"  = default UCSUR behavior: comma becomes U+F199E.
  //   "comma"  = preserve comma U+002C for fonts that shape comma ligatures in HTML.
  //   "manual" = remove commas from the font run and draw tally strokes manually.
  let __cartoucheTallyMode = DEFAULT_RENDERER_PARSER_OPTIONS.cartoucheTallyMode;

  // Native postfix cartouche fractions are standard for V6 fonts. Explicit
  // false preserves the historical behavior for a legacy font.
  let __cartoucheVulgarFractions = DEFAULT_RENDERER_PARSER_OPTIONS.cartoucheVulgarFractions;

  // Per-font migration flag. When true while cartoucheVulgarFractions is false,
  // the renderer reproduces the legacy numeric-cartouche scale behavior using
  // internal vulgar-fraction scale controls instead of requesting real
  // ss12/ss13/ss14 font features. User-authored vulgar scale syntax remains
  // disabled; only renderer-generated numeric-cartouche scaling is emulated.
  // Missing/false leaves legacy fonts on their existing stylistic-set path.
  let __emulateLegacyCartoucheScaling = DEFAULT_RENDERER_PARSER_OPTIONS.emulateLegacyCartoucheScaling;

  // Some font pairs need a tiny overlap between renderer-drawn tally marks and
  // the cartouche bottom rule at very small sizes. Null means use the built-in
  // family fallback; an explicit numeric value is a per-font configuration.
  let __manualTallySmallFontLiftPx = null;
  let __manualTallySmallFontMaxPx = 12;

  let __unknownTextDisplay = {
    style: "outline-box",
    colorMode: "auto",
    color: null,
    lineWidthPx: 1.5,
    paddingPx: 2,
    dash: false,
  };
  function getMixedStyle() { return (__mixedStyle === "long") ? "long" : "short"; }
  function setMixedStyle(v) { __mixedStyle = (v === "long") ? "long" : "short"; }
  function getShowUnknownText() { return !!__showUnknownText; }
  function setShowUnknownText(v) { __showUnknownText = !!v; }
  function getAbbreviateNumericCartouches() { return !!__abbreviateNumericCartouches; }
  function setAbbreviateNumericCartouches(v) { __abbreviateNumericCartouches = !!v; }
  function getPreserveNumericCartoucheBreaksInAbbreviation() {
    return !!__preserveNumericCartoucheBreaksInAbbreviation;
  }
  function setPreserveNumericCartoucheBreaksInAbbreviation(v) {
    __preserveNumericCartoucheBreaksInAbbreviation = !!v;
  }
  function getAutoCartoucheStandaloneProperNames() { return !!__autoCartoucheStandaloneProperNames; }
  function setAutoCartoucheStandaloneProperNames(v) { __autoCartoucheStandaloneProperNames = !!v; }
  function getRelaxedNanpaLinjanParsing() { return !!__relaxedNanpaLinjanParsing; }
  function setRelaxedNanpaLinjanParsing(v) { __relaxedNanpaLinjanParsing = !!v; }
  function getRelaxedNanpaLinjanRendering() { return !!__relaxedNanpaLinjanRendering; }
  function setRelaxedNanpaLinjanRendering(v) { __relaxedNanpaLinjanRendering = !!v; }
  function getNanpaColonParsing() { return !!(__nanpaColonParsing || __nanpaColonRendering); }
  function setNanpaColonParsing(v) { __nanpaColonParsing = !!v; }
  function getNanpaColonRendering() { return !!__nanpaColonRendering; }
  function setNanpaColonRendering(v) { __nanpaColonRendering = !!v; }
  function getNumericCartoucheStartGlyph() { return __numericCartoucheStartGlyph; }
  function setNumericCartoucheStartGlyph(v) { __numericCartoucheStartGlyph = normalizeNumericCartoucheStartGlyph(v); }
  function getEnableGenericNumericStartGlyphSyntax() { return __enableGenericNumericStartGlyphSyntax === true; }
  function setEnableGenericNumericStartGlyphSyntax(v) { __enableGenericNumericStartGlyphSyntax = v === true; }
  function getEnableHexParsing() { return !!__enableHexParsing; }
  function setEnableHexParsing(v) { __enableHexParsing = !!v; }
  function getEnableBinaryParsing() { return !!(__enableBinaryParsing || __enableBinaryRendering); }
  function setEnableBinaryParsing(v) { __enableBinaryParsing = !!v; }
  function getEnableBinaryRendering() { return !!__enableBinaryRendering; }
  function setEnableBinaryRendering(v) { __enableBinaryRendering = !!v; }
  function getNasinNanpaPona() { return !!__nasinNanpaPona; }
  function setNasinNanpaPona(v) { __nasinNanpaPona = !!v; }
  function getCartoucheCommaTallyMarks() { return !!__cartoucheCommaTallyMarks; }
  function setCartoucheCommaTallyMarks(v) { __cartoucheCommaTallyMarks = !!v; }
  function normalizeCartoucheTallyMode(v) {
    const s = String(v ?? "").toLowerCase().trim();
    if (s === "manual" || s === "draw" || s === "draw-manual") return "manual";
    if (s === "comma" || s === "literal-comma" || s === "font-comma") return "comma";
    return "ucsur";
  }
  function getCartoucheTallyMode() { return normalizeCartoucheTallyMode(__cartoucheTallyMode); }
  function setCartoucheTallyMode(v) { __cartoucheTallyMode = normalizeCartoucheTallyMode(v); }
  function getCartoucheVulgarFractions() { return __cartoucheVulgarFractions === true; }
  function setCartoucheVulgarFractions(v) { __cartoucheVulgarFractions = v === true; }
  function getEmulateLegacyCartoucheScaling() { return __emulateLegacyCartoucheScaling === true; }
  function setEmulateLegacyCartoucheScaling(v) { __emulateLegacyCartoucheScaling = v === true; }
  function useInlineCartoucheScaleMarkers() {
    return getCartoucheVulgarFractions() || getEmulateLegacyCartoucheScaling();
  }
  function normalizeOptionalNonNegativeNumber(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, n) : null;
  }
  function normalizePositiveNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }
  function resolveLongPiHeadWidthPx(fontPx, boxWidth, measuredHead, groupCount, configuredScale = null) {
    const px = Math.max(1, Number(fontPx) || 1);
    const width = Math.max(1, Number(boxWidth) || 1);
    const measured = Number(measuredHead);
    const groups = Math.max(1, Number(groupCount) || 1);
    const scale = Number(configuredScale);

    if (Number.isFinite(scale) && scale > 0) {
      return Math.max(1, Math.min(width, px * scale));
    }

    return Math.max(1, Math.min(
      Number.isFinite(measured) ? measured : px * 0.10,
      px * 0.12,
      width * 0.08,
      width / Math.max(6, groups * 3)
    ));
  }
  function isBuiltInSmallTallyLiftFamily(fontFamily) {
    const family = String(fontFamily || "").trim();
    return family === "TP-Cartouche-Font" ||
      family === "TP-Nasin-Sitelen-Pu-Mono-Nanpa-Linja-N-Font";
  }
  function manualTallySmallFontLiftFor(fontFamily, fontPx) {
    const px = Math.max(1, Number(fontPx) || 1);
    const maxPx = normalizePositiveNumber(__manualTallySmallFontMaxPx, 12);
    if (px > maxPx) return 0;
    const configured = normalizeOptionalNonNegativeNumber(__manualTallySmallFontLiftPx);
    if (configured != null) return configured;
    return isBuiltInSmallTallyLiftFamily(fontFamily) ? 1 : 0;
  }
  function getUnknownTextDisplay() { return { ...__unknownTextDisplay }; }
  function setUnknownTextDisplay(v = {}) {
    __unknownTextDisplay = {
      ...__unknownTextDisplay,
      ...v,
      style: String(v?.style || __unknownTextDisplay.style || "outline-box"),
      colorMode: String(v?.colorMode || __unknownTextDisplay.colorMode || "auto"),
      lineWidthPx: Number.isFinite(Number(v?.lineWidthPx)) ? Number(v.lineWidthPx) : (__unknownTextDisplay.lineWidthPx ?? 1.5),
      paddingPx: Number.isFinite(Number(v?.paddingPx)) ? Number(v.paddingPx) : (__unknownTextDisplay.paddingPx ?? 2),
      dash: (v?.dash != null) ? !!v.dash : !!__unknownTextDisplay.dash,
    };
  }

  const DEFAULT_RENDER_SPACING = Object.freeze({
    glyphGapScale: 0.22,
    glyphGapMinPx: 2,
    glyphGapMaxPx: 24,
    cartoucheLeadGapScale: 0.08,
    cartouchePadScale: 0.11,
    cartouchePadMinPx: 4,
    lineGapScale: 0.32,
    lineGapMinPx: 4,
    lineGapMaxPx: 40,
  });

  const RENDER_SPACING_PRESETS = Object.freeze({
    default: { ...DEFAULT_RENDER_SPACING },
    compact: {
      glyphGapScale: 0.06,
      glyphGapMinPx: 0,
      glyphGapMaxPx: 8,

      cartoucheLeadGapScale: 0.00,
      cartouchePadScale: 0.06,
      cartouchePadMinPx: 2,

      lineGapScale: 0.24,
      lineGapMinPx: 4,
      lineGapMaxPx: 32
    },
    comfortable: {
      glyphGapScale: 0.38,
      glyphGapMinPx: 6,
      glyphGapMaxPx: 42,

      cartoucheLeadGapScale: 0.18,
      cartouchePadScale: 0.14,
      cartouchePadMinPx: 5,

      lineGapScale: 0.55,
      lineGapMinPx: 10,
      lineGapMaxPx: 72
    },
  });

  let __renderSpacing = { ...DEFAULT_RENDER_SPACING };

  function normalizeRenderSpacingPreset(value) {
    const key = String(value ?? "default").trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(RENDER_SPACING_PRESETS, key) ? key : "default";
  }

  function nonNegativeFiniteOr(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, n) : fallback;
  }

  function applyRenderSpacingConfig(layout = {}) {
    const presetKey = normalizeRenderSpacingPreset(layout.spacingPreset);
    const next = { ...RENDER_SPACING_PRESETS[presetKey] };

    if (layout.glyphGapScale != null) next.glyphGapScale = nonNegativeFiniteOr(layout.glyphGapScale, next.glyphGapScale);
    if (layout.glyphGapMinPx != null) next.glyphGapMinPx = nonNegativeFiniteOr(layout.glyphGapMinPx, next.glyphGapMinPx);
    if (layout.glyphGapMaxPx != null) next.glyphGapMaxPx = nonNegativeFiniteOr(layout.glyphGapMaxPx, next.glyphGapMaxPx);
    if (layout.cartoucheLeadGapScale != null) next.cartoucheLeadGapScale = nonNegativeFiniteOr(layout.cartoucheLeadGapScale, next.cartoucheLeadGapScale);
    if (layout.cartouchePadScale != null) next.cartouchePadScale = nonNegativeFiniteOr(layout.cartouchePadScale, next.cartouchePadScale);
    if (layout.cartouchePadMinPx != null) next.cartouchePadMinPx = nonNegativeFiniteOr(layout.cartouchePadMinPx, next.cartouchePadMinPx);
    if (layout.lineGapScale != null) next.lineGapScale = nonNegativeFiniteOr(layout.lineGapScale, next.lineGapScale);
    if (layout.lineGapMinPx != null) next.lineGapMinPx = nonNegativeFiniteOr(layout.lineGapMinPx, next.lineGapMinPx);
    if (layout.lineGapMaxPx != null) next.lineGapMaxPx = nonNegativeFiniteOr(layout.lineGapMaxPx, next.lineGapMaxPx);

    if (next.glyphGapMaxPx < next.glyphGapMinPx) next.glyphGapMaxPx = next.glyphGapMinPx;
    if (next.lineGapMaxPx < next.lineGapMinPx) next.lineGapMaxPx = next.lineGapMinPx;

    __renderSpacing = next;
  }

  function wordGapForPx(px) {
    const p = Math.max(8, Number(px ?? 56));
    return Math.max(
      __renderSpacing.glyphGapMinPx,
      Math.min(__renderSpacing.glyphGapMaxPx, Math.round(p * __renderSpacing.glyphGapScale))
    );
  }

  function cartoucheLeadGapForPx(fontPx) {
    const p = Math.max(8, Number(fontPx ?? 56));
    return Math.max(0, Math.round(p * __renderSpacing.cartoucheLeadGapScale));
  }

  function cartouchePadForPx(fontPx) {
    const p = Math.max(8, Number(fontPx ?? 56));
    return Math.max(
      __renderSpacing.cartouchePadMinPx ?? 4,
      Math.round(p * (__renderSpacing.cartouchePadScale ?? 0.11))
    );
  }

  function lineGapForPx(px) {
    const p = Math.max(8, Number(px ?? 56));
    return Math.max(
      __renderSpacing.lineGapMinPx,
      Math.min(__renderSpacing.lineGapMaxPx, Math.round(p * __renderSpacing.lineGapScale))
    );
  }

  // Advance by actual line ink, not by a full em when a line contains only
  // short literal text. Keep a small non-user-removable safety clearance so
  // zero lineGapPx cannot make adjacent glyphs/cartouches touch. Deliberately
  // empty lines retain the old full-em height.
  function measuredLineBoxHeight(maxAscent, maxDescent, fontPx) {
    const inkHeight = Math.max(0, Number(maxAscent) || 0) + Math.max(0, Number(maxDescent) || 0);
    if (inkHeight <= 0) return Math.max(1, Number(fontPx) || 1);
    const safetyPx = Math.max(2, Math.ceil((Number(fontPx) || 1) * 0.08));
    return Math.ceil(inkHeight) + safetyPx;
  }

  function shouldUseExplicitLineGapPx(layout = {}) {
    const n = Number(layout?.lineGapPx);
    if (!Number.isFinite(n)) return false;

    // Backward compatibility: older callers may always pass lineGapPx computed
    // from the legacy/default formula. Keep that exact behavior for missing or
    // default spacingPreset, but do not let that legacy value mask the compact
    // or comfortable preset's own line spacing.
    const rawPreset = String(layout?.spacingPreset ?? "").trim();
    const preset = normalizeRenderSpacingPreset(rawPreset || "default");
    if (rawPreset && preset !== "default") {
      return layout?.forceLineGapPx === true || layout?.lineGapPxMode === "exact";
    }

    return true;
  }

  function resolveLineGapPxForLayout(layout = {}, fontPx) {
    if (shouldUseExplicitLineGapPx(layout)) {
      return Math.max(0, Number(layout.lineGapPx));
    }
    return lineGapForPx(fontPx);
  }

  function withScopedRenderConfig(config, work) {
    const run = async () => {
      const prev = captureRenderFontState();
      applyRenderConfig(config);
      try {
        return await work();
      } finally {
        restoreRenderFontState(prev);
      }
    };
    const chained = __renderConfigScopeQueue.then(run, run);
    __renderConfigScopeQueue = chained.then(() => undefined, () => undefined);
    return chained;
  }

  function setRadioValue(name, value) {
    const radios = Array.from(document.querySelectorAll(`input[name="${name}"]`));
    for (const r of radios) r.checked = (r.value === value);
  }

  function applyRenderConfig(config = {}) {
    const layout = config.layout || {};
    applyRenderSpacingConfig(layout);
    const paint = config.paint || {};
    const fonts = config.fonts || {};
    const parser = { ...(config.parser || {}), ...resolveStandardFontOptions(config.parser, fonts, fonts.settings) };
    const roles = fonts.roles || {};
    __renderAdapterId = normalizeRenderAdapterId(fonts.renderAdapterId);
    __renderAdapterSettings = cloneRenderAdapterSettings(fonts.renderAdapterSettings || fonts.settings?.renderAdapterSettings);

    if (layout.fontPx != null) {
      const el = document.getElementById('fontSizeSel');
      if (el) el.value = String(Math.round(Number(layout.fontPx) || 56));
    }
    if (layout.align) {
      const el = document.getElementById('alignSel');
      if (el) el.value = String(layout.align);
    }
    if (paint.fillStyle) {
      const el = document.getElementById('fgPick');
      if (el) el.value = String(paint.fillStyle);
    }
    const halo = paint.halo || {};
    const haloEnable = !!halo.enabled;
    const haloEl = document.getElementById('haloEnable');
    if (haloEl) haloEl.checked = haloEnable;
    const haloPick = document.getElementById('haloPick');
    if (haloPick && halo.color) haloPick.value = String(halo.color);
    const haloWidth = document.getElementById('haloWidthSel');
    if (haloWidth) haloWidth.value = String(Math.max(0, Math.round(Number(halo.widthPx ?? 0) || 0)));

    if (parser.numericMode === 'uniform') setRadioValue('nlMode', 'uniform');
    else setRadioValue('nlMode', 'traditional');

    if (parser.mixedStyle === 'short' || parser.mixedStyle === 'long') setMixedStyle(parser.mixedStyle);
    if (parser.abbreviateNumericCartouches != null) setAbbreviateNumericCartouches(!!parser.abbreviateNumericCartouches);
    else if (parser.numericCartoucheAbbreviation != null) setAbbreviateNumericCartouches(!!parser.numericCartoucheAbbreviation);
    else if (parser.abbreviatedNumericCartouches != null) setAbbreviateNumericCartouches(!!parser.abbreviatedNumericCartouches);

    if (parser.preserveNumericCartoucheBreaksInAbbreviation != null) {
      setPreserveNumericCartoucheBreaksInAbbreviation(parser.preserveNumericCartoucheBreaksInAbbreviation !== false);
    } else if (parser.abbreviatedNumericCartoucheBreakAsEn != null) {
      setPreserveNumericCartoucheBreaksInAbbreviation(parser.abbreviatedNumericCartoucheBreakAsEn !== false);
    }
    if (parser.showUnknownText != null) setShowUnknownText(!!parser.showUnknownText);
    if (parser.autoCartoucheStandaloneProperNames != null) setAutoCartoucheStandaloneProperNames(!!parser.autoCartoucheStandaloneProperNames);
    if (parser.relaxedNanpaLinjanParsing != null) setRelaxedNanpaLinjanParsing(!!parser.relaxedNanpaLinjanParsing);
    if (parser.relaxedNanpaLinjanRendering != null) setRelaxedNanpaLinjanRendering(!!parser.relaxedNanpaLinjanRendering);
    if (parser.nanpaColonParsing != null) setNanpaColonParsing(!!parser.nanpaColonParsing);
    if (parser.nanpaColonRendering != null) setNanpaColonRendering(!!parser.nanpaColonRendering);
    if (Object.prototype.hasOwnProperty.call(parser, "numericCartoucheStartGlyph")) {
      setNumericCartoucheStartGlyph(parser.numericCartoucheStartGlyph);
    }
    if (parser.enableTemporalNumericHeads != null) __enableTemporalNumericHeads = parser.enableTemporalNumericHeads !== false;
    if (parser.enableGenericNumericStartGlyphSyntax != null) {
      setEnableGenericNumericStartGlyphSyntax(parser.enableGenericNumericStartGlyphSyntax === true);
    }
    if (parser.enableHexParsing != null) setEnableHexParsing(!!parser.enableHexParsing);
    if (parser.enableBinaryParsing != null) setEnableBinaryParsing(!!parser.enableBinaryParsing);
    if (parser.enableBinaryRendering != null) setEnableBinaryRendering(!!parser.enableBinaryRendering);
    if (parser.nasinNanpaPona != null) setNasinNanpaPona(!!parser.nasinNanpaPona);
    setCartoucheCommaTallyMarks(parser.cartoucheCommaTallyMarks);
    setCartoucheTallyMode(parser.cartoucheTallyMode);
    setCartoucheVulgarFractions(parser.cartoucheVulgarFractions);
    setEmulateLegacyCartoucheScaling(parser.emulateLegacyCartoucheScaling);

    const fontSettings = (fonts.settings && typeof fonts.settings === "object") ? fonts.settings : {};
    __textRendering = normalizeTextRendering(fontSettings.textRendering);
    const configuredTallyLift = parser.manualTallySmallFontLiftPx ?? fonts.manualTallySmallFontLiftPx ?? fontSettings.manualTallySmallFontLiftPx;
    const configuredTallyMaxPx = parser.manualTallySmallFontMaxPx ?? fonts.manualTallySmallFontMaxPx ?? fontSettings.manualTallySmallFontMaxPx;
    if (configuredTallyLift != null) __manualTallySmallFontLiftPx = normalizeOptionalNonNegativeNumber(configuredTallyLift);
    if (configuredTallyMaxPx != null) __manualTallySmallFontMaxPx = normalizePositiveNumber(configuredTallyMaxPx, 12);

    const unknownTextPaint = paint.unknownText || {};
    setUnknownTextDisplay({
      style: unknownTextPaint.style,
      colorMode: unknownTextPaint.colorMode,
      color: unknownTextPaint.color,
      lineWidthPx: unknownTextPaint.lineWidthPx,
      paddingPx: unknownTextPaint.paddingPx,
      dash: unknownTextPaint.dash,
    });

    FONT_FAMILY_TEXT = roles.word || roles.text || FONT_FAMILY_TEXT;
    FONT_FAMILY_CARTOUCHE = roles.cartouche || FONT_FAMILY_CARTOUCHE;
    FONT_FAMILY_NUMBER = roles.number || roles.date || roles.time || roles.cartouche || FONT_FAMILY_NUMBER;
    FONT_FAMILY_LITERAL = roles.literal || FONT_FAMILY_LITERAL;
    FONT_FAMILY_LITERAL_CARTOUCHE = roles.literalCartouche || roles.literalCartoucheFamily || roles.text || roles.word || FONT_FAMILY_LITERAL_CARTOUCHE;
    FONT_FAMILY_UNKNOWN = roles.unknown || roles.literal || FONT_FAMILY_UNKNOWN;
  }

  // V4 has no PUA mapping for the two vulgar-third scale controls. Its
  // existing GSUB accepts the equivalent ASCII sequences with identical glyph
  // metrics. Use them only for scaling syntax, never for quoted literal text.
  function mixedScaleControlText(cp, useScientificAliases) {
    if (useScientificAliases && !SCIENTIFIC_CARTOUCHE_ALIAS_V1.has(cp)) {
      if (cp === 0x2153) return '1/3';
      if (cp === 0x2154) return '2/3';
    }
    return String.fromCodePoint(cp);
  }

  function mixedNumberRenderData(parsed, display, useScientificAliases = false, useHtmlReferences = false) {
    const prefixWidth = parsed.suppressLiteralNumericNanpaPrefix === true ? 2 : 0;
    if (parsed.isLiteralTail) {
      const tailCps = stringToCodepoints(parsed.tailGlyph);
      const payload = display.sourceIndices.map((sourceIndex,i)=>({sourceIndex,i}))
        .filter(({sourceIndex})=>sourceIndex>=prefixWidth);
      const body = payload.map(({i})=>display.cps[i]);
      const tailStart = body.length + 1;
      const b = createMappedRenderBuilder(body.length + tailCps.length + 2);
      const missingHtml = new Set(), literalCharacterSpans = [];
      b.append('[',[0]);
      for (let i=0;i<body.length;i++) {
        const word = body[i] === _NP_CP_COLON ? ':' : _npCodepointsToWords([body[i]])[0];
        // A literal tail identifies the quantity at the closing boundary.
        // De-emphasize only the terminal nanpa; retain the ordinary opening
        // pair and all internal numeric scaling and canonical source indices.
        const isTerminalNanpa = payload[i].sourceIndex === parsed.numericBodyCodepoints.length - 1 && body[i] === _NP_CP_NANPA;
        const marker = isTerminalNanpa ? 0x2153 : display.scaleMarkers[payload[i].i];
        if (i) b.append(' ');
        b.append(word + (marker ? mixedScaleControlText(marker,useScientificAliases) : ''),[i+1]);
      }
      b.append(' ');
      const literal = readMixedLiteral(parsed.tailGlyph);
      if (useHtmlReferences) appendHtmlLiteral(b,literal,tailStart,missingHtml);
      else tailCps.forEach((cp,i)=>b.appendCodepoints([cp],[tailStart+i]));
      let cursor=tailStart+1;
      for (const token of literal.tokens) {
        const end=cursor+stringToCodepoints(token.text).length;
        for (const ch of token.value) literalCharacterSpans.push({text:ch,start:cursor,end});
        cursor=end;
      }
      const tailEnd=tailStart+tailCps.length;
      b.append(']',[tailEnd]);
      const canonicalCps=[_NP_CARTOUCHE_START_CP,...body,...tailCps,_NP_CARTOUCHE_END_CP];
      return {...b.finish(),canonicalCps,missingHtml:[...missingHtml],literalHeadSpan:null,
        literalTailSpan:{start:tailStart,end:tailEnd},numericSourceIndices:display.sourceIndices.slice(),
        displayedToFullCanonicalIndices:[0,...payload.map(({sourceIndex})=>1+sourceIndex-prefixWidth),
          ...tailCps.map((_,i)=>1+parsed.numericBodyCodepoints.length-prefixWidth+i),parsed.codepoints.length-1],
        literalHead:null,literalTail:parsed.literalTail,headGlyph:parsed.headGlyph,tailGlyph:parsed.tailGlyph,literalCharacterSpans};
    }
    const headCps = stringToCodepoints(parsed.headGlyph);
    // Canonical source indices include the opening cartouche and quoted head.
    // One decoded scalar may occupy several canonical characters (e.g. &amp;).
    const literalCharacterSpans = [];
    const literal = readMixedLiteral(parsed.headGlyph);
    let canonicalCursor = 2;
    for (const token of literal?.tokens || []) {
      const end = canonicalCursor + stringToCodepoints(token.text).length;
      for (const ch of token.value) literalCharacterSpans.push({ text:ch, start:canonicalCursor, end });
      canonicalCursor = end;
    }
    const body = display.cps;
    // Only compact rendering suppresses the opening numeric head and colon.
    const payloadIndices = display.sourceIndices.map((sourceIndex, i) => ({sourceIndex,i}))
      .filter(({sourceIndex}) => sourceIndex >= prefixWidth);
    const b = createMappedRenderBuilder(headCps.length + payloadIndices.length + 2);
    b.append('[', [0]);
    const missingHtml = new Set();
    if (useHtmlReferences) appendHtmlLiteral(b, readMixedLiteral(parsed.headGlyph), 1, missingHtml);
    else headCps.forEach((cp,i)=>b.appendCodepoints([cp],[i+1]));
    for (const [j, {i, sourceIndex}] of payloadIndices.entries()) {
      const word = body[i] === _NP_CP_COLON ? ':' : _npCodepointsToWords([body[i]])[0];
      // A literal head already identifies the quantity. De-emphasize only the
      // opening numeric pair, not the closing nanpa or internal punctuation.
      // Keep canonical codepoints and audio source indices unchanged.
      const marker = sourceIndex < 2 ? 0x2153 : display.scaleMarkers[i];
      const index = headCps.length + 1 + j;
      b.append(' ');
      b.append(word + (marker ? mixedScaleControlText(marker, useScientificAliases) : ''), [index]);
    }
    b.append(']', [headCps.length + payloadIndices.length + 1]);
    const result = b.finish();
    const canonicalCps = [_NP_CARTOUCHE_START_CP,...headCps,...payloadIndices.map(({i})=>body[i]),_NP_CARTOUCHE_END_CP];
    return { ...result, canonicalCps, missingHtml:[...missingHtml], literalHeadSpan:{start:1,end:headCps.length+1},
      // Includes the virtual ordinary head and colon for the audio mapper.
      numericSourceIndices: display.sourceIndices.slice(),
      displayedToFullCanonicalIndices: [0,...headCps.map((_,i)=>i+1),...payloadIndices.map(({sourceIndex})=>headCps.length+1+sourceIndex-prefixWidth),parsed.codepoints.length-1],
      literalHead:parsed.literalHead, headGlyph:parsed.headGlyph, literalCharacterSpans };
  }
  // V4 render-only alias map; generated from scientific-aliases.json.
  // Codepoint-to-codepoint mapping preserves every existing span and source offset.
  const SCIENTIFIC_CARTOUCHE_ALIAS_V1 = new Map([[32,1052704],[33,1052705],[34,1052706],[35,1052707],[36,1052708],[37,1052709],[38,1052710],[39,1052711],[40,1052712],[41,1052713],[42,1052714],[43,1052715],[44,1052716],[45,1052717],[46,1052718],[47,1052719],[48,1052720],[49,1052721],[50,1052722],[51,1052723],[52,1052724],[53,1052725],[54,1052726],[55,1052727],[56,1052728],[57,1052729],[58,1052730],[59,1052731],[60,1052732],[61,1052733],[62,1052734],[63,1052735],[64,1052736],[65,1052737],[66,1052738],[67,1052739],[68,1052740],[69,1052741],[70,1052742],[71,1052743],[72,1052744],[73,1052745],[74,1052746],[75,1052747],[76,1052748],[77,1052749],[78,1052750],[79,1052751],[80,1052752],[81,1052753],[82,1052754],[83,1052755],[84,1052756],[85,1052757],[86,1052758],[87,1052759],[88,1052760],[89,1052761],[90,1052762],[91,1052763],[92,1052764],[93,1052765],[94,1052766],[95,1052767],[96,1052768],[97,1052769],[98,1052770],[99,1052771],[100,1052772],[101,1052773],[102,1052774],[103,1052775],[104,1052776],[105,1052777],[106,1052778],[107,1052779],[108,1052780],[109,1052781],[110,1052782],[111,1052783],[112,1052784],[113,1052785],[114,1052786],[115,1052787],[116,1052788],[117,1052789],[118,1052790],[119,1052791],[120,1052792],[121,1052793],[122,1052794],[123,1052795],[124,1052796],[125,1052797],[126,1052798],[160,1052832],[161,1052833],[162,1052834],[163,1052835],[164,1052836],[165,1052837],[166,1052838],[167,1052839],[168,1052840],[169,1052841],[170,1052842],[171,1052843],[172,1052844],[174,1052846],[175,1052847],[176,1052848],[177,1052849],[178,1052850],[179,1052851],[180,1052852],[181,1052853],[182,1052854],[183,1052855],[184,1052856],[185,1052857],[186,1052858],[187,1052859],[188,1052860],[189,1052861],[190,1052862],[191,1052863],[192,1052864],[193,1052865],[194,1052866],[195,1052867],[196,1052868],[197,1052869],[198,1052870],[199,1052871],[200,1052872],[201,1052873],[202,1052874],[203,1052875],[204,1052876],[205,1052877],[206,1052878],[207,1052879],[208,1052880],[209,1052881],[210,1052882],[211,1052883],[212,1052884],[213,1052885],[214,1052886],[215,1052887],[216,1052888],[217,1052889],[218,1052890],[219,1052891],[220,1052892],[221,1052893],[222,1052894],[223,1052895],[224,1052896],[225,1052897],[226,1052898],[227,1052899],[228,1052900],[229,1052901],[230,1052902],[231,1052903],[232,1052904],[233,1052905],[234,1052906],[235,1052907],[236,1052908],[237,1052909],[238,1052910],[239,1052911],[240,1052912],[241,1052913],[242,1052914],[243,1052915],[244,1052916],[245,1052917],[246,1052918],[247,1052919],[248,1052920],[249,1052921],[250,1052922],[251,1052923],[252,1052924],[253,1052925],[254,1052926],[255,1052927],[256,1052928],[257,1052929],[258,1052930],[259,1052931],[260,1052932],[261,1052933],[262,1052934],[263,1052935],[264,1052936],[265,1052937],[266,1052938],[267,1052939],[268,1052940],[269,1052941],[270,1052942],[271,1052943],[272,1052944],[273,1052945],[274,1052946],[275,1052947],[276,1052948],[277,1052949],[278,1052950],[279,1052951],[280,1052952],[281,1052953],[282,1052954],[283,1052955],[284,1052956],[285,1052957],[286,1052958],[287,1052959],[288,1052960],[289,1052961],[290,1052962],[291,1052963],[292,1052964],[293,1052965],[294,1052966],[295,1052967],[296,1052968],[297,1052969],[298,1052970],[299,1052971],[300,1052972],[301,1052973],[302,1052974],[303,1052975],[304,1052976],[305,1052977],[306,1052978],[307,1052979],[308,1052980],[309,1052981],[310,1052982],[311,1052983],[312,1052984],[313,1052985],[314,1052986],[315,1052987],[316,1052988],[317,1052989],[318,1052990],[319,1052991],[320,1052992],[321,1052993],[322,1052994],[323,1052995],[324,1052996],[325,1052997],[326,1052998],[327,1052999],[328,1053000],[329,1053001],[330,1053002],[331,1053003],[332,1053004],[333,1053005],[334,1053006],[335,1053007],[336,1053008],[337,1053009],[338,1053010],[339,1053011],[340,1053012],[341,1053013],[342,1053014],[343,1053015],[344,1053016],[345,1053017],[346,1053018],[347,1053019],[348,1053020],[349,1053021],[350,1053022],[351,1053023],[352,1053024],[353,1053025],[354,1053026],[355,1053027],[356,1053028],[357,1053029],[358,1053030],[359,1053031],[360,1053032],[361,1053033],[362,1053034],[363,1053035],[364,1053036],[365,1053037],[366,1053038],[367,1053039],[368,1053040],[369,1053041],[370,1053042],[371,1053043],[372,1053044],[373,1053045],[374,1053046],[375,1053047],[376,1053048],[377,1053049],[378,1053050],[379,1053051],[380,1053052],[381,1053053],[382,1053054],[383,1053055],[384,1053056],[385,1053057],[386,1053058],[387,1053059],[388,1053060],[389,1053061],[390,1053062],[391,1053063],[392,1053064],[393,1053065],[394,1053066],[395,1053067],[396,1053068],[397,1053069],[398,1053070],[399,1053071],[400,1053072],[401,1053073],[402,1053074],[403,1053075],[404,1053076],[405,1053077],[406,1053078],[407,1053079],[408,1053080],[409,1053081],[410,1053082],[411,1053083],[412,1053084],[413,1053085],[414,1053086],[415,1053087],[416,1053088],[417,1053089],[418,1053090],[419,1053091],[420,1053092],[421,1053093],[422,1053094],[423,1053095],[424,1053096],[425,1053097],[426,1053098],[427,1053099],[428,1053100],[429,1053101],[430,1053102],[431,1053103],[432,1053104],[433,1053105],[434,1053106],[435,1053107],[436,1053108],[437,1053109],[438,1053110],[439,1053111],[440,1053112],[441,1053113],[442,1053114],[443,1053115],[444,1053116],[445,1053117],[446,1053118],[447,1053119],[448,1053120],[449,1053121],[450,1053122],[451,1053123],[452,1053124],[453,1053125],[454,1053126],[455,1053127],[456,1053128],[457,1053129],[458,1053130],[459,1053131],[460,1053132],[461,1053133],[462,1053134],[463,1053135],[464,1053136],[465,1053137],[466,1053138],[467,1053139],[468,1053140],[469,1053141],[470,1053142],[471,1053143],[472,1053144],[473,1053145],[474,1053146],[475,1053147],[476,1053148],[477,1053149],[478,1053150],[479,1053151],[480,1053152],[481,1053153],[482,1053154],[483,1053155],[484,1053156],[485,1053157],[486,1053158],[487,1053159],[488,1053160],[489,1053161],[490,1053162],[491,1053163],[492,1053164],[493,1053165],[494,1053166],[495,1053167],[496,1053168],[497,1053169],[498,1053170],[499,1053171],[500,1053172],[501,1053173],[502,1053174],[503,1053175],[504,1053176],[505,1053177],[506,1053178],[507,1053179],[508,1053180],[509,1053181],[510,1053182],[511,1053183],[512,1053184],[513,1053185],[514,1053186],[515,1053187],[516,1053188],[517,1053189],[518,1053190],[519,1053191],[520,1053192],[521,1053193],[522,1053194],[523,1053195],[524,1053196],[525,1053197],[526,1053198],[527,1053199],[528,1053200],[529,1053201],[530,1053202],[531,1053203],[532,1053204],[533,1053205],[534,1053206],[535,1053207],[536,1053208],[537,1053209],[538,1053210],[539,1053211],[540,1053212],[541,1053213],[542,1053214],[543,1053215],[544,1053216],[545,1053217],[546,1053218],[547,1053219],[548,1053220],[549,1053221],[550,1053222],[551,1053223],[552,1053224],[553,1053225],[554,1053226],[555,1053227],[556,1053228],[557,1053229],[558,1053230],[559,1053231],[560,1053232],[561,1053233],[562,1053234],[563,1053235],[564,1053236],[565,1053237],[566,1053238],[567,1053239],[568,1053240],[569,1053241],[570,1053242],[571,1053243],[572,1053244],[573,1053245],[574,1053246],[575,1053247],[576,1053248],[577,1053249],[578,1053250],[579,1053251],[580,1053252],[581,1053253],[582,1053254],[583,1053255],[584,1053256],[585,1053257],[586,1053258],[587,1053259],[588,1053260],[589,1053261],[590,1053262],[591,1053263],[592,1053264],[593,1053265],[594,1053266],[595,1053267],[596,1053268],[597,1053269],[598,1053270],[599,1053271],[600,1053272],[601,1053273],[602,1053274],[603,1053275],[604,1053276],[605,1053277],[606,1053278],[607,1053279],[608,1053280],[609,1053281],[610,1053282],[611,1053283],[612,1053284],[613,1053285],[614,1053286],[615,1053287],[616,1053288],[617,1053289],[618,1053290],[619,1053291],[620,1053292],[621,1053293],[622,1053294],[623,1053295],[624,1053296],[625,1053297],[626,1053298],[627,1053299],[628,1053300],[629,1053301],[630,1053302],[631,1053303],[632,1053304],[633,1053305],[634,1053306],[635,1053307],[636,1053308],[637,1053309],[638,1053310],[639,1053311],[640,1053312],[641,1053313],[642,1053314],[643,1053315],[644,1053316],[645,1053317],[646,1053318],[647,1053319],[648,1053320],[649,1053321],[650,1053322],[651,1053323],[652,1053324],[653,1053325],[654,1053326],[655,1053327],[656,1053328],[657,1053329],[658,1053330],[659,1053331],[660,1053332],[661,1053333],[662,1053334],[663,1053335],[664,1053336],[665,1053337],[666,1053338],[667,1053339],[668,1053340],[669,1053341],[670,1053342],[671,1053343],[672,1053344],[673,1053345],[674,1053346],[675,1053347],[676,1053348],[677,1053349],[678,1053350],[679,1053351],[680,1053352],[681,1053353],[682,1053354],[683,1053355],[684,1053356],[685,1053357],[686,1053358],[687,1053359],[688,1053360],[689,1053361],[690,1053362],[691,1053363],[692,1053364],[693,1053365],[694,1053366],[695,1053367],[696,1053368],[736,1053408],[737,1053409],[738,1053410],[739,1053411],[740,1053412],[880,1053552],[881,1053553],[882,1053554],[883,1053555],[884,1053556],[885,1053557],[886,1053558],[887,1053559],[890,1053562],[891,1053563],[892,1053564],[893,1053565],[894,1053566],[895,1053567],[900,1053572],[901,1053573],[902,1053574],[903,1053575],[904,1053576],[905,1053577],[906,1053578],[908,1053580],[910,1053582],[911,1053583],[912,1053584],[913,1053585],[914,1053586],[915,1053587],[916,1053588],[917,1053589],[918,1053590],[919,1053591],[920,1053592],[921,1053593],[922,1053594],[923,1053595],[924,1053596],[925,1053597],[926,1053598],[927,1053599],[928,1053600],[929,1053601],[931,1053603],[932,1053604],[933,1053605],[934,1053606],[935,1053607],[936,1053608],[937,1053609],[938,1053610],[939,1053611],[940,1053612],[941,1053613],[942,1053614],[943,1053615],[944,1053616],[945,1053617],[946,1053618],[947,1053619],[948,1053620],[949,1053621],[950,1053622],[951,1053623],[952,1053624],[953,1053625],[954,1053626],[955,1053627],[956,1053628],[957,1053629],[958,1053630],[959,1053631],[960,1053632],[961,1053633],[962,1053634],[963,1053635],[964,1053636],[965,1053637],[966,1053638],[967,1053639],[968,1053640],[969,1053641],[970,1053642],[971,1053643],[972,1053644],[973,1053645],[974,1053646],[975,1053647],[976,1053648],[977,1053649],[978,1053650],[979,1053651],[980,1053652],[981,1053653],[982,1053654],[983,1053655],[984,1053656],[985,1053657],[986,1053658],[987,1053659],[988,1053660],[989,1053661],[990,1053662],[991,1053663],[992,1053664],[993,1053665],[994,1053666],[995,1053667],[996,1053668],[997,1053669],[998,1053670],[999,1053671],[1000,1053672],[1001,1053673],[1002,1053674],[1003,1053675],[1004,1053676],[1005,1053677],[1006,1053678],[1007,1053679],[1008,1053680],[1009,1053681],[1010,1053682],[1011,1053683],[1012,1053684],[1013,1053685],[1014,1053686],[1015,1053687],[1016,1053688],[1017,1053689],[1018,1053690],[1019,1053691],[1020,1053692],[1021,1053693],[1022,1053694],[1023,1053695],[1423,1054095],[7424,1060096],[7425,1060097],[7426,1060098],[7427,1060099],[7428,1060100],[7429,1060101],[7430,1060102],[7431,1060103],[7432,1060104],[7433,1060105],[7434,1060106],[7435,1060107],[7436,1060108],[7437,1060109],[7438,1060110],[7439,1060111],[7440,1060112],[7441,1060113],[7442,1060114],[7443,1060115],[7444,1060116],[7445,1060117],[7446,1060118],[7447,1060119],[7448,1060120],[7449,1060121],[7450,1060122],[7451,1060123],[7452,1060124],[7453,1060125],[7454,1060126],[7455,1060127],[7456,1060128],[7457,1060129],[7458,1060130],[7459,1060131],[7460,1060132],[7461,1060133],[7462,1060134],[7463,1060135],[7464,1060136],[7465,1060137],[7466,1060138],[7467,1060139],[7468,1060140],[7469,1060141],[7470,1060142],[7471,1060143],[7472,1060144],[7473,1060145],[7474,1060146],[7475,1060147],[7476,1060148],[7477,1060149],[7478,1060150],[7479,1060151],[7480,1060152],[7481,1060153],[7482,1060154],[7483,1060155],[7484,1060156],[7485,1060157],[7486,1060158],[7487,1060159],[7488,1060160],[7489,1060161],[7490,1060162],[7491,1060163],[7492,1060164],[7493,1060165],[7494,1060166],[7495,1060167],[7496,1060168],[7497,1060169],[7498,1060170],[7499,1060171],[7500,1060172],[7501,1060173],[7502,1060174],[7503,1060175],[7504,1060176],[7505,1060177],[7506,1060178],[7507,1060179],[7508,1060180],[7509,1060181],[7510,1060182],[7511,1060183],[7512,1060184],[7513,1060185],[7514,1060186],[7515,1060187],[7516,1060188],[7517,1060189],[7518,1060190],[7519,1060191],[7520,1060192],[7521,1060193],[7522,1060194],[7523,1060195],[7524,1060196],[7525,1060197],[7526,1060198],[7527,1060199],[7528,1060200],[7529,1060201],[7530,1060202],[7531,1060203],[7532,1060204],[7533,1060205],[7534,1060206],[7535,1060207],[7536,1060208],[7537,1060209],[7538,1060210],[7539,1060211],[7540,1060212],[7541,1060213],[7542,1060214],[7543,1060215],[7544,1060216],[7545,1060217],[7546,1060218],[7547,1060219],[7548,1060220],[7549,1060221],[7550,1060222],[7551,1060223],[7552,1060224],[7553,1060225],[7554,1060226],[7555,1060227],[7556,1060228],[7557,1060229],[7558,1060230],[7559,1060231],[7560,1060232],[7561,1060233],[7562,1060234],[7563,1060235],[7564,1060236],[7565,1060237],[7566,1060238],[7567,1060239],[7568,1060240],[7569,1060241],[7570,1060242],[7571,1060243],[7572,1060244],[7573,1060245],[7574,1060246],[7575,1060247],[7576,1060248],[7577,1060249],[7578,1060250],[7579,1060251],[7580,1060252],[7581,1060253],[7582,1060254],[7583,1060255],[7584,1060256],[7585,1060257],[7586,1060258],[7587,1060259],[7588,1060260],[7589,1060261],[7590,1060262],[7591,1060263],[7592,1060264],[7593,1060265],[7594,1060266],[7595,1060267],[7596,1060268],[7597,1060269],[7598,1060270],[7599,1060271],[7600,1060272],[7601,1060273],[7602,1060274],[7603,1060275],[7604,1060276],[7605,1060277],[7606,1060278],[7607,1060279],[7608,1060280],[7609,1060281],[7610,1060282],[7611,1060283],[7612,1060284],[7613,1060285],[7614,1060286],[7615,1060287],[7680,1060352],[7681,1060353],[7682,1060354],[7683,1060355],[7684,1060356],[7685,1060357],[7686,1060358],[7687,1060359],[7688,1060360],[7689,1060361],[7690,1060362],[7691,1060363],[7692,1060364],[7693,1060365],[7694,1060366],[7695,1060367],[7696,1060368],[7697,1060369],[7698,1060370],[7699,1060371],[7700,1060372],[7701,1060373],[7702,1060374],[7703,1060375],[7704,1060376],[7705,1060377],[7706,1060378],[7707,1060379],[7708,1060380],[7709,1060381],[7710,1060382],[7711,1060383],[7712,1060384],[7713,1060385],[7714,1060386],[7715,1060387],[7716,1060388],[7717,1060389],[7718,1060390],[7719,1060391],[7720,1060392],[7721,1060393],[7722,1060394],[7723,1060395],[7724,1060396],[7725,1060397],[7726,1060398],[7727,1060399],[7728,1060400],[7729,1060401],[7730,1060402],[7731,1060403],[7732,1060404],[7733,1060405],[7734,1060406],[7735,1060407],[7736,1060408],[7737,1060409],[7738,1060410],[7739,1060411],[7740,1060412],[7741,1060413],[7742,1060414],[7743,1060415],[7744,1060416],[7745,1060417],[7746,1060418],[7747,1060419],[7748,1060420],[7749,1060421],[7750,1060422],[7751,1060423],[7752,1060424],[7753,1060425],[7754,1060426],[7755,1060427],[7756,1060428],[7757,1060429],[7758,1060430],[7759,1060431],[7760,1060432],[7761,1060433],[7762,1060434],[7763,1060435],[7764,1060436],[7765,1060437],[7766,1060438],[7767,1060439],[7768,1060440],[7769,1060441],[7770,1060442],[7771,1060443],[7772,1060444],[7773,1060445],[7774,1060446],[7775,1060447],[7776,1060448],[7777,1060449],[7778,1060450],[7779,1060451],[7780,1060452],[7781,1060453],[7782,1060454],[7783,1060455],[7784,1060456],[7785,1060457],[7786,1060458],[7787,1060459],[7788,1060460],[7789,1060461],[7790,1060462],[7791,1060463],[7792,1060464],[7793,1060465],[7794,1060466],[7795,1060467],[7796,1060468],[7797,1060469],[7798,1060470],[7799,1060471],[7800,1060472],[7801,1060473],[7802,1060474],[7803,1060475],[7804,1060476],[7805,1060477],[7806,1060478],[7807,1060479],[7808,1060480],[7809,1060481],[7810,1060482],[7811,1060483],[7812,1060484],[7813,1060485],[7814,1060486],[7815,1060487],[7816,1060488],[7817,1060489],[7818,1060490],[7819,1060491],[7820,1060492],[7821,1060493],[7822,1060494],[7823,1060495],[7824,1060496],[7825,1060497],[7826,1060498],[7827,1060499],[7828,1060500],[7829,1060501],[7830,1060502],[7831,1060503],[7832,1060504],[7833,1060505],[7834,1060506],[7835,1060507],[7836,1060508],[7837,1060509],[7838,1060510],[7839,1060511],[7840,1060512],[7841,1060513],[7842,1060514],[7843,1060515],[7844,1060516],[7845,1060517],[7846,1060518],[7847,1060519],[7848,1060520],[7849,1060521],[7850,1060522],[7851,1060523],[7852,1060524],[7853,1060525],[7854,1060526],[7855,1060527],[7856,1060528],[7857,1060529],[7858,1060530],[7859,1060531],[7860,1060532],[7861,1060533],[7862,1060534],[7863,1060535],[7864,1060536],[7865,1060537],[7866,1060538],[7867,1060539],[7868,1060540],[7869,1060541],[7870,1060542],[7871,1060543],[7872,1060544],[7873,1060545],[7874,1060546],[7875,1060547],[7876,1060548],[7877,1060549],[7878,1060550],[7879,1060551],[7880,1060552],[7881,1060553],[7882,1060554],[7883,1060555],[7884,1060556],[7885,1060557],[7886,1060558],[7887,1060559],[7888,1060560],[7889,1060561],[7890,1060562],[7891,1060563],[7892,1060564],[7893,1060565],[7894,1060566],[7895,1060567],[7896,1060568],[7897,1060569],[7898,1060570],[7899,1060571],[7900,1060572],[7901,1060573],[7902,1060574],[7903,1060575],[7904,1060576],[7905,1060577],[7906,1060578],[7907,1060579],[7908,1060580],[7909,1060581],[7910,1060582],[7911,1060583],[7912,1060584],[7913,1060585],[7914,1060586],[7915,1060587],[7916,1060588],[7917,1060589],[7918,1060590],[7919,1060591],[7920,1060592],[7921,1060593],[7922,1060594],[7923,1060595],[7924,1060596],[7925,1060597],[7926,1060598],[7927,1060599],[7928,1060600],[7929,1060601],[7930,1060602],[7931,1060603],[7932,1060604],[7933,1060605],[7934,1060606],[7935,1060607],[7936,1060608],[7937,1060609],[7938,1060610],[7939,1060611],[7940,1060612],[7941,1060613],[7942,1060614],[7943,1060615],[7944,1060616],[7945,1060617],[7946,1060618],[7947,1060619],[7948,1060620],[7949,1060621],[7950,1060622],[7951,1060623],[7952,1060624],[7953,1060625],[7954,1060626],[7955,1060627],[7956,1060628],[7957,1060629],[7960,1060632],[7961,1060633],[7962,1060634],[7963,1060635],[7964,1060636],[7965,1060637],[7968,1060640],[7969,1060641],[7970,1060642],[7971,1060643],[7972,1060644],[7973,1060645],[7974,1060646],[7975,1060647],[7976,1060648],[7977,1060649],[7978,1060650],[7979,1060651],[7980,1060652],[7981,1060653],[7982,1060654],[7983,1060655],[7984,1060656],[7985,1060657],[7986,1060658],[7987,1060659],[7988,1060660],[7989,1060661],[7990,1060662],[7991,1060663],[7992,1060664],[7993,1060665],[7994,1060666],[7995,1060667],[7996,1060668],[7997,1060669],[7998,1060670],[7999,1060671],[8000,1060672],[8001,1060673],[8002,1060674],[8003,1060675],[8004,1060676],[8005,1060677],[8008,1060680],[8009,1060681],[8010,1060682],[8011,1060683],[8012,1060684],[8013,1060685],[8016,1060688],[8017,1060689],[8018,1060690],[8019,1060691],[8020,1060692],[8021,1060693],[8022,1060694],[8023,1060695],[8025,1060697],[8027,1060699],[8029,1060701],[8031,1060703],[8032,1060704],[8033,1060705],[8034,1060706],[8035,1060707],[8036,1060708],[8037,1060709],[8038,1060710],[8039,1060711],[8040,1060712],[8041,1060713],[8042,1060714],[8043,1060715],[8044,1060716],[8045,1060717],[8046,1060718],[8047,1060719],[8048,1060720],[8049,1060721],[8050,1060722],[8051,1060723],[8052,1060724],[8053,1060725],[8054,1060726],[8055,1060727],[8056,1060728],[8057,1060729],[8058,1060730],[8059,1060731],[8060,1060732],[8061,1060733],[8064,1060736],[8065,1060737],[8066,1060738],[8067,1060739],[8068,1060740],[8069,1060741],[8070,1060742],[8071,1060743],[8072,1060744],[8073,1060745],[8074,1060746],[8075,1060747],[8076,1060748],[8077,1060749],[8078,1060750],[8079,1060751],[8080,1060752],[8081,1060753],[8082,1060754],[8083,1060755],[8084,1060756],[8085,1060757],[8086,1060758],[8087,1060759],[8088,1060760],[8089,1060761],[8090,1060762],[8091,1060763],[8092,1060764],[8093,1060765],[8094,1060766],[8095,1060767],[8096,1060768],[8097,1060769],[8098,1060770],[8099,1060771],[8100,1060772],[8101,1060773],[8102,1060774],[8103,1060775],[8104,1060776],[8105,1060777],[8106,1060778],[8107,1060779],[8108,1060780],[8109,1060781],[8110,1060782],[8111,1060783],[8112,1060784],[8113,1060785],[8114,1060786],[8115,1060787],[8116,1060788],[8118,1060790],[8119,1060791],[8120,1060792],[8121,1060793],[8122,1060794],[8123,1060795],[8124,1060796],[8126,1060798],[8130,1060802],[8131,1060803],[8132,1060804],[8134,1060806],[8135,1060807],[8136,1060808],[8137,1060809],[8138,1060810],[8139,1060811],[8140,1060812],[8144,1060816],[8145,1060817],[8146,1060818],[8147,1060819],[8150,1060822],[8151,1060823],[8152,1060824],[8153,1060825],[8154,1060826],[8155,1060827],[8160,1060832],[8161,1060833],[8162,1060834],[8163,1060835],[8164,1060836],[8165,1060837],[8166,1060838],[8167,1060839],[8168,1060840],[8169,1060841],[8170,1060842],[8171,1060843],[8172,1060844],[8178,1060850],[8179,1060851],[8180,1060852],[8182,1060854],[8183,1060855],[8184,1060856],[8185,1060857],[8186,1060858],[8187,1060859],[8188,1060860],[8192,1060864],[8193,1060865],[8194,1060866],[8195,1060867],[8196,1060868],[8197,1060869],[8198,1060870],[8199,1060871],[8200,1060872],[8201,1060873],[8202,1060874],[8208,1060880],[8209,1060881],[8210,1060882],[8211,1060883],[8212,1060884],[8213,1060885],[8214,1060886],[8215,1060887],[8216,1060888],[8217,1060889],[8218,1060890],[8219,1060891],[8220,1060892],[8221,1060893],[8222,1060894],[8223,1060895],[8224,1060896],[8225,1060897],[8226,1060898],[8227,1060899],[8228,1060900],[8229,1060901],[8230,1060902],[8231,1060903],[8239,1060911],[8240,1060912],[8241,1060913],[8242,1060914],[8243,1060915],[8244,1060916],[8245,1060917],[8246,1060918],[8247,1060919],[8248,1060920],[8249,1060921],[8250,1060922],[8251,1060923],[8252,1060924],[8253,1060925],[8254,1060926],[8255,1060927],[8256,1060928],[8257,1060929],[8258,1060930],[8259,1060931],[8260,1060932],[8261,1060933],[8262,1060934],[8263,1060935],[8264,1060936],[8265,1060937],[8266,1060938],[8267,1060939],[8268,1060940],[8269,1060941],[8270,1060942],[8271,1060943],[8272,1060944],[8273,1060945],[8274,1060946],[8275,1060947],[8276,1060948],[8277,1060949],[8278,1060950],[8279,1060951],[8280,1060952],[8281,1060953],[8282,1060954],[8283,1060955],[8284,1060956],[8285,1060957],[8286,1060958],[8287,1060959],[8304,1060976],[8305,1060977],[8308,1060980],[8309,1060981],[8310,1060982],[8311,1060983],[8312,1060984],[8313,1060985],[8314,1060986],[8315,1060987],[8316,1060988],[8317,1060989],[8318,1060990],[8319,1060991],[8320,1060992],[8321,1060993],[8322,1060994],[8323,1060995],[8324,1060996],[8325,1060997],[8326,1060998],[8327,1060999],[8328,1061000],[8329,1061001],[8330,1061002],[8331,1061003],[8332,1061004],[8333,1061005],[8334,1061006],[8336,1061008],[8337,1061009],[8338,1061010],[8339,1061011],[8340,1061012],[8341,1061013],[8342,1061014],[8343,1061015],[8344,1061016],[8345,1061017],[8346,1061018],[8347,1061019],[8348,1061020],[8352,1061024],[8353,1061025],[8354,1061026],[8355,1061027],[8356,1061028],[8357,1061029],[8358,1061030],[8359,1061031],[8360,1061032],[8361,1061033],[8362,1061034],[8363,1061035],[8364,1061036],[8365,1061037],[8366,1061038],[8367,1061039],[8368,1061040],[8369,1061041],[8370,1061042],[8371,1061043],[8372,1061044],[8373,1061045],[8374,1061046],[8375,1061047],[8376,1061048],[8377,1061049],[8378,1061050],[8379,1061051],[8380,1061052],[8381,1061053],[8382,1061054],[8383,1061055],[8384,1061056],[8448,1061120],[8449,1061121],[8450,1061122],[8451,1061123],[8452,1061124],[8453,1061125],[8454,1061126],[8455,1061127],[8456,1061128],[8457,1061129],[8458,1061130],[8459,1061131],[8460,1061132],[8461,1061133],[8462,1061134],[8463,1061135],[8464,1061136],[8465,1061137],[8466,1061138],[8467,1061139],[8468,1061140],[8469,1061141],[8470,1061142],[8471,1061143],[8472,1061144],[8473,1061145],[8474,1061146],[8475,1061147],[8476,1061148],[8477,1061149],[8478,1061150],[8479,1061151],[8480,1061152],[8481,1061153],[8482,1061154],[8483,1061155],[8484,1061156],[8485,1061157],[8486,1061158],[8487,1061159],[8488,1061160],[8489,1061161],[8490,1061162],[8491,1061163],[8492,1061164],[8493,1061165],[8494,1061166],[8495,1061167],[8496,1061168],[8497,1061169],[8498,1061170],[8499,1061171],[8500,1061172],[8501,1061173],[8502,1061174],[8503,1061175],[8504,1061176],[8505,1061177],[8506,1061178],[8507,1061179],[8508,1061180],[8509,1061181],[8510,1061182],[8511,1061183],[8512,1061184],[8513,1061185],[8514,1061186],[8515,1061187],[8516,1061188],[8517,1061189],[8518,1061190],[8519,1061191],[8520,1061192],[8521,1061193],[8522,1061194],[8523,1061195],[8524,1061196],[8525,1061197],[8526,1061198],[8527,1061199],[8579,1061251],[8580,1061252],[8592,1061264],[8593,1061265],[8594,1061266],[8595,1061267],[8596,1061268],[8597,1061269],[8598,1061270],[8599,1061271],[8600,1061272],[8601,1061273],[8602,1061274],[8603,1061275],[8604,1061276],[8605,1061277],[8606,1061278],[8607,1061279],[8608,1061280],[8609,1061281],[8610,1061282],[8611,1061283],[8612,1061284],[8613,1061285],[8614,1061286],[8615,1061287],[8616,1061288],[8617,1061289],[8618,1061290],[8619,1061291],[8620,1061292],[8621,1061293],[8622,1061294],[8623,1061295],[8624,1061296],[8625,1061297],[8626,1061298],[8627,1061299],[8628,1061300],[8629,1061301],[8630,1061302],[8631,1061303],[8632,1061304],[8633,1061305],[8634,1061306],[8635,1061307],[8636,1061308],[8637,1061309],[8638,1061310],[8639,1061311],[8640,1061312],[8641,1061313],[8642,1061314],[8643,1061315],[8644,1061316],[8645,1061317],[8646,1061318],[8647,1061319],[8648,1061320],[8649,1061321],[8650,1061322],[8651,1061323],[8652,1061324],[8653,1061325],[8654,1061326],[8655,1061327],[8656,1061328],[8657,1061329],[8658,1061330],[8659,1061331],[8660,1061332],[8661,1061333],[8662,1061334],[8663,1061335],[8664,1061336],[8665,1061337],[8666,1061338],[8667,1061339],[8668,1061340],[8669,1061341],[8670,1061342],[8671,1061343],[8672,1061344],[8673,1061345],[8674,1061346],[8675,1061347],[8676,1061348],[8677,1061349],[8678,1061350],[8679,1061351],[8680,1061352],[8681,1061353],[8682,1061354],[8683,1061355],[8684,1061356],[8685,1061357],[8686,1061358],[8687,1061359],[8688,1061360],[8689,1061361],[8690,1061362],[8691,1061363],[8692,1061364],[8693,1061365],[8694,1061366],[8695,1061367],[8696,1061368],[8697,1061369],[8698,1061370],[8699,1061371],[8700,1061372],[8701,1061373],[8702,1061374],[8703,1061375],[8704,1061376],[8705,1061377],[8706,1061378],[8707,1061379],[8708,1061380],[8709,1061381],[8710,1061382],[8711,1061383],[8712,1061384],[8713,1061385],[8714,1061386],[8715,1061387],[8716,1061388],[8717,1061389],[8718,1061390],[8719,1061391],[8720,1061392],[8721,1061393],[8722,1061394],[8723,1061395],[8724,1061396],[8725,1061397],[8726,1061398],[8727,1061399],[8728,1061400],[8729,1061401],[8730,1061402],[8731,1061403],[8732,1061404],[8733,1061405],[8734,1061406],[8735,1061407],[8736,1061408],[8737,1061409],[8738,1061410],[8739,1061411],[8740,1061412],[8741,1061413],[8742,1061414],[8743,1061415],[8744,1061416],[8745,1061417],[8746,1061418],[8747,1061419],[8748,1061420],[8749,1061421],[8750,1061422],[8751,1061423],[8752,1061424],[8753,1061425],[8754,1061426],[8755,1061427],[8756,1061428],[8757,1061429],[8758,1061430],[8759,1061431],[8760,1061432],[8761,1061433],[8762,1061434],[8763,1061435],[8764,1061436],[8765,1061437],[8766,1061438],[8767,1061439],[8768,1061440],[8769,1061441],[8770,1061442],[8771,1061443],[8772,1061444],[8773,1061445],[8774,1061446],[8775,1061447],[8776,1061448],[8777,1061449],[8778,1061450],[8779,1061451],[8780,1061452],[8781,1061453],[8782,1061454],[8783,1061455],[8784,1061456],[8785,1061457],[8786,1061458],[8787,1061459],[8788,1061460],[8789,1061461],[8790,1061462],[8791,1061463],[8792,1061464],[8793,1061465],[8794,1061466],[8795,1061467],[8796,1061468],[8797,1061469],[8798,1061470],[8799,1061471],[8800,1061472],[8801,1061473],[8802,1061474],[8803,1061475],[8804,1061476],[8805,1061477],[8806,1061478],[8807,1061479],[8808,1061480],[8809,1061481],[8810,1061482],[8811,1061483],[8812,1061484],[8813,1061485],[8814,1061486],[8815,1061487],[8816,1061488],[8817,1061489],[8818,1061490],[8819,1061491],[8820,1061492],[8821,1061493],[8822,1061494],[8823,1061495],[8824,1061496],[8825,1061497],[8826,1061498],[8827,1061499],[8828,1061500],[8829,1061501],[8830,1061502],[8831,1061503],[8832,1061504],[8833,1061505],[8834,1061506],[8835,1061507],[8836,1061508],[8837,1061509],[8838,1061510],[8839,1061511],[8840,1061512],[8841,1061513],[8842,1061514],[8843,1061515],[8844,1061516],[8845,1061517],[8846,1061518],[8847,1061519],[8848,1061520],[8849,1061521],[8850,1061522],[8851,1061523],[8852,1061524],[8853,1061525],[8854,1061526],[8855,1061527],[8856,1061528],[8857,1061529],[8858,1061530],[8859,1061531],[8860,1061532],[8861,1061533],[8862,1061534],[8863,1061535],[8864,1061536],[8865,1061537],[8866,1061538],[8867,1061539],[8868,1061540],[8869,1061541],[8870,1061542],[8871,1061543],[8872,1061544],[8873,1061545],[8874,1061546],[8875,1061547],[8876,1061548],[8877,1061549],[8878,1061550],[8879,1061551],[8880,1061552],[8881,1061553],[8882,1061554],[8883,1061555],[8884,1061556],[8885,1061557],[8886,1061558],[8887,1061559],[8888,1061560],[8889,1061561],[8890,1061562],[8891,1061563],[8892,1061564],[8893,1061565],[8894,1061566],[8895,1061567],[8896,1061568],[8897,1061569],[8898,1061570],[8899,1061571],[8900,1061572],[8901,1061573],[8902,1061574],[8903,1061575],[8904,1061576],[8905,1061577],[8906,1061578],[8907,1061579],[8908,1061580],[8909,1061581],[8910,1061582],[8911,1061583],[8912,1061584],[8913,1061585],[8914,1061586],[8915,1061587],[8916,1061588],[8917,1061589],[8918,1061590],[8919,1061591],[8920,1061592],[8921,1061593],[8922,1061594],[8923,1061595],[8924,1061596],[8925,1061597],[8926,1061598],[8927,1061599],[8928,1061600],[8929,1061601],[8930,1061602],[8931,1061603],[8932,1061604],[8933,1061605],[8934,1061606],[8935,1061607],[8936,1061608],[8937,1061609],[8938,1061610],[8939,1061611],[8940,1061612],[8941,1061613],[8942,1061614],[8943,1061615],[8944,1061616],[8945,1061617],[8946,1061618],[8947,1061619],[8948,1061620],[8949,1061621],[8950,1061622],[8951,1061623],[8952,1061624],[8953,1061625],[8954,1061626],[8955,1061627],[8956,1061628],[8957,1061629],[8958,1061630],[8959,1061631],[10176,1062848],[10177,1062849],[10178,1062850],[10179,1062851],[10180,1062852],[10181,1062853],[10182,1062854],[10183,1062855],[10184,1062856],[10185,1062857],[10186,1062858],[10187,1062859],[10188,1062860],[10189,1062861],[10190,1062862],[10191,1062863],[10192,1062864],[10193,1062865],[10194,1062866],[10195,1062867],[10196,1062868],[10197,1062869],[10198,1062870],[10199,1062871],[10200,1062872],[10201,1062873],[10202,1062874],[10203,1062875],[10204,1062876],[10205,1062877],[10206,1062878],[10207,1062879],[10208,1062880],[10209,1062881],[10210,1062882],[10211,1062883],[10212,1062884],[10213,1062885],[10214,1062886],[10215,1062887],[10216,1062888],[10217,1062889],[10218,1062890],[10219,1062891],[10220,1062892],[10221,1062893],[10222,1062894],[10223,1062895],[10624,1063296],[10625,1063297],[10626,1063298],[10627,1063299],[10628,1063300],[10629,1063301],[10630,1063302],[10631,1063303],[10632,1063304],[10633,1063305],[10634,1063306],[10635,1063307],[10636,1063308],[10637,1063309],[10638,1063310],[10639,1063311],[10640,1063312],[10641,1063313],[10642,1063314],[10643,1063315],[10644,1063316],[10645,1063317],[10646,1063318],[10647,1063319],[10648,1063320],[10649,1063321],[10650,1063322],[10651,1063323],[10652,1063324],[10653,1063325],[10654,1063326],[10655,1063327],[10656,1063328],[10657,1063329],[10658,1063330],[10659,1063331],[10660,1063332],[10661,1063333],[10662,1063334],[10663,1063335],[10664,1063336],[10665,1063337],[10666,1063338],[10667,1063339],[10668,1063340],[10669,1063341],[10670,1063342],[10671,1063343],[10672,1063344],[10673,1063345],[10674,1063346],[10675,1063347],[10676,1063348],[10677,1063349],[10678,1063350],[10679,1063351],[10680,1063352],[10681,1063353],[10682,1063354],[10683,1063355],[10684,1063356],[10685,1063357],[10686,1063358],[10687,1063359],[10688,1063360],[10689,1063361],[10690,1063362],[10691,1063363],[10692,1063364],[10693,1063365],[10694,1063366],[10695,1063367],[10696,1063368],[10697,1063369],[10698,1063370],[10699,1063371],[10700,1063372],[10701,1063373],[10702,1063374],[10703,1063375],[10704,1063376],[10705,1063377],[10706,1063378],[10707,1063379],[10708,1063380],[10709,1063381],[10710,1063382],[10711,1063383],[10712,1063384],[10713,1063385],[10714,1063386],[10715,1063387],[10716,1063388],[10717,1063389],[10718,1063390],[10719,1063391],[10720,1063392],[10721,1063393],[10722,1063394],[10723,1063395],[10724,1063396],[10725,1063397],[10726,1063398],[10727,1063399],[10728,1063400],[10729,1063401],[10730,1063402],[10731,1063403],[10732,1063404],[10733,1063405],[10734,1063406],[10735,1063407],[10736,1063408],[10737,1063409],[10738,1063410],[10739,1063411],[10740,1063412],[10741,1063413],[10742,1063414],[10743,1063415],[10744,1063416],[10745,1063417],[10746,1063418],[10747,1063419],[10748,1063420],[10749,1063421],[10750,1063422],[10751,1063423],[10752,1063424],[10753,1063425],[10754,1063426],[10755,1063427],[10756,1063428],[10757,1063429],[10758,1063430],[10759,1063431],[10760,1063432],[10761,1063433],[10762,1063434],[10763,1063435],[10764,1063436],[10765,1063437],[10766,1063438],[10767,1063439],[10768,1063440],[10769,1063441],[10770,1063442],[10771,1063443],[10772,1063444],[10773,1063445],[10774,1063446],[10775,1063447],[10776,1063448],[10777,1063449],[10778,1063450],[10779,1063451],[10780,1063452],[10781,1063453],[10782,1063454],[10783,1063455],[10784,1063456],[10785,1063457],[10786,1063458],[10787,1063459],[10788,1063460],[10789,1063461],[10790,1063462],[10791,1063463],[10792,1063464],[10793,1063465],[10794,1063466],[10795,1063467],[10796,1063468],[10797,1063469],[10798,1063470],[10799,1063471],[10800,1063472],[10801,1063473],[10802,1063474],[10803,1063475],[10804,1063476],[10805,1063477],[10806,1063478],[10807,1063479],[10808,1063480],[10809,1063481],[10810,1063482],[10811,1063483],[10812,1063484],[10813,1063485],[10814,1063486],[10815,1063487],[10816,1063488],[10817,1063489],[10818,1063490],[10819,1063491],[10820,1063492],[10821,1063493],[10822,1063494],[10823,1063495],[10824,1063496],[10825,1063497],[10826,1063498],[10827,1063499],[10828,1063500],[10829,1063501],[10830,1063502],[10831,1063503],[10832,1063504],[10833,1063505],[10834,1063506],[10835,1063507],[10836,1063508],[10837,1063509],[10838,1063510],[10839,1063511],[10840,1063512],[10841,1063513],[10842,1063514],[10843,1063515],[10844,1063516],[10845,1063517],[10846,1063518],[10847,1063519],[10848,1063520],[10849,1063521],[10850,1063522],[10851,1063523],[10852,1063524],[10853,1063525],[10854,1063526],[10855,1063527],[10856,1063528],[10857,1063529],[10858,1063530],[10859,1063531],[10860,1063532],[10861,1063533],[10862,1063534],[10863,1063535],[10864,1063536],[10865,1063537],[10866,1063538],[10867,1063539],[10868,1063540],[10869,1063541],[10870,1063542],[10871,1063543],[10872,1063544],[10873,1063545],[10874,1063546],[10875,1063547],[10876,1063548],[10877,1063549],[10878,1063550],[10879,1063551],[10880,1063552],[10881,1063553],[10882,1063554],[10883,1063555],[10884,1063556],[10885,1063557],[10886,1063558],[10887,1063559],[10888,1063560],[10889,1063561],[10890,1063562],[10891,1063563],[10892,1063564],[10893,1063565],[10894,1063566],[10895,1063567],[10896,1063568],[10897,1063569],[10898,1063570],[10899,1063571],[10900,1063572],[10901,1063573],[10902,1063574],[10903,1063575],[10904,1063576],[10905,1063577],[10906,1063578],[10907,1063579],[10908,1063580],[10909,1063581],[10910,1063582],[10911,1063583],[10912,1063584],[10913,1063585],[10914,1063586],[10915,1063587],[10916,1063588],[10917,1063589],[10918,1063590],[10919,1063591],[10920,1063592],[10921,1063593],[10922,1063594],[10923,1063595],[10924,1063596],[10925,1063597],[10926,1063598],[10927,1063599],[10928,1063600],[10929,1063601],[10930,1063602],[10931,1063603],[10932,1063604],[10933,1063605],[10934,1063606],[10935,1063607],[10936,1063608],[10937,1063609],[10938,1063610],[10939,1063611],[10940,1063612],[10941,1063613],[10942,1063614],[10943,1063615],[10944,1063616],[10945,1063617],[10946,1063618],[10947,1063619],[10948,1063620],[10949,1063621],[10950,1063622],[10951,1063623],[10952,1063624],[10953,1063625],[10954,1063626],[10955,1063627],[10956,1063628],[10957,1063629],[10958,1063630],[10959,1063631],[10960,1063632],[10961,1063633],[10962,1063634],[10963,1063635],[10964,1063636],[10965,1063637],[10966,1063638],[10967,1063639],[10968,1063640],[10969,1063641],[10970,1063642],[10971,1063643],[10972,1063644],[10973,1063645],[10974,1063646],[10975,1063647],[10976,1063648],[10977,1063649],[10978,1063650],[10979,1063651],[10980,1063652],[10981,1063653],[10982,1063654],[10983,1063655],[10984,1063656],[10985,1063657],[10986,1063658],[10987,1063659],[10988,1063660],[10989,1063661],[10990,1063662],[10991,1063663],[10992,1063664],[10993,1063665],[10994,1063666],[10995,1063667],[10996,1063668],[10997,1063669],[10998,1063670],[10999,1063671],[11000,1063672],[11001,1063673],[11002,1063674],[11003,1063675],[11004,1063676],[11005,1063677],[11006,1063678],[11007,1063679],[11360,1064032],[11361,1064033],[11362,1064034],[11363,1064035],[11364,1064036],[11365,1064037],[11366,1064038],[11367,1064039],[11368,1064040],[11369,1064041],[11370,1064042],[11371,1064043],[11372,1064044],[11373,1064045],[11374,1064046],[11375,1064047],[11376,1064048],[11377,1064049],[11378,1064050],[11379,1064051],[11380,1064052],[11381,1064053],[11382,1064054],[11383,1064055],[11384,1064056],[11385,1064057],[11386,1064058],[11387,1064059],[11388,1064060],[11389,1064061],[11390,1064062],[11391,1064063],[42786,1095458],[42787,1095459],[42788,1095460],[42789,1095461],[42790,1095462],[42791,1095463],[42792,1095464],[42793,1095465],[42794,1095466],[42795,1095467],[42796,1095468],[42797,1095469],[42798,1095470],[42799,1095471],[42800,1095472],[42801,1095473],[42802,1095474],[42803,1095475],[42804,1095476],[42805,1095477],[42806,1095478],[42807,1095479],[42808,1095480],[42809,1095481],[42810,1095482],[42811,1095483],[42812,1095484],[42813,1095485],[42814,1095486],[42815,1095487],[42816,1095488],[42817,1095489],[42818,1095490],[42819,1095491],[42820,1095492],[42821,1095493],[42822,1095494],[42823,1095495],[42824,1095496],[42825,1095497],[42826,1095498],[42827,1095499],[42828,1095500],[42829,1095501],[42830,1095502],[42831,1095503],[42832,1095504],[42833,1095505],[42834,1095506],[42835,1095507],[42836,1095508],[42837,1095509],[42838,1095510],[42839,1095511],[42840,1095512],[42841,1095513],[42842,1095514],[42843,1095515],[42844,1095516],[42845,1095517],[42846,1095518],[42847,1095519],[42848,1095520],[42849,1095521],[42850,1095522],[42851,1095523],[42852,1095524],[42853,1095525],[42854,1095526],[42855,1095527],[42856,1095528],[42857,1095529],[42858,1095530],[42859,1095531],[42860,1095532],[42861,1095533],[42862,1095534],[42863,1095535],[42864,1095536],[42865,1095537],[42866,1095538],[42867,1095539],[42868,1095540],[42869,1095541],[42870,1095542],[42871,1095543],[42872,1095544],[42873,1095545],[42874,1095546],[42875,1095547],[42876,1095548],[42877,1095549],[42878,1095550],[42879,1095551],[42880,1095552],[42881,1095553],[42882,1095554],[42883,1095555],[42884,1095556],[42885,1095557],[42886,1095558],[42887,1095559],[42891,1095563],[42892,1095564],[42893,1095565],[42894,1095566],[42895,1095567],[42896,1095568],[42897,1095569],[42898,1095570],[42899,1095571],[42900,1095572],[42901,1095573],[42902,1095574],[42903,1095575],[42904,1095576],[42905,1095577],[42906,1095578],[42907,1095579],[42908,1095580],[42909,1095581],[42910,1095582],[42911,1095583],[42912,1095584],[42913,1095585],[42914,1095586],[42915,1095587],[42916,1095588],[42917,1095589],[42918,1095590],[42919,1095591],[42920,1095592],[42921,1095593],[42922,1095594],[42923,1095595],[42924,1095596],[42925,1095597],[42926,1095598],[42927,1095599],[42928,1095600],[42929,1095601],[42930,1095602],[42931,1095603],[42932,1095604],[42933,1095605],[42934,1095606],[42935,1095607],[42936,1095608],[42937,1095609],[42938,1095610],[42939,1095611],[42940,1095612],[42941,1095613],[42942,1095614],[42943,1095615],[42944,1095616],[42945,1095617],[42946,1095618],[42947,1095619],[42948,1095620],[42949,1095621],[42950,1095622],[42951,1095623],[42952,1095624],[42953,1095625],[42954,1095626],[42960,1095632],[42961,1095633],[42963,1095635],[42965,1095637],[42966,1095638],[42967,1095639],[42968,1095640],[42969,1095641],[42994,1095666],[42995,1095667],[42996,1095668],[42997,1095669],[42998,1095670],[42999,1095671],[43000,1095672],[43001,1095673],[43002,1095674],[43003,1095675],[43004,1095676],[43005,1095677],[43006,1095678],[43007,1095679],[43824,1096496],[43825,1096497],[43826,1096498],[43827,1096499],[43828,1096500],[43829,1096501],[43830,1096502],[43831,1096503],[43832,1096504],[43833,1096505],[43834,1096506],[43835,1096507],[43836,1096508],[43837,1096509],[43838,1096510],[43839,1096511],[43840,1096512],[43841,1096513],[43842,1096514],[43843,1096515],[43844,1096516],[43845,1096517],[43846,1096518],[43847,1096519],[43848,1096520],[43849,1096521],[43850,1096522],[43851,1096523],[43852,1096524],[43853,1096525],[43854,1096526],[43855,1096527],[43856,1096528],[43857,1096529],[43858,1096530],[43859,1096531],[43860,1096532],[43861,1096533],[43862,1096534],[43863,1096535],[43864,1096536],[43865,1096537],[43866,1096538],[43868,1096540],[43869,1096541],[43870,1096542],[43871,1096543],[43872,1096544],[43873,1096545],[43874,1096546],[43875,1096547],[43876,1096548],[43877,1096549],[43878,1096550],[43879,1096551],[43880,1096552],[43881,1096553],[64256,1107456],[64257,1107457],[64258,1107458],[64259,1107459],[64260,1107460],[64261,1107461],[64262,1107462],[65284,1108484],[65313,1108513],[65314,1108514],[65315,1108515],[65316,1108516],[65317,1108517],[65318,1108518],[65319,1108519],[65320,1108520],[65321,1108521],[65322,1108522],[65323,1108523],[65324,1108524],[65325,1108525],[65326,1108526],[65327,1108527],[65328,1108528],[65329,1108529],[65330,1108530],[65331,1108531],[65332,1108532],[65333,1108533],[65334,1108534],[65335,1108535],[65336,1108536],[65337,1108537],[65338,1108538],[65345,1108545],[65346,1108546],[65347,1108547],[65348,1108548],[65349,1108549],[65350,1108550],[65351,1108551],[65352,1108552],[65353,1108553],[65354,1108554],[65355,1108555],[65356,1108556],[65357,1108557],[65358,1108558],[65359,1108559],[65360,1108560],[65361,1108561],[65362,1108562],[65363,1108563],[65364,1108564],[65365,1108565],[65366,1108566],[65367,1108567],[65368,1108568],[65369,1108569],[65370,1108570],[67456,1106944],[67457,1106945],[67458,1106946],[67459,1106947],[67460,1106948],[67461,1106949],[67463,1106951],[67464,1106952],[67465,1106953],[67466,1106954],[67467,1106955],[67468,1106956],[67469,1106957],[67470,1106958],[67471,1106959],[67472,1106960],[67473,1106961],[67474,1106962],[67475,1106963],[67476,1106964],[67477,1106965],[67478,1106966],[67479,1106967],[67480,1106968],[67481,1106969],[67482,1106970],[67483,1106971],[67484,1106972],[67485,1106973],[67486,1106974],[67487,1106975],[67488,1106976],[67489,1106977],[67490,1106978],[67491,1106979],[67492,1106980],[67493,1106981],[67494,1106982],[67495,1106983],[67496,1106984],[67497,1106985],[67498,1106986],[67499,1106987],[67500,1106988],[67501,1106989],[67502,1106990],[67503,1106991],[67504,1106992],[67506,1106994],[67507,1106995],[67508,1106996],[67509,1106997],[67510,1106998],[67511,1106999],[67512,1107000],[67513,1107001],[67514,1107002],[119808,1105920],[119809,1105921],[119810,1105922],[119811,1105923],[119812,1105924],[119813,1105925],[119814,1105926],[119815,1105927],[119816,1105928],[119817,1105929],[119818,1105930],[119819,1105931],[119820,1105932],[119821,1105933],[119822,1105934],[119823,1105935],[119824,1105936],[119825,1105937],[119826,1105938],[119827,1105939],[119828,1105940],[119829,1105941],[119830,1105942],[119831,1105943],[119832,1105944],[119833,1105945],[119834,1105946],[119835,1105947],[119836,1105948],[119837,1105949],[119838,1105950],[119839,1105951],[119840,1105952],[119841,1105953],[119842,1105954],[119843,1105955],[119844,1105956],[119845,1105957],[119846,1105958],[119847,1105959],[119848,1105960],[119849,1105961],[119850,1105962],[119851,1105963],[119852,1105964],[119853,1105965],[119854,1105966],[119855,1105967],[119856,1105968],[119857,1105969],[119858,1105970],[119859,1105971],[120120,1106232],[120121,1106233],[120123,1106235],[120124,1106236],[120125,1106237],[120126,1106238],[120128,1106240],[120129,1106241],[120130,1106242],[120131,1106243],[120132,1106244],[120134,1106246],[120138,1106250],[120139,1106251],[120140,1106252],[120141,1106253],[120142,1106254],[120143,1106255],[120144,1106256],[120146,1106258],[120147,1106259],[120148,1106260],[120149,1106261],[120150,1106262],[120151,1106263],[120152,1106264],[120153,1106265],[120154,1106266],[120155,1106267],[120156,1106268],[120157,1106269],[120158,1106270],[120159,1106271],[120160,1106272],[120161,1106273],[120162,1106274],[120163,1106275],[120164,1106276],[120165,1106277],[120166,1106278],[120167,1106279],[120168,1106280],[120169,1106281],[120170,1106282],[120171,1106283],[120488,1106600],[120489,1106601],[120490,1106602],[120491,1106603],[120492,1106604],[120493,1106605],[120494,1106606],[120495,1106607],[120496,1106608],[120497,1106609],[120498,1106610],[120499,1106611],[120500,1106612],[120501,1106613],[120502,1106614],[120503,1106615],[120504,1106616],[120505,1106617],[120506,1106618],[120507,1106619],[120508,1106620],[120509,1106621],[120510,1106622],[120511,1106623],[120512,1106624],[120513,1106625],[120514,1106626],[120515,1106627],[120516,1106628],[120517,1106629],[120518,1106630],[120519,1106631],[120520,1106632],[120521,1106633],[120522,1106634],[120523,1106635],[120524,1106636],[120525,1106637],[120526,1106638],[120527,1106639],[120528,1106640],[120529,1106641],[120530,1106642],[120531,1106643],[120532,1106644],[120533,1106645],[120534,1106646],[120535,1106647],[120536,1106648],[120537,1106649],[120538,1106650],[120539,1106651],[120540,1106652],[120541,1106653],[120542,1106654],[120543,1106655],[120544,1106656],[120545,1106657],[120778,1106890],[120779,1106891],[120782,1106894],[120783,1106895],[120784,1106896],[120785,1106897],[120786,1106898],[120787,1106899],[120788,1106900],[120789,1106901],[120790,1106902],[120791,1106903],[120792,1106904],[120793,1106905],[120794,1106906],[120795,1106907],[120796,1106908],[120797,1106909],[120798,1106910],[120799,1106911],[120800,1106912],[120801,1106913],[122624,1107200],[122625,1107201],[122626,1107202],[122627,1107203],[122628,1107204],[122629,1107205],[122630,1107206],[122631,1107207],[122632,1107208],[122633,1107209],[122634,1107210],[122635,1107211],[122636,1107212],[122637,1107213],[122638,1107214],[122639,1107215],[122640,1107216],[122641,1107217],[122642,1107218],[122643,1107219],[122644,1107220],[122645,1107221],[122646,1107222],[122647,1107223],[122648,1107224],[122649,1107225],[122650,1107226],[122651,1107227],[122652,1107228],[122653,1107229],[122654,1107230],[122661,1107237],[122662,1107238],[122663,1107239],[122664,1107240],[122665,1107241],[122666,1107242]]);

  function appendHtmlLiteral(builder, literal, start, missing) {
    let index=start;
    builder.append('"',[index++]);
    for (let i=0; i<literal.tokens.length; i++) {
      const token=literal.tokens[i];
      let count=stringToCodepoints(token.text).length;
      let name=HTML_CARTOUCHE_SEQUENCE_PREFERRED.get(token.value);
      // Match decoded two-scalar sequences before encoding individual scalars.
      // Do not turn ordinary ASCII fj into an explicit ligature.
      const next=literal.tokens[i+1];
      if (!name && next) {
        const pair=token.value+next.value;
        if (pair !== 'fj' && HTML_CARTOUCHE_SEQUENCE_PREFERRED.has(pair)) {
          name=HTML_CARTOUCHE_SEQUENCE_PREFERRED.get(pair);
          count+=stringToCodepoints(next.text).length;
          i++;
        }
      }
      const indices=Array.from({length:count},(_,i)=>index+i);
      builder.append(name || literalHtmlRenderText(token.value,missing),indices);
      index+=count;
    }
    builder.append('"',[index++]);
    return index;
  }
  function emitHtmlQuotedLiteral(seg,elements,{fontPx,sourceSegmentIndex,sourceBaseStart=0,sourceKind='quote'}) {
    const source=String(seg.openQuote || '"')+seg.value+String(seg.closeQuote || '"');
    const literal=readMixedLiteral(source);
    if (!literal || literal.end!==source.length) return false;
    // Preserve the established special handling of quoted UCSUR cartouches.
    if (containsRecognizedCspUnicodeInput(literal.value)) return false;
    if (!literal.value.length) return true;
    const canonical=stringToCodepoints(literal.head);
    const builder=createMappedRenderBuilder(canonical.length), missing=new Set();
    appendHtmlLiteral(builder,readMixedLiteral(literal.head),0,missing);
    const data=builder.finish();
    __bridgeMakeRunElementFromCodepoints(elements,data.renderCps,{
      fontPx,fontFamily:FONT_FAMILY_TEXT,fontRole:'word',elementKind:'html-quoted-literal',bypassRenderAdapter:true,
      sourceText:String(seg.value),sourceStart:sourceBaseStart,sourceEnd:sourceBaseStart+String(seg.value).length,sourceKind,sourceSegmentIndex
    });
    const el=elements[elements.length-1];
    el.cps=canonical.slice();el.canonicalCps=canonical.slice();el.canonicalToRenderSpans=data.canonicalToRenderSpans;
    el.isQuoted=true;el.htmlQuotedLiteralsApplied=true;el.literalText=literal.value;
    el.quoteOpenChar=seg.openQuote;el.quoteCloseChar=seg.closeQuote;
    el.audioText=literal.value;el.htmlReferenceUnsupportedCodepoints=[...missing];el.literalSections=[literal.value];
    return true;
  }
  // In te/to mode keep legacy TP interpretation for ordinary words. A token
  // containing a reference or a directly entered supported non-ASCII symbol
  // is a literal lexical unit, e.g. m&Omega; or μmol/L. Do not decode twice.
  function emitInterpretedHtmlQuote(seg,elements,{fontPx,parser,mixedStyle,sourceSegmentIndex}) {
    if (parser.htmlQuotedLiterals !== true) return false;
    const source=String(seg.value ?? '');
    const isLiteralToken = text => /&(?:[A-Za-z][A-Za-z0-9]*|#[xX]?[0-9A-Fa-f]+);/.test(text) ||
      Array.from(text).some(ch=>ch.codePointAt(0)>127 && HTML_CARTOUCHE_PREFERRED.has(ch.codePointAt(0))) ||
      Array.from(HTML_CARTOUCHE_SEQUENCE_PREFERRED.keys()).some(pair=>pair !== 'fj' && text.includes(pair));
    const hits=Array.from(source.matchAll(/\S+/gu)).filter(m=>isLiteralToken(m[0]));
    if (!hits.length) return false;
    const start=elements.length;
    const parseOrdinary=(text,offset)=>{
      const opts={fontPx,parser,mixedStyle,sourceBaseStart:offset,sourceKind:'interpretedQuote',sourceSegmentIndex};
      if (parser.mode==='sitelen-seli-kiwen') parseSskTextSegmentToElements(text,elements,opts);
      else if (isSitelenPonaAsciiExtendedMode(parser)) parseSitelenPonaAsciiExtendedTextSegmentToElements(text,elements,opts);
      else if (isStandardSitelenPonaAsciiCoreMode(parser)) parseStandardSitelenPonaAsciiCoreTextSegmentToElements(text,elements,opts);
      else __bridgeParseTextSegmentToElements(text,elements,opts);
    };
    parseOrdinary('te',0);
    let pos=0;
    for (const hit of hits) {
      if (hit.index>pos) parseOrdinary(source.slice(pos,hit.index),pos);
      if (!emitHtmlQuotedLiteral({...seg,value:hit[0]},elements,{fontPx,sourceSegmentIndex,sourceBaseStart:hit.index,sourceKind:'interpretedQuote'})) {
        elements.splice(start);return false;
      }
      pos=hit.index+hit[0].length;
    }
    if (pos<source.length) parseOrdinary(source.slice(pos),pos);
    parseOrdinary('to',source.length);
    for (let i=start;i<elements.length;i++) if (elements[i].type!=='gap') {
      elements[i].interpretedQuote=true;elements[i].quoteOpenChar=seg.openQuote;elements[i].quoteCloseChar=seg.closeQuote;
    }
    return true;
  }
  function mixedGenericHtmlRenderData(source) {
    const cart=readMixedCartouche(source);
    if (!cart || cart.end!==source.length) return null;
    const canonical='['+cart.sections.map(x=>x.kind==='literal'?x.head:x.text).join('')+']';
    const canonicalCps=stringToCodepoints(canonical), builder=createMappedRenderBuilder(canonicalCps.length), missing=new Set();
    let index=0;
    builder.append('[',[index++]);
    for (const section of cart.sections) {
      if (section.kind==='literal') index=appendHtmlLiteral(builder,readMixedLiteral(section.head),index,missing);
      else for(const ch of section.text) builder.append(ch,[index++]);
    }
    builder.append(']',[index]);
    return {...builder.finish(),canonicalCps,missingHtml:[...missing],literalSections:cart.sections.filter(x=>x.kind==='literal').map(x=>x.value)};
  }
  function mixedGenericScientificRenderData(source) {
    const cart = readMixedCartouche(source);
    if (!cart || cart.end !== source.length) return null;
    const canonicalCps = stringToCodepoints(source);
    const builder = createMappedRenderBuilder(canonicalCps.length);
    let index = 0;
    builder.append('[', [index++]);
    for (const section of cart.sections) {
      for (const ch of section.text) {
        const cp = ch.codePointAt(0);
        const text = section.kind === 'pona' && (cp === 0x2153 || cp === 0x2154)
          ? mixedScaleControlText(cp, true) : ch;
        builder.append(text, [index++]);
      }
    }
    builder.append(']', [index++]);
    return { ...builder.finish(), canonicalCps };
  }

  function emitMixedCartoucheSegment(seg,elements,{fontPx,parser={},mixedStyle='short',sourceSegmentIndex=null}) {
    const source = String(seg.value);
    const opts = {...parser, mixedStyle, numericMode:parser.numericMode || (parser.mode === 'traditional' ? 'traditional' : 'uniform'),
      abbreviateNumericCartouches:getAbbreviateNumericCartouches(),
      relaxedNanpaLinjanParsing:getRelaxedNanpaLinjanParsing(), relaxedNanpaLinjanRendering:getRelaxedNanpaLinjanRendering()};
    const parsed = NanpaParser.parseNumber(source,opts);
    const useHtmlReferences = parser.htmlCartoucheReferences === true;
    const useScientificAliases = !useHtmlReferences && parser.scientificCartoucheAliases === true;
    let data = null;
    if (parsed?.isLiteralHead || parsed?.isLiteralTail) data=mixedNumberRenderData(parsed,__bridgeMixedNumericDisplay(parsed.numericBodyCodepoints),useScientificAliases,useHtmlReferences);
    if (!data && seg.kind === 'literalNumber') return false;
    const genericData = !data ? (useHtmlReferences ? mixedGenericHtmlRenderData(source) : useScientificAliases ? mixedGenericScientificRenderData(source) : null) : null;
    const originalRenderCps = data?.renderCps || genericData?.renderCps || stringToCodepoints(source);
    // Remap the ENTIRE cartouche, not just Greek letters: mixing a Latin
    // run with private-use letters can still trigger script itemization.
    // This is a per-font capability; never apply to V3 or unrelated fonts.
    const unsupportedAliases = useScientificAliases
      ? [...new Set(originalRenderCps.filter(cp => !SCIENTIFIC_CARTOUCHE_ALIAS_V1.has(cp)))] : [];
    const scientificAliasesApplied = useScientificAliases && unsupportedAliases.length === 0;
    const renderCps = scientificAliasesApplied
      ? originalRenderCps.map(cp => SCIENTIFIC_CARTOUCHE_ALIAS_V1.get(cp)) : originalRenderCps;
    if (unsupportedAliases.length) nanpaDebugEmit('mixed-cartouche:unsupported-scientific-aliases', { source, codepoints:unsupportedAliases });
    __bridgeMakeRunElementFromCodepoints(elements,renderCps,{
      fontPx, fontFamily:data ? FONT_FAMILY_NUMBER : FONT_FAMILY_CARTOUCHE,
      fontRole:data ? 'number' : 'cartouche', elementKind:'mixed-cartouche', bypassRenderAdapter:true,
      sourceText:source,sourceStart:seg.sourceStart,sourceEnd:seg.sourceEnd,sourceKind:seg.kind,sourceSegmentIndex
    });
    const el=elements[elements.length-1];
    if (!el || el.type!=='run') return false;
    el.isMixedCartouche=true;
    if (useHtmlReferences) {
      el.htmlCartoucheReferencesApplied=true;
      el.htmlReferenceUnsupportedCodepoints=(data?.missingHtml || genericData?.missingHtml || []).slice();
      el.literalSections=data ? [data.literalHead ?? data.literalTail] : genericData?.literalSections || [];
      if (!data && genericData) {
        el.cps=genericData.canonicalCps.slice(); el.canonicalCps=genericData.canonicalCps.slice();
        el.canonicalToRenderSpans=genericData.canonicalToRenderSpans;
      }
    }
    if (useScientificAliases) {
      el.scientificAliasesApplied=scientificAliasesApplied;
      el.scientificAliasUnsupportedCodepoints=unsupportedAliases;
      el.unaliasedRenderCps=originalRenderCps.slice();
      // Generic mixed cartouches previously used the font input as canonical
      // input. Keep that original representation, not the private aliases.
      if (!data) {
        const canonical = genericData?.canonicalCps || originalRenderCps;
        el.cps=canonical.slice(); el.canonicalCps=canonical.slice();
        if (genericData) el.canonicalToRenderSpans=genericData.canonicalToRenderSpans;
      }
    }
    if (data) {
      el.cps=data.canonicalCps.slice(); el.canonicalCps=data.canonicalCps.slice();
      el.canonicalFullCps=data.canonicalCps.slice(); el.renderFullCps=renderCps.slice();
      el.canonicalToRenderSpans=data.canonicalToRenderSpans;
      el.isNumericCartouche=true; el.literalHead=data.literalHead; el.headGlyph=data.headGlyph;
      el.numericSourceIndices=data.numericSourceIndices;
      el.displayedToFullCanonicalIndices=data.displayedToFullCanonicalIndices;
      el.fullNumericCanonicalCps=parsed.codepoints.slice();
      el.cartoucheProperName=parsed.properName;
      el.literalHeadSpan=data.literalHeadSpan;
      el.literalTailSpan=data.literalTailSpan || null; el.literalTail=data.literalTail ?? null; el.tailGlyph=data.tailGlyph ?? null;
      el.literalCharacterSpans=data.literalCharacterSpans;
      // Audio-only geometry uses the same canonical spans as the intact contextual run.
      el.numericSemantic=parsed;
      el.numericSemanticGroups = data.literalTailSpan ? [{role:'numeric-body',canonicalStart:1,canonicalEnd:data.literalTailSpan.start},{role:'literal-tail',canonicalStart:data.literalTailSpan.start,canonicalEnd:data.literalTailSpan.end}] : [{role:'literal-head', canonicalStart:1, canonicalEnd:data.literalHeadSpan.end}];
    }
    return true;
  }

  async function astToLineElements(ast, config = {}) {
    const layout = config.layout || {};
    const parser = config.parser || {};
    const fontPx = Math.max(8, Number(layout.fontPx ?? (__bridgeGetFontPx ? __bridgeGetFontPx() : 56) ?? 56));
    const mixedStyle = (parser.mixedStyle === "long") ? "long" : "short";
    const lines = [];
    for (const line of ast.lines || []) {
      const elements = [];
      for (let si = 0; si < (line.children || []).length; si++) {
        const seg = line.children[si];
        const sourceKind = seg.kind;
        const sourceSegmentIndex = si;
        if (seg.kind === 'text') {
          if (parser.mode === 'sitelen-seli-kiwen') {
            parseSskTextSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else if (isSitelenPonaAsciiExtendedMode(parser)) {
            parseSitelenPonaAsciiExtendedTextSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else if (isStandardSitelenPonaAsciiCoreMode(parser)) {
            parseStandardSitelenPonaAsciiCoreTextSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else {
            __bridgeParseTextSegmentToElements(seg.value, elements, { fontPx, sourceBaseStart: 0, sourceKind, sourceSegmentIndex, mixedStyle });
          }
        }
        else if (seg.kind === 'literalNumber' || seg.kind === 'mixedCartouche') {
          if (!emitMixedCartoucheSegment(seg,elements,{fontPx,parser,mixedStyle,sourceSegmentIndex})) {
            __bridgeParseTextSegmentToElements(seg.value,elements,{fontPx,sourceKind,sourceSegmentIndex,mixedStyle});
          }
        }
        else if (seg.kind === 'nativeAsciiQuotedCartouche') {
          const source = String(seg.value);
          __bridgeMakeRunElementFromCodepoints(elements, stringToCodepoints(source), {
            fontPx,
            fontFamily: FONT_FAMILY_LITERAL_CARTOUCHE,
            fontRole: 'literalCartouche',
            elementKind: 'native-ascii-quoted-cartouche',
            bypassRenderAdapter: true,
            sourceText: source,
            sourceStart: seg.sourceStart,
            sourceEnd: seg.sourceEnd,
            sourceKind,
            sourceSegmentIndex
          });
        }
        else if (seg.kind === 'bracket') {
          if (parser.mode === 'sitelen-seli-kiwen') {
            parseSskBracketSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else if (isSitelenPonaAsciiExtendedMode(parser)) {
            parseSitelenPonaAsciiExtendedBracketSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else if (isStandardSitelenPonaAsciiCoreMode(parser)) {
            parseStandardSitelenPonaAsciiCoreBracketSegmentToElements(seg.value, elements, { fontPx, parser, mixedStyle, sourceBaseStart: 0, sourceKind, sourceSegmentIndex });
          } else {
            __bridgeParseBracketSegmentToElements(seg.value, elements, { fontPx, sourceBaseStart: 0, sourceKind, sourceSegmentIndex, mixedStyle });
          }
        }
        else if (seg.kind === 'quote') {
          if (parser.interpretDoubleQuotesAsTeTo === true && emitInterpretedHtmlQuote(seg,elements,{fontPx,parser,mixedStyle,sourceSegmentIndex})) {
            // Explicit references survive te/to delimiter interpretation.
          } else if (parser.interpretDoubleQuotesAsTeTo === true) {
            __bridgeParseInterpretedQuoteSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind: 'interpretedQuote',
              sourceSegmentIndex,
              openQuote: seg.openQuote,
              closeQuote: seg.closeQuote
            });
          } else if (useHtmlQuotedLiterals(parser) && emitHtmlQuotedLiteral(seg,elements,{fontPx,sourceSegmentIndex})) {
            // V6 native literal run, without rails. Ordinary text and quotes
            // interpreted as te/to still use their existing paths.
          } else {
            __bridgeParseQuoteSegmentToElements(seg.value, elements, {
              fontPx,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex,
              openQuote: seg.openQuote,
              closeQuote: seg.closeQuote
            });
          }
        }
        else if (seg.kind === 'image') {
          if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
          const imgEl = await loadImageElementCanvas(seg.value, fontPx);
          if (imgEl) elements.push({ ...imgEl, sourceKind, sourceSegmentIndex });
        }
        else if (seg.kind === 'rawUcsur') {
          const mixedSource = seg.cps?.includes(0x22) ? seg.cps.map(cp=>String.fromCodePoint(cp)).join('') : '';
          if (mixedSource && (NanpaParser.parseNumber(mixedSource, parser)?.isLiteralHead || NanpaParser.parseNumber(mixedSource, parser)?.isLiteralTail)) {
            emitMixedCartoucheSegment({kind:'literalNumber',value:mixedSource,sourceStart:0,sourceEnd:mixedSource.length},elements,{fontPx,parser,mixedStyle,sourceSegmentIndex});
            continue;
          }
          if (!(typeof __bridgeEmitRawUcsurCodepointsWithOptionalManualTallies === "function" && __bridgeEmitRawUcsurCodepointsWithOptionalManualTallies(elements, seg.cps, {
            fontPx,
            fontFamily: seg.fontFamily || FONT_FAMILY_TEXT,
            sourceKind,
            sourceSegmentIndex
          }))) {
            __bridgeMakeRunElementFromCodepoints(elements, seg.cps, { fontPx, fontFamily: seg.fontFamily || FONT_FAMILY_TEXT, sourceKind, sourceSegmentIndex });
          }
        }
      }
      while (elements.length > 0 && elements[elements.length - 1].type === 'gap') elements.pop();
      nanpaDebugTable("ast-to-line-elements:line-elements", elements.map(nanpaDebugElementSummary));
      lines.push(elements);
    }
    nanpaDebugEmit("ast-to-line-elements:done", { lineCount: lines.length });
    return lines;
  }


  function fractionalSpaceCodepointsFromSuffix(value) {
    const key = String(value ?? '').trim().toLowerCase();
    if (key === '¼' || key === '1/4') return [0x2005];       // four-per-em space
    if (key === '⅓' || key === '1/3') return [0x2004];       // three-per-em space
    if (key === '½' || key === '1/2') return [0x2002];       // en space
    if (key === '⅔' || key === '2/3') return [0x2004, 0x2004];
    if (key === '¾' || key === '3/4') return [0x2002, 0x2005];
    return null;
  }

  function sskZzFractionalSpaceExpressionToCps(expression) {
    const match = /^(zz|\|)(¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)$/i.exec(String(expression ?? '').trim());
    return match ? fractionalSpaceCodepointsFromSuffix(match[2]) : null;
  }

  function parseOpenZzFractionalSpaceToken(token) {
    const match = /^(zz|\|)(¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)([)\]}.,;:!?]*)$/i.exec(String(token ?? ''));
    if (!match) return null;
    const codepoints = fractionalSpaceCodepointsFromSuffix(match[2]);
    if (!codepoints || !codepoints.length) return null;
    return { alias: match[1], fraction: match[2], codepoints, sourceText: match[1] + match[2], trailing: match[3] || '' };
  }

  function replaceZzSpaceWithFractionalCodepoints(cps, manualTallies, scaleMarkers, index, markerCp) {
    const at = Number(index);
    if (!Array.isArray(cps) || !Array.isArray(manualTallies) || !Array.isArray(scaleMarkers) ||
        !Number.isInteger(at) || at < 0 || cps[at] !== 0x3000) return false;
    const replacement = fractionalSpaceCodepointsFromSuffix(String.fromCodePoint(Number(markerCp)));
    if (!replacement || !replacement.length) return false;
    cps.splice(at, 1, ...replacement);
    manualTallies.splice(at, 1, ...replacement.map(() => 0));
    scaleMarkers.splice(at, 1, ...replacement.map(() => null));
    return true;
  }

  function sskWordToCp(word) {
    const raw = String(word ?? '').trim();
    if (raw === '|') return 0x3000;
    const key = __bridgeNormalizeTpGlyphKey ? __bridgeNormalizeTpGlyphKey(raw) : raw.toLowerCase();
    if (!key) return null;
    return (__bridgeWordToUcsurCp && __bridgeWordToUcsurCp[key] != null) ? __bridgeWordToUcsurCp[key] : null;
  }

  function sskCompoundOperatorToCp(operator) {
    if (operator === '&') return 0x200D; // generic/font-defined compound
    if (operator === '-') return 0xF1995; // stacked compound
    if (operator === '+') return 0xF1996; // scaled/nested compound
    return null;
  }

  // Parse one whitespace-free glyph expression. Compound operators are
  // resolved here before any enclosing long-glyph or cartouche parser gets a
  // chance to classify the expression as an unknown word.
  function sskGlyphExpressionToCps(expression) {
    const source = String(expression ?? '').trim();
    if (!source || /\s/.test(source)) return null;

    const pieces = source.split(/([&+-])/);
    if (!pieces.length || (pieces.length % 2) === 0) return null;

    const cps = [];
    for (let i = 0; i < pieces.length; i++) {
      if ((i % 2) === 0) {
        if (!pieces[i]) return null;
        const fractionalSpaceCps = sskZzFractionalSpaceExpressionToCps(pieces[i]);
        if (fractionalSpaceCps && fractionalSpaceCps.length) {
          cps.push(...fractionalSpaceCps);
          continue;
        }
        const cp = sskWordToCp(pieces[i]);
        if (cp == null) return null;
        cps.push(cp);
      } else {
        const joinCp = sskCompoundOperatorToCp(pieces[i]);
        if (joinCp == null) return null;
        cps.push(joinCp);
      }
    }
    return cps;
  }

  function sskWordsToCps(text) {
    const expressions = String(text ?? '').trim().split(/\s+/).filter(Boolean);
    if (!expressions.length) return null;
    const cps = [];
    for (let i = 0; i < expressions.length; i++) {
      const expression = expressions[i];
      const adjacentFractionalSpace = sskZzFractionalSpaceExpressionToCps(expression);
      if (adjacentFractionalSpace && adjacentFractionalSpace.length) {
        cps.push(...adjacentFractionalSpace);
        continue;
      }

      // Long-pis accept a separated fractional suffix after zz (or its | alias).
      // Open text deliberately does not: its suffix must be adjacent to zz.
      if ((String(expression).toLowerCase() === 'zz' || expression === '|') && i + 1 < expressions.length) {
        const separatedFractionalSpace = fractionalSpaceCodepointsFromSuffix(expressions[i + 1]);
        if (separatedFractionalSpace && separatedFractionalSpace.length) {
          cps.push(...separatedFractionalSpace);
          i++;
          continue;
        }
      }

      const expressionCps = sskGlyphExpressionToCps(expression);
      if (!expressionCps || !expressionCps.length) return null;
      cps.push(...expressionCps);
    }
    return cps;
  }

  function emitSskExtendedGlyph(matchText, leftText, headWord, rightText, elements, fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    const headCp = sskWordToCp(headWord);
    if (headCp == null) return false;

    const outCps = [];

    if (leftText != null && String(leftText).trim()) {
      const leftCps = sskWordsToCps(leftText);
      if (!leftCps || !leftCps.length) return false;
      outCps.push(0xF199A, ...leftCps, 0xF199B);
    }

    outCps.push(headCp);

    if (rightText != null && String(rightText).trim()) {
      const rightCps = sskWordsToCps(rightText);
      if (!rightCps || !rightCps.length) return false;
      outCps.push(0xF1997, ...rightCps, 0xF1998);
    }

    if (outCps.length <= 1) return false;
    if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
    __bridgeMakeRunElementFromCodepoints(elements, outCps, { fontPx, fontFamily: FONT_FAMILY_TEXT, sourceText: String(matchText ?? ''), sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + String(matchText ?? '').length, sourceKind, sourceSegmentIndex });
    return true;
  }

  function emitSskCompound(matchText, elements, fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    const cps = sskGlyphExpressionToCps(matchText);
    if (!cps || cps.length < 3) return false;
    if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
    __bridgeMakeRunElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_TEXT, sourceText: String(matchText ?? ''), sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + String(matchText ?? '').length, sourceKind, sourceSegmentIndex });
    return true;
  }

  function parseSskTextSegmentToElements(segmentText, elements, { fontPx, parser = {}, mixedStyle = 'long', sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null, allowRawCodepoints = true }) {
    const s = String(segmentText ?? '');
    if (!s.trim()) return;

    if (allowRawCodepoints) {
      const rawHits = findRawUnicodeCodepointSequences(s);
      if (rawHits.length) {
        let pos = 0;
        for (const hit of rawHits) {
          if (hit.index > pos) {
            parseSskTextSegmentToElements(s.slice(pos, hit.index), elements, {
              fontPx, parser, mixedStyle,
              sourceBaseStart: sourceBaseStart + pos,
              sourceKind, sourceSegmentIndex,
              allowRawCodepoints: false
            });
          }
          if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
          __bridgeMakeRunElementFromCodepoints(elements, hit.cps, {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            sourceText: s.slice(hit.index, hit.end),
            sourceStart: sourceBaseStart + hit.index,
            sourceEnd: sourceBaseStart + hit.end,
            sourceKind,
            sourceSegmentIndex,
            bypassRenderAdapter: true
          });
          pos = hit.end;
        }
        if (pos < s.length) {
          parseSskTextSegmentToElements(s.slice(pos), elements, {
            fontPx, parser, mixedStyle,
            sourceBaseStart: sourceBaseStart + pos,
            sourceKind, sourceSegmentIndex,
            allowRawCodepoints: false
          });
        }
        return;
      }
    }
    // Modern SP ASCII syntax is whitespace-sensitive here:
    //   head(inner words)  extended/long glyph
    //   left+right         nested compound
    //   left-right         stacked compound (ASCII U+002D only)
    //   left&right         generic/font-defined compound
    // Any whitespace before '(' or around a compound operator prevents the
    // construction from being recognized.
    const glyphToken = String.raw`[A-Za-z][A-Za-z0-9_^<>]*`;
    const tokenRe = new RegExp(
      String.raw`(?:\{([^{}]+)\}\s*)?(${glyphToken})\(([^()]+)\)` +
      String.raw`|(${glyphToken}(?:[&+-]${glyphToken})+)` +
      String.raw`|\{([^{}]+)\}\s*(${glyphToken})`,
      'g'
    );
    let pos = 0;
    let m;
    while ((m = tokenRe.exec(s)) !== null) {
      const start = m.index;
      const end = tokenRe.lastIndex;
      if (start > pos) __bridgeParseTextSegmentToElements(s.slice(pos, start), elements, { fontPx, sourceBaseStart: sourceBaseStart + pos, sourceKind, sourceSegmentIndex, mixedStyle });
      let ok = false;
      if (m[2] && (m[1] != null || m[3] != null)) {
        ok = emitSskExtendedGlyph(m[0], m[1], m[2], m[3], elements, fontPx, sourceBaseStart + start, sourceKind, sourceSegmentIndex);
      } else if (m[4]) {
        ok = emitSskCompound(m[0], elements, fontPx, sourceBaseStart + start, sourceKind, sourceSegmentIndex);
      } else if (m[5] && m[6]) {
        ok = emitSskExtendedGlyph(m[0], m[5], m[6], null, elements, fontPx, sourceBaseStart + start, sourceKind, sourceSegmentIndex);
      }
      if (!ok) __bridgeParseTextSegmentToElements(m[0], elements, { fontPx, sourceBaseStart: sourceBaseStart + start, sourceKind, sourceSegmentIndex, mixedStyle });
      pos = end;
    }
    if (pos < s.length) __bridgeParseTextSegmentToElements(s.slice(pos), elements, { fontPx, sourceBaseStart: sourceBaseStart + pos, sourceKind, sourceSegmentIndex, mixedStyle });
  }

 function parseSskBracketSegmentToElements(bracketContent, elements, { fontPx, parser = {}, mixedStyle = 'long', sourceBaseStart = 0, sourceKind = 'bracket', sourceSegmentIndex = null }) {
    const content = String(bracketContent ?? '').trim();
    if (!content) return;

    const startLen = elements.length;

    // First let the normal bracket parser try everything it already knows:
    // numeric TP phrases, decimals, date/time, identifiers, ordinary bracket cartouches.
    __bridgeParseBracketSegmentToElements(content, elements, {
      fontPx,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex,
      mixedStyle
    });

    // If it produced anything, keep it.
    // This preserves the existing successful numeric bracket path.
    if (elements.length > startLen) {
      return;
    }

    // Otherwise fall back to original SSK generic bracket behavior.
    const wordsRaw = content.split(/\s+/).filter(Boolean);
    const cps = [];
    let ok = wordsRaw.length > 0;

    for (const w of wordsRaw) {
      const cp = sskWordToCp(w);
      if (cp == null) {
        ok = false;
        break;
      }
      cps.push(cp);
    }

    if (ok) {
      if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
      __bridgeMakeRunElementFromCodepoints(elements, [0xF1990, ...cps, 0xF1991], {
        fontPx,
        fontFamily: FONT_FAMILY_CARTOUCHE,
        fontRole: 'cartouche',
        elementKind: 'cartouche-run',
        sourceText: content,
        sourceStart: sourceBaseStart,
        sourceEnd: sourceBaseStart + content.length,
        sourceKind,
        sourceSegmentIndex
      });
      return;
    }

    // Final fallback
    __bridgeParseBracketSegmentToElements(content, elements, {
      fontPx,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex,
      mixedStyle
    });
  }


  function emitSitelenPonaAsciiExtendedLegacyLongPi(matchText, innerWords, elements, fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    return emitSskExtendedGlyph(
      matchText,
      null,
      'pi',
      innerWords,
      elements,
      fontPx,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex
    );
  }

  function getSitelenPonaAsciiExtendedLegacyLongPiInnerWords(aliasText) {
    const source = String(aliasText ?? '');
    const lower = source.toLowerCase();

    // linja sike uses a single pi+ marker followed by one to three words,
    // each introduced by a double underscore.
    if (lower.startsWith('pi+__')) {
      const words = source.slice(5).split('__');
      if (words.length < 1 || words.length > 3) return null;
      if (words.some(word => sskWordToCp(word) == null)) return null;
      return words.join(' ');
    }

    // linja pona uses the number of repeated + markers as the long-pi length.
    // The previously supported -- and --- aliases remain available unchanged.
    const markerMatch = /^pi(\+{1,3}|-{2,3})(.*)$/i.exec(source);
    if (!markerMatch) return null;

    const marker = markerMatch[1];
    const expectedWordCount = marker.length;
    const words = String(markerMatch[2] ?? '').trim().split(/[ \t]+/).filter(Boolean);
    if (words.length !== expectedWordCount) return null;
    if (words.some(word => sskWordToCp(word) == null)) return null;
    return words.join(' ');
  }

  function parseSitelenPonaAsciiExtendedTextSegmentToElements(segmentText, elements, {
    fontPx,
    parser = {},
    mixedStyle = 'long',
    sourceBaseStart = 0,
    sourceKind = 'text',
    sourceSegmentIndex = null
  } = {}) {
    const s = String(segmentText ?? '');
    if (!s.trim()) return;

    // Start with the complete existing sitelen-seli-kiwen parser vocabulary.
    // Only this extended branch recognizes the historical linja pona and
    // linja sike long-pi aliases below; every other parser branch is unchanged.
    //
    // linja pona:
    //   pi+telo                 -> pi(telo)
    //   pi++telo lete           -> pi(telo lete)
    //   pi+++telo lete pona     -> pi(telo lete pona)
    //
    // linja sike:
    //   pi+__telo               -> pi(telo)
    //   pi+__telo__lete         -> pi(telo lete)
    //   pi+__telo__lete__pona   -> pi(telo lete pona)
    //
    // The already-supported pi-- and pi--- aliases are retained.
    const glyphToken = String.raw`[A-Za-z][A-Za-z0-9_^<>]*`;
    const linjaSikeGlyphToken = String.raw`[A-Za-z][A-Za-z0-9^<>]*`;
    const legacyLongPiRe = new RegExp(
      String.raw`(^|[^A-Za-z0-9_^<>])(` +
        String.raw`pi\+__${linjaSikeGlyphToken}(?:__${linjaSikeGlyphToken}){0,2}` +
        String.raw`|pi(?:\+\+\+|---)(?![+-])[ \t]*${glyphToken}[ \t]+${glyphToken}[ \t]+${glyphToken}` +
        String.raw`|pi(?:\+\+|--)(?![+-])[ \t]*${glyphToken}[ \t]+${glyphToken}` +
        String.raw`|pi\+(?![+_-])${glyphToken}` +
      String.raw`)(?=$|[^A-Za-z0-9_^<>+&-])`,
      'gi'
    );

    let pos = 0;
    let m;
    while ((m = legacyLongPiRe.exec(s)) !== null) {
      const lead = String(m[1] ?? '');
      const aliasText = String(m[2] ?? '');
      const aliasStart = (m.index | 0) + lead.length;
      const aliasEnd = (m.index | 0) + String(m[0] ?? '').length;

      if (aliasStart > pos) {
        parseSskTextSegmentToElements(s.slice(pos, aliasStart), elements, {
          fontPx,
          parser,
          mixedStyle,
          sourceBaseStart: sourceBaseStart + pos,
          sourceKind,
          sourceSegmentIndex
        });
      }

      const innerWords = getSitelenPonaAsciiExtendedLegacyLongPiInnerWords(aliasText);
      const handled = innerWords != null && emitSitelenPonaAsciiExtendedLegacyLongPi(
        aliasText,
        innerWords,
        elements,
        fontPx,
        sourceBaseStart + aliasStart,
        sourceKind,
        sourceSegmentIndex
      );

      if (!handled) {
        parseSskTextSegmentToElements(aliasText, elements, {
          fontPx,
          parser,
          mixedStyle,
          sourceBaseStart: sourceBaseStart + aliasStart,
          sourceKind,
          sourceSegmentIndex
        });
      }

      pos = aliasEnd;
    }

    if (pos < s.length) {
      parseSskTextSegmentToElements(s.slice(pos), elements, {
        fontPx,
        parser,
        mixedStyle,
        sourceBaseStart: sourceBaseStart + pos,
        sourceKind,
        sourceSegmentIndex
      });
    }
  }

  function normalizeSitelenPonaAsciiExtendedLegacyCartoucheContent(bracketContent) {
    const s = String(bracketContent ?? '');
    let i = 0;
    const tokens = [];

    const skipHorizontalSpace = () => {
      while (i < s.length && /[ \t]/.test(s[i])) i += 1;
    };

    skipHorizontalSpace();
    if (s[i] !== '_') return null;

    while (i < s.length) {
      if (s[i] !== '_') return null;
      i += 1;
      skipHorizontalSpace();

      const start = i;
      while (i < s.length && s[i] !== '_' && !/[ \t]/.test(s[i])) i += 1;
      const rawToken = s.slice(start, i);
      if (!rawToken) return null;

      if (sskWordToCp(rawToken) == null) return null;
      tokens.push(rawToken);

      skipHorizontalSpace();
      if (i >= s.length) break;
      if (s[i] !== '_') return null;
    }

    return tokens.length ? tokens.join(' ') : null;
  }

  function parseSitelenPonaAsciiExtendedBracketSegmentToElements(bracketContent, elements, {
    fontPx,
    parser = {},
    mixedStyle = 'long',
    sourceBaseStart = 0,
    sourceKind = 'bracket',
    sourceSegmentIndex = null
  } = {}) {
    const source = String(bracketContent ?? '');
    const normalizedLegacyContent = normalizeSitelenPonaAsciiExtendedLegacyCartoucheContent(source);

    if (normalizedLegacyContent != null) {
      const startLen = elements.length;
      parseSskBracketSegmentToElements(normalizedLegacyContent, elements, {
        fontPx,
        parser,
        mixedStyle,
        sourceBaseStart,
        sourceKind,
        sourceSegmentIndex
      });

      if (elements.length > startLen) {
        for (let i = startLen; i < elements.length; i++) {
          const el = elements[i];
          if (!el || el.type === 'gap') continue;
          el.sourceText = source;
          el.sourceStart = sourceBaseStart;
          el.sourceEnd = sourceBaseStart + source.length;
          el.sourceKind = sourceKind;
          el.sourceSegmentIndex = sourceSegmentIndex;
        }
        return;
      }
    }

    parseSskBracketSegmentToElements(source, elements, {
      fontPx,
      parser,
      mixedStyle,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex
    });
  }


  function emitStandardSitelenPonaAsciiCoreLongPi(matchText, innerText, elements, fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    const piCp = sskWordToCp('pi');
    const innerCps = sskWordsToCps(innerText);
    if (piCp == null || !innerCps || innerCps.length === 0) return false;

    if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
    __bridgeMakeRunElementFromCodepoints(elements, [piCp, 0xF1997, ...innerCps, 0xF1998], {
      fontPx,
      fontFamily: FONT_FAMILY_TEXT,
      sourceText: String(matchText ?? ''),
      sourceStart: sourceBaseStart,
      sourceEnd: sourceBaseStart + String(matchText ?? '').length,
      sourceKind,
      sourceSegmentIndex
    });
    return true;
  }

  function emitStandardSitelenPonaAsciiCoreCompound(matchText, elements, fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    const expression = String(matchText ?? '');
    const cps = sskGlyphExpressionToCps(expression);
    if (!cps || cps.length < 3) return false;

    if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
    __bridgeMakeRunElementFromCodepoints(elements, cps, {
      fontPx,
      fontFamily: FONT_FAMILY_TEXT,
      sourceText: expression,
      sourceStart: sourceBaseStart,
      sourceEnd: sourceBaseStart + expression.length,
      sourceKind,
      sourceSegmentIndex
    });
    return true;
  }

  function emitStandardSitelenPonaAsciiCoreFullWidthSpace(elements, fontPx, matchText = '|', sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null) {
    const fractional = parseOpenZzFractionalSpaceToken(matchText);
    if (fractional) {
      makeLiteralTextElement(elements, String.fromCodePoint(...fractional.codepoints), {
        fontPx,
        fontFamily: FONT_FAMILY_TEXT,
        sourceText: fractional.sourceText,
        sourceStart: sourceBaseStart,
        sourceEnd: sourceBaseStart + fractional.sourceText.length,
        sourceKind,
        sourceSegmentIndex,
        addLeadingGap: true
      });
      return;
    }
    __bridgeMakeRunElementFromCodepoints(elements, [0x3000], {
      fontPx,
      fontFamily: FONT_FAMILY_LITERAL,
      sourceText: String(matchText || '|'),
      sourceStart: sourceBaseStart,
      sourceEnd: sourceBaseStart + String(matchText || '|').length,
      sourceKind,
      sourceSegmentIndex
    });
  }

  function parseStandardSitelenPonaAsciiCoreUnsupportedLegacyLongPi(matchText, elements, {
    fontPx,
    mixedStyle = 'long',
    sourceBaseStart = 0,
    sourceKind = 'text',
    sourceSegmentIndex = null
  } = {}) {
    const source = String(matchText ?? '');
    const piMatch = /^pi\s+/i.exec(source);
    if (!piMatch) {
      __bridgeParseTextSegmentToElements(source, elements, { fontPx, sourceBaseStart, sourceKind, sourceSegmentIndex, mixedStyle });
      return;
    }

    // Parse the two portions separately so the legacy base-parser syntax
    // "pi { ... }" cannot activate deprecated long-pi code points in this mode.
    __bridgeParseTextSegmentToElements(source.slice(0, 2), elements, {
      fontPx,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex,
      mixedStyle
    });
    __bridgeParseTextSegmentToElements(source.slice(2), elements, {
      fontPx,
      sourceBaseStart: sourceBaseStart + 2,
      sourceKind,
      sourceSegmentIndex,
      mixedStyle
    });
  }

  function parseStandardSitelenPonaAsciiCoreTextSegmentToElements(segmentText, elements, {
    fontPx,
    parser = {},
    mixedStyle = 'long',
    sourceBaseStart = 0,
    sourceKind = 'text',
    sourceSegmentIndex = null,
    allowRawCodepoints = true
  } = {}) {
    const s = String(segmentText ?? '');
    if (!s.trim()) return;

    // Raw U+ escapes are an intentional project extension retained by request.
    if (allowRawCodepoints) {
      const rawHits = findRawUnicodeCodepointSequences(s);
      if (rawHits.length) {
        let pos = 0;
        for (const hit of rawHits) {
          if (hit.index > pos) {
            parseStandardSitelenPonaAsciiCoreTextSegmentToElements(s.slice(pos, hit.index), elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: sourceBaseStart + pos,
              sourceKind,
              sourceSegmentIndex,
              allowRawCodepoints: false
            });
          }
          if (elements.length > 0) __bridgePushGapIfNeeded(elements, __bridgeWordGapForPx(fontPx));
          __bridgeMakeRunElementFromCodepoints(elements, hit.cps, {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            sourceText: s.slice(hit.index, hit.end),
            sourceStart: sourceBaseStart + hit.index,
            sourceEnd: sourceBaseStart + hit.end,
            sourceKind,
            sourceSegmentIndex,
            bypassRenderAdapter: true
          });
          pos = hit.end;
        }
        if (pos < s.length) {
          parseStandardSitelenPonaAsciiCoreTextSegmentToElements(s.slice(pos), elements, {
            fontPx,
            parser,
            mixedStyle,
            sourceBaseStart: sourceBaseStart + pos,
            sourceKind,
            sourceSegmentIndex,
            allowRawCodepoints: false
          });
        }
        return;
      }
    }

    // Standard ASCII Input v1.0 core supported here:
    //   pi(words)           long pi
    //   word-word           stacking joiner
    //   word+word           scaling/nesting joiner
    //   word&word           generic ZWJ compound
    //   |                   ideographic/full-width space
    // Reverse long glyphs, generic head(words), and manual extension aliases are
    // deliberately excluded. Compound chains are accepted, as required by
    // standard examples such as luka&luka&luka&luka.
    const glyphToken = String.raw`[A-Za-z][A-Za-z0-9_^<>]*`;
    const fractionSuffix = String.raw`(?:¼|⅓|½|⅔|¾|1\/4|1\/3|1\/2|2\/3|3\/4)`;
    const tokenRe = new RegExp(
      String.raw`pi\(([^()]+)\)|(${glyphToken}(?:[&+-]${glyphToken})+)|(\|(?:(?:${fractionSuffix})(?![0-9/]))?)|(pi\s+\{[^{}]*\})`,
      'gi'
    );

    let pos = 0;
    let m;
    while ((m = tokenRe.exec(s)) !== null) {
      const start = m.index;
      const end = tokenRe.lastIndex;
      if (start > pos) {
        __bridgeParseTextSegmentToElements(s.slice(pos, start), elements, {
          fontPx,
          sourceBaseStart: sourceBaseStart + pos,
          sourceKind,
          sourceSegmentIndex,
          mixedStyle
        });
      }

      let handled = false;
      if (m[1] != null) {
        handled = emitStandardSitelenPonaAsciiCoreLongPi(
          m[0], m[1], elements, fontPx,
          sourceBaseStart + start, sourceKind, sourceSegmentIndex
        );
      } else if (m[2] != null) {
        handled = emitStandardSitelenPonaAsciiCoreCompound(
          m[0], elements, fontPx,
          sourceBaseStart + start, sourceKind, sourceSegmentIndex
        );
      } else if (m[3] != null) {
        emitStandardSitelenPonaAsciiCoreFullWidthSpace(
          elements, fontPx, m[3],
          sourceBaseStart + start, sourceKind, sourceSegmentIndex
        );
        handled = true;
      } else if (m[4] != null) {
        parseStandardSitelenPonaAsciiCoreUnsupportedLegacyLongPi(m[0], elements, {
          fontPx,
          mixedStyle,
          sourceBaseStart: sourceBaseStart + start,
          sourceKind,
          sourceSegmentIndex
        });
        handled = true;
      }

      if (!handled) {
        __bridgeParseTextSegmentToElements(m[0], elements, {
          fontPx,
          sourceBaseStart: sourceBaseStart + start,
          sourceKind,
          sourceSegmentIndex,
          mixedStyle
        });
      }
      pos = end;
    }

    if (pos < s.length) {
      __bridgeParseTextSegmentToElements(s.slice(pos), elements, {
        fontPx,
        sourceBaseStart: sourceBaseStart + pos,
        sourceKind,
        sourceSegmentIndex,
        mixedStyle
      });
    }
  }

  function parseStandardSitelenPonaAsciiCoreBracketSegmentToElements(bracketContent, elements, {
    fontPx,
    parser = {},
    mixedStyle = 'long',
    sourceBaseStart = 0,
    sourceKind = 'bracket',
    sourceSegmentIndex = null
  } = {}) {
    // Standard [ ... ] cartouches use the established bracket renderer. This
    // also intentionally preserves nanpa-linja-n numeric cartouches, which are
    // a project feature orthogonal to the ordinary Sitelen Pona ASCII syntax.
    __bridgeParseBracketSegmentToElements(String(bracketContent ?? ''), elements, {
      fontPx,
      sourceBaseStart,
      sourceKind,
      sourceSegmentIndex,
      mixedStyle
    });
  }

  function alignFactorFromMode(mode) {
    const m = String(mode || '').toLowerCase();
    if (m === 'center') return 0.5;
    if (m === 'right') return 1;
    return 0;
  }

  function cloneManualTallyLayout(layout) {
    if (!layout || typeof layout !== 'object') return null;
    return {
      ...layout,
      halo: layout.halo && typeof layout.halo === 'object' ? { ...layout.halo } : null,
      groups: Array.isArray(layout.groups) ? layout.groups.map(group => ({
        ...group,
        bounds: group?.bounds && typeof group.bounds === 'object' ? { ...group.bounds } : null,
        strokes: Array.isArray(group?.strokes) ? group.strokes.map(stroke => ({ ...stroke })) : []
      })) : []
    };
  }

  function clonePlanElement(el) {
    if (!el || typeof el !== 'object') return el;
    const base = { ...el };
    if (el.type === 'cartouche' && el.canvas) {
      base.canvas = el.canvas;
    }
    if (Array.isArray(el.cps)) base.cps = el.cps.slice();
    if (Array.isArray(el.canonicalCps)) base.canonicalCps = el.canonicalCps.slice();
    if (Array.isArray(el.renderCps)) base.renderCps = el.renderCps.slice();
    if (Array.isArray(el.canonicalFullCps)) base.canonicalFullCps = el.canonicalFullCps.slice();
    if (Array.isArray(el.renderFullCps)) base.renderFullCps = el.renderFullCps.slice();
    if (Array.isArray(el.canonicalToRenderSpans)) base.canonicalToRenderSpans = el.canonicalToRenderSpans.map(item => ({ ...item }));
    if (Array.isArray(el.syntheticCornerBrackets)) base.syntheticCornerBrackets = el.syntheticCornerBrackets.map(item => ({ ...item }));
    if (Array.isArray(el.audioSourceCps)) base.audioSourceCps = el.audioSourceCps.slice();
    if (Array.isArray(el.audioSourceIndices)) base.audioSourceIndices = el.audioSourceIndices.slice();
    if (Array.isArray(el.audioGlyphLayout)) {
      base.audioGlyphLayout = el.audioGlyphLayout.map(item => ({ ...item }));
    }
    if (el.manualTallyLayout) base.manualTallyLayout = cloneManualTallyLayout(el.manualTallyLayout);
    return base;
  }

  function classifyRenderMode(el) {
    if (!el) return 'text';
    if (getSyntheticCornerBracketCodepoint(el) != null) return 'synthetic-corner-bracket';
    if (el.type === 'cartouche') return 'raster';
    if (el.type === 'text') return 'raster';
    return 'text';
  }

  function inferFontRole(el) {
    if (!el) return 'word';
    if (typeof el.fontRole === 'string' && el.fontRole) return el.fontRole;
    const fam = String(el.fontFamily || '');
    if (
      el.isUnrecognized &&
      (el.interpretedQuote || String(el.sourceKind || '').toLowerCase() === 'interpretedquote')
    ) return 'unknown';
    if (el.type === 'text') return 'literal';
    if (el.type === 'cartouche') {
      if (el.isLiteralCartouche) return 'literalCartouche';
      if (fam && fam === FONT_FAMILY_NUMBER) return 'number';
      return 'cartouche';
    }
    if (fam && fam === FONT_FAMILY_NUMBER) return 'number';
    return 'word';
  }

  function unquoteLiteralCartoucheSourceText(value) {
    const s = String(value ?? "").trim();

    if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
      return s.slice(1, -1);
    }

    return s;
  }

  function getRunLiteralCartoucheSourceText(run) {
    const direct =
      run?.sourceText ??
      run?._element?.sourceText ??
      "";

    const unquoted = unquoteLiteralCartoucheSourceText(direct);
    if (unquoted) return unquoted;

    const cps = Array.isArray(run?.cps)
      ? run.cps
      : Array.isArray(run?._element?.cps)
        ? run._element.cps
        : [];

    let out = "";
    for (const cp of cps) {
      const n = Number(cp);
      if (n >= 0x20 && n <= 0x7E) {
        out += String.fromCodePoint(n);
      }
    }

    return out;
  }

  function getConditionalLiteralCartoucheClipRules(config) {
    const direct = config?.fonts?.settings?.conditionalLiteralCartoucheClips;
    if (Array.isArray(direct)) return direct;

    // Optional fallback names, useful if older pages pass settings under a
    // different nested object later.
    const alt1 = config?.fonts?.fontPairSettings?.conditionalLiteralCartoucheClips;
    if (Array.isArray(alt1)) return alt1;

    const alt2 = config?.fontPairSettings?.conditionalLiteralCartoucheClips;
    if (Array.isArray(alt2)) return alt2;

    return [];
  }

  function runMatchesConditionalLiteralCartoucheClip(run, rule) {
    if (!run || !rule || rule.enabled === false) return false;

    const runFontRole = String(run.fontRole ?? run?._element?.fontRole ?? "");
    const runFontFamily = String(run.fontFamily ?? run?._element?.fontFamily ?? "");

    const isLiteralCartouche =
      runFontRole === "literalCartouche" ||
      run?._element?.isLiteralCartouche === true;

    if (!isLiteralCartouche) return false;

    if (rule.fontRole && runFontRole !== String(rule.fontRole)) return false;
    if (rule.fontFamily && runFontFamily !== String(rule.fontFamily)) return false;

    const literalText = getRunLiteralCartoucheSourceText(run);

    if (rule.sourceTextStartsWithRegex) {
      let re;
      try {
        re = new RegExp(String(rule.sourceTextStartsWithRegex));
      } catch {
        return false;
      }

      if (!re.test(literalText)) return false;
    }

    return true;
  }

  function applyConditionalLiteralCartoucheClipsToPlan(plan, config) {
    const rules = getConditionalLiteralCartoucheClipRules(config);
    if (!rules.length || !plan) return plan;

    for (const line of plan.lines || []) {
      for (const run of line.runs || []) {
        for (const rule of rules) {
          if (!runMatchesConditionalLiteralCartoucheClip(run, rule)) continue;

          const patch = rule.patch || {};
          Object.assign(run, patch);

          if (run._element && typeof run._element === "object") {
            Object.assign(run._element, patch);
          }

          break;
        }
      }
    }

    return plan;
  }

  function buildMeasuredRenderPlan(linesElements, config = {}) {
    const fontPx = Math.max(8, Number(config?.layout?.fontPx ?? (__bridgeGetFontPx ? __bridgeGetFontPx() : 56) ?? 56));
    const fontSettings = (config?.fonts?.settings && typeof config.fonts.settings === 'object')
      ? config.fonts.settings
      : {};
    const rawLongPiHeadWidthScale = config?.fonts?.longPiHeadWidthScale ?? fontSettings.longPiHeadWidthScale;
    const parsedLongPiHeadWidthScale = Number(rawLongPiHeadWidthScale);
    const configuredLongPiHeadWidthScale = Number.isFinite(parsedLongPiHeadWidthScale) && parsedLongPiHeadWidthScale > 0
      ? parsedLongPiHeadWidthScale
      : null;
    const pad = Number.isFinite(Number(config?.layout?.paddingPx)) ? Math.max(0, Number(config.layout.paddingPx)) : 18;
    const lineGap = resolveLineGapPxForLayout(config?.layout || {}, fontPx);
    const haloOn = !!config?.paint?.halo?.enabled;
    const haloWidthPx = Math.max(0, Math.round(Number(config?.paint?.halo?.widthPx ?? 0) || 0));
    const haloExtra = haloOn ? (haloWidthPx > 0 ? haloWidthPx : Math.max(1, Math.round(fontPx * 0.08))) : 0;
    const tmp = document.createElement('canvas');
    const ctx = tmp.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    applyCanvasTextRendering(ctx, __textRendering);

    function measureTextLikeORIG(chars, px, fontFamily) {
      ctx.font = canvasFontShorthand(px, fontFamily);
      const m = ctx.measureText(chars);
      const ascent = m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8);
      const descent = m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2);
      const left = m.actualBoundingBoxLeft ?? 0;
      const right = m.actualBoundingBoxRight ?? Math.ceil(m.width);
      const tightW = Math.ceil(left + right);
      return { chars, ascent, descent, left, w: tightW, h: Math.ceil(ascent + descent), px, fontFamily };
    }

    function measureTextLike(chars, px, fontFamily, useAdvanceWidth = false, mixedCartouche = false) {
      ctx.font = canvasFontShorthand(px, fontFamily);
      if (mixedCartouche) {
        ctx.save();
        applyCanvasTextRendering(ctx, __textRendering ?? DEFAULT_TEXT_RENDERING);
        try { ctx.fontKerning = 'normal'; } catch (_) {}
      }
      const m = ctx.measureText(chars);
      if (mixedCartouche) ctx.restore();

      const ascent = m.actualBoundingBoxAscent ?? Math.ceil(px * 0.8);
      const descent = m.actualBoundingBoxDescent ?? Math.ceil(px * 0.2);

      const s = String(chars ?? "");

      // Literal/unknown text is drawn by renderAllLinesToCanvas() using its
      // complete advance width and no bounding-box-left offset.  Use the same
      // geometry in the public render plan so later glyphs/cartouches and the
      // complete line width remain identical after a visible literal run.
      // U+3000 also has advance width but may have no ink bounds.
      const isIdeographicSpaceOnly = /^[\u3000]+$/u.test(s);

      if (useAdvanceWidth || isIdeographicSpaceOnly) {
        return {
          chars,
          ascent,
          descent,
          left: 0,
          w: Math.ceil(m.width),
          h: Math.ceil(ascent + descent),
          px,
          fontFamily
        };
      }

      // Preserve old sitelen pona glyph/run spacing behavior.
      const left = m.actualBoundingBoxLeft ?? 0;
      const right = m.actualBoundingBoxRight ?? Math.ceil(m.width);
      const tightW = Math.ceil(left + right);

      return {
        chars,
        ascent,
        descent,
        left,
        w: tightW,
        h: Math.ceil(ascent + descent),
        px,
        fontFamily
      };
    }

    function sameAudioGeometryCodepoints(a, b) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let index = 0; index < a.length; index++) {
        if (Number(a[index]) !== Number(b[index])) return false;
      }
      return true;
    }

    const AUDIO_GEOMETRY_VISUAL_CONTROL_CPS = new Set([
      0x200D,
      0xF1990,
      0xF1991,
      0xF1992,
      0xF1993,
      0xF1994,
      0xF1995,
      0xF1996,
      0xF1997,
      0xF1998,
      0xF199A,
      0xF199B
    ]);

    function audioGeometryVisibleComponentGroups(cps) {
      const source = Array.from(cps || [], cp => Number(cp));
      const visibleIndices = [];
      for (let index = 0; index < source.length; index++) {
        if (!AUDIO_GEOMETRY_VISUAL_CONTROL_CPS.has(source[index])) visibleIndices.push(index);
      }
      if (!visibleIndices.length) return [];

      const groups = [];
      let previousVisible = -1;
      for (const visibleIndex of visibleIndices) {
        const start = previousVisible + 1;
        groups.push(Array.from(
          { length: visibleIndex - start + 1 },
          (_unused, offset) => start + offset
        ));
        previousVisible = visibleIndex;
      }
      if (previousVisible < source.length - 1) {
        groups[groups.length - 1].push(...Array.from(
          { length: source.length - previousVisible - 1 },
          (_unused, offset) => previousVisible + 1 + offset
        ));
      }
      return groups;
    }

    function currentExtendedGlyphStructure(canonicalCps) {
      const cps = Array.from(canonicalCps || [], cp => Number(cp));
      const reverseStartIndex = cps.indexOf(0xF199A);
      const reverseEndIndex = reverseStartIndex >= 0
        ? cps.indexOf(0xF199B, reverseStartIndex + 1)
        : -1;
      const forwardStartIndex = cps.indexOf(0xF1997);
      const forwardEndIndex = forwardStartIndex >= 0
        ? cps.indexOf(0xF1998, forwardStartIndex + 1)
        : -1;

      const hasReverse = reverseStartIndex >= 0 && reverseEndIndex > reverseStartIndex;
      const hasForward = forwardStartIndex > 0 && forwardEndIndex > forwardStartIndex;
      if (!hasReverse && !hasForward) return null;

      const reverseHeadIndex = hasReverse ? reverseEndIndex + 1 : -1;
      const forwardHeadIndex = hasForward ? forwardStartIndex - 1 : -1;
      if (hasReverse && (reverseHeadIndex < 0 || reverseHeadIndex >= cps.length)) return null;
      if (hasForward && (forwardHeadIndex < 0 || forwardHeadIndex >= cps.length)) return null;
      if (hasReverse && hasForward && reverseHeadIndex !== forwardHeadIndex) return null;

      const headIndex = hasForward ? forwardHeadIndex : reverseHeadIndex;
      if (headIndex < 0 || headIndex >= cps.length) return null;
      if (AUDIO_GEOMETRY_VISUAL_CONTROL_CPS.has(cps[headIndex])) return null;

      return {
        reverseStartIndex,
        reverseEndIndex,
        forwardStartIndex,
        forwardEndIndex,
        hasReverse,
        hasForward,
        headIndex,
        headCp: cps[headIndex]
      };
    }

    function buildSemanticExtendedGlyphAudioGlyphLayout(el, canonicalCps, spans, boxWidth, boxHeight) {
      if (normalizeLongGlyphPresentation(el?.longGlyphPresentation) === 'decomposed') return null;

      const structure = currentExtendedGlyphStructure(canonicalCps);
      if (!structure) return null;

      const groups = audioGeometryVisibleComponentGroups(canonicalCps);
      if (groups.length < 2) return null;
      const headGroupIndex = groups.findIndex(group => group.includes(structure.headIndex));
      if (headGroupIndex < 0) return null;

      const px = Math.max(1, Number(el?.px ?? fontPx) || fontPx);
      const family = el?.fontFamily || FONT_FAMILY_TEXT;
      ctx.font = canvasFontShorthand(px, family);

      const adaptedCharsForCanonical = (subsetCps) => {
        const adapted = adaptCanonicalCodepointsForFont(subsetCps, {
          renderAdapterId: el?.renderAdapterId || DEFAULT_FONT_RENDER_ADAPTER_ID,
          fontRole: el?.fontRole || 'word',
          elementKind: el?.type || 'run',
          fontFamily: family,
          sourceText: el?.sourceText,
          sourceKind: el?.sourceKind,
          sourceSegmentIndex: el?.sourceSegmentIndex
        });
        return adapted.renderCps.map(cp => String.fromCodePoint(cp)).join('');
      };

      const measuredCanonicalWidth = (subsetCps) => {
        const chars = adaptedCharsForCanonical(subsetCps);
        if (!chars) return NaN;
        const measured = ctx.measureText(chars);
        const left = Number(measured.actualBoundingBoxLeft);
        const right = Number(measured.actualBoundingBoxRight);
        const tightWidth = Number.isFinite(left) && Number.isFinite(right)
          ? left + right
          : NaN;
        const advanceWidth = Number(measured.width);
        const width = Number.isFinite(tightWidth) && tightWidth > 0
          ? tightWidth
          : advanceWidth;
        return Number.isFinite(width) && width > 0 ? width : NaN;
      };

      const payloadForGroup = (group) => Array.from(group || [])
        .map(index => Number(canonicalCps[index]))
        .filter(cp => Number.isFinite(cp) && !AUDIO_GEOMETRY_VISUAL_CONTROL_CPS.has(cp));

      const groupPayloads = groups.map(payloadForGroup);
      const headPayload = groupPayloads[headGroupIndex];
      if (!headPayload.length) return null;

      const headStandaloneWidth = measuredCanonicalWidth(headPayload);
      const standaloneWeights = groupPayloads.map(payload => {
        const measured = measuredCanonicalWidth(payload);
        return Math.max(1, Number.isFinite(measured) ? measured : 1);
      });

      // Measure every contained glyph in a complete one-member long form. This
      // captures each font's long-glyph cell sizing without using truncated
      // prefixes, whose metrics can include the standalone head width or can
      // reshape unpredictably before the closing control is present.
      const semanticWeights = standaloneWeights.map((standaloneWeight, groupIndex) => {
        if (groupIndex === headGroupIndex) return standaloneWeight;
        const payload = groupPayloads[groupIndex];
        if (!payload.length || !Number.isFinite(headStandaloneWidth)) return standaloneWeight;

        let completeSingleMember = null;
        if (groupIndex < headGroupIndex && structure.hasReverse) {
          completeSingleMember = [0xF199A, ...payload, 0xF199B, ...headPayload];
        } else if (groupIndex > headGroupIndex && structure.hasForward) {
          completeSingleMember = [...headPayload, 0xF1997, ...payload, 0xF1998];
        }
        if (!completeSingleMember) return standaloneWeight;

        const completeWidth = measuredCanonicalWidth(completeSingleMember);
        const contribution = Number(completeWidth) - Number(headStandaloneWidth);
        const ratio = contribution / Math.max(1, standaloneWeight);

        // Unsupported fonts expose the long controls as ordinary tofu cells;
        // that makes the apparent contribution roughly three times the member
        // width. Reject such metrics and retain the actual member-glyph width.
        if (!Number.isFinite(contribution) || contribution <= 0) return standaloneWeight;
        if (!Number.isFinite(ratio) || ratio < 0.35 || ratio > 2.50) return standaloneWeight;
        return Math.max(1, contribution);
      });

      const widths = new Array(groups.length).fill(0);
      const piIsThinLongHead = Number(structure.headCp) === 0xF194D && structure.hasForward;

      if (piIsThinLongHead) {
        // In a shaped long pi, the initial pi is normally only a narrow
        // horizontal head. It is spoken with the complete construction anyway,
        // so reserve a small absolute head region and distribute the remaining
        // width among the contained glyphs. Do not normalize standalone pi to a
        // full ordinary-glyph share, which pushes every member too far right.
        const measuredHead = Number.isFinite(headStandaloneWidth) ? headStandaloneWidth : px * 0.10;
        const thinHeadWidth = resolveLongPiHeadWidthPx(
          px,
          boxWidth,
          measuredHead,
          groups.length,
          configuredLongPiHeadWidthScale
        );
        widths[headGroupIndex] = thinHeadWidth;

        const remainingWidth = Math.max(1, boxWidth - thinHeadWidth);
        const otherWeightTotal = semanticWeights.reduce(
          (sum, weight, index) => index === headGroupIndex ? sum : sum + Math.max(1, weight),
          0
        ) || Math.max(1, groups.length - 1);
        for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
          if (groupIndex === headGroupIndex) continue;
          widths[groupIndex] = remainingWidth * Math.max(1, semanticWeights[groupIndex]) / otherWeightTotal;
        }
      } else {
        const totalWeight = semanticWeights.reduce((sum, weight) => sum + Math.max(1, weight), 0) || groups.length;
        for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
          widths[groupIndex] = boxWidth * Math.max(1, semanticWeights[groupIndex]) / totalWeight;
        }
      }

      const boundaries = [0];
      let accumulated = 0;
      for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
        accumulated += widths[groupIndex];
        boundaries.push(groupIndex === groups.length - 1 ? boxWidth : accumulated);
      }

      const layout = new Array(canonicalCps.length);
      for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
        const left = Math.max(0, Math.min(boxWidth, Number(boundaries[groupIndex]) || 0));
        const right = Math.max(left + 1, Math.min(boxWidth, Number(boundaries[groupIndex + 1]) || boxWidth));
        for (const canonicalIndex of groups[groupIndex]) {
          const span = spans?.[canonicalIndex] || {};
          layout[canonicalIndex] = {
            componentIndex: canonicalIndex,
            cp: Number(canonicalCps[canonicalIndex]),
            x: left,
            y: 0,
            width: Math.max(1, right - left),
            height: boxHeight,
            renderStart: Number.isInteger(Number(span.renderStart)) ? Number(span.renderStart) : null,
            renderEnd: Number.isInteger(Number(span.renderEnd)) ? Number(span.renderEnd) : null,
            semanticGroupIndex: groupIndex,
            semanticRole: groupIndex < headGroupIndex
              ? 'reverse-member'
              : (groupIndex === headGroupIndex ? 'head' : 'forward-member')
          };
        }
      }
      return layout.every(Boolean) ? layout : null;
    }

    // A mixed cartouche is an ASCII/alias OpenType shaping program. Measuring
    // its unfinished prefixes measures different glyphs (and sometimes raw
    // Latin letters), not the positions in the complete cartouche.
    // Query the browser's SVG text layout for the intact, identically styled
    // run instead. SVG character extents include the complete ligature cell;
    // canonical spans then merge all the input characters belonging to it.
    function measureMixedCartoucheShapedCells(renderCps, px, family) {
      if (typeof document === 'undefined' || !document.createElementNS || !document.documentElement) return null;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      const text = document.createElementNS(ns, 'text');
      const chars = renderCps.map(cp => String.fromCodePoint(cp));
      const content = chars.join('');
      svg.setAttribute('width', '1');
      svg.setAttribute('height', '1');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:fixed;left:0;top:0;overflow:visible;opacity:0;pointer-events:none;';
      text.setAttribute('x', '0');
      text.setAttribute('y', '0');
      text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      text.style.cssText = 'white-space:pre;direction:ltr;unicode-bidi:isolate;text-anchor:start;letter-spacing:normal;word-spacing:normal;font-kerning:normal;font-variant-ligatures:normal;';
      text.style.font = canvasFontShorthand(px, family);
      // Set kerning after font shorthand, which may reset font-kerning.
      text.style.fontKerning = 'normal';
      text.style.textRendering = __textRendering ?? DEFAULT_TEXT_RENDERING;
      text.textContent = content;
      svg.appendChild(text);
      const parent = document.body || document.documentElement;
      try {
        parent.appendChild(svg);
        ctx.save();
        let canvasWidth;
        try {
          ctx.font = canvasFontShorthand(px, family);
          applyCanvasTextRendering(ctx, __textRendering ?? DEFAULT_TEXT_RENDERING);
          try { ctx.fontKerning = 'normal'; } catch (_) {}
          canvasWidth = Number(ctx.measureText(content).width);
        } finally { ctx.restore(); }
        const svgWidth = Number(text.getComputedTextLength());
        // Never rescale a mismatched shaping result into plausible-looking
        // equal/proportional slices. Prefer a run-level highlight on failure.
        if (!(canvasWidth > 0) || !(svgWidth > 0) ||
            Math.abs(svgWidth - canvasWidth) > Math.max(0.75, canvasWidth * 0.005)) return null;
        const count = text.getNumberOfChars();
        const utf16 = count === content.length;
        if (!utf16 && count !== chars.length) return null;
        let cursor = 0;
        return chars.map(ch => {
          const countForChar = utf16 ? ch.length : 1;
          let left = Infinity, right = -Infinity;
          for (let k = 0; k < countForChar; k++) {
            const index = cursor + k;
            const extent = text.getExtentOfChar(index);
            const start = text.getStartPositionOfChar(index);
            const end = text.getEndPositionOfChar(index);
            const xs = [start.x, end.x];
            if (Number.isFinite(extent.x) && Number.isFinite(extent.width) && extent.width > 0) {
              xs.push(extent.x, extent.x + extent.width);
            }
            if (!xs.every(Number.isFinite)) throw new Error('Invalid shaped character extent');
            left = Math.min(left, ...xs);
            right = Math.max(right, ...xs);
          }
          cursor += countForChar;
          return { left, right };
        });
      } catch (_) {
        return null;
      } finally { svg.remove(); }
    }

    function buildMixedCartoucheAudioGlyphLayout(el, measurement, canonicalCps, renderCps, spans, px, boxWidth, boxHeight) {
      const family = el.fontFamily || FONT_FAMILY_TEXT;
      const cells = measureMixedCartoucheShapedCells(renderCps, px, family);
      const drawOriginX = Number(measurement?.left) || 0;
      const valid = Array.isArray(cells) && cells.length === renderCps.length &&
        Array.isArray(spans) && spans.length === canonicalCps.length &&
        cells.every(cell => Number.isFinite(cell.left) && Number.isFinite(cell.right) && cell.right >= cell.left);
      const wholeRun = () => canonicalCps.map((cp, componentIndex) => ({
        componentIndex, cp: Number(cp), x: 0, y: 0, width: boxWidth, height: boxHeight,
        geometryKind: 'mixed-whole-run-fallback'
      }));
      if (!valid) return wholeRun();
      const clamp = value => Math.max(0, Math.min(boxWidth, value));
      return canonicalCps.map((cp, componentIndex) => {
        const span = spans[componentIndex];
        const start = Number(span?.renderStart), end = Number(span?.renderEnd);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > cells.length) {
          return { componentIndex, cp: Number(cp), x: 0, y: 0, width: boxWidth, height: boxHeight, geometryKind: 'mixed-whole-run-fallback' };
        }
        const selected = cells.slice(start, end);
        const boundary = cells[start]?.left ?? cells[cells.length - 1]?.right ?? 0;
        let left = clamp(drawOriginX + (selected.length ? Math.min(...selected.map(cell => cell.left)) : boundary));
        let right = clamp(drawOriginX + (selected.length ? Math.max(...selected.map(cell => cell.right)) : boundary));
        if (right - left < 1) {
          left = Math.min(left, Math.max(0, boxWidth - 1));
          right = Math.min(boxWidth, left + 1);
        }
        return { componentIndex, cp: Number(cp), x: left, y: 0,
          width: Math.max(1, right - left), height: boxHeight,
          renderStart: start, renderEnd: end, geometryKind: 'mixed-full-context' };
      });
    }

    function buildAdaptedRunAudioGlyphLayout(el, measurement) {
      if (!el || (el.isMixedCartouche && !el.isNumericCartouche) || el.htmlQuotedLiteralsApplied || (el.type !== 'glyph' && el.type !== 'run')) return null;

      const canonicalCps = getElementCanonicalCps(el);
      const renderCps = getElementRenderCps(el);
      const spans = Array.isArray(el.canonicalToRenderSpans)
        ? el.canonicalToRenderSpans
        : null;
      const px = Math.max(1, Number(el.px ?? fontPx) || fontPx);
      const boxWidth = Math.max(1, Number(measurement?.w) || 1);
      const boxHeight = Math.max(1, Number(measurement?.h) || px);

      if (!canonicalCps.length || !renderCps.length) return null;
      if (el.isMixedCartouche) {
        return buildMixedCartoucheAudioGlyphLayout(el, measurement, canonicalCps, renderCps, spans, px, boxWidth, boxHeight);
      }

      // Current forward and reverse long-glyph shaping is contextual. Give
      // every semantic member an explicit font-measured region; silent long
      // controls share the region of the member they visually construct.
      const semanticExtendedGlyphLayout = buildSemanticExtendedGlyphAudioGlyphLayout(
        el,
        canonicalCps,
        spans,
        boxWidth,
        boxHeight
      );
      if (semanticExtendedGlyphLayout) return semanticExtendedGlyphLayout;

      // Identity/direct-UCSUR non-long runs retain their established geometry.
      // The explicit layout below is needed only when a font adapter changed
      // the sequence that was actually measured and drawn.
      if (
        sameAudioGeometryCodepoints(canonicalCps, renderCps) ||
        !spans ||
        spans.length !== canonicalCps.length
      ) return null;

      const family = el.fontFamily || FONT_FAMILY_TEXT;
      const renderChars = renderCps.map(cp => String.fromCodePoint(cp));
      ctx.font = canvasFontShorthand(px, family);

      const prefixAdvances = [0];
      let prefix = '';
      for (const ch of renderChars) {
        prefix += ch;
        const width = Number(ctx.measureText(prefix)?.width);
        prefixAdvances.push(Number.isFinite(width)
          ? Math.max(0, width)
          : prefixAdvances[prefixAdvances.length - 1]);
      }

      const drawOriginX = Math.max(0, Number(measurement?.left) || 0);
      const minimumWidth = Math.max(2, Math.min(boxWidth, px * 0.10));

      return canonicalCps.map((cp, canonicalIndex) => {
        const span = spans[canonicalIndex] || { renderStart: 0, renderEnd: renderCps.length };
        const start = Math.max(0, Math.min(renderCps.length, Number(span.renderStart) || 0));
        const end = Math.max(start, Math.min(renderCps.length, Number(span.renderEnd) || start));
        let left = drawOriginX + (prefixAdvances[start] || 0);
        let right = drawOriginX + (prefixAdvances[end] || prefixAdvances[start] || 0);

        left = Math.max(0, Math.min(boxWidth, left));
        right = Math.max(left, Math.min(boxWidth, right));
        if (right - left < minimumWidth) {
          const center = Math.max(0, Math.min(boxWidth, (left + right) / 2));
          left = Math.max(0, center - minimumWidth / 2);
          right = Math.min(boxWidth, center + minimumWidth / 2);
          if (right - left < 1) {
            left = Math.max(0, Math.min(boxWidth - 1, left));
            right = Math.min(boxWidth, left + 1);
          }
        }

        return {
          componentIndex: canonicalIndex,
          cp: Number(cp),
          x: left,
          y: 0,
          width: Math.max(1, right - left),
          height: boxHeight,
          renderStart: start,
          renderEnd: end
        };
      });
    }

    const measuredLines = [];
    let maxLineW = 0;
    let totalH = 0;

    for (let li = 0; li < linesElements.length; li++) {
      const lineEls = linesElements[li] || [];
      let w = 0;
      let maxAscent = 0;
      let maxDescent = 0;
      const measuredEls = [];
      for (let ei = 0; ei < lineEls.length; ei++) {
        const el = lineEls[ei];
        if (el.type === 'gap') {
          const gapPx = Math.max(0, el.px | 0);
          measuredEls.push({ ...el, _index: ei, m: { w: gapPx, h: 0, ascent: 0, descent: 0, left: 0 } });
          w += gapPx;
          continue;
        }
        if (el.type === 'text') {
          const fam = el.fontFamily || FONT_FAMILY_LITERAL;
          const m = measureTextLike(el.text, el.px ?? fontPx, fam, true);
          measuredEls.push({ ...el, _index: ei, m });
          w += m.w;
          maxAscent = Math.max(maxAscent, m.ascent + haloExtra);
          maxDescent = Math.max(maxDescent, m.descent + haloExtra);
          continue;
        }
        if (el.type === 'glyph') {
          const fam = el.fontFamily || FONT_FAMILY_TEXT;
          const syntheticCp = getSyntheticCornerBracketCodepoint(el);
          const m = syntheticCp != null
            ? measureSyntheticCornerBracket(el.px ?? fontPx, syntheticCp)
            : measureTextLike(getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join(''), el.px ?? fontPx, fam);
          const audioGlyphLayout = buildAdaptedRunAudioGlyphLayout(el, m);
          measuredEls.push({
            ...el,
            ...(audioGlyphLayout ? { audioGlyphLayout } : {}),
            _index: ei,
            m
          });
          w += m.w;
          maxAscent = Math.max(maxAscent, m.ascent + haloExtra);
          maxDescent = Math.max(maxDescent, m.descent + haloExtra);
          continue;
        }
        if (el.type === 'run') {
          const fam = el.fontFamily || FONT_FAMILY_TEXT;
          const chars = getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join('');
          const syntheticCp = getSyntheticCornerBracketCodepoint(el);
          const m = syntheticCp != null
            ? measureSyntheticCornerBracket(el.px ?? fontPx, syntheticCp)
            : measureTextLike(chars, el.px ?? fontPx, fam, !!el.htmlQuotedLiteralsApplied, !!(el.isMixedCartouche || el.htmlQuotedLiteralsApplied));
          const audioGlyphLayout = buildAdaptedRunAudioGlyphLayout(el, m);
          measuredEls.push({
            ...el,
            ...(audioGlyphLayout ? { audioGlyphLayout } : {}),
            _index: ei,
            m
          });
          w += m.w;
          maxAscent = Math.max(maxAscent, m.ascent + haloExtra);
          maxDescent = Math.max(maxDescent, m.descent + haloExtra);
          continue;
        }
        if (el.type === 'cartouche') {
          measuredEls.push({ ...el, _index: ei, m: { w: el.w|0, h: el.h|0, ascent: el.ascent ?? Math.ceil((el.h|0)*0.7), descent: el.descent ?? Math.ceil((el.h|0)*0.3), left: 0 } });
          w += (el.w | 0);
          const a0 = el.ascent ?? Math.ceil((el.h | 0) * 0.7);
          const d0 = el.descent ?? Math.ceil((el.h | 0) * 0.3);
          // Use real cartouche ink extents, including descending tally marks.
          // The previous per-em cap could position the following line on top
          // of tallies that extended below the cartouche baseline.
          maxAscent = Math.max(maxAscent, a0 + haloExtra);
          maxDescent = Math.max(maxDescent, d0 + haloExtra);
          continue;
        }
      }
      const lineBoxH = measuredLineBoxHeight(maxAscent, maxDescent, fontPx);
      measuredLines.push({ lineIndex: li, measuredEls, w, lineBoxH, maxAscent, maxDescent });
      maxLineW = Math.max(maxLineW, w);
      totalH += lineBoxH;
    }
    totalH += Math.max(0, (measuredLines.length - 1) * lineGap);

    const plan = {
      widthPx: Math.max(1, Math.ceil(maxLineW + pad * 2)),
      heightPx: Math.max(1, Math.ceil(totalH + pad * 2)),
      contentWidthPx: Math.max(0, Math.ceil(maxLineW)),
      contentHeightPx: Math.max(0, Math.ceil(totalH)),
      paddingPx: pad,
      lineGapPx: lineGap,
      fontPx,
      align: config?.layout?.align || 'left',
      textRendering: __textRendering ?? DEFAULT_TEXT_RENDERING,
      fillStyle: config?.paint?.fillStyle || null,
      halo: {
        enabled: haloOn,
        color: config?.paint?.halo?.color || null,
        widthPx: haloWidthPx,
        extraPx: haloExtra
      },
      lines: []
    };

    let y = pad;
    for (const L of measuredLines) {
      const f = alignFactorFromMode(config?.layout?.align || 'left');
      const lineOffset = Math.max(0, (maxLineW - L.w) * f);
      let x = pad + lineOffset;
      const baselineYPx = y + L.maxAscent;
      const outLine = {
        lineIndex: L.lineIndex,
        xPx: pad + lineOffset,
        yPx: y,
        widthPx: L.w,
        heightPx: L.lineBoxH,
        baselineYPx,
        ascentPx: L.maxAscent,
        descentPx: L.maxDescent,
        runs: []
      };
      for (const el of L.measuredEls) {
        if (el.type === 'gap') {
          x += Math.max(0, el.px | 0);
          continue;
        }
        const m = el.m || { w: 0, h: 0, ascent: 0, descent: 0, left: 0 };
        const drawX = x + (m.left ?? 0);
        const drawYPx = el.type === 'cartouche'
          ? (baselineYPx - ((el.baselineY != null) ? (el.baselineY | 0) : Math.floor((el.h | 0) * 0.75)))
          : (baselineYPx - (m.ascent ?? 0));
        const fontFamily = el.fontFamily || (el.type === 'text' ? FONT_FAMILY_LITERAL : (el.type === 'cartouche' ? FONT_FAMILY_CARTOUCHE : FONT_FAMILY_TEXT));
        const fontRole = inferFontRole(el);
        const encodedText = el.type === 'text'
          ? String(el.text || '')
          : el.type === 'glyph'
            ? getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join('')
            : el.type === 'run'
              ? getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join('')
              : null;
        outLine.runs.push({
          id: `L${L.lineIndex}R${el._index}`,
          lineIndex: L.lineIndex,
          runIndex: el._index,
          kind: el.type,
          renderMode: classifyRenderMode(el),
          fontRole,
          fontFamily,
          fontPx: el.px ?? fontPx,
          textRendering: __textRendering ?? DEFAULT_TEXT_RENDERING,
          xPx: x,
          drawXPx: drawX,
          yPx: drawYPx,
          baselineYPx,
          widthPx: m.w ?? (el.w | 0) ?? 0,
          heightPx: el.type === 'cartouche' ? (el.h | 0) : (m.h ?? 0),
          ascentPx: m.ascent ?? 0,
          descentPx: m.descent ?? 0,
          sourceText: (typeof el.sourceText === 'string') ? el.sourceText : (el.type === 'text' ? String(el.text || '') : null),
          sourceStart: Number.isFinite(Number(el.sourceStart)) ? Number(el.sourceStart) : null,
          sourceEnd: Number.isFinite(Number(el.sourceEnd)) ? Number(el.sourceEnd) : null,
          sourceKind: (typeof el.sourceKind === 'string') ? el.sourceKind : null,
          sourceSegmentIndex: Number.isFinite(Number(el.sourceSegmentIndex)) ? Number(el.sourceSegmentIndex) : null,
          ...(el.htmlQuotedLiteralsApplied ? {htmlQuotedLiteralsApplied:true,literalText:el.literalText,
            htmlReferenceUnsupportedCodepoints:el.htmlReferenceUnsupportedCodepoints.slice(),literalSections:el.literalSections.slice()} : {}),
          ...(el.htmlCartoucheReferencesApplied ? {htmlCartoucheReferencesApplied:true,
            htmlReferenceUnsupportedCodepoints:el.htmlReferenceUnsupportedCodepoints.slice(),literalSections:el.literalSections.slice()} : {}),
          ...(el.scientificAliasesApplied != null ? {scientificAliasesApplied:el.scientificAliasesApplied,
            scientificAliasUnsupportedCodepoints:el.scientificAliasUnsupportedCodepoints.slice(),
            unaliasedRenderCps:el.unaliasedRenderCps.slice()} : {}),
          ...(el.isMixedCartouche ? { isMixedCartouche:true, isNumericCartouche:!!el.isNumericCartouche,
            literalHead:el.literalHead ?? null, headGlyph:el.headGlyph ?? null,
            literalTail:el.literalTail ?? null, tailGlyph:el.tailGlyph ?? null,
            literalTailSpan:el.literalTailSpan ? {...el.literalTailSpan} : null,
            headAndColonSpan:el.headAndColonSpan ? {...el.headAndColonSpan} : null,
            numericSourceIndices:el.numericSourceIndices?.slice() || null,
            displayedToFullCanonicalIndices:el.displayedToFullCanonicalIndices?.slice() || null,
            fullNumericCanonicalCps:el.fullNumericCanonicalCps?.slice() || null,
            cartoucheProperName:el.cartoucheProperName || null,
            literalHeadSpan:el.literalHeadSpan ? {...el.literalHeadSpan} : null,
            literalCharacterSpans:el.literalCharacterSpans?.map(x=>({...x})) || null,
            numericSemantic:el.numericSemantic || null, numericSemanticGroups:el.numericSemanticGroups?.map(x=>({...x})) || null } : {}),
          audioText: (typeof el.audioText === 'string') ? el.audioText : null,
          sourceTransform: (typeof el.sourceTransform === 'string') ? el.sourceTransform : null,
          encodedText,
          canonicalEncodedText: (el.type === 'glyph' || el.type === 'run')
            ? getElementCanonicalCps(el).map(cp => String.fromCodePoint(cp)).join('')
            : null,
          cps: (el.type === 'glyph' || el.type === 'run') ? getElementCanonicalCps(el).slice() : (Array.isArray(el.cps) ? el.cps.slice() : null),
          canonicalCps: (el.type === 'glyph' || el.type === 'run' || el.type === 'cartouche') ? getElementCanonicalCps(el).slice() : null,
          renderCps: (el.type === 'glyph' || el.type === 'run') ? getElementRenderCps(el).slice() : (Array.isArray(el.renderCps) ? el.renderCps.slice() : null),
          canonicalFullCps: Array.isArray(el.canonicalFullCps) ? el.canonicalFullCps.slice() : null,
          renderFullCps: Array.isArray(el.renderFullCps) ? el.renderFullCps.slice() : null,
          canonicalToRenderSpans: Array.isArray(el.canonicalToRenderSpans) ? el.canonicalToRenderSpans.map(item => ({ ...item })) : null,
          ...(getSyntheticCornerBracketCodepoint(el) != null ? {
            syntheticCornerBrackets: Array.isArray(el.syntheticCornerBrackets) ? el.syntheticCornerBrackets.map(item => ({ ...item })) : [],
            syntheticCornerBracket: true,
            syntheticCornerBracketCp: getSyntheticCornerBracketCodepoint(el)
          } : {}),
          renderAdapterId: el.renderAdapterId || DEFAULT_FONT_RENDER_ADAPTER_ID,
          requestedRenderAdapterId: el.requestedRenderAdapterId || el.renderAdapterId || DEFAULT_FONT_RENDER_ADAPTER_ID,
          longGlyphPresentation: normalizeLongGlyphPresentation(el.longGlyphPresentation),
          audioSourceCps: Array.isArray(el.audioSourceCps) ? el.audioSourceCps.slice() : null,
          audioSourceIndices: Array.isArray(el.audioSourceIndices) ? el.audioSourceIndices.slice() : null,
          audioGlyphLayout: Array.isArray(el.audioGlyphLayout) ? el.audioGlyphLayout.map(item => ({ ...item })) : null,
          manualTallies: Array.isArray(el.manualTallies) ? el.manualTallies.slice() : null,
          manualTallyLayout: cloneManualTallyLayout(el.manualTallyLayout),
          manualTallyLiftPx: Number.isFinite(Number(el.manualTallyLiftPx)) ? Number(el.manualTallyLiftPx) : 0,
          manualTallySmallFontMaxPx: Number.isFinite(Number(el.manualTallySmallFontMaxPx)) ? Number(el.manualTallySmallFontMaxPx) : 12,
          imageAlt: el.imageAlt || null,
          isQuoted: !!el.isQuoted,
          interpretedQuote: !!el.interpretedQuote,
          quoteOpenChar: (typeof el.quoteOpenChar === 'string') ? el.quoteOpenChar : null,
          quoteCloseChar: (typeof el.quoteCloseChar === 'string') ? el.quoteCloseChar : null,
          isUnrecognized: !!el.isUnrecognized,
          unknownDisplay: el.unknownDisplay ? { ...el.unknownDisplay } : null,
          fillStyle: config?.paint?.fillStyle || null,
          halo: { ...(config?.paint?.halo || {}) },
          _element: clonePlanElement(el)
        });
        x += (m.w ?? 0);
      }
      plan.lines.push(outLine);
      y += L.lineBoxH;
      if (L.lineIndex < measuredLines.length - 1) y += lineGap;
    }
    nanpaDebugEmit("render-plan:built", {
      widthPx: plan.widthPx,
      heightPx: plan.heightPx,
      lineCount: plan.lines.length,
      runs: (plan.lines || []).flatMap(line => (line.runs || []).map(run => ({
        id: run.id,
        lineIndex: run.lineIndex,
        kind: run.kind,
        fontRole: run.fontRole,
        fontFamily: run.fontFamily,
        sourceText: run.sourceText,
        sourceStart: run.sourceStart,
        sourceEnd: run.sourceEnd,
        encodedText: run.encodedText,
        cps: Array.isArray(run.cps) ? nanpaDebugCps(run.cps) : null,
        element: nanpaDebugElementSummary(run._element)
      })))
    });
    return plan;
  }

  function drawRenderRunToCanvas(run, { supersampleScale = 8, downsample = false } = {}) {
    if (!run || !run._element) throw new Error('renderRunToNewCanvas requires a run object returned by buildRenderPlan().');
    const scale = Math.max(1, Number(supersampleScale) || 1);
    const el = run._element;
    const textRendering = normalizeTextRendering(run.textRendering) ?? DEFAULT_TEXT_RENDERING;
    const syntheticCornerCp = getSyntheticCornerBracketCodepoint(el);
    const baseW = Math.max(1, Math.ceil(Number(run.widthPx || el.w || 1)));
    const baseH = Math.max(1, Math.ceil(
      syntheticCornerCp != null
        ? Math.max(Number(run.heightPx || 0), Number(run.ascentPx || 0) + Number(run.descentPx || 0), Number(run.fontPx || 1))
        : Number(run.heightPx || el.h || run.fontPx || 1)
    ));
    const drawW = Math.max(1, Math.ceil(baseW * scale));
    const drawH = Math.max(1, Math.ceil(baseH * scale));
    const c = document.createElement('canvas');
    c.width = drawW;
    c.height = drawH;
    const ctx = c.getContext('2d', { alpha: true });
    ctx.clearRect(0, 0, drawW, drawH);
    const fillCss = run.fillStyle || document.getElementById('fgPick')?.value || '#000000';
    if (syntheticCornerCp != null) {
      const px = Math.max(1, Number(run.fontPx || el.px || 16) * scale);
      const baseline = Math.round(Number(run.ascentPx || Math.ceil((run.fontPx || 16) * 0.8)) * scale);
      drawSyntheticCornerBracket(ctx, syntheticCornerCp, 0, baseline, {
        fontPx: px,
        widthPx: Number(run.widthPx || baseW) * scale,
        heightPx: Number(run.heightPx || Math.max(1, (run.fontPx || 16) * 0.76)) * scale,
        fillCss,
        halo: run.halo ? {
          ...run.halo,
          widthPx: Math.max(0, Number(run.halo.widthPx || 0)) * scale
        } : null
      });
    } else if (el.type === 'cartouche' && el.canvas) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(el.canvas, 0, 0, drawW, drawH);
    } else if (el.type === 'text') {
      const fam = run.fontFamily || FONT_FAMILY_LITERAL;
      const px = Math.max(1, Math.round((run.fontPx || 16) * scale));
      const baseline = Math.round((run.ascentPx || Math.ceil((run.fontPx || 16) * 0.8)) * scale);
      if (run.isUnrecognized || el.isUnrecognized) {
        drawUnknownOutlineBox(ctx, 0, baseline, {
          ascent: baseline,
          descent: Math.max(0, drawH - baseline),
          w: drawW,
          h: drawH,
        }, (run.unknownDisplay || el.unknownDisplay || getUnknownTextDisplay()), fillCss);
      }
      if (typeof __bridgeDrawTextWithOptionalHalo === 'function') {
        __bridgeDrawTextWithOptionalHalo(ctx, String(el.text || ''), 0, baseline, { px, fontFamily: fam, fillCss, cartoucheScaleFontPx: run.fontPx || el.px || 16, textRendering });
      } else {
        ctx.font = canvasFontShorthand(px, fam, run.fontPx || el.px || 16);
        ctx.textBaseline = 'alphabetic';
        applyCanvasTextRendering(ctx, textRendering);
        ctx.fillStyle = fillCss;
        ctx.fillText(String(el.text || ''), 0, baseline);
      }
    } else if (el.type === 'glyph' || el.type === 'run') {
      const fam = run.fontFamily || FONT_FAMILY_TEXT;
      const px = Math.max(1, Math.round((run.fontPx || 16) * scale));
      const baseline = Math.round((run.ascentPx || Math.ceil((run.fontPx || 16) * 0.8)) * scale);
      const chars = getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join('');
      if (typeof __bridgeDrawTextWithOptionalHalo === 'function') {
        __bridgeDrawTextWithOptionalHalo(ctx, chars, 0, baseline, { px, fontFamily: fam, fillCss, cartoucheScaleFontPx: run.fontPx || el.px || 16, textRendering });
      } else {
        ctx.font = canvasFontShorthand(px, fam, run.fontPx || el.px || 16);
        ctx.textBaseline = 'alphabetic';
        applyCanvasTextRendering(ctx, textRendering);
        ctx.fillStyle = fillCss;
        ctx.fillText(chars, 0, baseline);
      }
    } else {
      throw new Error(`Unsupported run kind for rasterization: ${el.type}`);
    }
    if (!downsample || scale === 1) return c;
    const out = document.createElement('canvas');
    out.width = baseW;
    out.height = baseH;
    const outCtx = out.getContext('2d', { alpha: true });
    outCtx.imageSmoothingEnabled = true;
    outCtx.clearRect(0, 0, baseW, baseH);
    outCtx.drawImage(c, 0, 0, baseW, baseH);
    return out;
  }


  function ucsurAstFromLines(lines) {
    const normalized = Array.isArray(lines) ? lines : [];
    return {
      type: 'document',
      normalizedInput: '',
      lines: normalized.map((line, index) => {
        const children = [];
        if (typeof line === 'string') {
          children.push({ kind: 'rawUcsur', cps: Array.from(line).map(ch => ch.codePointAt(0)) });
        } else if (Array.isArray(line)) {
          if (line.every(v => typeof v === 'number')) children.push({ kind: 'rawUcsur', cps: line.slice() });
          else for (const item of line) {
            if (Array.isArray(item) && item.every(v => typeof v === 'number')) children.push({ kind: 'rawUcsur', cps: item.slice() });
            else if (item && item.kind === 'image') children.push(item);
            else if (item && item.kind === 'rawUcsur') children.push(item);
          }
        }
        return { type: 'line', index, children };
      })
    };
  }


  /* ============================================================
     Optional hexadecimal numeric syntax (isolated from decimal)
     ============================================================ */
  const HEX_NUMERIC_CP = Object.freeze({
    nanpa: 0xF193D,
    nasa: 0xF193E,
    noka: 0xF1943,
    suno: 0xF1964,
    tenpo: 0xF196B,
    toki: 0xF196C,
    colon: 0xF199D,
    nena: 0xF1940,
    e: 0xF1909,
    en: 0xF190A,
    esun: 0xF190B,
    kule: 0xF191E,
    ala: 0xF1902,
    ike: 0xF190D,
    uta: 0xF1970,
    open: 0xF1947,
    ijo: 0xF190C,
    wan: 0xF1973,
    tu: 0xF196E,
    seli: 0xF1957,
    awen: 0xF1908,
    luka: 0xF192D,
    utala: 0xF1971,
    mun: 0xF193A,
    pipi: 0xF1951,
    jo: 0xF1913,
    jan: 0xF1911,
    lawa: 0xF1924,
    ma: 0xF1930,
    mani: 0xF1932,
    pakala: 0xF1948,
    pan: 0xF194B,
    sike: 0xF195C,
    sama: 0xF1956,
    tan: 0xF1967
  });

  const HEX_STRICT_DIGIT_SYLLABLE = Object.freeze({
    "0":"NI", "1":"WE", "2":"TE", "3":"SE", "4":"NA",
    "5":"LE", "6":"NU", "7":"ME", "8":"PE", "9":"JE",
    "A":"JA", "B":"LA", "C":"MA", "D":"PA", "E":"SA", "F":"TA"
  });
  const HEX_RELAXED_DIGIT_SYLLABLE = Object.freeze({
    ...HEX_STRICT_DIGIT_SYLLABLE,
    "1":"WA", "2":"TU", "5":"LU", "7":"MU", "8":"PI", "9":"JO"
  });
  // Keep legacy SI input for hex E, but emit the canonical SA syllable.
  const HEX_SYLLABLE_TO_DIGIT_STRICT = Object.freeze({
    ...Object.fromEntries(Object.entries(HEX_STRICT_DIGIT_SYLLABLE).map(([digit, syllable]) => [syllable, digit])),
    SI: "E"
  });
  const HEX_SYLLABLE_TO_DIGIT_RELAXED = Object.freeze({
    ...Object.fromEntries(Object.entries(HEX_RELAXED_DIGIT_SYLLABLE).map(([digit, syllable]) => [syllable, digit])),
    SI: "E"
  });
  const HEX_ABBREVIATED_WORD_TO_DIGIT = Object.freeze({
    ijo:"0", wan:"1", tu:"2", seli:"3", awen:"4", luka:"5", utala:"6", mun:"7", pipi:"8", jo:"9",
    jan:"A", lawa:"B", ma:"C", mani:"C", pakala:"D", pan:"D", sike:"E", sama:"E", tan:"F"
  });

  function isAsciiHexDigit(ch) {
    return /^[0-9A-Fa-f]$/.test(String(ch ?? ""));
  }

  function isAsciiLetter(ch) {
    return /^[A-Za-z]$/.test(String(ch ?? ""));
  }

  function cloneHexSemantic(semantic) {
    if (!semantic || semantic.kind !== "hex") return null;
    return {
      kind: "hex",
      sourceType: semantic.sourceType || null,
      sourceText: typeof semantic.sourceText === "string" ? semantic.sourceText : null,
      parts: Array.from(semantic.parts || []).map(part => ({ ...part })),
      digits: String(semantic.digits || "").toUpperCase()
    };
  }

  function hexGroupingSizes(length) {
    const n = Math.max(0, Math.trunc(Number(length) || 0));
    if (n <= 0) return [];
    if (n <= 3) return [n];
    const out = [];
    let remaining = n;
    while (remaining > 3) {
      out.push(2);
      remaining -= 2;
    }
    out.push(remaining);
    return out;
  }

  function hexGroupDigitRun(digitRun) {
    const digits = String(digitRun ?? "").toUpperCase();
    if (!digits || !/^[0-9A-F]+$/.test(digits)) return null;
    const sizes = hexGroupingSizes(digits.length);
    const groups = [];
    let pos = 0;
    for (const size of sizes) {
      groups.push(digits.slice(pos, pos + size));
      pos += size;
    }
    return groups;
  }

  function makeHexSemantic(parts, sourceType = null, sourceText = null) {
    const normalized = [];
    let digits = "";
    for (const part of (parts || [])) {
      if (!part || typeof part !== "object") continue;
      if (part.kind === "digits") {
        const run = String(part.digits ?? "").toUpperCase();
        if (!run || !/^[0-9A-F]+$/.test(run)) return null;
        normalized.push({ kind: "digits", digits: run });
        digits += run;
      } else if (part.kind === "delimiter") {
        normalized.push({
          kind: "delimiter",
          char: typeof part.char === "string" && part.char.length ? part.char : null
        });
      } else {
        return null;
      }
    }
    if (!digits) return null;
    if (!normalized.length || normalized[0].kind !== "digits") return null;
    return { kind: "hex", sourceType, sourceText, parts: normalized, digits };
  }

  // Hash syntax: # begins the hexadecimal run. Hex digits are consumed;
  // whitespace/newline or an ASCII letter outside A-F terminates the run.
  // Every other non-hex character is preserved as one NENE no-value spacer.
  function parseHexHashAt(text, start = 0) {
    const s = String(text ?? "");
    const index = Math.max(0, Number(start) | 0);
    if (s[index] !== "#") return null;
    if (!isAsciiHexDigit(s[index + 1])) return null;

    const parts = [];
    let currentDigits = "";
    let digitCount = 0;
    let i = index + 1;

    const flushDigits = () => {
      if (!currentDigits) return;
      parts.push({ kind: "digits", digits: currentDigits.toUpperCase() });
      currentDigits = "";
    };

    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) break;
      if (isAsciiHexDigit(ch)) {
        currentDigits += ch;
        digitCount += 1;
        i += 1;
        continue;
      }
      if (isAsciiLetter(ch)) break;

      flushDigits();
      parts.push({ kind: "delimiter", char: ch });
      i += 1;
    }
    flushDigits();
    if (digitCount === 0) return null;

    const semantic = makeHexSemantic(parts, "hash", s.slice(index, i));
    if (!semantic) return null;
    return { kind: "hex", index, end: i, hexSemantic: semantic };
  }

  function findHexHashSequences(text) {
    const s = String(text ?? "");
    if (!s) return [];
    const out = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "#") continue;
      const hit = parseHexHashAt(s, i);
      if (!hit) continue;
      out.push(hit);
      i = Math.max(i, hit.end - 1);
    }
    return out;
  }

  function validateHexStructuredTokenSequence(tokens, sourceType = null, sourceText = null) {
    const seq = Array.from(tokens || []);
    if (!seq.length || seq[0]?.kind !== "digit") return null;
    const parts = [];
    let run = [];

    function flushRun() {
      if (!run.length) return true;
      const groups = [];
      let group = [];
      for (const token of run) {
        if (token.kind === "digit") {
          group.push(String(token.digit || "").toUpperCase());
          continue;
        }
        if (token.kind !== "generated" || !group.length) return false;
        groups.push(group.join(""));
        group = [];
      }
      if (!group.length) return false;
      groups.push(group.join(""));
      const digits = groups.join("");
      // New canonical form: one uninterrupted digit run, with no implicit Eke.
      // When legacy generated grouping tokens occur, preserve the historical
      // two-digit grouping validation rather than accepting arbitrary breaks.
      if (groups.length > 1) {
        const expected = hexGroupDigitRun(digits);
        if (!expected || expected.length !== groups.length) return false;
        for (let i = 0; i < groups.length; i++) {
          if (groups[i] !== expected[i]) return false;
        }
      }
      parts.push({ kind: "digits", digits });
      run = [];
      return true;
    }

    for (const token of seq) {
      if (token.kind === "delimiter") {
        if (run.length && !flushRun()) return null;
        if (!parts.length) return null;
        parts.push({ kind: "delimiter", char: token.char || null });
        continue;
      }
      run.push(token);
    }
    if (run.length && !flushRun()) return null;
    return makeHexSemantic(parts, sourceType, sourceText);
  }

  function hexProperNameToSemantic(raw, { relaxedParsing = false } = {}) {
    const source = String(raw ?? "").trim();
    if (!source || !/^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(source)) return null;
    const compact = source.replace(/[ \t]+/g, "");
    if (!/^nasa/i.test(compact)) return null;
    let body = compact.slice(4);
    if (!body || !/[nN]$/.test(body)) return null;
    body = body.slice(0, -1).toUpperCase();
    if (!body) return null;

    const syllableMap = relaxedParsing
      ? { ...HEX_SYLLABLE_TO_DIGIT_STRICT, ...HEX_SYLLABLE_TO_DIGIT_RELAXED }
      : HEX_SYLLABLE_TO_DIGIT_STRICT;
    const tokens = [];
    let i = 0;
    while (i < body.length) {
      if (body.startsWith("NENE", i)) {
        tokens.push({ kind: "delimiter", char: null });
        i += 4;
        continue;
      }
      if (body.startsWith("NEKE", i)) {
        tokens.push({ kind: "generated" });
        i += 4;
        continue;
      }
      if (i + 2 > body.length) return null;
      const syllable = body.slice(i, i + 2);
      const digit = syllableMap[syllable];
      if (digit == null) return null;
      tokens.push({ kind: "digit", digit });
      i += 2;
    }
    return validateHexStructuredTokenSequence(tokens, "properName", source);
  }

  function findHexProperNameSequences(text, { relaxedParsing = false } = {}) {
    const s = String(text ?? "");
    if (!s) return [];
    const hits = [];
    const lineRe = /[^\r\n]+/g;
    let lineMatch;
    while ((lineMatch = lineRe.exec(s)) !== null) {
      const line = lineMatch[0];
      const lineStart = lineMatch.index | 0;
      const words = [];
      const wordRe = /[A-Za-z]+/g;
      let wm;
      while ((wm = wordRe.exec(line)) !== null) {
        words.push({ raw: wm[0], start: lineStart + wm.index, end: lineStart + wm.index + wm[0].length });
      }
      for (let i = 0; i < words.length; i++) {
        const first = words[i];
        if (!/^nasa/i.test(first.raw) || !/^[A-Z]/.test(first.raw)) continue;
        let best = null;
        let bestJ = -1;
        const maxJ = Math.min(words.length - 1, i + 30);
        for (let j = i; j <= maxJ; j++) {
          if (j > i && !/^[A-Z]/.test(words[j].raw)) break;
          const rawSpan = s.slice(first.start, words[j].end);
          if (!/^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(rawSpan)) continue;
          const semantic = hexProperNameToSemantic(rawSpan, { relaxedParsing });
          if (!semantic) continue;
          best = { kind: "hex", index: first.start, end: words[j].end, hexSemantic: semantic };
          bestJ = j;
        }
        if (best) {
          hits.push(best);
          i = bestJ;
        }
      }
    }
    return hits;
  }

  function tokenizeHexCartoucheSource(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return null;
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      if (/\s/.test(s[i])) { i += 1; continue; }
      if (s[i] === ":") { tokens.push(":"); i += 1; continue; }
      if (/[A-Za-z]/.test(s[i])) {
        const start = i;
        while (i < s.length && /[A-Za-z]/.test(s[i])) i += 1;
        tokens.push(s.slice(start, i).toLowerCase());
        continue;
      }
      return null;
    }
    return tokens;
  }

  function hexFullDigitPatterns({ relaxedParsing = false } = {}) {
    const joinWords = ["e", "en", "esun"];
    const nWords = ["nena", "nasa"];
    const out = [];
    const add = (digit, a, bs) => {
      for (const b of (Array.isArray(bs) ? bs : [bs])) out.push({ digit, words: [a, b] });
    };
    for (const n of nWords) add("0", n, "ijo");
    add("1", "wan", joinWords);
    add("2", "tu", joinWords);
    add("3", "seli", joinWords);
    for (const n of nWords) add("4", n, "awen");
    add("5", "luka", joinWords);
    for (const n of nWords) add("6", n, "utala");
    add("7", "mun", joinWords);
    add("8", "pipi", joinWords);
    add("9", "jo", joinWords);
    if (relaxedParsing) {
      add("1", "wan", "ala");
      add("2", "tu", "uta");
      add("5", "luka", "uta");
      add("7", "mun", "uta");
      add("8", "pipi", "ike");
      add("9", "jo", "open");
    }
    add("A", "jan", "ala");
    add("B", "lawa", "ala");
    // Recognize both historical and canonical glyph pairs; output only canonical.
    add("C", "ma", "ala");
    add("C", "mani", "ala");
    add("D", "pakala", "ala");
    add("D", "pan", "ala");
    // Old SI is sike+ike. The short-lived r02 SA form sama+ike is also
    // accepted as a legacy alias, but only sama+ala is generated from now on.
    add("E", "sama", "ala");
    add("E", "sike", "ike");
    add("E", "sama", "ike");
    add("F", "tan", "ala");
    return out;
  }

  function hexCartoucheTokensToSemantic(tokensInput, { relaxedParsing = false, sourceText = null, preferAbbreviated = false } = {}) {
    const tokens = Array.from(tokensInput || []).map(v => String(v).toLowerCase());
    if (tokens.length < 3 || tokens[0] !== "nasa" || tokens[tokens.length - 1] !== "nasa") return null;
    let start = 1;
    if (tokens[start] === ":") start += 1; // optional on input; canonical output always includes it
    const body = tokens.slice(start, -1);
    if (!body.length) return null;

    function tryAbbreviatedHexCartouche() {
      const structured = [];
      for (const word of body) {
        if (word === "kule") { structured.push({ kind: "generated" }); continue; }
        if (word === "e") { structured.push({ kind: "delimiter", char: null }); continue; }
        const digit = HEX_ABBREVIATED_WORD_TO_DIGIT[word];
        if (digit == null) return null;
        structured.push({ kind: "digit", digit });
      }
      return validateHexStructuredTokenSequence(structured, "cartouche", sourceText);
    }

    // Some strict full digits end in e (for example seli e), while an
    // abbreviated hex cartouche uses e as one NENE source delimiter. The
    // current cartouche display mode therefore supplies the only intentional
    // disambiguation: abbreviated mode tries the abbreviated grammar first.
    if (preferAbbreviated) {
      const abbreviatedSemantic = tryAbbreviatedHexCartouche();
      if (abbreviatedSemantic) return abbreviatedSemantic;
    }

    // Full form first when the display/parser mode is full.
    {
      const structured = [];
      const patterns = hexFullDigitPatterns({ relaxedParsing });
      const isNWord = w => w === "nena" || w === "nasa";
      const isJoinWord = w => w === "e" || w === "en" || w === "esun";
      let i = 0;
      let ok = true;
      while (i < body.length) {
        if (i + 3 < body.length && isNWord(body[i]) && isJoinWord(body[i + 1]) && body[i + 2] === "kule" && isJoinWord(body[i + 3])) {
          structured.push({ kind: "generated" });
          i += 4;
          continue;
        }
        if (i + 3 < body.length && isNWord(body[i]) && isJoinWord(body[i + 1]) && isNWord(body[i + 2]) && isJoinWord(body[i + 3])) {
          structured.push({ kind: "delimiter", char: null });
          i += 4;
          continue;
        }
        let match = null;
        for (const pattern of patterns) {
          if (i + pattern.words.length > body.length) continue;
          if (pattern.words.every((word, offset) => body[i + offset] === word)) {
            match = pattern;
            break;
          }
        }
        if (!match) { ok = false; break; }
        structured.push({ kind: "digit", digit: match.digit });
        i += match.words.length;
      }
      if (ok) {
        const semantic = validateHexStructuredTokenSequence(structured, "cartouche", sourceText);
        if (semantic) return semantic;
      }
    }

    // If abbreviated mode did not already claim an ambiguous form, retain the
    // permissive fallback so unambiguous abbreviated cartouches are accepted
    // while the renderer is configured for full output.
    if (!preferAbbreviated) {
      const abbreviatedSemantic = tryAbbreviatedHexCartouche();
      if (abbreviatedSemantic) return abbreviatedSemantic;
    }
    return null;
  }

  function hexCartoucheSourceToSemantic(raw, opts = {}) {
    const tokens = tokenizeHexCartoucheSource(raw);
    if (!tokens) return null;
    return hexCartoucheTokensToSemantic(tokens, { ...opts, sourceText: String(raw ?? "") });
  }

  function hexFullWordsForDigit(digit, { mode = "uniform", relaxedRendering = false } = {}) {
    const d = String(digit ?? "").toUpperCase();
    if (d === "A") return ["jan", "ala"];
    if (d === "B") return ["lawa", "ala"];
    if (d === "C") return ["mani", "ala"];
    if (d === "D") return ["pan", "ala"];
    if (d === "E") return ["sama", "ala"];
    if (d === "F") return ["tan", "ala"];

    if (relaxedRendering) {
      if (d === "1") return ["wan", "ala"];
      if (d === "2") return ["tu", "uta"];
      if (d === "5") return ["luka", "uta"];
      if (d === "7") return ["mun", "uta"];
      if (d === "8") return ["pipi", "ike"];
      if (d === "9") return ["jo", "open"];
    }

    const nWord = mode === "traditional" ? "nasa" : "nena";
    const eWord = mode === "traditional" ? "esun" : "e";
    if (d === "0") return [nWord, "ijo"];
    if (d === "1") return ["wan", eWord];
    if (d === "2") return ["tu", eWord];
    if (d === "3") return ["seli", eWord];
    if (d === "4") return [nWord, "awen"];
    if (d === "5") return ["luka", eWord];
    if (d === "6") return [nWord, "utala"];
    if (d === "7") return ["mun", eWord];
    if (d === "8") return ["pipi", eWord];
    if (d === "9") return ["jo", eWord];
    return null;
  }

  function hexAbbreviatedWordForDigit(digit) {
    const d = String(digit ?? "").toUpperCase();
    const map = {
      "0":"ijo", "1":"wan", "2":"tu", "3":"seli", "4":"awen", "5":"luka", "6":"utala", "7":"mun", "8":"pipi", "9":"jo",
      "A":"jan", "B":"lawa", "C":"mani", "D":"pan", "E":"sama", "F":"tan"
    };
    return map[d] || null;
  }

  function hexSemanticToTpWords(semantic, { abbreviated = false, mode = "uniform", relaxedRendering = false, startGlyph = null } = {}) {
    const sem = cloneHexSemantic(semantic);
    if (!sem) return null;
    // Hexadecimal has a fixed nasa opener/closer; decimal head overrides do not apply.
    const words = ["nasa", ":"];
    for (const part of sem.parts) {
      if (part.kind === "delimiter") {
        if (abbreviated) words.push("e");
        else words.push("nena", "e", "nena", "e");
        continue;
      }
      // Canonical hexadecimal output never inserts automatic Eke/kule groups.
      // Source delimiters above remain explicit Ene separators.
      for (const digit of part.digits) {
        if (abbreviated) {
          const word = hexAbbreviatedWordForDigit(digit);
          if (!word) return null;
          words.push(word);
        } else {
          const digitWords = hexFullWordsForDigit(digit, { mode, relaxedRendering });
          if (!digitWords) return null;
          words.push(...digitWords);
        }
      }
    }
    words.push("nasa");
    return words;
  }

  function hexTpWordsToCodepoints(words) {
    const out = [];
    for (const word of (words || [])) {
      if (word === ":") { out.push(HEX_NUMERIC_CP.colon); continue; }
      const cp = HEX_NUMERIC_CP[String(word).toLowerCase()];
      if (cp == null) return null;
      out.push(cp);
    }
    return out;
  }

  function hexSemanticToInnerCodepoints(semantic, opts = {}) {
    const words = hexSemanticToTpWords(semantic, opts);
    return words ? hexTpWordsToCodepoints(words) : null;
  }

  function hexSyllableForDigit(digit, relaxedRendering = false) {
    const d = String(digit ?? "").toUpperCase();
    return (relaxedRendering ? HEX_RELAXED_DIGIT_SYLLABLE : HEX_STRICT_DIGIT_SYLLABLE)[d] || null;
  }

  function hexSemanticToProperName(semantic, { relaxedRendering = false } = {}) {
    const sem = cloneHexSemantic(semantic);
    if (!sem) return null;
    const words = ["Nasa"];
    const attachNAndPush = suffix => {
      if (words.length <= 1) return false;
      words[words.length - 1] += "n";
      words.push(suffix);
      return true;
    };

    for (const part of sem.parts) {
      if (part.kind === "delimiter") {
        if (!attachNAndPush("Ene")) return null;
        continue;
      }
      // Use one continuous word per explicit digit run. Legacy Eke groups are
      // accepted on input, but are never generated on output.
      let digitWord = "";
      for (const digit of part.digits) {
        const syllable = hexSyllableForDigit(digit, relaxedRendering);
        if (!syllable) return null;
        digitWord += syllable.toLowerCase();
      }
      if (!digitWord) return null;
      words.push(digitWord[0].toUpperCase() + digitWord.slice(1));
    }
    if (words.length <= 1) return null;
    words[words.length - 1] += "n"; // final numeric terminator N
    return words.join(" ");
  }

  function hexSemanticToCanonicalHash(semantic) {
    const sem = cloneHexSemantic(semantic);
    if (!sem) return null;
    let out = "#";
    for (const part of sem.parts) {
      if (part.kind === "digits") out += part.digits;
      else out += (part.char != null ? part.char : ":");
    }
    return out;
  }

  function parseCompleteHexInput(input, { relaxedParsing = false, preferAbbreviated = false } = {}) {
    const s = String(input ?? "").trim();
    if (!s) return null;
    if (s.startsWith("#")) {
      const hit = parseHexHashAt(s, 0);
      return hit && hit.end === s.length ? hit.hexSemantic : null;
    }
    if (s.startsWith("[") && s.endsWith("]")) {
      return hexCartoucheSourceToSemantic(s.slice(1, -1), { relaxedParsing, preferAbbreviated });
    }
    return hexProperNameToSemantic(s, { relaxedParsing });
  }


  /* ============================================================
     Optional binary numeric syntax (parallel to hexadecimal)
     ============================================================ */
  function isAsciiBinaryDigit(ch) {
    return ch === "0" || ch === "1";
  }

  function cloneBinarySemantic(semantic) {
    if (!semantic || semantic.kind !== "binary") return null;
    return {
      kind: "binary",
      sourceType: semantic.sourceType || null,
      sourceText: typeof semantic.sourceText === "string" ? semantic.sourceText : null,
      parts: Array.from(semantic.parts || []).map(part => ({ ...part })),
      digits: String(semantic.digits || "")
    };
  }

  function makeBinarySemantic(parts, sourceType = null, sourceText = null) {
    const normalized = [];
    let digits = "";
    for (const part of (parts || [])) {
      if (!part || typeof part !== "object") continue;
      if (part.kind === "digits") {
        const run = String(part.digits ?? "");
        if (!run || !/^[01]+$/.test(run)) return null;
        normalized.push({ kind: "digits", digits: run });
        digits += run;
      } else if (part.kind === "delimiter") {
        normalized.push({ kind: "delimiter", char: typeof part.char === "string" && part.char.length ? part.char : null });
      } else {
        return null;
      }
    }
    if (!digits || !normalized.length || normalized[0].kind !== "digits") return null;
    return { kind: "binary", sourceType, sourceText, parts: normalized, digits };
  }

  // Binary prefix syntax deliberately mirrors parseHexHashAt(): lowercase 0b
  // identifies the run, whitespace/newline terminates it, an ASCII letter or
  // non-binary decimal digit terminates it, and other punctuation is retained
  // as one no-value delimiter. Uppercase 0B is intentionally not accepted.
  function parseBinaryPrefixAt(text, start = 0) {
    const s = String(text ?? "");
    const index = Math.max(0, Number(start) | 0);
    if (s.slice(index, index + 2) !== "0b") return null;
    if (!isAsciiBinaryDigit(s[index + 2])) return null;

    const parts = [];
    let currentDigits = "";
    let digitCount = 0;
    let i = index + 2;
    const flushDigits = () => {
      if (!currentDigits) return;
      parts.push({ kind: "digits", digits: currentDigits });
      currentDigits = "";
    };

    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) break;
      if (isAsciiBinaryDigit(ch)) { currentDigits += ch; digitCount += 1; i += 1; continue; }
      // Unlike hex, 2-9 are not valid payload digits and therefore terminate.
      if (/[2-9]/.test(ch) || isAsciiLetter(ch)) break;
      flushDigits();
      parts.push({ kind: "delimiter", char: ch });
      i += 1;
    }
    flushDigits();
    if (digitCount === 0) return null;
    const semantic = makeBinarySemantic(parts, "prefix", s.slice(index, i));
    if (!semantic) return null;
    return { kind: "binary", index, end: i, binarySemantic: semantic };
  }

  function findBinaryPrefixSequences(text) {
    const s = String(text ?? "");
    if (!s) return [];
    const out = [];
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] !== "0" || s[i + 1] !== "b") continue;
      const hit = parseBinaryPrefixAt(s, i);
      if (!hit) continue;
      out.push(hit);
      i = Math.max(i, hit.end - 1);
    }
    return out;
  }

  function validateBinaryStructuredTokenSequence(tokens, sourceType = null, sourceText = null) {
    const seq = Array.from(tokens || []);
    if (!seq.length || seq[0]?.kind !== "digit") return null;
    const parts = [];
    let digits = "";

    function flushDigits() {
      if (!digits) return true;
      parts.push({ kind: "digits", digits });
      digits = "";
      return true;
    }

    for (const token of seq) {
      if (token.kind === "delimiter") {
        if (!digits || !flushDigits()) return null;
        if (!parts.length) return null;
        parts.push({ kind: "delimiter", char: token.char || null });
        continue;
      }
      if (token.kind !== "digit" || (token.digit !== "0" && token.digit !== "1")) return null;
      digits += token.digit;
    }

    if (!digits || !flushDigits()) return null;
    return makeBinarySemantic(parts, sourceType, sourceText);
  }

  function binaryProperNameToSemantic(raw, { relaxedParsing = false } = {}) {
    const source = String(raw ?? "").trim();
    if (!source || !/^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(source)) return null;
    const compact = source.replace(/[ \t]+/g, "");
    if (!/^noka/i.test(compact)) return null;
    let body = compact.slice(4);
    if (!body || !/[nN]$/.test(body)) return null;
    body = body.slice(0, -1).toUpperCase();
    if (!body) return null;
    const syllableMap = relaxedParsing
      ? { NI: "0", WE: "1", WA: "1" }
      : { NI: "0", WE: "1" };
    const tokens = [];
    let i = 0;
    while (i < body.length) {
      if (body.startsWith("NENE", i)) { tokens.push({ kind: "delimiter", char: null }); i += 4; continue; }
      if (i + 2 > body.length) return null;
      const digit = syllableMap[body.slice(i, i + 2)];
      if (digit == null) return null;
      tokens.push({ kind: "digit", digit });
      i += 2;
    }
    return validateBinaryStructuredTokenSequence(tokens, "properName", source);
  }

  function findBinaryProperNameSequences(text, { relaxedParsing = false } = {}) {
    const s = String(text ?? "");
    if (!s) return [];
    const hits = [];
    const lineRe = /[^\r\n]+/g;
    let lineMatch;
    while ((lineMatch = lineRe.exec(s)) !== null) {
      const line = lineMatch[0];
      const lineStart = lineMatch.index | 0;
      const words = [];
      const wordRe = /[A-Za-z]+/g;
      let wm;
      while ((wm = wordRe.exec(line)) !== null) words.push({ raw: wm[0], start: lineStart + wm.index, end: lineStart + wm.index + wm[0].length });
      for (let i = 0; i < words.length; i++) {
        const first = words[i];
        if (!/^noka/i.test(first.raw) || !/^[A-Z]/.test(first.raw)) continue;
        let best = null, bestJ = -1;
        const maxJ = Math.min(words.length - 1, i + 30);
        for (let j = i; j <= maxJ; j++) {
          if (j > i && !/^[A-Z]/.test(words[j].raw)) break;
          const rawSpan = s.slice(first.start, words[j].end);
          if (!/^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(rawSpan)) continue;
          const semantic = binaryProperNameToSemantic(rawSpan, { relaxedParsing });
          if (!semantic) continue;
          best = { kind: "binary", index: first.start, end: words[j].end, binarySemantic: semantic };
          bestJ = j;
        }
        if (best) { hits.push(best); i = bestJ; }
      }
    }
    return hits;
  }

  function binaryCartoucheTokensToSemantic(tokensInput, { relaxedParsing = false, sourceText = null, preferAbbreviated = false } = {}) {
    const tokens = Array.from(tokensInput || []).map(v => String(v).toLowerCase());
    if (tokens.length < 3 || tokens[0] !== "noka" || tokens[tokens.length - 1] !== "noka") return null;
    let start = 1;
    if (tokens[start] === ":") start += 1; // optional on input, canonical output always includes it
    const body = tokens.slice(start, -1);
    if (!body.length) return null;

    function tryAbbreviated() {
      const structured = [];
      for (const word of body) {
        if (word === "e") { structured.push({ kind: "delimiter", char: null }); continue; }
        if (word === "ijo") structured.push({ kind: "digit", digit: "0" });
        else if (word === "wan") structured.push({ kind: "digit", digit: "1" });
        else return null;
      }
      return validateBinaryStructuredTokenSequence(structured, "cartouche", sourceText);
    }
    if (preferAbbreviated) {
      const sem = tryAbbreviated();
      if (sem) return sem;
    }

    {
      const structured = [];
      const patterns = hexFullDigitPatterns({ relaxedParsing }).filter(p => p.digit === "0" || p.digit === "1");
      const isNWord = w => w === "nena" || w === "nasa";
      const isJoinWord = w => w === "e" || w === "en" || w === "esun";
      let i = 0, ok = true;
      while (i < body.length) {
        if (i + 3 < body.length && isNWord(body[i]) && isJoinWord(body[i + 1]) && isNWord(body[i + 2]) && isJoinWord(body[i + 3])) { structured.push({ kind: "delimiter", char: null }); i += 4; continue; }
        let match = null;
        for (const pattern of patterns) {
          if (i + pattern.words.length <= body.length && pattern.words.every((word, offset) => body[i + offset] === word)) { match = pattern; break; }
        }
        if (!match) { ok = false; break; }
        structured.push({ kind: "digit", digit: match.digit });
        i += match.words.length;
      }
      if (ok) {
        const sem = validateBinaryStructuredTokenSequence(structured, "cartouche", sourceText);
        if (sem) return sem;
      }
    }
    if (!preferAbbreviated) return tryAbbreviated();
    return null;
  }

  function binaryCartoucheSourceToSemantic(raw, opts = {}) {
    const tokens = tokenizeHexCartoucheSource(raw);
    if (!tokens) return null;
    return binaryCartoucheTokensToSemantic(tokens, { ...opts, sourceText: String(raw ?? "") });
  }

  function binarySemanticToTpWords(semantic, { abbreviated = false, mode = "uniform", relaxedRendering = false, startGlyph = null } = {}) {
    const sem = cloneBinarySemantic(semantic);
    if (!sem) return null;
    // Binary has a fixed noka opener/closer; decimal head overrides do not apply.
    const words = ["noka", ":"];
    for (const part of sem.parts) {
      if (part.kind === "delimiter") {
        if (abbreviated) words.push("e");
        else words.push("nena", "e", "nena", "e");
        continue;
      }
      const digits = String(part.digits || "");
      if (!digits || !/^[01]+$/.test(digits)) return null;
      for (const digit of digits) {
        if (abbreviated) words.push(digit === "0" ? "ijo" : "wan");
        else {
          const digitWords = hexFullWordsForDigit(digit, { mode, relaxedRendering });
          if (!digitWords) return null;
          words.push(...digitWords);
        }
      }
    }
    words.push("noka");
    return words;
  }

  function binaryTpWordsToCodepoints(words) {
    const out = [];
    for (const word of (words || [])) {
      if (word === ":") { out.push(HEX_NUMERIC_CP.colon); continue; }
      const cp = HEX_NUMERIC_CP[String(word).toLowerCase()];
      if (cp == null) return null;
      out.push(cp);
    }
    return out;
  }

  function binarySemanticToInnerCodepoints(semantic, opts = {}) {
    const words = binarySemanticToTpWords(semantic, opts);
    return words ? binaryTpWordsToCodepoints(words) : null;
  }

  function binarySemanticToProperName(semantic, { relaxedRendering = false } = {}) {
    const sem = cloneBinarySemantic(semantic);
    if (!sem) return null;
    const words = ["Noka"];
    const attachNAndPush = suffix => { if (words.length <= 1) return false; words[words.length - 1] += "n"; words.push(suffix); return true; };
    for (const part of sem.parts) {
      if (part.kind === "delimiter") { if (!attachNAndPush("Ene")) return null; continue; }
      const digits = String(part.digits || "");
      if (!digits || !/^[01]+$/.test(digits)) return null;
      let digitWord = "";
      for (const digit of digits) {
        const syllable = digit === "0" ? "NI" : (relaxedRendering ? "WA" : "WE");
        digitWord += syllable.toLowerCase();
      }
      words.push(digitWord[0].toUpperCase() + digitWord.slice(1));
    }
    if (words.length <= 1) return null;
    words[words.length - 1] += "n";
    return words.join(" ");
  }

  function binarySemanticToCanonicalPrefix(semantic) {
    const sem = cloneBinarySemantic(semantic);
    if (!sem) return null;
    let out = "0b";
    for (const part of sem.parts) {
      if (part.kind === "digits") out += part.digits;
      else out += (part.char != null ? part.char : ":");
    }
    return out;
  }

  function parseCompleteBinaryInput(input, { relaxedParsing = false, preferAbbreviated = false } = {}) {
    const s = String(input ?? "").trim();
    if (!s) return null;
    if (s.startsWith("0b")) {
      const hit = parseBinaryPrefixAt(s, 0);
      return hit && hit.end === s.length ? hit.binarySemantic : null;
    }
    if (s.startsWith("[") && s.endsWith("]")) return binaryCartoucheSourceToSemantic(s.slice(1, -1), { relaxedParsing, preferAbbreviated });
    return binaryProperNameToSemantic(s, { relaxedParsing });
  }

  async function renderAstToNewCanvas(ast, config = {}) {
    return await withScopedRenderConfig(config, async () => {
      if (typeof __bridgeFontsReadyForPx === 'function') await __bridgeFontsReadyForPx(config?.layout?.fontPx ?? (__bridgeGetFontPx ? __bridgeGetFontPx() : 56));
      if (typeof __bridgeWarmUpCanvasFontsOnce === 'function') __bridgeWarmUpCanvasFontsOnce();
      const linesElements = await astToLineElements(ast, config);
      nanpaDebugEmit("render-ast:lines-elements", {
        normalizedInput: ast?.normalizedInput || null,
        lines: linesElements.map(line => line.map(nanpaDebugElementSummary))
      });
      const canvas = document.createElement('canvas');
      const renderFontPx = Math.max(8, Number(config?.layout?.fontPx ?? (__bridgeGetFontPx ? __bridgeGetFontPx() : 56) ?? 56));
      __bridgeRenderAllLinesToCanvas(canvas, linesElements, {
        fontPx: renderFontPx,
        lineGapPx: resolveLineGapPxForLayout(config?.layout || {}, renderFontPx),
        paddingPx: config?.layout?.paddingPx
      });
      return { canvas, ast, linesElements };
    });
  }

  async function renderBlit(targetCanvas, x, y, rendered) {
    const ctx = targetCanvas.getContext('2d', { alpha: true });
    ctx.drawImage(rendered.canvas, Math.round(x || 0), Math.round(y || 0));
    return rendered;
  }

  async function ensureCore() {
    if (__coreReady) return __coreReady;
    __coreReady = (async () => {
      await ensureDomReady();
      buildHiddenScaffold();
      
    

    const elSrStatus = document.getElementById("srStatus");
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
  const pick = document.getElementById("fgPick");
  return normalizeHexColor(pick?.value) ?? "#000000";
}

function setFgHex(hex) {
  const pick = document.getElementById("fgPick");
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
  const pick = document.getElementById("fgPick");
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


const HALO_ENABLED_STORAGE_KEY = "tpHaloEnabled";
const HALO_COLOR_STORAGE_KEY   = "tpHaloHex";

const HALO_WIDTH_STORAGE_KEY   = "tpHaloWidthPx"; // 0 => auto

// default values
const HALO_DEFAULT_WIDTH = 0;

// default values
const HALO_DEFAULT_ENABLED = false;
const HALO_DEFAULT_HEX = "#FFFFFF";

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
  const el = document.getElementById("haloEnable");
  return !!el?.checked;
}

function setHaloEnabled(v) {
  const el = document.getElementById("haloEnable");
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
  const el = document.getElementById("haloWidthSel");
  const n = Math.round(Number(el?.value ?? 0));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function setHaloWidthOverridePx(px){
  const el = document.getElementById("haloWidthSel");
  const n = Math.max(0, Math.round(Number(px) || 0));
  if (el) el.value = String(n);
  saveHaloWidthToStorage(n);
  return n;
}


function updateHaloWidthControlEnabled(){
  const widthEl = document.getElementById("haloWidthSel");
  if (!widthEl) return;
  widthEl.disabled = !getHaloEnabled();
}

function getHaloHex() {
  const pick = document.getElementById("haloPick");
  return normalizeHexColor(pick?.value) ?? HALO_DEFAULT_HEX;
}

function setHaloHex(hex) {
  const pick = document.getElementById("haloPick");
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
}

function wireHaloControls() {
  const en = document.getElementById("haloEnable");
  const pick = document.getElementById("haloPick");
  const widthEl = document.getElementById("haloWidthSel");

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
      const sel = document.getElementById("fontSizeSel");
      const v = sel ? sel.value : "";
      const px = clampAllowedFontPx(v);
      return px ?? 56;
    }

    function setFontPx(px) {
      const val = clampAllowedFontPx(px) ?? 56;
      const sel = document.getElementById("fontSizeSel");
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
      const sel = document.getElementById("fontSizeSel");
      if (!sel) return;
      sel.addEventListener("change", async () => {
        try {
          const px = setFontPx(sel.value);
          DID_WARMUP = false;
          await fontsReadyForPx(px);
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
      const sel = document.getElementById("alignSel");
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
      const sel = document.getElementById("alignSel");
      const v = String(sel?.value ?? "left");
      return (v === "center" || v === "right") ? v : "left";
    }

    function alignFactor(mode){
      if (mode === "center") return 0.5;
      if (mode === "right") return 1.0;
      return 0.0;
    }

    function wireAlignSelect(){
      const sel = document.getElementById("alignSel");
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

    const WORD_GAP_PX  = 12;
    const LINE_GAP_PX  = 18;

    // Keep the legacy constants above for compatibility, but compute live gaps
    // from the shared render-spacing state so API calls can opt into presets.

    const CARTOUCHE_START_CP = 0xF1990;
    const CARTOUCHE_END_CP   = 0xF1991;
    const CARTOUCHE_EXT_CP   = 0xF1992;

    // Right-side cartouche padding compensation.
    // The renderer keeps full left padding to avoid clipping the opening cartouche,
    // but reduces right padding because the cartouche font already leaves visible
    // trailing side-bearing after the closing cartouche.
    const RIGHT_CARTOUCHE_PAD_SCALE = 1.00;

    // Only for special quoted latin cartouches: ["..."]
    let QUOTED_CARTOUCHE_START_EXT_CP  = null; //CARTOUCHE_EXT_CP;
    let QUOTED_CARTOUCHE_MIDDLE_EXT_CP = CARTOUCHE_EXT_CP;
    let QUOTED_CARTOUCHE_END_EXT_CP    = CARTOUCHE_EXT_CP;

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

    // Standard alias names for alternative sitelen pona glyphs. These aliases
    // intentionally contain digits, so they must be resolved before the normal
    // glyph-key cleanup removes digits and before numeric scanning can claim
    // the numeric suffix.
    const TP_GLYPH_KEY_ALIASES = Object.freeze({
      "ni01": "ni",
      "ni02": "ni>",
      "ni03": "ni^",
      "ni04": "ni<",
      "sewi01": "sewi",
      "sewi02": "sewi^"
    });

    const TP_GLYPH_ALIAS_SOURCE_KEYS = Object.freeze(
      Object.keys(TP_GLYPH_KEY_ALIASES).sort((a, b) => b.length - a.length)
    );

    function resolveTpGlyphAliasKey(raw) {
      const key = String(raw ?? "").trim().toLowerCase();
      return TP_GLYPH_KEY_ALIASES[key] ?? null;
    }

    function findTpGlyphAliasSpans(text) {
      const s = String(text ?? "");
      if (!s || TP_GLYPH_ALIAS_SOURCE_KEYS.length === 0) return [];

      const alternatives = TP_GLYPH_ALIAS_SOURCE_KEYS
        .map(key => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|");

      // Treat aliases as complete glyph-name tokens. The boundary class includes
      // the suffix characters used by alternative glyph keys so strings such as
      // "ni02^" are not silently accepted as the exact "ni02" alias.
      const re = new RegExp(
        `(^|[^A-Za-z0-9^<>])(${alternatives})(?=$|[^A-Za-z0-9^<>])`,
        "gi"
      );

      const spans = [];
      let m;
      while ((m = re.exec(s)) !== null) {
        const leadLength = String(m[1] ?? "").length;
        const aliasText = String(m[2] ?? "");
        const start = (m.index | 0) + leadLength;
        spans.push({
          start,
          end: start + aliasText.length,
          source: aliasText,
          glyphKey: resolveTpGlyphAliasKey(aliasText)
        });
      }
      return spans;
    }

    // Numeric recognizers intentionally accept ordinary spaces inside some
    // number formats. Therefore protected glyph-name text must never be masked
    // with spaces: doing so can make separate numbers on the same line merge
    // across an intervening Toki Pona word. U+FFFD is a one-code-unit hard scan
    // boundary, so source offsets remain unchanged while no numeric recognizer
    // can cross the protected span.
    const NUMERIC_SCAN_HARD_BOUNDARY_CHAR = "\uFFFD";

    function maskTpGlyphAliasesForNumericScanning(text) {
      const s = String(text ?? "");
      const spans = findTpGlyphAliasSpans(s);
      if (spans.length === 0) return { text: s, spans };

      const chars = s.split("");
      for (const span of spans) {
        for (let i = span.start; i < span.end; i++) {
          chars[i] = NUMERIC_SCAN_HARD_BOUNDARY_CHAR;
        }
      }
      return { text: chars.join(""), spans };
    }

    // A known glyph name followed immediately by digits is two source
    // sequences: the glyph name and that exact digit suffix. Build a dedicated
    // numeric hit for the suffix and replace the complete combined token with
    // hard scan boundaries in the general numeric-scan copy. This prevents the
    // permissive decimal scanner from merging the suffix with anything that
    // follows later on the line.
    //
    // Examples:
    //   ni2          -> glyph "ni" + number "2"
    //   ni020        -> glyph "ni" + number "020" (leading zero retained)
    //   ni02         -> exact alias "ni>" (masked before this helper runs)
    //   sewi020 34   -> glyph "sewi" + number "020" + number "34"
    function maskTpGlyphPrefixesBeforeNumericSuffixes(text, opts = {}) {
      const s = String(text ?? "");
      if (!s) return { text: s, spans: [], hits: [] };

      const chars = s.split("");
      const spans = [];
      const hits = [];
      const re = /(^|[^A-Za-z0-9^<>])([A-Za-z^<>]+)([0-9]+)(?=$|[^A-Za-z0-9^<>])/g;
      let m;

      while ((m = re.exec(s)) !== null) {
        const leadLength = String(m[1] ?? "").length;
        const glyphText = String(m[2] ?? "");
        const digits = String(m[3] ?? "");
        const glyphKey = glyphText.toLowerCase();

        if (!glyphText || !digits || WORD_TO_UCSUR_CP[glyphKey] == null) continue;

        const glyphStart = (m.index | 0) + leadLength;
        const glyphEnd = glyphStart + glyphText.length;
        const digitEnd = glyphEnd + digits.length;

        let caps = null;
        try {
          caps = decimalStringToCaps(digits, {
            thousandsChar: ",",
            groupFractionTriplets: true,
            fractionGroupSize: 3,
            ...opts
          });
        } catch {
          caps = null;
        }
        if (!caps) continue;

        // Hide the complete combined token from all general scanners. The
        // dedicated hit below owns only the digit suffix in source coordinates.
        for (let i = glyphStart; i < digitEnd; i++) {
          chars[i] = NUMERIC_SCAN_HARD_BOUNDARY_CHAR;
        }

        const span = {
          start: glyphStart,
          glyphEnd,
          end: digitEnd,
          source: s.slice(glyphStart, digitEnd),
          glyphText,
          glyphKey,
          digits
        };
        spans.push(span);
        hits.push({
          kind: "decimal",
          match: digits,
          index: glyphEnd,
          end: digitEnd,
          caps,
          sourceKind: "glyphNumericSuffix"
        });
      }

      return { text: chars.join(""), spans, hits };
    }

    // NEW: glyph-key normalization (used for WORD_TO_UCSUR_CP lookups)
    // Keeps: a-z plus ^ < > : , . and middle dot ·. The six standard
    // digit-bearing aliases above are canonicalized before digits are removed.
    function normalizeTpGlyphKey(raw) {
      const s = String(raw ?? "").toLowerCase().trim();
      const directAlias = resolveTpGlyphAliasKey(s);
      if (directAlias) return directAlias;

      const stripped = s.replace(/^[^a-z0-9^<>:,.·]+|[^a-z0-9^<>:,.·]+$/g, "");
      const strippedAlias = resolveTpGlyphAliasKey(stripped);
      if (strippedAlias) return strippedAlias;

      return stripped.replace(/[^a-z^<>:,.·]/g, "");
    }

    function parseKnownTpWords(innerText) {
      // UPDATED: accept known glyph-keys, not just letters-only words
      const raw = String(innerText ?? "");
      const parts = raw.split(/\s+/).map(normalizeTpGlyphKey).filter(Boolean);
      const known = parts.filter(w => WORD_TO_UCSUR_CP[w] != null);
      return known;
    }

    async function ensureFontLoaded(pxOverride) {
      if (!document.fonts || !document.fonts.load || !document.fonts.check) return;

      const px = Math.max(8, Number(pxOverride ?? getFontPx() ?? 56));

      const sampleTextChar = String.fromCodePoint(0xF196C); // toki
      const sampleCartChar = String.fromCodePoint(0xF1990); // cartouche start
      const sampleLiteral  = "Hello";                       // literal font sample
      const sampleLiteralCartouche = String.fromCodePoint(0xF1990) + "A" + String.fromCodePoint(0xF1991);

      try {
        const okText = document.fonts.check(`${px}px "${FONT_FAMILY_TEXT}"`, sampleTextChar);
        const okCart = document.fonts.check(`${px}px "${FONT_FAMILY_CARTOUCHE}"`, sampleCartChar);
        const okNum  = document.fonts.check(`${px}px "${FONT_FAMILY_NUMBER}"`, sampleCartChar);
        const okLit  = document.fonts.check(`${px}px "${FONT_FAMILY_LITERAL}"`, sampleLiteral);
        const okLitCart = document.fonts.check(`${px}px "${FONT_FAMILY_LITERAL_CARTOUCHE}"`, sampleLiteralCartouche);

        const loads = [];
        if (!okText) loads.push(document.fonts.load(`${px}px "${FONT_FAMILY_TEXT}"`, sampleTextChar));
        if (!okCart) loads.push(document.fonts.load(`${px}px "${FONT_FAMILY_CARTOUCHE}"`, sampleCartChar));
        if (!okNum)  loads.push(document.fonts.load(`${px}px "${FONT_FAMILY_NUMBER}"`, sampleCartChar));
        if (!okLit)  loads.push(document.fonts.load(`${px}px "${FONT_FAMILY_LITERAL}"`, sampleLiteral));
        if (!okLitCart) loads.push(document.fonts.load(`${px}px "${FONT_FAMILY_LITERAL_CARTOUCHE}"`, sampleLiteralCartouche));

        if (loads.length) await Promise.all(loads);

        await document.fonts.ready;

        const okText2 = document.fonts.check(`${px}px "${FONT_FAMILY_TEXT}"`, sampleTextChar);
        const okCart2 = document.fonts.check(`${px}px "${FONT_FAMILY_CARTOUCHE}"`, sampleCartChar);
        const okLit2  = document.fonts.check(`${px}px "${FONT_FAMILY_LITERAL}"`, sampleLiteral);
        const okLitCart2 = document.fonts.check(`${px}px "${FONT_FAMILY_LITERAL_CARTOUCHE}"`, sampleLiteralCartouche);

        if (!okText2 || !okCart2 || !okLit2 || !okLitCart2) {
          await Promise.all([
            document.fonts.load(`${px}px "${FONT_FAMILY_TEXT}"`, sampleTextChar),
            document.fonts.load(`${px}px "${FONT_FAMILY_CARTOUCHE}"`, sampleCartChar),
            document.fonts.load(`${px}px "${FONT_FAMILY_LITERAL}"`, sampleLiteral),
            document.fonts.load(`${px}px "${FONT_FAMILY_LITERAL_CARTOUCHE}"`, sampleLiteralCartouche),
          ]);
          await document.fonts.ready;
        }
      } catch (e) {
        // console.warn("[font] load threw error:", e);
      }
    }

    function warmUpCanvasFonts() {
      const c = document.createElement("canvas");
      c.width = 2; c.height = 2;
      const ctx = c.getContext("2d");

      const px = getFontPx();

      ctx.textBaseline = "alphabetic";
      applyCanvasTextRendering(ctx, __textRendering);

      ctx.font = canvasFontShorthand(px, FONT_FAMILY_TEXT);
      ctx.fillText(String.fromCodePoint(0xF196C), 0, 1);

      ctx.font = canvasFontShorthand(px, FONT_FAMILY_CARTOUCHE);
      ctx.fillText(String.fromCodePoint(0xF1990), 0, 1);

      ctx.font = canvasFontShorthand(px, FONT_FAMILY_LITERAL_CARTOUCHE);
      ctx.fillText(String.fromCodePoint(0xF1990) + "A" + String.fromCodePoint(0xF1991), 0, 1);
    }

    let DID_WARMUP = false;

    function warmUpCanvasFontsOnce() {
      if (DID_WARMUP) return;
      DID_WARMUP = true;
      warmUpCanvasFonts();
    }

    let FONTS_READY_PROMISE = null;
    let FONTS_READY_PX = null;

    function fontsReadyForPx(px) {
      const p = Math.max(8, Number(px ?? getFontPx() ?? 56));
      if (!FONTS_READY_PROMISE || FONTS_READY_PX !== p) {
        FONTS_READY_PX = p;
        FONTS_READY_PROMISE = (async () => {
          await ensureFontLoaded(p);
          await nextFrame();
          await nextFrame();
        })();
      }
      return FONTS_READY_PROMISE;
    }

    /* ============================
       Remember Traditional/Uniform + query param
       ============================ */
    const NL_MODE_STORAGE_KEY = "nlMode";
    const NL_MODE_QUERY_PARAM = "nlMode";
    const NL_MODE_QUERY_PARAM_ALIAS = "cartoucheDisplay";

    function getNanpaLinjanMode() {
      //const el = document.querySelector('input[name="nlMode"]:checked');
      //return (el && (el.value === "uniform" || el.value === "traditional")) ? el.value : "traditional";
      return "uniform";
    }

    function setNanpaLinjanMode(mode) {
      const v = (mode === "uniform") ? "uniform" : "traditional";
      const target = document.querySelector(`input[name="nlMode"][value="${v}"]`);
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
      const radios = document.querySelectorAll('input[name="nlMode"]');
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
      // NOTE: comma/KOMA map to U+F199E only when explicitly accepted by the
      // ordinary cartouche glyph tokenizer. Outside cartouches, comma is never
      // emitted as a tally mark.
      "·": 0xF199C, ":": 0xF199D, ",": 0xF199E,
      "ota": 0xF199C, "kolon": 0xF199D, "koma": 0xF199E,

      // Unicode literal helpers
      // te/to are literal corner brackets; zz is an ideographic space.
      "te": 0x300C,
      "to": 0x300D,
      "zz": 0x3000,

     

      // full stop in a cartouche is rendered with the middle-dot/ota glyph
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

      // keep pure punctuation tokens. Comma is only a tally alias when the
      // cartouche comma-tally flag is enabled. Outside cartouches comma is
      // never translated to U+F199E.
      if (s0 === ":" || s0 === "·" || s0 === ".") return s0;
      if (s0 === ",") return getCartoucheCommaTallyMarks() ? s0 : "";

      // Resolve digit-bearing standard aliases before any cleanup can discard
      // their numeric suffix. This is required for ordinary [] cartouches as
      // well as unbracketed glyph tokens.
      const directAlias = resolveTpGlyphAliasKey(s0);
      if (directAlias) return directAlias;

      const stripped = s0.replace(/^[^a-z0-9^<>:,.·]+|[^a-z0-9^<>:,.·]+$/g, "");
      if (!stripped) return "";

      const strippedAlias = resolveTpGlyphAliasKey(stripped);
      if (strippedAlias) return strippedAlias;

      return normalizeTpGlyphKey(stripped);
    }

    function isKnownTpGlyphToken(t) { return WORD_TO_UCSUR_CP[t] != null; }

    function tokenizeCartoucheGlyphContent(raw) {
      const s = String(raw ?? "").trim();
      if (!s) return [];

      const tokens = [];
      let cur = "";

      function flushCur() {
        const t = normalizeTpGlyphToken(cur);
        if (t) tokens.push(t);
        cur = "";
      }

      for (const ch of Array.from(s)) {
        if (/\s/.test(ch)) {
          flushCur();
          continue;
        }

        // Inside a non-numeric cartouche, dot/middle-dot/colon are glyphs in
        // the cartouche stream, not separators requiring spaces.
        // Decimal/date/time cartouches are parsed before this helper runs.
        if (ch === "." || ch === "·" || ch === ":") {
          flushCur();
          tokens.push(ch === "." ? "." : ch);
          continue;
        }

        // Comma may optionally act as the U+F199E combining tally mark, but
        // only inside this ordinary cartouche glyph path. If disabled, it is
        // treated as a separator and emits no glyph.
        if (ch === ",") {
          flushCur();
          if (getCartoucheCommaTallyMarks()) tokens.push(",");
          continue;
        }

        cur += ch;
      }

      flushCur();
      return tokens;
    }


    function parseCartoucheGlyphContentForRendering(raw) {
      const s = String(raw ?? "").trim();
      if (!s) return null;

      const cps = [];
      const manualTallies = [];
      const scaleMarkers = [];
      const scaleMarkerSourceIndices = [];
      let cur = "";
      let lastScalableGlyphIndex = -1;
      let lastTallyTargetIndex = -1;
      let tallyStartedForGlyph = false;

      function pushCp(cp, tallyCount = 0, { scalable = true, tallyTarget = true } = {}) {
        if (cp == null) return false;
        cps.push(cp);
        manualTallies.push(Math.max(0, Math.min(8, Number(tallyCount) || 0)));
        scaleMarkers.push(null);
        const index = cps.length - 1;
        if (scalable) {
          lastScalableGlyphIndex = index;
          tallyStartedForGlyph = false;
        } else {
          lastScalableGlyphIndex = -1;
        }
        if (tallyTarget) lastTallyTargetIndex = index;
        return true;
      }

      function flushCur() {
        const expression = cur;
        cur = "";
        if (!String(expression ?? "").trim()) return true;

        // Resolve glyph compounds before the ordinary-cartouche fallback can
        // mistake an operator-bearing expression for a misspelled word and
        // spell it out letter by letter.
        const expressionCps = sskGlyphExpressionToCps(expression);
        if (!expressionCps || !expressionCps.length) return false;
        for (let i = 0; i < expressionCps.length; i++) {
          const cp = expressionCps[i];
          const isZzSpace = cp === 0x3000 || cp === 0x2002 || cp === 0x2004 || cp === 0x2005;
          const isLast = i === expressionCps.length - 1;
          pushCp(cp, 0, {
            // A plain zz remains the target for a following postfix fraction.
            // A fractional zz is already expanded into blank space glyphs and
            // must not itself become another scale/tally target.
            scalable: isLast && (cp === 0x3000 || !isZzSpace),
            tallyTarget: isLast && !isZzSpace
          });
        }
        return true;
      }

      function replaceLastZzSpaceWithFractionalWidth(markerCp) {
        const index = lastScalableGlyphIndex;
        if (index < 0 || cps[index] !== 0x3000 || tallyStartedForGlyph || scaleMarkers[index] != null) return false;
        if (!replaceZzSpaceWithFractionalCodepoints(cps, manualTallies, scaleMarkers, index, markerCp)) return false;
        if (lastTallyTargetIndex === index) lastTallyTargetIndex = index - 1;
        lastScalableGlyphIndex = -1;
        tallyStartedForGlyph = false;
        return true;
      }

      for (let sourceIndex = 0; sourceIndex < s.length; sourceIndex++) {
        const ch = s[sourceIndex];

        if (/\s/.test(ch)) {
          if (!flushCur()) return null;
          continue;
        }

        const vulgarScaleCp = cartoucheVulgarScaleMarkerCpFromChar(ch);
        if (vulgarScaleCp != null) {
          if (!flushCur()) return null;
          // Fractional zz spacing is independent of the ordinary cartouche
          // glyph-scaling preference. A plain zz is replaced by blank space
          // glyphs even when ordinary glyph scaling is disabled.
          if (replaceLastZzSpaceWithFractionalWidth(vulgarScaleCp)) {
            continue;
          }
          if (getCartoucheVulgarFractions()) {
            // Scale controls are postfix modifiers: glyph [spaces] scale
            // [spaces] optional tallies. They cannot stand alone, repeat, or
            // appear after a tally for the same glyph.
            if (
              lastScalableGlyphIndex < 0 ||
              tallyStartedForGlyph ||
              scaleMarkers[lastScalableGlyphIndex] != null
            ) return null;
            scaleMarkers[lastScalableGlyphIndex] = vulgarScaleCp;
            scaleMarkerSourceIndices.push(sourceIndex);
            continue;
          }
        }

        // Inside cartouches only, accept the approved ASCII vulgar-fraction
        // aliases as exact postfix scale controls. Whitespace before the alias
        // is insignificant because a preceding glyph remains the active scale
        // target after flushCur(). A bare fraction such as [1/2] has no active
        // glyph target and therefore remains available to normal numeric parsing.
        const asciiVulgarScaleCp = cartoucheAsciiVulgarScaleMarkerCpAt(s, sourceIndex);
        if (asciiVulgarScaleCp != null) {
          const hadPendingExpression = String(cur ?? "").trim().length > 0;
          if (hadPendingExpression && !flushCur()) return null;

          if (replaceLastZzSpaceWithFractionalWidth(asciiVulgarScaleCp)) {
            sourceIndex += 2;
            continue;
          }
          if (getCartoucheVulgarFractions() && lastScalableGlyphIndex >= 0) {
            if (
              tallyStartedForGlyph ||
              scaleMarkers[lastScalableGlyphIndex] != null
            ) return null;
            scaleMarkers[lastScalableGlyphIndex] = asciiVulgarScaleCp;
            scaleMarkerSourceIndices.push(sourceIndex, sourceIndex + 1, sourceIndex + 2);
            sourceIndex += 2;
            continue;
          }
        }

        // Decimal/date/time cartouches are parsed before this ordinary glyph path.
        // Here these punctuation marks are glyphs that do not require surrounding spaces.
        if (ch === "." || ch === "·" || ch === ":") {
          if (!flushCur()) return null;
          const key = (ch === ".") ? "." : ch;
          const cp = WORD_TO_UCSUR_CP[key];
          if (cp == null) return null;
          pushCp(cp, 0, { scalable: true, tallyTarget: true });
          continue;
        }

        // Commas outside cartouches are never handled here. Inside this ordinary
        // cartouche path, comma behavior is controlled by two parser settings:
        // cartoucheCommaTallyMarks and cartoucheTallyMode.
        if (ch === ",") {
          if (!flushCur()) return null;
          tallyStartedForGlyph = true;
          lastScalableGlyphIndex = -1;
          if (!getCartoucheCommaTallyMarks()) continue;

          const mode = getCartoucheTallyMode();
          if (mode === "manual") {
            if (lastTallyTargetIndex >= 0 && lastTallyTargetIndex < manualTallies.length) {
              manualTallies[lastTallyTargetIndex] = Math.min(
                8,
                (manualTallies[lastTallyTargetIndex] || 0) + 1
              );
            }
          } else if (mode === "comma") {
            cps.push(0x002C);
            manualTallies.push(0);
            scaleMarkers.push(null);
          } else {
            const cp = WORD_TO_UCSUR_CP[","];
            if (cp == null) return null;
            cps.push(cp);
            manualTallies.push(0);
            scaleMarkers.push(null);
          }
          continue;
        }

        cur += ch;
      }

      if (!flushCur()) return null;
      if (!cps.length) return null;

      return {
        cps,
        manualTallies: manualTallies.some(n => n > 0) ? manualTallies : null,
        scaleMarkers: scaleMarkers.some(cp => cp != null) ? scaleMarkers : null,
        scaleMarkerSourceIndices
      };
    }


    /* ============================
       Nanpa-linja-n mappings
       ============================ */
    const NANPA_LINJA_N_WORD_TO_CP = {
      "ala":   0xF1902,
      "ike":   0xF190D,
      "uta":   0xF1970,

      "nanpa": 0xF193D,
      "nasa":  0xF193E,
      "nasin": 0xF193F,
      "nena":  0xF1940,
      "ni":    0xF1941,
      "nimi":  0xF1942,
      "noka":  0xF1943,
      "suno":  0xF1964,
      "tenpo": 0xF196B,
      "toki":  0xF196C,
    "sike": 0xF195C, "ilo": 0xF190E, "meso": 0xF1982, "lili": 0xF1928,
      "ma":    0xF1930,
      "lon":   0xF192C,
      "kiwen": 0xF191B,

      "esun":  0xF190B,
      "en":    0xF190A,
      "e":     0xF1909,

      "o":     0xF1944,
      "ona":   0xF1946,
      "ota":   0xF199C,
      "open":  0xF1947,

      "kulupu":0xF191F,
      "kipisi": 0xF197B,
      "kasi": 0xF1917,
      "kala": 0xF1914,
      "kin": 0xF1979,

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
    const CP_NASA  = NANPA_LINJA_N_WORD_TO_CP["nasa"];
    const CP_NOKA  = NANPA_LINJA_N_WORD_TO_CP["noka"];
    const CP_SUNO  = NANPA_LINJA_N_WORD_TO_CP["suno"];
    const CP_TENPO = NANPA_LINJA_N_WORD_TO_CP["tenpo"];
    const CP_TOKI  = NANPA_LINJA_N_WORD_TO_CP["toki"];
    const CP_MA    = NANPA_LINJA_N_WORD_TO_CP["ma"];
    const CP_LON   = NANPA_LINJA_N_WORD_TO_CP["lon"];
    const CP_KIWEN = NANPA_LINJA_N_WORD_TO_CP["kiwen"];
    const CP_NENA  = NANPA_LINJA_N_WORD_TO_CP["nena"];
    const CP_NASIN = NANPA_LINJA_N_WORD_TO_CP["nasin"];
    const CP_EN    = NANPA_LINJA_N_WORD_TO_CP["en"];
    const CP_E     = NANPA_LINJA_N_WORD_TO_CP["e"];
    const CP_COLON = NANPA_LINJA_N_WORD_TO_CP[":"];
    const CP_OPEN  = NANPA_LINJA_N_WORD_TO_CP["open"];
    const CP_ALA   = NANPA_LINJA_N_WORD_TO_CP["ala"];
    const CP_IKE   = NANPA_LINJA_N_WORD_TO_CP["ike"];
    const CP_UTA   = NANPA_LINJA_N_WORD_TO_CP["uta"];

    const CARTOUCHE_VULGAR_SCALE_MARKERS = Object.freeze({
      quarter: 0x00BC,       // ¼
      third: 0x2153,         // ⅓
      half: 0x00BD,          // ½
      twoThirds: 0x2154,     // ⅔
      threeQuarters: 0x00BE  // ¾
    });
    const CARTOUCHE_VULGAR_SCALE_MARKER_SET = new Set(Object.values(CARTOUCHE_VULGAR_SCALE_MARKERS));

    function isCartoucheVulgarScaleMarkerCp(cp) {
      return CARTOUCHE_VULGAR_SCALE_MARKER_SET.has(Number(cp));
    }

    function cartoucheVulgarScaleMarkerCpFromChar(ch) {
      const cps = Array.from(String(ch ?? ""), c => c.codePointAt(0));
      return cps.length === 1 && isCartoucheVulgarScaleMarkerCp(cps[0]) ? cps[0] : null;
    }

    function cartoucheAsciiVulgarScaleMarkerCpAt(text, sourceIndex) {
      const s = String(text ?? "");
      const i = Number(sourceIndex);
      if (!Number.isInteger(i) || i < 0 || i + 3 > s.length) return null;

      const alias = s.slice(i, i + 3);
      let marker = null;
      if (alias === "1/4") marker = CARTOUCHE_VULGAR_SCALE_MARKERS.quarter;
      else if (alias === "1/3") marker = CARTOUCHE_VULGAR_SCALE_MARKERS.third;
      else if (alias === "1/2") marker = CARTOUCHE_VULGAR_SCALE_MARKERS.half;
      else if (alias === "2/3") marker = CARTOUCHE_VULGAR_SCALE_MARKERS.twoThirds;
      else if (alias === "3/4") marker = CARTOUCHE_VULGAR_SCALE_MARKERS.threeQuarters;
      if (marker == null) return null;

      // Do not consume a prefix of a longer numeric/fraction token such as
      // 1/20 or 1/2/3. Immediate following glyph text is allowed so spacing
      // inside a cartouche remains optional.
      const next = s[i + 3] || "";
      if (next && /[0-9/]/.test(next)) return null;
      return marker;
    }

    // Fixed cartouche-only scales used by nanpa-linja-n numeric components.
    // Structural heads/colon/closers and the semantic leading positive sign are
    // handled positionally below. All other interior Toki Pona words beginning
    // with e or n use quarter scale; unlisted glyphs remain at ordinary size.
    const NUMERIC_CARTOUCHE_FIXED_VULGAR_SCALE_BY_CP = (() => {
      const out = new Map();
      const add = (marker, words) => {
        for (const word of words) {
          const cp = WORD_TO_UCSUR_CP[word] ?? NANPA_LINJA_N_WORD_TO_CP[word];
          if (cp != null) out.set(cp, marker);
        }
      };
      add(CARTOUCHE_VULGAR_SCALE_MARKERS.quarter, [
        "ala", "ike", "uta", "open"
      ]);
      add(CARTOUCHE_VULGAR_SCALE_MARKERS.third, ["kasi", "kule", "kiwen"]);
      add(CARTOUCHE_VULGAR_SCALE_MARKERS.half, ["kala"]);
      add(CARTOUCHE_VULGAR_SCALE_MARKERS.twoThirds, [
        "ona", "o", "kulupu", "kipisi", "kin"
      ]);
      return out;
    })();

    const NUMERIC_CARTOUCHE_INTERIOR_QUARTER_INITIAL_CPS = (() => {
      const out = new Set();
      for (const [word, cp] of Object.entries(NANPA_LINJA_N_WORD_TO_CP)) {
        if (/^[en][a-z]*$/i.test(String(word)) && Number.isInteger(Number(cp))) {
          out.add(Number(cp));
        }
      }
      return out;
    })();

    const NUMERIC_CARTOUCHE_HALF_SCALE_HEAD_CPS = new Set([
      CP_NANPA, CP_NASA, CP_NOKA, CP_TENPO, CP_SUNO, CP_TOKI, CP_MA, CP_LON,
      // Recognise new typed heads for the existing leading-positive-sign
      // rule. Opening-head/colon 1/2-scale treatment is positional for EVERY
      // verified numeric cartouche (see function below), not limited to this set.
      NANPA_LINJA_N_WORD_TO_CP.sike, NANPA_LINJA_N_WORD_TO_CP.mun,
      NANPA_LINJA_N_WORD_TO_CP.ilo, NANPA_LINJA_N_WORD_TO_CP.meso,
      NANPA_LINJA_N_WORD_TO_CP.lili
    ]);
    const NUMERIC_CARTOUCHE_HALF_SCALE_CLOSER_CPS = new Set([
      CP_NANPA, CP_NASA, CP_NOKA
    ]);

    function numericCartoucheHasLeadingPositiveEnAt(canonical, index, { allowGenericStartGlyph = false } = {}) {
      const firstInnerIndex = 1;
      const firstInnerCp = canonical[firstInnerIndex];
      const hasStructuralStartGlyph =
        NUMERIC_CARTOUCHE_HALF_SCALE_HEAD_CPS.has(firstInnerCp) || allowGenericStartGlyph === true;
      if (!hasStructuralStartGlyph || canonical[index] !== CP_EN) return false;

      // Abbreviated positive forms:
      //   head en ...
      //   head : en ...
      if (index === firstInnerIndex + 1) return true;
      if (
        index === firstInnerIndex + 2 &&
        canonical[firstInnerIndex + 1] === CP_COLON
      ) return true;

      // Coordinate tuples preserve the same 2/3-scale explicit-positive sign
      // for every component, not only the first one. Abbreviated components
      // begin immediately after kiwen; full components begin with nena en after
      // the fixed full separator nena e kiwen e.
      if (index > firstInnerIndex && canonical[index - 1] === CP_KIWEN) return true;
      if (
        index >= firstInnerIndex + 4 &&
        canonical[index - 1] === CP_NENA &&
        canonical[index - 2] === CP_E &&
        canonical[index - 3] === CP_KIWEN
      ) return true;

      // Full uniform positive forms:
      //   head e nena en ...
      //   head : nena en ...
      return (
        index === firstInnerIndex + 3 &&
        canonical[firstInnerIndex + 2] === CP_NENA &&
        (canonical[firstInnerIndex + 1] === CP_E || canonical[firstInnerIndex + 1] === CP_COLON)
      );
    }

    function numericCartoucheAutoVulgarScaleMarkerForCanonicalIndex(canonicalFullCps, canonicalIndex, { allowGenericStartGlyph = false } = {}) {
      const canonical = Array.from(canonicalFullCps || []).map(Number);
      const index = Number(canonicalIndex);
      if (!Number.isInteger(index) || index <= 0 || index >= canonical.length - 1) return null;

      const cp = canonical[index];
      const firstInnerIndex = 1;
      const lastInnerIndex = canonical.length - 2;
      // This helper is called ONLY after a cartouche was verified and
      // constructed as numeric (isNumericCartouche=true). Thus its opening
      // glyph is a numeric head regardless of which sitelen pona word it is.
      // Keep the ordinary nanpa-format structural 1/2 scale for EVERY verified
      // numeric head and the colon immediately following it. Do not infer
      // numeric status from the glyph itself: ordinary nonnumeric cartouches
      // must retain their existing scaling and rendering behaviour.
      if (index === firstInnerIndex) {
        return CARTOUCHE_VULGAR_SCALE_MARKERS.half;
      }
      if (index === firstInnerIndex + 1 && cp === CP_COLON) {
        return CARTOUCHE_VULGAR_SCALE_MARKERS.half;
      }
      if (index === lastInnerIndex && NUMERIC_CARTOUCHE_HALF_SCALE_CLOSER_CPS.has(cp)) {
        return CARTOUCHE_VULGAR_SCALE_MARKERS.half;
      }

      // The semantic leading positive sign is the one role-specific en. It is
      // 2/3 scale in both full and abbreviated numeric-cartouche forms.
      if (numericCartoucheHasLeadingPositiveEnAt(canonical, index, { allowGenericStartGlyph })) {
        return CARTOUCHE_VULGAR_SCALE_MARKERS.twoThirds;
      }

      // Interior e*/n* Toki Pona glyphs are quarter scale. Positional structural
      // cases above deliberately override this rule.
      if (NUMERIC_CARTOUCHE_INTERIOR_QUARTER_INITIAL_CPS.has(cp)) {
        return CARTOUCHE_VULGAR_SCALE_MARKERS.quarter;
      }

      return NUMERIC_CARTOUCHE_FIXED_VULGAR_SCALE_BY_CP.get(cp) ?? null;
    }

    function cartoucheVulgarScaleSourceInfo(rawContent) {
      const content = String(rawContent ?? "").trim();
      if (!content || !getCartoucheVulgarFractions()) {
        return { cleanedContent: content, sourceCps: null, sourceScaleMarkers: null };
      }

      const parsed = parseCartoucheGlyphContentForRendering(content);
      if (!parsed?.scaleMarkers || !Array.isArray(parsed.scaleMarkerSourceIndices) || !parsed.scaleMarkerSourceIndices.length) {
        return { cleanedContent: content, sourceCps: null, sourceScaleMarkers: null };
      }

      const removeAt = new Set(parsed.scaleMarkerSourceIndices.map(Number));
      let cleaned = "";
      for (let i = 0; i < content.length; i++) {
        if (!removeAt.has(i)) cleaned += content[i];
      }
      return {
        cleanedContent: cleaned,
        sourceCps: Array.from(parsed.cps || []),
        sourceScaleMarkers: Array.from(parsed.scaleMarkers || [])
      };
    }

    function mapExplicitCartoucheScaleMarkersToTarget(sourceInfo, targetCps) {
      const target = Array.from(targetCps || []).map(Number);
      const source = Array.from(sourceInfo?.sourceCps || []).map(Number);
      const markers = Array.from(sourceInfo?.sourceScaleMarkers || []);
      if (!target.length || !source.length || !markers.some(cp => isCartoucheVulgarScaleMarkerCp(cp))) {
        return null;
      }

      const out = new Array(target.length).fill(null);

      // Exact-length explicit cartouches are position-preserving even when
      // uniformization changes the canonical glyph identity at that position.
      if (source.length === target.length) {
        for (let i = 0; i < target.length; i++) {
          if (isCartoucheVulgarScaleMarkerCp(markers[i])) out[i] = Number(markers[i]);
        }
        return out.some(cp => cp != null) ? out : null;
      }

      // When abbreviation/semantic normalization changes the number of visible
      // components, align annotated source glyphs to matching target glyphs in
      // order. Anchor the first and final components by position when they keep
      // the same glyph identity; this prevents a closing nanpa/nasa/noka marker
      // from being captured by the matching opening glyph.
      let searchFrom = 0;
      for (let sourceIndex = 0; sourceIndex < source.length; sourceIndex++) {
        const marker = Number(markers[sourceIndex]);
        if (!isCartoucheVulgarScaleMarkerCp(marker)) continue;
        const cp = source[sourceIndex];
        let targetIndex = -1;

        if (sourceIndex === 0 && target[0] === cp) {
          targetIndex = 0;
        } else if (sourceIndex === source.length - 1 && target[target.length - 1] === cp) {
          targetIndex = target.length - 1;
        }

        if (targetIndex < 0) {
          for (let i = searchFrom; i < target.length; i++) {
            if (target[i] === cp) { targetIndex = i; break; }
          }
        }
        if (targetIndex < 0) {
          for (let i = 0; i < target.length; i++) {
            if (out[i] == null && target[i] === cp) { targetIndex = i; break; }
          }
        }
        if (targetIndex < 0 && sourceIndex < target.length) targetIndex = sourceIndex;
        if (targetIndex >= 0 && targetIndex < target.length) {
          out[targetIndex] = marker;
          searchFrom = Math.max(searchFrom, targetIndex + 1);
        }
      }
      return out.some(cp => cp != null) ? out : null;
    }

    function applyCartoucheVulgarScaleMarkersToAdapted(adapted, canonicalFullCps, {
      isNumericCartouche = false,
      explicitInnerScaleMarkers = null,
      allowGenericStartGlyph = false
    } = {}) {
      if (!useInlineCartoucheScaleMarkers() || !adapted || !Array.isArray(adapted.renderCps)) return adapted;

      const canonical = Array.from(canonicalFullCps || []).map(Number);
      if (canonical.length < 3) return adapted;

      const renderCps = Array.from(adapted.renderCps || []).map(Number);
      const spans = Array.isArray(adapted.canonicalToRenderSpans)
        ? adapted.canonicalToRenderSpans.map(item => ({ ...item }))
        : identityCanonicalToRenderSpans(canonical);
      const explicit = Array.isArray(explicitInnerScaleMarkers)
        ? explicitInnerScaleMarkers.map(cp => isCartoucheVulgarScaleMarkerCp(cp) ? Number(cp) : null)
        : [];

      const insertions = [];
      for (let canonicalIndex = 1; canonicalIndex < canonical.length - 1; canonicalIndex++) {
        const innerIndex = canonicalIndex - 1;
        const explicitMarker = explicit[innerIndex];
        const marker = isCartoucheVulgarScaleMarkerCp(explicitMarker)
          ? explicitMarker
          : (isNumericCartouche ? numericCartoucheAutoVulgarScaleMarkerForCanonicalIndex(canonical, canonicalIndex, { allowGenericStartGlyph }) : null);
        if (!isCartoucheVulgarScaleMarkerCp(marker)) continue;

        const span = spans[canonicalIndex];
        const renderEnd = Number(span?.renderEnd);
        if (!Number.isInteger(renderEnd) || renderEnd < 0 || renderEnd > renderCps.length) continue;

        // An explicit marker always wins. If an adapter already emitted a scale
        // marker immediately after this semantic component, keep that marker
        // rather than appending a duplicate.
        const existingNext = renderCps[renderEnd];
        if (isCartoucheVulgarScaleMarkerCp(existingNext)) {
          insertions.push({
            canonicalIndex,
            position: renderEnd,
            marker: existingNext,
            alreadyPresent: true
          });
          continue;
        }

        insertions.push({
          canonicalIndex,
          position: renderEnd,
          marker: Number(marker),
          alreadyPresent: false
        });
      }

      const actualInsertions = insertions.filter(item => !item.alreadyPresent);
      if (!actualInsertions.length) {
        return {
          ...adapted,
          cartoucheVulgarScaleMarkers: insertions.map(item => ({ ...item }))
        };
      }

      actualInsertions.sort((a, b) => (a.position - b.position) || (a.canonicalIndex - b.canonicalIndex));
      const byPosition = new Map();
      for (const item of actualInsertions) {
        if (!byPosition.has(item.position)) byPosition.set(item.position, []);
        byPosition.get(item.position).push(item);
      }

      const transformed = [];
      for (let pos = 0; pos <= renderCps.length; pos++) {
        const items = byPosition.get(pos) || [];
        for (const item of items) transformed.push(item.marker);
        if (pos < renderCps.length) transformed.push(renderCps[pos]);
      }

      const countBefore = (position) => actualInsertions.reduce(
        (n, item) => n + (item.position < position ? 1 : 0),
        0
      );
      const countAtOrBefore = (position) => actualInsertions.reduce(
        (n, item) => n + (item.position <= position ? 1 : 0),
        0
      );

      const transformedSpans = spans.map((span, canonicalIndex) => {
        const oldStart = Math.max(0, Number(span?.renderStart) || 0);
        const oldEnd = Math.max(oldStart, Number(span?.renderEnd) || oldStart);
        const ownAtEnd = actualInsertions.filter(
          item => item.canonicalIndex === canonicalIndex && item.position === oldEnd
        ).length;

        // Insertions at a boundary belong visually to the preceding component:
        // they shift the next component's start, while the owner component's end
        // expands to include its marker.
        const newStart = oldStart + countAtOrBefore(oldStart);
        const newEnd = oldEnd + countBefore(oldEnd) + ownAtEnd;
        return {
          canonicalIndex,
          renderStart: Math.min(transformed.length, newStart),
          renderEnd: Math.min(transformed.length, Math.max(newStart, newEnd))
        };
      });

      return {
        ...adapted,
        renderCps: transformed,
        canonicalToRenderSpans: transformedSpans,
        // Vector export treats a non-identity cartouche run as already prepared
        // in the font-facing input syntax. Inline vulgar-fraction scaling is a
        // post-adapter transformation, so an identity-adapted cartouche that
        // receives scale markers must likewise be exported from renderFullCps
        // instead of being reconstructed from canonical cps (which would drop
        // these invisible scaling controls). Keep the original requested adapter
        // id unchanged so parser/font-adapter semantics remain intact.
        renderAdapterId: String(adapted.renderAdapterId || "identity") === "identity"
          ? "identity-inline-cartouche-scale-v1"
          : adapted.renderAdapterId,
        cartoucheVulgarScaleMarkers: insertions.map(item => ({ ...item }))
      };
    }

    const NUMERIC_CARTOUCHE_ABBREVIATION_DROP_AFTER_FIRST_NANPA = new Set([
      CP_NANPA,
      CP_EN,
      CP_E,
      CP_NENA,
      CP_OPEN,
      CP_ALA,
      CP_IKE,
      CP_UTA
    ]);

    // Every supported semantic/configurable numeric opening glyph must enter
    // the same abbreviation state. The final glyph remains nanpa regardless
    // of which opening head is used.
    const GENERIC_NUMERIC_CARTOUCHE_START_CPS = new Set(
      Object.entries(WORD_TO_UCSUR_CP)
        .filter(([word, cp]) =>
          /^[a-z][a-z0-9^<>]*$/.test(word) &&
          Number.isInteger(cp) &&
          cp >= 0xF1900 && cp <= 0xF19FF &&
          cp !== 0xF1990 && cp !== 0xF1991 && cp !== 0xF1992 &&
          cp !== 0xF1993 && cp !== 0xF1994 && cp !== 0xF1995 &&
          cp !== 0xF1996 && cp !== 0xF1997 && cp !== 0xF1998 &&
          cp !== 0xF1999 && cp !== 0xF199A && cp !== 0xF199B &&
          cp !== 0xF199C && cp !== 0xF199D && cp !== 0xF199E
        )
        .map(([, cp]) => Number(cp))
    );

    const NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS = new Set([
      ...GENERIC_NUMERIC_CARTOUCHE_START_CPS,
      CP_NANPA,
      CP_NASA,
      CP_NOKA,
      CP_TENPO,
      CP_SUNO,
      CP_TOKI,
      CP_MA,
      CP_LON
    ]);

    function abbreviateNumericCartoucheInfo(cps) {
      const input = Array.from(cps ?? []).map(cp => Number(cp));
      if (!input.length) return { cps: input, sourceIndices: [] };

      const out = [];
      const sourceIndices = [];
      let keptOpeningHead = false;
      const preserveBreaks = getPreserveNumericCartoucheBreaksInAbbreviation();
      const hasTraditionalFullPositiveOpening =
        input.length >= 4 &&
        NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS.has(input[0]) &&
        input[1] === CP_E &&
        input[2] === CP_NENA &&
        input[3] === CP_EN;
      const hasColonFullPositiveOpening =
        input.length >= 4 &&
        NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS.has(input[0]) &&
        input[1] === CP_COLON &&
        input[2] === CP_NENA &&
        input[3] === CP_EN;
      const hasFullPositiveOpening = hasTraditionalFullPositiveOpening || hasColonFullPositiveOpening;
      const hasFullScaffoldingAfterOpening = input.slice(2, -1).some(cp =>
        cp === CP_E || NUMERIC_CARTOUCHE_ABBREVIATION_DROP_AFTER_FIRST_NANPA.has(cp)
      );
      const hasAlreadyAbbreviatedPositiveOpening =
        !hasFullPositiveOpening &&
        !hasFullScaffoldingAfterOpening &&
        input.length >= 3 &&
        NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS.has(input[0]) &&
        input[1] === CP_EN;
      const hasAlreadyAbbreviatedColonPositiveOpening =
        !hasFullPositiveOpening &&
        !hasFullScaffoldingAfterOpening &&
        input.length >= 4 &&
        NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS.has(input[0]) &&
        input[1] === CP_COLON &&
        input[2] === CP_EN;

      for (let i = 0; i < input.length; i++) {
        const cp = input[i];
        const isFinalNanpa = (cp === CP_NANPA && i === input.length - 1);

        if (!keptOpeningHead) {
          out.push(cp);
          sourceIndices.push(i);
          if (i === 0 && NUMERIC_CARTOUCHE_ABBREVIATION_START_CPS.has(cp)) keptOpeningHead = true;
          else if (cp === CP_NANPA) keptOpeningHead = true;
          continue;
        }

        if (isFinalNanpa) {
          out.push(cp);
          sourceIndices.push(i);
          continue;
        }

        // Explicit positive: a full numeric cartouche headed by any permitted
        // numeric start glyph abbreviates its nena/en sign scaffold to one en.
        // An already-abbreviated positive cartouche keeps that same leading en.
        if (hasTraditionalFullPositiveOpening && i === 1) {
          out.push(CP_EN);
          sourceIndices.push(3);
          i = 3;
          continue;
        }
        if (hasColonFullPositiveOpening && i === 2) {
          out.push(CP_EN);
          sourceIndices.push(3);
          i = 3;
          continue;
        }
        if (hasAlreadyAbbreviatedPositiveOpening && i === 1) {
          out.push(CP_EN);
          sourceIndices.push(1);
          continue;
        }
        if (hasAlreadyAbbreviatedColonPositiveOpening && i === 2) {
          out.push(CP_EN);
          sourceIndices.push(2);
          continue;
        }

        // Preserve the exact visible abbreviation while recording which full
        // cartouche source glyph each displayed glyph represents. This is
        // audio/highlight metadata only and is not used by rendering. Canonical
        // numeric scaffolding now uses e; legacy en is accepted here as input.
        if (
          preserveBreaks &&
          cp === CP_NENA &&
          (input[i + 1] === CP_E || input[i + 1] === CP_EN) &&
          input[i + 2] === CP_NENA &&
          (input[i + 3] === CP_E || input[i + 3] === CP_EN)
        ) {
          out.push(CP_E);
          sourceIndices.push(i + 1);
          i += 3;
          continue;
        }

        if (NUMERIC_CARTOUCHE_ABBREVIATION_DROP_AFTER_FIRST_NANPA.has(cp)) continue;
        out.push(cp);
        sourceIndices.push(i);
      }

      return { cps: out, sourceIndices };
    }

    function abbreviateNumericCartoucheCps(cps) {
      return abbreviateNumericCartoucheInfo(cps).cps;
    }

    function numericCartoucheDisplayInfo(cps) {
      const input = Array.from(cps ?? []).map(cp => Number(cp));
      if (getAbbreviateNumericCartouches()) return abbreviateNumericCartoucheInfo(input);
      return { cps: input, sourceIndices: input.map((_cp, index) => index) };
    }

    function numericCartoucheDisplayCps(cps) {
      return numericCartoucheDisplayInfo(cps).cps;
    }

    function makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss, sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, scaleSourceInfo = null, explicitScaleMarkers = null, genericNumericStartGlyph = null } = {}) {
      const inputExplicitScaleMarkers = Array.isArray(explicitScaleMarkers)
        ? explicitScaleMarkers
        : mapExplicitCartoucheScaleMarkersToTarget(scaleSourceInfo, cps);
      const displayInfo = numericCartoucheDisplayInfo(cps);
      const displayCps = displayInfo.cps;
      const displayScaleMarkers = Array.isArray(inputExplicitScaleMarkers)
        ? displayInfo.sourceIndices.map(sourceIndex => {
            const marker = inputExplicitScaleMarkers[sourceIndex];
            return isCartoucheVulgarScaleMarkerCp(marker) ? Number(marker) : null;
          })
        : null;
      if (!displayCps || displayCps.length === 0) return;
      nanpaDebugEmit("numeric-cartouche:emit", {
        sourceText,
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
        fontPx,
        abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
        preserveNumericCartoucheBreaksInAbbreviation: getPreserveNumericCartoucheBreaksInAbbreviation(),
        inputCps: nanpaDebugCps(cps),
        displayCps: nanpaDebugCps(displayCps)
      });
      makeCartoucheElementFromCodepoints(elements, displayCps, {
        fontPx,
        // Numeric/date/time cartouches must use the numeric/cartouche companion
        // font role for the whole run: cartouche-start + inner cps + cartouche-end.
        // In host pages, roles.cartouche may intentionally be the ordinary
        // text/sitelen font for non-numeric cartouches; roles.number is the
        // companion cartouche font.
        fontFamily: FONT_FAMILY_NUMBER,
        fgCss,
        sourceText,
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
        audioSourceCps: Array.from(cps || []),
        audioSourceIndices: displayInfo.sourceIndices,
        explicitScaleMarkers: displayScaleMarkers,
        genericNumericStartGlyph,
        fontRole: "number",
        isNumericCartouche: true
      });
    }


    function coordinateParserOptionsForCurrentRenderer(mixedStyle = "short") {
      return {
        numericMode: getNanpaLinjanMode(),
        mixedStyle: mixedStyle === "long" ? "long" : "short",
        relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
        relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanRendering(),
        nanpaColonParsing: getNanpaColonParsing(),
        nanpaColonRendering: getNanpaColonRendering(),
        abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
        numericCartoucheStartGlyph: getNumericCartoucheStartGlyph()
      };
    }

    function coordinateDisplaySourceIndices(fullCps, displayCps) {
      const full = Array.from(fullCps || []).map(Number);
      const display = Array.from(displayCps || []).map(Number);
      const out = [];
      let cursor = 0;
      for (const cp of display) {
        let found = -1;
        for (let i = cursor; i < full.length; i++) {
          if (full[i] === cp) { found = i; break; }
        }
        if (found < 0) {
          for (let i = 0; i < full.length; i++) {
            if (full[i] === cp && !out.includes(i)) { found = i; break; }
          }
        }
        if (found < 0) found = Math.min(full.length - 1, Math.max(0, cursor));
        out.push(found);
        cursor = Math.min(full.length, found + 1);
      }
      return out;
    }

    function makeCoordinateCartoucheElementFromSemantic(elements, semantic, {
      fontPx,
      fgCss,
      sourceText = null,
      sourceStart = null,
      sourceEnd = null,
      sourceKind = null,
      sourceSegmentIndex = null,
      mixedStyle = "short"
    } = {}) {
      if (!semantic) return false;
      const opts = coordinateParserOptionsForCurrentRenderer(mixedStyle);
      const fullCps = _npCoordinateSemanticToInnerCodepoints(semantic, opts, false);
      const displayCps = _npCoordinateSemanticToInnerCodepoints(
        semantic,
        opts,
        getAbbreviateNumericCartouches()
      );
      if (!fullCps?.length || !displayCps?.length) return false;

      const before = elements.length;
      makeCartoucheElementFromCodepoints(elements, displayCps, {
        fontPx,
        fontFamily: FONT_FAMILY_NUMBER,
        fgCss,
        sourceText,
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
        audioSourceCps: fullCps.slice(),
        audioSourceIndices: coordinateDisplaySourceIndices(fullCps, displayCps),
        fontRole: "number",
        isNumericCartouche: true
      });

      for (let i = elements.length - 1; i >= before; i--) {
        const el = elements[i];
        if (!el || el.type === "gap") continue;
        el.isCoordinateCartouche = true;
        el.coordinateKind = semantic.kind;
        el.coordinateHead = semantic.head;
        el.coordinateDimensions = semantic.components?.length || 0;
        el.coordinateComponents = Array.from(semantic.components || [], component => ({
          raw: component.raw,
          caps: component.caps,
          uniqueBody: component.uniqueBody,
          displayValue: component.displayValue,
          decimalPlaces: component.decimalPlaces,
          explicitPositive: !!component.explicitPositive,
          explicitNegative: !!component.explicitNegative
        }));
        break;
      }
      return true;
    }

    function makeHexNumericCartoucheElementFromSemantic(elements, semantic, { fontPx, fgCss, sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, scaleSourceInfo = null } = {}) {
      const normalized = cloneHexSemantic(semantic);
      if (!normalized) return;
      const abbreviated = getAbbreviateNumericCartouches();
      const cps = hexSemanticToInnerCodepoints(normalized, {
        abbreviated,
        mode: getNanpaLinjanMode(),
        relaxedRendering: getRelaxedNanpaLinjanRendering()
      });
      if (!cps || !cps.length) return;
      const explicitScaleMarkers = mapExplicitCartoucheScaleMarkersToTarget(scaleSourceInfo, cps);
      const before = elements.length;
      makeCartoucheElementFromCodepoints(elements, cps, {
        fontPx,
        fontFamily: FONT_FAMILY_NUMBER,
        fgCss,
        sourceText,
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
        fontRole: "number",
        isNumericCartouche: true,
        explicitScaleMarkers,
        audioSourceCps: cps.slice(),
        audioSourceIndices: cps.map((_cp, index) => index)
      });
      for (let i = before; i < elements.length; i++) {
        const el = elements[i];
        if (!el || el.type === "gap") continue;
        el.isHexCartouche = true;
        el.hexSemantic = cloneHexSemantic(normalized);
        el.numericBase = 16;
      }
    }

    function makeBinaryNumericCartoucheElementFromSemantic(elements, semantic, { fontPx, fgCss, sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, scaleSourceInfo = null } = {}) {
      const normalized = cloneBinarySemantic(semantic);
      if (!normalized) return;
      const abbreviated = getAbbreviateNumericCartouches();
      const cps = binarySemanticToInnerCodepoints(normalized, {
        abbreviated,
        mode: getNanpaLinjanMode(),
        relaxedRendering: getRelaxedNanpaLinjanRendering()
      });
      if (!cps || !cps.length) return;
      const explicitScaleMarkers = mapExplicitCartoucheScaleMarkersToTarget(scaleSourceInfo, cps);
      const before = elements.length;
      makeCartoucheElementFromCodepoints(elements, cps, {
        fontPx, fontFamily: FONT_FAMILY_NUMBER, fgCss, sourceText, sourceStart, sourceEnd, sourceKind, sourceSegmentIndex,
        fontRole: "number", isNumericCartouche: true, explicitScaleMarkers,
        audioSourceCps: cps.slice(), audioSourceIndices: cps.map((_cp, index) => index)
      });
      for (let i = before; i < elements.length; i++) {
        const el = elements[i];
        if (!el || el.type === "gap") continue;
        el.isBinaryCartouche = true;
        el.binarySemantic = cloneBinarySemantic(normalized);
        el.numericBase = 2;
      }
    }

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

    const NUMERIC_CARTOUCHE_START_CPS = new Set([
      NANPA_LINJA_N_WORD_TO_CP["nanpa"],
      NANPA_LINJA_N_WORD_TO_CP["nasa"],
      NANPA_LINJA_N_WORD_TO_CP["noka"],
      NANPA_LINJA_N_WORD_TO_CP["tenpo"],
      NANPA_LINJA_N_WORD_TO_CP["suno"],
      NANPA_LINJA_N_WORD_TO_CP["toki"],
      ...["sike", "mun", "ilo", "meso", "lili"].map(h => NANPA_LINJA_N_WORD_TO_CP[h]),
      NANPA_LINJA_N_WORD_TO_CP["ma"],
      NANPA_LINJA_N_WORD_TO_CP["lon"]
    ]);

    function uniformizeNanpaLinjanCartoucheCps(cps) {
      const a = Array.from(cps ?? []);
      if (a.length === 0) return a;

      // Only the new explicit-positive full opening keeps en:
      // [nanpa e nena en ...]. Compute this from the original input before
      // converting legacy en scaffolding to canonical e, so legacy
      // [nanpa en nena en ...] remains an unsigned full cartouche.
      const hasExplicitPositiveOpening =
        a.length >= 4 &&
        NUMERIC_CARTOUCHE_START_CPS.has(a[0]) &&
        ((a[1] === CP_E && a[2] === CP_NENA && a[3] === CP_EN) ||
         (a[1] === CP_COLON && a[2] === CP_NENA && a[3] === CP_EN));

      for (let i = 0; i < a.length; i++) {
        const cp = a[i];

        // The opening marker is semantic/configurable and must never be
        // uniformized into an ordinary nena cell.
        if (i === 0 && NUMERIC_CARTOUCHE_START_CPS.has(cp)) continue;

        if (cp === CP_NANPA) {
          if (i !== 0 && i !== a.length - 1) a[i] = CP_NENA;
          continue;
        }
        if (UNIFORM_TO_NENA.has(cp)) { a[i] = CP_NENA; continue; }
        if (UNIFORM_TO_EN.has(cp)) {
          a[i] = (hasExplicitPositiveOpening && i === 3) ? CP_EN : CP_E;
          continue;
        }
      }
      return a;
    }

    const STRICT_DIGIT_TOKENS = new Set(["NI","WE","TE","SE","NA","LE","NU","ME","PE","JE"]);
    const RELAXED_DIGIT_TOKENS = new Set(["WA","TU","LU","MU","PI","JO"]);
    const DIGIT_TOKENS = new Set([...STRICT_DIGIT_TOKENS, ...RELAXED_DIGIT_TOKENS]);
    // NS is an internal-only explicit-leading-plus token. It keeps leading
    // plus distinct from an initial NE+NE no-value spacer.
    const TOKEN_PREFIXES = ["KEKEKE","KEKE","KO","KE","NONONO","NONO","NOKO","OK","NE","NS","NO"];

    const RELAXED_TOKEN_TO_STRICT_TOKEN = Object.freeze({
      "WA": "WE",
      "TU": "TE",
      "LU": "LE",
      "MU": "ME",
      "PI": "PE",
      "JO": "JE"
    });

    // Scientific notation previously used the expanded marker
    // NEKO + (WE|WA)NI + NEKO. Accept both legacy forms, but normalize every
    // newly rendered/generated result to the shortened single NEKO marker.
    function canonicalizeScientificNanpaCaps(caps) {
      return String(caps ?? "")
        .trim()
        .toUpperCase()
        .replace(/NEKO(?:WE|WA)NINEKO/g, "NEKO");
    }

    const RELAXED_TOKEN_TO_RENDER_WORDS = Object.freeze({
      "WE": ["wan", "ala"], "WA": ["wan", "ala"],
      "TE": ["tu", "uta"], "TU": ["tu", "uta"],
      "LE": ["luka", "uta"], "LU": ["luka", "uta"],
      "ME": ["mun", "uta"], "MU": ["mun", "uta"],
      "PE": ["pipi", "ike"], "PI": ["pipi", "ike"],
      "JE": ["jo", "open"], "JO": ["jo", "open"]
    });

    function nanpaDigitTokensAcceptedByParser() {
      return getRelaxedNanpaLinjanParsing() ? DIGIT_TOKENS : STRICT_DIGIT_TOKENS;
    }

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
          if (nanpaDigitTokensAcceptedByParser().has(two)) { tokens.push(two); i += 2; continue; }
        }

        throw new Error(`Invalid tokenization at position ${i} in caps string "${caps}"`);
      }

      tokens.push("N");
      return tokens;
    }

    function nanpaColonProperNameToCaps(raw) {
      if (!getNanpaColonParsing()) return null;
      const source = String(raw ?? "").trim();
      if (!source) return null;

      let remainder = "";
      const attached = /^Nanpa([a-z]+)((?:[ \t]+[A-Z][a-z]*)*)$/.exec(source);
      if (attached) {
        const laterWords = attached[2].trim().split(/[ \t]+/).filter(Boolean);
        remainder = attached[1] + laterWords.join("");
      } else if (/^Nanpa(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) {
        remainder = source.split(/[ \t]+/).slice(1).join("");
      } else return null;

      if (!remainder || !/[nN]$/.test(remainder)) return null;
      let core = remainder.slice(0, -1);
      if (core.length < 2 || (core.length % 2) !== 0) return null;

      let hasPercent = false;
      if (/noke$/i.test(core)) {
        hasPercent = true;
        core = core.slice(0, -4);
        if (core.length < 2 || (core.length % 2) !== 0) return null;
      }

      let bodyCaps = core.toUpperCase();
      if (bodyCaps.startsWith("NE")) bodyCaps = "NS" + bodyCaps.slice(2);
      const caps = "NE" + bodyCaps + (hasPercent ? "OKN" : "N");
      try {
        const tokens = tokenizeNanpaCaps(caps);
        return nanpaCapsHasAtLeastOneDigitToken(tokens) ? caps : null;
      } catch { return null; }
    }

    function nanpaTypedNumericProperNameToInfo(raw) {
      if (!getNanpaColonParsing()) return null;
      const source = String(raw ?? "").trim();
      // Toki is a typed numeric proper-name head only when it is a distinct
      // first word and the complete remainder satisfies the existing Nanpa
      // proper-name numeric grammar. Ordinary Toki Pona text therefore does
      // not become numeric merely because it begins with Toki.
      if (!source || !/^(?:Toki|Sike|Mun|Ilo|Meso|Lili|Sitelen)(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) return null;
      const temporalHead = source.split(/[ \t]+/)[0].toLowerCase();
      if (temporalHead !== "toki" && !__enableTemporalNumericHeads) return null;

      const words = source.split(/[ \t]+/).filter(Boolean);
      const nanpaEquivalent = `Nanpa ${words.slice(1).join(" ")}`;
      const caps = nanpaColonProperNameToCaps(nanpaEquivalent);
      if (!caps) return null;
      if (temporalHead === "sitelen") {
        const canonical = _npWithoutSitelenFractionEne(caps);
        return canonical ? { caps: canonical, head: "sitelen", semanticStartGlyph: "sitelen" } : null;
      }
      if (temporalHead === "ilo" && _npDecodeIloOffsetCaps(caps)) {
        return { caps, head: "ilo", semanticKind: "time", semanticStartGlyph: "ilo" };
      }
      if (temporalHead !== "toki" && (nanpaCapsIsValidDate(caps) || nanpaCapsIsValidTime(caps))) return null;
      return { caps, head: temporalHead, semanticStartGlyph: temporalHead };
    }

    function nanpaCapsIsDayOfMonthNumber(caps) {
      let tokens;
      try { tokens = tokenizeNanpaCaps(caps); }
      catch { return false; }
      if (!tokens || tokens.length < 3 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return false;
      const body = tokens.slice(1, -1);
      if (!body.length || !body.every(token => DIGIT_TOKENS.has(token))) return false;
      const digits = body.map(token => TOKEN_TO_DIGIT_CHAR[token]).join("");
      if (!/^\d+$/.test(digits)) return false;
      const value = Number(digits);
      return Number.isInteger(value) && value >= 1 && value <= 31;
    }

    function nanpaTypedDateTimeProperNameToInfo(raw) {
      if (!getNanpaColonParsing()) return null;
      const source = String(raw ?? "").trim();
      if (!source || !/^(?:Tenpo|Suno)(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) return null;

      const words = source.split(/[ \t]+/).filter(Boolean);
      const head = words[0];
      const nanpaEquivalent = `Nanpa ${words.slice(1).join(" ")}`;
      const caps = nanpaColonProperNameToCaps(nanpaEquivalent);
      if (!caps) return null;

      if (head === "Tenpo") {
        if (!nanpaCapsIsValidTime(caps)) return null;
        return { caps, semanticKind: "time", dateKind: null, head: "tenpo" };
      }

      const isFullDate = nanpaCapsIsValidDate(caps);
      const isYearlessDate = nanpaCapsDecodeYearlessDateStrict(caps) != null;
      if (isFullDate || isYearlessDate) {
        return {
          caps,
          semanticKind: "date",
          dateKind: isYearlessDate && !isFullDate ? "yearless" : "full",
          head: "suno"
        };
      }
      if (nanpaCapsIsDayOfMonthNumber(caps)) {
        return {
          caps,
          semanticKind: null,
          dateKind: null,
          head: "suno",
          semanticStartGlyph: "suno"
        };
      }
      return null;
    }

    function nanpaLinjanProperNameToCaps(raw) {
      const source = String(raw ?? "").trim();
      if (!source) return null;

      const typedNumeric = nanpaTypedNumericProperNameToInfo(source);
      if (typedNumeric?.caps) return typedNumeric.caps;

      const typedDateTime = nanpaTypedDateTimeProperNameToInfo(source);
      if (typedDateTime?.caps) return typedDateTime.caps;

      const nanpaColonCaps = nanpaColonProperNameToCaps(source);
      if (nanpaColonCaps) return nanpaColonCaps;

      if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(source)) return null;

      const words = source.split(/\s+/).filter(Boolean);
      const compact = words.join("");
      if (!compact || !/[nN]$/.test(compact)) return null;

      let core = compact.slice(0, -1);
      if (core.length < 2 || (core.length % 2) !== 0) return null;

      let hasPercent = false;
      if (/noke$/i.test(core)) {
        hasPercent = true;
        core = core.slice(0, -4);
        if (core.length < 2 || (core.length % 2) !== 0) return null;
      }

      let coreCaps = core.toUpperCase();
      if (!coreCaps.startsWith("NE")) return null;

      // An initial contiguous "Nene" is the explicit leading plus, whether the
      // first digit syllable is attached (Nenewan...) or separated (Nene Wan...).
      // Keep "N Ene ..." available as the existing no-value spacer.
      if (/^nene/i.test(source) && coreCaps.startsWith("NENE")) {
        coreCaps = "NENS" + coreCaps.slice(4);
      }

      return hasPercent ? (coreCaps + "OKN") : (coreCaps + "N");
    }

    function isValidNanpaLinjanProperName(raw) {
      const caps = nanpaLinjanProperNameToCaps(raw);
      if (!caps) return false;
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

      let rawBody = s0.slice(2);
      if (!rawBody) throw new Error("Number code '#~' must have content after it.");
      let explicitHead = null;
      const headMatch = /^([a-z]+)~(.+)$/i.exec(rawBody);
      if (headMatch) {
        if (!getNanpaColonParsing()) return null;
        explicitHead = headMatch[1].toLowerCase();
        if (!numericCodeExplicitHeadIsValid(explicitHead, __enableTemporalNumericHeads)) return null;
        rawBody = headMatch[2];
      }
      if (rawBody.includes("~")) return null;

      // A literal lowercase k immediately after #~ is the explicit yearless-date
      // marker. It is detected before case-folding so an uppercase K retains its
      // historical base-1000-boundary meaning.
      const explicitYearlessDate = rawBody.startsWith("k");
      if (explicitYearlessDate) {
        rawBody = rawBody.slice(1);
        if (!rawBody) throw new Error("Yearless date code '#~k' must be followed by MMkDD content.");
      }

      // Explicit positive input accepts either the legacy literal + or the
      // canonical single leading e. A single leading e is positive only when
      // immediately followed by a digit-code letter. An even leading e-run is
      // left untouched as one or more no-value spacers; odd leading runs greater
      // than one are invalid at the start (scientific EKO is only non-initial).
      let hasLeadingPlus = false;
      if (rawBody.startsWith("+")) {
        hasLeadingPlus = true;
        rawBody = rawBody.slice(1);
        if (!rawBody) throw new Error("Leading plus in number code must be followed immediately by a digit code.");
      }

      let body = rawBody.toUpperCase();
      if (!/^[A-Z]+$/.test(body)) throw new Error("Number code may contain only one optional leading '+' followed by letters A–Z.");

      const leadingECount = /^E+/.exec(body)?.[0]?.length || 0;
      if (hasLeadingPlus) {
        if (!NUMBER_CODE_LETTER_TO_PAIR[body[0]]) {
          throw new Error("Leading plus in number code must be followed immediately by a digit code.");
        }
      } else if (leadingECount === 1) {
        if (!NUMBER_CODE_LETTER_TO_PAIR[body[1]]) {
          throw new Error("A single leading 'e' positive marker must be followed immediately by a digit code.");
        }
        hasLeadingPlus = true;
        body = body.slice(1);
      } else if (leadingECount > 1 && (leadingECount % 2) === 1) {
        throw new Error("At the start of a number code, 'e' must be either one positive marker before a digit or an even no-value-spacer run.");
      }

      // NEW: treat trailing "OK" as percent marker token (not O-then-K operators)
      let hasPercent = false;
      if (body.endsWith("OK")) {
        hasPercent = true;
        body = body.slice(0, -2);
        if (!body) throw new Error("Number code '#~' cannot be only 'OK' (no numeric content).");
      }

      const tokens = ["NE"];
      if (hasLeadingPlus) tokens.push("NS");
      let i = 0;

      const legacyScientificMarkerIndex = body.indexOf("KOWIKO");
      const hasLegacyScientificNumberCodeMarker =
        legacyScientificMarkerIndex > 0 &&
        body[legacyScientificMarkerIndex - 1] !== "O" &&
        (legacyScientificMarkerIndex + "KOWIKO".length) < body.length;

      function ensureNEBeforeOperatorRun() {
        if (tokens[tokens.length - 1] !== "NE") tokens.push("NE");
      }

      while (i < body.length) {
        const ch = body[i];

        // OKO in the middle of a sequence = short mixed-number separator (NOKO)
        // Must be checked before the O handler so it's consumed as a unit.
        // Note: trailing OK (percent marker) is already stripped before this loop,
        // so OKO here is unambiguous.
        if (body.startsWith("OKO", i)) {
          tokens.push("NOKO");
          i += 3;
          continue;
        }

        // A consecutive E run is parsed from left to right in pairs. Each EE
        // is one exact NENE no-value spacer. If the run has one E left over,
        // that final E is valid only as the start of EKO, the scientific marker.
        // Examples: EE -> one spacer; EEEE -> two spacers; EEEKO -> spacer + EKO.
        if (ch === "E") {
          let j = i;
          while (j < body.length && body[j] === "E") j++;
          const count = j - i;
          const spacerCount = Math.floor(count / 2);

          for (let spacerIndex = 0; spacerIndex < spacerCount; spacerIndex++) {
            tokens.push("NE", "NE");
          }

          if ((count % 2) === 1) {
            const scientificMarkerIndex = j - 1;
            const hasFollowingKo = body.startsWith("KO", j);
            const hasContentBefore = scientificMarkerIndex > 0;
            const hasContentAfter = (j + 2) < body.length;

            if (!hasFollowingKo || !hasContentBefore || !hasContentAfter) {
              throw new Error("An odd run of 'E' in number code must end with a valid EKO scientific marker.");
            }

            // The unpaired E contributes its own NE, even when a preceding EE
            // spacer already left NE as the previous token.
            tokens.push("NE", "KO");
            i = j + 2;
          } else {
            i = j;
          }
          continue;
        }

        // Backward compatibility: the previous #~ signature KOWIKO remains valid.
        // A bare KO elsewhere keeps its older meaning as K + O. For example,
        // #~WIkooS must continue to decode as 10,000/3, not 10^3.
        // #~JokoWIkooS must also stay integer+fraction because KOWIKO is part of OKO.
        if (
          hasLegacyScientificNumberCodeMarker &&
          body.startsWith("KO", i) &&
          (i === legacyScientificMarkerIndex || i === legacyScientificMarkerIndex + 4)
        ) {
          ensureNEBeforeOperatorRun();
          tokens.push("KO");
          i += 2;
          continue;
        }

        if (ch === "O") {
          let j = i;
          while (j < body.length && body[j] === "O") j++;
          const count = j - i;
          if (count < 1 || count > 3) throw new Error("Invalid run of 'O' in number code (max 3).");

          if (count === 1) {
            if (i === 0 || tokens[tokens.length - 1] === "KO") tokens.push("NO");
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
          if (count < 1) throw new Error("Invalid empty run of 'K' in number code.");

          ensureNEBeforeOperatorRun();
          // K-runs encode repeated base-1000 boundaries. Keep the complete run;
          // tokenization and rendering support any number of consecutive KE pairs.
          tokens.push("KE".repeat(count));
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

      const caps = canonicalizeScientificNanpaCaps(tokens.join(""));
      tokenizeNanpaCaps(caps);
      if (explicitYearlessDate) {
        if (hasLeadingPlus || hasPercent || nanpaCapsDecodeYearlessDateStrict(caps) == null) {
          throw new Error("A leading lowercase k in number code must encode exactly one valid yearless date as MMkDD.");
        }
        // Legacy yearless dates keep their implicit Suno head.
        // An explicit prefix may only repeat the same date head.
        if (explicitHead && explicitHead !== "suno") return null;
        return explicitHead
          ? { caps, semanticKind: "date", dateKind: "yearless", head: "suno", semanticStartGlyph: "suno" }
          : { caps, semanticKind: "date", dateKind: "yearless" };
      }
      if (explicitHead) {
        if (explicitHead === "sitelen") {
          const canonical = _npWithoutSitelenFractionEne(caps);
          return canonical ? { caps: canonical, head: explicitHead, semanticStartGlyph: explicitHead } : null;
        }
        if (explicitHead === "ilo" && _npDecodeIloOffsetCaps(caps)) {
          return { caps, head: explicitHead, semanticStartGlyph: explicitHead, semanticKind: "time" };
        }
        if (temporalNumericHeadEnabled(explicitHead) && (nanpaCapsIsValidDate(caps) || nanpaCapsIsValidTime(caps))) return null;
      }
      return { caps, head: explicitHead, semanticStartGlyph: explicitHead };
    }

    const TOKEN_TO_DIGIT_CHAR = {
      "NI":"0","WE":"1","WA":"1","TE":"2","TU":"2","SE":"3","NA":"4",
      "LE":"5","LU":"5","NU":"6","ME":"7","MU":"7","PE":"8","PI":"8","JE":"9","JO":"9"
    };

    const TOKEN_TO_DIGIT_WORD = {
      "NI":"ijo","WE":"wan","WA":"wan","TE":"tu","TU":"tu","SE":"seli","NA":"awen",
      "LE":"luka","LU":"luka","NU":"utala","ME":"mun","MU":"mun","PE":"pipi","PI":"pipi","JE":"jo","JO":"jo"
    };

    const WORD_FOR_NEGATIVE_SIGN = "ona";

    function nanpaCapsTokensToTpWords(tokens, { mode = "traditional", semanticKind = null, semanticStartGlyph = null } = {}) {
      if (!tokens || tokens.length === 0) return [];

      const uniform = (mode === "uniform");
      const out = [];

      const E_WORD = uniform ? "e" : "esun";
      const E_WORD_FOR_NE_AFTER_START = "e";
      const N_WORD = uniform ? "nena" : "nasa";

      const N_WORD_DECIMAL_POINT = uniform ? "nena" : "ni";
      const N_WORD_FRACTION = "nena";
      const N_END_WORD = "nanpa";
      const EXPLICIT_SEMANTIC_HEAD_WORD =
        numericCodeExplicitHeadIsValid(semanticStartGlyph)
          ? semanticStartGlyph : normalizeNumericCartoucheStartGlyph(semanticStartGlyph);
      const SEMANTIC_DEFAULT_HEAD_WORD = getNanpaColonRendering()
        ? (semanticKind === "date" ? "suno" : (semanticKind === "time" ? "tenpo" : "nanpa"))
        : "nanpa";
      const NUMERIC_START_WORD = resolveNumericCartoucheStartGlyph(
        getNumericCartoucheStartGlyph(),
        EXPLICIT_SEMANTIC_HEAD_WORD || SEMANTIC_DEFAULT_HEAD_WORD
      );

      let afterStartingNe = false;
      let afterScientificMarker = false;

      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];

        if (t === "NE") {
          const nxt = (i + 1 < tokens.length) ? tokens[i + 1] : null;
          if (nxt === "KO") {
            if (out.length === 0) {
              if (getNanpaColonRendering()) out.push(NUMERIC_START_WORD, ":", "kala", "open");
              else out.push(NUMERIC_START_WORD, E_WORD, "kala", "open");
            } else out.push(N_WORD, E_WORD_FOR_NE_AFTER_START, "kala", "open");
            afterStartingNe = false;
            afterScientificMarker = true;
            i += 1;
            continue;
          }

          afterScientificMarker = false;
          if (out.length === 0) {
            if (getNanpaColonRendering()) out.push(NUMERIC_START_WORD, ":");
            else out.push(NUMERIC_START_WORD, E_WORD);
            afterStartingNe = true;
          } else {
            out.push(N_WORD, E_WORD_FOR_NE_AFTER_START);
            afterStartingNe = false;
          }
          continue;
        }

        if (t === "NS") {
          // Dedicated explicit-leading-positive token. The canonical full
          // cartouche opening is: nanpa e nena en ...
          out.push("nena", "en");
          afterStartingNe = false;
          afterScientificMarker = false;
          continue;
        }

        if (DIGIT_TOKENS.has(t)) {
          afterStartingNe = false;
          afterScientificMarker = false;

          if (getRelaxedNanpaLinjanRendering() && RELAXED_TOKEN_TO_RENDER_WORDS[t]) {
            out.push(...RELAXED_TOKEN_TO_RENDER_WORDS[t]);
            continue;
          }

          const strictToken = RELAXED_TOKEN_TO_STRICT_TOKEN[t] || t;
          const digitWord = TOKEN_TO_DIGIT_WORD[strictToken];
          if (strictToken === "NI" || strictToken === "NA" || strictToken === "NU") out.push(N_WORD, digitWord);
          else out.push(digitWord, E_WORD);
          continue;
        }

        if (t === "NO") {
          if (afterStartingNe || afterScientificMarker) {
            out.push(N_WORD, WORD_FOR_NEGATIVE_SIGN);
            afterStartingNe = false;
            afterScientificMarker = false;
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

        if (t === "NOKO") {
          out.push("nena","open","kin","open");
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
      const join = "e";
      const nWord = (mode === "uniform") ? "nena" : "nasa";
      const pattern = [nWord, join, "kulupu", join];

      const out = [];
      for (let i = 0; i < tpWords.length; ) {
        const isMatch =
          i + pattern.length <= tpWords.length &&
          pattern.every((w, k) => tpWords[i + k] === w);

        if (isMatch) {
          // IMPORTANT: output "nena en kolon en" (or "nasa e kolon e"), not just "kolon"
          // IMPORTANT: output "nena en kasi en" (or "nasa e kasi e"), not just "kasi"
          out.push(nWord, join, "kasi", join);
          i += pattern.length;
        } else {
          out.push(tpWords[i]);
          i += 1;
        }
      }
      return out;
    }

    function nanpaCapsToNanpaLinjanCodepoints(caps, { mode = "traditional", isTime = false, semanticKind = null, semanticStartGlyph = null } = {}) {
      let canonicalCaps = canonicalizeScientificNanpaCaps(caps);
      if (isTime && nanpaCapsIsValidTime(canonicalCaps)) {
        canonicalCaps = normalizeTimeNegativeZeroCaps(canonicalCaps);
      }
      const tokens = tokenizeNanpaCaps(canonicalCaps);
      if (!nanpaCapsHasAtLeastOneDigitToken(tokens)) return null;

      // Consume OK as a flag (your earlier change)
      let hasPercent = false;
      const tokensNoOk = [];
      for (const t of tokens) {
        if (t === "OK") { hasPercent = true; continue; }
        tokensNoOk.push(t);
      }

            
      const tpWords = nanpaCapsTokensToTpWords(tokensNoOk, { mode, semanticKind, semanticStartGlyph });
      const tpWordsFinal = isTime ? replaceTimeSeparatorsTpWords(tpWords, mode) : tpWords;


      const cps = [];
      for (let wordIndex = 0; wordIndex < tpWordsFinal.length; wordIndex++) {
        const w = tpWordsFinal[wordIndex];
        // Only the explicitly typed opening glyph may use the general sitelen
        // dictionary. Numeric body words retain their restricted vocabulary.
        const cp = NANPA_LINJA_N_WORD_TO_CP[w] ??
          (wordIndex === 0 && w === semanticStartGlyph && numericCodeExplicitHeadIsValid(w)
            ? WORD_TO_UCSUR_CP[w] : null);
        if (cp == null) return null;
        cps.push(cp);
      }

      // Keep existing uniformization behavior
      const out = (mode === "uniform") ? uniformizeNanpaLinjanCartoucheCps(cps) : cps;

      // NEW: mode-aware percent marker (insert before final "nanpa")
      if (hasPercent) {
        const suffixWords = (mode === "uniform")
          ? ["nena", "open", "kipisi", "e"]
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
          const semanticKind = parsed.head === "sitelen" ? null :
            (parsed.semanticKind || (nanpaCapsIsValidDate(parsed.caps) ? "date" : (nanpaCapsIsValidTime(parsed.caps) ? "time" : null)));
          const isTime = semanticKind === "date" || semanticKind === "time";
          return nanpaCapsToNanpaLinjanCodepoints(parsed.caps, {
            mode, isTime, semanticKind,
            semanticStartGlyph: parsed.semanticStartGlyph || null
          });
        }
      } catch {
        return null;
      }

      const typedNumeric = nanpaTypedNumericProperNameToInfo(s);
      if (typedNumeric?.caps) {
        const semanticKind = typedNumeric.head === "sitelen" ? null :
          (typedNumeric.semanticKind || (nanpaCapsIsValidDate(typedNumeric.caps) ? "date" : (nanpaCapsIsValidTime(typedNumeric.caps) ? "time" : null)));
        const isTime = semanticKind === "date" || semanticKind === "time";
        return nanpaCapsToNanpaLinjanCodepoints(typedNumeric.caps, {
          mode,
          isTime,
          semanticKind,
          semanticStartGlyph: typedNumeric.semanticStartGlyph
        });
      }

      const typedDateTime = nanpaTypedDateTimeProperNameToInfo(s);
      if (typedDateTime?.caps) {
        const isTimeLike = typedDateTime.semanticKind === "date" || typedDateTime.semanticKind === "time";
        return nanpaCapsToNanpaLinjanCodepoints(typedDateTime.caps, {
          mode,
          isTime: isTimeLike,
          semanticKind: typedDateTime.semanticKind,
          semanticStartGlyph: typedDateTime.semanticStartGlyph || null
        });
      }

      if (!isValidNanpaLinjanProperName(s)) return null;

      const caps = nanpaLinjanProperNameToCaps(s);
      if (!caps) return null;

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

      if (s.slice(1).includes("-") || s.slice(1).includes("+")) {
        throw new Error("A sign is allowed only once, at the start.");
      }

      const [num, den] = VULGAR_FRACTIONS.get(lastChar);
      const prefixRaw = s.slice(0, -1).trim();

      if (!prefixRaw) return `${num}/${den}`;

      const sign = prefixRaw.startsWith("-") ? "-" : (prefixRaw.startsWith("+") ? "+" : "");
      const prefix = sign ? prefixRaw.slice(1).trim() : prefixRaw;

      if (!prefix) return `${sign}${num}/${den}`;

      return `${sign}${prefix}+${num}/${den}`;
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

      let r = rest;
      r = r.replace(/-+/g, "-");

      return (head + r).trim();
    }


    /* ============================================================
       Optional nasin nanpa pona conversion
       ============================================================ */
    function nasinNanpaPonaBase100GroupToWords(groupValue) {
      let n = Number(groupValue);
      if (!Number.isInteger(n) || n < 0 || n > 99) return null;

      const words = [];
      while (n >= 20) { words.push("mute"); n -= 20; }
      while (n >= 5)  { words.push("luka"); n -= 5; }
      while (n >= 2)  { words.push("tu"); n -= 2; }
      if (n === 1) words.push("wan");
      return words;
    }

    function nasinNanpaPonaGroupedDigitsToWords(digitGroups) {
      const groups = Array.from(digitGroups ?? []);
      const words = [];

      for (let i = 0; i < groups.length; i++) {
        const groupText = String(groups[i] ?? "");
        if (!/^\d{1,2}$/.test(groupText)) return null;
        const groupWords = nasinNanpaPonaBase100GroupToWords(Number(groupText));
        if (!groupWords) return null;
        words.push(...groupWords);
        if (i < groups.length - 1) words.push("ale");
      }

      return words;
    }

    function splitDigitsIntoBase100GroupsFromRight(digits) {
      const s = String(digits ?? "");
      if (!/^\d+$/.test(s)) return null;
      const groups = [];
      for (let end = s.length; end > 0; end -= 2) {
        groups.unshift(s.slice(Math.max(0, end - 2), end));
      }
      return groups;
    }

    function splitDigitsIntoBase100GroupsFromLeft(digits) {
      let s = String(digits ?? "");
      if (!/^\d+$/.test(s)) return null;
      if ((s.length % 2) !== 0) s += "0";
      const groups = [];
      for (let i = 0; i < s.length; i += 2) groups.push(s.slice(i, i + 2));
      return groups;
    }

    function nasinNanpaPonaHitHasStandaloneNumericContext(sourceText, hit) {
      const s = String(sourceText ?? "");
      const start = Number(hit?.index);
      const end = Number(hit?.end);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > s.length) return false;

      const before = start > 0 ? s[start - 1] : "";
      const after = end < s.length ? s[end] : "";
      const numericJoiner = /[A-Za-z0-9+\-−‒–—\/%:^*_]/;

      if (before && (numericJoiner.test(before) || before === ".")) return false;
      if (after && numericJoiner.test(after)) return false;

      // A single trailing full stop may be ordinary sentence punctuation. A
      // following decimal-like continuation means the scanner found only a
      // fragment of a malformed larger expression, so decline conversion.
      if (after === ".") {
        const afterNext = (end + 1 < s.length) ? s[end + 1] : "";
        if (afterNext === "." || /[0-9]/.test(afterNext)) return false;
      }

      return true;
    }

    function tryConvertPlainDecimalToNasinNanpaPonaWords(rawValue) {
      let raw = String(rawValue ?? "").trim().replace(/[−‒–—]/g, "-");
      if (!raw) return null;

      // Accept one plain integer/decimal expression, optionally using correctly
      // placed comma thousands separators in the integer part. Structured formats
      // (dates, times, fractions, percentages, scientific notation, magnitude
      // suffixes, invalid comma grouping, and loose separators) decline this path
      // and retain their established parser behavior.
      const m = raw.match(/^(-)?(?:(0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d+))?|\.(\d+))$/);
      if (!m) return null;

      const negative = !!m[1];
      const integerDigits = (m[2] != null) ? m[2].replace(/,/g, "") : "0";
      let fractionDigits = (m[3] != null) ? m[3] : ((m[4] != null) ? m[4] : "");

      // nasin nanpa pona is value-based here: written fractional precision is
      // not preserved, so 1.2, 1.20, and 1.2000 are equivalent.
      fractionDigits = fractionDigits.replace(/0+$/, "");

      const isZero = integerDigits === "0" && fractionDigits === "";
      if (isZero) return { words: ["ala"] };

      const integerGroups = splitDigitsIntoBase100GroupsFromRight(integerDigits);
      if (!integerGroups) return null;

      let integerWords;
      if (integerDigits === "0") integerWords = ["ala"];
      else integerWords = nasinNanpaPonaGroupedDigitsToWords(integerGroups);
      if (!integerWords) return null;

      const words = [];
      if (negative) words.push("weka");
      words.push(...integerWords);

      if (fractionDigits) {
        const fractionGroups = splitDigitsIntoBase100GroupsFromLeft(fractionDigits);
        const fractionWords = nasinNanpaPonaGroupedDigitsToWords(fractionGroups);
        if (!fractionWords) return null;
        words.push("ala", ...fractionWords);
      }

      return { words };
    }

    const STRICT_DEC_DIGIT_TO_TOKEN = {
      "0": "NI", "1": "WE", "2": "TE", "3": "SE", "4": "NA",
      "5": "LE", "6": "NU", "7": "ME", "8": "PE", "9": "JE",
    };

    const RELAXED_DEC_DIGIT_TO_TOKEN = {
      "0": "NI", "1": "WA", "2": "TU", "3": "SE", "4": "NA",
      "5": "LU", "6": "NU", "7": "MU", "8": "PI", "9": "JO",
    };

    function decimalDigitToNanpaToken(ch) {
      const map = getRelaxedNanpaLinjanParsing()
        ? RELAXED_DEC_DIGIT_TO_TOKEN
        : STRICT_DEC_DIGIT_TO_TOKEN;
      return map[String(ch)];
    }


    function normalizeDateTimeInput(raw) {
      let s = String(raw ?? "").trim();

      // Whitespace is a hard boundary for digit-based numeric input.
      // Do not remove internal whitespace here; the date grammar must reject it.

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
      Time recognizer + caps encoder

      Accepted text forms:
      - H:MM / HH:MM
      - H:MM:SS[.fraction] / HH:MM:SS[.fraction]
      - D:HH:MM
      - D:HH:MM:SS[.fraction]

      D is any signed or unsigned integer. A leading minus applies to
      the complete duration and is retained for -0 days whenever a later
      component is non-zero. Complete negative zero is normalized to zero.
      ============================================================ */
    function tryParseTimeParts(raw) {
      const s = String(raw ?? "").trim();
      if (!s || /\s/.test(s)) return null;

      const fields = s.split(":");
      if (fields.length < 2 || fields.length > 4) return null;

      const firstMatch = fields[0].match(/^([+-]?)(\d+)$/);
      if (!firstMatch) return null;

      const sign = firstMatch[1];
      const firstDigits = firstMatch[2];

      function isClockPair(value) {
        return /^[0-5]\d$/.test(String(value ?? ""));
      }

      function parseSeconds(value) {
        const m = String(value ?? "").match(/^([0-5]\d)(?:\.(\d+))?$/);
        if (!m) return null;
        return { ssStr: m[1], fractionStr: m[2] ?? null };
      }

      function hasAnyNonZeroDigit(...values) {
        return /[1-9]/.test(values.filter(v => v != null).join(""));
      }

      // Existing time form: H:MM or HH:MM.
      if (fields.length === 2) {
        if (sign) return null;
        if (!/^\d{1,2}$/.test(firstDigits) || !isClockPair(fields[1])) return null;
        const hh = parseInt(firstDigits, 10);
        if (!Number.isFinite(hh) || hh < 0 || hh > 59) return null;
        return {
          hasDays: false,
          negative: false,
          dayStr: null,
          hhStr: firstDigits,
          mmStr: fields[1],
          ssStr: null,
          fractionStr: null,
        };
      }

      // A fractional final component in a three-field value is unambiguously
      // the existing H:MM:SS.f form. Signed values require an explicit day
      // field and therefore use four fields when fractional seconds are present.
      if (fields.length === 3) {
        const finalSeconds = parseSeconds(fields[2]);
        if (finalSeconds?.fractionStr != null) {
          if (sign) return null;
          if (!/^\d{1,2}$/.test(firstDigits) || !isClockPair(fields[1])) return null;
          const hh = parseInt(firstDigits, 10);
          if (!Number.isFinite(hh) || hh < 0 || hh > 59) return null;
          return {
            hasDays: false,
            negative: false,
            dayStr: null,
            hhStr: firstDigits,
            mmStr: fields[1],
            ssStr: finalSeconds.ssStr,
            fractionStr: finalSeconds.fractionStr,
          };
        }

        // Expanded form: D:HH:MM. For an unsigned one- or two-digit first
        // component this overlaps the legacy H:MM:SS spelling, but the encoded
        // and rendered colon-separated cartouche is identical.
        if (!isClockPair(fields[1]) || !isClockPair(fields[2])) return null;
        const negative = sign === "-" && hasAnyNonZeroDigit(firstDigits, fields[1], fields[2]);
        return {
          hasDays: true,
          negative,
          dayStr: firstDigits,
          hhStr: fields[1],
          mmStr: fields[2],
          ssStr: null,
          fractionStr: null,
        };
      }

      // Expanded form: D:HH:MM:SS[.fraction].
      if (!isClockPair(fields[1]) || !isClockPair(fields[2])) return null;
      const seconds = parseSeconds(fields[3]);
      if (!seconds) return null;

      const negative = sign === "-" && hasAnyNonZeroDigit(
        firstDigits,
        fields[1],
        fields[2],
        seconds.ssStr,
        seconds.fractionStr
      );

      return {
        hasDays: true,
        negative,
        dayStr: firstDigits,
        hhStr: fields[1],
        mmStr: fields[2],
        ssStr: seconds.ssStr,
        fractionStr: seconds.fractionStr,
      };
    }

    function encodeDigitsOnly(digits) {
      const s = String(digits ?? "");
      if (!/^\d+$/.test(s)) throw new Error(`Expected only digits, got "${digits}"`);
      let out = "";
      for (const ch of s) {
        const tok = decimalDigitToNanpaToken(ch);
        if (!tok) throw new Error(`Unsupported digit "${ch}"`);
        out += tok;
      }
      return out;
    }


    // ============================
    // Date support
    // ============================
    // Existing full-date formats remain unchanged:
    // - YYYY-MM-DD, YYYY/MM/DD
    // New explicit yearless formats:
    // - --MM-DD
    // - XXXX-MM-DD (uppercase XXXX only)
    // Yearless dates require exact two-digit MM/DD and a month-valid day;
    // February 29 is accepted because the year is intentionally unspecified.
    function isValidYearlessMonthDay(mmStr, ddStr) {
      if (!/^\d{2}$/.test(String(mmStr ?? "")) || !/^\d{2}$/.test(String(ddStr ?? ""))) return false;
      const mm = parseInt(mmStr, 10);
      const dd = parseInt(ddStr, 10);
      const maxDayByMonth = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      return mm >= 1 && mm <= 12 && dd >= 1 && dd <= maxDayByMonth[mm];
    }

    function tryParseDateParts(raw) {
      const rawTrimmed = String(raw ?? "").trim();

      // New forms are intentionally exact: ASCII hyphens, no internal spaces,
      // and uppercase XXXX only.
      if (rawTrimmed && !/\s/.test(rawTrimmed)) {
        let ym = rawTrimmed.match(/^--(\d{2})-(\d{2})$/);
        if (!ym) ym = rawTrimmed.match(/^XXXX-(\d{2})-(\d{2})$/);
        if (ym && isValidYearlessMonthDay(ym[1], ym[2])) {
          return { yyyyStr: null, mmStr: ym[1], ddStr: ym[2], yearless: true };
        }
      }

      const s = normalizeDateTimeInput(raw);
      const m = s.match(/^(\d{4})([\/-])(\d{2})\2(\d{2})$/);
      if (!m) return null;

      const yyyyStr = m[1];
      const mmStr = m[3];
      const ddStr = m[4];

      const mm = parseInt(mmStr, 10);
      const dd = parseInt(ddStr, 10);

      // Preserve the existing full-date validation exactly.
      if (!(mm >= 1 && mm <= 12)) return null;
      if (!(dd >= 1 && dd <= 31)) return null;

      return { yyyyStr, mmStr, ddStr, yearless: false };
    }

    function dateStrToNanpaCaps(raw) {
      const parts = tryParseDateParts(raw);
      if (!parts) return null;

      let caps = "NE";
      if (!parts.yearless) {
        caps += encodeDigitsOnly(parts.yyyyStr);
        caps += "NEKE";
      }
      caps += encodeDigitsOnly(parts.mmStr);
      caps += "NEKE";
      caps += encodeDigitsOnly(parts.ddStr);
      caps += "N";

      tokenizeNanpaCaps(caps); // sanity-check
      return caps;
    }

    // Returns nanpa-caps for a valid time, else null. Component delimiters use
    // NEKE so the established proper-name, abbreviated-code, and renderer paths
    // continue to share one canonical representation. Fractional seconds use
    // the ordinary NO+NE decimal marker, which renders with the scaled o glyph.
    function timeStrToNanpaCaps(raw) {
      const parts = tryParseTimeParts(raw);
      if (!parts) return null;

      let caps = "NE";
      if (parts.negative) caps += "NO";

      if (parts.hasDays) {
        caps += encodeDigitsOnly(parts.dayStr);
        caps += "NEKE";
      }

      caps += encodeDigitsOnly(parts.hhStr);
      caps += "NEKE";
      caps += encodeDigitsOnly(parts.mmStr);

      if (parts.ssStr != null) {
        caps += "NEKE";
        caps += encodeDigitsOnly(parts.ssStr);
        if (parts.fractionStr != null) {
          caps += "NO";
          caps += "NE";
          caps += encodeDigitsOnly(parts.fractionStr);
        }
      }

      caps += "N";
      tokenizeNanpaCaps(caps); // sanity-check
      return caps;
    }

    function nanpaCapsLooksLikeTime(caps) {
      return nanpaCapsDecodeTimeStrict(caps) != null;
    }

    function nanpaCapsDecodeTimeStrict(caps) {
      let tokens;
      try { tokens = tokenizeNanpaCaps(String(caps).trim().toUpperCase()); }
      catch { return null; }

      if (!tokens || tokens.length < 2) return null;
      if (tokens[0] !== "NE") return null;
      if (tokens[tokens.length - 1] !== "N") return null;

      const finalIndex = tokens.length - 1;
      let i = 1;
      let negativeInput = false;

      if (tokens[i] === "NO") {
        negativeInput = true;
        i += 1;
      }

      const segments = [];
      while (i < finalIndex) {
        let integerStr = "";
        while (i < finalIndex && DIGIT_TOKENS.has(tokens[i])) {
          const ch = TOKEN_TO_DIGIT_CHAR[tokens[i]];
          if (ch == null) return null;
          integerStr += ch;
          i += 1;
        }
        if (!integerStr) return null;

        let fractionStr = null;
        if (tokens[i] === "NO" && tokens[i + 1] === "NE") {
          i += 2;
          fractionStr = "";
          while (i < finalIndex && DIGIT_TOKENS.has(tokens[i])) {
            const ch = TOKEN_TO_DIGIT_CHAR[tokens[i]];
            if (ch == null) return null;
            fractionStr += ch;
            i += 1;
          }
          if (fractionStr.length < 1) return null;
        }

        segments.push({ integerStr, fractionStr });

        if (i === finalIndex) break;
        if (tokens[i] !== "NE" || tokens[i + 1] !== "KE") return null;
        i += 2;
      }

      if (i !== finalIndex) return null;
      if (segments.length < 2 || segments.length > 4) return null;
      if (segments.slice(0, -1).some(seg => seg.fractionStr != null)) return null;

      function isPairInRange(seg) {
        return !!seg && seg.fractionStr == null && /^[0-5]\d$/.test(seg.integerStr);
      }

      function isSecondsInRange(seg) {
        return !!seg && /^[0-5]\d$/.test(seg.integerStr) &&
          (seg.fractionStr == null || /^\d+$/.test(seg.fractionStr));
      }

      function normalizedNegative(daySeg, otherSegs) {
        const allDigits = [daySeg.integerStr, ...otherSegs.map(seg => seg.integerStr),
          ...otherSegs.map(seg => seg.fractionStr || "")].join("");
        const isZero = !/[1-9]/.test(allDigits);
        return { negative: negativeInput && !isZero, isZero };
      }

      if (segments.length === 2) {
        if (negativeInput) return null;
        const [hourSeg, minuteSeg] = segments;
        if (hourSeg.fractionStr != null || !/^\d{1,2}$/.test(hourSeg.integerStr)) return null;
        const hh = parseInt(hourSeg.integerStr, 10);
        if (!(hh >= 0 && hh <= 59) || !isPairInRange(minuteSeg)) return null;
        return {
          hasDays: false,
          negativeInput: false,
          negative: false,
          isZero: hh === 0 && minuteSeg.integerStr === "00",
          dayStr: null,
          hhStr: hourSeg.integerStr,
          mmStr: minuteSeg.integerStr,
          ssStr: null,
          fractionStr: null,
        };
      }

      if (segments.length === 3 && segments[2].fractionStr != null) {
        if (negativeInput) return null;
        const [hourSeg, minuteSeg, secondSeg] = segments;
        if (hourSeg.fractionStr != null || !/^\d{1,2}$/.test(hourSeg.integerStr)) return null;
        const hh = parseInt(hourSeg.integerStr, 10);
        if (!(hh >= 0 && hh <= 59) || !isPairInRange(minuteSeg) || !isSecondsInRange(secondSeg)) return null;
        return {
          hasDays: false,
          negativeInput: false,
          negative: false,
          isZero: !/[1-9]/.test(hourSeg.integerStr + minuteSeg.integerStr + secondSeg.integerStr + secondSeg.fractionStr),
          dayStr: null,
          hhStr: hourSeg.integerStr,
          mmStr: minuteSeg.integerStr,
          ssStr: secondSeg.integerStr,
          fractionStr: secondSeg.fractionStr,
        };
      }

      if (segments.length === 3) {
        const [daySeg, hourSeg, minuteSeg] = segments;
        if (daySeg.fractionStr != null || !/^\d+$/.test(daySeg.integerStr)) return null;
        if (!isPairInRange(hourSeg) || !isPairInRange(minuteSeg)) return null;
        const signState = normalizedNegative(daySeg, [hourSeg, minuteSeg]);
        return {
          hasDays: true,
          negativeInput,
          negative: signState.negative,
          isZero: signState.isZero,
          dayStr: daySeg.integerStr,
          hhStr: hourSeg.integerStr,
          mmStr: minuteSeg.integerStr,
          ssStr: null,
          fractionStr: null,
        };
      }

      const [daySeg, hourSeg, minuteSeg, secondSeg] = segments;
      if (daySeg.fractionStr != null || !/^\d+$/.test(daySeg.integerStr)) return null;
      if (!isPairInRange(hourSeg) || !isPairInRange(minuteSeg) || !isSecondsInRange(secondSeg)) return null;
      const signState = normalizedNegative(daySeg, [hourSeg, minuteSeg, secondSeg]);
      return {
        hasDays: true,
        negativeInput,
        negative: signState.negative,
        isZero: signState.isZero,
        dayStr: daySeg.integerStr,
        hhStr: hourSeg.integerStr,
        mmStr: minuteSeg.integerStr,
        ssStr: secondSeg.integerStr,
        fractionStr: secondSeg.fractionStr,
      };
    }

    function normalizeTimeNegativeZeroCaps(caps) {
      const decoded = nanpaCapsDecodeTimeStrict(caps);
      if (!decoded || !decoded.negativeInput || !decoded.isZero) return caps;

      let tokens;
      try { tokens = tokenizeNanpaCaps(String(caps).trim().toUpperCase()); }
      catch { return caps; }
      if (tokens[0] === "NE" && tokens[1] === "NO") tokens.splice(1, 1);
      return tokens.join("");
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

    function nanpaCapsDecodeYearlessDateStrict(caps) {
      let tokens;
      try { tokens = tokenizeNanpaCaps(String(caps).trim().toUpperCase()); }
      catch { return null; }
      if (tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;
      let i = 1;
      function readDigit() {
        const ch = TOKEN_TO_DIGIT_CHAR[tokens[i]];
        if (ch == null) return null;
        i += 1;
        return ch;
      }
      const m1 = readDigit(); if (m1 == null) return null;
      const m2 = readDigit(); if (m2 == null) return null;
      if (tokens[i] !== "NE" || tokens[i + 1] !== "KE") return null;
      i += 2;
      const d1 = readDigit(); if (d1 == null) return null;
      const d2 = readDigit(); if (d2 == null) return null;
      if (i !== tokens.length - 1) return null;
      const mmStr = m1 + m2;
      const ddStr = d1 + d2;
      return isValidYearlessMonthDay(mmStr, ddStr) ? { mmStr, ddStr } : null;
    }

    function nanpaCapsIsValidDate(caps) {
      return nanpaCapsDecodeDateStrict(caps) != null;
    }

    function nanpaCapsIsValidTimeOrDate(caps) {
      // Date precedence is intentional: future time grammars may overlap valid
      // date shapes, so a valid date must be claimed before testing as a time.
      return nanpaCapsIsValidDate(caps) || nanpaCapsIsValidTime(caps);
    }

    function maskNumericScanRanges(text, hits) {
      const s = String(text ?? "");
      if (!s || !Array.isArray(hits) || hits.length === 0) return s;

      const chars = s.split("");
      for (const hit of hits) {
        const start = Math.max(0, hit?.index | 0);
        const end = Math.min(chars.length, Math.max(start, hit?.end | 0));
        for (let i = start; i < end; i++) chars[i] = NUMERIC_SCAN_HARD_BOUNDARY_CHAR;
      }
      return chars.join("");
    }

    function findCoordinateSequences(text, { mixedStyle = "short" } = {}) {
      const s = String(text ?? "");
      if (!s) return [];
      const out = [];
      const re = /(?:#~)?(?:ma|lon):\([^()\r\n]*\)/g;
      let m;
      while ((m = re.exec(s)) !== null) {
        const raw = String(m[0] || "");
        const start = m.index | 0;
        const end = start + raw.length;
        const before = start > 0 ? s[start - 1] : "";
        const after = end < s.length ? s[end] : "";
        if (before && /[A-Za-z0-9_#~]/.test(before)) continue;
        if (after && /[A-Za-z0-9_]/.test(after)) continue;
        const semantic = _npTryParseCoordinateInput(raw, {
          ...coordinateParserOptionsForCurrentRenderer(mixedStyle),
          nanpaColonParsing: true
        });
        if (!semantic) continue;
        out.push({ kind: "coordinate", match: raw, index: start, end, coordinateSemantic: semantic });
      }
      return out;
    }

    function findGenericNumericStartGlyphSequences(text, { mixedStyle = "short" } = {}) {
      // This syntax is a nanpa-format sub-option: even when its explicit flag is
      // enabled, it must remain inactive whenever nanpa-format parsing/rendering
      // is disabled.
      if (!getNanpaColonParsing()) return [];
      const s = String(text ?? "");
      if (!s) return [];

      // Generic scalar head syntax:
      //   <glyph>:(<one complete nanpa-linja-n numeric expression>)
      // The glyph, colon and opening parenthesis must be contiguous. Existing
      // ma:/lon: coordinate tuples are claimed earlier and therefore retain
      // their established comma-separated coordinate semantics.
      const out = [];
      const re = /[A-Za-z][A-Za-z0-9_^<>]*:\([^()\r\n]*\)/g;
      let m;
      while ((m = re.exec(s)) !== null) {
        const raw = String(m[0] || "");
        const candidateHead = raw.slice(0, raw.indexOf(":"));
        if (!getEnableGenericNumericStartGlyphSyntax() &&
            !temporalNumericHeadEnabled(candidateHead, __enableTemporalNumericHeads)) continue;
        const start = m.index | 0;
        const end = start + raw.length;
        const before = start > 0 ? s[start - 1] : "";
        const after = end < s.length ? s[end] : "";
        if (before && /[A-Za-z0-9_#~]/.test(before)) continue;
        if (after && /[A-Za-z0-9_]/.test(after)) continue;

        const parsed = NanpaParser.parseNumber(raw, {
          numericMode: getNanpaLinjanMode(),
          mixedStyle: mixedStyle === "long" ? "long" : "short",
          relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
          relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanRendering(),
          nanpaColonParsing: getNanpaColonParsing(),
          nanpaColonRendering: getNanpaColonRendering(),
          abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
          numericCartoucheStartGlyph: getNumericCartoucheStartGlyph(),
          enableGenericNumericStartGlyphSyntax: getEnableGenericNumericStartGlyphSyntax(),
          enableTemporalNumericHeads: __enableTemporalNumericHeads,
          enableHexParsing: getEnableHexParsing(),
          enableBinaryParsing: getEnableBinaryParsing(),
          enableBinaryRendering: getEnableBinaryRendering()
        });
        if (!parsed || parsed.isCoordinate || parsed.isHex || parsed.isBinary || !parsed.caps) continue;
        if (!Array.isArray(parsed.innerCodepoints) || parsed.innerCodepoints.length === 0) continue;

        out.push({
          kind: "genericNumericStartGlyph",
          match: raw,
          index: start,
          end,
          parsed
        });
      }
      return out;
    }

    function findTimeSequencesWithCaps(text) {
      const s = String(text ?? "");
      if (!s) return [];

      // No lookbehind: capture a non-digit boundary (or start-of-string) in group 1.
      // Candidate validation is delegated to timeStrToNanpaCaps so malformed
      // ranges and fractional-second syntax is validated as a complete value.
      //const re = /(^|[^0-9])([+-]?\d+(?::\d{2}){1,3}(?:\.\d+)?)(?![0-9.:])/g;
      const re = /(^|[^0-9])([+-]?\d+(?::\d{2}){1,3}(?:\.\d+)?)(?![0-9:]|\.+[0-9:])/g;

      const out = [];
      let m;
      while ((m = re.exec(s)) !== null) {
        // With the boundary-capture regex, the time is in group 2.
        const lead = m[1] ?? "";
        const raw = m[2];
        if (!raw) continue;
        // Do not reinterpret the right-hand side of an arithmetic sign as a
        // standalone time when the sign was consumed as the boundary.
        if ((lead === "-" || lead === "+") && !/^[+-]/.test(raw)) continue;
        // Do not accept a valid-looking suffix cut from a malformed longer
        // colon/decimal sequence.
        if (lead === ":" || lead === ".") continue;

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

      const out = [];
      function collect(re) {
        let m;
        while ((m = re.exec(s)) !== null) {
          const lead = m[1] ?? "";
          const raw = m[2];
          if (!raw) continue;
          const start = (m.index | 0) + String(lead).length;
          const end = start + raw.length;
          const parts = tryParseDateParts(raw);
          if (!parts) continue;
          const caps = dateStrToNanpaCaps(raw);
          if (caps != null) out.push({ kind: "date", match: raw, index: start, end, caps, dateKind: parts.yearless ? "yearless" : "full", semanticKind: "date" });
        }
      }

      // Preserve the existing full-date scanner and its boundaries unchanged.
      collect(/(^|[^0-9])(\d{4}[\/-]\d{2}[\/-]\d{2})(?!\d)/g);
      // New yearless forms use stricter token boundaries so they are not cut
      // from identifiers or malformed longer hyphen runs.
      collect(/(^|[^A-Za-z0-9_-])(--\d{2}-\d{2})(?![A-Za-z0-9_-])/g);
      collect(/(^|[^A-Za-z0-9_-])(XXXX-\d{2}-\d{2})(?![A-Za-z0-9_-])/g);

      out.sort((a, b) => a.index - b.index || b.end - a.end);
      const filtered = [];
      let lastEnd = -1;
      for (const hit of out) {
        if (hit.index < lastEnd) continue;
        filtered.push(hit);
        lastEnd = hit.end;
      }
      return filtered;
    }

    function numberStrToNanpaCaps(
      s,
      { thousandsChar = ",", groupFractionTriplets = true, fractionGroupSize = 3, mixedStyle = "short" } = {}
    ) {
      if (s == null) throw new Error("s must be a string");
      const source = String(s).trim();
      if (!source) throw new Error("Empty value cannot be encoded");
      if (/\s/.test(source)) throw new Error("Whitespace terminates a digit-based numeric token");
      let raw = normalizeLooseSeparators(source);

      if (groupFractionTriplets) {
        raw = groupFractionDigitsOnly(raw, ".", fractionGroupSize, "_");
      }

      let hasLeadingPlus = false;
      if (raw.startsWith("+")) {
        hasLeadingPlus = true;
        raw = raw.slice(1).trim();
        if (!raw) throw new Error("Missing numeric part after leading '+' sign");
      }

      function stripFinalTerminator(segCaps) {
        if (!segCaps) return segCaps;
        if (!segCaps.endsWith("N")) throw new Error(`Segment caps did not end with 'N': ${segCaps}`);
        return segCaps.slice(0, -1);
      }

      function encodeSingleNumberSegment(segment, includeInitialNe, includeLeadingPlus = false) {
        let seg = String(segment).trim();
        if (seg === "") throw new Error(`Empty numeric segment in ${s}`);

        if (seg.slice(0, 1).toUpperCase() === "N") {
          seg = seg.slice(1).trim();
          if (seg === "") throw new Error(`Missing numeric part after leading 'N' prefix in ${s}`);
        }

        const out = [];
        if (includeInitialNe) out.push("NE");
        if (includeInitialNe && includeLeadingPlus) out.push("NS");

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
          // Magnitude suffixes are case-sensitive: k, M, B, T; uppercase K is a literal tail.
          const last = seg.slice(-1);
          if (last === "k" || last === "T" || last === "M" || last === "B") {
            magnitudeSuffixKeCount =
              (last === "k") ? 1 :
              (last === "M") ? 2 :
              (last === "B") ? 3 : 4; // T = trillion = four base-1000 boundaries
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
        const hasLooseSep = /-/.test(ip);

        if (hasLooseSep) {
          let ip2 = String(ip)
            .replace(/-+/g, "-")
            .trim();

          ip2 = ip2.replace(/^-+/, "").replace(/-+$/, "");
          if (ip2 === "") ip2 = "0";

          for (const ch of ip2) {
            if (/\d/.test(ch)) { out.push(decimalDigitToNanpaToken(ch)); continue; }
            if (ch === "-") { pushNene(); continue; }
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

          for (const d of groups[0]) out.push(decimalDigitToNanpaToken(d));

          const nGroups = groups.length;
          const lastNonTrailingIdx = nGroups - trailingZeroGroups;

          for (let idx = 1; idx < lastNonTrailingIdx; idx++) {
            out.push("NE","KE");
            for (const d of groups[idx]) out.push(decimalDigitToNanpaToken(d));
          }

          if (trailingZeroGroups > 0) {
            out.push("NE");
            // Preserve the complete base-1000 magnitude as one uninterrupted
            // KE run. The tokenizer and renderer consume arbitrarily long runs
            // as repeated KE-family tokens; no artificial NE boundary is needed.
            out.push("KE".repeat(trailingZeroGroups));
          }
        }

        if (hasDecimal) {
          out.push("NO","NE");

          if (!fracPart) throw new Error(`Missing fraction digits after '.' in "${s}"`);

          for (const ch of fracPart) {
            if (/\d/.test(ch)) { out.push(decimalDigitToNanpaToken(ch)); continue; }
            if (ch === "_") { pushNene(); continue; }
            if (ch === ",") { pushNene(); continue; }
            if (ch === "-") { pushNene(); continue; }
            throw new Error(`Unsupported character "${ch}" in fraction part of "${s}"`);
          }
        }

        if (magnitudeSuffixKeCount > 0) {
          out.push("NE");
          // Keep all KE pairs consecutive, including T (four KE) and
          // future magnitudes longer than the currently named suffixes.
          out.push("KE".repeat(magnitudeSuffixKeCount));
        }

        out.push("N");
        return out.join("");
      }

      if (raw.includes("+")) {
        const [left, right] = raw.split("+", 2);
        let leftCaps = encodeSingleNumberSegment(left, true, hasLeadingPlus);

        if (!right.includes("/")) throw new Error(`Mixed number must contain '/' after '+': ${s}`);
        const [num, den] = right.split("/", 2);

        let numCaps = encodeSingleNumberSegment(num, false);
        let denCaps = encodeSingleNumberSegment(den, false);

        leftCaps = stripFinalTerminator(leftCaps);
        numCaps = stripFinalTerminator(numCaps);

        const mixedSep = (mixedStyle === "short") ? "NOKO" : "NONONO";
        return leftCaps + mixedSep + numCaps + "NONO" + denCaps;
      }

      if (raw.includes("/")) {
        const [num, den] = raw.split("/", 2);
        let numCaps = encodeSingleNumberSegment(num, true, hasLeadingPlus);
        let denCaps = encodeSingleNumberSegment(den, false);
        numCaps = stripFinalTerminator(numCaps);
        return numCaps + "NONO" + denCaps;
      }

      return encodeSingleNumberSegment(raw, true, hasLeadingPlus);
    }

    function tryParseScientificDecimalToCaps(rawValue, opts = {}) {
      let raw = String(rawValue ?? "").trim();
      if (!raw) return null;
      raw = raw.replace(/[−‒–—]/g, "-");

      const mantissaPattern = String.raw`([+-]?(?:(?:\d[\d,_-]*)(?:\.\d[\d,_-]*)?|(?:\.\d[\d,_-]*)))`;
      const eRe = new RegExp(String.raw`^${mantissaPattern}[eE]([+-]?\d+)$`);
      const powWithCaretRe = new RegExp(String.raw`^${mantissaPattern}\*10\^([+-]?\d+)$`);
      const powSignedNoCaretRe = new RegExp(String.raw`^${mantissaPattern}\*10([+-]\d+)$`);

      const m = raw.match(eRe) || raw.match(powWithCaretRe) || raw.match(powSignedNoCaretRe);
      if (!m) return null;

      let mantissa = String(m[1] ?? "").trim();
      let exponent = String(m[2] ?? "").trim();
      if (!mantissa || !exponent) return null;
      // A plus on the mantissa is the number's explicit leading sign and is
      // preserved. A plus on the exponent is intentionally ignored.
      if (exponent.startsWith("+")) exponent = exponent.slice(1).trim();
      if (!/^-?\d+$/.test(exponent)) return null;

      const mantissaCaps = numberStrToNanpaCaps(mantissa, opts);
      const exponentCaps = numberStrToNanpaCaps(exponent, { ...opts, groupFractionTriplets: false });
      if (!mantissaCaps.endsWith("N") || !exponentCaps.startsWith("NE") || !exponentCaps.endsWith("N")) return null;

      const mantissaCore = mantissaCaps.slice(0, -1);
      const exponentCore = exponentCaps.slice(2, -1);
      if (!mantissaCore || !exponentCore) return null;

      const caps = mantissaCore + "NEKO" + exponentCore + "N";
      tokenizeNanpaCaps(caps);
      return caps;
    }

    function decimalStringToCaps(rawDecimal, opts = {}) {
      // NEW: support trailing percent sign and inject OK into caps
      let raw = String(rawDecimal ?? "").trim();
      let percent = false;

      if (/\s/.test(raw)) throw new Error("Whitespace terminates a digit-based numeric token");
      if (/%$/.test(raw)) {
        percent = true;
        raw = raw.slice(0, -1);
        if (!raw) throw new Error("Missing numeric part before '%'");
      }

      const normalized = normalizeVulgarFractionInput(raw);
      const scientificCaps = tryParseScientificDecimalToCaps(normalized, opts);

      const baseCaps = scientificCaps
        ? scientificCaps
        : looksLikeNanpaCaps(normalized)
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

      const scientificHits = [];
      // Scientific notation uses the same terminal-punctuation rule as ordinary
      // numeric input. A sentence full stop may immediately follow the exponent,
      // but a decimal continuation such as "1e8.5" must not be accepted as the
      // complete scientific value "1e8" plus punctuation. An optional percent
      // suffix belongs to the scientific expression and is kept in the numeric
      // cartouche before any following sentence punctuation.
      const scientificRe = /(^|[^A-Za-z0-9_.])([+-]?(?:(?:\d[\d,_-]*)(?:\.\d[\d,_-]*)?|(?:\.\d[\d,_-]*))(?:[eE][+-]?\d+|\*10\^[+-]?\d+|\*10[+-]\d+)(?:%)?)(?=$|[^A-Za-z0-9_.]|\.(?!\d))/g;
      let sm;
      while ((sm = scientificRe.exec(s)) !== null) {
        const lead = sm[1] ?? "";
        const rawCandidate = String(sm[2] ?? "");
        const candidate = rawCandidate.trim();
        if (!candidate) continue;
        const candidateOffset = rawCandidate.indexOf(candidate);
        const start = (sm.index | 0) + String(lead).length + Math.max(0, candidateOffset);
        const end = start + candidate.length;
        try {
          const caps = decimalStringToCaps(candidate, {
            thousandsChar: ",",
            groupFractionTriplets: true,
            fractionGroupSize: 3,
            ...opts,
          });
          scientificHits.push({ kind: "decimal", match: candidate, index: start, end, caps });
        } catch {
          // ignore
        }
      }

      const vulgarChars = "¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞↉";
      const re = new RegExp(
        String.raw`(?<![A-Za-z0-9])` +
        String.raw`(` +
          String.raw`(?:(?<![A-Za-z0-9])\+|-)?\d*[${vulgarChars}]` +
          "|" +
          String.raw`(?:(?<![A-Za-z0-9])\+|-)?\d[\d,_-]*\+\d[\d,_-]*\/\d[\d,_-]*` +
          "|" +
          String.raw`(?:(?<![A-Za-z0-9])\+|-)?\d[\d,_-]*\/\d[\d,_-]*` +
          "|" +
          String.raw`(?:(?<![A-Za-z0-9])\+|-)?(?:\d[\d,_-]*|\.\d+)(?:\.\d[\d,_-]*)?(?:[kMTB])?` +
        String.raw`)` +
        String.raw`(?:%)?` +          // whitespace terminates the numeric token
        // Do not backtrack into a partial number when a literal suffix follows.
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

      results.push(...scientificHits);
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

      const re = /#~(?:[A-Za-z]+~)?\+?[A-Za-z]+/g;
      const out = [];
      let m;

      while ((m = re.exec(s)) !== null) {
        const raw = m[0];
        if (!raw) continue;

        const start = m.index | 0;
        const end = start + raw.length;
        // Require a complete token for the *new* explicit-head form, but
        // retain legacy prefix-scanning behaviour for ordinary #~ codes.
        if (/^#~[A-Za-z]+~/.test(raw) && end < s.length &&
            /[A-Za-z0-9_~]/.test(s[end])) continue;

        try {
          const parsed = tryParseNanpaLinjanNumberCodeToCaps(raw);
          // The new explicit #~k yearless-date form must be a complete code token.
          // Do not claim a valid date prefix from a longer alphanumeric identifier.
          if (parsed?.semanticKind === "date" && end < s.length && /[A-Za-z0-9_]/.test(s[end])) continue;
          if (parsed?.caps) out.push({
            kind: parsed.semanticKind === "date" ? "date" : "code",
            index: start,
            end,
            caps: parsed.caps,
            semanticKind: parsed.semanticKind || null,
            dateKind: parsed.dateKind || null,
            semanticStartGlyph: parsed.semanticStartGlyph || null
          });
        } catch {
          // ignore invalid codes
        }
      }

      return out;
    }

        function makeNanpaLinjanProperNameHitFromSpan(rawSpan, start) {
      const source = String(rawSpan ?? "");
      const compact = source.replace(/[ \t]+/g, "");
      if (compact.length < 5) return null;

      const typedNumeric = nanpaTypedNumericProperNameToInfo(source);
      if (typedNumeric?.caps) {
        return {
          kind: "name",
          index: start,
          end: start + String(rawSpan).length,
          caps: typedNumeric.caps,
          semanticKind: typedNumeric.semanticKind || null,
          semanticStartGlyph: typedNumeric.semanticStartGlyph
        };
      }

      const typedDateTime = nanpaTypedDateTimeProperNameToInfo(source);
      if (typedDateTime?.caps) {
        return {
          kind: "name",
          index: start,
          end: start + String(rawSpan).length,
          caps: typedDateTime.caps,
          semanticKind: typedDateTime.semanticKind,
          dateKind: typedDateTime.dateKind,
          semanticStartGlyph: typedDateTime.semanticStartGlyph || null
        };
      }

      if (!isValidNanpaLinjanProperName(source)) return null;

      const caps = nanpaLinjanProperNameToCaps(source);
      if (!caps) return null;

      return {
        kind: "name",
        index: start,
        end: start + String(rawSpan).length,
        caps
      };
    }

    function findNanpaLinjanProperNameSequencesWithCaps(text) {
      const s = String(text ?? "");
      if (!s) return [];

      nanpaDebugEmit("proper-name-scanner:start", { text: s });
      const hits = [];

      // Scan physical lines independently. A nanpa-linja-n proper-name numeric
      // cartouche must never be matched across a newline.
      const lineRe = /[^\r\n]+/g;
      let lineMatch;

      while ((lineMatch = lineRe.exec(s)) !== null) {
        const line = lineMatch[0];
        const lineStart = lineMatch.index | 0;

        const words = [];
        const wordRe = /[A-Za-z]+/g;
        let wm;

        while ((wm = wordRe.exec(line)) !== null) {
          words.push({
            raw: wm[0],
            start: lineStart + wm.index,
            end: lineStart + wm.index + wm[0].length
          });
        }

        for (let i = 0; i < words.length; i++) {
          const first = words[i];

          // Legacy numeric proper names start with Ne.... The alternative head
          // is deliberately case-sensitive so lowercase nanpa remains the
          // ordinary Toki Pona glyph and can never start a numeric proper name.
          const startsLegacyNanpaName = /^ne/i.test(first.raw);
          const startsNanpaColonName = getNanpaColonParsing() &&
            (first.raw === "Nanpa" || /^Nanpa[a-z]+$/.test(first.raw));
          const startsTypedDateTimeName = getNanpaColonParsing() &&
            (first.raw === "Tenpo" || first.raw === "Suno");
          const startsTypedNumericName = getNanpaColonParsing() &&
            (first.raw === "Toki" || (__enableTemporalNumericHeads &&
              ["Sike", "Mun", "Ilo", "Meso", "Lili", "Sitelen"].includes(first.raw)));
          if (!startsLegacyNanpaName && !startsNanpaColonName && !startsTypedDateTimeName && !startsTypedNumericName) continue;

          let best = null;
          let bestJ = -1;
          const maxJ = Math.min(words.length - 1, i + 20);

          for (let j = i; j <= maxJ; j++) {
            // A spaced nanpa-linja-n proper-name continuation word must be capitalized.
            // This prevents ordinary lowercase toki pona words such as "en" from being
            // swallowed into the preceding numeric proper-name run:
            //
            //   Newen en  ->  [Newen] en
            //
            // while still allowing:
            //
            //   Nenin One Len -> [Nenin One Len]
            //
            if (j > i && !/^[A-Z]/.test(words[j].raw)) break;

            const spanStart = first.start;
            const spanEnd = words[j].end;
            const rawSpan = s.slice(spanStart, spanEnd);

            // Only horizontal whitespace is allowed inside a spaced proper name.
            // Punctuation and newlines terminate the candidate span.
            if (!/^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(rawSpan)) continue;

            const hit = makeNanpaLinjanProperNameHitFromSpan(rawSpan, spanStart);
            if (hit) {
              best = hit;
              bestJ = j;
            }
          }

          // Toki is deliberately conservative: it may claim a numeric proper
          // name only when the complete contiguous capitalized proper-name run
          // is numeric. Do not accept a valid numeric prefix of a longer invalid
          // name such as "Toki Wetesen Pona".
          if (startsTypedNumericName && best && bestJ + 1 < words.length) {
            const nextWord = words[bestJ + 1];
            const between = s.slice(words[bestJ].end, nextWord.start);
            if (/^[A-Z]/.test(nextWord.raw) && /^[ \t]+$/.test(between)) {
              best = null;
              bestJ = -1;
            }
          }

          if (best) {
            nanpaDebugEmit("proper-name-scanner:selected", {
              sourceText: s.slice(best.index, best.end),
              index: best.index,
              end: best.end,
              caps: best.caps,
              startWord: first.raw,
              bestJ
            });
            hits.push(best);
            i = bestJ;
          }
        }
      }

      nanpaDebugTable("proper-name-scanner:final-hits", hits.map(h => ({
        kind: h.kind,
        sourceText: s.slice(h.index, h.end),
        index: h.index,
        end: h.end,
        caps: h.caps
      })));
      return hits;
    }

function findNanpaLinjanTpPhraseSequences(text) {
      const s = String(text ?? "");
      if (!s) return [];

      const tokens = [];
      const reTok = /\S+/g;
      let m;
      while ((m = reTok.exec(s)) !== null) {
        const raw = m[0];
        // Only a terminal punctuation suffix may be attached to a phrase word.
        // Keep that punctuation outside the numeric hit so it is rendered and
        // spoken through the normal punctuation path. Internal punctuation does
        // not silently normalize into a valid nanpa-linja-n phrase word.
        const wordMatch = /^([A-Za-z]+)([)\]},.;:!?]*)$/.exec(raw);
        const wordRaw = wordMatch ? wordMatch[1] : "";
        tokens.push({
          raw,
          norm: wordRaw.toLowerCase(),
          start: m.index,
          wordEnd: m.index + wordRaw.length,
          end: (m.index + raw.length),
          trailingPunctuation: wordMatch ? wordMatch[2] : ""
        });
      }
      if (tokens.length < 3) return [];

      const digitWords = nanpaLinjanDigitWordSet();

      const hits = [];
      for (let i = 0; i < tokens.length - 2; i++) {
        if (tokens[i].norm !== "nanpa") continue;
        const n1 = tokens[i + 1]?.norm;
        if (!(n1 === "esun" || n1 === "en" || n1 === "e")) continue;

        let bestJ = -1;
        let bestWords = null;

        for (let j = i + 2; j < tokens.length; j++) {
          if (tokens[j].norm !== "nanpa") continue;

          const words = [];

          for (let k = i; k <= j; k++) {
            const token = tokens[k];
            const w = token.norm;
            if (!w) break;
            // Attached punctuation terminates the phrase. It is allowed only on
            // the final closing "nanpa" token, where it remains outside the hit.
            if (k < j && token.trailingPunctuation) break;
            words.push(w);
          }

          if (words.length !== (j - i + 1)) continue;
          const parsed = tryParseNanpaLinjanTpPhraseWords(words);
          if (!parsed) continue;

          bestJ = j;
          bestWords = parsed.words;
        }

        if (bestJ >= 0 && bestWords) {
          hits.push({
            kind: "tpPhrase",
            index: tokens[i].start,
            end: tokens[bestJ].wordEnd,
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
        (h.caps || h.hexSemantic || h.binarySemantic || (Array.isArray(h.words) && h.words.length > 0))
      );

      function priority(kind) {
        if (kind === "hex" || kind === "binary") return 6;
        if (kind === "date") return 5;
        if (kind === "decimal") return 4;
        if (kind === "time") return 4;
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

      nanpaDebugTable("hit-merge:selected", out.map(h => ({
        kind: h.kind,
        index: h.index,
        end: h.end,
        caps: h.caps || null,
        words: Array.isArray(h.words) ? h.words.join(" ") : null
      })));
      return out;
    }

    /* ============================
       TP phrase helpers
       ============================ */
    function nanpaLinjanDigitWordSet() {
      return new Set(
        Object.values(TOKEN_TO_DIGIT_WORD).filter(w => NANPA_LINJA_N_WORD_TO_CP[w] != null)
      );
    }

    const RELAXED_NANPA_PHRASE_FOLLOWERS = Object.freeze({
      wan: "ala",
      pipi: "ike",
      tu: "uta",
      luka: "uta",
      mun: "uta",
      jo: "open"
    });
    const RELAXED_ONLY_NANPA_PHRASE_WORDS = new Set(["ala", "ike", "uta"]);

    function isAllowedNanpaLinjanTpPhraseWord(words, index) {
      const w = words[index];
      if (w === "nasin") return false;
      if (NANPA_LINJA_N_WORD_TO_CP[w] == null) return false;
      if (w === "open" && words[index - 1] === "jo") return getRelaxedNanpaLinjanParsing();
      if (!RELAXED_ONLY_NANPA_PHRASE_WORDS.has(w)) return true;
      if (!getRelaxedNanpaLinjanParsing()) return false;
      if (index <= 2 || index >= words.length - 1) return false;
      return RELAXED_NANPA_PHRASE_FOLLOWERS[words[index - 1]] === w;
    }

    function hasAdjacentNanpaLinjanDigitWords(words) {
      const digitWords = nanpaLinjanDigitWordSet();
      for (let i = 1; i < (words || []).length; i++) {
        if (digitWords.has(words[i - 1]) && digitWords.has(words[i])) return true;
      }
      return false;
    }

    function canonicalizeScientificTpPhraseWords(inputWords) {
      const words = Array.from(inputWords ?? []).map(normalizeTpWord).filter(Boolean);
      const legacyPatterns = [
        {
          old: ["nena", "e", "kala", "open", "wan", "e", "nena", "ijo", "nena", "e", "kala", "open"],
          replacement: ["nena", "e", "kala", "open"]
        },
        {
          old: ["nena", "e", "kala", "open", "wan", "ala", "nena", "ijo", "nena", "e", "kala", "open"],
          replacement: ["nena", "e", "kala", "open"]
        },
        {
          old: ["nena", "en", "kala", "open", "wan", "en", "nena", "ijo", "nena", "en", "kala", "open"],
          replacement: ["nena", "e", "kala", "open"]
        },
        {
          old: ["nena", "en", "kala", "open", "wan", "ala", "nena", "ijo", "nena", "en", "kala", "open"],
          replacement: ["nena", "e", "kala", "open"]
        },
        {
          old: ["nasa", "e", "kala", "open", "wan", "esun", "nasa", "ijo", "nasa", "e", "kala", "open"],
          replacement: ["nasa", "e", "kala", "open"]
        },
        {
          old: ["nasa", "e", "kala", "open", "wan", "ala", "nasa", "ijo", "nasa", "e", "kala", "open"],
          replacement: ["nasa", "e", "kala", "open"]
        }
      ];

      const out = [];
      for (let i = 0; i < words.length; ) {
        let matched = null;
        for (const pattern of legacyPatterns) {
          if (
            i + pattern.old.length <= words.length &&
            pattern.old.every((word, offset) => words[i + offset] === word)
          ) {
            matched = pattern;
            break;
          }
        }

        if (matched) {
          out.push(...matched.replacement);
          i += matched.old.length;
        } else {
          out.push(words[i]);
          i += 1;
        }
      }
      return out;
    }

    function tryParseNanpaLinjanTpPhraseWords(inputWords) {
      const words = Array.from(inputWords ?? []).map(normalizeTpWord).filter(Boolean);

      if (words.length < 3) return null;
      if (words[0] !== "nanpa") return null;
      if (!(words[1] === "esun" || words[1] === "en" || words[1] === "e")) return null;
      if (words[words.length - 1] !== "nanpa") return null;

      for (let i = 0; i < words.length; i++) {
        if (!isAllowedNanpaLinjanTpPhraseWord(words, i)) return null;
      }

      // Reject mixed/partially abbreviated forms such as
      // [nanpa en wan tu en nanpa]. Fully abbreviated input is handled by
      // tryParseFullyAbbreviatedNanpaLinjanCartoucheWords() and only inside [].
      if (hasAdjacentNanpaLinjanDigitWords(words)) return null;

      let canonicalWords = canonicalizeScientificTpPhraseWords(words);

      // Canonical rendering is based on numeric meaning, not legacy source
      // scaffolding. Before the explicit-positive Nene convention existed,
      // [nanpa en nena en ...] could be accepted as an unsigned full form.
      // Keep accepting that input, but render it as the equivalent modern
      // unsigned form [nanpa e ...], with the obsolete leading nena/en pair
      // removed. This must be distinguished from the new positive opening
      // [nanpa e nena en ...], where nena/en is semantically significant.
      const hasLegacyUnsignedLeadingSpacer =
        canonicalWords.length >= 6 &&
        canonicalWords[0] === "nanpa" &&
        canonicalWords[1] === "en" &&
        canonicalWords[2] === "nena" &&
        canonicalWords[3] === "en";

      if (hasLegacyUnsignedLeadingSpacer) {
        canonicalWords = ["nanpa", "e", ...canonicalWords.slice(4)];
      }

      // en remains accepted as legacy/full input wherever e is accepted, but
      // e is the canonical rendered scaffolding. The sole exception is the
      // semantically significant en in the new positive full opening.
      const hasExplicitPositiveOpening =
        canonicalWords.length >= 5 &&
        canonicalWords[0] === "nanpa" &&
        canonicalWords[1] === "e" &&
        canonicalWords[2] === "nena" &&
        canonicalWords[3] === "en";
      canonicalWords = canonicalWords.map((word, index) =>
        word === "en" && !(hasExplicitPositiveOpening && index === 3) ? "e" : word
      );

      const digitWords = nanpaLinjanDigitWordSet();

      const payload = canonicalWords.slice(2, -1);
      const hasDigit = payload.some(w => digitWords.has(w));
      if (!hasDigit) return null;

      // Backward compatibility: legacy full cartouches begin [nanpa en ...].
      // That same prefix is now also the explicit-positive abbreviated marker.
      // Give a legacy full form precedence only when its payload contains at
      // least one full-cartouche scaffolding glyph beyond the opening en.
      // Otherwise leave [nanpa en <abbreviated payload> nanpa] for the
      // abbreviated-positive parser below.
      if (words[1] === "en") {
        const hasLegacyFullScaffolding = words.slice(2, -1).some(w => {
          const cp = NANPA_LINJA_N_WORD_TO_CP[w];
          return cp === CP_E || NUMERIC_CARTOUCHE_ABBREVIATION_DROP_AFTER_FIRST_NANPA.has(cp);
        });
        if (!hasLegacyFullScaffolding) return null;
      }

      return { words: canonicalWords };
    }

    function nanpaLinjanWordsToCodepoints(words, { mode = "traditional" } = {}) {
      let sourceWords = Array.from(words ?? []);
      if (getNanpaColonRendering() && sourceWords.length >= 3 &&
          normalizeTpWord(sourceWords[0]) === "nanpa" &&
          (normalizeTpWord(sourceWords[1]) === "e" || normalizeTpWord(sourceWords[1]) === "en" || normalizeTpWord(sourceWords[1]) === "esun")) {
        sourceWords = [sourceWords[0], ":", ...sourceWords.slice(2)];
      }
      const cps = [];
      for (const w0 of sourceWords) {
        const rawWord = String(w0 ?? "").trim().toLowerCase();
        const w = rawWord === ":" ? ":" : normalizeTpWord(w0);
        const cp = NANPA_LINJA_N_WORD_TO_CP[w];
        if (cp == null) return null;
        cps.push(cp);
      }
      if (mode === "uniform") return uniformizeNanpaLinjanCartoucheCps(cps);
      return cps;
    }

    function tryParseFullyAbbreviatedNanpaLinjanCartoucheWords(inputWords) {
      const words = Array.from(inputWords ?? []).map(normalizeTpWord).filter(Boolean);
      if (words.length < 3) return null;
      if (words[0] !== "nanpa") return null;
      if (words[words.length - 1] !== "nanpa") return null;

      const isExplicitPositive = words.length >= 4 && words[1] === "en";
      const cps = [];
      let hasDigit = false;
      const digitWords = new Set(
        Object.values(TOKEN_TO_DIGIT_WORD).filter(w => NANPA_LINJA_N_WORD_TO_CP[w] != null)
      );

      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w === "nasin") return null;
        if (RELAXED_ONLY_NANPA_PHRASE_WORDS.has(w)) return null;
        const cp = NANPA_LINJA_N_WORD_TO_CP[w];
        if (cp == null) return null;

        const isFinalNanpa = (cp === CP_NANPA && i === words.length - 1);
        const isPositiveMarker = isExplicitPositive && i === 1 && cp === CP_EN;
        if (i > 0 && !isFinalNanpa && !isPositiveMarker && NUMERIC_CARTOUCHE_ABBREVIATION_DROP_AFTER_FIRST_NANPA.has(cp)) {
          // Apart from the one leading en positive marker, abbreviated numeric
          // cartouches cannot contain full-form scaffolding.
          return null;
        }

        if (digitWords.has(w)) hasDigit = true;
        cps.push(cp);
      }

      if (!hasDigit) return null;
      return { words, cps, isExplicitPositive };
    }

    function tpWordsToCodepoints(wordsOrTokens) {
      const cps = [];
      for (const w of (wordsOrTokens ?? [])) {
        const cp = WORD_TO_UCSUR_CP[w];
        if (cp != null) cps.push(cp);
      }
      return cps;
    }

    function setTextQuality(ctx, textRendering = __textRendering ?? DEFAULT_TEXT_RENDERING) {
      applyCanvasTextRendering(ctx, textRendering);
      try { ctx.fontKerning = "normal"; } catch (_) {}
    }



    function haloWidthForPx(px) {
      const p = Math.max(8, Number(px ?? 56));

      // User override: 0 => auto; otherwise exact px width.
      const override = getHaloWidthOverridePx();
      if (override > 0) return override;

      // Auto: ~10% of font size; clamp to sane minimum/maximum
      return Math.max(2, Math.min(24, Math.round(p * 0.10)));
    }


    function drawTextWithOptionalHalo(ctx, text, x, yBaseline, { px, fontFamily, fillCss, cartoucheScaleFontPx = px, textRendering = __textRendering ?? DEFAULT_TEXT_RENDERING }) {
      const haloEnabled = getHaloEnabled();
      const haloCss = getHaloHex();

      ctx.font = canvasFontShorthand(px, fontFamily, cartoucheScaleFontPx);
      setTextQuality(ctx, textRendering);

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

    function isReddishHex(hex) {
      const m = /^#([0-9a-f]{6})$/i.exec(String(hex || "").trim());
      if (!m) return false;
      const s = m[1];
      const r = parseInt(s.slice(0, 2), 16);
      const g = parseInt(s.slice(2, 4), 16);
      const b = parseInt(s.slice(4, 6), 16);
      return r >= 120 && r > g * 1.2 && r > b * 1.2;
    }

    function resolveUnknownStrokeColor(display, fgHex) {
      const mode = String(display?.colorMode || "auto").toLowerCase();
      if (mode === "custom" && display?.color) return String(display.color);
      if (mode === "yellow") return "#C9A500";
      if (mode === "red") return "#D00000";
      return isReddishHex(fgHex) ? "#C9A500" : "#D00000";
    }

    function drawUnknownOutlineBox(ctx, drawX, glyphBaseline, m, display, fgHex) {
      const pad = Math.max(1, Number(display?.paddingPx ?? 2));
      const lineWidth = Math.max(1, Number(display?.lineWidthPx ?? 1.5));
      const boxX = Math.floor(drawX - pad);
      const boxY = Math.floor(glyphBaseline - (m.ascent ?? 0) - pad);
      const boxW = Math.max(1, Math.ceil((m.w ?? 0) + pad * 2));
      const boxH = Math.max(1, Math.ceil((m.h ?? ((m.ascent ?? 0) + (m.descent ?? 0))) + pad * 2));

      ctx.save();
      ctx.strokeStyle = resolveUnknownStrokeColor(display, fgHex);
      ctx.lineWidth = lineWidth;
      if (display?.dash) ctx.setLineDash([4, 2]);
      ctx.strokeRect(boxX, boxY, boxW, boxH);
      ctx.restore();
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
      const banned = new Set(["ota", "kolon", "koma", "te", "to", "zz"]);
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

    const TP_PROPER_NAME_LATIN_LETTERS_RE = /^[aeijklmnostpuw]+$/i;

    function isStandaloneCapitalizedProperNameCandidate(token) {
      return /^[A-Z]/.test(String(token ?? ""));
    }

    function lettersToStrictRandomProperNameGlyphCps(word) {
      const s = String(word ?? "");
      if (!/^[A-Za-z]+$/.test(s)) return null;
      if (!TP_PROPER_NAME_LATIN_LETTERS_RE.test(s)) return null;

      const cps = [];
      for (const ch of s.toLowerCase()) {
        const cp = randomGlyphCpForLetter(ch);
        if (cp == null) return null;
        cps.push(cp);
      }
      return cps;
    }

    function emitUnknownTextElement(elements, text, { fontPx, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null } = {}) {
      if (!getShowUnknownText()) return;
      makeLiteralTextElement(elements, text, {
        fontPx,
        fontFamily: FONT_FAMILY_UNKNOWN || FONT_FAMILY_LITERAL,
        addLeadingGap: true,
        isUnrecognized: true,
        unknownDisplay: getUnknownTextDisplay(),
        sourceText: String(text ?? ""),
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
      });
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

            if (isClose && !isBackslashEscapedAt(s, j)) { found = true; break; }
            j++;
          }
          if (!found) break;

          pushText(start, i);
          out.push({
            kind: "quote",
            value: s.slice(i + 1, j),
            openQuote: openCh,
            closeQuote: s[j],
            sourceStart: i,
            sourceEnd: j + 1
          });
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

    function fillRoundedRectPath(ctx, x, y, w, h, r) {
      const radius = Math.max(0, Math.min(Number(r) || 0, Math.max(0, w) / 2, Math.max(0, h) / 2));
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }


    function detectCartoucheBottomRuleY(ctx, {
      runX,
      runWidth,
      baselineY,
      fontPx,
      canvasW,
      canvasH,
      alphaThreshold = 8
    } = {}) {
      const w = Math.max(0, Math.floor(Number(canvasW || ctx?.canvas?.width || 0)));
      const h = Math.max(0, Math.floor(Number(canvasH || ctx?.canvas?.height || 0)));
      if (!ctx || w <= 0 || h <= 0) return null;

      const px = Math.max(8, Number(fontPx || 56));
      const x0 = Math.max(0, Math.floor(Number(runX || 0) - px * 0.04));
      const x1 = Math.min(w, Math.ceil(Number(runX || 0) + Math.max(1, Number(runWidth || 0)) + px * 0.04));
      const span = Math.max(1, x1 - x0);
      if (span <= 1) return null;

      let data;
      try {
        data = ctx.getImageData(0, 0, w, h).data;
      } catch {
        return null;
      }

      const rowCounts = new Int32Array(h);
      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        let count = 0;
        for (let x = x0; x < x1; x++) {
          if (data[row + x * 4 + 3] > alphaThreshold) count++;
        }
        rowCounts[y] = count;
      }

      function findLowestRowWithCoverage(frac, minAbs) {
        const threshold = Math.max(minAbs, Math.round(span * frac));
        // Start near the baseline rather than at the top so the upper cartouche
        // rule can never win. Search downward-to-upward so we get the bottom
        // edge of the actual lower rule, not its centre.
        const startY = Math.max(0, Math.min(h - 1, Math.floor(Number(baselineY || 0) - px * 0.22)));
        for (let y = h - 1; y >= startY; y--) {
          if (rowCounts[y] >= threshold) return y;
        }
        return null;
      }

      // Normal case: the lower cartouche rule is a long horizontal row.
      let y = findLowestRowWithCoverage(0.30, Math.max(4, Math.round(px * 0.90)));
      if (y != null) return y;

      // Narrow or sparse fonts: reduce coverage but still require a recognisable
      // horizontal rule, not just a few pixels from an inner glyph.
      y = findLowestRowWithCoverage(0.18, Math.max(3, Math.round(px * 0.55)));
      if (y != null) return y;

      // Last-resort detection: use the lowest ink row in the cartouche run. This
      // is still measured from the rendered pixels; it is not a baseline guess.
      const minInk = Math.max(2, Math.round(px * 0.10));
      const startY = Math.max(0, Math.min(h - 1, Math.floor(Number(baselineY || 0) - px * 0.10)));
      for (let yy = h - 1; yy >= startY; yy--) {
        if (rowCounts[yy] >= minInk) return yy;
      }

      return null;
    }


    function hexToRgbLocal(hex) {
      const m = /^#([0-9a-f]{6})$/i.exec(String(hex || "").trim());
      if (!m) return null;
      const s = m[1];
      return {
        r: parseInt(s.slice(0, 2), 16),
        g: parseInt(s.slice(2, 4), 16),
        b: parseInt(s.slice(4, 6), 16)
      };
    }

    function detectCartoucheBottomForegroundRuleY(ctx, {
      runX,
      runWidth,
      baselineY,
      fontPx,
      canvasW,
      canvasH,
      fgCss,
      alphaThreshold = 32,
      colorTolerance = 80
    } = {}) {
      const w = Math.max(0, Math.floor(Number(canvasW || ctx?.canvas?.width || 0)));
      const h = Math.max(0, Math.floor(Number(canvasH || ctx?.canvas?.height || 0)));
      if (!ctx || w <= 0 || h <= 0) return null;

      const fg = hexToRgbLocal(fgCss || "#111111");
      if (!fg) return null;

      const px = Math.max(8, Number(fontPx || 56));
      const x0 = Math.max(0, Math.floor(Number(runX || 0) - px * 0.04));
      const x1 = Math.min(w, Math.ceil(Number(runX || 0) + Math.max(1, Number(runWidth || 0)) + px * 0.04));
      const span = Math.max(1, x1 - x0);
      if (span <= 1) return null;

      let data;
      try {
        data = ctx.getImageData(0, 0, w, h).data;
      } catch {
        return null;
      }

      function isForegroundPixel(i) {
        const a = data[i + 3];
        if (a <= alphaThreshold) return false;

        const dr = Math.abs(data[i] - fg.r);
        const dg = Math.abs(data[i + 1] - fg.g);
        const db = Math.abs(data[i + 2] - fg.b);

        return (dr + dg + db) <= colorTolerance;
      }

      const rowCounts = new Int32Array(h);

      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        let count = 0;
        for (let x = x0; x < x1; x++) {
          if (isForegroundPixel(row + x * 4)) count++;
        }
        rowCounts[y] = count;
      }

      const startY = Math.max(0, Math.min(h - 1, Math.floor(Number(baselineY || 0) - px * 0.22)));
      const threshold = Math.max(4, Math.round(span * 0.18));

      for (let y = h - 1; y >= startY; y--) {
        if (rowCounts[y] >= threshold) return y;
      }

      return null;
    }



    function computeManualCartoucheTallyGroups(ctx, innerCps, manualTallies, { fontPx, runX, baselineY, cartoucheBottomY, glyphLayout = null, manualTallyLiftPx = 0 }) {
      const tallies = Array.from(manualTallies ?? []);
      const px = Math.max(8, Number(fontPx ?? 56));
      const layout = Array.isArray(glyphLayout) ? glyphLayout : [];
      const startChar = String.fromCodePoint(CARTOUCHE_START_CP);
      let penX = Number(runX || 0) + (ctx.measureText(startChar).width || 0);

      // Manual tally marks are external attachments below the cartouche bottom line.
      // Keep every measurement proportional to font size so PNG/PDF/canvas exports match.
      const strokeW = Math.max(1.5, fontPx * 0.045); // wider, closer to font stroke
      const gap = fontPx * 0.075;                    // a bit more spread
      const h = fontPx * 0.10;                       // about 50% shorter
      const belowGap = 0;                            // touch bottom rule

      const detectedBottomY = Number.isFinite(Number(cartoucheBottomY)) ? Number(cartoucheBottomY) : null;
      const fallbackBottomY = Number(baselineY || 0) + px * 0.20;
      const bottomRuleY = detectedBottomY != null ? detectedBottomY : fallbackBottomY;
      const liftPx = Math.max(0, Number(manualTallyLiftPx) || 0);
      // A small positive lift overlaps the first tally pixel with the bottom rule,
      // avoiding a one-pixel anti-aliasing gap in configured tiny font renders.
      const yTop = bottomRuleY - liftPx;
      const yBottom = yTop + h;

      const groups = [];
      for (let i = 0; i < innerCps.length; i++) {
        const count = Math.max(0, Math.min(8, Number(tallies[i] || 0) | 0));
        const ch = String.fromCodePoint(innerCps[i]);
        const advance = Math.max(1, ctx.measureText(ch).width || px * 0.7);

        if (count > 0) {
          const layoutItem = layout[i];
          const layoutX = Number(layoutItem?.x);
          const layoutWidth = Number(layoutItem?.width);
          const hasMeasuredLayout = Number.isFinite(layoutX) && Number.isFinite(layoutWidth) && layoutWidth > 0;
          const centerX = hasMeasuredLayout ? layoutX + layoutWidth / 2 : penX + advance / 2;
          const totalW = (count <= 1) ? strokeW : (count * strokeW + (count - 1) * gap);
          const firstX = centerX - totalW / 2 + strokeW / 2;
          const strokes = [];
          for (let k = 0; k < count; k++) {
            const x = firstX + k * (strokeW + gap);
            strokes.push({ x, yTop, yBottom, strokeW });
          }
          groups.push({
            ownerGlyphIndex: i,
            count,
            strokes,
            bounds: {
              left: firstX - strokeW / 2,
              right: firstX + (count - 1) * (strokeW + gap) + strokeW / 2,
              top: yTop,
              bottom: yBottom
            }
          });
        }

        penX += advance;
      }
      return { groups, strokeW, gap, height: h, belowGap, bottomY: yBottom };
    }

    function drawManualCartoucheTallies(ctx, innerCps, manualTallies, { fontPx, fontFamily, runX, baselineY, cartoucheW, cartoucheH, padPx, haloEnabled, haloCss, fgCss, cartoucheRunWidth = null, cartoucheBottomY = null, glyphLayout = null, manualTallyLiftPx = 0, cartoucheScaleFontPx = fontPx }) {
      const tallies = Array.from(manualTallies ?? []);
      if (!tallies.some(n => Number(n) > 0)) return null;

      const px = Math.max(8, Number(fontPx ?? 56));
      const fam = fontFamily || FONT_FAMILY_TEXT;
      ctx.save();
      ctx.textBaseline = "alphabetic";
      ctx.font = canvasFontShorthand(px, fam, cartoucheScaleFontPx);
      setTextQuality(ctx);

      let detectedBottomY = Number.isFinite(Number(cartoucheBottomY))
        ? Number(cartoucheBottomY)
        : null;

      // Fallback only. Normal manual-tally cartouches should pass cartoucheBottomY
      // from the clean foreground-only mask in renderFontCartoucheToCanvas().
      if (detectedBottomY == null) {
        detectedBottomY = detectCartoucheBottomRuleY(ctx, {
          runX,
          runWidth: cartoucheRunWidth,
          baselineY,
          fontPx: px,
          canvasW: cartoucheW,
          canvasH: cartoucheH
        });
      }

      const { groups, strokeW } = computeManualCartoucheTallyGroups(ctx, innerCps, tallies, {
        fontPx: px,
        runX,
        baselineY,
        cartoucheBottomY: detectedBottomY,
        glyphLayout,
        manualTallyLiftPx
      });
      if (!groups.length) { ctx.restore(); return null; }

      // Keep the halo backing attached to the cartouche bottom rule, but start the
      // visible tally strokes slightly below that rule so they do not eat into it.
      const tallyStrokeTopInset = 0;
      let haloLayout = {
        enabled: false,
        color: haloCss || "#FFFFFF",
        padX: 0,
        padBottom: 0,
        radius: 0
      };

      if (haloEnabled) {
        const haloW = Math.max(1, haloWidthForPx(px));
        const padX = haloW * 0.85;
        const padBottom = haloW * 0.85;

        const radius = Math.max(
          1.25,
          Math.min(haloW, px * 0.045)
        );

        haloLayout = {
          enabled: true,
          color: haloCss || "#FFFFFF",
          widthPx: haloW,
          padX,
          padBottom,
          radius
        };

        ctx.save();
        ctx.fillStyle = haloCss || "#FFFFFF";

        for (const group of groups) {
          const b = group.bounds;
          const topY = b.top + tallyStrokeTopInset;

          fillRoundedRectPath(
            ctx,
            b.left - padX,
            topY,
            (b.right - b.left) + padX * 2,
            Math.max(1, (b.bottom - topY) + padBottom),
            radius
          );

          ctx.fill();
        }

        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = fgCss || "#111";
      ctx.lineWidth = strokeW;
      ctx.lineCap = "butt";

      for (const group of groups) {
        for (const s of group.strokes) {
          ctx.beginPath();
          ctx.moveTo(s.x, s.yTop + tallyStrokeTopInset);
          ctx.lineTo(s.x, s.yBottom);
          ctx.stroke();
        }
      }

      ctx.restore();
      ctx.restore();

      // Publish the exact canvas geometry. Vector export translates this layout
      // from the cartouche canvas text origin/baseline to the vector run origin/
      // baseline instead of independently estimating tally positions.
      return {
        version: 1,
        coordinateSpace: "cartouche-canvas",
        textOriginXPx: Number(runX || 0),
        baselineYPx: Number(baselineY || 0),
        strokeWidthPx: strokeW,
        lineCap: "butt",
        topInsetPx: tallyStrokeTopInset,
        halo: haloLayout,
        groups: groups.map(group => ({
          ownerGlyphIndex: group.ownerGlyphIndex,
          count: group.count,
          bounds: { ...group.bounds },
          strokes: group.strokes.map(stroke => ({ ...stroke }))
        }))
      };
    }

    function normalizeManualTallyInputForCartouche(innerCps, manualTallies) {
      const cpsIn = Array.from(innerCps || []).map(cp => Number(cp));
      const tallyCp = (WORD_TO_UCSUR_CP && WORD_TO_UCSUR_CP[","] != null) ? WORD_TO_UCSUR_CP[","] : 0xF199E;
      const modeIsManual = (typeof getCartoucheTallyMode === "function") && getCartoucheTallyMode() === "manual";
      const commaEnabled = (typeof getCartoucheCommaTallyMarks !== "function") || getCartoucheCommaTallyMarks();
      const inputTallies = Array.isArray(manualTallies) ? manualTallies.map(n => Math.max(0, Math.min(8, Number(n) || 0))) : [];

      if (!modeIsManual || !commaEnabled) {
        return {
          cps: cpsIn,
          manualTallies: Array.isArray(manualTallies) ? inputTallies : null,
          changed: false
        };
      }

      // Final hard stop for manual mode: the font run must never contain raw
      // U+F199E or comma codepoints inside a cartouche. They are renderer
      // instructions, attached to the immediately previous non-tally glyph.
      // This is deliberately done here, at the last boundary before fillText(),
      // so raw UCSUR previews and all parser paths behave the same way.
      const outCps = [];
      const outTallies = [];
      let changed = false;
      let sourceGlyphIndex = 0;

      for (const cp of cpsIn) {
        if (cp === tallyCp || cp === 0x002C) {
          if (outTallies.length > 0) {
            const i = outTallies.length - 1;
            outTallies[i] = Math.min(8, (outTallies[i] || 0) + 1);
          }
          changed = true;
          continue;
        }

        outCps.push(cp);
        const existing = sourceGlyphIndex < inputTallies.length ? inputTallies[sourceGlyphIndex] : 0;
        outTallies.push(Math.max(0, Math.min(8, Number(existing) || 0)));
        sourceGlyphIndex += 1;
      }

      const hasAnyManual = outTallies.some(n => Number(n) > 0);
      return {
        cps: changed ? outCps : cpsIn,
        manualTallies: hasAnyManual ? outTallies : null,
        changed
      };
    }

    function renderFontCartoucheToCanvas(canvas, innerCps, { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss, manualTallies = null, renderFullCps = null, canonicalToRenderSpans = null, manualTallyLiftPx = 0, cartoucheScaleFontPx = fontPx, allowEmptyCartouche = false }) {
      if (!canvas) throw new Error("renderFontCartoucheToCanvas: canvas missing");
      if (!innerCps || (innerCps.length === 0 && !allowEmptyCartouche)) return { w: 0, h: 0, baselineY: 0 };

      const normalizedTallyInput = normalizeManualTallyInputForCartouche(innerCps, manualTallies);
      const renderInnerCps = normalizedTallyInput.cps;
      const renderManualTallies = normalizedTallyInput.manualTallies;
      if (!renderInnerCps || (renderInnerCps.length === 0 && !allowEmptyCartouche)) return { w: 0, h: 0, baselineY: 0 };

      const px = fontPx;
      const pad = padPx;

      // Keep the left padding unchanged, but reduce right padding.
      // This avoids visible trailing transparent canvas space after numeric cartouches
      // without moving the opening cartouche edge or risking left-edge clipping.
      const padLeft = pad;
      const padRight = Math.max(0, Math.round(pad * RIGHT_CARTOUCHE_PAD_SCALE));

      const fam = fontFamily || FONT_FAMILY_TEXT;
      const hasManualTallies = !!(renderManualTallies && Array.isArray(renderManualTallies) && renderManualTallies.some(n => Number(n) > 0));

      const canonicalFullCps = [CARTOUCHE_START_CP, ...renderInnerCps, CARTOUCHE_END_CP];
      const effectiveRenderFullCps = validateRenderCodepoints(renderFullCps) || canonicalFullCps;
      const effectiveSpans = normalizeCanonicalToRenderSpans(canonicalToRenderSpans, canonicalFullCps.length, effectiveRenderFullCps.length)
        || (effectiveRenderFullCps.length === canonicalFullCps.length ? identityCanonicalToRenderSpans(canonicalFullCps) : canonicalFullCps.map((_cp, index) => ({ canonicalIndex: index, renderStart: 0, renderEnd: effectiveRenderFullCps.length })));
      const run = effectiveRenderFullCps.map(cp => String.fromCodePoint(cp)).join("");

      const ctx = canvas.getContext("2d", {  alpha: true , willReadFrequently: true });
      ctx.textBaseline = "alphabetic";
      ctx.font = canvasFontShorthand(px, fam, cartoucheScaleFontPx);
      setTextQuality(ctx);
      const m = ctx.measureText(run);

      const ascent  = (m.actualBoundingBoxAscent  != null) ? m.actualBoundingBoxAscent  : Math.ceil(px * 0.95);
      const descent = (m.actualBoundingBoxDescent != null) ? m.actualBoundingBoxDescent : Math.ceil(px * 0.35);

      const left  = (m.actualBoundingBoxLeft  != null) ? m.actualBoundingBoxLeft  : 0;
      const right = (m.actualBoundingBoxRight != null) ? m.actualBoundingBoxRight : Math.ceil(m.width);

      const haloW = haloEnabled ? haloWidthForPx(px) : 0;
      const tallySideExtra = 0;
      const tallyBottomExtra = hasManualTallies ? Math.ceil(px * 0.34 + (haloEnabled ? haloW * 0.90 : 0)) : 0;

      const w = Math.max(1, Math.ceil(left + right + padLeft + padRight + haloW * 2 + tallySideExtra * 2));
      const h = Math.max(1, Math.ceil(ascent + descent + pad * 2 + haloW * 2 + tallyBottomExtra));

      canvas.width = w;
      canvas.height = h;

      const ctx2 = canvas.getContext("2d", { alpha: true , willReadFrequently: true});
      ctx2.clearRect(0, 0, w, h);
      ctx2.textBaseline = "alphabetic";
      ctx2.font = canvasFontShorthand(px, fam, cartoucheScaleFontPx);
      setTextQuality(ctx2);

      const x = padLeft + left + haloW + tallySideExtra;
      const baselineY = pad + ascent + haloW;

      // Detect the cartouche bottom rule on a clean foreground-only mask.
      // Do not detect it from the final halo/composited canvas, because halo pixels
      // and anti-aliasing shift the apparent bottom edge, especially at small sizes.
      let cleanCartoucheBottomY = null;

      if (hasManualTallies) {
        const mask = document.createElement("canvas");
        mask.width = w;
        mask.height = h;

        const mctx = mask.getContext("2d", { alpha: true, willReadFrequently: true });
        mctx.clearRect(0, 0, w, h);
        mctx.textBaseline = "alphabetic";
        mctx.font = canvasFontShorthand(px, fam, cartoucheScaleFontPx);
        setTextQuality(mctx);

        mctx.fillStyle = "#000000";
        mctx.fillText(run, x, baselineY);

        const cleanBottomInkRow = detectCartoucheBottomRuleY(mctx, {
          runX: x,
          runWidth: Math.max(1, Number(m.width || 0)),
          baselineY,
          fontPx: px,
          canvasW: w,
          canvasH: h,
          alphaThreshold: 8
        });

        // detectCartoucheBottomRuleY returns the lowest ink row of the cartouche
        // bottom rule. The manual tally strokes should start at the lower edge of
        // that row, not inside the ink row itself.
        cleanCartoucheBottomY = Number.isFinite(Number(cleanBottomInkRow))
          ? Number(cleanBottomInkRow) + 1
          : null;
      }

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

      // Audio-only geometry. Canonical inner glyphs retain their semantic
      // identity while the adapter map locates the corresponding rendered span.
      const audioGlyphLayout = [];
      {
        const renderChars = effectiveRenderFullCps.map(cp => String.fromCodePoint(cp));
        const prefixAdvances = [0];
        let prefix = "";
        for (const ch of renderChars) {
          prefix += ch;
          const measured = Number(ctx2.measureText(prefix).width);
          prefixAdvances.push(Number.isFinite(measured) ? measured : prefixAdvances[prefixAdvances.length - 1]);
        }

        const top = Math.max(0, baselineY - ascent - Math.max(1, haloW));
        const componentHeight = Math.max(1, Math.min(h - top, ascent + descent + haloW * 2));
        const minimumWidth = Math.max(2, Math.round(px * 0.08));
        for (let i = 0; i < renderInnerCps.length; i++) {
          const span = effectiveSpans[i + 1] || { renderStart: 0, renderEnd: effectiveRenderFullCps.length };
          const leftAdvance = prefixAdvances[Math.max(0, Math.min(prefixAdvances.length - 1, span.renderStart))] || 0;
          const rightAdvance = prefixAdvances[Math.max(0, Math.min(prefixAdvances.length - 1, span.renderEnd))] || leftAdvance;
          const left = Math.max(0, Math.min(w, x + leftAdvance));
          const right = Math.max(left, Math.min(w, x + rightAdvance));
          audioGlyphLayout.push({
            componentIndex: i,
            cp: renderInnerCps[i],
            x: left,
            y: top,
            width: Math.max(minimumWidth, right - left),
            height: componentHeight
          });
        }
      }

      let manualTallyLayout = null;
      if (hasManualTallies) {
        manualTallyLayout = drawManualCartoucheTallies(ctx2, renderInnerCps, renderManualTallies, {
          fontPx: px,
          fontFamily: fam,
          runX: x,
          baselineY,
          cartoucheW: w,
          cartoucheH: h,
          padPx: pad,
          haloEnabled,
          haloCss,
          fgCss,
          cartoucheRunWidth: Math.max(1, Number(m.width || 0)),
          cartoucheBottomY: cleanCartoucheBottomY,
          glyphLayout: audioGlyphLayout,
          manualTallyLiftPx,
          cartoucheScaleFontPx
        });
      }

      return {
        w,
        h,
        baselineY,
        inkAscent: Math.ceil(ascent),
        inkDescent: Math.ceil(descent + tallyBottomExtra),
        haloW,
        pad,
        padLeft,
        padRight,
        rightCartouchePadScale: RIGHT_CARTOUCHE_PAD_SCALE,
        drawX: x,
        hasManualTallies,
        renderInnerCps: Array.from(renderInnerCps),
        renderFullCps: Array.from(effectiveRenderFullCps),
        canonicalToRenderSpans: effectiveSpans.map(item => ({ ...item })),
        renderManualTallies: Array.isArray(renderManualTallies) ? renderManualTallies.slice() : null,
        audioGlyphLayout,
        manualTallyLayout: cloneManualTallyLayout(manualTallyLayout)
      };
    }

    function findFirstStableOpaqueColumn(canvas, { alphaThreshold = 8, minOpaquePixels = 4, stableCols = 2 } = {}) {
      if (!canvas) return null;
      const w = canvas.width | 0;
      const h = canvas.height | 0;
      if (w <= 0 || h <= 0) return null;

      const ctx = canvas.getContext("2d", { alpha: true , willReadFrequently: true});
      const data = ctx.getImageData(0, 0, w, h).data;
      const counts = new Int32Array(w);

      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let x = 0; x < w; x++) {
          if (data[row + x * 4 + 3] > alphaThreshold) counts[x]++;
        }
      }

      for (let x = 0; x < w; x++) {
        let ok = true;
        for (let k = 0; k < stableCols; k++) {
          const xi = x + k;
          if (xi >= w || counts[xi] < minOpaquePixels) {
            ok = false;
            break;
          }
        }
        if (ok) return x;
      }
      return null;
    }

    function cropTransparentColumns(canvas, { alphaThreshold = 1 } = {}) {
      if (!canvas) return { canvas, cropLeft: 0, cropRight: 0 };
      const w = canvas.width | 0;
      const h = canvas.height | 0;
      if (w <= 0 || h <= 0) return { canvas, cropLeft: 0, cropRight: 0 };

      const ctx = canvas.getContext("2d", { alpha: true , willReadFrequently: true});
      const data = ctx.getImageData(0, 0, w, h).data;

      function columnHasInk(x) {
        for (let y = 0; y < h; y++) {
          if (data[(y * w + x) * 4 + 3] > alphaThreshold) return true;
        }
        return false;
      }

      let left = 0;
      while (left < w && !columnHasInk(left)) left++;

      let right = w - 1;
      while (right >= left && !columnHasInk(right)) right--;

      if (left === 0 && right === w - 1) return { canvas, cropLeft: 0, cropRight: 0 };

      const newW = Math.max(1, right - left + 1);
      const out = document.createElement("canvas");
      out.width = newW;
      out.height = h;

      const outCtx = out.getContext("2d", { alpha: true , willReadFrequently: true});
      outCtx.clearRect(0, 0, newW, h);
      outCtx.drawImage(canvas, left, 0, newW, h, 0, 0, newW, h);

      return { canvas: out, cropLeft: left, cropRight: Math.max(0, w - 1 - right) };
    }

    function findInteriorGlyphStartColumn(canvas, {
      alphaThreshold = 8,
      minOpaquePixels = 3,
      stableCols = 2,
      clearCols = 2,
      bandTopFrac = 0.22,
      bandBottomFrac = 0.78
    } = {}) {
      if (!canvas) return null;
      const w = canvas.width | 0;
      const h = canvas.height | 0;
      if (w <= 0 || h <= 0) return null;

      const ctx = canvas.getContext("2d", { alpha: true, willReadFrequently: true });
      const data = ctx.getImageData(0, 0, w, h).data;

      const y0 = Math.max(0, Math.min(h - 1, Math.floor(h * bandTopFrac)));
      const y1 = Math.max(y0 + 1, Math.min(h, Math.ceil(h * bandBottomFrac)));

      const counts = new Int32Array(w);
      for (let y = y0; y < y1; y++) {
        const row = y * w * 4;
        for (let x = 0; x < w; x++) {
          if (data[row + x * 4 + 3] > alphaThreshold) counts[x]++;
        }
      }

      function hasStableInkAt(x) {
        for (let k = 0; k < stableCols; k++) {
          const xi = x + k;
          if (xi >= w || counts[xi] < minOpaquePixels) return false;
        }
        return true;
      }

      function hasStableGapAt(x) {
        for (let k = 0; k < clearCols; k++) {
          const xi = x + k;
          if (xi >= w) return true;
          if (counts[xi] >= minOpaquePixels) return false;
        }
        return true;
      }

      // Find left wall in the middle band.
      let wallStart = -1;
      for (let x = 0; x < w; x++) {
        if (hasStableInkAt(x)) {
          wallStart = x;
          break;
        }
      }
      if (wallStart < 0) return null;

      // Find where that wall ends and the interior gap begins.
      let gapStart = -1;
      for (let x = wallStart + 1; x < w; x++) {
        if (hasStableGapAt(x)) {
          gapStart = x;
          break;
        }
      }
      if (gapStart < 0) return null;

      // Find first interior glyph after the gap.
      for (let x = gapStart + clearCols; x < w; x++) {
        if (hasStableInkAt(x)) return x;
      }

      return null;
    }

function repairQuotedCartoucheLeftEdgeWithLipuDonor(canvas, cps, { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss, cartoucheScaleFontPx = fontPx }) {
  if (!canvas) return null;

  const donorCp = WORD_TO_UCSUR_CP["lili"];
  if (donorCp == null) return null;

  const donor = document.createElement("canvas");
  renderFontCartoucheToCanvas(donor, [donorCp], { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss, cartoucheScaleFontPx });

  const w = canvas.width | 0;
  const h = canvas.height | 0;
  const donorW = donor.width | 0;
  const donorH = donor.height | 0;
  if (w <= 0 || h <= 0 || donorW <= 0 || donorH <= 0) return canvas;

  const alphaThreshold = haloEnabled ? 4 : 12;

  function alphaAt(data, width, x, y) {
    return data[(y * width + x) * 4 + 3];
  }

  function getPixel(data, width, x, y) {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  }

  function setPixel(data, width, x, y, rgba) {
    const i = (y * width + x) * 4;
    data[i] = rgba[0];
    data[i + 1] = rgba[1];
    data[i + 2] = rgba[2];
    data[i + 3] = rgba[3];
  }

  function findMidlineLeftmostOpaqueX(targetCanvas) {
    const tw = targetCanvas.width | 0;
    const th = targetCanvas.height | 0;
    if (tw <= 0 || th <= 0) return null;

    const ctx = targetCanvas.getContext("2d", { alpha: true, willReadFrequently: true });
    const img = ctx.getImageData(0, 0, tw, th);
    const data = img.data;

    const rows = [
      Math.max(0, Math.min(th - 1, Math.floor(th * 0.50))),
      Math.max(0, Math.min(th - 1, Math.floor(th * 0.50) - 1)),
      Math.max(0, Math.min(th - 1, Math.floor(th * 0.50) + 1)),
    ];

    const xs = [];
    for (const y of rows) {
      let xFound = -1;
      for (let x = 0; x < tw; x++) {
        if (alphaAt(data, tw, x, y) > alphaThreshold) {
          xFound = x;
          break;
        }
      }
      if (xFound >= 0) xs.push(xFound);
    }

    if (!xs.length) return null;
    xs.sort((a, b) => a - b);
    return xs[Math.floor(xs.length / 2)];
  }

  const realAnchor = findMidlineLeftmostOpaqueX(canvas);
  const donorAnchor = findMidlineLeftmostOpaqueX(donor);

  if (realAnchor == null || donorAnchor == null) {
    return cropTransparentColumns(canvas).canvas;
  }

  const donorInteriorX =
    findInteriorGlyphStartColumn(donor, {
      alphaThreshold: alphaThreshold,
      minOpaquePixels: Math.max(2, Math.round((donor.height || 1) * 0.08)),
      stableCols: 2,
      clearCols: 2,
      bandTopFrac: 0.22,
      bandBottomFrac: 0.78
    }) ??
    Math.min(donor.width | 0, donorAnchor + Math.max(8, Math.round((donor.width || 1) * 0.18)));

  const realInteriorX =
    findInteriorGlyphStartColumn(canvas, {
      alphaThreshold: alphaThreshold,
      minOpaquePixels: Math.max(2, Math.round((canvas.height || 1) * 0.08)),
      stableCols: 2,
      clearCols: 2,
      bandTopFrac: 0.22,
      bandBottomFrac: 0.78
    }) ??
    Math.min(canvas.width | 0, realAnchor + Math.max(8, Math.round((canvas.width || 1) * 0.18)));

  const transferInteriorX = Math.min(donorInteriorX, realInteriorX);

  const destX = Math.max(0, realAnchor - donorAnchor);

  const donorCopyW = Math.max(1, Math.min(transferInteriorX, donorW, w - destX));
  const pasteW = Math.max(1, Math.min(donorCopyW, w - destX));

  const donorCtx = donor.getContext("2d", { alpha: true, willReadFrequently: true });
  const donorImg = donorCtx.getImageData(0, 0, donorW, donorH);
  const donorData = donorImg.data;

  function findFirstTransparentInsideXForRow(dy, firstDonorX) {
    if (firstDonorX < 0) return null;

    let wallEndX = -1;
    for (let x = firstDonorX; x < pasteW && x < donorW; x++) {
      if (alphaAt(donorData, donorW, x, dy) > alphaThreshold) {
        wallEndX = x;
      } else {
        break;
      }
    }

    if (wallEndX < 0) return null;

    for (let x = wallEndX + 1; x < pasteW && x < donorW; x++) {
      if (alphaAt(donorData, donorW, x, dy) <= alphaThreshold) {
        return x;
      }
    }

    return null;
  }

  const midY0 = Math.max(0, Math.floor(h * 0.25));
  const midY1 = Math.min(h, Math.ceil(h * 0.75));

  const patch = document.createElement("canvas");
  patch.width = pasteW;
  patch.height = h;
  const patchCtx = patch.getContext("2d", { alpha: true, willReadFrequently: true });
  const patchImg = patchCtx.createImageData(pasteW, h);
  const patchData = patchImg.data;

  for (let y = 0; y < h; y++) {
    const dy = Math.max(0, Math.min(donorH - 1, y));

    let firstDonorX = -1;
    for (let x = 0; x < pasteW; x++) {
      if (x < donorW && alphaAt(donorData, donorW, x, dy) > alphaThreshold) {
        firstDonorX = x;
        break;
      }
    }

    if (firstDonorX < 0) continue;

    const firstPx = getPixel(donorData, donorW, firstDonorX, dy);

    let stopX = transferInteriorX;

    if (y >= midY0 && y < midY1) {
      const insideTransparentX = findFirstTransparentInsideXForRow(dy, firstDonorX);
      if (insideTransparentX != null) {
        stopX = Math.min(stopX, insideTransparentX);
      }
    }

    for (let x = 0; x < pasteW; x++) {
      if (x < firstDonorX) {
        setPixel(patchData, pasteW, x, y, firstPx);
      } else if (x < stopX && x < donorW) {
        setPixel(patchData, pasteW, x, y, getPixel(donorData, donorW, x, dy));
      }
    }
  }

  patchCtx.putImageData(patchImg, 0, 0);

  const repair = document.createElement("canvas");
  repair.width = w;
  repair.height = h;
  const rctx = repair.getContext("2d", { alpha: true, willReadFrequently: true });
  rctx.clearRect(0, 0, w, h);
  rctx.drawImage(canvas, 0, 0);
  rctx.drawImage(patch, destX, 0);

  const repImg = rctx.getImageData(0, 0, w, h);
  const repData = repImg.data;

  for (let y = 0; y < h; y++) {
    const dy = Math.max(0, Math.min(donorH - 1, y));

    let firstDonorX = -1;
    for (let x = 0; x < pasteW; x++) {
      if (x < donorW && alphaAt(donorData, donorW, x, dy) > alphaThreshold) {
        firstDonorX = x;
        break;
      }
    }

    if (firstDonorX < 0) continue;

    for (let x = 0; x < firstDonorX; x++) {
      const tx = destX + x;
      if (tx < 0 || tx >= w) continue;
      const i = (y * w + tx) * 4;
      repData[i + 3] = 0;
    }
  }

  rctx.putImageData(repImg, 0, 0);

  let repairedCanvas = repair;
  if (destX > 0) {
    const cropped = document.createElement("canvas");
    cropped.width = Math.max(1, w - destX);
    cropped.height = h;

    const cctx = cropped.getContext("2d", { alpha: true, willReadFrequently: true });
    cctx.clearRect(0, 0, cropped.width, h);
    cctx.drawImage(repair, destX, 0, cropped.width, h, 0, 0, cropped.width, h);

    repairedCanvas = cropTransparentColumns(cropped).canvas;
  } else {
    repairedCanvas = cropTransparentColumns(repair).canvas;
  }

  const haloW = haloEnabled ? haloWidthForPx(fontPx) : 0;
  const leftPad = Math.max(0, Math.round(Number(padPx) || 0)) + haloW;
  const rightPad = Math.max(0, Math.round(Number(padPx) || 0)) + haloW;

  const repairedW = repairedCanvas.width | 0;
  const repairedH = repairedCanvas.height | 0;

  const finalCanvas = document.createElement("canvas");
  finalCanvas.width = Math.max(1, repairedW + leftPad + rightPad);
  finalCanvas.height = Math.max(1, repairedH);

  const fctx = finalCanvas.getContext("2d", { alpha: true, willReadFrequently: true });
  fctx.clearRect(0, 0, finalCanvas.width, finalCanvas.height);
  fctx.drawImage(repairedCanvas, leftPad, 0);

  return finalCanvas;
}

    function makeCartoucheElementFromCodepoints(elements, cps, { fontPx, fontFamily, fontRole = null, fgCss, sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, repairQuotedLatinLeftEdge = false, manualTallies = null, isLiteralCartouche = false, isNumericCartouche = false, audioSourceCps = null, audioSourceIndices = null, explicitScaleMarkers = null, genericNumericStartGlyph = null, allowEmptyCartouche = false } = {}) {
      if (!cps || (cps.length === 0 && !allowEmptyCartouche)) return;
      pushGapIfNeeded(elements, cartoucheLeadGapForPx(fontPx));

      const canonicalInnerCps = Array.from(cps, cp => Number(cp));

      // Numeric cartouches never carry tally marks. Tally input is an
      // ordinary-cartouche feature only; strip either UCSUR or literal comma
      // tally code points before the numeric font run is constructed.
      const tallyCp = (WORD_TO_UCSUR_CP && WORD_TO_UCSUR_CP[","] != null) ? WORD_TO_UCSUR_CP[","] : 0xF199E;
      const numericTallyFreeCps = isNumericCartouche
        ? canonicalInnerCps.filter(cp => cp !== tallyCp && cp !== 0x002C)
        : canonicalInnerCps;
      const normalizedTallyInput = isNumericCartouche
        ? { cps: numericTallyFreeCps, manualTallies: null, changed: numericTallyFreeCps.length !== canonicalInnerCps.length }
        : normalizeManualTallyInputForCartouche(canonicalInnerCps, manualTallies);
      const canonicalRenderInnerCps = normalizedTallyInput.cps;
      const normalizedManualTallies = isNumericCartouche ? null : normalizedTallyInput.manualTallies;
      const canonicalFullCps = [CARTOUCHE_START_CP, ...canonicalRenderInnerCps, CARTOUCHE_END_CP];
      const effectiveRole = fontRole || (isNumericCartouche ? "number" : "cartouche");
      const baseAdapted = adaptCanonicalCodepointsForFont(canonicalFullCps, {
        fontRole: effectiveRole,
        elementKind: "cartouche",
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        sourceText,
        sourceKind,
        sourceSegmentIndex,
        isNumericCartouche: !!isNumericCartouche,
        isLiteralCartouche: !!isLiteralCartouche,
        bypassRenderAdapter: !!isLiteralCartouche
      });
      const adapted = applyCartoucheVulgarScaleMarkersToAdapted(baseAdapted, canonicalFullCps, {
        isNumericCartouche: !!isNumericCartouche,
        explicitInnerScaleMarkers: explicitScaleMarkers,
        allowGenericStartGlyph: !!genericNumericStartGlyph
      });

      const cart = document.createElement("canvas");
      const padPx = cartouchePadForPx(fontPx);

      const haloEnabled = getHaloEnabled();
      const haloCss = getHaloHex();
      const manualTallyLiftPx = manualTallySmallFontLiftFor(fontFamily || FONT_FAMILY_TEXT, fontPx);

      const r = renderFontCartoucheToCanvas(cart, canonicalRenderInnerCps, {
        fontPx,
        padPx,
        fontFamily,
        fgCss,
        haloEnabled,
        haloCss,
        manualTallies: normalizedManualTallies,
        renderFullCps: adapted.renderCps,
        canonicalToRenderSpans: adapted.canonicalToRenderSpans,
        manualTallyLiftPx,
        allowEmptyCartouche
      });
      if ((r.w | 0) <= 0 || (r.h | 0) <= 0) return;

      let finalCanvas = cart;
      if (repairQuotedLatinLeftEdge) {
        finalCanvas = repairQuotedCartoucheLeftEdgeWithLipuDonor(cart, canonicalRenderInnerCps, { fontPx, padPx, fontFamily, fgCss, haloEnabled, haloCss }) || cart;
      }

      const finalW = finalCanvas.width | 0;
      const finalH = finalCanvas.height | 0;
      if (finalW <= 0 || finalH <= 0) return;

      const baselineY = Math.min(finalH, r.baselineY | 0);
      const ascent = Math.min(finalH, r.inkAscent ?? baselineY);
      const descent = Math.max(0, Math.min(finalH - ascent, r.inkDescent ?? (finalH - baselineY)));

      const renderedAudioCps = Array.from(r.renderInnerCps || canonicalRenderInnerCps || []);
      const normalizedAudioSourceCps = Array.from(audioSourceCps || canonicalInnerCps || []);
      const normalizedAudioSourceIndices = Array.isArray(audioSourceIndices) && audioSourceIndices.length === renderedAudioCps.length
        ? audioSourceIndices.map((value, index) => Number.isFinite(Number(value)) ? Number(value) : index)
        : renderedAudioCps.map((_cp, index) => index);
      const normalizedAudioGlyphLayout = Array.isArray(r.audioGlyphLayout)
        ? r.audioGlyphLayout.map((item, index) => ({
            ...item,
            componentIndex: index,
            sourceIndex: normalizedAudioSourceIndices[index] ?? index
          }))
        : [];

      nanpaDebugEmit("cartouche-element:push", {
        sourceText,
        sourceStart,
        sourceEnd,
        sourceKind,
        sourceSegmentIndex,
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        fontRole: effectiveRole,
        fontPx,
        finalW,
        finalH,
        cps: nanpaDebugCps(canonicalInnerCps),
        renderFullCps: nanpaDebugCps(adapted.renderCps),
        renderAdapterId: adapted.renderAdapterId,
        manualTallies: Array.isArray(normalizedManualTallies) ? normalizedManualTallies.slice() : null,
        isLiteralCartouche: !!isLiteralCartouche,
        isNumericCartouche: !!isNumericCartouche
      });

      elements.push({
        type: "cartouche",
        cps: (isNumericCartouche ? canonicalRenderInnerCps : canonicalInnerCps).slice(),
        canonicalCps: (isNumericCartouche ? canonicalRenderInnerCps : canonicalInnerCps).slice(),
        canonicalFullCps: canonicalFullCps.slice(),
        renderCps: adapted.renderCps.slice(),
        renderFullCps: adapted.renderCps.slice(),
        canonicalToRenderSpans: adapted.canonicalToRenderSpans.map(item => ({ ...item })),
        ...(adapted.syntheticCornerBrackets.length ? {
          syntheticCornerBrackets: adapted.syntheticCornerBrackets.map(item => ({ ...item }))
        } : {}),
        renderAdapterId: adapted.renderAdapterId,
        requestedRenderAdapterId: adapted.requestedRenderAdapterId,
        longGlyphPresentation: adapted.longGlyphPresentation,
        cartoucheVulgarScaleMarkers: Array.isArray(adapted.cartoucheVulgarScaleMarkers)
          ? adapted.cartoucheVulgarScaleMarkers.map(item => ({ ...item }))
          : null,
        explicitScaleMarkers: Array.isArray(explicitScaleMarkers)
          ? explicitScaleMarkers.map(cp => isCartoucheVulgarScaleMarkerCp(cp) ? Number(cp) : null)
          : null,
        canvas: finalCanvas,
        w: finalW,
        h: finalH,
        baselineY,
        ascent,
        descent,
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        fontRole: effectiveRole,
        repairQuotedLatinLeftEdge: !!repairQuotedLatinLeftEdge,
        isLiteralCartouche: !!isLiteralCartouche,
        isNumericCartouche: !!isNumericCartouche,
        manualTallies: Array.isArray(normalizedManualTallies) ? normalizedManualTallies.slice() : null,
        manualTallyLayout: cloneManualTallyLayout(r.manualTallyLayout),
        manualTallyLiftPx,
        manualTallySmallFontMaxPx: __manualTallySmallFontMaxPx,
        audioSourceCps: normalizedAudioSourceCps,
        audioSourceIndices: normalizedAudioSourceIndices,
        audioGlyphLayout: normalizedAudioGlyphLayout,
        sourceText: (typeof sourceText === 'string') ? sourceText : null,
        sourceStart: Number.isFinite(Number(sourceStart)) ? Number(sourceStart) : null,
        sourceEnd: Number.isFinite(Number(sourceEnd)) ? Number(sourceEnd) : null,
        sourceKind: (typeof sourceKind === 'string') ? sourceKind : null,
        sourceSegmentIndex: Number.isFinite(Number(sourceSegmentIndex)) ? Number(sourceSegmentIndex) : null
      });
    }

    function makeRunElementFromCodepoints(elements, cps, { fontPx, fontFamily, fontRole = "word", elementKind = "run", sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, bypassRenderAdapter = false } = {}) {
      if (!cps || cps.length === 0) return;
      pushGapIfNeeded(elements, wordGapForPx(fontPx));
      const canonicalCps = Array.from(cps, cp => Number(cp));
      const adapted = adaptCanonicalCodepointsForFont(canonicalCps, {
        fontRole,
        elementKind,
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        sourceText,
        sourceKind,
        sourceSegmentIndex,
        bypassRenderAdapter
      });

      elements.push({
        type: "run",
        cps: canonicalCps.slice(),
        canonicalCps: canonicalCps.slice(),
        renderCps: adapted.renderCps.slice(),
        canonicalToRenderSpans: adapted.canonicalToRenderSpans.map(item => ({ ...item })),
        ...(adapted.syntheticCornerBrackets.length ? {
          syntheticCornerBrackets: adapted.syntheticCornerBrackets.map(item => ({ ...item }))
        } : {}),
        renderAdapterId: adapted.renderAdapterId,
        requestedRenderAdapterId: adapted.requestedRenderAdapterId,
        longGlyphPresentation: adapted.longGlyphPresentation,
        px: fontPx,
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        fontRole,
        sourceText: (typeof sourceText === 'string') ? sourceText : null,
        sourceStart: Number.isFinite(Number(sourceStart)) ? Number(sourceStart) : null,
        sourceEnd: Number.isFinite(Number(sourceEnd)) ? Number(sourceEnd) : null,
        sourceKind: (typeof sourceKind === 'string') ? sourceKind : null,
        sourceSegmentIndex: Number.isFinite(Number(sourceSegmentIndex)) ? Number(sourceSegmentIndex) : null
      });
    }

    function makeGlyphElementFromCodepoint(elements, cp, { fontPx, fontFamily, fontRole = "word", sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null } = {}) {
      const canonicalCp = Number(cp);
      if (!isUnicodeScalarValue(canonicalCp)) return;
      pushGapIfNeeded(elements, wordGapForPx(fontPx));
      const adapted = adaptCanonicalCodepointsForFont([canonicalCp], {
        fontRole,
        elementKind: "glyph",
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        sourceText,
        sourceKind,
        sourceSegmentIndex
      });
      const common = {
        canonicalCps: [canonicalCp],
        renderCps: adapted.renderCps.slice(),
        canonicalToRenderSpans: adapted.canonicalToRenderSpans.map(item => ({ ...item })),
        ...(adapted.syntheticCornerBrackets.length ? {
          syntheticCornerBrackets: adapted.syntheticCornerBrackets.map(item => ({ ...item }))
        } : {}),
        renderAdapterId: adapted.renderAdapterId,
        requestedRenderAdapterId: adapted.requestedRenderAdapterId,
        longGlyphPresentation: adapted.longGlyphPresentation,
        px: fontPx,
        fontFamily: fontFamily || FONT_FAMILY_TEXT,
        fontRole,
        sourceText: (typeof sourceText === 'string') ? sourceText : null,
        sourceStart: Number.isFinite(Number(sourceStart)) ? Number(sourceStart) : null,
        sourceEnd: Number.isFinite(Number(sourceEnd)) ? Number(sourceEnd) : null,
        sourceKind: (typeof sourceKind === 'string') ? sourceKind : null,
        sourceSegmentIndex: Number.isFinite(Number(sourceSegmentIndex)) ? Number(sourceSegmentIndex) : null
      };
      if (adapted.renderCps.length === 1) {
        elements.push({ ...common, type: "glyph", cp: canonicalCp, renderCp: adapted.renderCps[0] });
      } else {
        elements.push({ ...common, type: "run", cps: [canonicalCp] });
      }
    }


    function emitRawUcsurCodepointsWithOptionalManualTallies(elements, cps, { fontPx, fontFamily, sourceKind = 'rawUcsur', sourceSegmentIndex = null } = {}) {
      const input = Array.from(cps ?? []);
      if (!input.length) return false;
      if (getCartoucheTallyMode() !== "manual" || !getCartoucheCommaTallyMarks()) return false;

      let hasManualCandidate = false;
      let depth = 0;
      for (const cp of input) {
        if (cp === CARTOUCHE_START_CP) { depth++; continue; }
        if (cp === CARTOUCHE_END_CP) { depth = Math.max(0, depth - 1); continue; }
        if (depth > 0 && (cp === WORD_TO_UCSUR_CP[","] || cp === 0x002C)) {
          hasManualCandidate = true;
          break;
        }
      }
      if (!hasManualCandidate) return false;

      const flushRun = (run) => {
        if (run.length) makeRunElementFromCodepoints(elements, run, { fontPx, fontFamily: fontFamily || FONT_FAMILY_TEXT, sourceKind, sourceSegmentIndex });
      };

      let i = 0;
      let pendingRun = [];
      let changed = false;
      while (i < input.length) {
        const cp = input[i];
        if (cp !== CARTOUCHE_START_CP) {
          pendingRun.push(cp);
          i++;
          continue;
        }

        let j = i + 1;
        while (j < input.length && input[j] !== CARTOUCHE_END_CP) j++;
        if (j >= input.length) {
          pendingRun.push(cp);
          i++;
          continue;
        }

        const innerRaw = input.slice(i + 1, j);
        const innerCps = [];
        const manualTallies = [];
        let cartoucheChanged = false;

        for (const innerCp of innerRaw) {
          if (innerCp === WORD_TO_UCSUR_CP[","] || innerCp === 0x002C) {
            if (manualTallies.length > 0) {
              const k = manualTallies.length - 1;
              manualTallies[k] = Math.min(8, (manualTallies[k] || 0) + 1);
              cartoucheChanged = true;
            }
            continue;
          }
          innerCps.push(innerCp);
          manualTallies.push(0);
        }

        if (!cartoucheChanged || !innerCps.length) {
          pendingRun.push(...input.slice(i, j + 1));
          i = j + 1;
          continue;
        }

        flushRun(pendingRun);
        pendingRun = [];
        makeCartoucheElementFromCodepoints(elements, innerCps, {
          fontPx,
          fontFamily: fontFamily || FONT_FAMILY_TEXT,
          fgCss: getFgHex(),
          manualTallies,
          sourceKind,
          sourceSegmentIndex
        });
        changed = true;
        i = j + 1;
      }

      flushRun(pendingRun);
      return changed;
    }

    function renderTpWordsFromText(text, elements, { fontPx, mode, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null, mixedStyle = "short" }) {
      const s = String(text ?? "");
      nanpaDebugEmit("render-tp-words:start", { text: s, fontPx, mode, sourceBaseStart, sourceKind, sourceSegmentIndex, mixedStyle });
      const rawTokens = [];
      // Non-ASCII dash/minus lookalikes are ordinary word separators, never
      // compound operators. Numeric expressions are recognized before this
      // ordinary-word fallback, so their existing Unicode-minus handling is
      // unaffected. ASCII U+002D remains available to the SSK compound parser.
      // Full stop is a sitelen pona middle-dot alias everywhere in ordinary
      // parser text. Literal strings/cartouches never reach this tokenizer, so
      // U+002E remains a literal full stop there. Keeping '.' as its own token
      // also makes adjacent forms such as toki.pona and mixed UCSUR/ASCII input
      // follow the same punctuation path as a standalone full stop.
      const tokenRe = /\.|[^\s.\u2010\u2011\u2012\u2013\u2014\u2212\uFE63\uFF0D]+/g;
      let tm;
      while ((tm = tokenRe.exec(s)) !== null) {
        rawTokens.push({ text: tm[0], start: tm.index, end: tm.index + tm[0].length });
      }

      function emitPunctGlyph(ch, start, end) {
        // Outside cartouches:
        //   :     -> project/Toki Pona colon
        //   . / · -> project middle dot
        //   ,     -> ordinary ASCII U+002C comma in the selected sitelen font
        //
        // The outside comma must never enter the cartouche tally path. Render
        // the literal U+002C directly and bypass font adapters that interpret
        // canonical sitelen-pona code points.
        if (ch === ",") {
          makeRunElementFromCodepoints(elements, [0x002C], {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            sourceText: String(ch),
            sourceStart: sourceBaseStart + start,
            sourceEnd: sourceBaseStart + end,
            sourceKind,
            sourceSegmentIndex,
            bypassRenderAdapter: true
          });
          return true;
        }

        if (ch !== ":" && ch !== "·" && ch !== ".") return false;
        const cp = WORD_TO_UCSUR_CP[ch];
        if (cp == null) return false;
        makeGlyphElementFromCodepoint(elements, cp, { fontPx, fontFamily: FONT_FAMILY_TEXT, sourceText: String(ch), sourceStart: sourceBaseStart + start, sourceEnd: sourceBaseStart + end, sourceKind, sourceSegmentIndex });
        return true;
      }

      function splitTokenPunct(tok) {
        const sv = String(tok ?? "");
        if (!sv) return { lead: "", core: "", trail: "" };
        const numericLike = /[0-9]/.test(sv) || /^-?\.\d/.test(sv) || /^-?\d/.test(sv);
        const coreChar = numericLike ? /[#~A-Za-z0-9^<>.,_-]/ : /[#~A-Za-z0-9^<>]/;
        let a = 0;
        let b = sv.length;
        while (a < b && !coreChar.test(sv[a])) a++;
        while (b > a && !coreChar.test(sv[b - 1])) b--;
        while (b > a && /[)\]}.,;:!?]+$/.test(sv.slice(b - 1, b))) b--;
        return { lead: sv.slice(0, a), core: sv.slice(a, b), trail: sv.slice(b), leadLen: a, coreStart: a, coreEnd: b };
      }

      for (let i = 0; i < rawTokens.length; i++) {
        const tokMeta = rawTokens[i];
        const tok = tokMeta.text;
        const normTok = normalizeTpWord(tok);

        // In open text the fractional suffix must be adjacent to zz. A space
        // separates tokens and therefore leaves the preceding zz full-width.
        const fractionalZz = parseOpenZzFractionalSpaceToken(tok);
        if (fractionalZz) {
          makeLiteralTextElement(elements, String.fromCodePoint(...fractionalZz.codepoints), {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            sourceText: fractionalZz.sourceText,
            sourceStart: sourceBaseStart + tokMeta.start,
            sourceEnd: sourceBaseStart + tokMeta.start + fractionalZz.sourceText.length,
            sourceKind,
            sourceSegmentIndex,
            addLeadingGap: true
          });
          for (let j = 0; j < fractionalZz.trailing.length; j++) {
            emitPunctGlyph(fractionalZz.trailing[j], tokMeta.start + fractionalZz.sourceText.length + j, tokMeta.start + fractionalZz.sourceText.length + j + 1);
          }
          continue;
        }

        if (normTok === "pi") {
          const nextTok = rawTokens[i + 1]?.text;
          if (nextTok != null && tokenHasOpenCurly(nextTok)) {
            const extracted = extractCurlyContentFromTokens(rawTokens.map(t => t.text), i + 1);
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
                const sourceStart = tokMeta.start;
                const sourceEnd = rawTokens[extracted.endIndex]?.end ?? tokMeta.end;
                makeRunElementFromCodepoints(elements, cps, { fontPx, fontFamily: FONT_FAMILY_TEXT, sourceText: s.slice(sourceStart, sourceEnd), sourceStart: sourceBaseStart + sourceStart, sourceEnd: sourceBaseStart + sourceEnd, sourceKind, sourceSegmentIndex });
                i = extracted.endIndex;
                continue;
              }
            }
          }
        }

        const { lead, core, trail, leadLen, coreStart, coreEnd } = splitTokenPunct(tok);
        for (let j = 0; j < lead.length; j++) emitPunctGlyph(lead[j], tokMeta.start + j, tokMeta.start + j + 1);

        const trimmed = core;
        const trimmedStart = tokMeta.start + coreStart;
        const trimmedEnd = tokMeta.start + coreEnd;

        if (trimmed) {
          // These exact standard alias names must win before both the numeric
          // identifier decoder and the generic "contains a digit" path.
          const aliasGlyphKey = resolveTpGlyphAliasKey(trimmed);
          const aliasGlyphCp = aliasGlyphKey ? WORD_TO_UCSUR_CP[aliasGlyphKey] : null;
          if (aliasGlyphCp != null) {
            makeGlyphElementFromCodepoint(elements, aliasGlyphCp, {
              fontPx,
              fontFamily: FONT_FAMILY_TEXT,
              sourceText: trimmed,
              sourceStart: sourceBaseStart + trimmedStart,
              sourceEnd: sourceBaseStart + trimmedEnd,
              sourceKind,
              sourceSegmentIndex
            });
            for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
            continue;
          }

          const idCps = tryDecodeNanpaLinjanIdentifierToCodepoints(trimmed, { mode }) ?? tryDecodeNanpaLinjanIdentifierToCodepoints(trimmed.replace(/\s+/g, ""), { mode });
          if (idCps && idCps.length) {
            nanpaDebugEmit("render-tp-words:token-decoded-as-numeric-identifier", {
              token: tok,
              trimmed,
              sourceStart: sourceBaseStart + trimmedStart,
              sourceEnd: sourceBaseStart + trimmedEnd,
              cps: nanpaDebugCps(idCps)
            });
            makeNumericCartoucheElementFromCodepoints(elements, idCps, { fontPx, fgCss: getFgHex(), sourceText: trimmed, sourceStart: sourceBaseStart + trimmedStart, sourceEnd: sourceBaseStart + trimmedEnd, sourceKind, sourceSegmentIndex });
            for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
            continue;
          }
        }

        if (trimmed && /[0-9]/.test(trimmed)) {
          const dateTimeCandidate = trimmed.replace(/"\s*:\s*"/g, ":").replace(/"\s*:\s*/g, ":").replace(/\s*:\s*"/g, ":");
          const dateCaps = (typeof dateStrToNanpaCaps === "function") ? dateStrToNanpaCaps(dateTimeCandidate) : null;
          if (dateCaps) {
            const cps = nanpaCapsToNanpaLinjanCodepoints(dateCaps, { mode, isTime: true, semanticKind: "date" });
            if (cps && cps.length) {
              makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss: getFgHex(), sourceText: trimmed, sourceStart: sourceBaseStart + trimmedStart, sourceEnd: sourceBaseStart + trimmedEnd, sourceKind, sourceSegmentIndex });
              for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
              continue;
            }
          }
          const timeCaps = (typeof timeStrToNanpaCaps === "function") ? timeStrToNanpaCaps(dateTimeCandidate) : null;
          if (timeCaps) {
            const cps = nanpaCapsToNanpaLinjanCodepoints(timeCaps, { mode, isTime: true, semanticKind: "time" });
            if (cps && cps.length) {
              makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss: getFgHex(), sourceText: trimmed, sourceStart: sourceBaseStart + trimmedStart, sourceEnd: sourceBaseStart + trimmedEnd, sourceKind, sourceSegmentIndex });
              for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
              continue;
            }
          }
          try {
            const caps = decimalStringToCaps(trimmed, { thousandsChar: ",", groupFractionTriplets: true, fractionGroupSize: 3, mixedStyle });
            const cps = nanpaCapsToNanpaLinjanCodepoints(caps, { mode });
            if (cps && cps.length) {
              makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss: getFgHex(), sourceText: trimmed, sourceStart: sourceBaseStart + trimmedStart, sourceEnd: sourceBaseStart + trimmedEnd, sourceKind, sourceSegmentIndex });
              for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
              continue;
            }
          } catch {}
        }

        if (trimmed && getAutoCartoucheStandaloneProperNames() && isStandaloneCapitalizedProperNameCandidate(trimmed)) {
          const properNameCps = lettersToStrictRandomProperNameGlyphCps(trimmed);
          if (properNameCps && properNameCps.length) {
            makeCartoucheElementFromCodepoints(elements, properNameCps, {
              fontPx,
              fontFamily: FONT_FAMILY_TEXT,
              fgCss: getFgHex(),
              sourceText: trimmed,
              sourceStart: sourceBaseStart + trimmedStart,
              sourceEnd: sourceBaseStart + trimmedEnd,
              sourceKind,
              sourceSegmentIndex
            });
          } else {
            emitUnknownTextElement(elements, trimmed, {
              fontPx,
              sourceStart: sourceBaseStart + trimmedStart,
              sourceEnd: sourceBaseStart + trimmedEnd,
              sourceKind,
              sourceSegmentIndex
            });
          }

          for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
          continue;
        }

        const glyphKey = normalizeTpGlyphKey(trimmed);

        // Outside cartouches, zz is an ideographic space/indent cell.
        // Render it through the literal font path so its advance matches the
        // page's normal U+3000 behavior instead of the sitelen glyph font.
        if (glyphKey === "zz") {
          makeLiteralTextElement(elements, "\u3000", {
            fontPx,
            fontFamily: FONT_FAMILY_LITERAL,
            addLeadingGap: true,
            sourceText: trimmed,
            sourceStart: sourceBaseStart + trimmedStart,
            sourceEnd: sourceBaseStart + trimmedEnd,
            sourceKind,
            sourceSegmentIndex,
          });
        } else if (glyphKey && WORD_TO_UCSUR_CP[glyphKey] != null) {
          makeGlyphElementFromCodepoint(elements, WORD_TO_UCSUR_CP[glyphKey], { fontPx, fontFamily: FONT_FAMILY_TEXT, sourceText: trimmed, sourceStart: sourceBaseStart + trimmedStart, sourceEnd: sourceBaseStart + trimmedEnd, sourceKind, sourceSegmentIndex });
        } else if (trimmed) {
          emitUnknownTextElement(elements, trimmed, {
            fontPx,
            sourceStart: sourceBaseStart + trimmedStart,
            sourceEnd: sourceBaseStart + trimmedEnd,
            sourceKind,
            sourceSegmentIndex
          });
        }

        for (let j = 0; j < trail.length; j++) emitPunctGlyph(trail[j], tokMeta.end - trail.length + j, tokMeta.end - trail.length + j + 1);
      }
    }

    function renderGeneratedNasinNanpaPonaWordsAsOrdinaryText(words, elements, { fontPx, mode, sourceText, sourceStart, sourceEnd, sourceKind = 'text', sourceSegmentIndex = null, mixedStyle = "short" }) {
      const generatedText = Array.from(words ?? []).join(" ");
      if (!generatedText) return;

      const firstNewElement = elements.length;
      renderTpWordsFromText(generatedText, elements, {
        fontPx,
        mode,
        sourceBaseStart: 0,
        sourceKind,
        sourceSegmentIndex,
        mixedStyle
      });

      // Reuse the exact ordinary-word rendering path, then attach the original
      // numeric source span to every generated glyph. Preserve each generated
      // Toki Pona word separately as audioText so audio can speak the rendered
      // words without losing the original numeric source used by selection and
      // Unicode JSON reconstruction. Gaps remain ordinary gaps.
      let generatedWordIndex = 0;
      for (let i = firstNewElement; i < elements.length; i++) {
        const el = elements[i];
        if (!el || el.type === "gap") continue;
        el.sourceText = String(sourceText ?? "");
        el.sourceStart = Number.isFinite(Number(sourceStart)) ? Number(sourceStart) : null;
        el.sourceEnd = Number.isFinite(Number(sourceEnd)) ? Number(sourceEnd) : null;
        el.sourceKind = sourceKind;
        el.sourceSegmentIndex = sourceSegmentIndex;
        el.audioText = String(words[generatedWordIndex] ?? "");
        el.sourceTransform = "nasinNanpaPona";
        generatedWordIndex += 1;
      }
    }

    function parseTextSegmentToElements(segmentText, elements, { fontPx, sourceBaseStart = 0, sourceKind = 'text', sourceSegmentIndex = null, mixedStyle = "short", allowRawCodepoints = true }) {
      const mode = getNanpaLinjanMode();
      const s = String(segmentText ?? "");
      if (!s.trim()) return;

      // Explicit U+ escapes have highest precedence. Consecutive escapes form one
      // exact font run; horizontal whitespace between them is source formatting
      // and does not emit a space. Use U+00A0 when a visible non-breaking space
      // is required in the output sequence.
      if (allowRawCodepoints) {
        const rawHits = findRawUnicodeCodepointSequences(s);
        if (rawHits.length) {
          nanpaDebugEmit("parse-text:raw-codepoint-hits", {
            segmentText: s,
            hits: rawHits.map(h => ({
              sourceText: s.slice(h.index, h.end),
              index: h.index,
              end: h.end,
              cps: nanpaDebugCps(h.cps)
            }))
          });

          let pos = 0;
          for (const hit of rawHits) {
            if (hit.index > pos) {
              parseTextSegmentToElements(s.slice(pos, hit.index), elements, {
                fontPx,
                sourceBaseStart: sourceBaseStart + pos,
                sourceKind,
                sourceSegmentIndex,
                mixedStyle,
                allowRawCodepoints: false
              });
            }

            makeRunElementFromCodepoints(elements, hit.cps, {
              fontPx,
              fontFamily: FONT_FAMILY_TEXT,
              sourceText: s.slice(hit.index, hit.end),
              sourceStart: sourceBaseStart + hit.index,
              sourceEnd: sourceBaseStart + hit.end,
              sourceKind,
              sourceSegmentIndex,
              bypassRenderAdapter: true
            });
            pos = hit.end;
          }

          if (pos < s.length) {
            parseTextSegmentToElements(s.slice(pos), elements, {
              fontPx,
              sourceBaseStart: sourceBaseStart + pos,
              sourceKind,
              sourceSegmentIndex,
              mixedStyle,
              allowRawCodepoints: false
            });
          }
          return;
        }
      }

      nanpaDebugEmit("parse-text:start", { segmentText: s, fontPx, mode, sourceBaseStart, sourceKind, sourceSegmentIndex, mixedStyle });


      // A complete #~suno~...~tenpo~...~ilo~... code is one timestamp.
      // Claim it ahead of ordinary standalone #~ scanners, preserving the
      // three-cartouche output and two ordinary en glyphs of the ISO input.
      if (s.includes("#~suno~") && s.includes("~tenpo~")) {
        const timestampCodeRe = /(^|[^A-Za-z0-9_#~])(#~suno~[A-Za-z0-9_+]+~tenpo~[A-Za-z0-9_+~]+)(?=$|[^A-Za-z0-9_])/g;
        const hits = [];
        let match;
        while ((match = timestampCodeRe.exec(s)) !== null) {
          const start = match.index + (match[1] || "").length;
          hits.push({ index: start, end: start + match[2].length, text: match[2] });
        }
        if (hits.length) {
          let position = 0;
          for (const hit of hits) {
            if (hit.index < position) continue;
            if (hit.index > position) parseTextSegmentToElements(s.slice(position, hit.index), elements, {
              fontPx, sourceBaseStart: sourceBaseStart + position, sourceKind,
              sourceSegmentIndex, mixedStyle, allowRawCodepoints: false
            });
            const timestamp = NanpaParser.parseNumber(hit.text, {
              numericMode: mode, mixedStyle,
              relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
              relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanRendering(),
              nanpaColonParsing: getNanpaColonParsing(),
              nanpaColonRendering: getNanpaColonRendering(),
              abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
              enableTemporalNumericHeads: __enableTemporalNumericHeads
            });
            if (timestamp?.kind === "iso-timestamp") {
              for (let index = 0; index < timestamp.components.length; index++) {
                if (index) renderTpWordsFromText("en", elements, {
                  fontPx, mode, sourceBaseStart: sourceBaseStart + hit.index,
                  sourceKind, sourceSegmentIndex, mixedStyle
                });
                makeNumericCartoucheElementFromCodepoints(elements, timestamp.components[index].innerCodepoints, {
                  fontPx, fgCss: getFgHex(), sourceText: hit.text,
                  sourceStart: sourceBaseStart + hit.index,
                  sourceEnd: sourceBaseStart + hit.end,
                  sourceKind, sourceSegmentIndex
                });
              }
            } else {
              // Malformed composite expressions must not partially render as
              // independently recognised numeric/date/time components.
              renderTpWordsFromText(hit.text, elements, {
                fontPx, mode, sourceBaseStart: sourceBaseStart + hit.index,
                sourceKind, sourceSegmentIndex, mixedStyle
              });
            }
            position = hit.end;
          }
          if (position < s.length) parseTextSegmentToElements(s.slice(position), elements, {
            fontPx, sourceBaseStart: sourceBaseStart + position, sourceKind,
            sourceSegmentIndex, mixedStyle, allowRawCodepoints: false
          });
          return;
        }
      }

      // ISO timestamps are complete inputs, not a sequence of typed wrappers.
      // Claim the full token before standalone date/time scanners can see its
      // fragments. No ordinary 'tenpo' is added ahead of the Suno cartouche.
      if (/\d{4}-\d{2}-\d{2}T/.test(s)) {
        const isoCandidateRe = /(^|[^A-Za-z0-9_#~])(\d{4}-\d{2}-\d{2}T[0-9:.+\-Z]+)(?=$|[^A-Za-z0-9_])/g;
        const candidates = [];
        let isoHit;
        while ((isoHit = isoCandidateRe.exec(s)) !== null) {
          const leading = isoHit[1] || "";
          const start = isoHit.index + leading.length;
          const captured = isoHit[2];
          // A sentence-final full stop is punctuation, not part of ISO syntax.
          const timestampText = captured.replace(/\.+$/, "");
          if (!timestampText) continue;
          candidates.push({ index: start, end: start + timestampText.length, text: timestampText });
        }
        if (candidates.length) {
          let isoPos = 0;
          for (const candidate of candidates) {
            if (candidate.index < isoPos) continue;
            if (candidate.index > isoPos) parseTextSegmentToElements(s.slice(isoPos,candidate.index), elements, {
              fontPx, sourceBaseStart: sourceBaseStart + isoPos, sourceKind, sourceSegmentIndex,
              mixedStyle, allowRawCodepoints: false
            });
            const timestamp = NanpaParser.parseIsoTimestamp(candidate.text, {
              numericMode: mode, mixedStyle,
              relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
              relaxedNanpaLinjanRendering: getRelaxedNanpaLinjanRendering(),
              nanpaColonParsing: getNanpaColonParsing(),
              nanpaColonRendering: getNanpaColonRendering(),
              abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
              enableTemporalNumericHeads: __enableTemporalNumericHeads
            });
            if (timestamp) {
              for (let partIndex=0; partIndex<timestamp.components.length; partIndex++) {
                if (partIndex) {
                  renderTpWordsFromText("en", elements, {
                    fontPx, mode, sourceBaseStart: sourceBaseStart + candidate.index,
                    sourceKind, sourceSegmentIndex, mixedStyle
                  });
                }
                makeNumericCartoucheElementFromCodepoints(elements, timestamp.components[partIndex].innerCodepoints, {
                  fontPx, fgCss: getFgHex(), sourceText: candidate.text,
                  sourceStart: sourceBaseStart + candidate.index,
                  sourceEnd: sourceBaseStart + candidate.end,
                  sourceKind, sourceSegmentIndex
                });
              }
            } else {
              // Invalid complete ISO-like tokens remain literal rather than
              // becoming misleading independently parsed date/time fragments.
              renderTpWordsFromText(candidate.text, elements, {
                fontPx, mode, sourceBaseStart: sourceBaseStart + candidate.index,
                sourceKind, sourceSegmentIndex, mixedStyle
              });
            }
            isoPos = candidate.end;
          }
          if (isoPos < s.length) parseTextSegmentToElements(s.slice(isoPos), elements, {
            fontPx, sourceBaseStart: sourceBaseStart + isoPos, sourceKind, sourceSegmentIndex,
            mixedStyle, allowRawCodepoints: false
          });
          return;
        }
      }

      // Coordinate tuples own their complete parenthesized span. Claim them
      // before the ordinary numeric scanners so commas are tuple delimiters,
      // not thousands separators, and the component numbers are not emitted as
      // independent cartouches. Adjacency is deliberate: only ma:( / lon:( (or
      // their #~ forms) activate this grammar.
      const coordinateHits = findCoordinateSequences(s, { mixedStyle });
      if (coordinateHits.length) {
        let coordinatePos = 0;
        for (const hit of coordinateHits) {
          if (hit.index > coordinatePos) {
            parseTextSegmentToElements(s.slice(coordinatePos, hit.index), elements, {
              fontPx,
              sourceBaseStart: sourceBaseStart + coordinatePos,
              sourceKind,
              sourceSegmentIndex,
              mixedStyle,
              allowRawCodepoints: false
            });
          }
          makeCoordinateCartoucheElementFromSemantic(elements, hit.coordinateSemantic, {
            fontPx,
            fgCss: getFgHex(),
            sourceText: s.slice(hit.index, hit.end),
            sourceStart: sourceBaseStart + hit.index,
            sourceEnd: sourceBaseStart + hit.end,
            sourceKind,
            sourceSegmentIndex,
            mixedStyle
          });
          coordinatePos = hit.end;
        }
        if (coordinatePos < s.length) {
          parseTextSegmentToElements(s.slice(coordinatePos), elements, {
            fontPx,
            sourceBaseStart: sourceBaseStart + coordinatePos,
            sourceKind,
            sourceSegmentIndex,
            mixedStyle,
            allowRawCodepoints: false
          });
        }
        return;
      }

      // Generic <glyph>:(<single numeric expression>) wrappers own their
      // complete span after coordinate recognition. The wrapped expression is
      // parsed by NanpaParser without changing its semantic type; only the
      // first cartouche glyph is overridden by the explicit wrapper head.
      const genericNumericHeadHits = findGenericNumericStartGlyphSequences(s, { mixedStyle });
      if (genericNumericHeadHits.length) {
        let genericPos = 0;
        for (const hit of genericNumericHeadHits) {
          if (hit.index > genericPos) {
            parseTextSegmentToElements(s.slice(genericPos, hit.index), elements, {
              fontPx,
              sourceBaseStart: sourceBaseStart + genericPos,
              sourceKind,
              sourceSegmentIndex,
              mixedStyle,
              allowRawCodepoints: false
            });
          }

          const parsed = hit.parsed;
          const beforeElementCount = elements.length;
          makeNumericCartoucheElementFromCodepoints(elements, parsed.innerCodepoints, {
            fontPx,
            fgCss: getFgHex(),
            sourceText: s.slice(hit.index, hit.end),
            sourceStart: sourceBaseStart + hit.index,
            sourceEnd: sourceBaseStart + hit.end,
            sourceKind,
            sourceSegmentIndex,
            genericNumericStartGlyph: parsed.genericNumericStartGlyph || parsed.renderStartGlyph || null
          });

          for (let i = elements.length - 1; i >= beforeElementCount; i--) {
            const el = elements[i];
            if (!el || el.type === "gap") continue;
            el.genericNumericStartGlyph = parsed.genericNumericStartGlyph || parsed.renderStartGlyph || null;
            el.numericSemanticKind = parsed.semanticKind || null;
            el.isTime = parsed.isTime === true;
            el.isDate = parsed.isDate === true;
            break;
          }
          genericPos = hit.end;
        }
        if (genericPos < s.length) {
          parseTextSegmentToElements(s.slice(genericPos), elements, {
            fontPx,
            sourceBaseStart: sourceBaseStart + genericPos,
            sourceKind,
            sourceSegmentIndex,
            mixedStyle,
            allowRawCodepoints: false
          });
        }
        return;
      }

      // Protect the six exact digit-bearing alternative-glyph aliases from
      // every numeric scanner. Then, for non-alias tokens such as ni2 or ni020,
      // create a dedicated hit for the complete numeric suffix, including any
      // leading zeros, and hide the whole combined token from general scanners.
      // This prevents that suffix from merging with any later text or number on
      // the same line. Both masks retain the original string length, so hit
      // offsets stay aligned to the source.
      const aliasScan = maskTpGlyphAliasesForNumericScanning(s);
      const glyphSuffixScan = maskTpGlyphPrefixesBeforeNumericSuffixes(aliasScan.text, { mixedStyle });
      const numericScanText = glyphSuffixScan.text;
      const glyphSuffixHits = glyphSuffixScan.hits;

      // Optional hexadecimal recognizers run in their own namespace. When the
      // flag is off they contribute no hits and the existing decimal pipeline
      // receives the source unchanged.
      const hexHits = getEnableHexParsing()
        ? [
            ...findHexHashSequences(s),
            ...findHexProperNameSequences(s, { relaxedParsing: getRelaxedNanpaLinjanParsing() })
          ]
        : [];
      const binaryHits = getEnableBinaryParsing()
        ? [
            ...findBinaryPrefixSequences(s),
            ...findBinaryProperNameSequences(s, { relaxedParsing: getRelaxedNanpaLinjanParsing() })
          ]
        : [];

      // Dates must be recognized first. Mask valid date spans before running
      // the time scanner so any present or future overlapping time grammar
      // cannot reinterpret a value that has already passed date validation.
      const dateHits = findDateSequencesWithCaps(numericScanText);
      const timeScanText = maskNumericScanRanges(numericScanText, dateHits);
      const timeHits = findTimeSequencesWithCaps(timeScanText);
      const decimalScanText = maskNumericScanRanges(timeScanText, timeHits);
      const decHits = findDecimalSequencesWithCaps(decimalScanText, { thousandsChar: ",", groupFractionTriplets: true, fractionGroupSize: 3, mixedStyle });
      if (getNasinNanpaPona()) {
        for (const hit of decHits) {
          if (!nasinNanpaPonaHitHasStandaloneNumericContext(s, hit)) continue;
          const converted = tryConvertPlainDecimalToNasinNanpaPonaWords(hit.match);
          if (converted?.words?.length) {
            hit.nasinNanpaPonaWords = converted.words;
          }
        }
      }
      const codeHits = findNumberCodeSequencesWithCaps(numericScanText);
      const nameHits = findNanpaLinjanProperNameSequencesWithCaps(numericScanText);
      const phraseHits = findNanpaLinjanTpPhraseSequences(numericScanText);

      nanpaDebugEmit("parse-text:raw-hit-counts", {
        segmentText: s,
        protectedGlyphAliases: aliasScan.spans,
        splitGlyphNumericSuffixes: glyphSuffixScan.spans,
        glyphSuffixHits: glyphSuffixHits.length,
        timeHits: timeHits.length,
        dateHits: dateHits.length,
        decHits: decHits.length,
        codeHits: codeHits.length,
        nameHits: nameHits.length,
        phraseHits: phraseHits.length,
        hexHits: hexHits.length,
        binaryHits: binaryHits.length,
        rawHits: [...binaryHits, ...hexHits, ...glyphSuffixHits, ...dateHits, ...timeHits, ...decHits, ...phraseHits, ...codeHits, ...nameHits].map(h => ({
          kind: h.kind,
          sourceText: s.slice(h.index, h.end),
          index: h.index,
          end: h.end,
          caps: h.caps || null,
          words: Array.isArray(h.words) ? h.words.join(" ") : null,
          nasinNanpaPonaWords: Array.isArray(h.nasinNanpaPonaWords) ? h.nasinNanpaPonaWords.join(" ") : null,
          hexDigits: h.hexSemantic?.digits || null,
          binaryDigits: h.binarySemantic?.digits || null
        }))
      });

      const hits = mergeAndGreedyFilterHits([...binaryHits, ...hexHits, ...glyphSuffixHits, ...dateHits, ...timeHits, ...decHits, ...phraseHits, ...codeHits, ...nameHits]);

      nanpaDebugTable("parse-text:selected-hits", hits.map(h => ({
        kind: h.kind,
        sourceText: s.slice(h.index, h.end),
        index: h.index,
        end: h.end,
        caps: h.caps || null,
        words: Array.isArray(h.words) ? h.words.join(" ") : null,
        nasinNanpaPonaWords: Array.isArray(h.nasinNanpaPonaWords) ? h.nasinNanpaPonaWords.join(" ") : null
      })));

      if (!hits || hits.length === 0) {
        renderTpWordsFromText(s, elements, { fontPx, mode, sourceBaseStart, sourceKind, sourceSegmentIndex, mixedStyle });
        return;
      }

      let pos = 0;
      for (const h of hits) {
        const a = Math.max(0, h.index | 0);
        const b = Math.max(a, h.end | 0);
        if (a > pos) {
          renderTpWordsFromText(s.slice(pos, a), elements, { fontPx, mode, sourceBaseStart: sourceBaseStart + pos, sourceKind, sourceSegmentIndex, mixedStyle });
        }
        const fgCss = getFgHex();
        const matchText = s.slice(a, b);
        if (Array.isArray(h.nasinNanpaPonaWords) && h.nasinNanpaPonaWords.length > 0) {
          renderGeneratedNasinNanpaPonaWordsAsOrdinaryText(h.nasinNanpaPonaWords, elements, {
            fontPx,
            mode,
            sourceText: matchText,
            sourceStart: sourceBaseStart + a,
            sourceEnd: sourceBaseStart + b,
            sourceKind,
            sourceSegmentIndex,
            mixedStyle
          });
        } else if (h.kind === "binary" && h.binarySemantic) {
          makeBinaryNumericCartoucheElementFromSemantic(elements, h.binarySemantic, {
            fontPx,
            fgCss,
            sourceText: matchText,
            sourceStart: sourceBaseStart + a,
            sourceEnd: sourceBaseStart + b,
            sourceKind,
            sourceSegmentIndex
          });
        } else if (h.kind === "hex" && h.hexSemantic) {
          makeHexNumericCartoucheElementFromSemantic(elements, h.hexSemantic, {
            fontPx,
            fgCss,
            sourceText: matchText,
            sourceStart: sourceBaseStart + a,
            sourceEnd: sourceBaseStart + b,
            sourceKind,
            sourceSegmentIndex
          });
        } else if (h.kind === "tpPhrase") {
          const cps = nanpaLinjanWordsToCodepoints(h.words, { mode });
          if (cps && cps.length) {
            makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss, sourceText: matchText, sourceStart: sourceBaseStart + a, sourceEnd: sourceBaseStart + b, sourceKind, sourceSegmentIndex });
          } else {
            renderTpWordsFromText(matchText, elements, { fontPx, mode, sourceBaseStart: sourceBaseStart + a, sourceKind, sourceSegmentIndex, mixedStyle });
          }
        } else {
          const semanticKind = h.semanticKind || (h.kind === "date" ? "date" : (h.kind === "time" ? "time" : (nanpaCapsIsValidDate(h.caps) ? "date" : (nanpaCapsIsValidTime(h.caps) ? "time" : null))));
          const isTimeLike = semanticKind === "date" || semanticKind === "time";
          const cps = nanpaCapsToNanpaLinjanCodepoints(h.caps, {
            mode,
            isTime: isTimeLike,
            semanticKind,
            semanticStartGlyph: h.semanticStartGlyph || null
          });
          if (cps && cps.length) {
            makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss, sourceText: matchText, sourceStart: sourceBaseStart + a, sourceEnd: sourceBaseStart + b, sourceKind, sourceSegmentIndex });
          } else {
            renderTpWordsFromText(matchText, elements, { fontPx, mode, sourceBaseStart: sourceBaseStart + a, sourceKind, sourceSegmentIndex, mixedStyle });
          }
        }
        pos = b;
      }
      if (pos < s.length) {
        renderTpWordsFromText(s.slice(pos), elements, { fontPx, mode, sourceBaseStart: sourceBaseStart + pos, sourceKind, sourceSegmentIndex, mixedStyle });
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

    function parseQuoteSegmentToElements(quoteContent, elements, { fontPx, sourceBaseStart = 0, sourceKind = 'quote', sourceSegmentIndex = null, openQuote = '"', closeQuote = '"' }) {
      const literal = unescapeQuotedText(quoteContent);

      if (literal.length === 0) return;

      const fgCss = getFgHex();
      const mode = getNanpaLinjanMode();
      const cartoucheInnerCps = tryExtractFullUcsurCartoucheCodepoints(literal);

      if (cartoucheInnerCps && isNumericNanpaLinjanCartoucheInnerCps(cartoucheInnerCps, { mode })) {
        makeNumericCartoucheElementFromCodepoints(elements, cartoucheInnerCps, {
          fontPx,
          fgCss,
          sourceText: String(quoteContent ?? ''),
          sourceStart: sourceBaseStart,
          sourceEnd: sourceBaseStart + String(quoteContent ?? '').length,
          sourceKind,
          sourceSegmentIndex,
        });
        const created = elements[elements.length - 1];
        if (created && created.type !== 'gap') {
          created.quoteOpenChar = String(openQuote || '"');
          created.quoteCloseChar = String(closeQuote || '"');
        }
        return;
      }

      if (elements.length > 0) {
        pushGapIfNeeded(elements, wordGapForPx(fontPx));
      }

      makeLiteralTextElement(elements, literal, {
        fontPx,
        fontFamily: FONT_FAMILY_LITERAL,
        addLeadingGap: false,
        isQuoted: true,
        sourceText: String(quoteContent ?? ''),
        sourceStart: sourceBaseStart,
        sourceEnd: sourceBaseStart + String(quoteContent ?? '').length,
        sourceKind,
        sourceSegmentIndex,
        quoteOpenChar: String(openQuote || '"'),
        quoteCloseChar: String(closeQuote || '"')
      });
    }

    function parseInterpretedQuoteSegmentToElements(quoteContent, elements, {
      fontPx,
      parser = {},
      mixedStyle = 'short',
      sourceBaseStart = 0,
      sourceKind = 'interpretedQuote',
      sourceSegmentIndex = null,
      openQuote = '"',
      closeQuote = '"'
    } = {}) {
      const content = unescapeQuotedText(quoteContent);
      const interpretedText = content.length ? `te ${content} to` : 'te to';
      const startIndex = elements.length;

      if (parser.mode === 'sitelen-seli-kiwen') {
        parseSskTextSegmentToElements(interpretedText, elements, {
          fontPx,
          parser,
          mixedStyle,
          sourceBaseStart,
          sourceKind,
          sourceSegmentIndex
        });
      } else if (isSitelenPonaAsciiExtendedMode(parser)) {
        parseSitelenPonaAsciiExtendedTextSegmentToElements(interpretedText, elements, {
          fontPx,
          parser,
          mixedStyle,
          sourceBaseStart,
          sourceKind,
          sourceSegmentIndex
        });
      } else if (isStandardSitelenPonaAsciiCoreMode(parser)) {
        parseStandardSitelenPonaAsciiCoreTextSegmentToElements(interpretedText, elements, {
          fontPx,
          parser,
          mixedStyle,
          sourceBaseStart,
          sourceKind,
          sourceSegmentIndex
        });
      } else {
        parseTextSegmentToElements(interpretedText, elements, {
          fontPx,
          sourceBaseStart,
          sourceKind,
          sourceSegmentIndex,
          mixedStyle
        });
      }

      for (let index = startIndex; index < elements.length; index++) {
        const element = elements[index];
        if (!element || element.type === 'gap') continue;
        element.interpretedQuote = true;
        element.quoteOpenChar = String(openQuote || '"');
        element.quoteCloseChar = String(closeQuote || '"');
      }
    }

    function tryExtractFullUcsurCartoucheCodepoints(text) {
      const s = String(text ?? "");
      if (!s) return null;

      const cps = Array.from(s, ch => ch.codePointAt(0));
      if (cps.length < 3) return null;

      const CARTOUCHE_START = 0xF1990; // 󱦐
      const CARTOUCHE_END   = 0xF1991; // 󱦑

      if (cps[0] !== CARTOUCHE_START) return null;
      if (cps[cps.length - 1] !== CARTOUCHE_END) return null;

      const inner = cps.slice(1, -1);
      if (inner.length === 0) return null;

      return inner;
    }

    function isNumericNanpaLinjanCartoucheInnerCps(innerCps, { mode = "uniform" } = {}) {
      const cps = Array.from(innerCps ?? []);
      if (!cps.length) return false;

      const allowed = new Set(Object.values(NANPA_LINJA_N_WORD_TO_CP));
      for (const cp of cps) {
        if (!allowed.has(cp)) return false;
      }

      // Canonical nanpa-linja-n cartouches produced by this file always start
      // and end with nanpa in traditional mode.
      if (mode !== "uniform") {
        if (cps[0] !== CP_NANPA) return false;
        if (cps[cps.length - 1] !== CP_NANPA) return false;
        return true;
      }

      // In uniform mode, accept either already-uniform canonical output
      // or traditional output that uniformizes exactly to the provided cps.
      const uniform = uniformizeNanpaLinjanCartoucheCps(cps);
      if (!uniform.length) return false;

      const uniformAllowed = new Set(Object.values(NANPA_LINJA_N_WORD_TO_CP));
      for (const cp of uniform) {
        if (!uniformAllowed.has(cp)) return false;
      }

      const first = uniform[0];
      const last = uniform[uniform.length - 1];
      if (first !== CP_NANPA && first !== CP_NENA) return false;
      if (last !== CP_NANPA && last !== CP_NENA) return false;

      return true;
    }

    function parseBracketSegmentToElements(bracketContent, elements, { fontPx, sourceBaseStart = 0, sourceKind = 'bracket', sourceSegmentIndex = null, mixedStyle = "short" }) {
      const content = String(bracketContent ?? "").trim();
      if (!content) return;
      //console.log("BRACKET PARSER HIT", bracketContent);

      // A leading empty quote pair is the force-ordinary escape. It has higher
      // precedence than literal or numeric cartouche recognition. The sentinel
      // is consumed and never rendered; the remainder is parsed exactly as
      // ordinary cartouche content. [""] is therefore an empty ordinary cartouche.
      const forceOrdinaryCartouche = content.startsWith('""');


            // Exact latin-in-cartouche syntax: ["HELLO"]
      // IMPORTANT:
      // - must start with " and end with " inside the brackets
      // - no spaces allowed between [ and " or between " and ]
      // - since `content` is trimmed above, reject any case where trimming changed
      //   the raw bracket content, so [ "HELLO" ] does not match
      if (!forceOrdinaryCartouche && String(bracketContent ?? "") === content && content.length >= 2 && content.startsWith('"') && content.endsWith('"')) {
        const literal = unescapeQuotedText(content.slice(1, -1));
        if (literal.length > 0) {
          const literalCps = Array.from(literal, ch => ch.codePointAt(0));
          const cps = [];

          if (literalCps.length > 0) {
            if (QUOTED_CARTOUCHE_START_EXT_CP != null) cps.push(QUOTED_CARTOUCHE_START_EXT_CP);

            for (let i = 0; i < literalCps.length; i++) {
              cps.push(literalCps[i]);
              if (i < literalCps.length - 1 && QUOTED_CARTOUCHE_MIDDLE_EXT_CP != null) {
                cps.push(QUOTED_CARTOUCHE_MIDDLE_EXT_CP);
              }
            }

            if (QUOTED_CARTOUCHE_END_EXT_CP != null) cps.push(QUOTED_CARTOUCHE_END_EXT_CP);
          }

          makeCartoucheElementFromCodepoints(elements, cps, {
            fontPx,
            fontFamily: FONT_FAMILY_LITERAL_CARTOUCHE || FONT_FAMILY_TEXT,
            fgCss: getFgHex(),
            repairQuotedLatinLeftEdge: true,
            isLiteralCartouche: true,
            sourceText: content,
            sourceStart: sourceBaseStart,
            sourceEnd: sourceBaseStart + content.length,
            sourceKind,
            sourceSegmentIndex
          });
          return;
        }
      }

      const mode = getNanpaLinjanMode();
      const fgCss = getFgHex();

      if (forceOrdinaryCartouche) {
        const ordinaryContent = content.slice(2).trim();
        if (!ordinaryContent) {
          makeCartoucheElementFromCodepoints(elements, [], {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            fgCss,
            sourceText: content,
            sourceStart: sourceBaseStart,
            sourceEnd: sourceBaseStart + content.length,
            sourceKind,
            sourceSegmentIndex,
            allowEmptyCartouche: true
          });
          return;
        }

        const parsedForcedOrdinary = parseCartoucheGlyphContentForRendering(ordinaryContent);
        if (parsedForcedOrdinary && parsedForcedOrdinary.cps && parsedForcedOrdinary.cps.length >= 1) {
          makeCartoucheElementFromCodepoints(elements, parsedForcedOrdinary.cps, {
            fontPx,
            fontFamily: FONT_FAMILY_TEXT,
            fgCss,
            manualTallies: parsedForcedOrdinary.manualTallies,
            explicitScaleMarkers: parsedForcedOrdinary.scaleMarkers,
            sourceText: content,
            sourceStart: sourceBaseStart,
            sourceEnd: sourceBaseStart + content.length,
            sourceKind,
            sourceSegmentIndex
          });
          return;
        }

        makeCartoucheElementFromCodepoints(elements, lettersToRandomGlyphCps(ordinaryContent), {
          fontPx, fontFamily: FONT_FAMILY_TEXT, fgCss, sourceText: content,
          sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length,
          sourceKind, sourceSegmentIndex
        });
        return;
      }

      // Scale markers are only removed from the numeric-recognition view when
      // they occur in a valid postfix glyph position. A vulgar fraction used
      // as a numeric value (for example [1½]) remains part of numeric input.
      const scaleSourceInfo = cartoucheVulgarScaleSourceInfo(content);
      const numericContent = scaleSourceInfo.cleanedContent;

      const coordinateSemantic = _npTryParseCoordinateInput(`[${numericContent}]`, {
        ...coordinateParserOptionsForCurrentRenderer(mixedStyle),
        nanpaColonParsing: true
      }) || _npTryParseCoordinateInput(numericContent, {
        ...coordinateParserOptionsForCurrentRenderer(mixedStyle),
        nanpaColonParsing: true
      });
      if (coordinateSemantic) {
        if (makeCoordinateCartoucheElementFromSemantic(elements, coordinateSemantic, {
          fontPx,
          fgCss,
          sourceText: content,
          sourceStart: sourceBaseStart,
          sourceEnd: sourceBaseStart + content.length,
          sourceKind,
          sourceSegmentIndex,
          mixedStyle
        })) return;
      }

      if (getEnableBinaryParsing()) {
        const binarySemantic = binaryCartoucheSourceToSemantic(numericContent, {
          relaxedParsing: getRelaxedNanpaLinjanParsing(),
          preferAbbreviated: getAbbreviateNumericCartouches()
        });
        if (binarySemantic) {
          makeBinaryNumericCartoucheElementFromSemantic(elements, binarySemantic, {
            fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
            scaleSourceInfo
          });
          return;
        }
      }

      if (getEnableHexParsing()) {
        const hexSemantic = hexCartoucheSourceToSemantic(numericContent, {
          relaxedParsing: getRelaxedNanpaLinjanParsing(),
          preferAbbreviated: getAbbreviateNumericCartouches()
        });
        if (hexSemantic) {
          makeHexNumericCartoucheElementFromSemantic(elements, hexSemantic, {
            fontPx,
            fgCss,
            sourceText: content,
            sourceStart: sourceBaseStart,
            sourceEnd: sourceBaseStart + content.length,
            sourceKind,
            sourceSegmentIndex,
            scaleSourceInfo
          });
          return;
        }
      }
     
      try {
        const dateCaps = dateStrToNanpaCaps(numericContent);
        if (dateCaps != null) {
          const cpsDate = nanpaCapsToNanpaLinjanCodepoints(dateCaps, { mode, isTime: true, semanticKind: "date" });
          if (cpsDate && cpsDate.length) {
            makeNumericCartoucheElementFromCodepoints(elements, cpsDate, { fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length , sourceKind, sourceSegmentIndex, scaleSourceInfo });
            return;
          }
        }

        const timeCaps = timeStrToNanpaCaps(numericContent);
        if (timeCaps != null) {
          const cpsTime = nanpaCapsToNanpaLinjanCodepoints(timeCaps, { mode, isTime: true, semanticKind: "time" });
          if (cpsTime && cpsTime.length) {
            makeNumericCartoucheElementFromCodepoints(elements, cpsTime, { fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length , sourceKind, sourceSegmentIndex, scaleSourceInfo });
            return;
          }
        }

        const caps = decimalStringToCaps(numericContent, { thousandsChar: ",", groupFractionTriplets: true, fractionGroupSize: 3, mixedStyle });
        const cps = nanpaCapsToNanpaLinjanCodepoints(caps, { mode });
        if (cps && cps.length) {
          makeNumericCartoucheElementFromCodepoints(elements, cps, { fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length , sourceKind, sourceSegmentIndex, scaleSourceInfo });
          return;
        }
      } catch {}

      if (getNanpaColonParsing()) {
        const typedColon = _npTryParseTypedNanpaColonCartouche(`[${numericContent}]`, {
          nanpaColonParsing: true,
          relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
          abbreviateNumericCartouches: getAbbreviateNumericCartouches(),
          enableTemporalNumericHeads: __enableTemporalNumericHeads
        });
        const renderTypedColonCaps = (typed) => {
          if (!typed?.caps) return null;
          const semanticKind = typed.semanticKind || (nanpaCapsIsValidDate(typed.caps) ? "date" : (nanpaCapsIsValidTime(typed.caps) ? "time" : null));
          const isTimeLike = semanticKind === "date" || semanticKind === "time";
          return nanpaCapsToNanpaLinjanCodepoints(typed.caps, {
            mode,
            isTime: isTimeLike,
            semanticKind,
            semanticStartGlyph: typed.semanticStartGlyph || null
          });
        };

        // New explicit typed heads are additive. Legacy nanpa : parsing remains
        // in the existing branches below for compatibility.
        if (typedColon && typedColon.head !== "nanpa") {
          const cps = renderTypedColonCaps(typedColon);
          if (cps?.length) {
            makeNumericCartoucheElementFromCodepoints(elements, cps, {
              fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart,
              sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
              scaleSourceInfo
            });
            return;
          }
        }

        const colonTokens = tokenizeHexCartoucheSource(numericContent);
        if (colonTokens && colonTokens.length >= 4 && colonTokens[0] === "nanpa" &&
            colonTokens[1] === ":" && colonTokens[colonTokens.length - 1] === "nanpa") {
          const withoutColon = ["nanpa", ...colonTokens.slice(2)];
          if (!getAbbreviateNumericCartouches()) {
            const parsedColonAbbreviated = tryParseFullyAbbreviatedNanpaLinjanCartoucheWords(withoutColon);
            if (parsedColonAbbreviated?.cps?.length) {
              const colonCaps = _npTryParseNanpaColonCartoucheToCaps(`[${numericContent}]`, {
                nanpaColonParsing: true,
                relaxedNanpaLinjanParsing: getRelaxedNanpaLinjanParsing(),
                abbreviateNumericCartouches: true
              });
              if (colonCaps) {
                const semanticKind = nanpaCapsIsValidDate(colonCaps) ? "date" : (nanpaCapsIsValidTime(colonCaps) ? "time" : null);
                const cps = nanpaCapsToNanpaLinjanCodepoints(colonCaps, { mode, isTime: !!semanticKind, semanticKind });
                if (cps) {
                  makeNumericCartoucheElementFromCodepoints(elements, cps, {
                    fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart,
                    sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
                    scaleSourceInfo
                  });
                  return;
                }
              }
            }
          }
          const fullCandidate = ["nanpa", "e", ...colonTokens.slice(2)];
          const parsedColonFull = tryParseNanpaLinjanTpPhraseWords(fullCandidate);
          if (parsedColonFull) {
            const typedNanpa = typedColon?.head === "nanpa" ? typedColon : null;
            const cps = typedNanpa ? renderTypedColonCaps(typedNanpa) : nanpaLinjanWordsToCodepoints(parsedColonFull.words, { mode });
            if (cps) makeNumericCartoucheElementFromCodepoints(elements, cps, {
              fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart,
              sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
              scaleSourceInfo
            });
            return;
          }
          if (getAbbreviateNumericCartouches()) {
            const parsedColonAbbreviated = tryParseFullyAbbreviatedNanpaLinjanCartoucheWords(withoutColon);
            if (parsedColonAbbreviated?.cps?.length) {
              const typedNanpa = typedColon?.head === "nanpa" ? typedColon : null;
              let cps = typedNanpa ? renderTypedColonCaps(typedNanpa) : parsedColonAbbreviated.cps;
              if (!typedNanpa && getNanpaColonRendering()) cps = [CP_NANPA, CP_COLON, ...cps.slice(1)];
              makeNumericCartoucheElementFromCodepoints(elements, cps, {
                fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart,
                sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
                scaleSourceInfo
              });
              return;
            }
          }

          // Preserve all legacy nanpa-colon precedence above. If those older
          // branches did not accept the source but the shared typed parser did,
          // render that parsed numeric cartouche as a compatibility fallback.
          // This covers abbreviated nanpa-colon input whose visible `e` glyphs
          // represent NENE no-value/break spacers.
          if (typedColon?.head === "nanpa" && typedColon.form === "abbreviated") {
            const cps = renderTypedColonCaps(typedColon);
            if (cps?.length) {
              makeNumericCartoucheElementFromCodepoints(elements, cps, {
                fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart,
                sourceEnd: sourceBaseStart + content.length, sourceKind, sourceSegmentIndex,
                scaleSourceInfo
              });
              return;
            }
          }
        }
      }

      const wordsRaw = numericContent.split(/\s+/).filter(Boolean);

      // Strict numeric TP-phrase rule for []:
      // every raw token must already be a clean TP word token.
      // If a token normalizes away, or changes, do not allow numeric-cartouche matching.
      const strictWords = [];
      let strictTpPhraseCandidate = true;

      for (const raw of wordsRaw) {
        const norm = normalizeTpWord(raw);
        if (!norm) {
          strictTpPhraseCandidate = false;
          break;
        }
        if (raw !== norm) {
          strictTpPhraseCandidate = false;
          break;
        }
        strictWords.push(norm);
      }

      const parsedNumber = strictTpPhraseCandidate
        ? tryParseNanpaLinjanTpPhraseWords(strictWords)
        : null;

      if (parsedNumber) {
        const cps = nanpaLinjanWordsToCodepoints(parsedNumber.words, { mode });
        if (cps) makeNumericCartoucheElementFromCodepoints(elements, cps, {
          fontPx,
          fgCss,
          sourceText: content,
          sourceStart: sourceBaseStart,
          sourceEnd: sourceBaseStart + content.length,
          sourceKind,
          sourceSegmentIndex,
          scaleSourceInfo
        });
        return;
      }

      if (getAbbreviateNumericCartouches() && strictTpPhraseCandidate) {
        const parsedAbbreviatedNumber = tryParseFullyAbbreviatedNanpaLinjanCartoucheWords(strictWords);
        if (parsedAbbreviatedNumber && parsedAbbreviatedNumber.cps && parsedAbbreviatedNumber.cps.length) {
          makeNumericCartoucheElementFromCodepoints(elements, parsedAbbreviatedNumber.cps, {
            fontPx,
            fgCss,
            sourceText: content,
            sourceStart: sourceBaseStart,
            sourceEnd: sourceBaseStart + content.length,
            sourceKind,
            sourceSegmentIndex,
            scaleSourceInfo
          });
          return;
        }
      }

      const idCps =
        tryDecodeNanpaLinjanIdentifierToCodepoints(numericContent, { mode }) ??
        tryDecodeNanpaLinjanIdentifierToCodepoints(numericContent.replace(/\s+/g, ""), { mode });

      if (idCps && idCps.length) {
        makeNumericCartoucheElementFromCodepoints(elements, idCps, { fontPx, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length , sourceKind, sourceSegmentIndex, scaleSourceInfo });
        return;
      }

      const parsedGlyphContent = parseCartoucheGlyphContentForRendering(content);
      if (parsedGlyphContent && parsedGlyphContent.cps && parsedGlyphContent.cps.length >= 1) {
        makeCartoucheElementFromCodepoints(elements, parsedGlyphContent.cps, {
          fontPx,
          fontFamily: FONT_FAMILY_TEXT,
          fgCss,
          manualTallies: parsedGlyphContent.manualTallies,
          explicitScaleMarkers: parsedGlyphContent.scaleMarkers,
          sourceText: content,
          sourceStart: sourceBaseStart,
          sourceEnd: sourceBaseStart + content.length,
          sourceKind,
          sourceSegmentIndex
        });
        return;
      }

      makeCartoucheElementFromCodepoints(elements, lettersToRandomGlyphCps(content), { fontPx, fontFamily: FONT_FAMILY_TEXT, fgCss, sourceText: content, sourceStart: sourceBaseStart, sourceEnd: sourceBaseStart + content.length , sourceKind, sourceSegmentIndex });
    }

    function lineToElements(line, { fontPx, mixedStyle = "short", parser = {} } = {}) {
      parser = withStandardParserDefaults(parser);
      let s = isStandardSitelenPonaAsciiCoreMode(parser)
        ? String(line ?? "")
        : preprocessTextAliases(line, parser);

      const candidateSegments = splitLineIntoAstSegments(s, false, parser, false);
      const segs = (parser.htmlQuotedLiterals === true || candidateSegments.some(seg=>seg.kind==='literalNumber'||seg.kind==='mixedCartouche')) ? candidateSegments : splitLineIntoSegments(s);
      const elements = [];
      nanpaDebugEmit("line-to-elements:start", {
        line: String(line ?? ""),
        preprocessed: s,
        fontPx,
        mixedStyle,
        parserMode: parser?.mode || null,
        segments: segs.map(seg => ({ kind: seg.kind, value: seg.value }))
      });

      for (let si = 0; si < segs.length; si++) {
        const seg = segs[si];
        const sourceKind = seg.kind;
        const sourceSegmentIndex = si;

        if (seg.kind === "text") {
          if (parser.mode === "sitelen-seli-kiwen") {
            parseSskTextSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else if (isSitelenPonaAsciiExtendedMode(parser)) {
            parseSitelenPonaAsciiExtendedTextSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else if (isStandardSitelenPonaAsciiCoreMode(parser)) {
            parseStandardSitelenPonaAsciiCoreTextSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else {
            parseTextSegmentToElements(seg.value, elements, {
              fontPx,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex,
              mixedStyle
            });
          }
        } else if (seg.kind === 'literalNumber' || seg.kind === 'mixedCartouche') {
          emitMixedCartoucheSegment(seg,elements,{fontPx,parser,mixedStyle,sourceSegmentIndex});
        } else if (seg.kind === "bracket") {
          if (parser.mode === "sitelen-seli-kiwen") {
            parseSskBracketSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else if (isSitelenPonaAsciiExtendedMode(parser)) {
            parseSitelenPonaAsciiExtendedBracketSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else if (isStandardSitelenPonaAsciiCoreMode(parser)) {
            parseStandardSitelenPonaAsciiCoreBracketSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex
            });
          } else {
            parseBracketSegmentToElements(seg.value, elements, {
              fontPx,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex,
              mixedStyle
            });
          }
        } else if (seg.kind === "quote") {
          if (parser.interpretDoubleQuotesAsTeTo === true && emitInterpretedHtmlQuote(seg,elements,{fontPx,parser,mixedStyle,sourceSegmentIndex})) {
            // Explicit references survive te/to delimiter interpretation.
          } else if (parser.interpretDoubleQuotesAsTeTo === true) {
            parseInterpretedQuoteSegmentToElements(seg.value, elements, {
              fontPx,
              parser,
              mixedStyle,
              sourceBaseStart: 0,
              sourceKind: 'interpretedQuote',
              sourceSegmentIndex,
              openQuote: seg.openQuote,
              closeQuote: seg.closeQuote
            });
          } else if (useHtmlQuotedLiterals(parser) && emitHtmlQuotedLiteral(seg,elements,{fontPx,sourceSegmentIndex})) {
            // Native rail-free literal shaping.
          } else {
            parseQuoteSegmentToElements(seg.value, elements, {
              fontPx,
              sourceBaseStart: 0,
              sourceKind,
              sourceSegmentIndex,
              openQuote: seg.openQuote,
              closeQuote: seg.closeQuote
            });
          }
        }
      }

      while (elements.length > 0 && elements[elements.length - 1].type === "gap") elements.pop();
      nanpaDebugTable("line-to-elements:final-elements", elements.map(nanpaDebugElementSummary));
      return elements;
    }

    function measureTextRun(ctx, text, px, fontFamily) {
      const chars = String(text ?? "");
      ctx.font = canvasFontShorthand(px, fontFamily);
      setTextQuality(ctx);
      const m = ctx.measureText(chars);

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

    function makeLiteralTextElement(elements, text, { fontPx, fontFamily, addLeadingGap = true, isQuoted = false, isUnrecognized = false, unknownDisplay = null, sourceText = null, sourceStart = null, sourceEnd = null, sourceKind = null, sourceSegmentIndex = null, quoteOpenChar = null, quoteCloseChar = null } = {}) {
      const s = String(text ?? "");
      if (!s) return;

      if (addLeadingGap) {
        pushGapIfNeeded(elements, wordGapForPx(fontPx));
      }

      elements.push({
        type: "text",
        text: s,
        px: fontPx,
        fontFamily: fontFamily || FONT_FAMILY_LITERAL,
        isQuoted: !!isQuoted,
        isUnrecognized: !!isUnrecognized,
        unknownDisplay: unknownDisplay ? { ...unknownDisplay } : null,
        sourceText: (typeof sourceText === 'string') ? sourceText : null,
        sourceStart: Number.isFinite(Number(sourceStart)) ? Number(sourceStart) : null,
        sourceEnd: Number.isFinite(Number(sourceEnd)) ? Number(sourceEnd) : null,
        sourceKind: (typeof sourceKind === 'string') ? sourceKind : null,
        sourceSegmentIndex: Number.isFinite(Number(sourceSegmentIndex)) ? Number(sourceSegmentIndex) : null,
        quoteOpenChar: (typeof quoteOpenChar === 'string' && quoteOpenChar.length) ? quoteOpenChar : null,
        quoteCloseChar: (typeof quoteCloseChar === 'string' && quoteCloseChar.length) ? quoteCloseChar : null,
      });
    }

    function measureGlyph(ctx, cp, px, fontFamily) {
      const ch = String.fromCodePoint(cp);
      ctx.font = canvasFontShorthand(px, fontFamily);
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
      ctx.font = canvasFontShorthand(px, fontFamily);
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
      ctx.font = canvasFontShorthand(px, fontFamily);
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




    function renderAllLinesToCanvas(outCanvas, linesElements, { fontPx, lineGapPx = null, paddingPx = 18 } = {}) {
      const pad = Number.isFinite(Number(paddingPx)) ? Math.max(0, Number(paddingPx)) : 18;
      const lineGap = Number.isFinite(Number(lineGapPx)) ? Math.max(0, Number(lineGapPx)) : lineGapForPx(fontPx);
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
            const renderCp = getElementRenderCps(el)[0] ?? el.cp;
            const syntheticCp = getSyntheticCornerBracketCodepoint(el);
            const g = syntheticCp != null
              ? measureSyntheticCornerBracket(el.px ?? fontPx, syntheticCp)
              : measureGlyph(ctx, renderCp, el.px ?? fontPx, fam);
            measuredEls.push({ ...el, m: g });
            w += g.w;

            if (g.ascent + haloExtra > maxAscent) maxAscent = g.ascent + haloExtra;
            if (g.descent + haloExtra > maxDescent) maxDescent = g.descent + haloExtra;
            continue;
          }

          if (el.type === "run") {
            const fam = el.fontFamily || FONT_FAMILY_TEXT;
            const syntheticCp = getSyntheticCornerBracketCodepoint(el);
            const r = syntheticCp != null
              ? measureSyntheticCornerBracket(el.px ?? fontPx, syntheticCp)
              : el.htmlQuotedLiteralsApplied
                ? measureTextRun(ctx, getElementRenderCps(el).map(cp=>String.fromCodePoint(cp)).join(''), el.px ?? fontPx, fam)
                : measureRun(ctx, getElementRenderCps(el), el.px ?? fontPx, fam);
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

            // Account for the full cartouche and any descending tally ink;
            // capped metrics could allow the following line to overlap it.
            const a0 = el.ascent ?? Math.ceil((el.h | 0) * 0.7);
            const d0 = el.descent ?? Math.ceil((el.h | 0) * 0.3);
            maxAscent = Math.max(maxAscent, a0 + haloExtra);
            maxDescent = Math.max(maxDescent, d0 + haloExtra);
            continue;
          }
        }

        const lineBoxH = measuredLineBoxHeight(maxAscent, maxDescent, fontPx);
        measuredLines.push({ measuredEls, w, lineBoxH, maxAscent, maxDescent });

        if (w > maxLineW) maxLineW = w;
        totalH += lineBoxH;
      }

      totalH += Math.max(0, (measuredLines.length - 1) * lineGap);

      const outW = Math.max(1, Math.ceil(maxLineW + pad * 2));
      const outH = Math.max(1, Math.ceil(totalH + pad * 2));

      outCanvas.width = outW;
      outCanvas.height = outH;

      const outCtx = outCanvas.getContext("2d", { alpha: true, willReadFrequently: true });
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
            const drawX = x + (m.left ?? 0);
            if (el.isUnrecognized) {
              drawUnknownOutlineBox(outCtx, drawX, glyphBaseline, m, el.unknownDisplay || getUnknownTextDisplay(), fgCss);
            }
            drawTextWithOptionalHalo(outCtx, m.chars, drawX, glyphBaseline, {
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
            const syntheticCp = getSyntheticCornerBracketCodepoint(el);
            if (syntheticCp != null) {
              drawSyntheticCornerBracket(outCtx, syntheticCp, x, glyphBaseline, {
                fontPx: el.px ?? fontPx,
                widthPx: m.w,
                heightPx: m.h,
                fillCss: fgCss,
                halo: {
                  enabled: getHaloEnabled(),
                  color: getHaloHex(),
                  widthPx: getHaloEnabled() ? haloWidthForPx(el.px ?? fontPx) : 0
                }
              });
              x += m.w;
              continue;
            }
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
            const syntheticCp = getSyntheticCornerBracketCodepoint(el);
            if (syntheticCp != null) {
              drawSyntheticCornerBracket(outCtx, syntheticCp, x, glyphBaseline, {
                fontPx: el.px ?? fontPx,
                widthPx: m.w,
                heightPx: m.h,
                fillCss: fgCss,
                halo: {
                  enabled: getHaloEnabled(),
                  color: getHaloHex(),
                  widthPx: getHaloEnabled() ? haloWidthForPx(el.px ?? fontPx) : 0
                }
              });
              x += m.w;
              continue;
            }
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

    function downloadTextAsFile(text, { filename = "input.txt" } = {}) {
      const blob = new Blob([String(text ?? "")], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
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
          a.download = filename;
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
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }


    async function canvasToPngBytes(canvas){
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("toBlob failed"));
          blob.arrayBuffer().then(resolve).catch(reject);
        }, "image/png");
      });
    }

    const PDF_CARTOUCHE_SCALE = 6;//3; // 2 or 3 is usually enough

    function pdfRasterScaleForFontPx(basePx) {
      const px = Math.max(8, Number(basePx || 56));

      if (px <= 12) return 16;
      if (px <= 16) return 14;
      if (px <= 20) return 12;
      if (px <= 24) return 10;
      if (px <= 32) return 8;
      return 6;
    }

    function buildCartoucheCanvasForPdf(cartEl, { fontPx }){
      const c = document.createElement("canvas");

      const basePx = Math.max(8, Number(fontPx ?? cartEl?.px ?? getFontPx() ?? 56));
      const scale = pdfRasterScaleForFontPx(basePx);
      const px = Math.round(basePx * scale);

      const basePadPx = Math.max(4, Math.round(basePx * 0.11));
      const padPx = Math.round(basePadPx * scale);

      const fam = cartEl?.fontFamily || FONT_FAMILY_CARTOUCHE;
      const fgCss = getFgHex();
      const baseManualTallyLiftPx = Number.isFinite(Number(cartEl?.manualTallyLiftPx))
        ? Math.max(0, Number(cartEl.manualTallyLiftPx))
        : manualTallySmallFontLiftFor(fam, basePx);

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
          manualTallies: Array.isArray(cartEl?.manualTallies) ? cartEl.manualTallies : null,
          renderFullCps: Array.isArray(cartEl?.renderFullCps) ? cartEl.renderFullCps : null,
          canonicalToRenderSpans: Array.isArray(cartEl?.canonicalToRenderSpans) ? cartEl.canonicalToRenderSpans : null,
          manualTallyLiftPx: baseManualTallyLiftPx * scale,
          cartoucheScaleFontPx: basePx,
        }
      );

      let pdfCanvas = c;
      if (cartEl?.repairQuotedLatinLeftEdge) {
        pdfCanvas = repairQuotedCartoucheLeftEdgeWithLipuDonor(c, Array.from(cartEl?.cps ?? []), {
          fontPx: px,
          padPx,
          fontFamily: fam,
          fgCss,
          haloEnabled: false,
          haloCss: "#FFFFFF",
          cartoucheScaleFontPx: basePx,
        }) || c;
      }

      return {
        canvas: pdfCanvas,
        w: Math.round((pdfCanvas.width | 0) / scale),
        h: Math.round((pdfCanvas.height | 0) / scale),
        baselineY: Math.round((r.baselineY | 0) / scale),
        _scale: scale,
        _wPx: r.w | 0,
        _hPx: r.h | 0,
        _baselineYPx: r.baselineY | 0,
      };
    }

    const PDF_QUOTED_TEXT_SCALE = 6; // 4–6. 6 is crisp but bigger PDFs.

    function buildQuotedTextCanvasForPdf(txt, { px, fontFamily, fgCss }) {
      const basePx = Math.max(8, Number(px ?? 56));
      const scale = pdfRasterScaleForFontPx(basePx);
      const pxHi = Math.round(basePx * scale);
      
      // Tiny padding so strokes don't clip
      const basePad = Math.max(0, Math.round(basePx * 0.02));
      const padHi = Math.round(basePad * scale);

      const c = document.createElement("canvas");
      const ctx = c.getContext("2d");
      ctx.textBaseline = "alphabetic";
      ctx.font = canvasFontShorthand(pxHi, fontFamily, basePx);
      setTextQuality(ctx);

      const s = String(txt ?? "");
      const m = ctx.measureText(s);

      const ascentHi = (m.actualBoundingBoxAscent ?? Math.ceil(pxHi * 0.8));
      const descentHi = (m.actualBoundingBoxDescent ?? Math.ceil(pxHi * 0.2));
      const wHi = Math.max(1, Math.ceil(m.width) + padHi * 2);
      const hHi = Math.max(1, Math.ceil(ascentHi + descentHi) + padHi * 2);

      c.width = wHi;
      c.height = hHi;

      const ctx2 = c.getContext("2d", { alpha: true });
      ctx2.clearRect(0, 0, wHi, hHi);
      ctx2.textBaseline = "alphabetic";
      ctx2.font = canvasFontShorthand(pxHi, fontFamily, basePx);
      setTextQuality(ctx2);

      const xHi = padHi;                // left
      const baselineYHi = padHi + ascentHi;

      // IMPORTANT: no halo baked into PDF images (per your preference)
      ctx2.fillStyle = fgCss || "#000";
      ctx2.fillText(s, xHi, baselineYHi);

      // Return "logical" (unscaled) metrics for PDF layout:
      return {
        canvas: c,
        w: Math.round(wHi / scale),
        h: Math.round(hHi / scale),
        baselineY: Math.round(baselineYHi / scale),
      };
    }

    async function exportRenderedToPdf(){
      if (!window.PDFLib) throw new Error("pdf-lib not loaded.");
      const { PDFDocument, rgb } = window.PDFLib;

      const fontPx = getFontPx();
      await fontsReadyForPx(fontPx);
      warmUpCanvasFontsOnce();

      // Rebuild layout exactly like renderFromTextarea()
      const raw = String(elTextIn.value ?? "");
      const lines = raw.replace(/\r\n/g, "\n").split("\n");
      const linesElements = lines.map(line => lineToElements(line, { fontPx, mixedStyle: getMixedStyle() }));

      const anyContent = linesElements.some(els =>
        els.some(e => e.type === "glyph" || e.type === "cartouche" || e.type === "run" || e.type === "text")
      );
      if (!anyContent) throw new Error("Nothing to export (no recognized words).");

      // Measure everything using your existing canvas measurement approach
      const tmp = document.createElement("canvas");
      const ctx = tmp.getContext("2d");
      ctx.textBaseline = "alphabetic";

      const lineGapPx = lineGapForPx(fontPx);
      const padPx = 18;

      // Convert color "#RRGGBB" -> pdf-lib rgb
      const fgHex = getFgHex();
      const r = parseInt(fgHex.slice(1,3), 16) / 255;
      const g = parseInt(fgHex.slice(3,5), 16) / 255;
      const b = parseInt(fgHex.slice(5,7), 16) / 255;

            // Create PDF
      const pdfDoc = await PDFDocument.create();
      const fonts = await embedPdfFonts(pdfDoc);

      function pdfFontForFamily(fam){
        if (fam === FONT_FAMILY_LITERAL) return fonts.fontLit;
        if (fam === FONT_FAMILY_CARTOUCHE) return fonts.fontCart;
        return fonts.fontText;
      }

      function widthPtForText(fam, text, px){
        const sizePt = (px ?? fontPx) * PX_TO_PT;
        return pdfFontForFamily(fam).widthOfTextAtSize(String(text ?? ""), sizePt);
      }

      // Measure lines
      const measuredLines = [];
      let maxLineWpt = 0;
      let totalH = 0;

      for (const lineEls of linesElements) {
        let wPt = 0;
        let maxAscent = 0;
        let maxDescent = 0;

        const measuredEls = [];

        for (const el of lineEls) {
          // GAP (px -> pt)
          if (el.type === "gap") {
            const gapPx = Math.max(0, el.px | 0);
            measuredEls.push({ kind: "gap", px: gapPx });
            wPt += gapPx * PX_TO_PT;
            continue;
          }

          // TEXT (Patrick / literal)
          if (el.type === "text") {
            const fam = el.fontFamily || FONT_FAMILY_LITERAL;
            const px = (el.px ?? fontPx);
            const txt = String(el.text ?? "");

            // NEW: quoted literal text -> raster image in PDF
            if (fam === FONT_FAMILY_LITERAL && el.isQuoted) {
              const img = buildQuotedTextCanvasForPdf(txt, { px, fontFamily: fam, fgCss: getFgHex() });

              measuredEls.push({ kind: "quotedImg", img });
              wPt += (img.w | 0) * PX_TO_PT;

              const a = img.baselineY | 0;
              const d = (img.h | 0) - a;
              maxAscent = Math.max(maxAscent, a);
              maxDescent = Math.max(maxDescent, d);
              continue;
            }

            // Normal (non-quoted) text stays as PDF text
            const wThisPt = widthPtForText(fam, txt, px);

            const m = measureChars(ctx, txt, px, fam);
            maxAscent = Math.max(maxAscent, m.ascent);
            maxDescent = Math.max(maxDescent, m.descent);

            measuredEls.push({ kind: "text", fam, text: txt, px, wPt: wThisPt });
            wPt += wThisPt;
            continue;
          }

          // SINGLE GLYPH
          if (el.type === "glyph") {
            const fam = el.fontFamily || FONT_FAMILY_TEXT;
            const px = (el.px ?? fontPx);
            const ch = getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join("");

            const wThisPt = widthPtForText(fam, ch, px);

            const m = measureChars(ctx, ch, px, fam);
            maxAscent = Math.max(maxAscent, m.ascent);
            maxDescent = Math.max(maxDescent, m.descent);

            measuredEls.push({ kind: "glyph", fam, text: ch, px, wPt: wThisPt });
            wPt += wThisPt;
            continue;
          }

          // RUN (multiple cps)
          if (el.type === "run") {
            const fam = el.fontFamily || FONT_FAMILY_TEXT;
            const px = (el.px ?? fontPx);
            const chars = getElementRenderCps(el).map(cp => String.fromCodePoint(cp)).join("");

            const wThisPt = widthPtForText(fam, chars, px);

            const m = measureChars(ctx, chars, px, fam);
            maxAscent = Math.max(maxAscent, m.ascent);
            maxDescent = Math.max(maxDescent, m.descent);

            measuredEls.push({ kind: "run", fam, text: chars, px, wPt: wThisPt });
            wPt += wThisPt;
            continue;
          }

          // CARTOUCHE (image in PDF)
          if (el.type === "cartouche") {
            const pdfCart = buildCartoucheCanvasForPdf(el, { fontPx });

            measuredEls.push({ kind: "cartoucheImg", el, pdfCart });

            // horizontal advance must match the actual PDF cartouche image
            const wPx = (pdfCart.w | 0);
            wPt += wPx * PX_TO_PT;

            // vertical metrics must also come from the actual PDF cartouche image
            const a = (pdfCart.baselineY != null)
              ? (pdfCart.baselineY | 0)
              : Math.floor((pdfCart.h | 0) * 0.75);
            const d = Math.max(0, (pdfCart.h | 0) - a);

            maxAscent = Math.max(maxAscent, a);
            maxDescent = Math.max(maxDescent, d);
            continue;
          }

          // Unknown element types: ignore safely (or log)
          // console.warn("Unknown element type in PDF export:", el);
        }

        const lineBoxH = measuredLineBoxHeight(maxAscent, maxDescent, fontPx);

        measuredLines.push({ measuredEls, wPt, lineBoxH, maxAscent, maxDescent });
        maxLineWpt = Math.max(maxLineWpt, wPt);

        totalH += lineBoxH;
      }

      totalH += Math.max(0, (measuredLines.length - 1) * lineGapPx);



      const pageWpt = maxLineWpt + (padPx * 2) * PX_TO_PT;
      const pageHpt = (totalH + padPx * 2) * PX_TO_PT;

      const page = pdfDoc.addPage([pageWpt, pageHpt]);

      // Draw
      let yPx = padPx;

      for (let li = 0; li < measuredLines.length; li++) {
        const L = measuredLines[li];

        // pen position in POINTS (not px)
        const mode = getAlignMode();
        const f = alignFactor(mode);
        const lineOffsetPt = Math.max(0, (maxLineWpt - L.wPt) * f);
        let xPt = (padPx * PX_TO_PT) + lineOffsetPt;

        // baseline in px (vertical layout still based on your existing ascent/descent)
        const baselinePx = yPx + L.maxAscent;

        for (const el of L.measuredEls) {
          // 1) GAP
          if (el.kind === "gap") {
            xPt += Math.max(0, el.px | 0) * PX_TO_PT;
            continue;
          }

          // 1.5) QUOTED TEXT AS IMAGE
          if (el.kind === "quotedImg") {
            const img = el.img;

            const pngBytes = await canvasToPngBytes(img.canvas);
            const png = await pdfDoc.embedPng(pngBytes);

            const by = (img.baselineY | 0);
            const topLeftPx = baselinePx - by;

            const drawXpt = xPt;
            const drawYpt =
              pageHpt - (topLeftPx * PX_TO_PT) - ((img.h | 0) * PX_TO_PT);

            page.drawImage(png, {
              x: drawXpt,
              y: drawYpt,
              width: (img.w | 0) * PX_TO_PT,
              height: (img.h | 0) * PX_TO_PT,
            });

            xPt += (img.w | 0) * PX_TO_PT;
            continue;
          }

          // 2) CARTOUCHE AS IMAGE
          if (el.kind === "cartoucheImg") {
            const pdfCart = el.pdfCart;

            const pngBytes = await canvasToPngBytes(pdfCart.canvas);
            const png = await pdfDoc.embedPng(pngBytes);

            const by = (pdfCart.baselineY != null)
              ? (pdfCart.baselineY | 0)
              : Math.floor((pdfCart.h | 0) * 0.75);

            const topLeftPx = baselinePx - by;

            // x is already in points
            const drawXpt = xPt;

            // convert top-left px to PDF y coordinate (points from bottom)
            const drawYpt =
              pageHpt - (topLeftPx * PX_TO_PT) - ((pdfCart.h | 0) * PX_TO_PT);

            page.drawImage(png, {
              x: drawXpt,
              y: drawYpt,
              width: (pdfCart.w | 0) * PX_TO_PT,
              height: (pdfCart.h | 0) * PX_TO_PT,
            });

            // advance pen by the cartouche width (points)
            xPt += (pdfCart.w | 0) * PX_TO_PT;
            continue;
          }

          // 3) NORMAL TEXT / RUN / GLYPH
          // IMPORTANT: el must contain { text, fam, px, wPt } from the PDF measurement pass.
          const txt = String(el.text ?? "");
          if (!txt) continue;

          const drawXpt = xPt;
          const drawYpt = pageHpt - (baselinePx * PX_TO_PT);

          let pdfFont = fonts.fontText;
          if (el.fam === FONT_FAMILY_CARTOUCHE) pdfFont = fonts.fontCart;
          if (el.fam === FONT_FAMILY_LITERAL) pdfFont = fonts.fontLit;

          const fontSizePt = (el.px ?? fontPx) * PX_TO_PT;

          page.drawText(txt, {
            x: drawXpt,
            y: drawYpt,
            size: fontSizePt,
            font: pdfFont,
            color: rgb(r, g, b),
          });

          // advance pen by the PDF font's own width measurement (points)
          xPt += Number(el.wPt ?? 0);
        }

        // advance to next line (vertical layout still in px)
        yPx += L.lineBoxH;
        if (li < measuredLines.length - 1) yPx += lineGapPx;
      }

      const bytes = await pdfDoc.save();
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = "sitelen.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }


    async function fetchFontBytes(url){
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch font: ${url} (${res.status})`);
      return await res.arrayBuffer();
    }

    // Embed the exact fonts you already use in canvas
    async function embedPdfFonts(pdfDoc){
      if (!window.fontkit) throw new Error("fontkit is missing (needed to embed OTF/TTF).");
      if (!window.PDFLib) throw new Error("pdf-lib is missing.");

      pdfDoc.registerFontkit(window.fontkit);

      // IMPORTANT: these URLs must be same-origin in your static site
      const [textBytes, cartBytes, literalBytes] = await Promise.all([
        fetchFontBytes("./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-v5.otf"),              // TP-Nasin-Nanpa-Font
        //fetchFontBytes("./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-nanpa-linja-n-good-kasi.otf"),// TP-Cartouche-Font
        fetchFontBytes("./fonts/nasin-nanpa-5.0.0-beta.3-UCSUR-nanpa-linja-n-good-kasi.otf"),// TP-Cartouche-Font new
        //fetchFontBytes("./fonts/PatrickHand-Regular.ttf"),                             // Patrick-Head-Font
      ]);

      const fontText = await pdfDoc.embedFont(textBytes, { subset: false }); // IMPORTANT for UCSUR / >BMP glyphs
      const fontCart = await pdfDoc.embedFont(cartBytes, { subset: false }); // IMPORTANT for cartouche glyphs too
      //const fontLit  = await pdfDoc.embedFont(literalBytes, { subset: false }); // OK to subset normal latin font

      return { fontText, fontCart  };//, fontLit };
    }

    const elTextIn = document.getElementById("textIn");
    const outCanvas = document.getElementById("outCanvas");
    const btnRender = document.getElementById("btnRender");
    const btnDownload = document.getElementById("btnDownloadPng");

    async function renderFromTextarea() {
      const fontPx = getFontPx();

      await fontsReadyForPx(fontPx);
      warmUpCanvasFontsOnce();

      const raw = String(elTextIn.value ?? "");
      const lines = raw.replace(/\r\n/g, "\n").split("\n");
      const linesElements = lines.map(line => lineToElements(line, { fontPx, mixedStyle: getMixedStyle() }));

      const anyContent = linesElements.some(els =>
        els.some(e => e.type === "glyph" || e.type === "cartouche" || e.type === "run" || e.type === "text")
      );

      if (!anyContent) {
        outCanvas.width = 1;
        outCanvas.height = 1;
        const ctx = outCanvas.getContext("2d", { alpha: true , willReadFrequently: true });
        ctx.clearRect(0, 0, 1, 1);
        announceStatus("Nothing to render (no recognized words).");
        return;
      }

      renderAllLinesToCanvas(outCanvas, linesElements, { fontPx });
      const  hex  = getFgHex();
      const haloOn = getHaloEnabled();
      const haloHex = getHaloHex();
      announceStatus(`Rendered sitelen pona. Mode: ${getNanpaLinjanMode()}. Font: ${fontPx}px. Color: ${hex}. Halo: ${haloOn ? "on" : "off"}${haloOn ? " " + haloHex : ""}.`);
      //announceStatus(`Rendered sitelen pona. Mode: ${getNanpaLinjanMode()}. Font: ${fontPx}px. Color: ${hex}.`);
    }



    let _autoRenderTimer = null;
    function scheduleAutoRender() {
      if (_autoRenderTimer) clearTimeout(_autoRenderTimer);
      _autoRenderTimer = setTimeout(async () => {
        try { await renderFromTextarea(); }
        catch (e) { /* console.warn("[auto-render] failed:", e); */ }
      }, 90);
    }


    // ============================================================
    // IndexedDB: persist last text input for #textIn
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
        idbSetTextDraft(value).catch((e) => { /* console.warn("[idb autosave] failed:", e); */ });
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

      S.root = document.getElementById("floatingTextInEditor");
      S.header = document.getElementById("floatingTextInEditorHeader");
      S.title = document.getElementById("floatingTextInEditorTitle");
      S.ta = document.getElementById("floatingTextInEditorTextarea");
      S.closeBtn = document.getElementById("btnCloseFloatingTextInEditor");
      S.popBtn = document.getElementById("btnPopoutTextIn");
      S.sourceTextarea = elTextIn;

      if (!S.root || !S.header || !S.ta || !S.sourceTextarea) return;

      if (S.popBtn) {
        S.popBtn.addEventListener("click", () => {
          if (S.isOpen) closeFloatingTextInEditor();
          else openFloatingTextInEditor();
        });
      }

      const bigToggleBtn = document.getElementById("btnTogglePopoutMain");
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


    function applyNewInputTextWithPipeline(newText) {
      // Always write into the source textarea (#textIn), then trigger the existing pipeline:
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
      const btnImportMain = document.getElementById("btnImportTextMain");
      const btnExportMain = document.getElementById("btnExportTextMain");
      const btnImportPop  = document.getElementById("btnImportTextPop");
      const btnExportPop  = document.getElementById("btnExportTextPop");

      const filePick = document.getElementById("filePickTextIn");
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

    btnDownload.addEventListener("click", () => {
      try {
        downloadCanvasAsTransparentPng(outCanvas, { filenameBase: "sitelen", scale: 1 });
        announceStatus("Downloaded PNG.");
      } catch (e) {
        showAlertAndAnnounce(e?.message ?? String(e));
      }
    });


    const btnDownloadPdf = document.getElementById("btnDownloadPdf");

    btnDownloadPdf?.addEventListener("click", async () => {
      try{
        await exportRenderedToPdf();
        announceStatus("Downloaded PDF.");
      } catch(e){
        showAlertAndAnnounce(e?.message ?? String(e));
      }
    });


    function setQueryParamOnLink(a, key, value) {
      if (!a) return;
      try {
        const u = new URL(a.getAttribute("href"), window.location.href);
        u.searchParams.set(key, value);
        a.setAttribute("href", u.pathname + "?" + u.searchParams.toString() + u.hash);
      } catch (e) {
        // console.warn("[link] failed to set query param:", e);
      }
    }

    function updateExternalLinksWithCartoucheDisplay() {
      const mode = getNanpaLinjanMode();

      const calc = document.getElementById("calculatorLink");
      const rend = document.getElementById("rendererLink");

      setQueryParamOnLink(calc, "cartoucheDisplay", mode);
      setQueryParamOnLink(rend, "cartoucheDisplay", mode);
    }

    function wireCartoucheDisplayLinks() {
      updateExternalLinksWithCartoucheDisplay();

      const radios = document.querySelectorAll('input[name="nlMode"]');
      radios.forEach(r => {
        r.addEventListener("change", () => {
          updateExternalLinksWithCartoucheDisplay();
        });
      });

      const linkIds = ["calculatorLink", "rendererLink"];
      for (const id of linkIds) {
        const a = document.getElementById(id);
        if (!a) continue;
        a.addEventListener("click", () => {
          updateExternalLinksWithCartoucheDisplay();
        });
      }
    }

    const DEFAULT_TP_TEXT = `toki pona`;

    async function __sitelenInternalInit() {
      try {
        if (btnRender) btnRender.disabled = true;
        if (btnDownload) btnDownload.disabled = true;
        announceStatus("Loading fonts…");

        applyNanpaLinjanModeFromQueryOrStorage();
        applyFontPxFromQueryOrStorage();
        applyAlignFromStorage();
        applyDefaultInputFromQuery();

        // Restore last draft from IndexedDB unless a ?text= / ?input= query param is supplying input.
        try {
          const hasQueryText = (readDefaultInputFromQuery() != null);
          if (!hasQueryText) {
            const saved = await idbGetTextDraft();
            if (saved != null && String(saved).length > 0 && elTextIn) {
              // Only overwrite if it actually differs (avoids needless churn).
              if (String(elTextIn.value ?? "") !== String(saved)) {
                elTextIn.value = String(saved);
                // Keep pop-out (if open) in sync
                syncFloatingTextInEditorFromSource(elTextIn.value);
              }
            }else{
              // Nothing saved -> set default sample
              elTextIn.value = DEFAULT_TP_TEXT;
              elTextIn.dispatchEvent(new Event("input", { bubbles: true }));
            }
          }
        } catch (e) {
          // console.warn("[idb restore] failed:", e);
        }

        initFgColorControls();
        wireFgColorControls();

        initHaloControls();
        wireHaloControls();

        wireNanpaLinjanModeRadios();
        wireFontSizeSelect();
      wireAlignSelect();
        wireCartoucheDisplayLinks();

        await fontsReadyForPx(getFontPx());
        warmUpCanvasFontsOnce();

        if (btnRender) btnRender.disabled = false;
        if (btnDownload) btnDownload.disabled = false;

        // Auto-render on load (after restore)
        scheduleAutoRender();

        announceStatus("Fonts loaded. Ready to render.");
      } catch (e) {
        // console.warn(e);
        if (btnRender) btnRender.disabled = false;
        if (btnDownload) btnDownload.disabled = false;
        announceStatus("Font loading failed; rendering may use fallback fonts.");
      }
    }

    __bridgeMixedNumericDisplay = function(cps) {
      const info = numericCartoucheDisplayInfo(cps);
      const full = [CARTOUCHE_START_CP, ...info.cps, CARTOUCHE_END_CP];
      return { ...info, scaleMarkers: info.cps.map((cp,i)=>numericCartoucheAutoVulgarScaleMarkerForCanonicalIndex(full,i+1)) };
    };
    __bridgeGetFontPx = getFontPx;
    __bridgeWordGapForPx = wordGapForPx;
    __bridgePushGapIfNeeded = pushGapIfNeeded;
    __bridgeMakeRunElementFromCodepoints = makeRunElementFromCodepoints;
    __bridgeParseTextSegmentToElements = parseTextSegmentToElements;
    __bridgeParseQuoteSegmentToElements = parseQuoteSegmentToElements;
    __bridgeParseInterpretedQuoteSegmentToElements = parseInterpretedQuoteSegmentToElements;
    __bridgeParseBracketSegmentToElements = parseBracketSegmentToElements;
    __bridgeFontsReadyForPx = fontsReadyForPx;
    __bridgeWarmUpCanvasFontsOnce = warmUpCanvasFontsOnce;
    __bridgeRenderAllLinesToCanvas = renderAllLinesToCanvas;
    __bridgeDrawTextWithOptionalHalo = drawTextWithOptionalHalo;
    __bridgeNormalizeTpGlyphKey = normalizeTpGlyphKey;
    __bridgeWordToUcsurCp = WORD_TO_UCSUR_CP;
    __bridgeEmitRawUcsurCodepointsWithOptionalManualTallies = emitRawUcsurCodepointsWithOptionalManualTallies;

    // Initialize pop-out editor
    initFloatingTextInEditor();
    wireImportExportButtons();
  
      if (typeof __sitelenInternalInit === 'function') await __sitelenInternalInit();
      return true;
    })();
    return __coreReady;
  }


  function mergeRendererInstanceConfig(baseConfig = {}, opts = {}) {
    const baseFonts = baseConfig.fonts || {};
    const nextFonts = opts.fonts || {};
    const fontSettings = { ...(baseFonts.settings || {}), ...(nextFonts.settings || {}) };
    const fontChanged = (nextFonts.fontKey != null && nextFonts.fontKey !== baseFonts.fontKey) ||
      Object.entries(nextFonts.roles || {}).some(([role, family]) =>
        family != null && family !== baseFonts.roles?.[role]);
    if (fontChanged && !Object.prototype.hasOwnProperty.call(nextFonts.settings || {}, "textRendering")) {
      delete fontSettings.textRendering;
    }
    const standardOptions = resolveStandardFontOptions(
      opts.parser, nextFonts, nextFonts.settings,
      baseConfig.parser, baseFonts, baseFonts.settings
    );
    return {
      ...baseConfig,
      ...opts,
      layout: {
        ...(baseConfig.layout || {}),
        ...(opts.layout || {})
      },
      paint: {
        ...(baseConfig.paint || {}),
        ...(opts.paint || {})
      },
      parser: {
        ...(baseConfig.parser || {}),
        ...(opts.parser || {}),
        ...standardOptions
      },
      fonts: {
        ...(baseConfig.fonts || {}),
        ...(opts.fonts || {}),
        roles: {
          ...((baseConfig.fonts || {}).roles || {}),
          ...(((opts.fonts || {}).roles) || {})
        },
        settings: fontSettings
      }
    };
  }

  class RendererInstance {
    constructor(config = {}) {
      this.config = config || {};
    }

    async parseInput({ input, parser = {} } = {}) {
      await ensureCore();
      const config = mergeRendererInstanceConfig(this.config, { parser });
      return { ast: astFromInput(input, config.parser), diagnostics: [] };
    }

    async buildRenderPlan({ input, ast, layout = {}, paint = {}, parser = {}, fonts = {} }) {
      await ensureCore();
      const config = mergeRendererInstanceConfig(this.config, {
        layout,
        paint,
        parser,
        fonts
      });
      const effectiveAst = ast || astFromInput(input || '', config.parser);
            
      return await withScopedRenderConfig(config, async () => {
        if (typeof __bridgeFontsReadyForPx === 'function') await __bridgeFontsReadyForPx(config?.layout?.fontPx ?? (__bridgeGetFontPx ? __bridgeGetFontPx() : 56));
        if (typeof __bridgeWarmUpCanvasFontsOnce === 'function') __bridgeWarmUpCanvasFontsOnce();
        const linesElements = await astToLineElements(effectiveAst, config);
        const plan = buildMeasuredRenderPlan(linesElements, config);
        for (let lineIndex = 0; lineIndex < (plan.lines || []).length; lineIndex++) {
          const astLine = effectiveAst?.lines?.[lineIndex] || null;
          const planLine = plan.lines[lineIndex];
          if (!planLine) continue;
          planLine.sourceLineIndex = Number.isFinite(Number(astLine?.sourceLineIndex))
            ? Number(astLine.sourceLineIndex)
            : lineIndex;
          planLine.sentenceIndexInSourceLine = Number.isFinite(Number(astLine?.sentenceIndexInSourceLine))
            ? Number(astLine.sentenceIndexInSourceLine)
            : 0;
        }
        applyConditionalLiteralCartoucheClipsToPlan(plan, config);
        plan.ast = effectiveAst;
        plan.linesElements = linesElements;
        plan.diagnostics = plan.lines.flatMap(line => line.runs.flatMap(run =>
          [...(run.scientificAliasUnsupportedCodepoints?.length ? [{code:'unsupported-scientific-cartouche-codepoints',
            sourceText:run.sourceText, codepoints:run.scientificAliasUnsupportedCodepoints.slice()}] : []),
            ...(run.htmlReferenceUnsupportedCodepoints?.length ? [{code:run.htmlQuotedLiteralsApplied?'missing-named-quoted-references':'missing-named-cartouche-references',sourceText:run.sourceText,codepoints:run.htmlReferenceUnsupportedCodepoints.slice()}] : [])]));
        return plan;
      });
    }

    async renderRunToNewCanvas({ run, supersampleScale = 4, downsample = false } = {}) {
      await ensureCore();
      return drawRenderRunToCanvas(run, { supersampleScale, downsample });
    }

    async renderTextToNewCanvas(opts = {}) {
      await ensureCore();
      const config = mergeRendererInstanceConfig(this.config, opts);
      
      return await renderAstToNewCanvas(astFromInput(opts.input || '', config.parser), config);
    }

    async renderTextToCanvas(opts = {}) {
      const rendered = await this.renderTextToNewCanvas(opts);
      await renderBlit(opts.canvas, opts.x, opts.y, rendered);
      return rendered;
    }

    async renderUcsurToNewCanvas(opts = {}) {
      await ensureCore();
      const config = mergeRendererInstanceConfig(this.config, opts);
      
      return await renderAstToNewCanvas(ucsurAstFromLines(opts.lines || []), config);
    }

    async renderUcsurToCanvas(opts = {}) {
      const rendered = await this.renderUcsurToNewCanvas(opts);
      await renderBlit(opts.canvas, opts.x, opts.y, rendered);
      return rendered;
    }
  }

    // ============================================================
  // NanpaParser — pure numeric parsing/encoding public API
  // No DOM, no fonts, no canvas, no async required.
  // All functions below are self-contained or call existing
  // private functions already used by the rendering pipeline.
  // The rendering pipeline is NOT modified.
  // ============================================================

  // Reverse map: codepoint -> toki pona word (built from WORD_TO_UCSUR_CP once core is ready)
  // We build it lazily so it works whether or not ensureCore() has been called.
  let __NP_UCSUR_CP_TO_WORD = null;
  function _npUcsurCpToWord() {
    if (!__NP_UCSUR_CP_TO_WORD) {
      __NP_UCSUR_CP_TO_WORD = new Map(
        Object.entries(_NP_WORD_TO_UCSUR_CP).map(([w, cp]) => [cp, w])
      );
    }
    return __NP_UCSUR_CP_TO_WORD;
  }

  // Token -> digit character (for decode path)
  const _NP_TOKEN_TO_DIGIT_CHAR = {
    "NI": "0", "WE": "1", "WA": "1", "TE": "2", "TU": "2", "SE": "3", "NA": "4",
    "LE": "5", "LU": "5", "NU": "6", "ME": "7", "MU": "7", "PE": "8", "PI": "8", "JE": "9", "JO": "9",
  };

  const _NP_TP_UCSUR_MIN = 0xF1900;
  const _NP_TP_UCSUR_MAX = 0xF19A3;
  const _NP_CARTOUCHE_START_CP = 0xF1990;
  const _NP_CARTOUCHE_END_CP   = 0xF1991;

  // Self-contained TP map for NanpaParser so it does not depend on ensureCore() scope.
  const _NP_WORD_TO_UCSUR_CP = {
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
    "nasin": 0xF193F, "nena": 0xF1940, "ni": 0xF1941, "nimi": 0xF1942, "noka": 0xF1943,
    "o": 0xF1944, "olin": 0xF1945, "ona": 0xF1946, "open": 0xF1947, "pakala": 0xF1948,
    "pali": 0xF1949, "palisa": 0xF194A, "pan": 0xF194B, "pana": 0xF194C, "pi": 0xF194D,
    "pilin": 0xF194E, "pimeja": 0xF194F, "pini": 0xF1950, "pipi": 0xF1951, "poka": 0xF1952,
    "poki": 0xF1953, "pona": 0xF1954, "pu": 0xF1955, "sama": 0xF1956, "seli": 0xF1957,
    "selo": 0xF1958, "seme": 0xF1959, "sewi": 0xF195A, "sijelo": 0xF195B, "sike": 0xF195C,
    "sin": 0xF195D, "sina": 0xF195E, "sinpin": 0xF195F, "sitelen": 0xF1960, "sona": 0xF1961,
    "soweli": 0xF1962, "su": 0xF19A6, "suli": 0xF1963, "suno": 0xF1964, "supa": 0xF1965,
    "suwi": 0xF1966, "tan": 0xF1967, "taso": 0xF1968, "tawa": 0xF1969, "telo": 0xF196A,
    "tenpo": 0xF196B, "toki": 0xF196C, "tomo": 0xF196D, "tu": 0xF196E, "unpa": 0xF196F,
    "uta": 0xF1970, "utala": 0xF1971, "walo": 0xF1972, "wan": 0xF1973, "waso": 0xF1974,
    "wawa": 0xF1975, "weka": 0xF1976, "wile": 0xF1977, "namako": 0xF1978, "kin": 0xF1979,
    "oko": 0xF197A, "kipisi": 0xF197B, "leko": 0xF197C, "monsuta": 0xF197D, "tonsi": 0xF197E,
    "jasima": 0xF197F, "kijetesantakalu": 0xF1980, "soko": 0xF1981, "meso": 0xF1982,
    "epiku": 0xF1983, "kokosila": 0xF1984, "lanpan": 0xF1985, "n": 0xF1986,
    "misikeke": 0xF1987, "ku": 0xF1988, "pake": 0xF19A0, "apeja": 0xF19A1,
    "majuna": 0xF19A2, "powe": 0xF19A3, "linluwi": 0xF19A4,
    "sewi^": 0xF198C, "ni>": 0xF198B, "ni^": 0xF198A, "ni<": 0xF1989,
    "·": 0xF199C, ":": 0xF199D, ",": 0xF199E, "ota": 0xF199C, "kolon": 0xF199D,
    "koma": 0xF199E, ".": 0xF199C
  };

  // Exact, case-insensitive input aliases for standard alternative glyph names.
  // These are input-only aliases; reverse codepoint-to-word output remains canonical
  // (ni, ni>, ni^, ni<, sewi, sewi^).
  const _NP_TP_WORD_INPUT_ALIASES = Object.freeze({
    "ni01": "ni",
    "ni02": "ni>",
    "ni03": "ni^",
    "ni04": "ni<",
    "sewi01": "sewi",
    "sewi02": "sewi^"
  });

  function _npResolveTpWordInputKey(raw) {
    const key = String(raw ?? "").trim().toLowerCase();
    return _NP_TP_WORD_INPUT_ALIASES[key] ?? key;
  }

  const _NP_NANPA_LINJA_N_WORD_TO_CP = {
    "ala":   0xF1902,
    "ike":   0xF190D,
    "uta":   0xF1970,

    "nanpa": 0xF193D,
    "nasa":  0xF193E,
    "nasin": 0xF193F,
    "nena":  0xF1940,
    "ni":    0xF1941,
    "nimi":  0xF1942,
    "noka":  0xF1943,
    "suno":  0xF1964,
    "tenpo": 0xF196B,
    "toki":  0xF196C,
    "sike": 0xF195C, "ilo": 0xF190E, "meso": 0xF1982, "lili": 0xF1928,
    "ma":    0xF1930,
    "lon":   0xF192C,
    "kiwen": 0xF191B,
    "esun":  0xF190B,
    "en":    0xF190A,
    "e":     0xF1909,
    "o":     0xF1944,
    "ona":   0xF1946,
    "ota":   0xF199C,
    "open":  0xF1947,
    "kulupu":0xF191F,
    "kipisi":0xF197B,
    "kasi":  0xF1917,
    "kala":  0xF1914,
    "kin":   0xF1979,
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
    "kolon": 0xF199D,
    ":":     0xF199D
  };

  const _NP_CP_NANPA = _NP_NANPA_LINJA_N_WORD_TO_CP["nanpa"];
  const _NP_CP_MA    = _NP_NANPA_LINJA_N_WORD_TO_CP["ma"];
  const _NP_CP_LON   = _NP_NANPA_LINJA_N_WORD_TO_CP["lon"];
  const _NP_CP_KIWEN = _NP_NANPA_LINJA_N_WORD_TO_CP["kiwen"];
  const _NP_CP_COLON = _NP_NANPA_LINJA_N_WORD_TO_CP[":"];
  const _NP_CP_NENA  = _NP_NANPA_LINJA_N_WORD_TO_CP["nena"];
  const _NP_CP_NASIN = _NP_NANPA_LINJA_N_WORD_TO_CP["nasin"];
  const _NP_CP_EN    = _NP_NANPA_LINJA_N_WORD_TO_CP["en"];
  const _NP_CP_E     = _NP_NANPA_LINJA_N_WORD_TO_CP["e"];

  const _NP_UNIFORM_TO_NENA = new Set([
    _NP_NANPA_LINJA_N_WORD_TO_CP["nasa"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["nasin"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["ni"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["nimi"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["noka"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["nena"]
  ]);

  const _NP_UNIFORM_TO_EN = new Set([
    _NP_NANPA_LINJA_N_WORD_TO_CP["e"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["en"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["esun"]
  ]);

  const _NP_NUMERIC_CARTOUCHE_START_CPS = new Set([
    _NP_NANPA_LINJA_N_WORD_TO_CP["nanpa"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["nasa"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["noka"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["tenpo"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["suno"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["toki"],
    ...["sike", "mun", "ilo", "meso", "lili"].map(h => _NP_NANPA_LINJA_N_WORD_TO_CP[h]),
    _NP_NANPA_LINJA_N_WORD_TO_CP["ma"],
    _NP_NANPA_LINJA_N_WORD_TO_CP["lon"]
  ]);

  const _NP_STRICT_DIGIT_TOKENS = new Set(["NI","WE","TE","SE","NA","LE","NU","ME","PE","JE"]);
  const _NP_RELAXED_DIGIT_TOKENS = new Set(["WA","TU","LU","MU","PI","JO"]);
  const _NP_DIGIT_TOKENS = new Set([..._NP_STRICT_DIGIT_TOKENS, ..._NP_RELAXED_DIGIT_TOKENS]);
  const _NP_TOKEN_PREFIXES = ["KEKEKE","KEKE","KO","KE","NONONO","NONO","NOKO","OK","NE","NS","NO"];

  const _NP_RELAXED_TOKEN_TO_STRICT_TOKEN = Object.freeze({
    "WA": "WE",
    "TU": "TE",
    "LU": "LE",
    "MU": "ME",
    "PI": "PE",
    "JO": "JE"
  });

  function _npCanonicalizeScientificCaps(caps) {
    return String(caps ?? "")
      .trim()
      .toUpperCase()
      .replace(/NEKO(?:WE|WA)NINEKO/g, "NEKO");
  }

  function _npCanonicalizeScientificTokens(inputTokens) {
    const tokens = Array.from(inputTokens ?? []);
    const out = [];

    for (let i = 0; i < tokens.length; ) {
      const isLegacyMarker =
        i + 5 < tokens.length &&
        tokens[i] === "NE" &&
        tokens[i + 1] === "KO" &&
        (tokens[i + 2] === "WE" || tokens[i + 2] === "WA") &&
        tokens[i + 3] === "NI" &&
        tokens[i + 4] === "NE" &&
        tokens[i + 5] === "KO";

      if (isLegacyMarker) {
        out.push("NE", "KO");
        i += 6;
        continue;
      }

      out.push(tokens[i]);
      i += 1;
    }

    return out;
  }

  function _npFindScientificMarker(tokens, startIndex = 1, endIndex = null) {
    const a = Array.from(tokens ?? []);
    const end = endIndex == null ? a.length : Math.min(a.length, Number(endIndex));
    for (let i = Math.max(0, Number(startIndex) || 0); i + 1 < end; i++) {
      if (a[i] === "NE" && a[i + 1] === "KO") return { index: i, length: 2 };
    }
    return null;
  }

  const _NP_RELAXED_TOKEN_TO_RENDER_WORDS = Object.freeze({
    "WE": ["wan", "ala"], "WA": ["wan", "ala"],
    "TE": ["tu", "uta"], "TU": ["tu", "uta"],
    "LE": ["luka", "uta"], "LU": ["luka", "uta"],
    "ME": ["mun", "uta"], "MU": ["mun", "uta"],
    "PE": ["pipi", "ike"], "PI": ["pipi", "ike"],
    "JE": ["jo", "open"], "JO": ["jo", "open"]
  });

  const _NP_STRICT_TO_RELAXED_OUTPUT_TOKEN = Object.freeze({
    "WE": "WA",
    "TE": "TU",
    "LE": "LU",
    "ME": "MU",
    "PE": "PI",
    "JE": "JO"
  });

  const _NP_TOKEN_TO_NUMBER_CODE_LETTER = Object.freeze({
    "NI": "I",
    "WE": "W", "WA": "W",
    "TE": "T", "TU": "T",
    "SE": "S",
    "NA": "A",
    "LE": "L", "LU": "L",
    "NU": "U",
    "ME": "M", "MU": "M",
    "PE": "P", "PI": "P",
    "JE": "J", "JO": "J"
  });

  function _npRelaxedParsingFromOpts(opts = {}) {
    if (opts.relaxedNanpaLinjanParsing == null) return true;
    return !!opts.relaxedNanpaLinjanParsing;
  }

  function _npRelaxedRenderingFromOpts(opts = {}) {
    if (opts.relaxedNanpaLinjanRendering == null) return true;
    return !!opts.relaxedNanpaLinjanRendering;
  }

  function _npCapsForOutputRendering(caps, opts = {}) {
    const canonical = _npCanonicalizeScientificCaps(caps);
    if (!_npRelaxedRenderingFromOpts(opts)) return canonical;
    const tokens = _npTokenizeNanpaCaps(canonical, {
      ...opts,
      relaxedNanpaLinjanParsing: true
    });
    return tokens.map(token => _NP_STRICT_TO_RELAXED_OUTPUT_TOKEN[token] || token).join("");
  }

  function _npNanpaColonRenderingFromOpts(opts = {}) {
    if (opts.nanpaColonRendering == null) return true;
    return opts.nanpaColonRendering === true;
  }

  function _npNumericCartoucheStartGlyphFromOpts(opts = {}) {
    return normalizeNumericCartoucheStartGlyph(opts.numericCartoucheStartGlyph);
  }

  function _npNanpaColonParsingFromOpts(opts = {}) {
    return opts.nanpaColonParsing === true || _npNanpaColonRenderingFromOpts(opts);
  }

  function _npAbbreviateNumericCartouchesFromOpts(opts = {}) {
    const hasExplicitValue =
      opts.abbreviateNumericCartouches != null ||
      opts.numericCartoucheAbbreviation != null ||
      opts.abbreviatedNumericCartouches != null;
    if (!hasExplicitValue) return true;
    return opts.abbreviateNumericCartouches === true ||
      opts.numericCartoucheAbbreviation === true ||
      opts.abbreviatedNumericCartouches === true;
  }

  function _npDigitTokensAcceptedByParser(opts = {}) {
    return _npRelaxedParsingFromOpts(opts) ? _NP_DIGIT_TOKENS : _NP_STRICT_DIGIT_TOKENS;
  }

  const _NP_NUMBER_CODE_LETTER_TO_PAIR = {
    "I":"NI","W":"WE","T":"TE","S":"SE","A":"NA",
    "L":"LE","U":"NU","M":"ME","P":"PE","J":"JE"
  };

  const _NP_TOKEN_TO_DIGIT_WORD = {
    "NI":"ijo","WE":"wan","WA":"wan","TE":"tu","TU":"tu","SE":"seli","NA":"awen",
    "LE":"luka","LU":"luka","NU":"utala","ME":"mun","MU":"mun","PE":"pipi","PI":"pipi","JE":"jo","JO":"jo"
  };

  const _NP_WORD_FOR_NEGATIVE_SIGN = "ona";

  const _NP_VULGAR_FRACTIONS = new Map([
    ["¼", [1, 4]], ["½", [1, 2]], ["¾", [3, 4]],
    ["⅐", [1, 7]], ["⅑", [1, 9]], ["⅒", [1, 10]],
    ["⅓", [1, 3]], ["⅔", [2, 3]],
    ["⅕", [1, 5]], ["⅖", [2, 5]], ["⅗", [3, 5]], ["⅘", [4, 5]],
    ["⅙", [1, 6]], ["⅚", [5, 6]],
    ["⅛", [1, 8]], ["⅜", [3, 8]], ["⅝", [5, 8]], ["⅞", [7, 8]],
    ["↉", [0, 3]],
  ]);

  const _NP_STRICT_DEC_DIGIT_TO_TOKEN = {
    "0": "NI", "1": "WE", "2": "TE", "3": "SE", "4": "NA",
    "5": "LE", "6": "NU", "7": "ME", "8": "PE", "9": "JE",
  };

  const _NP_RELAXED_DEC_DIGIT_TO_TOKEN = {
    "0": "NI", "1": "WA", "2": "TU", "3": "SE", "4": "NA",
    "5": "LU", "6": "NU", "7": "MU", "8": "PI", "9": "JO",
  };

  function _npDecimalDigitToNanpaToken(ch, opts = {}) {
    const map = _npRelaxedParsingFromOpts(opts)
      ? _NP_RELAXED_DEC_DIGIT_TO_TOKEN
      : _NP_STRICT_DEC_DIGIT_TO_TOKEN;
    return map[String(ch)];
  }

  function _npNormalizeTpWord(raw) {
    return String(raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
  }

  function _npUniformizeNanpaLinjanCartoucheCps(cps) {
    const a = Array.from(cps ?? []);
    if (a.length === 0) return a;

    const hasExplicitPositiveOpening =
      a.length >= 4 &&
      _NP_NUMERIC_CARTOUCHE_START_CPS.has(a[0]) &&
      a[1] === _NP_CP_E &&
      a[2] === _NP_CP_NENA &&
      a[3] === _NP_CP_EN;

    for (let i = 0; i < a.length; i++) {
      const cp = a[i];
      if (i === 0 && _NP_NUMERIC_CARTOUCHE_START_CPS.has(cp)) continue;
      if (cp === _NP_CP_NANPA) {
        if (i !== 0 && i !== a.length - 1) a[i] = _NP_CP_NENA;
        continue;
      }
      if (_NP_UNIFORM_TO_NENA.has(cp)) { a[i] = _NP_CP_NENA; continue; }
      if (_NP_UNIFORM_TO_EN.has(cp)) {
        a[i] = (hasExplicitPositiveOpening && i === 3) ? _NP_CP_EN : _NP_CP_E;
        continue;
      }
    }
    return a;
  }

  function _npNanpaCapsHasAtLeastOneDigitToken(tokens) {
    for (const t of (tokens ?? [])) {
      if (_NP_DIGIT_TOKENS.has(t)) return true;
    }
    return false;
  }

  function _npTokenizeNanpaCaps(caps, opts = {}) {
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
      for (const pref of _NP_TOKEN_PREFIXES) {
        if (s.startsWith(pref, i)) { matched = pref; break; }
      }
      if (matched != null) { tokens.push(matched); i += matched.length; continue; }

      if (i + 2 <= end - 1) {
        const two = s.slice(i, i + 2);
        if (_npDigitTokensAcceptedByParser(opts).has(two)) { tokens.push(two); i += 2; continue; }
      }

      throw new Error(`Invalid tokenization at position ${i} in caps string "${caps}"`);
    }

    tokens.push("N");
    return tokens;
  }

  function _npNanpaColonProperNameToCaps(raw, opts = {}) {
    if (!_npNanpaColonParsingFromOpts(opts)) return null;
    const source = String(raw ?? "").trim();
    if (!source) return null;

    let remainder = "";
    const attached = /^Nanpa([a-z]+)((?:[ \t]+[A-Z][a-z]*)*)$/.exec(source);
    if (attached) {
      const laterWords = attached[2].trim().split(/[ \t]+/).filter(Boolean);
      remainder = attached[1] + laterWords.join("");
    } else if (/^Nanpa(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) {
      remainder = source.split(/[ \t]+/).slice(1).join("");
    } else return null;

    if (!remainder || !/[nN]$/.test(remainder)) return null;
    let core = remainder.slice(0, -1);
    if (core.length < 2 || (core.length % 2) !== 0) return null;

    let hasPercent = false;
    if (/noke$/i.test(core)) {
      hasPercent = true;
      core = core.slice(0, -4);
      if (core.length < 2 || (core.length % 2) !== 0) return null;
    }

    let bodyCaps = core.toUpperCase();
    if (bodyCaps.startsWith("NE")) bodyCaps = "NS" + bodyCaps.slice(2);
    const caps = "NE" + bodyCaps + (hasPercent ? "OKN" : "N");
    try {
      const tokens = _npTokenizeNanpaCaps(caps, opts);
      return _npNanpaCapsHasAtLeastOneDigitToken(tokens) ? caps : null;
    } catch { return null; }
  }

  // A Unix-seconds timestamp is an arbitrary-precision *decimal numeric*
  // expression.  Keep fractional digits contiguous; do not introduce the
  // ordinary three-digit fractional Ene spacers.  Ingesting a spelling with
  // existing spacers is allowed, but its canonical rendering omits them.
  function _npIsPlainSignedDecimalCaps(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(caps, opts); } catch { return false; }
    if (tokens.length < 3 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return false;
    let i = 1, end = tokens.length - 1;
    if (tokens[i] === "NO" || tokens[i] === "NS") i++;
    let integerDigits = 0;
    while (i < end && _NP_DIGIT_TOKENS.has(tokens[i])) { integerDigits++; i++; }
    if (!integerDigits) return false;
    if (i === end) return true;
    if (tokens[i] !== "NO" || tokens[i + 1] !== "NE") return false;
    i += 2;
    let fractionDigits = 0;
    while (i < end) {
      if (tokens[i] === "NE" && tokens[i + 1] === "NE") { i += 2; continue; }
      if (!_NP_DIGIT_TOKENS.has(tokens[i])) return false;
      fractionDigits++; i++;
    }
    return fractionDigits > 0;
  }

  function _npWithoutSitelenFractionEne(caps, opts = {}) {
    if (!_npIsPlainSignedDecimalCaps(caps, opts)) return null;
    const tokens = _npTokenizeNanpaCaps(caps, opts);
    let fractional = false;
    const result = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] === "NO" && tokens[i + 1] === "NE" && !fractional) {
        fractional = true;
        result.push("NO", "NE");
        i++;
        continue;
      }
      if (fractional && tokens[i] === "NE" && tokens[i + 1] === "NE") { i++; continue; }
      result.push(tokens[i]);
    }
    return result.join("");
  }

  // Ilo HH:MM is a *time*-typed UTC-offset component. The optional explicit
  // sign is preserved, including +00:00 and -00:00. Clock/date parsers for
  // existing Tenpo and Suno expressions remain untouched.
  function _npDecodeIloOffsetCaps(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(caps, opts); } catch { return null; }
    if (tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;
    const end = tokens.length - 1;
    let i = 1, sign = "";
    if (tokens[i] === "NO") { sign = "-"; i++; }
    else if (tokens[i] === "NS") { sign = "+"; i++; }
    const hours = [];
    while (i < end && _NP_DIGIT_TOKENS.has(tokens[i])) hours.push(_NP_TOKEN_TO_DIGIT_CHAR[tokens[i++]]);
    if (tokens[i] !== "NE" || tokens[i + 1] !== "KE") return null;
    i += 2;
    const minutes = [];
    while (i < end && _NP_DIGIT_TOKENS.has(tokens[i])) minutes.push(_NP_TOKEN_TO_DIGIT_CHAR[tokens[i++]]);
    if (i !== end || hours.length !== 2 || minutes.length !== 2) return null;
    const hh = hours.join(""), mm = minutes.join("");
    if (Number(hh) > 23 || Number(mm) > 59) return null;
    return { sign, hours: hh, minutes: mm, displayValue: `${sign}${hh}:${mm}` };
  }

  function _npIloOffsetStringToCaps(value, opts = {}) {
    const s = String(value ?? "").trim();
    const m = /^([+-]?)(\d{2}):([0-5]\d)$/.exec(s);
    if (!m || Number(m[2]) > 23) return null;
    const caps = "NE" + (m[1] === "+" ? "NS" : (m[1] === "-" ? "NO" : "")) +
      _npEncodeDigitsOnly(m[2], opts) + "NEKE" + _npEncodeDigitsOnly(m[3], opts) + "N";
    return _npDecodeIloOffsetCaps(caps, opts) ? caps : null;
  }

  function _npTypedNumericProperNameToInfo(raw, opts = {}) {
    if (!_npNanpaColonParsingFromOpts(opts)) return null;
    const source = String(raw ?? "").trim();
    if (!source || !/^(?:Toki|Sike|Mun|Ilo|Meso|Lili|Sitelen)(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) return null;
    const temporalHead = source.split(/[ \t]+/)[0].toLowerCase();
    if (temporalHead !== "toki" && opts.enableTemporalNumericHeads === false) return null;

    const words = source.split(/[ \t]+/).filter(Boolean);
    const nanpaEquivalent = `Nanpa ${words.slice(1).join(" ")}`;
    const caps = _npNanpaColonProperNameToCaps(nanpaEquivalent, opts);
    if (!caps) return null;
    if (temporalHead === "sitelen") {
      const canonical = _npWithoutSitelenFractionEne(caps, opts);
      return canonical ? { caps: canonical, head: "sitelen", semanticStartGlyph: "sitelen" } : null;
    }
    if (temporalHead === "ilo") {
      const offset = _npDecodeIloOffsetCaps(caps, opts);
      if (offset) return { caps, head: "ilo", semanticStartGlyph: "ilo", semanticKind: "time", iloOffset: offset };
    }
    if (temporalHead !== "toki" && (_npNanpaCapsIsValidDate(caps, opts) || _npNanpaCapsIsValidTime(caps, opts))) return null;
    return { caps, head: temporalHead, semanticStartGlyph: temporalHead };
  }

  function _npNanpaCapsIsDayOfMonthNumber(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(caps, opts); }
    catch { return false; }
    if (!tokens || tokens.length < 3 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return false;
    const body = tokens.slice(1, -1);
    if (!body.length || !body.every(token => _NP_DIGIT_TOKENS.has(token))) return false;
    const digits = body.map(token => _NP_TOKEN_TO_DIGIT_CHAR[token]).join("");
    if (!/^\d+$/.test(digits)) return false;
    const value = Number(digits);
    return Number.isInteger(value) && value >= 1 && value <= 31;
  }

  function _npTypedDateTimeProperNameToInfo(raw, opts = {}) {
    if (!_npNanpaColonParsingFromOpts(opts)) return null;
    const source = String(raw ?? "").trim();
    if (!source || !/^(?:Tenpo|Suno)(?:[ \t]+[A-Z][a-z]*)+$/.test(source)) return null;

    const words = source.split(/[ \t]+/).filter(Boolean);
    const head = words[0];
    const nanpaEquivalent = `Nanpa ${words.slice(1).join(" ")}`;
    const caps = _npNanpaColonProperNameToCaps(nanpaEquivalent, opts);
    if (!caps) return null;

    if (head === "Tenpo") {
      if (!_npNanpaCapsIsValidTime(caps, opts)) return null;
      return { caps, semanticKind: "time", dateKind: null, head: "tenpo" };
    }

    const isFullDate = _npNanpaCapsIsValidDate(caps, opts);
    const isYearlessDate = _npNanpaCapsDecodeYearlessDateStrict(caps, opts) != null;
    if (isFullDate || isYearlessDate) {
      return {
        caps,
        semanticKind: "date",
        dateKind: isYearlessDate && !isFullDate ? "yearless" : "full",
        head: "suno"
      };
    }
    if (_npNanpaCapsIsDayOfMonthNumber(caps, opts)) {
      return {
        caps,
        semanticKind: null,
        dateKind: null,
        head: "suno",
        semanticStartGlyph: "suno"
      };
    }
    return null;
  }

  function _npProperNameToCaps(raw, opts = {}) {
    const source = String(raw ?? "").trim();
    if (!source) return null;

    const typedNumeric = _npTypedNumericProperNameToInfo(source, opts);
    if (typedNumeric?.caps) return typedNumeric.caps;

    const typedDateTime = _npTypedDateTimeProperNameToInfo(source, opts);
    if (typedDateTime?.caps) return typedDateTime.caps;

    const nanpaColonCaps = _npNanpaColonProperNameToCaps(source, opts);
    if (nanpaColonCaps) return nanpaColonCaps;

    if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(source)) return null;

    const words = source.split(/\s+/).filter(Boolean);
    const compact = words.join("");
    if (!compact || !/[nN]$/.test(compact)) return null;

    let core = compact.slice(0, -1);
    if (core.length < 2 || (core.length % 2) !== 0) return null;

    let hasPercent = false;
    if (/noke$/i.test(core)) {
      hasPercent = true;
      core = core.slice(0, -4);
      if (core.length < 2 || (core.length % 2) !== 0) return null;
    }

    let coreCaps = core.toUpperCase();
    if (!coreCaps.startsWith("NE")) return null;
    if (/^nene/i.test(source) && coreCaps.startsWith("NENE")) {
      coreCaps = "NENS" + coreCaps.slice(4);
    }

    const caps = hasPercent ? (coreCaps + "OKN") : (coreCaps + "N");
    try { _npTokenizeNanpaCaps(caps, opts); return caps; }
    catch { return null; }
  }

  function _npIsValidNanpaLinjanProperName(raw, opts = {}) {
    return _npProperNameToCaps(raw, opts) != null;
  }

  const _NP_STRICT_HUNDRED_ININ_SUFFIXES = Object.freeze([
    "weninin", "teninin", "seninin", "naninin", "leninin",
    "nuninin", "meninin", "peninin", "jeninin"
  ]);

  const _NP_RELAXED_HUNDRED_ININ_SUFFIXES = Object.freeze([
    "waninin", "tuninin", "luninin", "muninin", "pininin", "joninin"
  ]);

  function _npMagnitudeKeProperNameFragment(rawCount) {
    const count = Math.max(0, Math.floor(Number(rawCount) || 0));
    if (count < 1) return "";

    // Preserve the established one-, two-, and three-boundary words. For any
    // longer run, use two-boundary words, except that an odd final remainder
    // is kept as one three-boundary word. Only the first word carries the
    // initial e; the final cartouche n is appended by the caller.
    if (count <= 3) return "e" + "ke".repeat(count);

    const groupSizes = [2];
    let remaining = count - 2;
    while (remaining > 3) {
      groupSizes.push(2);
      remaining -= 2;
    }
    groupSizes.push(remaining); // final group is always 2 or 3

    return groupSizes
      .map((size, index) => (index === 0 ? "e" : "") + "ke".repeat(size))
      .join(" ");
  }

  function _npSplitFinalHundredIninWords(rawName, opts = {}) {
    const words = String(rawName ?? "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return "";

    const suffixes = _npRelaxedParsingFromOpts(opts)
      ? _NP_STRICT_HUNDRED_ININ_SUFFIXES.concat(_NP_RELAXED_HUNDRED_ININ_SUFFIXES)
      : _NP_STRICT_HUNDRED_ININ_SUFFIXES;

    const out = [];
    for (const word of words) {
      const lower = word.toLowerCase();
      const shouldSplit = suffixes.some(suffix => lower.endsWith(suffix));

      if (shouldSplit && lower.endsWith("inin") && word.length > 4) {
        const head = word.slice(0, -4);
        const tail = word.slice(-4);
        if (head) {
          out.push(head, tail);
          continue;
        }
      }

      out.push(word);
    }

    return out.join(" ");
  }

  function _npNormalizeNumberCodeInput(raw) {
    return String(raw ?? "").trim().replace(/\s+/g, "");
  }

  function _npTryParseNanpaLinjanNumberCodeToCaps(raw, opts = {}) {
    const s0 = _npNormalizeNumberCodeInput(raw);
    if (!s0) return null;
    if (!s0.toUpperCase().startsWith("#~")) return null;

    let rawBody = s0.slice(2);
    if (!rawBody) throw new Error("Number code '#~' must have content after it.");
    let explicitHead = null;
    const headMatch = /^([a-z]+)~(.+)$/i.exec(rawBody);
    if (headMatch) {
      if (!_npNanpaColonParsingFromOpts(opts)) return null;
      explicitHead = headMatch[1].toLowerCase();
      if (!numericCodeExplicitHeadIsValid(explicitHead, opts.enableTemporalNumericHeads !== false)) return null;
      rawBody = headMatch[2];
    }
    if (rawBody.includes("~")) return null;

    const explicitYearlessDate = rawBody.startsWith("k");
    if (explicitYearlessDate) {
      rawBody = rawBody.slice(1);
      if (!rawBody) throw new Error("Yearless date code '#~k' must be followed by MMkDD content.");
    }

    let hasLeadingPlus = false;
    if (rawBody.startsWith("+")) {
      hasLeadingPlus = true;
      rawBody = rawBody.slice(1);
      if (!rawBody) throw new Error("Leading plus in number code must be followed immediately by a digit code.");
    }

    let body = rawBody.toUpperCase();
    if (!/^[A-Z]+$/.test(body)) throw new Error("Number code may contain only one optional leading '+' followed by letters A–Z.");

    const leadingECount = /^E+/.exec(body)?.[0]?.length || 0;
    if (hasLeadingPlus) {
      if (!_NP_NUMBER_CODE_LETTER_TO_PAIR[body[0]]) {
        throw new Error("Leading plus in number code must be followed immediately by a digit code.");
      }
    } else if (leadingECount === 1) {
      if (!_NP_NUMBER_CODE_LETTER_TO_PAIR[body[1]]) {
        throw new Error("A single leading 'e' positive marker must be followed immediately by a digit code.");
      }
      hasLeadingPlus = true;
      body = body.slice(1);
    } else if (leadingECount > 1 && (leadingECount % 2) === 1) {
      throw new Error("At the start of a number code, 'e' must be either one positive marker before a digit or an even no-value-spacer run.");
    }

    let hasPercent = false;
    if (body.endsWith("OK")) {
      hasPercent = true;
      body = body.slice(0, -2);
      if (!body) throw new Error("Number code '#~' cannot be only 'OK' (no numeric content).");
    }

    const tokens = ["NE"];
    if (hasLeadingPlus) tokens.push("NS");
    let i = 0;

    const legacyScientificMarkerIndex = body.indexOf("KOWIKO");
    const hasLegacyScientificNumberCodeMarker =
      legacyScientificMarkerIndex > 0 &&
      body[legacyScientificMarkerIndex - 1] !== "O" &&
      (legacyScientificMarkerIndex + "KOWIKO".length) < body.length;

    function ensureNEBeforeOperatorRun() {
      if (tokens[tokens.length - 1] !== "NE") tokens.push("NE");
    }

    while (i < body.length) {
      const ch = body[i];

      if (body.startsWith("OKO", i)) {
        tokens.push("NOKO");
        i += 3;
        continue;
      }

      // A consecutive E run is parsed from left to right in pairs. Each EE
      // is one exact NENE no-value spacer. If the run has one E left over,
      // that final E is valid only as the start of EKO, the scientific marker.
      // Examples: EE -> one spacer; EEEE -> two spacers; EEEKO -> spacer + EKO.
      if (ch === "E") {
        let j = i;
        while (j < body.length && body[j] === "E") j++;
        const count = j - i;
        const spacerCount = Math.floor(count / 2);

        for (let spacerIndex = 0; spacerIndex < spacerCount; spacerIndex++) {
          tokens.push("NE", "NE");
        }

        if ((count % 2) === 1) {
          const scientificMarkerIndex = j - 1;
          const hasFollowingKo = body.startsWith("KO", j);
          const hasContentBefore = scientificMarkerIndex > 0;
          const hasContentAfter = (j + 2) < body.length;

          if (!hasFollowingKo || !hasContentBefore || !hasContentAfter) {
            throw new Error("An odd run of 'E' in number code must end with a valid EKO scientific marker.");
          }

          // The unpaired E contributes its own NE, even when a preceding EE
          // spacer already left NE as the previous token.
          tokens.push("NE", "KO");
          i = j + 2;
        } else {
          i = j;
        }
        continue;
      }

      // Backward compatibility for the previous KOWIKO scientific signature.
      // A bare KO elsewhere keeps its older meaning as K + O. For example,
      // #~WIkooS must continue to decode as 10,000/3, not 10^3.
      // #~JokoWIkooS must also stay integer+fraction because KOWIKO is part of OKO.
      if (
        hasLegacyScientificNumberCodeMarker &&
        body.startsWith("KO", i) &&
        (i === legacyScientificMarkerIndex || i === legacyScientificMarkerIndex + 4)
      ) {
        ensureNEBeforeOperatorRun();
        tokens.push("KO");
        i += 2;
        continue;
      }

      if (ch === "O") {
        let j = i;
        while (j < body.length && body[j] === "O") j++;
        const count = j - i;
        if (count < 1 || count > 3) throw new Error("Invalid run of 'O' in number code (max 3).");

        if (count === 1) {
          if (i === 0 || tokens[tokens.length - 1] === "KO") tokens.push("NO");
          else tokens.push("NO","NE");
        } else {
          tokens.push("NO".repeat(count));
        }

        i = j;
        continue;
      }

      if (ch === "K") {
        let j = i;
        while (j < body.length && body[j] === "K") j++;
        const count = j - i;
        if (count < 1) throw new Error("Invalid empty run of 'K' in number code.");

        ensureNEBeforeOperatorRun();
        // K-runs encode repeated base-1000 boundaries. Keep the complete run;
        // tokenization and rendering support any number of consecutive KE pairs.
        tokens.push("KE".repeat(count));
        i = j;
        continue;
      }

      const pair = _NP_NUMBER_CODE_LETTER_TO_PAIR[ch];
      if (!pair) throw new Error(`Invalid letter '${ch}' in number code.`);
      tokens.push(pair);
      i += 1;
    }

    if (hasPercent) tokens.push("OK");
    tokens.push("N");

    const caps = _npCanonicalizeScientificCaps(tokens.join(""));
    _npTokenizeNanpaCaps(caps);
    if (explicitYearlessDate) {
      if (hasLeadingPlus || hasPercent || _npNanpaCapsDecodeYearlessDateStrict(caps) == null) {
        throw new Error("A leading lowercase k in number code must encode exactly one valid yearless date as MMkDD.");
      }
      // Legacy yearless dates keep their implicit Suno head.
        // An explicit prefix may only repeat the same date head.
        if (explicitHead && explicitHead !== "suno") return null;
        return explicitHead
          ? { caps, semanticKind: "date", dateKind: "yearless", head: "suno", semanticStartGlyph: "suno" }
          : { caps, semanticKind: "date", dateKind: "yearless" };
    }
    if (explicitHead) {
      if (explicitHead === "sitelen") {
        const canonical = _npWithoutSitelenFractionEne(caps, opts);
        return canonical ? { caps: canonical, head: explicitHead, semanticStartGlyph: explicitHead } : null;
      }
      if (explicitHead === "ilo" && _npDecodeIloOffsetCaps(caps, opts)) {
        return { caps, head: explicitHead, semanticStartGlyph: explicitHead, semanticKind: "time" };
      }
      if (temporalNumericHeadEnabled(explicitHead) && (_npNanpaCapsIsValidDate(caps, opts) || _npNanpaCapsIsValidTime(caps, opts))) return null;
    }
    return { caps, head: explicitHead, semanticStartGlyph: explicitHead };
  }

  function _npNanpaCapsTokensToTpWords(tokens, { mode = "traditional", relaxedRendering = false, nanpaColonRendering = false, semanticKind = null, semanticStartGlyph = null, numericCartoucheStartGlyph = null } = {}) {
    if (!tokens || tokens.length === 0) return [];

    const uniform = (mode === "uniform");
    const out = [];

    const E_WORD = uniform ? "e" : "esun";
    const E_WORD_FOR_NE_AFTER_START = "e";
    const N_WORD = uniform ? "nena" : "nasa";

    const N_WORD_DECIMAL_POINT = uniform ? "nena" : "ni";
    const N_END_WORD = "nanpa";
    const EXPLICIT_SEMANTIC_HEAD_WORD =
        numericCodeExplicitHeadIsValid(semanticStartGlyph)
          ? semanticStartGlyph : normalizeNumericCartoucheStartGlyph(semanticStartGlyph);
    const SEMANTIC_DEFAULT_HEAD_WORD = nanpaColonRendering
      ? (semanticKind === "date" ? "suno" : (semanticKind === "time" ? "tenpo" : "nanpa"))
      : "nanpa";
    const NUMERIC_START_WORD = resolveNumericCartoucheStartGlyph(
      numericCartoucheStartGlyph,
      EXPLICIT_SEMANTIC_HEAD_WORD || SEMANTIC_DEFAULT_HEAD_WORD
    );

    let afterStartingNe = false;
    let afterScientificMarker = false;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];

      if (t === "NE") {
        const nxt = (i + 1 < tokens.length) ? tokens[i + 1] : null;
        if (nxt === "KO") {
          if (out.length === 0) {
            if (nanpaColonRendering) out.push(NUMERIC_START_WORD, ":", "kala", "open");
            else out.push(NUMERIC_START_WORD, E_WORD, "kala", "open");
          } else out.push(N_WORD, E_WORD_FOR_NE_AFTER_START, "kala", "open");
          afterStartingNe = false;
          afterScientificMarker = true;
          i += 1;
          continue;
        }

        afterScientificMarker = false;
        if (out.length === 0) {
          if (nanpaColonRendering) out.push(NUMERIC_START_WORD, ":");
          else out.push(NUMERIC_START_WORD, E_WORD);
          afterStartingNe = true;
        } else {
          out.push(N_WORD, E_WORD_FOR_NE_AFTER_START);
          afterStartingNe = false;
        }
        continue;
      }

      if (t === "NS") {
        out.push("nena", "en");
        afterStartingNe = false;
        afterScientificMarker = false;
        continue;
      }

      if (_NP_DIGIT_TOKENS.has(t)) {
        afterStartingNe = false;
        afterScientificMarker = false;

        if (relaxedRendering && _NP_RELAXED_TOKEN_TO_RENDER_WORDS[t]) {
          out.push(..._NP_RELAXED_TOKEN_TO_RENDER_WORDS[t]);
          continue;
        }

        const strictToken = _NP_RELAXED_TOKEN_TO_STRICT_TOKEN[t] || t;
        const digitWord = _NP_TOKEN_TO_DIGIT_WORD[strictToken];
        if (strictToken === "NI" || strictToken === "NA" || strictToken === "NU") out.push(N_WORD, digitWord);
        else out.push(digitWord, E_WORD);
        continue;
      }

      if (t === "NO") {
        if (afterStartingNe || afterScientificMarker) {
          out.push(N_WORD, _NP_WORD_FOR_NEGATIVE_SIGN);
          afterStartingNe = false;
          afterScientificMarker = false;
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

      if (t === "NOKO") {
        out.push("nena","open","kin","open");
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

  function _npReplaceTimeSeparatorsTpWords(tpWords, mode) {
    const join = "e";
    const nWord = (mode === "uniform") ? "nena" : "nasa";
    const pattern = [nWord, join, "kulupu", join];

    const out = [];
    for (let i = 0; i < tpWords.length; ) {
      const isMatch =
        i + pattern.length <= tpWords.length &&
        pattern.every((w, k) => tpWords[i + k] === w);

      if (isMatch) {
        out.push(nWord, join, "kasi", join);
        i += pattern.length;
      } else {
        out.push(tpWords[i]);
        i += 1;
      }
    }
    return out;
  }

  function _npNanpaCapsToNanpaLinjanCodepoints(caps, { mode = "traditional", isTime = false, relaxedParsing = false, relaxedRendering = false, nanpaColonRendering = false, semanticKind = null, semanticStartGlyph = null, numericCartoucheStartGlyph = null } = {}) {
    let canonicalCaps = _npCanonicalizeScientificCaps(caps);
    if (isTime && _npNanpaCapsIsValidTime(canonicalCaps, { relaxedNanpaLinjanParsing: relaxedParsing })) {
      canonicalCaps = _npNormalizeTimeNegativeZeroCaps(canonicalCaps, { relaxedNanpaLinjanParsing: relaxedParsing });
    }
    const tokens = _npTokenizeNanpaCaps(canonicalCaps, { relaxedNanpaLinjanParsing: relaxedParsing });
    if (!_npNanpaCapsHasAtLeastOneDigitToken(tokens)) return null;

    let hasPercent = false;
    const tokensNoOk = [];
    for (const t of tokens) {
      if (t === "OK") { hasPercent = true; continue; }
      tokensNoOk.push(t);
    }

    const tpWords = _npNanpaCapsTokensToTpWords(tokensNoOk, { mode, relaxedRendering, nanpaColonRendering, semanticKind, semanticStartGlyph, numericCartoucheStartGlyph });
    const tpWordsFinal = isTime ? _npReplaceTimeSeparatorsTpWords(tpWords, mode) : tpWords;

    const cps = [];
    for (const w of tpWordsFinal) {
      const cp = _NP_NANPA_LINJA_N_WORD_TO_CP[w];
      if (cp == null) return null;
      cps.push(cp);
    }

    const out = (mode === "uniform") ? _npUniformizeNanpaLinjanCartoucheCps(cps) : cps;

    if (hasPercent) {
      const suffixWords = (mode === "uniform")
        ? ["nena", "open", "kipisi", "e"]
        : ["noka", "open", "kipisi", "e"];

      const suffixCps = [];
      for (const w of suffixWords) {
        const cp = _NP_NANPA_LINJA_N_WORD_TO_CP[w];
        if (cp == null) return null;
        suffixCps.push(cp);
      }

      const lastNanpaIdx = out.lastIndexOf(_NP_CP_NANPA);
      if (lastNanpaIdx >= 0) out.splice(lastNanpaIdx, 0, ...suffixCps);
      else out.push(...suffixCps);
    }

    return out;
  }

  function _npTryDecodeNanpaLinjanIdentifierToCodepoints(rawText, { mode = "traditional", relaxedParsing = false, relaxedRendering = false, nanpaColonParsing = false, nanpaColonRendering = false, numericCartoucheStartGlyph = null } = {}) {
    const s = String(rawText ?? "").trim();
    if (!s) return null;

    try {
      const parsed = _npTryParseNanpaLinjanNumberCodeToCaps(s);
      if (parsed?.caps) {
        const semanticKind = parsed.head === "sitelen" ? null :
            (parsed.semanticKind || (_npNanpaCapsIsValidDate(parsed.caps) ? "date" : (_npNanpaCapsIsValidTime(parsed.caps) ? "time" : null)));
        const isTime = semanticKind === "date" || semanticKind === "time";
        return _npNanpaCapsToNanpaLinjanCodepoints(parsed.caps, {
          mode,
          isTime,
          relaxedParsing,
          relaxedRendering,
          nanpaColonRendering,
          semanticKind,
          semanticStartGlyph: parsed.semanticStartGlyph || null,
          numericCartoucheStartGlyph
        });
      }
    } catch {
      return null;
    }

    const properOpts = { relaxedNanpaLinjanParsing: relaxedParsing, nanpaColonParsing, nanpaColonRendering };
    const typedNumeric = _npTypedNumericProperNameToInfo(s, properOpts);
    if (typedNumeric?.caps) {
      const semanticKind = typedNumeric.head === "sitelen" ? null :
          (typedNumeric.semanticKind || (_npNanpaCapsIsValidDate(typedNumeric.caps, properOpts) ? "date" : (_npNanpaCapsIsValidTime(typedNumeric.caps, properOpts) ? "time" : null)));
      const isTime = semanticKind === "date" || semanticKind === "time";
      return _npNanpaCapsToNanpaLinjanCodepoints(typedNumeric.caps, {
        mode,
        isTime,
        relaxedParsing,
        relaxedRendering,
        nanpaColonRendering,
        semanticKind,
        semanticStartGlyph: typedNumeric.semanticStartGlyph,
        numericCartoucheStartGlyph
      });
    }

    const typedDateTime = _npTypedDateTimeProperNameToInfo(s, properOpts);
    if (typedDateTime?.caps) {
      const isTimeLike = typedDateTime.semanticKind === "date" || typedDateTime.semanticKind === "time";
      const typedCps = _npNanpaCapsToNanpaLinjanCodepoints(typedDateTime.caps, {
        mode,
        isTime: isTimeLike,
        relaxedParsing,
        relaxedRendering,
        nanpaColonRendering,
        semanticKind: typedDateTime.semanticKind,
        semanticStartGlyph: typedDateTime.semanticStartGlyph || null
      });
      if (!typedCps?.length) return null;
      if (nanpaColonRendering && typedCps[0] === _NP_CP_NANPA) {
        typedCps[0] = _NP_WORD_TO_UCSUR_CP[typedDateTime.head];
      }
      return typedCps;
    }

    if (!_npIsValidNanpaLinjanProperName(s, properOpts)) return null;

    const caps = _npProperNameToCaps(s, properOpts);
    if (!caps) return null;

    const isTime = _npNanpaCapsIsValidTimeOrDate(caps, { relaxedNanpaLinjanParsing: relaxedParsing });
    return _npNanpaCapsToNanpaLinjanCodepoints(caps, { mode, isTime, relaxedParsing, relaxedRendering, nanpaColonRendering, numericCartoucheStartGlyph });
  }

  function _npNormalizeVulgarFractionInput(raw) {
    if (raw == null) return "";
    let s = String(raw).trim();
    if (!s) return s;

    s = s.replace(/\u2044/g, "/");

    let found = null;
    for (const ch of s) {
      if (_NP_VULGAR_FRACTIONS.has(ch)) { found = ch; break; }
    }
    if (!found) return s;

    const lastChar = s.slice(-1);
    if (!_NP_VULGAR_FRACTIONS.has(lastChar)) {
      throw new Error("Vulgar fraction characters must appear at the end (e.g., 9¾ or ¾).");
    }

    if (s.slice(1).includes("-") || s.slice(1).includes("+")) {
      throw new Error("A sign is allowed only once, at the start.");
    }

    const [num, den] = _NP_VULGAR_FRACTIONS.get(lastChar);
    const prefixRaw = s.slice(0, -1).trim();

    if (!prefixRaw) return `${num}/${den}`;

    const sign = prefixRaw.startsWith("-") ? "-" : (prefixRaw.startsWith("+") ? "+" : "");
    const prefix = sign ? prefixRaw.slice(1).trim() : prefixRaw;

    if (!prefix) return `${sign}${num}/${den}`;
    return `${sign}${prefix}+${num}/${den}`;
  }

  function _npLooksLikeNanpaCaps(s) {
    if (!s) return false;
    const t = String(s).trim();
    if (!t) return false;
    if (!/^[A-Za-z]+[Nn]$/.test(t)) return false;
    return t.slice(0, 2).toUpperCase() === "NE";
  }

  function _npGroupFractionDigitsOnly(s, decimalChar=".", groupSize=3, sepChar="_") {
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

  function _npNormalizeLooseSeparators(raw) {
    if (raw == null) return "";
    let s = String(raw);
    s = s.replace(/[−‒–—]/g, "-");

    const isNeg = s.startsWith("-");
    const head = isNeg ? "-" : "";
    const rest = isNeg ? s.slice(1) : s;

    let r = rest;
    r = r.replace(/-+/g, "-");

    return (head + r).trim();
  }

  function _npNormalizeDateTimeInput(raw) {
    let s = String(raw ?? "").trim();
    // Whitespace is a hard boundary for digit-based numeric input.
    // Leave internal whitespace untouched so the date grammar rejects it.
    s = s.replace(/[\u2010\u2011\u2012\u2013\u2014\u2212\uFE63\uFF0D]/g, "-");
    s = s.replace(/[\u2044\u2215\uFF0F]/g, "/");
    s = s.replace(/[\uFF1A]/g, ":");
    return s;
  }

  function _npTryParseTimeParts(raw) {
    const s = String(raw ?? "").trim();
    if (!s || /\s/.test(s)) return null;

    const fields = s.split(":");
    if (fields.length < 2 || fields.length > 4) return null;

    const firstMatch = fields[0].match(/^([+-]?)(\d+)$/);
    if (!firstMatch) return null;

    const sign = firstMatch[1];
    const firstDigits = firstMatch[2];

    function isClockPair(value) {
      return /^[0-5]\d$/.test(String(value ?? ""));
    }

    function parseSeconds(value) {
      const m = String(value ?? "").match(/^([0-5]\d)(?:\.(\d+))?$/);
      if (!m) return null;
      return { ssStr: m[1], fractionStr: m[2] ?? null };
    }

    function hasAnyNonZeroDigit(...values) {
      return /[1-9]/.test(values.filter(v => v != null).join(""));
    }

    if (fields.length === 2) {
      if (sign) return null;
      if (!/^\d{1,2}$/.test(firstDigits) || !isClockPair(fields[1])) return null;
      const hh = parseInt(firstDigits, 10);
      if (!Number.isFinite(hh) || hh < 0 || hh > 59) return null;
      return {
        hasDays: false,
        negative: false,
        dayStr: null,
        hhStr: firstDigits,
        mmStr: fields[1],
        ssStr: null,
        fractionStr: null,
      };
    }

    if (fields.length === 3) {
      const finalSeconds = parseSeconds(fields[2]);
      if (finalSeconds?.fractionStr != null) {
        if (sign) return null;
        if (!/^\d{1,2}$/.test(firstDigits) || !isClockPair(fields[1])) return null;
        const hh = parseInt(firstDigits, 10);
        if (!Number.isFinite(hh) || hh < 0 || hh > 59) return null;
        return {
          hasDays: false,
          negative: false,
          dayStr: null,
          hhStr: firstDigits,
          mmStr: fields[1],
          ssStr: finalSeconds.ssStr,
          fractionStr: finalSeconds.fractionStr,
        };
      }

      if (!isClockPair(fields[1]) || !isClockPair(fields[2])) return null;
      const negative = sign === "-" && hasAnyNonZeroDigit(firstDigits, fields[1], fields[2]);
      return {
        hasDays: true,
        negative,
        dayStr: firstDigits,
        hhStr: fields[1],
        mmStr: fields[2],
        ssStr: null,
        fractionStr: null,
      };
    }

    if (!isClockPair(fields[1]) || !isClockPair(fields[2])) return null;
    const seconds = parseSeconds(fields[3]);
    if (!seconds) return null;

    const negative = sign === "-" && hasAnyNonZeroDigit(
      firstDigits,
      fields[1],
      fields[2],
      seconds.ssStr,
      seconds.fractionStr
    );

    return {
      hasDays: true,
      negative,
      dayStr: firstDigits,
      hhStr: fields[1],
      mmStr: fields[2],
      ssStr: seconds.ssStr,
      fractionStr: seconds.fractionStr,
    };
  }

  function _npEncodeDigitsOnly(digits, opts = {}) {
    const s = String(digits ?? "");
    if (!/^\d+$/.test(s)) throw new Error(`Expected only digits, got "${digits}"`);
    let out = "";
    for (const ch of s) {
      const tok = _npDecimalDigitToNanpaToken(ch, opts);
      if (!tok) throw new Error(`Unsupported digit "${ch}"`);
      out += tok;
    }
    return out;
  }

  function _npIsValidYearlessMonthDay(mmStr, ddStr) {
    if (!/^\d{2}$/.test(String(mmStr ?? "")) || !/^\d{2}$/.test(String(ddStr ?? ""))) return false;
    const mm = parseInt(mmStr, 10);
    const dd = parseInt(ddStr, 10);
    const maxDayByMonth = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return mm >= 1 && mm <= 12 && dd >= 1 && dd <= maxDayByMonth[mm];
  }

  function _npTryParseDateParts(raw) {
    const rawTrimmed = String(raw ?? "").trim();
    if (rawTrimmed && !/\s/.test(rawTrimmed)) {
      let ym = rawTrimmed.match(/^--(\d{2})-(\d{2})$/);
      if (!ym) ym = rawTrimmed.match(/^XXXX-(\d{2})-(\d{2})$/);
      if (ym && _npIsValidYearlessMonthDay(ym[1], ym[2])) {
        return { yyyyStr: null, mmStr: ym[1], ddStr: ym[2], yearless: true };
      }
    }

    const s = _npNormalizeDateTimeInput(raw);
    const m = s.match(/^(\d{4})([\/-])(\d{2})\2(\d{2})$/);
    if (!m) return null;

    const yyyyStr = m[1];
    const mmStr = m[3];
    const ddStr = m[4];

    const mm = parseInt(mmStr, 10);
    const dd = parseInt(ddStr, 10);

    // Preserve existing full-date validation exactly.
    if (!(mm >= 1 && mm <= 12)) return null;
    if (!(dd >= 1 && dd <= 31)) return null;

    return { yyyyStr, mmStr, ddStr, yearless: false };
  }

  function _npDateStrToNanpaCaps(raw, opts = {}) {
    const parts = _npTryParseDateParts(raw);
    if (!parts) return null;

    let caps = "NE";
    if (!parts.yearless) {
      caps += _npEncodeDigitsOnly(parts.yyyyStr, opts);
      caps += "NEKE";
    }
    caps += _npEncodeDigitsOnly(parts.mmStr, opts);
    caps += "NEKE";
    caps += _npEncodeDigitsOnly(parts.ddStr, opts);
    caps += "N";

    _npTokenizeNanpaCaps(caps, opts);
    return caps;
  }

  function _npTimeStrToNanpaCaps(raw, opts = {}) {
    const parts = _npTryParseTimeParts(raw);
    if (!parts) return null;

    let caps = "NE";
    if (parts.negative) caps += "NO";

    if (parts.hasDays) {
      caps += _npEncodeDigitsOnly(parts.dayStr, opts);
      caps += "NEKE";
    }

    caps += _npEncodeDigitsOnly(parts.hhStr, opts);
    caps += "NEKE";
    caps += _npEncodeDigitsOnly(parts.mmStr, opts);

    if (parts.ssStr != null) {
      caps += "NEKE";
      caps += _npEncodeDigitsOnly(parts.ssStr, opts);
      if (parts.fractionStr != null) {
        caps += "NO";
        caps += "NE";
        caps += _npEncodeDigitsOnly(parts.fractionStr, opts);
      }
    }

    caps += "N";
    _npTokenizeNanpaCaps(caps, opts);
    return caps;
  }

  function _npNanpaCapsLooksLikeTime(caps, opts = {}) {
    return _npNanpaCapsDecodeTimeStrict(caps, opts) != null;
  }

  function _npNanpaCapsDecodeTimeStrict(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase(), opts); }
    catch { return null; }

    if (!tokens || tokens.length < 2) return null;
    if (tokens[0] !== "NE") return null;
    if (tokens[tokens.length - 1] !== "N") return null;

    const finalIndex = tokens.length - 1;
    let i = 1;
    let negativeInput = false;

    if (tokens[i] === "NO") {
      negativeInput = true;
      i += 1;
    }

    const segments = [];
    while (i < finalIndex) {
      let integerStr = "";
      while (i < finalIndex && _NP_DIGIT_TOKENS.has(tokens[i])) {
        const ch = _NP_TOKEN_TO_DIGIT_CHAR[tokens[i]];
        if (ch == null) return null;
        integerStr += ch;
        i += 1;
      }
      if (!integerStr) return null;

      let fractionStr = null;
      if (tokens[i] === "NO" && tokens[i + 1] === "NE") {
        i += 2;
        fractionStr = "";
        while (i < finalIndex && _NP_DIGIT_TOKENS.has(tokens[i])) {
          const ch = _NP_TOKEN_TO_DIGIT_CHAR[tokens[i]];
          if (ch == null) return null;
          fractionStr += ch;
          i += 1;
        }
        if (fractionStr.length < 1) return null;
      }

      segments.push({ integerStr, fractionStr });

      if (i === finalIndex) break;
      if (tokens[i] !== "NE" || tokens[i + 1] !== "KE") return null;
      i += 2;
    }

    if (i !== finalIndex) return null;
    if (segments.length < 2 || segments.length > 4) return null;
    if (segments.slice(0, -1).some(seg => seg.fractionStr != null)) return null;

    function isPairInRange(seg) {
      return !!seg && seg.fractionStr == null && /^[0-5]\d$/.test(seg.integerStr);
    }

    function isSecondsInRange(seg) {
      return !!seg && /^[0-5]\d$/.test(seg.integerStr) &&
        (seg.fractionStr == null || /^\d+$/.test(seg.fractionStr));
    }

    function normalizedNegative(daySeg, otherSegs) {
      const allDigits = [daySeg.integerStr, ...otherSegs.map(seg => seg.integerStr),
        ...otherSegs.map(seg => seg.fractionStr || "")].join("");
      const isZero = !/[1-9]/.test(allDigits);
      return { negative: negativeInput && !isZero, isZero };
    }

    if (segments.length === 2) {
      if (negativeInput) return null;
      const [hourSeg, minuteSeg] = segments;
      if (hourSeg.fractionStr != null || !/^\d{1,2}$/.test(hourSeg.integerStr)) return null;
      const hh = parseInt(hourSeg.integerStr, 10);
      if (!(hh >= 0 && hh <= 59) || !isPairInRange(minuteSeg)) return null;
      return {
        hasDays: false,
        negativeInput: false,
        negative: false,
        isZero: hh === 0 && minuteSeg.integerStr === "00",
        dayStr: null,
        hhStr: hourSeg.integerStr,
        mmStr: minuteSeg.integerStr,
        ssStr: null,
        fractionStr: null,
      };
    }

    if (segments.length === 3 && segments[2].fractionStr != null) {
      if (negativeInput) return null;
      const [hourSeg, minuteSeg, secondSeg] = segments;
      if (hourSeg.fractionStr != null || !/^\d{1,2}$/.test(hourSeg.integerStr)) return null;
      const hh = parseInt(hourSeg.integerStr, 10);
      if (!(hh >= 0 && hh <= 59) || !isPairInRange(minuteSeg) || !isSecondsInRange(secondSeg)) return null;
      return {
        hasDays: false,
        negativeInput: false,
        negative: false,
        isZero: !/[1-9]/.test(hourSeg.integerStr + minuteSeg.integerStr + secondSeg.integerStr + secondSeg.fractionStr),
        dayStr: null,
        hhStr: hourSeg.integerStr,
        mmStr: minuteSeg.integerStr,
        ssStr: secondSeg.integerStr,
        fractionStr: secondSeg.fractionStr,
      };
    }

    if (segments.length === 3) {
      const [daySeg, hourSeg, minuteSeg] = segments;
      if (daySeg.fractionStr != null || !/^\d+$/.test(daySeg.integerStr)) return null;
      if (!isPairInRange(hourSeg) || !isPairInRange(minuteSeg)) return null;
      const signState = normalizedNegative(daySeg, [hourSeg, minuteSeg]);
      return {
        hasDays: true,
        negativeInput,
        negative: signState.negative,
        isZero: signState.isZero,
        dayStr: daySeg.integerStr,
        hhStr: hourSeg.integerStr,
        mmStr: minuteSeg.integerStr,
        ssStr: null,
        fractionStr: null,
      };
    }

    const [daySeg, hourSeg, minuteSeg, secondSeg] = segments;
    if (daySeg.fractionStr != null || !/^\d+$/.test(daySeg.integerStr)) return null;
    if (!isPairInRange(hourSeg) || !isPairInRange(minuteSeg) || !isSecondsInRange(secondSeg)) return null;
    const signState = normalizedNegative(daySeg, [hourSeg, minuteSeg, secondSeg]);
    return {
      hasDays: true,
      negativeInput,
      negative: signState.negative,
      isZero: signState.isZero,
      dayStr: daySeg.integerStr,
      hhStr: hourSeg.integerStr,
      mmStr: minuteSeg.integerStr,
      ssStr: secondSeg.integerStr,
      fractionStr: secondSeg.fractionStr,
    };
  }

  function _npNormalizeTimeNegativeZeroCaps(caps, opts = {}) {
    const decoded = _npNanpaCapsDecodeTimeStrict(caps, opts);
    if (!decoded || !decoded.negativeInput || !decoded.isZero) return caps;

    let tokens;
    try { tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase(), opts); }
    catch { return caps; }
    if (tokens[0] === "NE" && tokens[1] === "NO") tokens.splice(1, 1);
    return tokens.join("");
  }

  function _npNanpaCapsIsValidTime(caps, opts = {}) {
    return _npNanpaCapsDecodeTimeStrict(caps, opts) != null;
  }

  function _npNanpaCapsDecodeDateStrict(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase(), opts); }
    catch { return null; }

    if (tokens[0] !== "NE") return null;
    if (tokens[tokens.length - 1] !== "N") return null;

    let i = 1;

    function readDigit() {
      const t = tokens[i];
      const ch = _NP_TOKEN_TO_DIGIT_CHAR[t];
      if (ch == null) return null;
      i += 1;
      return ch;
    }

    const y1 = readDigit(); if (y1 == null) return null;
    const y2 = readDigit(); if (y2 == null) return null;
    const y3 = readDigit(); if (y3 == null) return null;
    const y4 = readDigit(); if (y4 == null) return null;

    if (tokens[i] !== "NE") return null; i++;
    if (tokens[i] !== "KE") return null; i++;

    const m1 = readDigit(); if (m1 == null) return null;
    const m2 = readDigit(); if (m2 == null) return null;
    const mmStr = m1 + m2;

    if (tokens[i] !== "NE") return null; i++;
    if (tokens[i] !== "KE") return null; i++;

    const d1 = readDigit(); if (d1 == null) return null;
    const d2 = readDigit(); if (d2 == null) return null;
    const ddStr = d1 + d2;

    if (i !== tokens.length - 1) return null;

    const mm = parseInt(mmStr, 10);
    const dd = parseInt(ddStr, 10);

    if (!(mm >= 1 && mm <= 12)) return null;
    if (!(dd >= 1 && dd <= 31)) return null;

    return { mm, dd };
  }

  function _npNanpaCapsDecodeYearlessDateStrict(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase(), opts); }
    catch { return null; }
    if (tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;
    let i = 1;
    function readDigit() {
      const ch = _NP_TOKEN_TO_DIGIT_CHAR[tokens[i]];
      if (ch == null) return null;
      i += 1;
      return ch;
    }
    const m1 = readDigit(); if (m1 == null) return null;
    const m2 = readDigit(); if (m2 == null) return null;
    if (tokens[i] !== "NE" || tokens[i + 1] !== "KE") return null;
    i += 2;
    const d1 = readDigit(); if (d1 == null) return null;
    const d2 = readDigit(); if (d2 == null) return null;
    if (i !== tokens.length - 1) return null;
    const mmStr = m1 + m2;
    const ddStr = d1 + d2;
    return _npIsValidYearlessMonthDay(mmStr, ddStr) ? { mmStr, ddStr } : null;
  }

  function _npNanpaCapsIsValidDate(caps, opts = {}) {
    return _npNanpaCapsDecodeDateStrict(caps, opts) != null;
  }

  function _npNanpaCapsIsValidTimeOrDate(caps, opts = {}) {
    // Keep the public parser's precedence identical to the renderer core.
    return _npNanpaCapsIsValidDate(caps, opts) || _npNanpaCapsIsValidTime(caps, opts);
  }

  function _npNumberStrToNanpaCaps(s, opts = {}) {
    const {
      thousandsChar = ",",
      groupFractionTriplets = true,
      fractionGroupSize = 3,
      mixedStyle = "short"
    } = opts || {};

    if (s == null) throw new Error("s must be a string");
    const source = String(s).trim();
    if (!source) throw new Error("Empty value cannot be encoded");
    if (/\s/.test(source)) throw new Error("Whitespace terminates a digit-based numeric token");
    let raw = _npNormalizeLooseSeparators(source);

    if (groupFractionTriplets) {
      raw = _npGroupFractionDigitsOnly(raw, ".", fractionGroupSize, "_");
    }

    let hasLeadingPlus = false;
    if (raw.startsWith("+")) {
      hasLeadingPlus = true;
      raw = raw.slice(1).trim();
      if (!raw) throw new Error("Missing numeric part after leading '+' sign");
    }

    function stripFinalTerminator(segCaps) {
      if (!segCaps) return segCaps;
      if (!segCaps.endsWith("N")) throw new Error(`Segment caps did not end with 'N': ${segCaps}`);
      return segCaps.slice(0, -1);
    }

    function encodeSingleNumberSegment(segment, includeInitialNe, includeLeadingPlus = false) {
      let seg = String(segment).trim();
      if (seg === "") throw new Error(`Empty numeric segment in ${s}`);

      if (seg.slice(0, 1).toUpperCase() === "N") {
        seg = seg.slice(1).trim();
        if (seg === "") throw new Error(`Missing numeric part after leading 'N' prefix in ${s}`);
      }

      const out = [];
      if (includeInitialNe) out.push("NE");
      if (includeInitialNe && includeLeadingPlus) out.push("NS");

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
        // Magnitude suffixes are case-sensitive: k, M, B, T; uppercase K is a literal tail.
        const last = seg.slice(-1);
        if (last === "k" || last === "T" || last === "M" || last === "B") {
          magnitudeSuffixKeCount =
            (last === "k") ? 1 :
            (last === "M") ? 2 :
            (last === "B") ? 3 : 4; // T = trillion = four base-1000 boundaries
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

      const hasLooseSep = /-/.test(ip);

      if (hasLooseSep) {
        let ip2 = String(ip)
          .replace(/-+/g, "-")
          .trim();

        ip2 = ip2.replace(/^-+/, "").replace(/-+$/, "");
        if (ip2 === "") ip2 = "0";

        for (const ch of ip2) {
          if (/\d/.test(ch)) { out.push(_npDecimalDigitToNanpaToken(ch, opts)); continue; }
          if (ch === "-") { pushNene(); continue; }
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

        for (const d of groups[0]) out.push(_npDecimalDigitToNanpaToken(d, opts));

        const nGroups = groups.length;
        const lastNonTrailingIdx = nGroups - trailingZeroGroups;

        for (let idx = 1; idx < lastNonTrailingIdx; idx++) {
          out.push("NE","KE");
          for (const d of groups[idx]) out.push(_npDecimalDigitToNanpaToken(d, opts));
        }

        if (trailingZeroGroups > 0) {
          out.push("NE");
          // Preserve the complete base-1000 magnitude as one uninterrupted
          // KE run. The tokenizer and renderer consume arbitrarily long runs
          // as repeated KE-family tokens; no artificial NE boundary is needed.
          out.push("KE".repeat(trailingZeroGroups));
        }
      }

      if (hasDecimal) {
        out.push("NO","NE");

        if (!fracPart) throw new Error(`Missing fraction digits after '.' in "${s}"`);

        for (const ch of fracPart) {
          if (/\d/.test(ch)) { out.push(_npDecimalDigitToNanpaToken(ch, opts)); continue; }
          if (ch === "_") { pushNene(); continue; }
          if (ch === ",") { pushNene(); continue; }
          if (ch === "-") { pushNene(); continue; }
          throw new Error(`Unsupported character "${ch}" in fraction part of "${s}"`);
        }
      }

      if (magnitudeSuffixKeCount > 0) {
        out.push("NE");
        // Keep all KE pairs consecutive, including T (four KE) and
        // future magnitudes longer than the currently named suffixes.
        out.push("KE".repeat(magnitudeSuffixKeCount));
      }

      out.push("N");
      return out.join("");
    }

    if (raw.includes("+")) {
      const [left, right] = raw.split("+", 2);
      let leftCaps = encodeSingleNumberSegment(left, true, hasLeadingPlus);

      if (!right.includes("/")) throw new Error(`Mixed number must contain '/' after '+': ${s}`);
      const [num, den] = right.split("/", 2);

      let numCaps = encodeSingleNumberSegment(num, false);
      let denCaps = encodeSingleNumberSegment(den, false);

      leftCaps = stripFinalTerminator(leftCaps);
      numCaps = stripFinalTerminator(numCaps);

      const mixedSep = (mixedStyle === "short") ? "NOKO" : "NONONO";
      return leftCaps + mixedSep + numCaps + "NONO" + denCaps;
    }

    if (raw.includes("/")) {
      const [num, den] = raw.split("/", 2);
      let numCaps = encodeSingleNumberSegment(num, true, hasLeadingPlus);
      let denCaps = encodeSingleNumberSegment(den, false);
      numCaps = stripFinalTerminator(numCaps);
      return numCaps + "NONO" + denCaps;
    }

    return encodeSingleNumberSegment(raw, true, hasLeadingPlus);
  }

  function _npTryParseScientificDecimalToCaps(rawValue, opts = {}) {
    let raw = String(rawValue ?? "").trim();
    if (!raw) return null;
    raw = raw.replace(/[−‒–—]/g, "-");

    const mantissaPattern = String.raw`([+-]?(?:(?:\d[\d,_-]*)(?:\.\d[\d,_-]*)?|(?:\.\d[\d,_-]*)))`;
    const eRe = new RegExp(String.raw`^${mantissaPattern}[eE]([+-]?\d+)$`);
    const powWithCaretRe = new RegExp(String.raw`^${mantissaPattern}\*10\^([+-]?\d+)$`);
    const powSignedNoCaretRe = new RegExp(String.raw`^${mantissaPattern}\*10([+-]\d+)$`);

    const m = raw.match(eRe) || raw.match(powWithCaretRe) || raw.match(powSignedNoCaretRe);
    if (!m) return null;

    let mantissa = String(m[1] ?? "").trim();
    let exponent = String(m[2] ?? "").trim();
    if (!mantissa || !exponent) return null;
    if (exponent.startsWith("+")) exponent = exponent.slice(1).trim();
    if (!/^-?\d+$/.test(exponent)) return null;

    const mantissaCaps = _npNumberStrToNanpaCaps(mantissa, opts);
    const exponentCaps = _npNumberStrToNanpaCaps(exponent, { ...opts, groupFractionTriplets: false });
    if (!mantissaCaps.endsWith("N") || !exponentCaps.startsWith("NE") || !exponentCaps.endsWith("N")) return null;

    const mantissaCore = mantissaCaps.slice(0, -1);
    const exponentCore = exponentCaps.slice(2, -1);
    if (!mantissaCore || !exponentCore) return null;

    const caps = mantissaCore + "NEKO" + exponentCore + "N";
    _npTokenizeNanpaCaps(caps, opts);
    return caps;
  }

  function _npDecimalStringToCaps(rawDecimal, opts = {}) {
    let raw = String(rawDecimal ?? "").trim();
    let percent = false;

    if (/\s/.test(raw)) throw new Error("Whitespace terminates a digit-based numeric token");
    if (/%$/.test(raw)) {
      percent = true;
      raw = raw.slice(0, -1);
      if (!raw) throw new Error("Missing numeric part before '%'");
    }

    const normalized = _npNormalizeVulgarFractionInput(raw);
    const scientificCaps = _npTryParseScientificDecimalToCaps(normalized, opts);

    const baseCaps = scientificCaps
      ? scientificCaps
      : _npLooksLikeNanpaCaps(normalized)
        ? normalized.toUpperCase()
        : _npNumberStrToNanpaCaps(normalized, opts);

    const caps = percent
      ? (baseCaps.slice(0, -1) + "OKN")
      : baseCaps;

    _npTokenizeNanpaCaps(caps, opts);
    return caps;
  }

  function _npCodepointsToWords(codepoints) {
    const rev = _npUcsurCpToWord();
    const cps = Array.from(codepoints ?? []);
    if (!cps.includes(0x22)) return cps.map(cp => rev.get(cp)).filter(Boolean);
    const out = []; let i = 0;
    while (i < cps.length) {
      if (cps[i] === 0x22) {
        const text = cps.slice(i).map(cp=>String.fromCodePoint(cp)).join('');
        const q = readMixedLiteral(text);
        if (q && q.valid) { out.push(q.head); i += stringToCodepoints(text.slice(0,q.end)).length; continue; }
      }
      const cp=cps[i++]; const word=cp===_NP_CP_COLON ? ':' : rev.get(cp); if (word) out.push(word);
    }
    return out;
  }

  function _npWrapCartouche(codepoints) {
    const cps = Array.from(codepoints ?? []);
    return [_NP_CARTOUCHE_START_CP, ...cps, _NP_CARTOUCHE_END_CP];
  }

  function _npParseNumber(input, opts = {}) {
    const mode = (opts.numericMode === "traditional") ? "traditional" : "uniform";
    const s = String(input ?? "").trim();
    if (!s) return null;

    try {
      let caps = null;
      let semanticStartGlyph = null;

      const parsedCode = _npTryParseNanpaLinjanNumberCodeToCaps(s);
      if (parsedCode?.caps) {
        caps = parsedCode.caps;
      } else {
        const typedNumeric = _npTypedNumericProperNameToInfo(s, opts);
        if (typedNumeric?.caps) {
          caps = typedNumeric.caps;
          semanticStartGlyph = typedNumeric.semanticStartGlyph;
        } else if (_npIsValidNanpaLinjanProperName(s, opts)) {
          caps = _npProperNameToCaps(s, opts);
          if (!caps) return null;
        } else {
          const dateCaps = _npDateStrToNanpaCaps(s, opts);
          if (dateCaps) {
            caps = dateCaps;
          } else {
            const timeCaps = _npTimeStrToNanpaCaps(s, opts);
            if (timeCaps) caps = timeCaps;
            else caps = _npDecimalStringToCaps(s, {
              thousandsChar: ",",
              groupFractionTriplets: true,
              fractionGroupSize: 3,
              ...opts,
              mixedStyle: opts.mixedStyle === "long" ? "long" : "short"
            });
          }
        }
      }

      // All source forms above converge on one validated caps representation.

      if (!caps) return null;
      caps = _npCanonicalizeScientificCaps(caps);
      if (_npNanpaCapsIsValidTime(caps, opts)) caps = _npNormalizeTimeNegativeZeroCaps(caps, opts);

      const isTime = _npNanpaCapsIsValidTimeOrDate(caps);
      const innerCodepoints = _npNanpaCapsToNanpaLinjanCodepoints(caps, { mode, isTime, relaxedParsing: _npRelaxedParsingFromOpts(opts), relaxedRendering: _npRelaxedRenderingFromOpts(opts), nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts), semanticStartGlyph, numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
      if (!innerCodepoints || !innerCodepoints.length) return null;

      const codepoints = _npWrapCartouche(innerCodepoints);
      const words = _npCodepointsToWords(innerCodepoints);

      return {
        input: s,
        caps,
        codepoints,
        innerCodepoints,
        words,
        numericMode: mode,
        semanticStartGlyph: semanticStartGlyph || null,
        isTimeLike: !!isTime
      };
    } catch {
      return null;
    }
  }

  const _NP_ABBREVIATED_NANPA_WORD_TO_CODE = Object.freeze({
    ijo: "I", wan: "W", tu: "T", seli: "S", awen: "A",
    luka: "L", utala: "U", mun: "M", pipi: "P", jo: "J"
  });

  function _npTokenizeNanpaColonCartoucheSource(raw) {
    const source = String(raw ?? "").trim();
    if (!source) return null;

    // Accept the canonical bracketed cartouche form and the same typed body
    // when supplied directly to a numeric-input field. A stray single bracket
    // remains invalid so this does not broaden malformed cartouche syntax.
    const hasOpenBracket = source.startsWith("[");
    const hasCloseBracket = source.endsWith("]");
    if (hasOpenBracket !== hasCloseBracket) return null;
    const inner = hasOpenBracket ? source.slice(1, -1).trim() : source;
    const tokens = [];
    let i = 0;
    while (i < inner.length) {
      if (/\s/.test(inner[i])) { i += 1; continue; }
      if (inner[i] === ":") { tokens.push(":"); i += 1; continue; }
      if (/[A-Za-z]/.test(inner[i])) {
        const start = i;
        while (i < inner.length && /[A-Za-z]/.test(inner[i])) i += 1;
        tokens.push(inner.slice(start, i).toLowerCase());
        continue;
      }
      return null;
    }
    return tokens;
  }

  function _npTryParseTypedNanpaColonCartouche(raw, opts = {}) {
    if (!_npNanpaColonParsingFromOpts(opts)) return null;
    const tokens = _npTokenizeNanpaColonCartoucheSource(raw);
    if (!tokens || tokens.length < 3 ||
        !(["nanpa", "tenpo", "suno", "toki"].includes(tokens[0]) ||
          (opts.enableTemporalNumericHeads !== false && TEMPORAL_NUMERIC_POSITION_HEADS.has(tokens[0]))) ||
        tokens[tokens.length - 1] !== "nanpa") return null;
    const head = tokens[0];
    const hasColon = tokens[1] === ":";
    if (!hasColon && head !== "suno") return null;
    const body = tokens.slice(hasColon ? 2 : 1, -1);
    if (!body.length || body.includes("nanpa") || body.includes("nasin")) return null;

    const tryAbbreviated = () => {
      let index = 0;
      let positive = false;
      if (body[0] === "en") { positive = true; index = 1; }
      let code = "";
      let hasDigit = false;
      for (; index < body.length; index++) {
        const word = body[index];
        const digit = _NP_ABBREVIATED_NANPA_WORD_TO_CODE[word];
        if (digit) { code += digit; hasDigit = true; continue; }
        // Traditional display retains esun and nasa (the uniform scaffolding
        // uses e and nena). In an abbreviated magnitude expression these
        // retained markers must not prevent reimport of the visible glyphs.
        const traditionalMagnitude = (opts.mode === "traditional" || opts.numericMode === "traditional") &&
          _npAbbreviateNumericCartouchesFromOpts(opts) && body.slice(index).includes("kulupu") &&
          body[body.length - 1] === "kulupu";
        if (traditionalMagnitude && word === "esun" &&
            _NP_ABBREVIATED_NANPA_WORD_TO_CODE[body[index - 1]]) continue;
        if (traditionalMagnitude && word === "nasa" &&
            ["kulupu", "ijo", "awen", "utala", "o", "ona"].includes(body[index + 1])) continue;
        if (traditionalMagnitude && word === "ni" && body[index + 1] === "o") continue;
        if (word === "e") { code += "EE"; continue; }
        if (word === "o" || word === "ona") { code += "O"; continue; }
        if (word === "kulupu" || word === "kasi" || word === "kolon" || word === ":") { code += "K"; continue; }
        if (word === "kala") { code += "EKO"; continue; }
        if (word === "kin") { code += "OKO"; continue; }
        if (word === "kipisi" && index === body.length - 1) { code += "OK"; continue; }
        return null;
      }
      if (!hasDigit || !code) return null;
      try { return _npTryParseNanpaLinjanNumberCodeToCaps(`#~${positive ? "+" : ""}${code}`)?.caps || null; }
      catch { return null; }
    };

    const tryFull = () => {
      if (!body.every(word => Object.prototype.hasOwnProperty.call(_NP_NANPA_LINJA_N_WORD_TO_CP, word))) return null;
      const letters = body.map(word => word === ":" ? "K" : word[0]).join("").toUpperCase();
      let caps = "NE" + letters + "N";
      if (body[0] === "nena" && body[1] === "en" && caps.startsWith("NENE")) caps = "NENS" + caps.slice(4);
      if (caps.endsWith("NOKEN")) caps = caps.slice(0, -5) + "OKN";
      try {
        const parsedTokens = _npTokenizeNanpaCaps(caps, opts);
        return _npNanpaCapsHasAtLeastOneDigitToken(parsedTokens) ? caps : null;
      } catch { return null; }
    };

    const preferAbbreviated = _npAbbreviateNumericCartouchesFromOpts(opts);
    let parsedForm = null;
    const parseAbbreviated = () => {
      const value = tryAbbreviated();
      if (value) parsedForm = "abbreviated";
      return value;
    };
    const parseFull = () => {
      const value = tryFull();
      if (value) parsedForm = "full";
      return value;
    };
    let caps = head === "sitelen" && preferAbbreviated
      ? parseAbbreviated()
      : (preferAbbreviated ? (parseAbbreviated() || parseFull()) : (parseFull() || parseAbbreviated()));
    if (!caps) return null;

    if (head === "suno") {
      let isFullDate = _npNanpaCapsIsValidDate(caps, opts);
      let isYearlessDate = _npNanpaCapsDecodeYearlessDateStrict(caps, opts) != null;
      let isDayOfMonthNumber = _npNanpaCapsIsDayOfMonthNumber(caps, opts);

      // In abbreviated display mode, a full digit ending in `e` (notably
      // strict/uniform digit 3: `seli e`) can also look like an abbreviated
      // no-value delimiter. If that preferred abbreviated interpretation is
      // not a valid date or 1-31 day number, retry the existing full grammar.
      if (!isFullDate && !isYearlessDate && !isDayOfMonthNumber && preferAbbreviated && parsedForm === "abbreviated") {
        const fullCaps = parseFull();
        if (fullCaps) {
          caps = fullCaps;
          isFullDate = _npNanpaCapsIsValidDate(caps, opts);
          isYearlessDate = _npNanpaCapsDecodeYearlessDateStrict(caps, opts) != null;
          isDayOfMonthNumber = _npNanpaCapsIsDayOfMonthNumber(caps, opts);
        }
      }

      if (isFullDate || isYearlessDate) {
        return { caps, semanticKind: "date", dateKind: isYearlessDate && !isFullDate ? "yearless" : "full", head, form: parsedForm };
      }
      if (isDayOfMonthNumber) {
        return { caps, semanticKind: null, dateKind: null, head, form: parsedForm, semanticStartGlyph: "suno" };
      }
      return null;
    }
    if (head === "tenpo") {
      if (!_npNanpaCapsIsValidTime(caps, opts)) return null;
      return { caps, semanticKind: "time", dateKind: null, head, form: parsedForm };
    }
    if (head === "sitelen") {
      const canonical = _npWithoutSitelenFractionEne(caps, opts);
      return canonical ? { caps: canonical, semanticKind: null, head, form: parsedForm, semanticStartGlyph: head } : null;
    }
    if (head === "ilo" && _npDecodeIloOffsetCaps(caps, opts)) {
      return { caps, semanticKind: "time", head, form: parsedForm, semanticStartGlyph: "ilo" };
    }
    if (TEMPORAL_NUMERIC_POSITION_HEADS.has(head) &&
        (_npNanpaCapsIsValidDate(caps, opts) || _npNanpaCapsIsValidTime(caps, opts))) return null;
    return {
      caps,
      semanticKind: null,
      dateKind: null,
      head,
      form: parsedForm,
      semanticStartGlyph: head === "toki" || TEMPORAL_NUMERIC_POSITION_HEADS.has(head) ? head : null
    };
  }

  function _npTryParseNanpaColonCartoucheToCaps(raw, opts = {}) {
    return _npTryParseTypedNanpaColonCartouche(raw, opts)?.caps || null;
  }

  function _npCoordinateKindForHead(head) {
    return String(head || "").toLowerCase() === "ma" ? "latlong" : "coordinates";
  }

  function _npCoordinateHeadIsValid(head) {
    const h = String(head || "").toLowerCase();
    return h === "ma" || h === "lon";
  }

  function _npCoordinateComponentCountIsValid(head, count) {
    const n = Number(count);
    if (!Number.isInteger(n)) return false;
    return String(head || "").toLowerCase() === "ma" ? n === 2 : n >= 2;
  }

  function _npCoordinateDecimalPlaces(raw) {
    const s = String(raw ?? "").trim();
    const m = /^[+-]?(?:\d+)?\.(\d+)(?:[eE][+-]?\d+)?$/.exec(s);
    return m ? m[1].length : null;
  }

  function _npCoordinateSignMetadata(raw) {
    const s = String(raw ?? "").trim();
    return {
      explicitPositive: s.startsWith("+"),
      explicitNegative: s.startsWith("-")
    };
  }

  function _npDecodeCoordinateScalarDecimalCaps(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(_npCanonicalizeScientificCaps(caps), opts); }
    catch { return null; }
    if (tokens.length < 3 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;
    let i = 1;
    const end = tokens.length - 1;
    let sign = "";
    if (tokens[i] === "NS") { sign = "+"; i += 1; }
    else if (tokens[i] === "NO" && tokens[i + 1] !== "NE") { sign = "-"; i += 1; }

    let intDigits = "";
    let fracDigits = "";
    let inFraction = false;
    while (i < end) {
      const t = tokens[i];
      if (_NP_TOKEN_TO_DIGIT_CHAR[t] != null) {
        if (inFraction) fracDigits += _NP_TOKEN_TO_DIGIT_CHAR[t];
        else intDigits += _NP_TOKEN_TO_DIGIT_CHAR[t];
        i += 1;
        continue;
      }
      if (t === "NO" && tokens[i + 1] === "NE" && !inFraction) {
        inFraction = true;
        i += 2;
        continue;
      }
      // NENE grouping spacers preserve digits but are not part of the decimal spelling.
      if (t === "NE" && tokens[i + 1] === "NE") { i += 2; continue; }
      // Base-1000 separators between digit groups likewise do not change the digits.
      if (t === "NE") {
        let j = i + 1;
        while (j < end && /^KE(?:KE)*$/.test(tokens[j])) j += 1;
        if (j > i + 1 && j < end && _NP_TOKEN_TO_DIGIT_CHAR[tokens[j]] != null) {
          i = j;
          continue;
        }
      }
      return null;
    }
    if (!intDigits) intDigits = "0";
    return sign + intDigits + (inFraction ? `.${fracDigits || "0"}` : "");
  }

  function _npCapsToCanonicalUniqueCodeForCoordinate(caps, opts = {}) {
    const canonicalCaps = _npCanonicalizeScientificCaps(caps);
    const tokens = _npTokenizeNanpaCaps(canonicalCaps, opts);
    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === "NE") {
        if (i === 0 && tokens[i + 1] === "NS") {
          parts.push("e");
          i += 1;
          continue;
        }
        let j = i;
        while (j < tokens.length && tokens[j] === "NE") j++;
        const count = j - i;
        const nextToken = tokens[j];
        const spacerCount = Math.floor(count / 2);
        if (spacerCount > 0) parts.push("ee".repeat(spacerCount));
        if ((count % 2) === 1 && nextToken === "KO") {
          parts.push("eko");
          i = j;
        } else {
          i = j - 1;
        }
        continue;
      }
      if (t === "N") continue;
      if (_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]) { parts.push(_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]); continue; }
      if (t === "NO") { parts.push("o"); continue; }
      if (t === "NONO") { parts.push("oo"); continue; }
      if (t === "NONONO") { parts.push("ooo"); continue; }
      if (t === "NOKO") { parts.push("oko"); continue; }
      if (t === "KO") { parts.push("ko"); continue; }
      if (t === "KE") { parts.push("k"); continue; }
      if (t === "KEKE") { parts.push("kk"); continue; }
      if (t === "KEKEKE") { parts.push("kkk"); continue; }
      if (t === "OK") { parts.push("ok"); continue; }
    }
    return "#~" + parts.join("");
  }

  function _npCoordinateComponentFromCaps(caps, raw, opts = {}, sourceFormat = "decimal") {
    const canonicalCaps = _npCanonicalizeScientificCaps(caps);
    const displayValue = sourceFormat === "decimal"
      ? String(raw ?? "").trim()
      : _npDecodeCoordinateScalarDecimalCaps(canonicalCaps, opts);
    const uniqueCode = _npCapsToCanonicalUniqueCodeForCoordinate(canonicalCaps, opts);
    const uniqueBody = uniqueCode.startsWith("#~") ? uniqueCode.slice(2) : uniqueCode;
    const sign = _npCoordinateSignMetadata(displayValue ?? "");
    return {
      raw: String(raw ?? "").trim(),
      caps: canonicalCaps,
      uniqueCode,
      uniqueBody,
      displayValue,
      decimalPlaces: displayValue != null ? _npCoordinateDecimalPlaces(displayValue) : null,
      explicitPositive: sign.explicitPositive,
      explicitNegative: sign.explicitNegative,
      sourceFormat
    };
  }

  function _npTryParseParenthesizedCoordinateSource(raw, opts = {}) {
    const source = String(raw ?? "").trim();
    if (!source) return null;
    const m = /^(#~)?(ma|lon):\(([^()]*)\)$/.exec(source);
    if (!m) return null;

    const isUniqueCode = !!m[1];
    const head = m[2];
    const inner = m[3];
    const rawParts = inner.split(",");
    if (!_npCoordinateComponentCountIsValid(head, rawParts.length)) return null;

    const components = [];
    for (const rawPart of rawParts) {
      const part = String(rawPart ?? "").trim();
      if (!part || /\s/.test(part)) return null;
      let caps = null;
      if (isUniqueCode) {
        if (part.startsWith("#~")) return null;
        const parsed = _npTryParseNanpaLinjanNumberCodeToCaps(`#~${part}`);
        if (!parsed?.caps || parsed.semanticKind) return null;
        caps = parsed.caps;
      } else {
        caps = _npDecimalStringToCaps(part, {
          thousandsChar: "",
          groupFractionTriplets: true,
          fractionGroupSize: 3,
          ...opts,
          mixedStyle: opts.mixedStyle === "long" ? "long" : "short"
        });
      }
      if (!caps) return null;
      components.push(_npCoordinateComponentFromCaps(caps, part, opts, isUniqueCode ? "uniqueCode" : "decimal"));
    }

    return {
      head,
      kind: _npCoordinateKindForHead(head),
      semanticKind: _npCoordinateKindForHead(head),
      sourceFormat: isUniqueCode ? "uniqueCode" : "decimal",
      components
    };
  }

  function _npSplitCoordinateCartoucheBody(bodyTokens) {
    const body = Array.from(bodyTokens || []);
    if (!body.length) return null;

    const fullSeparator = ["nena", "e", "kiwen", "e"];
    const hasFullSeparator = body.some((_, i) =>
      i + fullSeparator.length <= body.length &&
      fullSeparator.every((word, k) => body[i + k] === word)
    );

    const parts = [];
    let current = [];
    let i = 0;
    while (i < body.length) {
      if (hasFullSeparator && i + 4 <= body.length &&
          body[i] === "nena" && body[i + 1] === "e" && body[i + 2] === "kiwen" && body[i + 3] === "e") {
        if (!current.length) return null;
        parts.push(current);
        current = [];
        i += 4;
        continue;
      }
      if (!hasFullSeparator && body[i] === "kiwen") {
        if (!current.length) return null;
        parts.push(current);
        current = [];
        i += 1;
        continue;
      }
      if (body[i] === "kiwen") return null; // mixed full/abbreviated separators are invalid
      current.push(body[i]);
      i += 1;
    }
    if (!current.length) return null;
    parts.push(current);
    return { parts, form: hasFullSeparator ? "full" : "abbreviated" };
  }

  function _npTryParseCoordinateCartoucheSource(raw, opts = {}) {
    if (!_npNanpaColonParsingFromOpts(opts)) return null;
    const tokens = _npTokenizeNanpaColonCartoucheSource(raw);
    if (!tokens || tokens.length < 5 || !_npCoordinateHeadIsValid(tokens[0]) ||
        tokens[1] !== ":" || tokens[tokens.length - 1] !== "nanpa") return null;

    const head = tokens[0];
    const split = _npSplitCoordinateCartoucheBody(tokens.slice(2, -1));
    if (!split || !_npCoordinateComponentCountIsValid(head, split.parts.length)) return null;

    const components = [];
    for (const words of split.parts) {
      const scalarSource = `[nanpa: ${words.join(" ")} nanpa]`;
      const parsed = _npTryParseTypedNanpaColonCartouche(scalarSource, {
        ...opts,
        nanpaColonParsing: true
      });
      if (!parsed?.caps || parsed.semanticKind) return null;
      const uniqueCode = _npCapsToCanonicalUniqueCodeForCoordinate(parsed.caps, opts);
      const uniqueBody = uniqueCode.slice(2);
      const canonicalCaps = _npCanonicalizeScientificCaps(parsed.caps);
      const displayValue = _npDecodeCoordinateScalarDecimalCaps(canonicalCaps, opts);
      components.push({
        raw: words.join(" "),
        words: words.slice(),
        caps: canonicalCaps,
        uniqueCode,
        uniqueBody,
        displayValue,
        decimalPlaces: displayValue != null ? _npCoordinateDecimalPlaces(displayValue) : null,
        explicitPositive: uniqueBody.startsWith("e"),
        explicitNegative: uniqueBody.startsWith("o"),
        sourceFormat: "cartouche"
      });
    }

    return {
      head,
      kind: _npCoordinateKindForHead(head),
      semanticKind: _npCoordinateKindForHead(head),
      sourceFormat: "cartouche",
      form: split.form,
      components
    };
  }

  function _npTryParseCoordinateInput(raw, opts = {}) {
    try {
      return _npTryParseParenthesizedCoordinateSource(raw, opts) ||
        _npTryParseCoordinateCartoucheSource(raw, opts);
    } catch {
      return null;
    }
  }

  function _npCoordinateCapsSign(caps, opts = {}) {
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(_npCanonicalizeScientificCaps(caps), opts); }
    catch { return "unknown"; }
    if (tokens.length < 3 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return "unknown";
    if (tokens[1] === "NS") return "positive";
    if (tokens[1] === "NO" && tokens[2] !== "NE") return "negative";
    return "unsigned";
  }

  function _npCoordinateComponentInnerCodepoints(caps, opts = {}, abbreviated = false, forceExplicitPositive = false) {
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional")) ? "traditional" : "uniform";
    let tokens;
    try { tokens = _npTokenizeNanpaCaps(_npCanonicalizeScientificCaps(caps), opts); }
    catch { return null; }
    const hasOk = tokens.includes("OK");
    const tokensNoOk = tokens.filter(token => token !== "OK");
    let words = _npNanpaCapsTokensToTpWords(tokensNoOk, {
      mode,
      relaxedRendering: _npRelaxedRenderingFromOpts(opts),
      nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts),
      semanticKind: null,
      semanticStartGlyph: "nanpa",
      numericCartoucheStartGlyph: null
    });
    if (hasOk) {
      const suffixWords = mode === "uniform"
        ? ["nena", "open", "kipisi", "e"]
        : ["noka", "open", "kipisi", "e"];
      const lastNanpa = words.lastIndexOf("nanpa");
      if (lastNanpa >= 0) words.splice(lastNanpa, 0, ...suffixWords);
      else words.push(...suffixWords);
    }
    let rendered = words.map(word => _NP_NANPA_LINJA_N_WORD_TO_CP[word]);
    if (rendered.some(cp => cp == null)) return null;

    if (abbreviated) {
      const drop = new Set([
        _NP_CP_NANPA,
        _NP_CP_EN,
        _NP_CP_E,
        _NP_CP_NENA,
        _NP_NANPA_LINJA_N_WORD_TO_CP["esun"],
        _NP_NANPA_LINJA_N_WORD_TO_CP["nasa"],
        _NP_NANPA_LINJA_N_WORD_TO_CP["open"],
        _NP_NANPA_LINJA_N_WORD_TO_CP["ala"],
        _NP_NANPA_LINJA_N_WORD_TO_CP["ike"],
        _NP_NANPA_LINJA_N_WORD_TO_CP["uta"]
      ]);
      const out = [];
      let keptHead = false;
      const fullPositive = rendered.length >= 4 && _NP_NUMERIC_CARTOUCHE_START_CPS.has(rendered[0]) &&
        ((rendered[1] === _NP_CP_E || rendered[1] === _NP_NANPA_LINJA_N_WORD_TO_CP["esun"] || rendered[1] === _NP_CP_COLON) &&
         rendered[2] === _NP_CP_NENA && rendered[3] === _NP_CP_EN);
      for (let i = 0; i < rendered.length; i++) {
        const cp = rendered[i];
        const isFinalNanpa = cp === _NP_CP_NANPA && i === rendered.length - 1;
        if (!keptHead) {
          out.push(cp);
          keptHead = true;
          continue;
        }
        if (isFinalNanpa) { out.push(cp); continue; }
        if (fullPositive && i === 2) {
          out.push(_NP_CP_EN);
          i = 3;
          continue;
        }
        if (drop.has(cp)) continue;
        out.push(cp);
      }
      rendered = out;
    }

    // Strip the scalar's own numeric wrapper. The coordinate tuple owns the
    // single semantic head/colon and final nanpa terminator.
    let start = 0;
    if (_NP_NUMERIC_CARTOUCHE_START_CPS.has(rendered[start])) start += 1;
    if (rendered[start] === _NP_CP_COLON || rendered[start] === _NP_CP_E ||
        rendered[start] === _NP_NANPA_LINJA_N_WORD_TO_CP["esun"]) start += 1;
    let end = rendered.length;
    if (end > start && rendered[end - 1] === _NP_CP_NANPA) end -= 1;
    const inner = rendered.slice(start, end);

    // Geographic ma: output is canonical signed latitude/longitude. Parsing
    // remains permissive (unsigned positive input is accepted), but rendering
    // always makes a non-negative component explicit: abbreviated uses en,
    // while full output uses nena en. General lon: coordinates remain
    // source-faithful and therefore never gain an implicit positive marker.
    if (forceExplicitPositive && _npCoordinateCapsSign(caps, opts) === "unsigned") {
      return abbreviated
        ? [_NP_CP_EN, ...inner]
        : [_NP_CP_NENA, _NP_CP_EN, ...inner];
    }
    return inner;
  }

  function _npCoordinateSemanticToInnerCodepoints(semantic, opts = {}, abbreviated = false) {
    if (!semantic || !_npCoordinateHeadIsValid(semantic.head) ||
        !_npCoordinateComponentCountIsValid(semantic.head, semantic.components?.length)) return null;
    const requestedHead = _npNumericCartoucheStartGlyphFromOpts(opts);
    const renderHead = resolveNumericCartoucheStartGlyph(requestedHead, semantic.head);
    const headCp = _NP_NANPA_LINJA_N_WORD_TO_CP[renderHead];
    if (headCp == null) return null;

    const out = [headCp, _NP_CP_COLON];
    for (let i = 0; i < semantic.components.length; i++) {
      const component = semantic.components[i];
      const inner = _npCoordinateComponentInnerCodepoints(
        component.caps,
        opts,
        abbreviated,
        semantic.head === "ma"
      );
      if (!inner || !inner.length) return null;
      if (i > 0) {
        if (abbreviated) out.push(_NP_CP_KIWEN);
        else out.push(_NP_CP_NENA, _NP_CP_E, _NP_CP_KIWEN, _NP_CP_E);
      }
      out.push(...inner);
    }
    out.push(_NP_CP_NANPA);
    return out;
  }

  function _npCoordinateSemanticToUniqueCode(semantic, opts = {}) {
    if (!semantic || !_npCoordinateHeadIsValid(semantic.head)) return null;
    const bodies = semantic.components.map(component => {
      const body = component.uniqueBody || _npCapsToCanonicalUniqueCodeForCoordinate(component.caps, opts).slice(2);
      if (semantic.head === "ma" && _npCoordinateCapsSign(component.caps, opts) === "unsigned") {
        return "e" + body;
      }
      return body;
    });
    return `#~${semantic.head}:(${bodies.join(",")})`;
  }

  function _npNanpaColonProperNameFromLegacy(rawLegacyName, { semanticStartGlyph = null } = {}) {
    let body = String(rawLegacyName ?? "").trim().toLowerCase();
    if (!body) return "";
    if (body.startsWith("ne")) body = body.slice(2).trimStart();
    else if (body.startsWith("n ene")) body = body.slice(2).trimStart();
    const words = body.split(/\s+/).filter(Boolean);
    if ((words[0] === "no" || words[0] === "ne") && words.length > 1) {
      words[0] += words[1];
      words.splice(1, 1);
    }
    const titled = words.map(word => word ? word[0].toUpperCase() + word.slice(1) : "").filter(Boolean);
    const semanticHead = normalizeNumericCartoucheStartGlyph(semanticStartGlyph);
    const properNameHead = semanticHead === "toki" ? "Toki" : (semanticHead === "suno" ? "Suno" : "Nanpa");
    return titled.length ? `${properNameHead} ${titled.join(" ")}` : "";
  }

  function _npTryParseGenericNumericStartGlyphWrapper(raw) {
    const source = String(raw ?? "").trim();
    if (!source) return null;

    const match = /^([A-Za-z][A-Za-z0-9_^<>]*):\(([^()\r\n]*)\)$/.exec(source);
    if (!match) return null;

    const rawHead = match[1];
    const head = _npResolveTpWordInputKey(rawHead);
    const headCp = _NP_WORD_TO_UCSUR_CP[head];
    if (!Number.isInteger(headCp)) return null;

    // A generic start marker must be an actual sitelen pona glyph, not a
    // punctuation/control helper that happens to have a textual alias.
    if (headCp < 0xF1900 || headCp > 0xF19FF ||
        (headCp >= 0xF1990 && headCp <= 0xF199E)) return null;

    const inner = String(match[2] ?? "");
    if (!inner.trim()) return null;
    return { source, rawHead, head, headCp, inner };
  }

  function _npApplyGenericNumericStartGlyph(parsed, wrapper) {
    if (!parsed || !wrapper || parsed.isCoordinate || parsed.isHex || parsed.isBinary || !parsed.caps) return null;
    const sourceCps = Array.from(parsed.innerCodepoints ?? parsed.ucsurCodepoints ?? []);
    if (!sourceCps.length) return null;

    const innerCodepoints = sourceCps.slice();
    innerCodepoints[0] = wrapper.headCp;
    const tpWords = _npCodepointsToWords(innerCodepoints);
    const codepoints = _npWrapCartouche(innerCodepoints);

    return {
      ...parsed,
      input: wrapper.source,
      wrappedNumericInput: wrapper.inner,
      // Explicitly headed numeric wrappers retain their head in the
      // semantic result and head-prefixed #~ output. Legacy value/type rules
      // for the wrapped expression remain unchanged.
      semanticStartGlyph: wrapper.head,
      headGlyph: wrapper.head,
      uniqueCode: numericHeadCodeFromLegacy(parsed.uniqueCode, wrapper.head, parsed.semanticKind),
      properName: String(parsed.properName || "").replace(/^Nanpa\b/, wrapper.head[0].toUpperCase() + wrapper.head.slice(1)),
      renderStartGlyph: wrapper.head,
      genericNumericStartGlyph: wrapper.head,
      ucsurCodepoints: innerCodepoints.slice(),
      innerCodepoints: innerCodepoints.slice(),
      codepoints,
      tpWords,
      words: tpWords.slice(),
      hexCodepoints: innerCodepoints.map(cp => Number(cp).toString(16).toUpperCase().padStart(4, "0")).join(" "),
      hexWithCartouche: codepoints.map(cp => Number(cp).toString(16).toUpperCase().padStart(4, "0")).join(" ")
    };
  }


  // RFC 3339 / extended ISO 8601 offset-qualified calendar timestamp input.
  // Timestamps are composites, never a single numeric cartouche. Fractional
  // seconds are kept as written, with no floating-point arithmetic or Ene
  // grouping. This recognizer does not claim three independent typed wrappers.
  function _npParseIsoTimestampParts(raw) {
    const source = String(raw ?? "").trim();
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}:\d{2})$/.exec(source);
    if (!m) return null;
    const date = m[1], time = m[2], offset = m[3] === "Z" ? "+00:00" : m[3];
    const [,month,day] = date.split("-").map(Number);
    // Project convention: February 29 is always accepted, regardless of year.
    // Other month/day boundaries remain validated as calendar components.
    const monthDays = [0,31,29,31,30,31,30,31,31,30,31,30,31];
    if (month < 1 || month > 12 || day < 1 || day > monthDays[month]) return null;
    const hour = Number(time.slice(0,2)), minute = Number(time.slice(3,5)), second = Number(time.slice(6,8));
    if (hour > 23 || minute > 59 || second > 59) return null;
    const offsetH = Number(offset.slice(1,3)), offsetM = Number(offset.slice(4,6));
    if (offsetH > 23 || offsetM > 59) return null;
    return { source, date, time, offset, wasZulu: m[3] === "Z" };
  }

  function _npBuildIsoTimestampResult(raw, opts = {}) {
    const iso = _npParseIsoTimestampParts(raw);
    if (!iso) return null;
    const components = [
      {head: "suno", type: "date", value: iso.date, parserInput: iso.date},
      {head: "tenpo", type: "time", value: iso.time, parserInput: iso.time},
      {head: "ilo", type: "time", value: iso.offset, parserInput: `ilo:(${iso.offset})`}
    ];
    const parsed = [];
    const componentCodes = [];
    for (const component of components) {
      const result = NanpaParser.parseNumber(component.parserInput, opts);
      if (!result?.innerCodepoints?.length || !result.properName) return null;
      if (component.head === "suno" && result.isDate !== true) return null;
      if (component.head === "tenpo" && result.isTime !== true) return null;
      if (component.head === "ilo" && (result.isTime !== true || result.headGlyph !== "ilo")) return null;
      const properName = String(result.properName).replace(/^Nanpa\b/, component.head[0].toUpperCase() + component.head.slice(1));
      const innerCodepoints = result.innerCodepoints.slice();
      componentCodes.push(result.uniqueCode);
      parsed.push({
        ...component, properName,
        caps: result.caps,
        innerCodepoints,
        codepoints: [_NP_CARTOUCHE_START_CP, ...innerCodepoints, _NP_CARTOUCHE_END_CP]
      });
    }
    // One composite abbreviation, with single-tilde component separators.
    // Preserve each component's established numeric code body unchanged.
    const codeBody = (componentCode, head) => {
      const code = String(componentCode || "");
      const typedPrefix = `#~${head}~`;
      if (code.startsWith(typedPrefix)) return code.slice(typedPrefix.length);
      if (code.startsWith("#~") && !code.slice(2).includes("~")) return code.slice(2);
      return null;
    };
    const bodies = componentCodes.map((code, index) => codeBody(code, components[index].head));
    if (bodies.some(body => !body || !/^[A-Za-z]+$/.test(body))) return null;
    const uniqueCode = `#~suno~${bodies[0]}~tenpo~${bodies[1]}~ilo~${bodies[2]}`;
    const enCp = _NP_WORD_TO_UCSUR_CP.en;
    const codepoints = [];
    for (let i=0; i<parsed.length; i++) {
      if (i) codepoints.push(enCp);
      codepoints.push(...parsed[i].codepoints);
    }
    return {
      input: iso.source,
      kind: "iso-timestamp", semanticKind: "timestamp", isTimestamp: true,
      isTime: false, isDate: false, isTimeLike: true,
      sourceFormat: "iso-8601-offset", date: iso.date, time: iso.time,
      offset: iso.offset, wasZulu: iso.wasZulu,
      components: parsed,
      uniqueCode,
      properName: parsed.map(x=>x.properName).join(" en "),
      displayValue: iso.source,
      // Three individually marked numeric cartouches and two ordinary en glyphs.
      codepoints,
      ucsurCodepoints: codepoints.slice(),
      tpWords: parsed.flatMap((part,i) => i ? ["en", ..._npCodepointsToWords(part.innerCodepoints)] : _npCodepointsToWords(part.innerCodepoints)),
      numericMode: opts.numericMode === "traditional" || opts.mode === "traditional" ? "traditional" : "uniform"
    };
  }

  // The component heads are fixed delimiters, not three independent code
  // inputs. Decode, validate, then rebuild one timestamp through the ISO path.
  function _npBuildCompositeTimestampCodeResult(raw, opts = {}) {
    const source = String(raw ?? "").trim();
    const m = /^#~suno~([A-Za-z]+)~tenpo~([A-Za-z]+)~ilo~([A-Za-z]+)$/.exec(source);
    if (!m || !_npNanpaColonParsingFromOpts(opts) || opts.enableTemporalNumericHeads === false) return null;
    const datePart = NanpaParser.parseNumber(`#~suno~${m[1]}`, opts);
    const timePart = NanpaParser.parseNumber(`#~tenpo~${m[2]}`, opts);
    const offsetPart = NanpaParser.parseNumber(`#~ilo~${m[3]}`, opts);
    if (!datePart?.isDate || datePart.headGlyph !== "suno" ||
        !timePart?.isTime || timePart.headGlyph !== "tenpo" ||
        !offsetPart?.isTime || offsetPart.headGlyph !== "ilo") return null;
    const date = String(datePart.displayValue || "").replace(/,/g, "-");
    const time = String(timePart.displayValue || "").replace(/,/g, ":");
    const offset = String(offsetPart.displayValue || "");
    const iso = _npBuildIsoTimestampResult(`${date}T${time}${offset}`, opts);
    if (!iso) return null;
    return {
      ...iso,
      input: source,
      sourceFormat: "timestamp-abbreviation",
      displayValue: `${date}T${time}${offset}`
    };
  }

  function buildLiteralNumberResult(source, syntax, opts, parserApi) {
    const isTail = !!syntax?.tail;
    if (!syntax || !isLiteralNumericHead(isTail ? syntax.tail : syntax.head)) return null;
    const baseOpts = { ...opts, enableLiteralNumericHeads: false, nanpaColonParsing: true,
      nanpaColonRendering: true, numericCartoucheStartGlyph: null, nasinNanpaPona: false };
    // The literal wrapper itself establishes the numeric context. A proper
    // name body therefore has an implicit Nanpa, but an explicitly written
    // Nanpa must not be duplicated. In particular, never parse a bare Ne...
    // proper name first: the ordinary compact-name grammar would consume Ne
    // as the opening marker rather than the explicit positive sign.
    const inner = syntax.inner.trim();
    const properBody = (syntax.format === 'literal-wrapper' || syntax.format === 'literal-tail-wrapper') &&
      /^[A-Z][a-z]*(?:[ \t]+[A-Z][a-z]*)*$/.test(inner) &&
      !/^Nanpa(?:[a-z]|[ \t]|$)/.test(inner);
    // Mixed/lower-case compact names starting Ne use the same context rule.
    // Preserve the established all-uppercase, unspaced raw-caps input syntax
    // (which uses NE as a technical opening token and NS for explicit plus).
    const compactNeBody = (syntax.format === 'literal-wrapper' || syntax.format === 'literal-tail-wrapper') && /^ne/i.test(inner) &&
      /^[A-Za-z]+(?:[ \t]+[A-Za-z]+)*$/.test(inner) && !/^[A-Z]+$/.test(inner);
    const nameBody = compactNeBody
      ? inner.split(/[ \t]+/).map(word => word[0].toUpperCase()+word.slice(1).toLowerCase()).join(' ')
      : inner;
    const numericInput = properBody || compactNeBody ? 'Nanpa ' + nameBody : inner;
    // A final e belongs to a full two-glyph digit, not a trailing
    // abbreviation separator. Preserve the full canonical reverse path.
    if ((syntax.format === 'literal-cartouche' || syntax.format === 'literal-tail-cartouche') && /\be\s+nanpa\s*\]$/i.test(inner)) {
      baseOpts.abbreviateNumericCartouches = false;
      baseOpts.numericCartoucheAbbreviation = false;
      baseOpts.abbreviatedNumericCartouches = false;
    }
    const base = parserApi.parseNumber(numericInput, baseOpts);
    // Tokenizable but semantically invalid names can return caps with a null
    // display value in the legacy parser. Do not claim such a wrapper.
    if (!base?.caps || base.displayValue == null || base.displayValue === '' || base.isDate || base.isTime || base.isCoordinate || base.isTimestamp || base.isBinary || base.isHex) return null;
    if (!base.innerCodepoints || base.innerCodepoints[0] !== _NP_WORD_TO_UCSUR_CP.nanpa || base.innerCodepoints[1] !== _NP_WORD_TO_UCSUR_CP[':']) return null;
    if (!String(base.uniqueCode || '').startsWith('#~') || !/^Nanpa\s+/.test(base.properName || '')) return null;
    const numericProperName = base.properName;
    const suppressLiteralNumericNanpaPrefix = opts.suppressLiteralNumericNanpaPrefix === true;
    const prefixWidth = suppressLiteralNumericNanpaPrefix ? 2 : 0;
    const literalNumericProperName = suppressLiteralNumericNanpaPrefix
      ? numericProperName.replace(/^Nanpa\s+/, '') : numericProperName;
    const conventionalValue = isTail ? base.displayValue + syntax.value : syntax.value + base.displayValue;
    if (isTail) {
      const tailCps=stringToCodepoints(syntax.tail);
      const innerCodepoints=[...base.innerCodepoints.slice(prefixWidth),...tailCps];
      const codepoints=_npWrapCartouche(innerCodepoints);
      const tpWords=[...base.tpWords.slice(prefixWidth),syntax.tail];
      return {...base,input:source,sourceFormat:syntax.format,headGlyph:'nanpa',
        semanticStartGlyph:'nanpa',renderStartGlyph:'nanpa',literalHead:null,isLiteralHead:false,
        literalTail:syntax.value,isLiteralTail:true,tailGlyph:syntax.tail,
        wrappedNumericInput:syntax.inner,numericProperName,conventionalValue,suppressLiteralNumericNanpaPrefix,
        uniqueCode:base.uniqueCode+'~'+syntax.tail,
        properName:'('+literalNumericProperName+'):'+syntax.tail,
        ucsurCodepoints:innerCodepoints.slice(),innerCodepoints,codepoints,
        numericBodyCodepoints:base.innerCodepoints.slice(),
        hexCodepoints:innerCodepoints.map(cp=>cp.toString(16).toUpperCase().padStart(4,"0")).join(" "),
        hexWithCartouche:codepoints.map(cp=>cp.toString(16).toUpperCase().padStart(4,"0")).join(" "),
        tpWords,words:tpWords.slice(),commonSitelenPonaCharacterNames:'['+tpWords.join(' ')+']',
        literalTailSpan:{start:base.innerCodepoints.length-prefixWidth,end:innerCodepoints.length}};
    }
    const headCps = stringToCodepoints(syntax.head);
    const bodyCps = base.innerCodepoints.slice(prefixWidth);
    const innerCodepoints = [...headCps, ...bodyCps];
    const codepoints = _npWrapCartouche(innerCodepoints);
    const tpWords = [syntax.head, ...base.tpWords.slice(prefixWidth)];
    return { ...base, input: source, sourceFormat: syntax.format,
      headGlyph: syntax.head, semanticStartGlyph: syntax.head, renderStartGlyph: syntax.head,
      literalHead: syntax.value, isLiteralHead: true, literalTail:null,isLiteralTail:false,
      numericProperName, conventionalValue, suppressLiteralNumericNanpaPrefix,
      wrappedNumericInput: syntax.inner,
      uniqueCode: '#~' + syntax.head + '~' + base.uniqueCode.slice(2),
      properName: syntax.head + ':(' + literalNumericProperName + ')',
      ucsurCodepoints: innerCodepoints.slice(), innerCodepoints, codepoints,
      numericBodyCodepoints: base.innerCodepoints.slice(),
      hexCodepoints: innerCodepoints.map(cp=>cp.toString(16).toUpperCase().padStart(4,'0')).join(' '),
      hexWithCartouche: codepoints.map(cp=>cp.toString(16).toUpperCase().padStart(4,'0')).join(' '),
      tpWords, words: tpWords.slice(),
      commonSitelenPonaCharacterNames: '[' + tpWords.join(' ') + ']',
      literalHeadSpan: { start: 0, end: headCps.length }
    };
  }

  const NanpaParser = Object.freeze({
  parseIsoTimestamp(input, opts = {}) {
    return _npBuildIsoTimestampResult(input, opts);
  },
  parseNumber(input, opts = {}) {
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional"))
      ? "traditional"
      : "uniform";
    const mixedStyle = (opts.mixedStyle === "long") ? "long" : "short";
    const relaxedParsing = _npRelaxedParsingFromOpts(opts);
    const relaxedRendering = _npRelaxedRenderingFromOpts(opts);

    if (input == null || String(input).trim() === "") return null;
    const originalInput = String(input).trim();
    let s = originalInput;
    const marked = s.startsWith(String.fromCodePoint(_NP_CARTOUCHE_START_CP)) && s.endsWith(String.fromCodePoint(_NP_CARTOUCHE_END_CP));
    const q = readMixedLiteral(s, marked ? 2 : 0);
    // Round-trip both legacy colon-bearing and new colonless mixed UCSUR
    // numeric streams. ASCII external wrappers keep their mandatory colon.
    const mixedBodyWords = text => {
      const cps=stringToCodepoints(text), words=[];
      for (const cp of cps) {
        if ([0xBC,0xBD,0xBE,0x2153,0x2154].includes(cp)) {
          if (!words.length || /[¼⅓½⅔¾]$/.test(words.at(-1))) return null;
          words[words.length-1]+=String.fromCodePoint(cp); continue;
        }
        if (cp<_NP_TP_UCSUR_MIN || cp>_NP_TP_UCSUR_MAX) return null;
        const word=cp===_NP_CP_COLON?':':_npCodepointsToWords([cp])[0];
        if (!word) return null;
        words.push(word);
      }
      return words.length?words:null;
    };
    if (q?.valid) {
      const words=mixedBodyWords(s.slice(q.end, marked ? -2 : undefined));
      if (words) s='['+q.head+' '+words.join(' ')+']';
    }

    if (!q && s.includes('"')) {
      const rawBody=marked ? s.slice(2,-2) : s;
      const quoteIndex=rawBody.indexOf('"');
      const tail=readMixedLiteral(rawBody,quoteIndex);
      const words=mixedBodyWords(rawBody.slice(0,quoteIndex));
      if (tail?.valid && tail.end===rawBody.length && words) s='['+words.join(' ')+' '+tail.head+']';
    }
    // A numeric export may also be supplied as its ordinary UCSUR stream.
    // Translate complete glyph runs, never arbitrary quoted or Latin text.
    if (!s.includes('"') && (marked || s.codePointAt(0)===_NP_WORD_TO_UCSUR_CP.nanpa)) {
      const words=mixedBodyWords(marked ? s.slice(2,-2) : s);
      if (words && /^nanpa$/i.test(words[0].replace(/[¼⅓½⅔¾]$/u,''))) {
        s='['+words.join(' ')+']';
      }
    }
    if (opts.enableLiteralNumericHeads !== false && _npNanpaColonParsingFromOpts(opts)) {
      const syntax = readLiteralNumericSyntax(s);
      if (syntax) {
        // An existing complete scalar, scientific notation, date or enabled
        // binary/hex form has priority over the new conventional suffix grammar.
        if (syntax.format === 'literal-tail-conventional') {
          const ordinary=this.parseNumber(s,{...opts,enableLiteralNumericHeads:false});
          if (ordinary) return ordinary;
        }
        return buildLiteralNumberResult(originalInput, syntax, opts, this);
      }
    }
    // The explicit terminal e in a full ordinary cartouche has the same
    // disambiguation rule as in literal-headed/tailed cartouches. Do not
    // reinterpret a full exported digit as an abbreviated grouping spacer.
    if (/^\[\s*nanpa\s*:/i.test(stripMixedBodyScales(s)) && /\be\s+nanpa\s*\]$/i.test(stripMixedBodyScales(s))) {
      opts={...opts,abbreviateNumericCartouches:false,numericCartoucheAbbreviation:false,abbreviatedNumericCartouches:false};
    }
    // A complete single-tilde code is one timestamp, not three independent
    // scalar codes. Standalone #~suno~/#~tenpo~/#~ilo~ inputs are unchanged.
    if (s.startsWith("#~suno~") && s.includes("~tenpo~")) {
      return _npBuildCompositeTimestampCodeResult(s, opts);
    }

    // Only a complete, offset-qualified ISO timestamp takes the composite path.
    // Plain numeric date/time/offset inputs retain their independent grammar.
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      return _npBuildIsoTimestampResult(s, opts);
    }

    const coordinateSemantic = _npTryParseCoordinateInput(s, {
      ...opts,
      numericMode: mode,
      mixedStyle
    });
    if (coordinateSemantic) {
      const fullInner = _npCoordinateSemanticToInnerCodepoints(coordinateSemantic, {
        ...opts,
        numericMode: mode,
        abbreviateNumericCartouches: false
      }, false);
      const abbreviatedInner = _npCoordinateSemanticToInnerCodepoints(coordinateSemantic, {
        ...opts,
        numericMode: mode,
        abbreviateNumericCartouches: true
      }, true);
      if (!fullInner || !fullInner.length || !abbreviatedInner || !abbreviatedInner.length) return null;

      const tpWords = _npCodepointsToWords(fullInner);
      const abbreviatedWords = _npCodepointsToWords(abbreviatedInner);
      const uniqueCode = _npCoordinateSemanticToUniqueCode(coordinateSemantic, opts);
      const componentValues = coordinateSemantic.components.map(component => component.displayValue);
      const displayValue = componentValues.every(value => value != null)
        ? `${coordinateSemantic.head}:(${componentValues.join(", ")})`
        : null;
      const codepoints = _npWrapCartouche(fullInner);
      return {
        input: s,
        kind: coordinateSemantic.kind,
        semanticKind: coordinateSemantic.semanticKind,
        coordinateHead: coordinateSemantic.head,
        semanticStartGlyph: coordinateSemantic.head,
        renderStartGlyph: tpWords[0] || coordinateSemantic.head,
        sourceFormat: coordinateSemantic.sourceFormat,
        form: coordinateSemantic.form || null,
        isCoordinate: true,
        isLatLong: coordinateSemantic.head === "ma",
        dimensions: coordinateSemantic.components.length,
        components: coordinateSemantic.components.map(component => ({ ...component })),
        componentCaps: coordinateSemantic.components.map(component => component.caps),
        componentValues,
        precision: coordinateSemantic.components.map(component => component.decimalPlaces),
        caps: null,
        properName: null,
        uniqueCode,
        displayValue,
        ucsurCodepoints: fullInner.slice(),
        abbreviatedUcsurCodepoints: abbreviatedInner.slice(),
        hexCodepoints: codepointsToHexString(fullInner),
        hexWithCartouche: codepointsToHexString(codepoints),
        tpWords,
        abbreviatedWords,
        words: tpWords.slice(),
        isTime: false,
        isDate: false,
        isTimeLike: false,
        innerCodepoints: fullInner.slice(),
        codepoints,
        numericMode: mode
      };
    }

    const candidateGenericWrapper = _npNanpaColonParsingFromOpts(opts)
      ? _npTryParseGenericNumericStartGlyphWrapper(s) : null;
    const genericStartGlyphWrapper = candidateGenericWrapper &&
      (opts.enableGenericNumericStartGlyphSyntax === true ||
       temporalNumericHeadEnabled(candidateGenericWrapper.head, opts.enableTemporalNumericHeads !== false))
        ? candidateGenericWrapper : null;
    if (genericStartGlyphWrapper) {
      // Parse the interior as a complete ordinary numeric expression. The
      // wrapper is presentation-only: date/time/number semantics and the
      // numeric value remain exactly those of the inner expression.
      const wrapperHead = genericStartGlyphWrapper.head;
      const wrapperValue = genericStartGlyphWrapper.inner.trim();
      if (wrapperHead === "sitelen" && !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(wrapperValue)) return null;
      if (wrapperHead === "ilo" && /^[-+]?\d{2}:\d{2}$/.test(wrapperValue)) {
        const offsetCaps = _npIloOffsetStringToCaps(wrapperValue, opts);
        if (!offsetCaps) return null;
        const plain = this.parseNumber(offsetCaps, opts);
        if (!plain?.properName) return null;
        const typed = this.parseNumber(plain.properName.replace(/^Nanpa /, "Ilo "), opts);
        if (!typed || typed.semanticKind !== "time") return null;
        return { ...typed, input: s, wrappedNumericInput: wrapperValue,
          renderStartGlyph: "ilo", genericNumericStartGlyph: "ilo" };
      }
      const innerParsed = this.parseNumber(wrapperValue,
        wrapperHead === "sitelen" ? { ...opts, groupFractionTriplets: false } : opts);
      if (temporalNumericHeadEnabled(wrapperHead) &&
          (innerParsed?.isDate || innerParsed?.isTime)) return null;
      const wrapped = _npApplyGenericNumericStartGlyph(innerParsed, genericStartGlyphWrapper);
      if (wrapped) return wrapped;
      return null;
    }

    if (opts.enableBinaryParsing === true || opts.enableBinaryRendering === true) {
      const binarySemantic = parseCompleteBinaryInput(s, {
        relaxedParsing,
        preferAbbreviated: _npAbbreviateNumericCartouchesFromOpts(opts)
      });
      if (binarySemantic) {
        const tpWords = binarySemanticToTpWords(binarySemantic, { abbreviated: false, mode, relaxedRendering, startGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
        const abbreviatedWords = binarySemanticToTpWords(binarySemantic, { abbreviated: true, mode, relaxedRendering, startGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
        const ucsurCodepoints = tpWords ? binaryTpWordsToCodepoints(tpWords) : null;
        const abbreviatedUcsurCodepoints = abbreviatedWords ? binaryTpWordsToCodepoints(abbreviatedWords) : null;
        if (!ucsurCodepoints || !ucsurCodepoints.length) return null;
        const properName = binarySemanticToProperName(binarySemantic, { relaxedRendering });
        const prefix = binarySemanticToCanonicalPrefix(binarySemantic);
        const codepoints = [_NP_CARTOUCHE_START_CP, ...ucsurCodepoints, _NP_CARTOUCHE_END_CP];
        return {
          input: s, kind: "binary", numberBase: 2, isBinary: true, caps: null, properName, uniqueCode: prefix, displayValue: prefix,
          binaryDigits: binarySemantic.digits, binaryParts: binarySemantic.parts.map(part => ({ ...part })),
          ucsurCodepoints, abbreviatedUcsurCodepoints: abbreviatedUcsurCodepoints || [],
          hexCodepoints: ucsurCodepoints.map(cp => cp.toString(16).toUpperCase().padStart(4, "0")).join(" "),
          hexWithCartouche: codepoints.map(cp => cp.toString(16).toUpperCase().padStart(4, "0")).join(" "),
          tpWords, abbreviatedWords: abbreviatedWords || [], words: tpWords.slice(), isTime: false, isDate: false, isTimeLike: false,
          innerCodepoints: ucsurCodepoints.slice(), codepoints, numericMode: mode
        };
      }
    }

    if (opts.enableHexParsing === true) {
      const hexSemantic = parseCompleteHexInput(s, {
        relaxedParsing,
        preferAbbreviated: _npAbbreviateNumericCartouchesFromOpts(opts)
      });
      if (hexSemantic) {
        const tpWords = hexSemanticToTpWords(hexSemantic, {
          abbreviated: false,
          mode,
          relaxedRendering,
          startGlyph: _npNumericCartoucheStartGlyphFromOpts(opts)
        });
        const abbreviatedWords = hexSemanticToTpWords(hexSemantic, {
          abbreviated: true,
          mode,
          relaxedRendering,
          startGlyph: _npNumericCartoucheStartGlyphFromOpts(opts)
        });
        const ucsurCodepoints = tpWords ? hexTpWordsToCodepoints(tpWords) : null;
        const abbreviatedUcsurCodepoints = abbreviatedWords ? hexTpWordsToCodepoints(abbreviatedWords) : null;
        if (!ucsurCodepoints || !ucsurCodepoints.length) return null;
        const properName = hexSemanticToProperName(hexSemantic, { relaxedRendering });
        const hash = hexSemanticToCanonicalHash(hexSemantic);
        const codepoints = [_NP_CARTOUCHE_START_CP, ...ucsurCodepoints, _NP_CARTOUCHE_END_CP];
        return {
          input: s,
          kind: "hex",
          numberBase: 16,
          isHex: true,
          caps: null,
          properName,
          uniqueCode: hash,
          displayValue: hash,
          hexDigits: hexSemantic.digits,
          hexParts: hexSemantic.parts.map(part => ({ ...part })),
          ucsurCodepoints,
          abbreviatedUcsurCodepoints: abbreviatedUcsurCodepoints || [],
          hexCodepoints: ucsurCodepoints.map(cp => cp.toString(16).toUpperCase().padStart(4, "0")).join(" "),
          hexWithCartouche: codepoints.map(cp => cp.toString(16).toUpperCase().padStart(4, "0")).join(" "),
          tpWords,
          abbreviatedWords: abbreviatedWords || [],
          words: tpWords.slice(),
          isTime: false,
          isDate: false,
          isTimeLike: false,
          innerCodepoints: ucsurCodepoints.slice(),
          codepoints,
          numericMode: mode
        };
      }
    }

    function splitCapsLetters(caps) {
      if (caps == null) throw new Error("caps must be a string");
      const s0 = String(caps).trim().toUpperCase();
      if (!s0) return "";
      if (s0.length < 3 || !s0.startsWith("NE") || !s0.endsWith("N")) {
        throw new Error(`Not a valid nanpa-caps label: "${caps}"`);
      }

      const hasOkSuffix = s0.length >= 3 && s0.slice(-3, -1) === "OK";
      const mainS = hasOkSuffix ? (s0.slice(0, -3) + "N") : s0;

      let outStr = "";
      let i = 0;
      const end = mainS.length - 1;

      if (end % 2 !== 0) throw new Error(`Malformed caps (odd pair area) in "${caps}"`);

      while (i < end) {
        if (i + 2 > end) throw new Error(`Malformed caps at position ${i} in "${caps}"`);
        const pair = mainS.slice(i, i + 2);
        const nextPair = (i + 4 <= end) ? mainS.slice(i + 2, i + 4) : null;

        if (pair === "NE" && nextPair === "NO" && i === 0) { outStr += "neno "; i += 4; continue; }
        if (pair === "NE" && nextPair === "NS" && i === 0) { outStr += "nene "; i += 4; continue; }
        if (pair === "NE" && nextPair === "NE") { outStr += "n "; outStr += "ene "; i += 4; continue; }
        if (pair === "NO" && nextPair === "NE" && i > 0) { outStr += "n "; outStr += "one "; i += 4; continue; }

        if (pair === "NO" && nextPair === "KO" && i > 0) {
          outStr += "n ";
          outStr += "oko";
          if ((i + 4) < end) outStr += " ";
          i += 4; continue;
        }

        if (pair === "NE" && nextPair === "KO" && i > 0) {
          outStr += "n ";
          outStr += "eko";
          if ((i + 4) < end) outStr += " ";
          i += 4; continue;
        }

        if (pair === "NO" && nextPair === "NO" && i > 0) {
          outStr += "n ";
          outStr += "o";
          let countNo = 1; let j = i;
          while ((j + 6) <= end && mainS.slice(j + 4, j + 6) === "NO") { countNo++; j += 2; }
          outStr += "no".repeat(countNo);
          if ((i + 2 * countNo) < end) outStr += " ";
          i += 2 + 2 * countNo; continue;
        }

        if (pair === "NE" && nextPair === "KE") {
          outStr += "n ";
          let countKe = 1; let j = i;
          while ((j + 6) <= end && mainS.slice(j + 4, j + 6) === "KE") { countKe++; j += 2; }
          outStr += _npMagnitudeKeProperNameFragment(countKe);
          if ((i + 2 * countKe) < end) outStr += " ";
          i += 2 + 2 * countKe; continue;
        }

        if (pair === "OK") {
          if (i > 0 && !/\s$/.test(outStr)) outStr += " ";
          if (i > 0) outStr += "n ";
          outStr += "oke";
        } else {
          outStr += pair.toLowerCase();
        }
        i += 2;
      }

      outStr = outStr.replace(/\s+n(?=\s|$)/g, "n").trim();
      outStr += "n";

      if (hasOkSuffix) outStr += " oken";

      return outStr;
    }

    function titleCaseCapsLabel(str) {
      return String(str ?? "").trim().split(/\s+/).filter(Boolean)
        .map(w => w.length === 1 ? w.toUpperCase() : (w[0].toUpperCase() + w.slice(1)))
        .join(" ");
    }

    function latinNameToUniqueCode(latinName) {
      const s = String(latinName ?? "");
      const noSpaces = s.replace(/\s+/g, "");
      const withoutNE = noSpaces.replace(/[nNeE]/g, "");
      const up = withoutNE.toUpperCase();
      const styled = up.replace(/O/g, "o").replace(/K/g, "k");
      return "#~" + styled;
    }

    function capsToCanonicalUniqueCode(caps, opts = {}, structuredKind = null) {
      const canonicalCaps = _npCanonicalizeScientificCaps(caps);
      let tokens;
      try { tokens = _npTokenizeNanpaCaps(canonicalCaps, opts); }
      catch { return latinNameToUniqueCode(titleCaseCapsLabel(_npSplitFinalHundredIninWords(splitCapsLetters(canonicalCaps), opts))); }

      const parts = [];
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "NE") {
          if (i === 0 && tokens[i + 1] === "NS") {
            parts.push("e");
            i += 1;
            continue;
          }
          let j = i;
          while (j < tokens.length && tokens[j] === "NE") j++;
          const count = j - i;
          const nextToken = tokens[j];

          // Pair every available NE as one no-value spacer. When an odd NE
          // remains immediately before KO, that final NE+KO is scientific EKO.
          const spacerCount = Math.floor(count / 2);
          if (spacerCount > 0) parts.push("ee".repeat(spacerCount));

          if ((count % 2) === 1 && nextToken === "KO") {
            parts.push("eko");
            i = j; // consume the KO as part of EKO
          } else {
            i = j - 1; // leave the following non-NE token for the main loop
          }
          continue;
        }
        if (t === "N") continue;
        if (_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]) {
          parts.push(_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]);
          continue;
        }
        if (t === "NO") { parts.push("o"); continue; }
        if (t === "NONO") { parts.push("oo"); continue; }
        if (t === "NONONO") { parts.push("ooo"); continue; }
        if (t === "NOKO") { parts.push("oko"); continue; }
        if (t === "KO") { parts.push("ko"); continue; }
        if (t === "KE") { parts.push("k"); continue; }
        if (t === "KEKE") { parts.push("kk"); continue; }
        if (t === "KEKEKE") { parts.push("kkk"); continue; }
        if (t === "OK") { parts.push("ok"); continue; }
      }
      const body = parts.join("");
      return structuredKind === "date-yearless" ? ("#~k" + body) : ("#~" + body);
    }

    function codepointsToHexString(codepoints) {
      return Array.from(codepoints ?? [])
        .map(cp => cp.toString(16).toUpperCase().padStart(4, "0"))
        .join(" ");
    }

    function withCartoucheMarkers(codepoints) {
      return [_NP_CARTOUCHE_START_CP, ...Array.from(codepoints ?? []), _NP_CARTOUCHE_END_CP];
    }

    function decodeSegmentTokensToString(segmentTokens, decodeOpts = {}) {
      if (!segmentTokens) return null;
      const intEneSep    = decodeOpts.intEneSep    != null ? String(decodeOpts.intEneSep)    : ",";
      const intGroupSep  = decodeOpts.intGroupSep  != null ? String(decodeOpts.intGroupSep)  : ",";
      const fracEneSep   = decodeOpts.fracEneSep   != null ? String(decodeOpts.fracEneSep)   : "_";
      const fracGroupSep = decodeOpts.fracGroupSep != null ? String(decodeOpts.fracGroupSep) : "_";

      const tokens = Array.from(segmentTokens);
      let i = 0;
      const end = tokens.length;
      let positive = false;
      let neg = false;

      if (i < end && tokens[i] === "NS") {
        positive = true;
        i++;
      }
      if (i < end && tokens[i] === "NO" && !(i + 1 < end && tokens[i + 1] === "NE")) {
        neg = true;
        i++;
      }

      let kind = "int";
      let intStr = "";
      let fracStr = "";
      let suffixKeCount = 0;

      const appendInt = ch => { intStr += ch; };
      const appendFrac = ch => { fracStr += ch; };
      const ensureIntNonEmpty = () => { if (!intStr) intStr = "0"; };
      const keTokenCount = (t) => (t === "KE") ? 1 : (t === "KEKE") ? 2 : (t === "KEKEKE") ? 3 : 0;

      function appendSep(isEne) {
        const sep = kind === "int"
          ? (isEne ? intEneSep : intGroupSep)
          : (isEne ? fracEneSep : fracGroupSep);

        if (kind === "int") {
          if (!intStr) return;
          if (!intStr.endsWith(sep)) intStr += sep;
        } else {
          if (!fracStr) return;
          if (!fracStr.endsWith(sep)) fracStr += sep;
        }
      }

      while (i < end) {
        const t = tokens[i];

        if (_NP_TOKEN_TO_DIGIT_CHAR[t] != null) {
          if (kind === "int") appendInt(_NP_TOKEN_TO_DIGIT_CHAR[t]);
          else appendFrac(_NP_TOKEN_TO_DIGIT_CHAR[t]);
          i++;
          continue;
        }

        if (t === "NO" && i + 1 < end && tokens[i + 1] === "NE") {
          if (kind !== "int") return null;
          ensureIntNonEmpty();
          kind = "frac";
          i += 2;
          continue;
        }

        if (t === "NE" && i + 1 < end && tokens[i + 1] === "NE") {
          appendSep(true);
          i += 2;
          continue;
        }

        if (t === "NE" && i + 1 < end) {
          let j = i + 1;
          let count = 0;
          while (j < end) {
            const c = keTokenCount(tokens[j]);
            if (!c) break;
            count += c;
            j++;
          }
          if (count > 0) {
            if (j < end && _NP_TOKEN_TO_DIGIT_CHAR[tokens[j]] != null) {
              appendSep(false);
              i = j;
              continue;
            }
            suffixKeCount += count;
            i = j;
            continue;
          }
          return null;
        }

        if (keTokenCount(t) > 0) return null;
        return null;
      }

      ensureIntNonEmpty();
      const suffix =
        suffixKeCount === 1 ? "k" :
        suffixKeCount === 2 ? "M" :
        suffixKeCount === 3 ? "B" :
        suffixKeCount === 4 ? "T" :
        suffixKeCount > 4 ? `×1000^${suffixKeCount}` :
        "";

      const sign = neg ? "-" : (positive ? "+" : "");
      if (kind === "frac") return sign + intStr + "." + (fracStr || "0") + suffix;
      return sign + intStr + suffix;
    }

    function decodeCapsToDisplayValue(caps, decodeOpts = {}) {
      if (!caps) return null;
      let tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase(), opts);
      if (tokens.length < 2 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;

      let hasPercent = false;
      const lastIdx = tokens.length - 1;
      if (lastIdx - 1 >= 0 && tokens[lastIdx - 1] === "OK") {
        hasPercent = true;
        tokens = tokens.slice(0, lastIdx - 1).concat(["N"]);
      }

      const finalNIdx = tokens.length - 1;

      const mixedIdx = (() => {
        const ni = tokens.indexOf("NONONO");
        const nk = tokens.indexOf("NOKO");
        if (ni < 0) return nk;
        if (nk < 0) return ni;
        return Math.min(ni, nk);
      })();

      if (mixedIdx >= 0) {
        const fracIdx = tokens.indexOf("NONO", mixedIdx + 1);
        if (fracIdx < 0) return null;
        const intStr = decodeSegmentTokensToString(tokens.slice(1, mixedIdx), decodeOpts);
        const numStr = decodeSegmentTokensToString(tokens.slice(mixedIdx + 1, fracIdx), decodeOpts);
        const denStr = decodeSegmentTokensToString(tokens.slice(fracIdx + 1, finalNIdx), decodeOpts);
        if (!intStr || !numStr || !denStr) return null;
        const base = `${intStr}+${numStr}/${denStr}`;
        return hasPercent ? (base + "%") : base;
      }

      const fracIdx = tokens.indexOf("NONO");
      if (fracIdx >= 0) {
        const numStr = decodeSegmentTokensToString(tokens.slice(1, fracIdx), decodeOpts);
        const denStr = decodeSegmentTokensToString(tokens.slice(fracIdx + 1, finalNIdx), decodeOpts);
        if (!numStr || !denStr) return null;
        const base = `${numStr}/${denStr}`;
        return hasPercent ? (base + "%") : base;
      }

      const scientificMarker = _npFindScientificMarker(tokens, 1, finalNIdx);

      if (scientificMarker && scientificMarker.index > 1) {
        const mantissaStr = decodeSegmentTokensToString(tokens.slice(1, scientificMarker.index), decodeOpts);
        const exponentStr = decodeSegmentTokensToString(tokens.slice(scientificMarker.index + scientificMarker.length, finalNIdx), decodeOpts);
        if (!mantissaStr || !exponentStr) return null;
        const base = `${mantissaStr}e${exponentStr}`;
        return hasPercent ? (base + "%") : base;
      }

      const base = decodeSegmentTokensToString(tokens.slice(1, finalNIdx), decodeOpts);
      if (!base) return null;
      return hasPercent ? (base + "%") : base;
    }

    let caps = null;
    let structuredKind = null;
    let semanticStartGlyph = null;
    let explicitHead = null;
    try {
      const typedColonCartouche = _npTryParseTypedNanpaColonCartouche(s, opts);
      const colonCartoucheCaps = typedColonCartouche?.caps || null;
      const typedNumericProperName = _npTypedNumericProperNameToInfo(s, {
        ...opts,
        relaxedNanpaLinjanParsing: relaxedParsing
      });
      const typedDateTimeProperName = _npTypedDateTimeProperNameToInfo(s, {
        ...opts,
        relaxedNanpaLinjanParsing: relaxedParsing
      });
      if (!caps && colonCartoucheCaps) {
        caps = colonCartoucheCaps;
        explicitHead = typedColonCartouche?.head || null;
        semanticStartGlyph = typedColonCartouche?.semanticStartGlyph || null;
        if (typedColonCartouche?.semanticKind === "date") structuredKind = typedColonCartouche.dateKind === "yearless" ? "date-yearless" : "date";
        else if (typedColonCartouche?.semanticKind === "time") structuredKind = "time";
      }
      const dateParts = _npTryParseDateParts(s);
      const dateCaps = dateParts ? _npDateStrToNanpaCaps(s, opts) : null;
      const timeCaps = (dateCaps == null) ? _npTimeStrToNanpaCaps(s, opts) : null;

      // A mixed/title-case proper name beginning with contiguous Nene... is the
      // explicit leading-plus form. Prefer that interpretation over the raw
      // caps shorthand, because an attached form such as "Nenewan" otherwise
      // also happens to look like the caps string NENEWAN. Keep an all-uppercase
      // unspaced token available as explicit raw-caps input for compatibility.
      const preferLeadingPlusProperName =
        /^nene/i.test(s) &&
        !/^[A-Z]+$/.test(s) &&
        _npIsValidNanpaLinjanProperName(s, { ...opts, relaxedNanpaLinjanParsing: relaxedParsing });

      if (caps) {
        // already parsed from a structured source form
      } else if (typedNumericProperName?.caps) {
        caps = typedNumericProperName.caps;
        explicitHead = typedNumericProperName.head;
        semanticStartGlyph = typedNumericProperName.semanticStartGlyph;
        if (typedNumericProperName.semanticKind === "time") structuredKind = "time";
      } else if (typedDateTimeProperName?.caps) {
        caps = typedDateTimeProperName.caps;
        explicitHead = typedDateTimeProperName.head;
        semanticStartGlyph = typedDateTimeProperName.semanticStartGlyph || null;
        structuredKind = typedDateTimeProperName.semanticKind === "date"
          ? (typedDateTimeProperName.dateKind === "yearless" ? "date-yearless" : "date")
          : (typedDateTimeProperName.semanticKind === "time" ? "time" : null);
      } else if (preferLeadingPlusProperName) {
        caps = _npProperNameToCaps(s, { ...opts, relaxedNanpaLinjanParsing: relaxedParsing });
        if (!caps) return null;
      } else if (_npLooksLikeNanpaCaps(s)) {
        caps = s.toUpperCase();
      } else if (dateCaps != null) {
        caps = dateCaps;
        structuredKind = dateParts?.yearless ? "date-yearless" : "date";
      } else if (timeCaps != null) {
        caps = timeCaps;
        structuredKind = "time";
      } else if (_npIsValidNanpaLinjanProperName(s, { ...opts, relaxedNanpaLinjanParsing: relaxedParsing })) {
        caps = _npProperNameToCaps(s, { ...opts, relaxedNanpaLinjanParsing: relaxedParsing });
        if (!caps) return null;
      } else {
        const parsed = _npTryParseNanpaLinjanNumberCodeToCaps(s, opts);
        if (parsed?.caps) {
          caps = parsed.caps;
          explicitHead = parsed.head || null;
          semanticStartGlyph = parsed.semanticStartGlyph || null;
          if (parsed.semanticKind === "date") structuredKind = parsed.dateKind === "yearless" ? "date-yearless" : "date";
          else if (parsed.semanticKind === "time") structuredKind = "time";
        }
        else caps = _npDecimalStringToCaps(s, {
          thousandsChar: ",",
          groupFractionTriplets: true,
          fractionGroupSize: 3,
          ...opts,
          mixedStyle
        });
      }
    } catch {
      return null;
    }

    if (!caps) return null;
    caps = _npCanonicalizeScientificCaps(caps);
    if (_npNanpaCapsIsValidTime(caps, opts)) caps = _npNormalizeTimeNegativeZeroCaps(caps, opts);

    try {
      const tokens = _npTokenizeNanpaCaps(caps, opts);
      const capsIsDate = _npNanpaCapsIsValidDate(caps, opts);
      const capsIsTime = _npNanpaCapsIsValidTime(caps, opts);
      const isExplicitDate = structuredKind === "date" || structuredKind === "date-yearless";
      const isDate = explicitHead === "sitelen" ? false : isExplicitDate
        ? true
        : structuredKind === "time"
          ? false
          : capsIsDate;
      const isTime = explicitHead === "sitelen" ? false : structuredKind === "time"
        ? true
        : isExplicitDate
          ? false
          : (!capsIsDate && capsIsTime);
      const isTimeLike = isDate || isTime;
      const hasOk = tokens.includes("OK");
      const tokensNoOk = tokens.filter(t => t !== "OK");

      const semanticKind = isDate ? "date" : (isTime ? "time" : null);
      let tpWords = _npNanpaCapsTokensToTpWords(tokensNoOk, {
        mode,
        relaxedRendering,
        nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts),
        semanticKind,
        semanticStartGlyph,
        numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts)
      });
      if (isTimeLike) tpWords = _npReplaceTimeSeparatorsTpWords(tpWords, mode);

      if (hasOk) {
        const suffixWords = (mode === "uniform")
          ? ["nena", "open", "kipisi", "e"]
          : ["noka", "open", "kipisi", "e"];
        const out = tpWords.slice();
        const lastNanpaIdx = out.lastIndexOf("nanpa");
        if (lastNanpaIdx >= 0) out.splice(lastNanpaIdx, 0, ...suffixWords);
        else out.push(...suffixWords);
        tpWords = out;
      }

      const ucsurCodepoints = tpWords.map(w => {
        const cp = _NP_WORD_TO_UCSUR_CP[String(w).toLowerCase()];
        if (cp == null) throw new Error(`No UCSUR code point for word "${w}"`);
        return cp;
      });

      const properNameCaps = _npCapsForOutputRendering(caps, {
        ...opts,
        relaxedNanpaLinjanRendering: relaxedRendering
      });
      const legacyProperNameRaw = _npSplitFinalHundredIninWords(splitCapsLetters(properNameCaps), {
        relaxedNanpaLinjanParsing: relaxedParsing || relaxedRendering
      });
      let properName = (semanticStartGlyph === "toki" || _npNanpaColonRenderingFromOpts(opts))
        ? _npNanpaColonProperNameFromLegacy(legacyProperNameRaw, { semanticStartGlyph })
        : titleCaseCapsLabel(legacyProperNameRaw);
      // New typed scalar proper names retain their opening head in output.
      if (explicitHead && explicitHead !== "nanpa" &&
          !(explicitHead === "suno" && semanticKind === "date") &&
          !(explicitHead === "tenpo" && semanticKind === "time")) {
        properName = properName.replace(/^Nanpa\b/, explicitHead[0].toUpperCase() + explicitHead.slice(1));
      }
      const inferredHead = semanticKind === "date" ? "suno" : (semanticKind === "time" ? "tenpo" : "nanpa");
      const headGlyph = explicitHead || semanticStartGlyph || inferredHead;
      const uniqueCode = numericHeadCodeFromLegacy(capsToCanonicalUniqueCode(caps, opts, structuredKind), headGlyph, semanticKind);
      const hexCodepoints = codepointsToHexString(ucsurCodepoints);
      const hexWithCartouche = codepointsToHexString(withCartoucheMarkers(ucsurCodepoints));
      const yearlessParts = structuredKind === "date-yearless" ? _npNanpaCapsDecodeYearlessDateStrict(caps, opts) : null;
      const iloOffset = explicitHead === "ilo" && isTime ? _npDecodeIloOffsetCaps(caps, opts) : null;
      const displayValue = yearlessParts
        ? `--${yearlessParts.mmStr}-${yearlessParts.ddStr}`
        : iloOffset ? iloOffset.displayValue : decodeCapsToDisplayValue(caps, opts);

      return {
        input: s,
        caps,
        properName,
        uniqueCode,
        headGlyph,
        ucsurCodepoints,
        hexCodepoints,
        hexWithCartouche,
        tpWords,
        words: tpWords.slice(),
        displayValue,
        isTime,
        isDate,
        semanticKind: semanticKind || null,
        semanticStartGlyph: semanticStartGlyph || null,
        isTimeLike,
        innerCodepoints: ucsurCodepoints.slice(),
        codepoints: withCartoucheMarkers(ucsurCodepoints),
        numericMode: mode
      };
    } catch {
      return null;
    }
  },

  encodeDecimal(s, opts = {}) {
    return _npDecimalStringToCaps(String(s ?? ""), {
      thousandsChar: ",",
      groupFractionTriplets: true,
      fractionGroupSize: 3,
      ...opts
    });
  },

  decimalToUcsurCodepoints(s, opts = {}) {
    const parsed = this.parseNumber(String(s ?? ""), opts);
    return parsed ? Array.from(parsed.ucsurCodepoints ?? []) : [];
  },

  properNameToUcsurCodepoints(s, opts = {}) {
    const parsed = this.parseNumber(String(s ?? ""), opts);
    return parsed ? Array.from(parsed.ucsurCodepoints ?? []) : [];
  },

  splitCapsToProperName(caps, { titleCase = true, relaxedNanpaLinjanParsing = true, relaxedNanpaLinjanRendering = true, nanpaColonRendering = true } = {}) {
    caps = _npCapsForOutputRendering(caps, {
      relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering
    });
    function splitCapsLetters(sCaps) {
      if (sCaps == null) throw new Error("caps must be a string");
      const s0 = String(sCaps).trim().toUpperCase();
      if (!s0) return "";
      if (s0.length < 3 || !s0.startsWith("NE") || !s0.endsWith("N")) {
        throw new Error(`Not a valid nanpa-caps label: "${sCaps}"`);
      }

      const hasOkSuffix = s0.length >= 3 && s0.slice(-3, -1) === "OK";
      const mainS = hasOkSuffix ? (s0.slice(0, -3) + "N") : s0;

      let outStr = "";
      let i = 0;
      const end = mainS.length - 1;

      if (end % 2 !== 0) throw new Error(`Malformed caps (odd pair area) in "${sCaps}"`);

      while (i < end) {
        const pair = mainS.slice(i, i + 2);
        const nextPair = (i + 4 <= end) ? mainS.slice(i + 2, i + 4) : null;

        if (pair === "NE" && nextPair === "NO" && i === 0) { outStr += "neno "; i += 4; continue; }
        if (pair === "NE" && nextPair === "NS" && i === 0) { outStr += "nene "; i += 4; continue; }
        if (pair === "NE" && nextPair === "NE") { outStr += "n "; outStr += "ene "; i += 4; continue; }
        if (pair === "NO" && nextPair === "NE" && i > 0) { outStr += "n "; outStr += "one "; i += 4; continue; }
        if (pair === "NO" && nextPair === "KO" && i > 0) { outStr += "n "; outStr += "oko"; if ((i + 4) < end) outStr += " "; i += 4; continue; }
        if (pair === "NE" && nextPair === "KO" && i > 0) { outStr += "n "; outStr += "eko"; if ((i + 4) < end) outStr += " "; i += 4; continue; }
        if (pair === "NO" && nextPair === "NO" && i > 0) {
          outStr += "n ";
          outStr += "o";
          let countNo = 1; let j = i;
          while ((j + 6) <= end && mainS.slice(j + 4, j + 6) === "NO") { countNo++; j += 2; }
          outStr += "no".repeat(countNo);
          if ((i + 2 * countNo) < end) outStr += " ";
          i += 2 + 2 * countNo; continue;
        }
        if (pair === "NE" && nextPair === "KE") {
          outStr += "n ";
          let countKe = 1; let j = i;
          while ((j + 6) <= end && mainS.slice(j + 4, j + 6) === "KE") { countKe++; j += 2; }
          outStr += _npMagnitudeKeProperNameFragment(countKe);
          if ((i + 2 * countKe) < end) outStr += " ";
          i += 2 + 2 * countKe; continue;
        }

        if (pair === "OK") {
          if (i > 0 && !/\s$/.test(outStr)) outStr += " ";
          if (i > 0) outStr += "n ";
          outStr += "oke";
        } else {
          outStr += pair.toLowerCase();
        }
        i += 2;
      }

      outStr = outStr.replace(/\s+n(?=\s|$)/g, "n").trim();
      outStr += "n";
      if (hasOkSuffix) outStr += " oken";
      return outStr;
    }

    const raw = _npSplitFinalHundredIninWords(splitCapsLetters(caps), {
      relaxedNanpaLinjanParsing: relaxedNanpaLinjanParsing || relaxedNanpaLinjanRendering
    });
    if (nanpaColonRendering) {
      const alternative = _npNanpaColonProperNameFromLegacy(raw);
      return titleCase ? alternative : alternative.toLowerCase();
    }
    if (!titleCase) return raw;
    return String(raw).trim().split(/\s+/).filter(Boolean)
      .map(w => w.length === 1 ? w.toUpperCase() : (w[0].toUpperCase() + w.slice(1)))
      .join(" ");
  },

  capsToUniqueCode(caps, opts = {}) {
    caps = _npCanonicalizeScientificCaps(caps);
    let tokens;
    try {
      tokens = _npTokenizeNanpaCaps(caps, opts);
    } catch {
      const proper = this.splitCapsToProperName(caps, { titleCase: true });
      const noSpaces = String(proper ?? "").replace(/\s+/g, "");
      const withoutNE = noSpaces.replace(/[nNeE]/g, "");
      const up = withoutNE.toUpperCase();
      return "#~" + up.replace(/O/g, "o").replace(/K/g, "k");
    }

    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === "NE") {
        if (i === 0 && tokens[i + 1] === "NS") {
          parts.push("e");
          i += 1;
          continue;
        }
        let j = i;
        while (j < tokens.length && tokens[j] === "NE") j++;
        const count = j - i;
        const nextToken = tokens[j];

        // Pair every available NE as one no-value spacer. When an odd NE
        // remains immediately before KO, that final NE+KO is scientific EKO.
        const spacerCount = Math.floor(count / 2);
        if (spacerCount > 0) parts.push("ee".repeat(spacerCount));

        if ((count % 2) === 1 && nextToken === "KO") {
          parts.push("eko");
          i = j; // consume the KO as part of EKO
        } else {
          i = j - 1; // leave the following non-NE token for the main loop
        }
        continue;
      }
      if (t === "N") continue;
      if (_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]) { parts.push(_NP_TOKEN_TO_NUMBER_CODE_LETTER[t]); continue; }
      if (t === "NO") { parts.push("o"); continue; }
      if (t === "NONO") { parts.push("oo"); continue; }
      if (t === "NONONO") { parts.push("ooo"); continue; }
      if (t === "NOKO") { parts.push("oko"); continue; }
      if (t === "KO") { parts.push("ko"); continue; }
      if (t === "KE") { parts.push("k"); continue; }
      if (t === "KEKE") { parts.push("kk"); continue; }
      if (t === "KEKEKE") { parts.push("kkk"); continue; }
      if (t === "OK") { parts.push("ok"); continue; }
    }
    return "#~" + parts.join("");
  },

  decodeCaps(caps, opts = {}) {
    caps = _npCanonicalizeScientificCaps(caps);
    function keTokenCount(t) {
      if (t === "KE") return 1;
      if (t === "KEKE") return 2;
      if (t === "KEKEKE") return 3;
      return 0;
    }

    function decodeSegmentTokensToString(segmentTokens, decodeOpts = {}) {
      if (!segmentTokens) return null;
      const intEneSep    = decodeOpts.intEneSep    != null ? String(decodeOpts.intEneSep)    : ",";
      const intGroupSep  = decodeOpts.intGroupSep  != null ? String(decodeOpts.intGroupSep)  : ",";
      const fracEneSep   = decodeOpts.fracEneSep   != null ? String(decodeOpts.fracEneSep)   : "_";
      const fracGroupSep = decodeOpts.fracGroupSep != null ? String(decodeOpts.fracGroupSep) : "_";

      const tokens = Array.from(segmentTokens);
      let i = 0;
      const end = tokens.length;
      let positive = false;
      let neg = false;
      if (i < end && tokens[i] === "NS") {
        positive = true;
        i++;
      }
      if (i < end && tokens[i] === "NO" && !(i + 1 < end && tokens[i + 1] === "NE")) {
        neg = true;
        i++;
      }

      let kind = "int";
      let intStr = "";
      let fracStr = "";
      let suffixKeCount = 0;

      const appendInt = ch => { intStr += ch; };
      const appendFrac = ch => { fracStr += ch; };
      const ensureIntNonEmpty = () => { if (!intStr) intStr = "0"; };

      function appendSep(isEne) {
        const sep = kind === "int"
          ? (isEne ? intEneSep : intGroupSep)
          : (isEne ? fracEneSep : fracGroupSep);
        if (kind === "int") {
          if (!intStr) return;
          if (!intStr.endsWith(sep)) intStr += sep;
        } else {
          if (!fracStr) return;
          if (!fracStr.endsWith(sep)) fracStr += sep;
        }
      }

      while (i < end) {
        const t = tokens[i];
        if (_NP_TOKEN_TO_DIGIT_CHAR[t] != null) {
          if (kind === "int") appendInt(_NP_TOKEN_TO_DIGIT_CHAR[t]);
          else appendFrac(_NP_TOKEN_TO_DIGIT_CHAR[t]);
          i++;
          continue;
        }
        if (t === "NO" && i + 1 < end && tokens[i + 1] === "NE") {
          if (kind !== "int") return null;
          ensureIntNonEmpty();
          kind = "frac";
          i += 2;
          continue;
        }
        if (t === "NE" && i + 1 < end && tokens[i + 1] === "NE") {
          appendSep(true);
          i += 2;
          continue;
        }
        if (t === "NE" && i + 1 < end) {
          let j = i + 1;
          let count = 0;
          while (j < end) {
            const c = keTokenCount(tokens[j]);
            if (!c) break;
            count += c;
            j++;
          }
          if (count > 0) {
            if (j < end && _NP_TOKEN_TO_DIGIT_CHAR[tokens[j]] != null) {
              appendSep(false);
              i = j;
              continue;
            }
            suffixKeCount += count;
            i = j;
            continue;
          }
          return null;
        }
        if (keTokenCount(t) > 0) return null;
        return null;
      }

      ensureIntNonEmpty();
      const suffix =
        suffixKeCount === 1 ? "k" :
        suffixKeCount === 2 ? "M" :
        suffixKeCount === 3 ? "B" :
        suffixKeCount === 4 ? "T" :
        suffixKeCount > 4 ? `×1000^${suffixKeCount}` :
        "";

      const sign = neg ? "-" : (positive ? "+" : "");
      if (kind === "frac") return sign + intStr + "." + (fracStr || "0") + suffix;
      return sign + intStr + suffix;
    }

    if (!caps) return null;
    let tokens = _npTokenizeNanpaCaps(String(caps).trim().toUpperCase());
    if (tokens.length < 2 || tokens[0] !== "NE" || tokens[tokens.length - 1] !== "N") return null;

    let hasPercent = false;
    const lastIdx = tokens.length - 1;
    if (lastIdx - 1 >= 0 && tokens[lastIdx - 1] === "OK") {
      hasPercent = true;
      tokens = tokens.slice(0, lastIdx - 1).concat(["N"]);
    }

    const finalNIdx = tokens.length - 1;

    const mixedIdx = (() => {
      const ni = tokens.indexOf("NONONO");
      const nk = tokens.indexOf("NOKO");
      if (ni < 0) return nk;
      if (nk < 0) return ni;
      return Math.min(ni, nk);
    })();

    if (mixedIdx >= 0) {
      const fracIdx = tokens.indexOf("NONO", mixedIdx + 1);
      if (fracIdx < 0) return null;
      const intStr = decodeSegmentTokensToString(tokens.slice(1, mixedIdx), opts);
      const numStr = decodeSegmentTokensToString(tokens.slice(mixedIdx + 1, fracIdx), opts);
      const denStr = decodeSegmentTokensToString(tokens.slice(fracIdx + 1, finalNIdx), opts);
      if (!intStr || !numStr || !denStr) return null;
      const base = `${intStr}+${numStr}/${denStr}`;
      return hasPercent ? (base + "%") : base;
    }

    const fracIdx = tokens.indexOf("NONO");
    if (fracIdx >= 0) {
      const numStr = decodeSegmentTokensToString(tokens.slice(1, fracIdx), opts);
      const denStr = decodeSegmentTokensToString(tokens.slice(fracIdx + 1, finalNIdx), opts);
      if (!numStr || !denStr) return null;
      const base = `${numStr}/${denStr}`;
      return hasPercent ? (base + "%") : base;
    }

    const scientificMarker = _npFindScientificMarker(tokens, 1, finalNIdx);

    if (scientificMarker && scientificMarker.index > 1) {
      const mantissaStr = decodeSegmentTokensToString(tokens.slice(1, scientificMarker.index), opts);
      const exponentStr = decodeSegmentTokensToString(tokens.slice(scientificMarker.index + scientificMarker.length, finalNIdx), opts);
      if (!mantissaStr || !exponentStr) return null;
      const base = `${mantissaStr}e${exponentStr}`;
      return hasPercent ? (base + "%") : base;
    }

    const base = decodeSegmentTokensToString(tokens.slice(1, finalNIdx), opts);
    if (!base) return null;
    return hasPercent ? (base + "%") : base;
  },

  ucsurCodepointsToTpWords(cps) {
    return _npCodepointsToWords(cps);
  },

  tpWordsToText(words) {
    return Array.from(words ?? []).join(" ");
  },

  parseTpWordsToCodepoints(input) {
    const raw = String(input ?? "").trim();
    if (!raw) return [];
    if (MIXED_QUOTE_RE.test(raw[0]) || (raw.startsWith('[') && MIXED_QUOTE_RE.test(raw.trimStart().slice(1).trimStart()[0]))) {
      const parsed = this.parseNumber(raw.startsWith('[') ? raw : '['+raw+']');
      if (parsed?.isLiteralHead) {
        const cart = readMixedCartouche(raw.startsWith('[') ? raw : '['+raw+']');
        const parts = cart.sections.filter(x=>x.kind==='literal'||x.text.trim());
        const tokens = stripMixedBodyScales(parts[1].text).trim().replace(/^:\s*/, '').split(/(\s+|:)/).filter(w=>w&&!/^\s+$/.test(w));
        return [...stringToCodepoints(parsed.headGlyph), ...tokens.map(w=>_NP_WORD_TO_UCSUR_CP[_npResolveTpWordInputKey(w)])];
      }
    }
    const bracketed=raw.startsWith('[')?raw:'['+raw+']';
    const mixed=readMixedCartouche(bracketed);
    if (mixed?.hasLiteral && mixed.end===bracketed.length && this.parseNumber(bracketed)?.isLiteralTail) {
      const parts=mixed.sections.filter(x=>x.kind==='literal'||x.text.trim());
      const tokens=stripMixedBodyScales(parts[0].text).trim().split(/(\s+|:)/).filter(w=>w&&!/^\s+$/.test(w));
      return [...tokens.map(w=>_NP_WORD_TO_UCSUR_CP[_npResolveTpWordInputKey(w)]),...stringToCodepoints(parts[1].head)];
    }
    const parts = raw.split(/(\s+|[·:])/).filter(s => s && !/^\s+$/.test(s));
    const cps = [];
    for (const p of parts) {
      const key = _npResolveTpWordInputKey(p);
      const cp = _NP_WORD_TO_UCSUR_CP[key];
      if (cp == null) throw new Error(`Invalid Toki Pona word "${p}". Only mapped words and exact alternative-glyph aliases are allowed.`);
      cps.push(cp);
    }
    for (const cp of cps) {
      if (!(Number.isInteger(cp) && ((cp >= _NP_TP_UCSUR_MIN && cp <= _NP_TP_UCSUR_MAX) || cp === _NP_CARTOUCHE_START_CP || cp === _NP_CARTOUCHE_END_CP))) {
        throw new Error(`Disallowed code point U+${cp.toString(16).toUpperCase()}`);
      }
    }
    if (cps.length >= 2 && cps[0] === _NP_CARTOUCHE_START_CP && cps[cps.length - 1] === _NP_CARTOUCHE_END_CP) {
      return cps.slice(1, -1);
    }
    return cps;
  },

  codepointsToHex(cps) {
    return Array.from(cps ?? [])
      .map(cp => cp.toString(16).toUpperCase().padStart(4, "0"))
      .join(" ");
  },

  codepointsToHexWithCartouche(cps) {
    const withMarkers = [_NP_CARTOUCHE_START_CP, ...Array.from(cps ?? []), _NP_CARTOUCHE_END_CP];
    return Array.from(withMarkers)
      .map(cp => cp.toString(16).toUpperCase().padStart(4, "0"))
      .join(" ");
  },

  parseHexCodepoints(input) {
    const cps = parseCompleteUnicodeCodepointInput(input);

    if (cps.length >= 2 && cps[0] === _NP_CARTOUCHE_START_CP && cps[cps.length - 1] === _NP_CARTOUCHE_END_CP) {
      return cps.slice(1, -1);
    }
    return cps;
  },

  withCartoucheMarkers(cps) {
    return [_NP_CARTOUCHE_START_CP, ...Array.from(cps ?? []), _NP_CARTOUCHE_END_CP];
  },

  stripCartoucheMarkers(cps) {
    const a = Array.from(cps ?? []);
    if (a.length >= 2 && a[0] === _NP_CARTOUCHE_START_CP && a[a.length - 1] === _NP_CARTOUCHE_END_CP) {
      return a.slice(1, -1);
    }
    return a;
  },

  isValidCaps(s) {
    return _npLooksLikeNanpaCaps(s);
  },

  isValidProperName(s) {
    const opts = arguments[1] || {};
    const syntax = readLiteralNumericSyntax(s);
    if (syntax?.format === 'literal-wrapper' || syntax?.format === 'literal-tail-wrapper') {
      if (!/^[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*$/.test(syntax.inner.trim())) return false;
      const parsed=this.parseNumber(s,opts);
      return parsed?.isLiteralHead === true || parsed?.isLiteralTail === true;
    }
    return _npIsValidNanpaLinjanProperName(s, opts);
  },

  isValidTimeOrDate(caps) {
    return _npNanpaCapsIsValidTimeOrDate(caps, arguments[1] || {});
  },

  isValidTime(caps) {
    return _npNanpaCapsIsValidTime(caps, arguments[1] || {});
  },

  isValidDate(caps) {
    return _npNanpaCapsIsValidDate(caps, arguments[1] || {});
  },

  tokenizeCaps(caps) {
    return _npTokenizeNanpaCaps(caps, arguments[1] || {});
  },

  capsTokensToTpWords(tokens, opts = {}) {
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional"))
      ? "traditional"
      : "uniform";
    const canonicalTokens = _npCanonicalizeScientificTokens(tokens);
    return _npNanpaCapsTokensToTpWords(canonicalTokens, { mode, relaxedRendering: _npRelaxedRenderingFromOpts(opts), nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts), numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
  },

  tpWordsToUcsurCodepoints(words) {
    const input = Array.from(words ?? []);
    if (input.length>1 && isLiteralNumericHead(input.at(-1))) {
      const parsed=this.parseNumber('['+input.join(' ')+']');
      if (!parsed?.isLiteralTail) throw new Error('Invalid literal-tailed numeric word sequence');
      return this.parseTpWordsToCodepoints(input.join(' '));
    }
    if (isLiteralNumericHead(input[0])) {
      const parsed = this.parseNumber('[' + input.join(' ') + ']');
      if (!parsed?.isLiteralHead) throw new Error('Invalid literal-headed numeric word sequence');
      const payload = input[1] === ':' ? input.slice(2) : input.slice(1);
      return [...stringToCodepoints(parsed.headGlyph), ...payload.map(w=>{
        const cp = _NP_WORD_TO_UCSUR_CP[String(w).toLowerCase()];
        if (cp == null) throw new Error(`No UCSUR code point for word "${w}"`);
        return cp;
      })];
    }
    return input.map(w => {
      const cp = _NP_WORD_TO_UCSUR_CP[String(w).toLowerCase()];
      if (cp == null) throw new Error(`No UCSUR code point for word "${w}"`);
      return cp;
    });
  },

  normalizeVulgarFraction(s) {
    return _npNormalizeVulgarFractionInput(s);
  },

  normalizeTpWord(s) {
    return _npNormalizeTpWord(s);
  },

  getSmallCodepointsSet() {
    return new Set([0xF193D, 0xF1940, 0xF1941, 0xF193E, 0xF1909, 0xF190B, 0xF190A]);
  },

  getQuarterCodepointsSet() {
    return new Set([0xF193D, 0xF1940, 0xF1941, 0xF193E, 0xF1909, 0xF190B, 0xF190A, 0xF1947]);
  },

  getOneThirdCodepointsSet() {
    return new Set([0xF1917, 0xF191B]);
  },

  getTwoThirdsCodepointsSet() {
    return new Set([0xF1946, 0xF1944, 0xF191F, 0xF1979]);
  },

  getHalfCodepointsSet() {
    return new Set([0xF1914]);
  },

  isAllowedTpUcsurCodepoint(cp) {
    return Number.isInteger(cp) && (
      (cp >= _NP_TP_UCSUR_MIN && cp <= _NP_TP_UCSUR_MAX) ||
      cp === _NP_CARTOUCHE_START_CP ||
      cp === _NP_CARTOUCHE_END_CP
    );
  },

  parseIdentifier(input, opts = {}) {
    const syntax=readLiteralNumericSyntax(input);
    if (syntax && /(?:wrapper|code)$/.test(syntax.format)) {
      const parsed=this.parseNumber(input,opts);
      if (parsed?.isLiteralHead || parsed?.isLiteralTail) return {
        input:String(input),innerCodepoints:parsed.innerCodepoints.slice(),codepoints:parsed.codepoints.slice(),
        words:parsed.tpWords.slice(),numericMode:parsed.numericMode
      };
    }
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional"))
      ? "traditional"
      : "uniform";
    const cps = _npTryDecodeNanpaLinjanIdentifierToCodepoints(input, { mode, relaxedParsing: _npRelaxedParsingFromOpts(opts), relaxedRendering: _npRelaxedRenderingFromOpts(opts), nanpaColonParsing: _npNanpaColonParsingFromOpts(opts), nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts), numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
    if (!cps || !cps.length) return null;

    return {
      input: String(input ?? ""),
      innerCodepoints: Array.from(cps),
      codepoints: _npWrapCartouche(cps),
      words: _npCodepointsToWords(cps),
      numericMode: mode
    };
  },

  capsToWords(caps, opts = {}) {
    caps = _npCanonicalizeScientificCaps(caps);
    if (_npNanpaCapsIsValidTime(caps, opts)) caps = _npNormalizeTimeNegativeZeroCaps(caps, opts);
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional"))
      ? "traditional"
      : "uniform";
    const tokens = _npTokenizeNanpaCaps(caps, opts);
    const hasOk = tokens.includes("OK");
    const tokensNoOk = tokens.filter(t => t !== "OK");
    const capsIsDate = _npNanpaCapsIsValidDate(caps, opts);
    const capsIsTime = !capsIsDate && _npNanpaCapsIsValidTime(caps, opts);
    const semanticKind = capsIsDate ? "date" : (capsIsTime ? "time" : null);
    let words = _npNanpaCapsTokensToTpWords(tokensNoOk, { mode, relaxedRendering: _npRelaxedRenderingFromOpts(opts), nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts), semanticKind, numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });

    if (capsIsDate || capsIsTime) {
      words = _npReplaceTimeSeparatorsTpWords(words, mode);
    }

    if (!hasOk) return words;

    const suffixWords = (mode === "uniform")
      ? ["nena", "open", "kipisi", "e"]
      : ["noka", "open", "kipisi", "e"];

    const out = words.slice();
    const lastNanpaIdx = out.lastIndexOf("nanpa");
    if (lastNanpaIdx >= 0) out.splice(lastNanpaIdx, 0, ...suffixWords);
    else out.push(...suffixWords);
    return out;
  },

  capsToCodepoints(caps, opts = {}) {
    const mode = ((opts.mode === "traditional") || (opts.numericMode === "traditional"))
      ? "traditional"
      : "uniform";
    const capsIsDate = _npNanpaCapsIsValidDate(caps, opts);
    const capsIsTime = !capsIsDate && _npNanpaCapsIsValidTime(caps, opts);
    const semanticKind = capsIsDate ? "date" : (capsIsTime ? "time" : null);
    const isTime = capsIsDate || capsIsTime;
    const innerCodepoints = _npNanpaCapsToNanpaLinjanCodepoints(caps, { mode, isTime, relaxedParsing: _npRelaxedParsingFromOpts(opts), relaxedRendering: _npRelaxedRenderingFromOpts(opts), nanpaColonRendering: _npNanpaColonRenderingFromOpts(opts), semanticKind, numericCartoucheStartGlyph: _npNumericCartoucheStartGlyphFromOpts(opts) });
    if (!innerCodepoints || !innerCodepoints.length) return null;

    return {
      innerCodepoints,
      codepoints: _npWrapCartouche(innerCodepoints),
      words: _npCodepointsToWords(innerCodepoints),
      numericMode: mode,
      isTimeLike: !!isTime
    };
  },

  codepointsToWords(codepoints) {
    return _npCodepointsToWords(codepoints);
  }
});

  return {
    async create(config = {}) {
      await ensureCore();
      return new RendererInstance(config);
    },
    registerRenderAdapter(id, adapter) {
      return registerFontRenderAdapter(id, adapter);
    },
    unregisterRenderAdapter(id) {
      return unregisterFontRenderAdapter(id);
    },
    hasRenderAdapter(id) {
      return hasFontRenderAdapter(id);
    },
    getDefaultRenderAdapterId() {
      return DEFAULT_FONT_RENDER_ADAPTER_ID;
    },
    NanpaParser,
  };
})();

if (typeof window !== 'undefined') {
  window.SitelenRenderer = SitelenRenderer;
  window.NanpaParser = SitelenRenderer.NanpaParser;
}
export { SitelenRenderer };
export const NanpaParser = SitelenRenderer.NanpaParser;
export default SitelenRenderer;
