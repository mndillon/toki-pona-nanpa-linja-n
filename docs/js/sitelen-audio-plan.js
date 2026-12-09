/**
 * sitelen-audio-plan.js
 *
 * Builds a renderer-consistent audio plan for sitelen text without making the
 * voice API parse DB/cartouche/rendering syntax itself.
 *
 * Intended flow:
 *   raw text
 *     -> CartoucheApi.prepareAudioInput(rawText, pageMap)
 *     -> renderer.buildRenderPlan({ input: audioInput, ...rendererConfig })
 *     -> extract speakable speechLines from render-plan runs
 *     -> voice.render(lineText, { alreadyPreprocessed: true, ... })
 *
 * This module is deliberately dependency-injected. It does not import the
 * renderer, CartoucheApi, or voice API, and it does not mutate page state.
 */

import { REFERENCE_AUDIO_MANIFEST } from './audio-manifest.js?v=40';

const TP_CONS = new Set(['p', 't', 'k', 'm', 'n', 's', 'w', 'l', 'j']);
const TP_VOWS = new Set(['a', 'e', 'i', 'o', 'u']);

const KNOWN_TP_GLYPH_WORDS = new Set([
  'a','akesi','ala','alasa','ale','ali','anpa','ante','anu','awen',
  'e','en','epiku','esun','ijo','ike','ilo','insa',
  'jaki','jan','jasima','jelo','jo',
  'kala','kalama','kama','kasi','ken','kepeken','kijetesantakalu','kili','kin','kipisi',
  'kiwen','ko','kokosila','kon','ku','kule','kulupu','kute',
  'la','lanpan','lape','laso','lawa','leko','len','lete','li','lili',
  'linja','linluwi','lipu','loje','lon','luka','lukin','lupa',
  'ma','majuna','mama','mani','meli','meso','mi','mije','misikeke',
  'moku','moli','monsi','monsuta','mu','mun','musi','mute',
  'n','namako','nanpa','nasa','nasin','nena','ni','nimi','noka',
  'o','oko','olin','ona','open',
  'pakala','pake','pali','palisa','pan','pana','pi','pilin','pimeja',
  'pini','pipi','poka','poki','pona','powe','pu',
  'sama','seli','selo','seme','sewi','sijelo','sike','sin','sina',
  'sinpin','sitelen','soko','sona','soweli','su','suli','suno','supa','suwi',
  'tan','taso','tawa','telo','tenpo','toki','tomo','tonsi','tu',
  'unpa','uta','utala',
  'walo','wan','waso','wawa','weka','wile',

  // Renderer punctuation/helper glyph aliases.
  'ota','kolon','koma','te','to','zz',
  '.',':',',','·',

  // Directional / extended glyph keys seen in renderer maps.
  'sewi^','ni>','ni^','ni<'
]);

const TOKEN_TO_DIGIT_WORD = Object.freeze({
  NI: 'ijo', WE: 'wan', WA: 'wan', TE: 'tu', TU: 'tu', SE: 'seli', NA: 'awen',
  LE: 'luka', LU: 'luka', NU: 'utala', ME: 'mun', MU: 'mun', PE: 'pipi', PI: 'pipi', JE: 'jo'
});

const AUDIO_NANPA_LINJA_N_WORDS = new Set([
  'ala','ike','uta',
  'nanpa','nasa','nasin','nena','ni','nimi','noka','suno','tenpo','toki',
  'sike','ilo','meso','lili',
  'esun','en','e',
  'o','ona','ota','open',
  'kulupu','kipisi','kasi','kala','kin',
  'ijo','wan','tu','seli','awen','luka','utala','mun','pipi','jo',
  'kolon',':',
  ...Object.values(TOKEN_TO_DIGIT_WORD)
]);

function normalizeAudioWord(raw) {
  return String(raw ?? '').replace(/'/g, '').toLowerCase();
}

export function isAudioTpPhonotacticWord(raw) {
  const w = normalizeAudioWord(raw);
  if (w === 'n') return true;
  if (!w || !/^[aeiouptkmnswlj]+$/.test(w)) return false;

  let i = 0;
  while (i < w.length) {
    if (TP_CONS.has(w[i])) {
      if (i + 1 < w.length && TP_VOWS.has(w[i + 1])) i += 1;
      else return false;
    }
    if (i >= w.length || !TP_VOWS.has(w[i])) return false;
    i += 1;
    if (i < w.length && w[i] === 'n') {
      const next = i + 1 < w.length ? w[i + 1] : '';
      if (!next || TP_CONS.has(next)) i += 1;
    }
  }
  return true;
}

export function isReadableAudioTokiPonaText(text) {
  const tokens = String(text ?? '').match(/[A-Za-z']+|[.,!?;:]/g) || [];
  if (!tokens.length) return false;
  return tokens.every(token => /^[.,!?;:]$/.test(token) || isAudioTpPhonotacticWord(token));
}

export function compactSpeechWhitespace(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeNonDrawableSourceTokensForAudioInput(rawText) {
  const raw = String(rawText ?? '');

  // Preserve line structure, but convert standalone source-control token "zz"
  // into a quoted U+3000 ideographic space before the renderer sees it.
  // This keeps audio-plan rendering consistent with text-to-sitelen visual
  // preparation without requiring every caller to remember this page-specific
  // control-token rule.
  return raw
    .split(/\n/)
    .map(line => String(line ?? '').replace(
      /(^|[\t ])zz(?=$|[\t ])/gi,
      (_match, lead) => `${lead}"\u3000"`
    ))
    .join('\n');
}

export function sanitizeTextToSitelenAudioText(text) {
  // Remove visual-only text-to-sitelen control syntax before speech. Numeric
  // cartouche runs are converted before this fallback is used.
  return compactSpeechWhitespace(
    String(text ?? '')
      .replace(/[&+\-{}()\[\]\^<>|]/g, ' ')
      .replace(/[“”"]/g, ' ')
  );
}

function stripOuterBracketSyntaxForAudio(text) {
  let s = String(text ?? '').trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1).trim();
  return s;
}

export function normalizeTpGlyphToken(raw) {
  const s0 = String(raw ?? '').trim().toLowerCase();
  if (!s0) return '';

  if (s0 === ':' || s0 === '·' || s0 === '.' || s0 === ',') return s0;

  const stripped = s0.replace(/^[^a-z^<>:,.·]+|[^a-z^<>:,.·]+$/g, '');
  if (!stripped) return '';
  return stripped.replace(/[^a-z^<>:,.·]/g, '');
}

export function isKnownTpGlyphToken(token) {
  return KNOWN_TP_GLYPH_WORDS.has(normalizeTpGlyphToken(token));
}

function audioGlyphGroupsFromCartoucheSource(text) {
  const source = stripOuterBracketSyntaxForAudio(text);
  const groups = [];
  let current = '';

  const flushCurrent = () => {
    const token = normalizeTpGlyphToken(current);
    current = '';
    if (!token) return;
    groups.push({ token, tallyCount: 0 });
  };

  for (const ch of Array.from(source)) {
    if (/\s/.test(ch)) {
      flushCurrent();
      continue;
    }

    // These punctuation characters are standalone cartouche glyphs even when
    // the source does not put spaces around them. This mirrors the renderer's
    // ordinary-cartouche tokenizer.
    if (ch === '.' || ch === '·' || ch === ':') {
      flushCurrent();
      groups.push({ token: ch, tallyCount: 0 });
      continue;
    }

    // A comma is not part of the preceding word token. It is one combining
    // tally mark attached to the most recent cartouche glyph. For example,
    // [mani,,] means the first two sounds/letters of mani: "ma".
    if (ch === ',') {
      flushCurrent();
      if (groups.length) {
        const last = groups[groups.length - 1];
        last.tallyCount = Math.min(32, Number(last.tallyCount || 0) + 1);
      }
      continue;
    }

    current += ch;
  }

  flushCurrent();
  return groups;
}


function ordinaryAudioGlyphGroupsFromCartoucheSource(text) {
  const source = stripOuterBracketSyntaxForAudio(text);
  const sourceChars = Array.from(source);
  const groups = [];
  let current = '';
  let invalid = false;

  const flushCurrent = () => {
    const token = normalizeTpGlyphToken(current);
    current = '';
    if (!token) return;
    groups.push({
      token,
      tallyCount: 0,
      moraCount: 0,
      wholeWord: false,
      invalid: false
    });
  };

  const currentGroup = () => {
    flushCurrent();
    const group = groups[groups.length - 1] || null;
    if (!group) invalid = true;
    return group;
  };

  for (let sourceIndex = 0; sourceIndex < sourceChars.length; sourceIndex++) {
    const ch = sourceChars[sourceIndex];
    if (/\s/.test(ch)) {
      flushCurrent();
      continue;
    }

    // Compact compound operators are silent visual structure. Split the
    // component words for ordinary-cartouche pronunciation, but accept the
    // operator only when it directly joins two tokens. This deliberately keeps
    // whitespace-surrounded operators invalid, matching the renderer parser.
    if (ch === '&' || ch === '-' || ch === '+') {
      const next = sourceChars[sourceIndex + 1] || '';
      if (!current || !next || /\s/.test(next) || next === '&' || next === '-' || next === '+') {
        invalid = true;
      }
      flushCurrent();
      continue;
    }

    if (ch === '.' || ch === '·') {
      const group = currentGroup();
      if (!group) continue;
      if (group.wholeWord || group.tallyCount > 0) group.invalid = true;
      group.moraCount = Math.min(32, Number(group.moraCount || 0) + 1);
      continue;
    }

    if (ch === ':') {
      const group = currentGroup();
      if (!group) continue;
      if (group.wholeWord || group.moraCount > 0 || group.tallyCount > 0) group.invalid = true;
      group.wholeWord = true;
      continue;
    }

    // Preserve the existing tally convention independently of mora/whole-word
    // punctuation. A glyph cannot combine both conventions in one audio group.
    if (ch === ',') {
      const group = currentGroup();
      if (!group) continue;
      if (group.wholeWord || group.moraCount > 0) group.invalid = true;
      group.tallyCount = Math.min(32, Number(group.tallyCount || 0) + 1);
      continue;
    }

    current += ch;
  }

  flushCurrent();
  if (invalid || groups.some(group => group.invalid)) return [];
  return groups;
}

export function splitAudioTpWordIntoMorae(rawWord) {
  const word = audioWordTextForTallyGlyphToken(rawWord).replace(/'/g, '').toLowerCase();
  if (!word) return [];
  if (word === 'n') return ['n'];
  if (!/^[aeiouptkmnswlj]+$/.test(word)) return [];

  const morae = [];
  let index = 0;
  while (index < word.length) {
    const start = index;
    if (TP_CONS.has(word[index])) {
      if (index + 1 >= word.length || !TP_VOWS.has(word[index + 1])) return [];
      index += 1;
    }
    if (index >= word.length || !TP_VOWS.has(word[index])) return [];
    index += 1;
    morae.push(word.slice(start, index));

    if (index < word.length && word[index] === 'n') {
      const next = index + 1 < word.length ? word[index + 1] : '';
      if (!next || TP_CONS.has(next)) {
        morae.push('n');
        index += 1;
      }
    }
  }
  return morae;
}

function ordinaryCartoucheTextForGlyphGroup(group) {
  const token = normalizeTpGlyphToken(group?.token);
  if (!token || !isKnownTpGlyphToken(token)) return '';
  if (token === ':' || token === '.' || token === '·' || token === ',') return '';

  const wordText = audioWordTextForTallyGlyphToken(token).replace(/'/g, '').toLowerCase();
  if (!wordText) return '';

  const tallyCount = Math.max(0, Math.trunc(Number(group?.tallyCount) || 0));
  const moraCount = Math.max(0, Math.trunc(Number(group?.moraCount) || 0));
  const wholeWord = group?.wholeWord === true;

  if (Number(wholeWord) + Number(tallyCount > 0) + Number(moraCount > 0) > 1) return '';
  if (wholeWord) return wordText;
  if (tallyCount > 0) return tallyCount <= wordText.length ? wordText.slice(0, tallyCount) : '';
  if (moraCount > 0) {
    const morae = splitAudioTpWordIntoMorae(wordText);
    return morae.length >= moraCount ? morae.slice(0, moraCount).join('') : '';
  }
  return audioInitialForGlyphToken(token);
}

function analyzeOrdinaryPhoneticCartoucheSource(text) {
  const groups = ordinaryAudioGlyphGroupsFromCartoucheSource(text);
  if (!groups.length) return null;

  const letters = [];
  const pieces = [];
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
    const piece = ordinaryCartoucheTextForGlyphGroup(groups[groupIndex]);
    if (!piece || !/^[aeiouptkmnswlj]+$/.test(piece)) return null;
    pieces.push(piece);
    for (const char of Array.from(piece)) letters.push({ char, groupIndex });
  }

  const spelled = pieces.join('').toLowerCase();
  if (!spelled) return null;
  return {
    groups,
    pieces,
    letters,
    spelled,
    displayText: titleCaseAudioProperNameText(spelled)
  };
}

function audioGlyphTokensFromCartoucheSource(text) {
  return audioGlyphGroupsFromCartoucheSource(text).map(group => group.token);
}

function audioInitialForGlyphToken(token) {
  const t = normalizeTpGlyphToken(token);
  if (!t) return '';
  if (t === ':') return 'k';       // kolon
  if (t === '·' || t === '.') return 'o'; // ota
  if (t === ',') return 'k';       // koma, if used literally
  const m = /^[a-z]/.exec(t);
  return m ? m[0] : '';
}

function audioInitialTextFromGlyphTokens(tokens) {
  const letters = [];
  for (const token of (tokens ?? [])) {
    const initial = audioInitialForGlyphToken(token);
    if (!initial) return '';
    letters.push(initial);
  }
  return letters.join('');
}

const AUDIO_LEGACY_FULL_SCAFFOLD_WORDS = new Set(['e', 'en', 'nena', 'open', 'ala', 'ike', 'uta', 'nanpa']);
// The renderer enables these five temporal numeric position heads by default.
const AUDIO_TEMPORAL_POSITION_HEADS = new Set(['sike', 'mun', 'ilo', 'meso', 'lili', 'sitelen']);

function nanpaColonRenderingEnabled(options = {}) {
  return options.nanpaColonRendering === true;
}

function nanpaColonParsingEnabled(options = {}) {
  return options.nanpaColonParsing === true || nanpaColonRenderingEnabled(options);
}

function isAudioNanpaLinjanTpPhraseTokens(tokens, options = {}) {
  const words = Array.from(tokens ?? []).map(normalizeTpGlyphToken).filter(Boolean);
  if (words.length < 3) return false;
  const openingHead = words[0];
  const isLegacyNanpaHead = openingHead === 'nanpa';
  const isTypedDateTimeHead = openingHead === 'suno' || openingHead === 'tenpo' || AUDIO_TEMPORAL_POSITION_HEADS.has(openingHead);
  const isTypedNumericHead = openingHead === 'toki';
  if (!isLegacyNanpaHead && !isTypedDateTimeHead && !isTypedNumericHead) return false;
  const colonHead = words[1] === ':' && (nanpaColonParsingEnabled(options) || AUDIO_TEMPORAL_POSITION_HEADS.has(openingHead));
  if (isLegacyNanpaHead) {
    if (!(words[1] === 'e' || words[1] === 'en' || words[1] === 'esun' || colonHead)) return false;
  } else if (!colonHead) {
    return false;
  }
  if (words[words.length - 1] !== 'nanpa') return false;

  // nasin remains an ordinary Toki Pona glyph, but it is no longer valid as a
  // nanpa-linja-n numeric-cartouche glyph or positive marker.
  if (words.includes('nasin')) return false;

  const digitGlyphWords = new Set(Object.values(TOKEN_TO_DIGIT_WORD).map(normalizeTpGlyphToken));
  const payload = words.slice(2, -1);
  if (!payload.some(w => digitGlyphWords.has(w))) return false;

  // A colon head followed directly by compact payload is the abbreviated
  // syntax and must be decoded by the abbreviated parser below. Keep this
  // full-form path for forms that retain explicit e/esun scaffolding.
  if (colonHead && !payload.some(w => w === 'e' || w === 'esun')) return false;

  // [nanpa en ...] is ambiguous: it is the historical full-form opening and
  // the new explicit-positive abbreviated opening. Preserve the historical
  // full interpretation only when full-form scaffolding appears after the
  // opening en; otherwise let the abbreviated-positive parser handle it.
  if (words[1] === 'en' && !words.slice(2, -1).some(w => AUDIO_LEGACY_FULL_SCAFFOLD_WORDS.has(w))) {
    return false;
  }

  // Preserve the audio planner's historical permissive recognition for all
  // other mapped glyph words. The renderer remains the authority that decides
  // whether a rendered run is actually numeric.
  return words.every(w => AUDIO_NANPA_LINJA_N_WORDS.has(w) || isKnownTpGlyphToken(w));
}

function tryNanpaLinjanTpPhraseSourceToCaps(text, options = {}) {
  const words = audioGlyphTokensFromCartoucheSource(text);
  if (!isAudioNanpaLinjanTpPhraseTokens(words, options)) return '';

  // Typed colon heads (including sike/mun/ilo/meso/lili) encode the same initial NE
  // semantic token in the spoken nanpa-linja-n proper name. Toki may also be
  // used as the configured opening marker in the non-colon form. Substitute
  // the historical nanpa opening only for caps reconstruction; the visual head
  // remains unchanged for renderer/highlight alignment.
  const isTypedColonHead =
    words[1] === ':' &&
    (words[0] === 'nanpa' || words[0] === 'suno' || words[0] === 'tenpo' || words[0] === 'toki' || AUDIO_TEMPORAL_POSITION_HEADS.has(words[0]));
  const semanticWords = isTypedColonHead
    ? ['nanpa', 'e', ...words.slice(2)]
    : (words[0] === 'toki' ? ['nanpa', ...words.slice(1)] : words);

  // Match the renderer's visual cartouche interpretation: the spoken
  // nanpa-linja-n label is the cartouche spelling, i.e. the initial sound of
  // each semantic glyph token.
  let caps = audioInitialTextFromGlyphTokens(semanticWords).toUpperCase();
  if (!caps || !caps.startsWith('NE') || !caps.endsWith('N')) return '';

  // The explicit-positive full opening is visually [nanpa e nena en ...] but
  // internally uses the dedicated NS token so it cannot be confused with the
  // historical NE+NE no-value spacer. Preserve that semantic distinction for
  // audio/proper-name generation too.
  if (
    semanticWords.length >= 5 &&
    semanticWords[0] === 'nanpa' &&
    semanticWords[1] === 'e' &&
    semanticWords[2] === 'nena' &&
    semanticWords[3] === 'en' &&
    caps.startsWith('NENE')
  ) {
    caps = 'NENS' + caps.slice(4);
  }

  // Expanded percent phrases end with the visible suffix words
  // nena/noka + open + kipisi + en/e + nanpa, whose initials are NOKEN.
  // Canonical nanpa-caps represents that suffix as OK immediately before the
  // final N. Normalize it here so expanded phrases, raw UCSUR streams, decimal
  // input, #~ input, and proper-name input all produce the same audio label.
  if (caps.endsWith('NOKEN')) caps = caps.slice(0, -5) + 'OKN';

  return caps;
}

const ABBREVIATED_NANPA_DIGIT_WORD_TO_CODE = Object.freeze({
  ijo: 'I',
  wan: 'W',
  tu: 'T',
  seli: 'S',
  awen: 'A',
  luka: 'L',
  utala: 'U',
  mun: 'M',
  pipi: 'P',
  jo: 'J'
});

/**
 * Decode a fully abbreviated numeric cartouche written directly as bracketed
 * glyph words. The renderer accepts this compact form only when numeric
 * cartouche abbreviation is enabled, for example:
 *
 *   [nanpa wan o seli kala ona pipi nanpa]
 *
 * The visible glyphs are a lossless shorthand for the #~ code. Reconstruct
 * that code here so audio uses the same nanpa-linja-n proper name as the
 * equivalent decimal, #~ code, or expanded numeric cartouche.
 */
function parseAbbreviatedNanpaLinjanCartoucheSource(text, options = {}) {
  const words = audioGlyphTokensFromCartoucheSource(text);
  const openingHead = words[0];
  const isTypedDateTimeHead = openingHead === 'suno' || openingHead === 'tenpo' || AUDIO_TEMPORAL_POSITION_HEADS.has(openingHead);
  const isTypedNumericHead = openingHead === 'toki';
  if (words.length < 3 ||
      !(openingHead === 'nanpa' || isTypedDateTimeHead || isTypedNumericHead) ||
      words[words.length - 1] !== 'nanpa') return null;

  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser || typeof NanpaParser.parseNumber !== 'function') return null;

  // New typed date/time abbreviated cartouches are authoritative. Let the
  // shared parser validate suno:/tenpo: semantics directly so a two-component
  // suno date cannot be mistaken for the legacy untyped HH:MM abbreviation.
  if (isTypedDateTimeHead) {
    if (words[1] !== ':' || !(nanpaColonParsingEnabled(options) || AUDIO_TEMPORAL_POSITION_HEADS.has(openingHead))) return null;
    try {
      const parsed = NanpaParser.parseNumber(`[${words.join(' ')}]`, {
        mode: options.nanpaLinjanMode || options.mode || 'uniform',
        mixedStyle: options.mixedStyle || 'short',
        ...(options.relaxedNanpaLinjanParsing === true ? { relaxedNanpaLinjanParsing: true } : {}),
        ...(options.relaxedNanpaLinjanRendering === true ? { relaxedNanpaLinjanRendering: true } : {}),
        nanpaColonParsing: true,
        nanpaColonRendering: AUDIO_TEMPORAL_POSITION_HEADS.has(openingHead)
          ? true : nanpaColonRenderingEnabled(options),
        abbreviateNumericCartouches: true
      });
      if (!parsed) return null;
      return {
        words,
        codeBody: '',
        numberCode: parsed.uniqueCode || '',
        isExplicitPositive: false,
        parsed,
        openingHead
      };
    } catch {
      return null;
    }
  }

  let payload = words.slice(1, -1);
  const hasColonHead = payload[0] === ':';
  if (hasColonHead) {
    if (!nanpaColonParsingEnabled(options)) return null;
    payload = payload.slice(1);
  }
  const isExplicitPositive = payload[0] === 'en';
  let codeBody = '';
  let hasDigit = false;

  for (let index = 0; index < payload.length; index++) {
    const word = payload[index];

    // The one leading en is the explicit-positive marker in an abbreviated
    // cartouche. Any other structural e/en remains invalid in abbreviated
    // source syntax and is handled by the full-cartouche parser when valid.
    if (isExplicitPositive && index === 0 && word === 'en') continue;
    if (word === 'nasin' || word === 'e' || word === 'en' || word === 'esun' || word === 'nena' || word === 'open') return null;
    const digitCode = ABBREVIATED_NANPA_DIGIT_WORD_TO_CODE[word];
    if (digitCode) {
      codeBody += digitCode;
      hasDigit = true;
      continue;
    }

    // Visible punctuation/operator glyphs retained by the renderer's
    // abbreviation pass. Structural nena/en/open glyphs are omitted.
    if (word === 'o' || word === 'ona') {
      codeBody += 'O';
      continue;
    }
    if (word === 'kulupu' || word === 'kasi' || word === 'kolon' || word === ':') {
      codeBody += 'K';
      continue;
    }
    if (word === 'kala') {
      codeBody += 'EKO';
      continue;
    }
    if (word === 'kin') {
      codeBody += 'OKO';
      continue;
    }
    if (word === 'kipisi') {
      // Percent is a suffix in #~ notation and therefore must be the final
      // visible payload glyph before the closing nanpa.
      if (index !== payload.length - 1) return null;
      codeBody += 'OK';
      continue;
    }

    return null;
  }

  if (!hasDigit || !codeBody) return null;

  try {
    const numberCode = `#~${isExplicitPositive ? '+' : ''}${codeBody}`;
    const parsed = NanpaParser.parseNumber(numberCode, {
      mode: options.nanpaLinjanMode || options.mode || 'uniform',
      mixedStyle: options.mixedStyle || 'short',
      relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
      nanpaColonParsing: nanpaColonParsingEnabled(options),
      nanpaColonRendering: nanpaColonRenderingEnabled(options)
    });
    if (!parsed) return null;
    return { words, codeBody, numberCode, isExplicitPositive, parsed };
  } catch {}

  return null;
}

export function tryAbbreviatedNanpaLinjanCartoucheSourceToProperName(text, options = {}) {
  const decoded = parseAbbreviatedNanpaLinjanCartoucheSource(text, options);
  if (!decoded) return '';

  const typedHeadWord = typedDecimalAudioHeadWordFromSourceText(text, options);
  const NanpaParser = getNanpaParserFromOptions(options);
  if (AUDIO_TEMPORAL_POSITION_HEADS.has(String(decoded.openingHead || '')) && decoded.parsed?.properName) {
    return decoded.parsed.properName;
  }
  if (decoded.parsed?.caps) {
    const properName = splitNanpaCapsToAudioProperName(decoded.parsed.caps, NanpaParser, options);
    if (properName) return applyTypedDateTimeAudioHead(properName, typedHeadWord);
  }
  if (decoded.parsed?.properName) {
    return applyTypedDateTimeAudioHead(decoded.parsed.properName, typedHeadWord);
  }
  return '';
}

function titleCaseAudioProperNameText(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (!s) return '';
  return s[0].toUpperCase() + s.slice(1);
}

export function isCapitalizedAudioProperNameText(text) {
  const s = String(text ?? '').trim();
  if (!/^[A-Z][A-Za-z']*$/.test(s)) return false;
  return isAudioTpPhonotacticWord(s);
}

export function isCapitalizedAudioProperNamePhraseText(text) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  return words.every(isCapitalizedAudioProperNameText);
}

function normalizeAudioProperNameCompareText(text) {
  return String(text ?? '').replace(/@db\b/gi, '').replace(/_/g, '').replace(/[^A-Za-z']/g, '').toLowerCase();
}

function audioCartoucheSourceJoinedLetters(text) {
  const words = audioGlyphTokensFromCartoucheSource(text);
  if (!words.length) return '';
  if (!words.every(token => isKnownTpGlyphToken(token) || isAudioTpPhonotacticWord(token))) return '';
  return words.join('').replace(/[^a-z']/gi, '').toLowerCase();
}

export function extractRawCapitalizedProperNameQueuesByLine(rawText) {
  return String(rawText ?? '')
    .split(/\n/)
    .map(line => {
      const out = [];
      let inQuote = false;
      let bracketDepth = 0;
      const text = String(line ?? '');

      for (let i = 0; i < text.length;) {
        const ch = text[i];
        if (ch === '"') { inQuote = !inQuote; i += 1; continue; }
        if (!inQuote && ch === '[') { bracketDepth += 1; i += 1; continue; }
        if (!inQuote && ch === ']') { bracketDepth = Math.max(0, bracketDepth - 1); i += 1; continue; }

        if (!inQuote && bracketDepth === 0 && /[A-Z]/.test(ch)) {
          const m = /^[A-Z][A-Za-z']*(?:@db\b)?/.exec(text.slice(i));
          if (m) {
            const token = m[0];
            const clean = token.replace(/@db\b/i, '');
            if (isCapitalizedAudioProperNameText(clean)) out.push({ raw: clean, used: false });
            i += token.length;
            continue;
          }
        }
        i += 1;
      }
      return out;
    });
}

function takeMatchingRawProperNameForCartoucheSource(sourceText, rawProperNameQueue) {
  const joined = audioCartoucheSourceJoinedLetters(sourceText);
  if (!joined || !Array.isArray(rawProperNameQueue)) return '';

  for (const item of rawProperNameQueue) {
    if (!item || item.used) continue;
    const raw = String(item.raw ?? '').trim();
    if (!raw || !isCapitalizedAudioProperNameText(raw)) continue;
    if (normalizeAudioProperNameCompareText(raw) !== joined) continue;
    item.used = true;
    return raw;
  }
  return '';
}

function audioWordTextForTallyGlyphToken(token) {
  const normalized = normalizeTpGlyphToken(token);
  if (!normalized) return '';
  if (normalized === ':') return 'kolon';
  if (normalized === '·' || normalized === '.') return 'ota';
  if (normalized === ',') return 'koma';
  if (normalized === 'ni>' || normalized === 'ni^' || normalized === 'ni<') return 'ni';
  if (normalized === 'sewi^') return 'sewi';
  return normalized.replace(/[^a-z']/g, '');
}

function audioLettersForCartoucheGlyphGroup(group) {
  const token = normalizeTpGlyphToken(group?.token);
  if (!token || !isKnownTpGlyphToken(token)) return '';

  const tallyCount = Math.max(0, Math.trunc(Number(group?.tallyCount) || 0));
  if (tallyCount <= 0) return audioInitialForGlyphToken(token);

  const wordText = audioWordTextForTallyGlyphToken(token).replace(/'/g, '').toLowerCase();
  if (!wordText || tallyCount > wordText.length) return '';
  return wordText.slice(0, tallyCount);
}

export function tryCartoucheSourceToSpokenSyllableText(text) {
  const analyzed = analyzeOrdinaryPhoneticCartoucheSource(text);
  return analyzed?.displayText || '';
}

function getNanpaParserFromOptions(options = {}) {
  return options.NanpaParser || options.nanpaParser || options.parser?.NanpaParser || null;
}

const STRICT_TO_RELAXED_NANPA_CAPS_PAIR = Object.freeze({
  WE: 'WA',
  TE: 'TU',
  LE: 'LU',
  ME: 'MU',
  PE: 'PI',
  JE: 'JO'
});

/**
 * Convert only strict digit pairs in a valid nanpa-caps label to their relaxed
 * equivalents. Numeric punctuation pairs and the final cartouche n are left
 * unchanged. This is an audio-label conversion only; it does not alter the
 * renderer plan, parser output, or displayed cartouche.
 */
export function nanpaCapsForAudioMode(caps, options = {}) {
  const source = String(caps ?? '').trim().toUpperCase();
  if (!options.relaxedNanpaLinjanRendering) return source;
  if (!source.startsWith('NE') || !source.endsWith('N')) return source;

  const pairArea = source.slice(0, -1);
  if (pairArea.length % 2 !== 0) return source;

  let converted = '';
  for (let index = 0; index < pairArea.length; index += 2) {
    const pair = pairArea.slice(index, index + 2);
    converted += STRICT_TO_RELAXED_NANPA_CAPS_PAIR[pair] || pair;
  }
  return converted + 'N';
}

function splitNanpaCapsToAudioProperName(caps, NanpaParser, options = {}) {
  if (!caps || typeof NanpaParser?.splitCapsToProperName !== 'function') return '';
  const audioCaps = nanpaCapsForAudioMode(caps, options);
  return NanpaParser.splitCapsToProperName(audioCaps, {
    titleCase: true,
    relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanRendering,
    nanpaColonRendering: nanpaColonRenderingEnabled(options)
  }) || '';
}

export function trySourceTextToNanpaProperName(text, options = {}) {
  const source = String(text ?? '').trim();
  if (!source) return '';

  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return '';

  // Temporal position heads are enabled by the renderer without the legacy
  // nanpaColonParsing switch. Ask the parser for the *headed* name first,
  // including for bracketed/full and decimal/scientific-notation sources.
  // Otherwise the legacy NE caps path can discard the typed head (most
  // noticeably for fractional-second values such as lili:(0.001)).
  const temporalSourceHead = (
    /^(?:\[\s*)?(sike|mun|ilo|meso|lili|sitelen)\s*:/i.exec(source)?.[1] ||
    /^#~(sike|mun|ilo|meso|lili|sitelen)~/i.exec(source)?.[1] ||
    /^(Sike|Mun|Ilo|Meso|Lili|Sitelen)(?=\s)/.exec(source)?.[1] ||
    ''
  ).toLowerCase();
  if (temporalSourceHead && typeof NanpaParser.parseNumber === 'function') {
    try {
      const temporalParsed = NanpaParser.parseNumber(source, {
        mode: options.nanpaLinjanMode || options.mode || 'uniform',
        mixedStyle: options.mixedStyle || 'short',
        nanpaColonParsing: true,
        nanpaColonRendering: true,
        abbreviateNumericCartouches: true,
        ...(options.relaxedNanpaLinjanParsing === true ? { relaxedNanpaLinjanParsing: true } : {}),
        ...(options.relaxedNanpaLinjanRendering === true ? { relaxedNanpaLinjanRendering: true } : {})
      });
      if (temporalParsed?.properName &&
          temporalParsed.properName.toLowerCase().startsWith(temporalSourceHead + ' ')) {
        return temporalParsed.properName;
      }
    } catch (_) {}
  }

  try {
    const caps = tryNanpaLinjanTpPhraseSourceToCaps(source, options);
    const properName = splitNanpaCapsToAudioProperName(caps, NanpaParser, options);
    if (properName) {
      return applyTypedDateTimeAudioHead(
        properName,
        typedDecimalAudioHeadWordFromSourceText(source, options)
      );
    }
  } catch {}

  try {
    const abbreviatedProperName = tryAbbreviatedNanpaLinjanCartoucheSourceToProperName(source, options);
    if (abbreviatedProperName) {
      return applyTypedDateTimeAudioHead(
        abbreviatedProperName,
        typedDecimalAudioHeadWordFromSourceText(source, options)
      );
    }
  } catch {}

  try {
    if (typeof NanpaParser.parseNumber !== 'function') return '';
    const parsed = NanpaParser.parseNumber(source, {
      mode: options.nanpaLinjanMode || options.mode || 'uniform',
      mixedStyle: options.mixedStyle || 'short',
      relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
      nanpaColonParsing: nanpaColonParsingEnabled(options),
      nanpaColonRendering: nanpaColonRenderingEnabled(options),
      enableHexParsing: options.enableHexParsing === true,
      enableBinaryParsing: options.enableBinaryParsing === true,
      enableBinaryRendering: options.enableBinaryRendering === true
    });
    const parsedHeadWord = typedDecimalAudioHeadWordFromCodepoints(
      parsed?.innerCodepoints || parsed?.ucsurCodepoints || [],
      options
    );
    if (parsed?.caps) {
      const properName = splitNanpaCapsToAudioProperName(parsed.caps, NanpaParser, options);
      if (properName) return applyTypedDateTimeAudioHead(properName, parsedHeadWord);
    }
    if (parsed?.properName) return applyTypedDateTimeAudioHead(parsed.properName, parsedHeadWord);
  } catch {}

  return '';
}


const RAW_AUDIO_CARTOUCHE_START_CP = 0xF1990;
const RAW_AUDIO_CARTOUCHE_END_CP = 0xF1991;
const RAW_AUDIO_SILENT_CONTROL_CPS = new Set([
  0x200D, // zero-width joiner
  0x3000, // ideographic spacing cell
  0xF1992, // cartouche extension
  0xF1994, // long-pi extension
  0xF1995, // stacking joiner
  0xF1996, // scaling/nesting joiner
  0xF1997,
  0xF1998,
  0xF199A,
  0xF199B
]);

function isExplicitRawCodepointAudioRun(run) {
  const source = String(run?.sourceText ?? run?._element?.sourceText ?? '');
  const cps = runCodepointsForAudio(run);
  return cps.length > 0 && /U\+[0-9A-F]{1,6}/i.test(source);
}

function normalizeRawCodepointAudioWord(word) {
  const w = String(word ?? '').trim().toLowerCase();
  if (!w) return '';

  // Alternative glyphs are visual forms of the same spoken Toki Pona word.
  if (w === 'ni>' || w === 'ni^' || w === 'ni<') return 'ni';
  if (w === 'sewi^') return 'sewi';

  // Renderer convenience punctuation names must behave like their punctuation
  // source paths, not like newly invented pronounceable words.
  if (w === 'ota' || w === '.' || w === '·') return '.';
  if (w === 'kolon' || w === ':') return ':';
  if (w === 'koma' || w === ',') return ',';

  return w;
}

function rawCodepointAudioWordForCp(cp, options = {}) {
  const n = Number(cp);
  if (!Number.isFinite(n)) return '';

  if (n === 0x002E || n === 0x00B7 || n === 0xF199C) return '.';
  if (n === 0x003A || n === 0xF199D) return ':';
  if (n === 0x002C || n === 0xF199E) return ',';
  if (n === 0x300C) return options.silenceTeToAudio === true ? '' : 'te';
  if (n === 0x300D) return options.silenceTeToAudio === true ? '' : 'to';
  if (n === 0xF1993) return 'pi'; // long-pi opening glyph
  if (RAW_AUDIO_SILENT_CONTROL_CPS.has(n)) return '';

  const NanpaParser = getNanpaParserFromOptions(options);
  if (typeof NanpaParser?.codepointsToWords !== 'function') return '';
  try {
    const words = NanpaParser.codepointsToWords([n]);
    return normalizeRawCodepointAudioWord(words?.[0] || '');
  } catch {
    return '';
  }
}

function rawCartoucheSemanticEntries(innerCps, options = {}) {
  const entries = [];
  for (let index = 0; index < innerCps.length; index++) {
    const cp = Number(innerCps[index]);
    if (RAW_AUDIO_SILENT_CONTROL_CPS.has(cp)) continue;
    const word = rawCodepointAudioWordForCp(cp, options);
    if (!word) return [];
    entries.push({ cp, index, word });
  }
  return entries;
}

function rawCodepointCartoucheSource(innerCps, options = {}) {
  const entries = rawCartoucheSemanticEntries(innerCps, options);
  if (!entries.length) return '';
  return `[${entries.map(entry => entry.word).join(' ')}]`;
}

function fillNearestMappedSourceIndices(displayedLength, mappedPairs) {
  const out = new Array(displayedLength).fill(null);
  for (const pair of mappedPairs || []) {
    if (pair && Number.isFinite(pair.displayedIndex) && Number.isFinite(pair.sourceIndex)) {
      out[pair.displayedIndex] = pair.sourceIndex;
    }
  }
  for (let i = 0; i < out.length; i++) {
    if (out[i] != null) continue;
    let left = i - 1;
    let right = i + 1;
    while (left >= 0 && out[left] == null) left -= 1;
    while (right < out.length && out[right] == null) right += 1;
    out[i] = left >= 0 ? out[left] : (right < out.length ? out[right] : 0);
  }
  return out.map(value => Number(value) || 0);
}

function expandedNumericSourceForRawCartouche(sourceText, displayedInnerCps, options = {}) {
  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return null;

  const properName = trySourceTextToNanpaProperName(sourceText, options);
  if (!properName || typeof NanpaParser.parseNumber !== 'function') return null;

  try {
    const parsed = NanpaParser.parseNumber(properName, {
      mode: options.nanpaLinjanMode || options.mode || 'uniform',
      mixedStyle: options.mixedStyle || 'short',
      relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
      nanpaColonParsing: nanpaColonParsingEnabled(options),
      nanpaColonRendering: nanpaColonRenderingEnabled(options)
    });
    const expanded = parsed?.innerCodepoints || parsed?.ucsurCodepoints;
    if (!Array.isArray(expanded) || !expanded.length) return null;
    const semanticEntries = rawCartoucheSemanticEntries(displayedInnerCps, options);
    if (!semanticEntries.length) return null;
    const aligned = alignDisplayedCodepointsToExpandedSource(
      semanticEntries.map(entry => entry.cp),
      expanded
    );
    if (!aligned || aligned.length !== semanticEntries.length) return null;
    const mappedPairs = semanticEntries.map((entry, index) => ({
      displayedIndex: entry.index,
      sourceIndex: aligned[index]
    }));
    return {
      sourceCps: Array.from(expanded).map(Number).filter(Number.isFinite),
      innerSourceIndices: fillNearestMappedSourceIndices(displayedInnerCps.length, mappedPairs)
    };
  } catch {
    return null;
  }
}

function analyzeExplicitRawCodepointRun(run, options = {}) {
  if (!isExplicitRawCodepointAudioRun(run)) return null;

  const cps = runCodepointsForAudio(run);
  const segments = [];
  const speechParts = [];
  let index = 0;

  while (index < cps.length) {
    const cp = Number(cps[index]);

    if (cp === RAW_AUDIO_CARTOUCHE_START_CP) {
      const endIndex = cps.indexOf(RAW_AUDIO_CARTOUCHE_END_CP, index + 1);
      if (endIndex >= 0) {
        const innerCps = cps.slice(index + 1, endIndex);
        const semanticEntries = rawCartoucheSemanticEntries(innerCps, options);
        const sourceText = semanticEntries.length
          ? `[${semanticEntries.map(entry => entry.word).join(' ')}]`
          : '';
        if (sourceText) {
          const numericProperName = trySourceTextToNanpaProperName(sourceText, options);
          const ordinaryProperName = numericProperName
            ? ''
            : tryCartoucheSourceToSpokenSyllableText(sourceText);
          const speech = compactSpeechWhitespace(numericProperName || ordinaryProperName);
          if (speech) {
            const numericSource = numericProperName
              ? expandedNumericSourceForRawCartouche(sourceText, innerCps, options)
              : null;
            segments.push({
              kind: 'cartouche',
              startIndex: index,
              endIndex,
              sourceText,
              speech,
              numeric: !!numericProperName,
              numericSource,
              semanticInnerCps: semanticEntries.map(entry => entry.cp),
              ordinaryInnerSourceIndices: fillNearestMappedSourceIndices(
                innerCps.length,
                semanticEntries.map((entry, sourceIndex) => ({
                  displayedIndex: entry.index,
                  sourceIndex
                }))
              )
            });
            speechParts.push(speech);
          }
        }
        index = endIndex + 1;
        continue;
      }
    }

    if (cp === RAW_AUDIO_CARTOUCHE_END_CP) {
      index += 1;
      continue;
    }

    const semantic = rawCodepointAudioWordForCp(cp, options);
    if (semantic) {
      const kind = /^[.,:;!?]$/.test(semantic) ? 'punctuation' : 'word';
      segments.push({ kind, startIndex: index, endIndex: index, speech: semantic });
      speechParts.push(semantic);
    }
    index += 1;
  }

  return {
    speech: compactSpeechWhitespace(speechParts.join(' ')),
    segments
  };
}

function punctuationAliasSpeechText(run, sourceText) {
  const kind = String(run?.kind ?? '').toLowerCase();
  if (kind === 'cartouche') return '';
  const source = compactSpeechWhitespace(sourceText).toLowerCase();
  if (source === 'ota' || source === '·') return '.';
  if (source === 'kolon') return ':';
  if (source === 'koma') return ',';
  return '';
}

function isSilentTeToAudioRun(run, sourceText, audioText, options = {}) {
  if (options.silenceTeToAudio !== true) return false;
  const kind = String(run?.kind ?? '').toLowerCase();
  if (kind === 'cartouche') return false;
  const candidate = compactSpeechWhitespace(audioText || sourceText).toLowerCase();
  return candidate === 'te' || candidate === 'to';
}

function phonotacticUnknownSpeechText(sourceText) {
  const candidate = sanitizeTextToSitelenAudioText(sourceText);
  if (!candidate) return '';
  const tokens = candidate.match(/[A-Za-z']+|[.,!?;:]/g) || [];
  if (!tokens.some(token => /[A-Za-z]/.test(token))) return '';
  if (!tokens.every(token => /^[.,!?;:]$/.test(token) || isAudioTpPhonotacticWord(token))) return '';
  return compactSpeechWhitespace(candidate);
}

// Mixed numeric cartouches are contextual font runs, not legacy cartouche
// elements. The renderer has already decoded HTML references, validated the
// number and produced its canonical literal-headed proper name.
function isLiteralNumericCartoucheRun(run) {
  const el = run?._element || run?.element;
  return (run?.isMixedCartouche === true || el?.isMixedCartouche === true) &&
    (run?.isNumericCartouche === true || el?.isNumericCartouche === true);
}

function literalNumericBodySpeech(run) {
  const el = run?._element || run?.element;
  const parsed = run?.numericSemantic || el?.numericSemantic;
  if (parsed?.isLiteralTail === true) {
    const name=compactSpeechWhitespace(parsed.numericProperName || '');
    const span=run?.literalTailSpan || el?.literalTailSpan;
    const source=run?.numericSourceIndices || el?.numericSourceIndices || [];
    // Legacy headed plans retain their original spoken head. New compact
    // plans speak exactly the proper-name payload, as for literal heads.
    const compact=span && span.start===source.length-1;
    const phrase=compact ? name.replace(/^Nanpa\s+/,'') : name;
    return isCapitalizedAudioProperNamePhraseText(phrase) ? phrase : '';
  }
  if (parsed?.isLiteralHead !== true) return '';
  const head = String(parsed.headGlyph || '');
  const name = String(parsed.properName || '');
  const prefix = `${head}:(`;
  if (!head || !name.startsWith(prefix) || !name.endsWith(')')) return '';
  // Speak the exact parser-generated numeric body; the head is resolved separately.
  const body = compactSpeechWhitespace(name.slice(prefix.length, -1));
  return isCapitalizedAudioProperNamePhraseText(body) ? body : '';
}

// Renderer supplies already-decoded literal text. Never decode it twice.
// A dictionary match is exact and case-sensitive. An unmatched expression is
// spelled out using the independent character bank, not the unit dictionary.
export function resolveLiteralHeadAudio(literal, manifest = REFERENCE_AUDIO_MANIFEST) {
  const text = String(literal ?? '');
  const chars = Array.from(text);
  const exact = manifest.literal_pronunciations || {};
  const characters = manifest.character_pronunciations || {};
  const own = (bank, key) => Object.prototype.hasOwnProperty.call(bank, key);
  const make = (key, entry, bank, start, end) => {
    const spoken = compactSpeechWhitespace(typeof entry === 'string' ? entry : entry?.spoken || '');
    const valid = !!spoken && spoken.split(' ').every(isAudioTpPhonotacticWord);
    return { key, bank, start, end, spoken:valid ? spoken : '',
      unknown:!valid && !(entry === '' && /^\s+$/u.test(key)) };
  };
  if (text && own(exact, text)) return [make(text, exact[text], 'literal_pronunciations', 0, chars.length)];
  return chars.map((ch, index) => {
    if (/^\s$/u.test(ch) && !own(characters,ch)) return make(ch,'','character_pronunciations',index,index+1);
    const key = own(characters,ch) ? ch : /^[a-z]$/.test(ch) && own(characters,ch.toUpperCase()) ? ch.toUpperCase() : ch;
    return make(key, own(characters,key) ? characters[key] : undefined, 'character_pronunciations', index, index+1);
  });
}

function literalHeadAudioComponents(run, options = {}) {
  const el = run?._element || run?.element;
  const parsed = run?.numericSemantic || el?.numericSemantic;
  return resolveLiteralHeadAudio(parsed?.literalTail ?? run?.literalTail ?? el?.literalTail ?? parsed?.literalHead ?? run?.literalHead ?? el?.literalHead,
    options.audioManifest || REFERENCE_AUDIO_MANIFEST);
}

function buildLiteralNumericCartoucheSpeechUnits(run, speech, fallbackRunIndex, lineIndex, options = {}) {
  const phrase = literalNumericBodySpeech(run);
  if (!phrase) return [];
  const el = run?._element || run?.element;
  const parsed = run?.numericSemantic || el?.numericSemantic;
  const runId = runIdForAudio(run, fallbackRunIndex, lineIndex);
  const units = [];
  if (parsed?.isLiteralTail === true) {
    const tailSpan=run?.literalTailSpan || el?.literalTailSpan;
    const full=Array.from(parsed.numericBodyCodepoints || []);
    const sourceIndices=Array.from(run?.numericSourceIndices || el?.numericSourceIndices || []);
    const canonical=runCodepointsForAudio(run);
    if (!tailSpan || full.length<3) return [];
    const compact=tailSpan.start===sourceIndices.length-1;
    if (!compact && tailSpan.start!==sourceIndices.length+1) return [];
    const payload=canonical.slice(1,tailSpan.start);
    const virtualCps=compact ? [full[0],full[1],...payload] : payload;
    const virtualPhrase=compact ? `Nanpa ${phrase}` : phrase;
    const virtualRun={id:runId,runIndex:run?.runIndex,kind:'cartouche',isNumericCartouche:true,
      cps:virtualCps,audioSourceCps:full,audioSourceIndices:sourceIndices};
    const mapped=buildCartoucheSpeechUnits(virtualRun,virtualPhrase,fallbackRunIndex,lineIndex,
      {...options,nanpaColonRendering:true,cartoucheAudioMode:'numeric'},virtualPhrase);
    for (const unit of mapped) {
      if (compact && unit.wordIndex===0) continue;
      const indices=(unit.visualTargets?.[0]?.componentIndices || [])
        .filter(i=>i>=(compact?2:0) && i<virtualCps.length).map(i=>i+(compact?-1:1));
      units.push({...unit,wordIndex:unit.wordIndex-(compact?1:0),unitIndex:units.length,numericCartouchePhrase:phrase,
        literalNumericBody:compact,visualTargets:[visualTargetForComponentIndices(run,indices,fallbackRunIndex,lineIndex)]});
    }
    let wordOffset=units.reduce((n,u)=>Math.max(n,(u.wordIndex ?? -1)+1),0);
    const spans=run?.literalCharacterSpans || el?.literalCharacterSpans || [];
    for(const component of literalHeadAudioComponents(run,options).filter(c=>c.spoken)) {
      const indices=spans.slice(component.start,component.end).flatMap(span=>
        Array.from({length:span.end-span.start},(_,i)=>span.start+i));
      units.push({text:component.spoken.toLowerCase(),timingText:component.spoken.toLowerCase(),
        timingSyllables:[],kind:'cartouche-word',word:component.spoken,wordIndex:wordOffset,
        unitIndex:units.length,unitIndexInWord:0,cartoucheAudioGroupId:options.cartoucheAudioGroupId || null,
        cartoucheAudioMode:'literal',audioBank:component.bank,audioUnitKey:component.key,
        visualTargets:[visualTargetForComponentIndices(run,indices,fallbackRunIndex,lineIndex)]});
      wordOffset+=spokenWordTokens(component.spoken).length;
    }
    return units;
  }
  const headComponents = literalHeadAudioComponents(run, options).filter(c => c.spoken);
  const spans = run?.literalCharacterSpans || el?.literalCharacterSpans || [];
  const canonical = runCodepointsForAudio(run);
  const legacyHeadAndColon = run?.headAndColonSpan || el?.headAndColonSpan;
  const headSpan = run?.literalHeadSpan || el?.literalHeadSpan ||
    (legacyHeadAndColon ? {start:legacyHeadAndColon.start,end:legacyHeadAndColon.end-1} : null);
  const headEnd = Number(headSpan?.end);
  // Older render plans can still contain the separator. New ones never do.
  const colon = canonical[headEnd] === 0xF199D && legacyHeadAndColon?.end === headEnd+1 ? headEnd : null;
  let wordOffset = 0;
  for (const [componentIndex, component] of headComponents.entries()) {
    const indices = spans.slice(component.start, component.end).flatMap(span =>
      Array.from({length:span.end-span.start}, (_,i)=>span.start+i));
    if (componentIndex === headComponents.length-1 && component.end === Array.from(parsed?.literalHead || '').length && Number.isInteger(colon)) indices.push(colon);
    units.push({ text:component.spoken.toLowerCase(), timingText:component.spoken.toLowerCase(),
      timingSyllables:[], kind:'cartouche-word', word:component.spoken,
      wordIndex:wordOffset, unitIndex:units.length, unitIndexInWord:0,
      cartoucheAudioGroupId:options.cartoucheAudioGroupId || null,
      cartoucheAudioMode:'literal', audioBank:component.bank, audioUnitKey:component.key,
      visualTargets:[visualTargetForComponentIndices(run,indices,fallbackRunIndex,lineIndex)] });
    wordOffset += spokenWordTokens(component.spoken).length;
  }
  // The number was parsed by the ordinary decimal grammar. Reconstruct its
  // ordinary displayed/expanded source map and reuse the established numeric
  // syllable-to-glyph mapper, then translate its indices into this mixed run.
  const full = Array.from(parsed?.numericBodyCodepoints || []);
  const displaySource = Array.from(run?.numericSourceIndices || el?.numericSourceIndices || []);
  if (full.length < 3 || !displaySource.length || !Number.isInteger(headEnd)) return units;
  const payloadStart = headEnd + (colon == null ? 0 : 1);
  // Reinsert the two invisible ordinary numeric cells solely for mapping.
  const virtualCps = [full[0], full[1], ...canonical.slice(payloadStart, -1)];
  if (virtualCps.length !== displaySource.length) return units;
  const virtualRun = {
    id: runId, runIndex: run?.runIndex, kind: 'cartouche', isNumericCartouche: true,
    cps: virtualCps, audioSourceCps: full, audioSourceIndices: displaySource
  };
  const mapped = buildCartoucheSpeechUnits(virtualRun, `Nanpa ${phrase}`,
    fallbackRunIndex, lineIndex, { ...options, nanpaColonRendering: true,
      cartoucheAudioMode: 'numeric' }, `Nanpa ${phrase}`);
  for (const unit of mapped) {
    if (unit.wordIndex === 0) continue; // replaced by spoken literal head
    const indices = (unit.visualTargets?.[0]?.componentIndices || [])
      .filter(index => index >= 2 && index < virtualCps.length)
      .map(index => payloadStart - 2 + index);
    units.push({ ...unit, wordIndex: wordOffset + unit.wordIndex - 1,
      unitIndex: units.length, numericCartouchePhrase: phrase, literalNumericBody: true,
      visualTargets: [visualTargetForComponentIndices(run, indices, fallbackRunIndex, lineIndex)] });
  }
  return units;
}

export function speechTextForRenderRun(run, skipped = [], options = {}) {
  if (!run) return '';

  const rawProperNameQueue = Array.isArray(options)
    ? options
    : (options.rawProperNameQueue || []);

  const kind = String(run.kind ?? '').toLowerCase();
  const sourceKind = String(run.sourceKind ?? '').toLowerCase();
  const sourceText = String(run.sourceText ?? run.encodedText ?? '').trim();
  const audioText = String(run.audioText ?? run._element?.audioText ?? '').trim();
  if (!sourceText && !audioText) return '';

  if (sourceKind === 'image' || kind === 'image') {
    skipped.push({ kind: 'image', text: sourceText });
    return '';
  }

  if (isLiteralNumericCartoucheRun(run)) {
    const body = literalNumericBodySpeech(run);
    if (!body) {
      skipped.push({kind:'literal-numeric-cartouche',text:sourceText});
      return '';
    }
    const components = literalHeadAudioComponents(run, options);
    for (const component of components) if (component.unknown) {
      skipped.push({kind:'literal-character-pronunciation-missing',text:component.key});
    }
    const spoken=components.filter(c=>c.spoken).map(c=>c.spoken.toLowerCase());
    const parsed=run?.numericSemantic || run?._element?.numericSemantic || run?.element?.numericSemantic;
    return compactSpeechWhitespace((parsed?.isLiteralTail ? [body,...spoken] : [...spoken,body]).join(' '));
  }

  if (run.isQuoted || sourceKind === 'quote') {
    skipped.push({ kind: 'quoted', text: sourceText });
    return '';
  }

  if (isSilentTeToAudioRun(run, sourceText, audioText, options)) {
    skipped.push({ kind: 'silent-te-to', text: sourceText || audioText });
    return '';
  }

  const rawCodepointAudio = analyzeExplicitRawCodepointRun(run, options);
  if (rawCodepointAudio) {
    if (rawCodepointAudio.speech) return rawCodepointAudio.speech;
    skipped.push({ kind: 'raw-codepoints-silent', text: sourceText });
    return '';
  }

  const punctuationAlias = punctuationAliasSpeechText(run, sourceText);
  if (punctuationAlias) return punctuationAlias;

  if (run.isUnrecognized) {
    const phonotacticSpeech = phonotacticUnknownSpeechText(sourceText);
    if (phonotacticSpeech && options.soundOutPhonotacticUnknownWords === true) {
      return phonotacticSpeech;
    }
    skipped.push({
      kind: phonotacticSpeech ? 'phonotactic-unknown-muted' : 'invalid-phonotactic-unknown',
      text: sourceText
    });
    return '';
  }

  // Renderer-generated nasin nanpa pona glyphs deliberately retain their
  // original Arabic sourceText for selection and export reconstruction. When
  // the renderer also supplies audioText, speak that generated ordinary Toki
  // Pona word instead of attempting to pronounce the original number syntax.
  // Restrict this override to non-cartouche runs so established numeric and
  // proper-name cartouche audio behavior remains unchanged.
  if (kind !== 'cartouche' && audioText) {
    const readableAudioText = sanitizeTextToSitelenAudioText(audioText);
    if (isReadableAudioTokiPonaText(readableAudioText)) return readableAudioText;
  }

  if (kind === 'cartouche') {
    const renderedBinaryProperName = tryRenderedBinaryCartoucheToProperName(run, options);
    if (renderedBinaryProperName) return renderedBinaryProperName;

    const renderedHexProperName = tryRenderedHexCartoucheToProperName(run, options);
    if (renderedHexProperName) return renderedHexProperName;

    // A renderer-confirmed numeric proper name must use the renderer's canonical
    // nanpa-linja-n phrase before the generic capitalized-proper-name passthrough.
    // This is important when one attached source word expands to multiple spoken
    // numeric words, for example Nenewan -> Nene Wan. Otherwise sentence
    // segmentation sees one source word and can drop the Wan highlight group.
    const renderedNumericProperName = tryRenderedNumericCartoucheToProperName(run, options);
    if (renderedNumericProperName) return compactSpeechWhitespace(renderedNumericProperName);

    // A plain capitalized proper name such as Manlun may render visually as a
    // cartouche, but its audio source must remain the original proper-name word.
    if (sourceKind !== 'bracket' && isCapitalizedAudioProperNamePhraseText(sourceText)) {
      return compactSpeechWhitespace(sourceText);
    }

    const properName = trySourceTextToNanpaProperName(sourceText, options);
    if (properName) return compactSpeechWhitespace(properName);

    const cartoucheSyllables = tryCartoucheSourceToSpokenSyllableText(sourceText);
    if (cartoucheSyllables) return cartoucheSyllables;

    if (sourceKind !== 'bracket') {
      const originalProperName = takeMatchingRawProperNameForCartoucheSource(sourceText, rawProperNameQueue);
      if (originalProperName) return compactSpeechWhitespace(originalProperName);
    }

    // For non-bracket cartouches, allow already-capitalized DB/proper-name
    // source text through if readable. Do not allow lowercase glyph words such
    // as ma n lu n to fall through as ordinary speech.
    const readableCartoucheText = sanitizeTextToSitelenAudioText(sourceText);
    if (sourceKind !== 'bracket' && /[A-Z]/.test(sourceText) && isReadableAudioTokiPonaText(readableCartoucheText)) {
      return readableCartoucheText;
    }

    skipped.push({ kind: sourceKind === 'bracket' ? 'cartouche' : 'numeric-cartouche', text: sourceText });
    return '';
  }

  if (/^[.,!?;:]$/.test(sourceText)) return sourceText;

  const readableText = sanitizeTextToSitelenAudioText(sourceText);
  if (isReadableAudioTokiPonaText(readableText)) return readableText;

  skipped.push({ kind: 'unknown', text: sourceText });
  return '';
}

export function extractSpeechLinesFromRenderPlan(plan, options = {}) {
  const skipped = [];
  const lines = [];
  const rawInput = options.rawInput ?? options.sourceInput ?? '';
  const rawProperNameQueues = extractRawCapitalizedProperNameQueuesByLine(rawInput);
  const renderLines = Array.isArray(plan?.lines) ? plan.lines : [];

  for (let lineIndex = 0; lineIndex < renderLines.length; lineIndex++) {
    const line = renderLines[lineIndex];
    const parts = [];
    const sourceLineIndex = Number.isFinite(Number(line?.sourceLineIndex))
      ? Number(line.sourceLineIndex)
      : lineIndex;
    const rawProperNameQueue = rawProperNameQueues[sourceLineIndex] || [];
    for (const run of (line?.runs || [])) {
      const speech = speechTextForRenderRun(run, skipped, {
        ...options,
        rawProperNameQueue,
        lineIndex
      });
      if (speech) {
        const sourceText = String(run?.sourceText ?? run?.encodedText ?? '').trim();
        const ordinaryCartouche = String(run?.kind ?? '').toLowerCase() === 'cartouche' &&
          !isConfirmedNumericCartoucheRun(run, options) &&
          !!analyzeOrdinaryPhoneticCartoucheSource(sourceText);
        parts.push(ordinaryCartouche ? speech.toLowerCase() : speech);
      }
    }
    lines.push(compactSpeechWhitespace(parts.join(' ')));
  }

  return {
    lines,
    skipped,
    warnings: []
  };
}

// Backward-friendly alias for the name used in text-to-sitelen.html today.
export function buildTextAudioLinesFromRenderPlan(plan, rawInput = '', options = {}) {
  return extractSpeechLinesFromRenderPlan(plan, {
    ...options,
    rawInput
  });
}

function normalizePreparedAudioInput(value, rawText) {
  if (value == null) return String(rawText ?? '');
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (typeof value.audioInput === 'string') return value.audioInput;
    if (typeof value.input === 'string') return value.input;
    if (typeof value.text === 'string') return value.text;
  }
  return String(value ?? '');
}

export function prepareAudioInputForPlan(rawText, pageMap, CartoucheApi) {
  if (!CartoucheApi) return String(rawText ?? '');

  if (typeof CartoucheApi.prepareRenderAndAudioInput === 'function') {
    const prepared = CartoucheApi.prepareRenderAndAudioInput(rawText, pageMap);
    return normalizePreparedAudioInput(prepared, rawText);
  }

  if (typeof CartoucheApi.prepareAudioInput === 'function') {
    const prepared = CartoucheApi.prepareAudioInput(rawText, pageMap);
    return normalizePreparedAudioInput(prepared, rawText);
  }

  if (typeof CartoucheApi.prepareInput === 'function') {
    const prepared = CartoucheApi.prepareInput(rawText, pageMap);
    return normalizePreparedAudioInput(prepared, rawText);
  }

  return String(rawText ?? '');
}

async function buildRendererPlanForAudioInput(renderer, audioInput, rendererConfig = {}) {
  if (!renderer || typeof renderer.buildRenderPlan !== 'function') {
    throw new Error('buildSitelenAudioPlan requires a renderer with buildRenderPlan().');
  }

  let ast = rendererConfig?.ast;
  if (!ast && typeof renderer.parseInput === 'function') {
    const parsed = await renderer.parseInput({
      input: audioInput,
      parser: rendererConfig?.parser || {}
    });
    ast = parsed?.ast || null;
  }

  return await renderer.buildRenderPlan({
    ...(rendererConfig || {}),
    input: audioInput,
    ast
  });
}

export async function buildSitelenAudioPlan({
  rawText,
  pageMap,
  renderer,
  rendererConfig = {},
  CartoucheApi,
  NanpaParser = null,
  nanpaParser = null,
  nanpaLinjanMode = 'uniform',
  mixedStyle = 'short',
  relaxedNanpaLinjanParsing = false,
  relaxedNanpaLinjanRendering = false,
  nanpaColonParsing = rendererConfig?.parser?.nanpaColonParsing === true,
  nanpaColonRendering = rendererConfig?.parser?.nanpaColonRendering === true,
  enableHexParsing = rendererConfig?.parser?.enableHexParsing === true,
  enableBinaryParsing = rendererConfig?.parser?.enableBinaryParsing === true,
  enableBinaryRendering = rendererConfig?.parser?.enableBinaryRendering === true,
  silenceTeToAudio = false,
  soundOutPhonotacticUnknownWords = false,
  interpretDoubleQuotesAsTeTo = false,
  normalizeNonDrawableSourceTokens = true,
  audioManifest = REFERENCE_AUDIO_MANIFEST
} = {}) {
  const originalRaw = String(rawText ?? '');
  const raw = normalizeNonDrawableSourceTokens
    ? normalizeNonDrawableSourceTokensForAudioInput(originalRaw)
    : originalRaw;
  const audioInput = prepareAudioInputForPlan(raw, pageMap, CartoucheApi);
  const effectiveNanpaColonRendering = nanpaColonRendering === true;
  const effectiveNanpaColonParsing = nanpaColonParsing === true || effectiveNanpaColonRendering;
  const effectiveRendererConfig = {
    ...(rendererConfig || {}),
    parser: {
      ...(rendererConfig?.parser || {}),
      nanpaColonParsing: effectiveNanpaColonParsing,
      nanpaColonRendering: effectiveNanpaColonRendering,
      enableBinaryParsing,
      enableBinaryRendering
    }
  };

  if (!audioInput.trim()) {
    return {
      rawText: raw,
      originalRawText: originalRaw,
      audioInput,
      audioPlan: null,
      speechLines: [],
      lines: [],
      skipped: [],
      warnings: []
    };
  }

  const audioPlan = await buildRendererPlanForAudioInput(renderer, audioInput, effectiveRendererConfig);
  const extractionOptions = {
    sourceInput: audioInput,
    rawInput: raw,
    audioManifest,
    NanpaParser: NanpaParser || nanpaParser,
    nanpaParser: nanpaParser || NanpaParser,
    nanpaLinjanMode,
    mixedStyle,
    relaxedNanpaLinjanParsing,
    relaxedNanpaLinjanRendering,
    nanpaColonParsing: effectiveNanpaColonParsing,
    nanpaColonRendering: effectiveNanpaColonRendering,
    enableHexParsing,
    enableBinaryParsing,
    enableBinaryRendering,
    silenceTeToAudio,
    soundOutPhonotacticUnknownWords,
    interpretDoubleQuotesAsTeTo
  };
  const extracted = extractSpeechLinesFromRenderPlan(audioPlan, extractionOptions);
  const hasLiteralHeads = audioPlan?.lines?.some(line=>line.runs?.some(isLiteralNumericCartoucheRun));
  const literalSegments = hasLiteralHeads ? extractSpeechSegmentsFromRenderPlan(audioPlan,extractionOptions).segments : null;

  return {
    rawText: raw,
    originalRawText: originalRaw,
    audioInput,
    audioPlan,
    speechLines: extracted.lines,
    ...(literalSegments ? {literalSpeechSegments:literalSegments} : {}),
    lines: extracted.lines,
    skipped: extracted.skipped,
    warnings: extracted.warnings || []
  };
}

function isSitelenAudioCancelled(shouldCancel) {
  if (typeof shouldCancel !== 'function') return false;
  try { return !!shouldCancel(); }
  catch { return false; }
}

export function makeSilenceSamples(seconds, sampleRate = 48000) {
  const n = Math.max(0, Math.round(Number(seconds || 0) * Number(sampleRate || 48000)));
  return new Float32Array(n);
}

export function concatAudioSampleChunks(chunks) {
  const total = Array.from(chunks || []).reduce((sum, chunk) => sum + (chunk?.length || 0), 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks || []) {
    if (!chunk?.length) continue;
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}


function isTerminalSentencePunctuationAt(text, index) {
  const s = String(text ?? '');
  const ch = s[index];
  if (ch === '!' || ch === '?') return true;
  if (ch !== '.') return false;

  // A decimal point inside a number is not a sentence boundary.
  const prev = index > 0 ? s[index - 1] : '';
  const next = index + 1 < s.length ? s[index + 1] : '';
  if (/\d/.test(prev) && /\d/.test(next)) return false;
  return true;
}

export function splitSpeechTextIntoSentenceFragments(text) {
  const s = compactSpeechWhitespace(text);
  if (!s) return [];

  const out = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (!isTerminalSentencePunctuationAt(s, i)) continue;

    // Keep a run of adjacent sentence punctuation together, e.g. "?!".
    let end = i + 1;
    while (end < s.length && (s[end] === '!' || s[end] === '?' || s[end] === '.')) {
      if (s[end] === '.' && !isTerminalSentencePunctuationAt(s, end)) break;
      end += 1;
    }

    const fragment = compactSpeechWhitespace(s.slice(start, end));
    if (fragment) out.push({ text: fragment, endsSentence: true });
    start = end;
    i = end - 1;
  }

  const tail = compactSpeechWhitespace(s.slice(start));
  if (tail) out.push({ text: tail, endsSentence: false });
  return out;
}

function countSentenceBoundariesInSourceText(text, run = null) {
  const kind = String(run?.kind ?? '').toLowerCase();
  const sourceKind = String(run?.sourceKind ?? '').toLowerCase();

  // Numeric/ordinary cartouches, quoted text, and unknown text are not prose
  // sentence boundaries for audio/highlight alignment.
  if (
    isLiteralNumericCartoucheRun(run) ||
    kind === 'cartouche' ||
    sourceKind === 'bracket' ||
    sourceKind === 'quote' ||
    run?.isQuoted ||
    run?.isUnrecognized
  ) return 0;

  return splitSpeechTextIntoSentenceFragments(text)
    .reduce((count, fragment) => count + (fragment.endsSentence ? 1 : 0), 0);
}

function containsSpokenWord(text) {
  return /[A-Za-z]/.test(String(text ?? ''));
}

function appendUniqueRunRef(targets, run, fallbackRunIndex, lineIndex) {
  if (!Array.isArray(targets) || !run) return;
  const runIndex = Number.isFinite(Number(run.runIndex)) ? Number(run.runIndex) : fallbackRunIndex;
  const id = run.id != null ? String(run.id) : `L${lineIndex}R${runIndex}`;
  if (targets.some(item => item.id === id)) return;
  targets.push({ id, lineIndex, runIndex });
}


const AUDIO_VISUAL_CONTROL_CPS = new Set([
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

// These nanpa-linja-n punctuation words are reference-audio assets in their
// own right. They must remain one audio/highlight unit: Eke must never be
// resynthesised as separate "E" and "ke" pieces.
const WHOLE_NUMERIC_AUDIO_WORDS = new Set([
  'eke', 'eken', 'ekeke', 'ekeken', 'ekekeke', 'ekekeken',
  'keke', 'keken', 'kekeke', 'kekeken',
  'one', 'ono', 'oko', 'eko', 'oken', 'ene', 'inin',
  'nanpa', 'nasa', 'noka', 'suno', 'tenpo', 'toki', 'sike', 'mun', 'ilo', 'meso', 'lili', 'sitelen', 'kiwen', 'ma', 'lon'
]);

// A compound is one indivisible rendered visual even though its source words
// are spoken separately. Every spoken member therefore targets the complete
// run, including the joiner and both/all component glyphs.
const AUDIO_COMPOUND_JOINER_CPS = new Set([
  0x200D, // generic compound joiner (&)
  0xF1995, // stacked compound joiner (-)
  0xF1996  // scaled compound joiner (+)
]);

function compoundChainForVisibleComponent(cps, componentIndex) {
  const source = Array.from(cps || []).map(Number);
  const index = Number(componentIndex);
  if (!Number.isInteger(index) || index < 0 || index >= source.length) return [];
  if (AUDIO_VISUAL_CONTROL_CPS.has(source[index])) return [];

  let start = index;
  let end = index;
  while (start >= 2 && AUDIO_COMPOUND_JOINER_CPS.has(source[start - 1])) start -= 2;
  while (end + 2 < source.length && AUDIO_COMPOUND_JOINER_CPS.has(source[end + 1])) end += 2;
  if (start === end) return [];
  return Array.from({ length: end - start + 1 }, (_unused, offset) => start + offset);
}

function compoundVisualComponentIndices(cps, componentIndices) {
  const original = [...new Set(
    Array.from(componentIndices || []).map(Number).filter(Number.isFinite)
  )];
  for (const componentIndex of original) {
    const compound = compoundChainForVisibleComponent(cps, componentIndex);
    if (compound.length) return compound;
  }
  return original;
}

// The optional visible spacer in an abbreviated numeric cartouche represents
// the full nena e nena e source sequence (legacy en is also accepted),
// pronounced as the single reference audio unit "Ene".
const AUDIO_CP_E = 0xF1909;
const AUDIO_CP_EN = 0xF190A;
const AUDIO_CP_NENA = 0xF1940;
const AUDIO_CP_NANPA = 0xF193D;
const AUDIO_CP_NASA = 0xF193E;
const AUDIO_CP_NOKA = 0xF1943;
const AUDIO_CP_LON = 0xF192C;
const AUDIO_CP_MA = 0xF1930;
const AUDIO_CP_KIWEN = 0xF191B;
const AUDIO_CP_SUNO = 0xF1964;
const AUDIO_CP_TENPO = 0xF196B;
const AUDIO_CP_TOKI = 0xF196C;
const AUDIO_CP_SIKE = 0xF195C;
const AUDIO_CP_MUN = 0xF193A;
const AUDIO_CP_ILO = 0xF190E;
const AUDIO_CP_MESO = 0xF1982;
const AUDIO_CP_LILI = 0xF1928;
const AUDIO_CP_SITELEN = 0xF1960;
const AUDIO_TEMPORAL_HEAD_WORD_BY_CP = new Map([
  [AUDIO_CP_SIKE, 'Sike'],
  [AUDIO_CP_MUN, 'Mun'],
  [AUDIO_CP_ILO, 'Ilo'],
  [AUDIO_CP_MESO, 'Meso'],
  [AUDIO_CP_LILI, 'Lili'],
  [AUDIO_CP_SITELEN, 'Sitelen']
]);
const AUDIO_CP_COLON = 0xF199D;
const AUDIO_TYPED_DECIMAL_HEAD_CPS = new Set([AUDIO_CP_NANPA, AUDIO_CP_NASA, AUDIO_CP_NOKA, AUDIO_CP_LON, AUDIO_CP_MA, AUDIO_CP_SUNO, AUDIO_CP_TENPO, AUDIO_CP_TOKI, ...AUDIO_TEMPORAL_HEAD_WORD_BY_CP.keys()]);

function spokenWordTokens(text) {
  return String(text ?? '').match(/[A-Za-z']+/g) || [];
}

function typedDecimalAudioHeadWordFromCodepoints(cps, options = {}) {
  const source = Array.from(cps || []).map(Number);
  if (!source.length) return '';

  // Toki is a configurable numeric-cartouche start glyph in both the legacy
  // and Nanpa-colon forms. Its dedicated numeric-head recording is therefore
  // selected whenever it is the renderer-confirmed first numeric glyph.
  if (source[0] === AUDIO_CP_TOKI) return 'Toki';

  // Hex and binary numeric heads always use their visible colon as part of the
  // same whole-word audio/highlight unit. Recognize them here too so the
  // renderer-confirmed generic fallback cannot split Nasa/Noka into syllables
  // and drift out of sync with the whole-word reference-audio timeline.
  if (source.length >= 2 && source[1] === AUDIO_CP_COLON) {
    if (source[0] === AUDIO_CP_NASA) return 'Nasa';
    if (source[0] === AUDIO_CP_NOKA) return 'Noka';
    if (source[0] === AUDIO_CP_MA) return 'Ma';
    if (source[0] === AUDIO_CP_LON) return 'Lon';
    // The renderer accepts these heads without enabling generic colon syntax.
    const temporalHead = AUDIO_TEMPORAL_HEAD_WORD_BY_CP.get(source[0]);
    if (temporalHead) return temporalHead;
  }

  if (!nanpaColonRenderingEnabled(options)) return '';
  if (source.length < 2 || source[1] !== AUDIO_CP_COLON) return '';
  if (source[0] === AUDIO_CP_SUNO) return 'Suno';
  if (source[0] === AUDIO_CP_TENPO) return 'Tenpo';
  if (source[0] === AUDIO_CP_NANPA) return 'Nanpa';
  return '';
}

function typedDecimalAudioHeadWordFromSourceText(text, options = {}) {
  const words = audioGlyphTokensFromCartoucheSource(text);
  if (words.length < 2 || words[1] !== ':') return '';
  if (AUDIO_TEMPORAL_POSITION_HEADS.has(words[0])) return titleCaseAudioProperNameText(words[0]);
  if (!nanpaColonParsingEnabled(options)) return '';
  if (words[0] === 'suno') return 'Suno';
  if (words[0] === 'tenpo') return 'Tenpo';
  if (words[0] === 'toki') return 'Toki';
  if (words[0] === 'nanpa') return 'Nanpa';
  if (words[0] === 'ma') return 'Ma';
  if (words[0] === 'lon') return 'Lon';
  return '';
}

function applyTypedDateTimeAudioHead(properName, headWord) {
  const phrase = compactSpeechWhitespace(properName);
  const head = String(headWord || '').trim();
  if (!phrase || !(['Suno', 'Tenpo', 'Toki', 'Sike', 'Mun', 'Ilo', 'Meso', 'Lili', 'Sitelen'].includes(head))) return phrase;

  if (/^Nanpa(?:\s+|$)/.test(phrase)) {
    return phrase.replace(/^Nanpa(?=\s+|$)/, head);
  }

  // Outside Nanpa-colon rendering, the canonical decimal proper name begins
  // with the syllable Ne rather than the word Nanpa. A renderer-confirmed Toki
  // start glyph replaces only that initial Ne audio unit; the rest of the
  // canonical numeric pronunciation remains unchanged.
  if (head === 'Toki' && /^Ne[A-Za-z']/.test(phrase)) {
    const tail = phrase.slice(2).trim();
    if (!tail) return head;
    return `${head} ${tail[0].toUpperCase()}${tail.slice(1)}`;
  }

  return phrase;
}

export function splitAudioTpWordIntoSyllables(rawWord) {
  const source = String(rawWord ?? '').replace(/[^A-Za-z']/g, '');
  const lower = source.replace(/'/g, '').toLowerCase();
  if (!lower) return [];

  const out = [];
  let i = 0;
  while (i < lower.length) {
    const start = i;
    if (TP_CONS.has(lower[i])) i += 1;
    if (i >= lower.length || !TP_VOWS.has(lower[i])) return [source];
    i += 1;
    if (i < lower.length && lower[i] === 'n') {
      const next = i + 1 < lower.length ? lower[i + 1] : '';
      if (!next || TP_CONS.has(next)) i += 1;
    }
    out.push(source.slice(start, i));
  }
  return out.filter(Boolean);
}

function runIdForAudio(run, fallbackRunIndex, lineIndex) {
  const runIndex = Number.isFinite(Number(run?.runIndex)) ? Number(run.runIndex) : fallbackRunIndex;
  return run?.id != null ? String(run.id) : `L${lineIndex}R${runIndex}`;
}

function runCodepointsForAudio(run) {
  const direct = Array.isArray(run?.cps) ? run.cps : run?._element?.cps;
  if (Array.isArray(direct) && direct.length) return direct.map(Number).filter(Number.isFinite);
  if (Number.isFinite(Number(run?._element?.cp))) return [Number(run._element.cp)];
  return [];
}


function splitAudioTpTextIntoSyllableSpans(rawText) {
  const source = String(rawText ?? '').replace(/[^A-Za-z']/g, '');
  const lower = source.replace(/'/g, '').toLowerCase();
  if (!lower) return [];

  const spans = [];
  let index = 0;
  while (index < lower.length) {
    const start = index;
    if (TP_CONS.has(lower[index])) index += 1;
    if (index >= lower.length || !TP_VOWS.has(lower[index])) return [];
    index += 1;
    if (index < lower.length && lower[index] === 'n') {
      const next = index + 1 < lower.length ? lower[index + 1] : '';
      if (!next || TP_CONS.has(next)) index += 1;
    }
    spans.push({ text: lower.slice(start, index), start, end: index, bank: 'syllables' });
  }
  return spans;
}

function splitOrdinaryCartoucheSoundIntoAudioSpans(spelled) {
  const source = String(spelled ?? '').toLowerCase();
  if (!source) return [];

  // Ordinary cartouches are always sounded from the general syllable bank.
  // A single vowel is therefore a valid one-letter syllable; only isolated
  // consonants and other unsyllabifiable residual sounds use letter_sounds.
  const completeSyllables = splitAudioTpTextIntoSyllableSpans(source);
  if (completeSyllables.length) return completeSyllables;

  // For an otherwise unsyllabifiable name, keep finding complete TP syllables
  // wherever possible and use isolated letter sounds only for the residual
  // sounds. A syllable may span multiple source glyphs.
  const spans = [];
  let index = 0;
  while (index < source.length) {
    const start = index;
    let end = index;

    if (TP_VOWS.has(source[index])) {
      end = index + 1;
      if (end < source.length && source[end] === 'n') {
        const next = end + 1 < source.length ? source[end + 1] : '';
        if (!next || TP_CONS.has(next)) end += 1;
      }
    } else if (
      TP_CONS.has(source[index]) &&
      index + 1 < source.length &&
      TP_VOWS.has(source[index + 1])
    ) {
      end = index + 2;
      if (end < source.length && source[end] === 'n') {
        const next = end + 1 < source.length ? source[end + 1] : '';
        if (!next || TP_CONS.has(next)) end += 1;
      }
    }

    if (end > start) {
      spans.push({ text: source.slice(start, end), start, end, bank: 'syllables' });
      index = end;
      continue;
    }

    spans.push({ text: source[index], start: index, end: index + 1, bank: 'letter_sounds' });
    index += 1;
  }
  return spans;
}

function ordinaryCartoucheGroupComponentIndices(run, groups) {
  const cps = runCodepointsForAudio(run);
  const semanticIndices = [];
  for (let index = 0; index < cps.length; index++) {
    if (!AUDIO_VISUAL_CONTROL_CPS.has(Number(cps[index]))) semanticIndices.push(index);
  }

  const expectedCount = Array.from(groups || []).reduce((sum, group) => (
    sum + 1 +
    Math.max(0, Math.trunc(Number(group?.tallyCount) || 0)) +
    Math.max(0, Math.trunc(Number(group?.moraCount) || 0)) +
    (group?.wholeWord === true ? 1 : 0)
  ), 0);

  const mapped = [];
  if (semanticIndices.length === expectedCount) {
    let cursor = 0;
    for (const group of groups || []) {
      const count = 1 +
        Math.max(0, Math.trunc(Number(group?.tallyCount) || 0)) +
        Math.max(0, Math.trunc(Number(group?.moraCount) || 0)) +
        (group?.wholeWord === true ? 1 : 0);
      mapped.push(semanticIndices.slice(cursor, cursor + count));
      cursor += count;
    }
    return mapped.map(indices => compoundVisualComponentIndices(cps, indices));
  }

  // Conservative fallback for adapter-specific codepoint layouts: preserve the
  // established one-visible-component progression. A whole-word colon is
  // silent audio structure belonging to the preceding source glyph, so attach
  // exactly the next visible component to that glyph and advance past it.
  // Do not absorb tally/mora components here; doing so changes highlight
  // granularity and can grow later targets beyond their original glyph cells.
  const visibleGroups = visibleComponentGroups(cps);
  let visibleCursor = 0;
  for (const group of (groups || [])) {
    const indices = Array.from(visibleGroups[visibleCursor] || []);
    visibleCursor += 1;
    if (group?.wholeWord === true && visibleCursor < visibleGroups.length) {
      indices.push(...Array.from(visibleGroups[visibleCursor] || []));
      visibleCursor += 1;
    }
    mapped.push(compoundVisualComponentIndices(cps, indices));
  }
  return mapped;
}

function buildOrdinaryPhoneticCartoucheSpeechUnits(
  run,
  analyzed,
  fallbackRunIndex,
  lineIndex,
  options = {}
) {
  const spans = splitOrdinaryCartoucheSoundIntoAudioSpans(analyzed?.spelled);
  if (!spans.length) return [];

  const groupComponents = ordinaryCartoucheGroupComponentIndices(run, analyzed.groups);
  const word = analyzed.displayText;

  return spans.map((span, unitIndex) => {
    const groupIndices = [...new Set(
      analyzed.letters
        .slice(span.start, span.end)
        .map(letter => Number(letter.groupIndex))
        .filter(Number.isFinite)
    )];
    const componentIndices = [...new Set(
      groupIndices.flatMap(groupIndex => groupComponents[groupIndex] || [])
    )];
    const text = unitIndex === 0
      ? titleCaseAudioProperNameText(span.text)
      : span.text;
    const letterSound = span.bank === 'letter_sounds';

    return {
      text,
      timingText: span.text,
      timingSyllables: [span.text],
      kind: letterSound ? 'cartouche-letter-sound' : 'cartouche-syllable',
      word,
      wordIndex: 0,
      unitIndex,
      unitIndexInWord: unitIndex,
      wholeNumericPunctuationWord: false,
      suppressActiveHighlight: false,
      numericCartouche: false,
      recognizedNumericCartouche: false,
      cartoucheAudioGroupId: options?.cartoucheAudioGroupId || null,
      cartoucheAudioMode: 'ordinary',
      forceOrdinarySyllableAudio: !letterSound,
      audioBank: letterSound ? 'letter_sounds' : null,
      audioUnitKey: letterSound ? span.text : '',
      numericCartoucheRunId: null,
      numericCartouchePhrase: '',
      numericAudioUnitKey: '',
      visualTargets: [
        visualTargetForComponentIndices(run, componentIndices, fallbackRunIndex, lineIndex)
      ]
    };
  });
}

function runAudioSourceCodepoints(run) {
  const direct = Array.isArray(run?.audioSourceCps)
    ? run.audioSourceCps
    : run?._element?.audioSourceCps;
  if (Array.isArray(direct) && direct.length) return direct.map(Number).filter(Number.isFinite);
  return runCodepointsForAudio(run);
}

function runAudioSourceIndices(run, componentCount) {
  const direct = Array.isArray(run?.audioSourceIndices)
    ? run.audioSourceIndices
    : run?._element?.audioSourceIndices;
  if (Array.isArray(direct) && direct.length === componentCount) {
    return direct.map((value, index) => Number.isFinite(Number(value)) ? Number(value) : index);
  }
  return Array.from({ length: componentCount }, (_unused, index) => index);
}

function isRenderedHexCartouche(run) {
  return run?.isHexCartouche === true ||
    run?._element?.isHexCartouche === true ||
    run?.element?.isHexCartouche === true ||
    Number(run?.numericBase ?? run?._element?.numericBase ?? run?.element?.numericBase) === 16;
}

function hexSemanticForAudioRun(run) {
  const semantic = run?.hexSemantic ?? run?._element?.hexSemantic ?? run?.element?.hexSemantic;
  if (!semantic || typeof semantic !== 'object' || !Array.isArray(semantic.parts)) return null;
  const parts = [];
  let digits = '';
  for (const part of semantic.parts) {
    if (part?.kind === 'digits') {
      const value = String(part.digits ?? '').toUpperCase();
      if (!value || !/^[0-9A-F]+$/.test(value)) return null;
      parts.push({ kind: 'digits', digits: value });
      digits += value;
      continue;
    }
    if (part?.kind === 'delimiter') {
      parts.push({ kind: 'delimiter', char: typeof part.char === 'string' && part.char.length ? part.char : null });
      continue;
    }
    return null;
  }
  if (!digits || !parts.length || parts[0].kind !== 'digits') return null;
  return { kind: 'hex', digits, parts };
}

function canonicalHexHashFromSemantic(semantic) {
  if (!semantic?.parts?.length) return '';
  let out = '#';
  for (const part of semantic.parts) {
    if (part?.kind === 'digits') out += String(part.digits || '').toUpperCase();
    else if (part?.kind === 'delimiter') out += (part.char != null ? String(part.char) : ':');
    else return '';
  }
  return out.length > 1 ? out : '';
}

function parseHexForAudio(source, options = {}) {
  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser || typeof NanpaParser.parseNumber !== 'function') return null;
  try {
    const parsed = NanpaParser.parseNumber(String(source ?? '').trim(), {
      mode: options.nanpaLinjanMode || options.mode || 'uniform',
      mixedStyle: options.mixedStyle || 'short',
      relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
      abbreviateNumericCartouches: !!options.abbreviateNumericCartouches,
      enableHexParsing: true
    });
    return parsed?.isHex === true || Number(parsed?.numberBase) === 16 ? parsed : null;
  } catch {
    return null;
  }
}

function tryRenderedHexCartoucheToParsed(run, options = {}) {
  const semantic = hexSemanticForAudioRun(run);
  if (semantic) {
    const hash = canonicalHexHashFromSemantic(semantic);
    const parsed = parseHexForAudio(hash, options);
    if (parsed) return parsed;
  }
  if (!isRenderedHexCartouche(run)) return null;
  const sourceText = String(run?.sourceText ?? run?.encodedText ?? run?._element?.sourceText ?? '').trim();
  return sourceText ? parseHexForAudio(sourceText, options) : null;
}

function trySourceTextToHexParsed(text, options = {}) {
  if (options.enableHexParsing !== true) return null;
  return parseHexForAudio(text, options);
}

function tryRenderedHexCartoucheToProperName(run, options = {}) {
  return compactSpeechWhitespace(tryRenderedHexCartoucheToParsed(run, options)?.properName || '');
}

function isRenderedBinaryCartouche(run) {
  return run?.isBinaryCartouche === true ||
    run?._element?.isBinaryCartouche === true ||
    run?.element?.isBinaryCartouche === true ||
    Number(run?.numericBase ?? run?._element?.numericBase ?? run?.element?.numericBase) === 2;
}

function binarySemanticForAudioRun(run) {
  const semantic = run?.binarySemantic ?? run?._element?.binarySemantic ?? run?.element?.binarySemantic;
  if (!semantic || typeof semantic !== 'object' || !Array.isArray(semantic.parts)) return null;
  const parts = [];
  let digits = '';
  for (const part of semantic.parts) {
    if (part?.kind === 'digits') {
      const value = String(part.digits ?? '');
      if (!value || !/^[01]+$/.test(value)) return null;
      parts.push({ kind: 'digits', digits: value });
      digits += value;
      continue;
    }
    if (part?.kind === 'delimiter') {
      parts.push({ kind: 'delimiter', char: typeof part.char === 'string' && part.char.length ? part.char : null });
      continue;
    }
    return null;
  }
  if (!digits || !parts.length || parts[0].kind !== 'digits') return null;
  return { kind: 'binary', digits, parts };
}

function canonicalBinaryPrefixFromSemantic(semantic) {
  if (!semantic?.parts?.length) return '';
  let out = '0b';
  for (const part of semantic.parts) {
    if (part?.kind === 'digits') out += String(part.digits || '');
    else if (part?.kind === 'delimiter') out += (part.char != null ? String(part.char) : ':');
    else return '';
  }
  return out.length > 2 ? out : '';
}

function parseBinaryForAudio(source, options = {}) {
  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser || typeof NanpaParser.parseNumber !== 'function') return null;
  try {
    const parsed = NanpaParser.parseNumber(String(source ?? '').trim(), {
      mode: options.nanpaLinjanMode || options.mode || 'uniform',
      mixedStyle: options.mixedStyle || 'short',
      relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
      relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
      abbreviateNumericCartouches: !!options.abbreviateNumericCartouches,
      enableBinaryParsing: true,
      enableBinaryRendering: true
    });
    return parsed?.isBinary === true || Number(parsed?.numberBase) === 2 ? parsed : null;
  } catch {
    return null;
  }
}

function tryRenderedBinaryCartoucheToParsed(run, options = {}) {
  const semantic = binarySemanticForAudioRun(run);
  if (semantic) {
    const prefix = canonicalBinaryPrefixFromSemantic(semantic);
    const parsed = parseBinaryForAudio(prefix, options);
    if (parsed) return parsed;
  }
  if (!isRenderedBinaryCartouche(run)) return null;
  const sourceText = String(run?.sourceText ?? run?.encodedText ?? run?._element?.sourceText ?? '').trim();
  return sourceText ? parseBinaryForAudio(sourceText, options) : null;
}

function trySourceTextToBinaryParsed(text, options = {}) {
  if (options.enableBinaryParsing !== true && options.enableBinaryRendering !== true) return null;
  return parseBinaryForAudio(text, options);
}

function tryRenderedBinaryCartoucheToProperName(run, options = {}) {
  return compactSpeechWhitespace(tryRenderedBinaryCartoucheToParsed(run, options)?.properName || '');
}

function coordinateAudioMetadata(run) {
  const sources = [run, run?._element, run?.element];
  for (const source of sources) {
    if (!source || source.isCoordinateCartouche !== true) continue;
    const head = String(source.coordinateHead || '').trim().toLowerCase();
    const components = Array.isArray(source.coordinateComponents) ? source.coordinateComponents : [];
    if ((head === 'ma' || head === 'lon') && components.length) return { head, components };
  }
  return null;
}

function coordinateCapsWithCanonicalMaSign(caps, head) {
  const source = String(caps ?? '').trim().toUpperCase();
  if (head !== 'ma' || !source.startsWith('NE') || !source.endsWith('N')) return source;
  if (source.startsWith('NENS') || source.startsWith('NENO')) return source;
  return 'NENS' + source.slice(2);
}

function stripLeadingNanpaAudioHead(text) {
  return compactSpeechWhitespace(String(text ?? '').replace(/^Nanpa(?:\s+|$)/, ''));
}

function tryRenderedCoordinateCartoucheToProperName(run, options = {}) {
  const metadata = coordinateAudioMetadata(run);
  if (!metadata) return '';

  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return '';

  const bodies = [];
  for (const component of metadata.components) {
    const caps = coordinateCapsWithCanonicalMaSign(component?.caps, metadata.head);
    const properName = splitNanpaCapsToAudioProperName(caps, NanpaParser, options);
    const body = stripLeadingNanpaAudioHead(properName);
    if (!body) return '';
    bodies.push(body);
  }

  if (metadata.head === 'ma' && bodies.length !== 2) return '';
  if (metadata.head === 'lon' && bodies.length < 2) return '';

  const headWord = metadata.head === 'ma' ? 'Ma' : 'Lon';
  return compactSpeechWhitespace([headWord, ...bodies.flatMap((body, index) => index ? ['Eke', body] : [body])].join(' '));
}


function coordinateAudioSourceLayout(run, metadata) {
  const sourceCps = runAudioSourceCodepoints(run);
  const displayedCps = runCodepointsForAudio(run);
  const sourceIndices = runAudioSourceIndices(run, displayedCps.length);
  if (!sourceCps.length || !displayedCps.length || !metadata?.components?.length) return null;

  // Coordinate semantics remain ma/lon even when the caller explicitly
  // overrides the visible numeric start glyph. Accept the same typed numeric
  // heads as the rest of the audio planner and let the rendered source decide
  // which whole opening unit is spoken/highlighted.
  if (!AUDIO_TYPED_DECIMAL_HEAD_CPS.has(Number(sourceCps[0])) || sourceCps[1] !== AUDIO_CP_COLON) return null;
  if (sourceCps[sourceCps.length - 1] !== AUDIO_CP_NANPA) return null;

  const separators = [];
  const finalSourceIndex = sourceCps.length - 1;
  for (let index = 2; index + 3 < finalSourceIndex; index++) {
    if (
      sourceCps[index] === AUDIO_CP_NENA &&
      sourceCps[index + 1] === AUDIO_CP_E &&
      sourceCps[index + 2] === AUDIO_CP_KIWEN &&
      sourceCps[index + 3] === AUDIO_CP_E
    ) {
      separators.push({
        start: index,
        ekeStart: index + 1,
        kiwen: index + 2,
        ekeEnd: index + 4
      });
      index += 3;
    }
  }
  if (separators.length !== metadata.components.length - 1) return null;

  const componentRanges = [];
  let cursor = 2;
  for (const separator of separators) {
    if (separator.start <= cursor) return null;
    componentRanges.push({ start: cursor, end: separator.start });
    cursor = separator.ekeEnd;
  }
  if (cursor >= finalSourceIndex) return null;
  componentRanges.push({ start: cursor, end: finalSourceIndex });
  if (componentRanges.length !== metadata.components.length) return null;

  return {
    sourceCps,
    displayedCps,
    sourceIndices,
    separators,
    componentRanges,
    finalSourceIndex
  };
}

function coordinateDisplayedIndicesForExactSourceIndex(layout, sourceIndex, expectedCp = null) {
  const out = [];
  for (let index = 0; index < layout.displayedCps.length; index++) {
    if (Number(layout.sourceIndices[index]) !== Number(sourceIndex)) continue;
    if (expectedCp != null && Number(layout.displayedCps[index]) !== Number(expectedCp)) continue;
    out.push(index);
  }
  return out;
}

function appendUniqueComponentIndices(target, extra) {
  const seen = new Set(Array.from(target || []).map(Number).filter(Number.isFinite));
  for (const value of Array.from(extra || [])) {
    const index = Number(value);
    if (!Number.isFinite(index) || seen.has(index)) continue;
    target.push(index);
    seen.add(index);
  }
  return target;
}

/**
 * Build coordinate audio with the same nasal-boundary semantics as every other
 * nanpa-linja-n cartouche. Each scalar component is first converted through the
 * ordinary nanpa proper-name splitter, so its terminal N is attached to the
 * preceding syllable. Between components the full source boundary is NEKE
 * (nena e kiwen e): the leading N belongs to that preceding syllable and the
 * remaining EKE is one whole reference-audio/highlight unit. The final closing
 * nanpa supplies the terminal N of the final component.
 */
function buildCoordinateCartoucheSpeechUnits(run, fallbackRunIndex, lineIndex, options = {}) {
  const metadata = coordinateAudioMetadata(run);
  if (!metadata) return [];
  if (metadata.head === 'ma' && metadata.components.length !== 2) return [];
  if (metadata.head === 'lon' && metadata.components.length < 2) return [];

  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return [];

  const bodies = [];
  for (const component of metadata.components) {
    const caps = coordinateCapsWithCanonicalMaSign(component?.caps, metadata.head);
    const properName = splitNanpaCapsToAudioProperName(caps, NanpaParser, options);
    const body = stripLeadingNanpaAudioHead(properName);
    if (!body) return [];
    bodies.push(body);
  }

  const layout = coordinateAudioSourceLayout(run, metadata);
  if (!layout) return [];

  const forceOrdinaryCartoucheAudio = options?.cartoucheAudioMode === 'ordinary';
  const numericCartouche = !forceOrdinaryCartoucheAudio;
  const numericCartoucheRunId = numericCartouche
    ? runIdForAudio(run, fallbackRunIndex, lineIndex)
    : null;
  const headWord = typedDecimalAudioHeadWordFromCodepoints(layout.sourceCps, options)
    || (metadata.head === 'ma' ? 'Ma' : 'Lon');
  const numericCartouchePhrase = compactSpeechWhitespace(
    [headWord, ...bodies.flatMap((body, index) => index ? ['Eke', body] : [body])].join(' ')
  );

  const unitsOut = [];
  let unitIndex = 0;
  let wordIndex = 0;

  const pushUnit = ({
    text,
    word,
    unitIndexInWord,
    componentIndices,
    wholeNumericPunctuationWord = false
  }) => {
    const normalizedText = String(text || '');
    unitsOut.push({
      text: normalizedText,
      timingText: normalizedText,
      timingSyllables: [normalizedText.toLowerCase()],
      kind: wholeNumericPunctuationWord ? 'numeric-punctuation-word' : 'cartouche-syllable',
      word,
      wordIndex,
      unitIndex,
      unitIndexInWord,
      wholeNumericPunctuationWord,
      suppressActiveHighlight: false,
      numericCartouche,
      recognizedNumericCartouche: true,
      coordinateCartouche: true,
      coordinateHead: metadata.head,
      coordinateKind: metadata.head === 'ma' ? 'latlong' : 'coordinates',
      cartoucheAudioGroupId: options?.cartoucheAudioGroupId || null,
      cartoucheAudioMode: numericCartouche ? 'numeric' : 'ordinary',
      forceOrdinarySyllableAudio: !numericCartouche,
      audioBank: null,
      audioUnitKey: '',
      numericCartoucheRunId,
      numericCartouchePhrase,
      numericAudioUnitKey: numericCartouche ? normalizeAudioWord(normalizedText) : '',
      visualTargets: [
        visualTargetForComponentIndices(
          run,
          componentIndices,
          fallbackRunIndex,
          lineIndex
        )
      ]
    });
    unitIndex += 1;
  };

  // The opening semantic glyph and colon are one purpose-recorded numeric unit.
  const headIndices = [
    ...coordinateDisplayedIndicesForExactSourceIndex(layout, 0, layout.sourceCps[0]),
    ...coordinateDisplayedIndicesForExactSourceIndex(layout, 1, AUDIO_CP_COLON)
  ];
  pushUnit({
    text: headWord,
    word: headWord,
    unitIndexInWord: 0,
    componentIndices: headIndices,
    wholeNumericPunctuationWord: true
  });
  wordIndex += 1;

  for (let componentIndex = 0; componentIndex < bodies.length; componentIndex++) {
    const componentRange = layout.componentRanges[componentIndex];

    // Reuse the established scalar numeric-cartouche highlight mapping for each
    // coordinate component instead of proportionally distributing speech
    // letters across the coordinate's expanded source span. The proportional
    // mapping can straddle adjacent retained glyphs in abbreviated coordinates
    // (for example ona+wan or awen+seli), causing two glyphs to highlight as one
    // syllable on either side of Eke. A scalar run for the same component already
    // has the correct one-unit-per-visible-glyph behavior in abbreviated output
    // and the established scaffold grouping in full output.
    const displayedComponentIndices = [];
    for (let displayedIndex = 0; displayedIndex < layout.sourceIndices.length; displayedIndex++) {
      const sourceIndex = Number(layout.sourceIndices[displayedIndex]);
      if (!Number.isFinite(sourceIndex)) continue;
      if (sourceIndex >= componentRange.start && sourceIndex < componentRange.end) {
        displayedComponentIndices.push(displayedIndex);
      }
    }
    if (!displayedComponentIndices.length) return [];

    const scalarSourceBody = layout.sourceCps.slice(componentRange.start, componentRange.end);
    const scalarDisplayBody = displayedComponentIndices.map(index => layout.displayedCps[index]);
    if (!scalarSourceBody.length || !scalarDisplayBody.length) return [];

    // Synthetic Nanpa-colon wrapper: only the body mapping is reused. The
    // coordinate's real Ma/Lon opening and Eke separators remain dedicated units.
    const scalarSourceCps = [
      AUDIO_CP_NANPA,
      AUDIO_CP_COLON,
      ...scalarSourceBody,
      AUDIO_CP_NANPA
    ];
    const scalarDisplayCps = [
      AUDIO_CP_NANPA,
      AUDIO_CP_COLON,
      ...scalarDisplayBody,
      AUDIO_CP_NANPA
    ];
    const scalarFinalDisplayIndex = scalarDisplayCps.length - 1;
    const scalarSourceIndices = [
      0,
      1,
      ...displayedComponentIndices.map(displayedIndex =>
        2 + (Number(layout.sourceIndices[displayedIndex]) - componentRange.start)
      ),
      scalarSourceCps.length - 1
    ];

    const syntheticScalarRun = {
      id: `${runIdForAudio(run, fallbackRunIndex, lineIndex)}:coordinate-component-${componentIndex}`,
      runIndex: Number.isFinite(Number(run?.runIndex)) ? Number(run.runIndex) : fallbackRunIndex,
      kind: 'cartouche',
      cps: scalarDisplayCps,
      audioSourceCps: scalarSourceCps,
      audioSourceIndices: scalarSourceIndices,
      isNumericCartouche: true,
      sourceText: ''
    };

    const scalarUnits = buildCartoucheSpeechUnits(
      syntheticScalarRun,
      '',
      fallbackRunIndex,
      lineIndex,
      {
        ...options,
        // The synthetic wrapper exists only to isolate the scalar body mapping;
        // force the same exact two-glyph Nanpa: opening used by the typed numeric
        // path so it cannot shift the first component unit.
        nanpaColonParsing: true,
        nanpaColonRendering: true
      }
    );
    if (!scalarUnits.length) return [];

    const bodyUnits = scalarUnits.filter((unit, index) =>
      !(index === 0 && normalizeAudioWord(unit?.text) === 'nanpa')
    );
    if (!bodyUnits.length) return [];

    const boundaryDisplayIndices = componentIndex < layout.separators.length
      ? coordinateDisplayedIndicesForExactSourceIndex(
          layout,
          layout.separators[componentIndex].start,
          AUDIO_CP_NENA
        )
      : coordinateDisplayedIndicesForExactSourceIndex(
          layout,
          layout.finalSourceIndex,
          AUDIO_CP_NANPA
        );

    const remapScalarComponentIndices = indices => {
      const out = [];
      const seen = new Set();
      const append = value => {
        const index = Number(value);
        if (!Number.isFinite(index) || seen.has(index)) return;
        out.push(index);
        seen.add(index);
      };

      for (const value of Array.from(indices || [])) {
        const syntheticIndex = Number(value);
        if (!Number.isFinite(syntheticIndex)) continue;

        // Synthetic body positions 2..N map one-for-one to the actual displayed
        // coordinate component positions.
        if (syntheticIndex >= 2 && syntheticIndex < scalarFinalDisplayIndex) {
          const bodyIndex = syntheticIndex - 2;
          if (bodyIndex >= 0 && bodyIndex < displayedComponentIndices.length) {
            append(displayedComponentIndices[bodyIndex]);
          }
          continue;
        }

        // The scalar closing Nanpa supplies the terminal -n. For an intermediate
        // full coordinate component that -n is represented by the leading nena
        // of NEKE; in abbreviated output that nena is intentionally hidden. For
        // the final component it maps to the coordinate's visible closing nanpa.
        if (syntheticIndex === scalarFinalDisplayIndex) {
          for (const actualIndex of boundaryDisplayIndices) append(actualIndex);
        }
      }
      return out;
    };

    let scalarWordIndex = null;
    for (const scalarUnit of bodyUnits) {
      if (scalarWordIndex == null) {
        scalarWordIndex = scalarUnit.wordIndex;
      } else if (scalarUnit.wordIndex !== scalarWordIndex) {
        wordIndex += 1;
        scalarWordIndex = scalarUnit.wordIndex;
      }

      const sourceTarget = scalarUnit?.visualTargets?.[0];
      const componentIndices = remapScalarComponentIndices(sourceTarget?.componentIndices);
      pushUnit({
        text: scalarUnit.text,
        word: scalarUnit.word,
        unitIndexInWord: scalarUnit.unitIndexInWord,
        componentIndices,
        wholeNumericPunctuationWord: scalarUnit.wholeNumericPunctuationWord === true
      });
    }
    wordIndex += 1;

    if (componentIndex < layout.separators.length) {
      const separator = layout.separators[componentIndex];
      const ekeIndices = coordinateDisplayedIndicesForExactSourceIndex(
        layout,
        separator.kiwen,
        AUDIO_CP_KIWEN
      );
      pushUnit({
        text: 'Eke',
        word: 'Eke',
        unitIndexInWord: 0,
        componentIndices: ekeIndices,
        wholeNumericPunctuationWord: true
      });
      wordIndex += 1;
    }
  }

  return unitsOut;
}

/**
 * Numeric-cartouche audio must follow the renderer's canonical numeric
 * metadata, not legacy source spelling. This matters for accepted compatibility
 * forms such as [nanpa en nena en ...], which the renderer normalizes to the
 * modern unsigned cartouche before drawing. Reconstruct the proper name from
 * that canonical expanded codepoint stream so speech and highlight units match
 * what is actually visible.
 */
function tryRenderedNumericCartoucheToProperName(run, options = {}) {
  if (isRenderedHexCartouche(run) || isRenderedBinaryCartouche(run)) return '';
  const coordinateProperName = tryRenderedCoordinateCartoucheToProperName(run, options);
  if (coordinateProperName) return coordinateProperName;
  if (!(
    run?.isNumericCartouche === true ||
    run?._element?.isNumericCartouche === true ||
    run?.element?.isNumericCartouche === true
  )) return '';

  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser || typeof NanpaParser.codepointsToWords !== 'function') return '';

  const sourceCps = runAudioSourceCodepoints(run);
  if (!sourceCps.length) return '';

  try {
    const words = Array.from(NanpaParser.codepointsToWords(sourceCps) || [])
      .map(value => {
        const word = normalizeTpGlyphToken(value);
        // The shared parser's codepoint decoder names U+F199D "kolon" for
        // ordinary glyph output. Numeric nanpa-colon syntax is written with
        // the literal token ":", so normalize the alias before reconstructing
        // the renderer-confirmed numeric source. Without this conversion an
        // attached input such as Nanpalusen falls through as one surface word,
        // and sentence grouping drops its Lu/Sen highlight units.
        return word === 'kolon' ? ':' : word;
      })
      .filter(Boolean);
    if (words.length < 3 ||
        !(words[0] === 'nanpa' || words[0] === 'suno' || words[0] === 'tenpo' || words[0] === 'toki' || AUDIO_TEMPORAL_POSITION_HEADS.has(words[0])) ||
        words[words.length - 1] !== 'nanpa') return '';

    // Toki is a visual numeric-head override, not a different numeric grammar.
    // Reconstruct the canonical Nanpa source for parsing, then restore Toki in
    // the spoken phrase so the dedicated numeric-head WAV and visual target
    // remain aligned without shifting any later unit indexes.
    if (words[0] === 'toki') {
      const canonicalWords = ['nanpa', ...words.slice(1)];
      const canonicalProperName = compactSpeechWhitespace(
        trySourceTextToNanpaProperName(`[${canonicalWords.join(' ')}]`, options)
      );
      return applyTypedDateTimeAudioHead(canonicalProperName, 'Toki');
    }

    // For temporal numeric heads, let the new parser interpret the verified
    // source stream as-is (one typed cartouche, not a separate unit glyph).
    return compactSpeechWhitespace(
      trySourceTextToNanpaProperName(`[${words.join(' ')}]`, options)
    );
  } catch {
    return '';
  }
}

function alignDisplayedCodepointsToExpandedSource(displayedCps, expandedSourceCps) {
  const displayed = Array.from(displayedCps || []).map(Number).filter(Number.isFinite);
  const source = Array.from(expandedSourceCps || []).map(Number).filter(Number.isFinite);
  if (!displayed.length || source.length < displayed.length) return null;

  const memo = new Map();
  const solve = (displayIndex, sourceStart) => {
    if (displayIndex >= displayed.length) return [];
    const key = `${displayIndex}:${sourceStart}`;
    if (memo.has(key)) return memo.get(key);

    const remainingDisplayed = displayed.length - displayIndex;
    const lastPossibleSourceIndex = source.length - remainingDisplayed;
    for (let sourceIndex = sourceStart; sourceIndex <= lastPossibleSourceIndex; sourceIndex++) {
      if (source[sourceIndex] !== displayed[displayIndex]) continue;
      const tail = solve(displayIndex + 1, sourceIndex + 1);
      if (tail) {
        const result = [sourceIndex, ...tail];
        memo.set(key, result);
        return result;
      }
    }

    memo.set(key, null);
    return null;
  };

  return solve(0, 0);
}

function expandedAudioSourceForAbbreviatedNumericCartouche(run, options, displayedCps) {
  const sourceText = String(run?.sourceText ?? run?.encodedText ?? '').trim();
  const decoded = parseAbbreviatedNanpaLinjanCartoucheSource(sourceText, options);
  const expandedSourceCps = decoded?.parsed?.innerCodepoints || decoded?.parsed?.ucsurCodepoints;
  if (!Array.isArray(expandedSourceCps) || !expandedSourceCps.length) return null;

  const sourceIndices = alignDisplayedCodepointsToExpandedSource(displayedCps, expandedSourceCps);
  if (!sourceIndices || sourceIndices.length !== displayedCps.length) return null;

  return {
    sourceCps: Array.from(expandedSourceCps).map(Number).filter(Number.isFinite),
    sourceIndices
  };
}

function visualTargetForComponentIndices(run, componentIndices, fallbackRunIndex, lineIndex) {
  const unique = [...new Set(Array.from(componentIndices || []).map(Number).filter(Number.isFinite))];
  return {
    runId: runIdForAudio(run, fallbackRunIndex, lineIndex),
    lineIndex,
    runIndex: Number.isFinite(Number(run?.runIndex)) ? Number(run.runIndex) : fallbackRunIndex,
    componentIndices: unique
  };
}

function normalizedSpeechLetters(text) {
  return String(text ?? '').replace(/[^A-Za-z]/g, '').toLowerCase();
}

function nearestDisplayedComponentsForSourceRange(sourceIndices, rangeStart, rangeEnd, fallbackRange = null) {
  const direct = [];
  for (let index = 0; index < sourceIndices.length; index++) {
    const sourceIndex = Number(sourceIndices[index]);
    if (Number.isFinite(sourceIndex) && sourceIndex >= rangeStart && sourceIndex < rangeEnd) direct.push(index);
  }
  if (direct.length) return direct;

  const candidates = [];
  for (let index = 0; index < sourceIndices.length; index++) {
    const sourceIndex = Number(sourceIndices[index]);
    if (!Number.isFinite(sourceIndex)) continue;
    if (
      fallbackRange &&
      (sourceIndex < fallbackRange.start || sourceIndex >= fallbackRange.end)
    ) continue;
    candidates.push({ index, sourceIndex });
  }
  const usable = candidates.length
    ? candidates
    : sourceIndices.map((sourceIndex, index) => ({ index, sourceIndex: Number(sourceIndex) }))
        .filter(item => Number.isFinite(item.sourceIndex));
  if (!usable.length) return [];

  const midpoint = (rangeStart + rangeEnd - 1) / 2;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const item of usable) bestDistance = Math.min(bestDistance, Math.abs(item.sourceIndex - midpoint));
  return usable
    .filter(item => Math.abs(item.sourceIndex - midpoint) === bestDistance)
    .map(item => item.index);
}

function numericSpacerVisualComponentGroups(run) {
  const displayedCps = runCodepointsForAudio(run);
  const sourceCps = runAudioSourceCodepoints(run);
  const sourceIndices = runAudioSourceIndices(run, displayedCps.length);
  const groups = [];

  // One spoken Ene is the E-N-E part of the canonical no-value spacer
  // nena e nena e. The leading nena supplies the final N of the preceding
  // numeric word, so it must NOT be highlighted as part of Ene. Build one
  // visual group per spacer occurrence from source positions start+1..start+3:
  //   full rendering                -> e nena e
  //   abbreviated + spacer visible -> the one retained e/en glyph
  //   abbreviated + spacer hidden  -> no active visual target
  // Legacy renderer metadata may use en in either structural e position.
  for (let start = 0; start + 3 < sourceCps.length; start++) {
    if (!(
      sourceCps[start] === AUDIO_CP_NENA &&
      (sourceCps[start + 1] === AUDIO_CP_E || sourceCps[start + 1] === AUDIO_CP_EN) &&
      sourceCps[start + 2] === AUDIO_CP_NENA &&
      (sourceCps[start + 3] === AUDIO_CP_E || sourceCps[start + 3] === AUDIO_CP_EN)
    )) continue;

    const componentIndices = [];
    for (let componentIndex = 0; componentIndex < displayedCps.length; componentIndex++) {
      const mappedSourceIndex = Number(sourceIndices[componentIndex]);
      if (!Number.isFinite(mappedSourceIndex)) continue;
      if (mappedSourceIndex >= start + 1 && mappedSourceIndex < start + 4) {
        componentIndices.push(componentIndex);
      }
    }

    groups.push(componentIndices);
    start += 3;
  }

  return groups;
}

function isCartoucheRenderRunForAudio(run) {
  const kind = String(run?.kind ?? run?.type ?? run?._element?.type ?? '').toLowerCase();
  return isLiteralNumericCartoucheRun(run) || kind === 'cartouche' || kind === 'cartoucheimg';
}

function isConfirmedNumericCartoucheRun(run, options = {}) {
  if (
    run?.isNumericCartouche === true ||
    run?._element?.isNumericCartouche === true ||
    run?.element?.isNumericCartouche === true
  ) return true;

  const sourceText = String(run?.sourceText ?? run?.encodedText ?? run?._element?.sourceText ?? '').trim();
  if (!sourceText) return false;
  return !!trySourceTextToNanpaProperName(sourceText, options);
}

/**
 * A cartouche is its own audio section, even when its neighbours are also
 * cartouches. A renderer can expose multiple visual runs for one *logical*
 * cartouche; only an explicit shared logical ID or the same complete source
 * span may associate those runs. Adjacency and intervening layout gap runs
 * never establish audio identity.
 */
function cartoucheAudioIdentity(run, fallbackRunIndex, lineIndex) {
  const logicalId = run?.logicalCartoucheId ?? run?._element?.logicalCartoucheId ?? null;
  if (logicalId != null && String(logicalId).trim()) {
    return `logical:${lineIndex}:${String(logicalId)}`;
  }

  const segmentIndex = Number(run?.sourceSegmentIndex);
  const start = Number(run?.sourceStart);
  const end = Number(run?.sourceEnd);
  if (Number.isInteger(segmentIndex) && Number.isInteger(start) &&
      Number.isInteger(end) && end > start) {
    return `source:${lineIndex}:${segmentIndex}:${start}:${end}:${String(run?.sourceKind ?? '')}`;
  }
  return `run:${lineIndex}:${fallbackRunIndex}`;
}

/**
 * Classify each *logical* cartouche independently. A nonnumeric cartouche
 * never changes a neighbouring numeric cartouche's pronunciation, and two
 * adjacent numeric cartouches remain separate reference-audio phrases.
 */
function classifyIndependentCartoucheAudioGroups(runs, options = {}) {
  const classifications = new Map();
  const input = Array.isArray(runs) ? runs : [];
  const lineIndex = Number(options?.lineIndex) || 0;
  const groups = new Map();

  for (let runIndex = 0; runIndex < input.length; runIndex++) {
    const run = input[runIndex];
    if (!isCartoucheRenderRunForAudio(run)) continue;
    const identity = cartoucheAudioIdentity(run, runIndex, lineIndex);
    let group = groups.get(identity);
    if (!group) {
      group = { groupId: `L${lineIndex}C${groups.size}`, runIndices: [] };
      groups.set(identity, group);
    }
    group.runIndices.push(runIndex);
  }

  for (const group of groups.values()) {
    const numeric = group.runIndices.some(index =>
      isConfirmedNumericCartoucheRun(input[index], options)
    );
    for (const runIndex of group.runIndices) {
      classifications.set(runIndex, {
        groupId: group.groupId,
        allNumeric: numeric,
        audioMode: numeric ? 'numeric' : 'ordinary',
        cartoucheRunIndices: group.runIndices.slice()
      });
    }
  }
  return classifications;
}

const HEX_STRICT_DIGIT_SYLLABLE_FOR_AUDIO = Object.freeze({
  '0':'ni','1':'we','2':'te','3':'se','4':'na','5':'le','6':'nu','7':'me','8':'pe','9':'je',
  'A':'ja','B':'la','C':'ma','D':'pa','E':'sa','F':'ta'
});

const HEX_RELAXED_DIGIT_SYLLABLE_FOR_AUDIO = Object.freeze({
  ...HEX_STRICT_DIGIT_SYLLABLE_FOR_AUDIO,
  '1':'wa','2':'tu','5':'lu','7':'mu','8':'pi','9':'jo'
});

function hexDisplayedInnerCodepointsForAudio(run) {
  const cps = runCodepointsForAudio(run);
  if (
    cps.length >= 2 &&
    cps[0] === RAW_AUDIO_CARTOUCHE_START_CP &&
    cps[cps.length - 1] === RAW_AUDIO_CARTOUCHE_END_CP
  ) {
    return { cps: cps.slice(1, -1), componentOffset: 1 };
  }
  return { cps, componentOffset: 0 };
}

function codepointsToAudioWords(cps, NanpaParser) {
  const decoder = typeof NanpaParser?.codepointsToWords === 'function'
    ? NanpaParser.codepointsToWords.bind(NanpaParser)
    : (typeof NanpaParser?.ucsurCodepointsToTpWords === 'function'
        ? NanpaParser.ucsurCodepointsToTpWords.bind(NanpaParser)
        : null);
  if (!decoder) return [];
  try {
    return Array.from(decoder(cps) || []).map(value => {
      const word = normalizeTpGlyphToken(value);
      return word === 'kolon' ? ':' : word;
    }).filter(Boolean);
  } catch {
    return [];
  }
}

function sameAudioWordSequence(a, b) {
  const left = Array.from(a || []).map(normalizeTpGlyphToken);
  const right = Array.from(b || []).map(normalizeTpGlyphToken);
  return left.length === right.length && left.every((word, index) => word === right[index]);
}

function titleCaseAudioUnit(text) {
  const s = String(text || '').toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function buildHexCartoucheSpeechUnits(run, parsed, fallbackRunIndex, lineIndex, options = {}) {
  if (!parsed?.properName || !Array.isArray(parsed?.hexParts)) return [];
  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return [];

  // Renderer-confirmed hex cartouches are numeric audio, just like decimal
  // nanpa-linja-n cartouches. Keep the complete Nasa proper-name phrase
  // together so the voice API resolves every syllable through nanpa_units
  // before considering ordinary Toki Pona word recordings. This is especially
  // important for collisions such as Jan/jan, Lawa/lawa, Mani/mani, Pan/pan, Sama/sama and Tan/tan.
  const forceOrdinaryCartoucheAudio = options?.cartoucheAudioMode === 'ordinary';
  const numericCartouche = !forceOrdinaryCartoucheAudio;
  const numericCartoucheRunId = numericCartouche
    ? runIdForAudio(run, fallbackRunIndex, lineIndex)
    : null;
  const numericCartouchePhrase = numericCartouche
    ? compactSpeechWhitespace(parsed.properName)
    : '';

  const displayed = hexDisplayedInnerCodepointsForAudio(run);
  const displayedWords = codepointsToAudioWords(displayed.cps, NanpaParser);
  if (!displayedWords.length) return [];

  const fullWords = Array.from(parsed.tpWords || []).map(normalizeTpGlyphToken).filter(Boolean);
  const abbreviatedWords = Array.from(parsed.abbreviatedWords || []).map(normalizeTpGlyphToken).filter(Boolean);
  let abbreviated = false;
  if (sameAudioWordSequence(displayedWords, abbreviatedWords)) abbreviated = true;
  else if (!sameAudioWordSequence(displayedWords, fullWords)) return [];

  // Use the dedicated mapping for both full and abbreviated hex cartouches.
  // In abbreviated hex, each digit and each explicit Ene separator is one
  // glyph, so each spoken unit must target exactly that one glyph. The only
  // intentional multi-glyph targets are the opening nasa+colon pair and the
  // final digit together with the closing nasa.

  const nodes = [];
  const addNode = (kind, units) => {
    const node = { kind, units: Array.from(units || []) };
    nodes.push(node);
    return node;
  };
  const lastNode = () => nodes[nodes.length - 1] || null;
  const lastUnit = node => node?.units?.[node.units.length - 1] || null;
  const attachCodaN = (node, componentIndex = null) => {
    const unit = lastUnit(node);
    if (!unit) return false;
    if (!String(unit.baseText || '').endsWith('n')) unit.baseText = String(unit.baseText || '') + 'n';
    if (Number.isFinite(componentIndex)) unit.componentIndices.push(Number(componentIndex));
    return true;
  };

  let cursor = 0;
  const withOffset = index => Number(index) + displayed.componentOffset;
  if (displayedWords[0] !== 'nasa' || displayedWords[1] !== ':' || displayedWords[displayedWords.length - 1] !== 'nasa') return [];

  addNode('opening', [{ baseText: 'nasa', componentIndices: [withOffset(cursor), withOffset(cursor + 1)] }]);
  cursor += 2;

  const syllableMap = options.relaxedNanpaLinjanRendering
    ? HEX_RELAXED_DIGIT_SYLLABLE_FOR_AUDIO
    : HEX_STRICT_DIGIT_SYLLABLE_FOR_AUDIO;

  for (let partIndex = 0; partIndex < parsed.hexParts.length; partIndex++) {
    const part = parsed.hexParts[partIndex];
    if (part?.kind === 'digits') {
      const digits = String(part.digits || '').toUpperCase();
      // Hex digits are now a single continuous spoken word unless the source
      // contains an explicit separator. The renderer canonicalizes any legacy
      // Eke/kule grouping before creating this run; never synthesize Eke here.
      const units = [];
      for (const digit of digits) {
        const syllable = syllableMap[digit];
        if (!syllable) return [];
        const componentIndices = abbreviated
          ? [withOffset(cursor)]
          : [withOffset(cursor), withOffset(cursor + 1)];
        cursor += abbreviated ? 1 : 2;
        units.push({ baseText: syllable, componentIndices });
      }
      if (!units.length) return [];
      addNode('digits', units);
      continue;
    }

    if (part?.kind === 'delimiter') {
      const previous = lastNode();
      if (!previous) return [];
      if (abbreviated) {
        attachCodaN(previous);
        addNode('ene', [{ baseText: 'ene', componentIndices: [withOffset(cursor)] }]);
        cursor += 1;
      } else {
        // Full explicit hex delimiters are rendered as: nena e nena e. As
        // with generated grouping, the preceding spoken coda -n does not
        // claim a structural glyph. Highlight only the delimiter nena while
        // Ene is spoken.
        attachCodaN(previous);
        addNode('ene', [{
          baseText: 'ene',
          componentIndices: [withOffset(cursor + 2)]
        }]);
        cursor += 4;
      }
      continue;
    }

    return [];
  }

  const finalNode = lastNode();
  if (!finalNode || cursor >= displayedWords.length) return [];
  attachCodaN(finalNode, withOffset(cursor));
  cursor += 1;
  if (cursor !== displayedWords.length) return [];

  const unitsOut = [];
  let unitIndex = 0;
  for (let wordIndex = 0; wordIndex < nodes.length; wordIndex++) {
    const node = nodes[wordIndex];
    const wordLower = node.units.map(unit => String(unit.baseText || '')).join('').toLowerCase();
    if (!wordLower) return [];
    const word = titleCaseAudioUnit(wordLower);
    for (let unitIndexInWord = 0; unitIndexInWord < node.units.length; unitIndexInWord++) {
      const sourceUnit = node.units[unitIndexInWord];
      const text = unitIndexInWord === 0
        ? titleCaseAudioUnit(sourceUnit.baseText)
        : String(sourceUnit.baseText || '').toLowerCase();
      const wholeNumericPunctuationWord = node.kind === 'opening' || node.kind === 'eke' || node.kind === 'ene';
      unitsOut.push({
        text,
        timingText: text,
        timingSyllables: [String(sourceUnit.baseText || '').toLowerCase()],
        kind: wholeNumericPunctuationWord ? 'numeric-punctuation-word' : 'cartouche-syllable',
        word,
        wordIndex,
        unitIndex,
        unitIndexInWord,
        wholeNumericPunctuationWord,
        suppressActiveHighlight: false,
        numericCartouche,
        recognizedNumericCartouche: true,
        hexCartouche: true,
        numericBase: 16,
        cartoucheAudioGroupId: options?.cartoucheAudioGroupId || null,
        cartoucheAudioMode: numericCartouche ? 'numeric' : 'ordinary',
        forceOrdinarySyllableAudio: !numericCartouche,
        audioBank: null,
        audioUnitKey: '',
        numericCartoucheRunId,
        numericCartouchePhrase,
        numericAudioUnitKey: numericCartouche ? normalizeAudioWord(sourceUnit.baseText) : '',
        visualTargets: [
          visualTargetForComponentIndices(
            run,
            sourceUnit.componentIndices,
            fallbackRunIndex,
            lineIndex
          )
        ]
      });
      unitIndex += 1;
    }
  }

  const rebuiltProperName = nodes.map(node => titleCaseAudioUnit(
    node.units.map(unit => String(unit.baseText || '')).join('')
  )).join(' ');
  if (normalizeAudioProperNameCompareText(rebuiltProperName) !== normalizeAudioProperNameCompareText(parsed.properName)) return [];
  return unitsOut;
}


function buildBinaryCartoucheSpeechUnits(run, parsed, fallbackRunIndex, lineIndex, options = {}) {
  if (!parsed?.properName || !Array.isArray(parsed?.binaryParts)) return [];
  const NanpaParser = getNanpaParserFromOptions(options);
  if (!NanpaParser) return [];

  const forceOrdinaryCartoucheAudio = options?.cartoucheAudioMode === 'ordinary';
  const numericCartouche = !forceOrdinaryCartoucheAudio;
  const numericCartoucheRunId = numericCartouche
    ? runIdForAudio(run, fallbackRunIndex, lineIndex)
    : null;
  const numericCartouchePhrase = numericCartouche
    ? compactSpeechWhitespace(parsed.properName)
    : '';

  const displayed = hexDisplayedInnerCodepointsForAudio(run);
  const displayedWords = codepointsToAudioWords(displayed.cps, NanpaParser);
  if (!displayedWords.length) return [];

  const fullWords = Array.from(parsed.tpWords || []).map(normalizeTpGlyphToken).filter(Boolean);
  const abbreviatedWords = Array.from(parsed.abbreviatedWords || []).map(normalizeTpGlyphToken).filter(Boolean);
  let abbreviated = false;
  if (sameAudioWordSequence(displayedWords, abbreviatedWords)) abbreviated = true;
  else if (!sameAudioWordSequence(displayedWords, fullWords)) return [];

  const nodes = [];
  const addNode = (kind, units) => {
    const node = { kind, units: Array.from(units || []) };
    nodes.push(node);
    return node;
  };
  const lastNode = () => nodes[nodes.length - 1] || null;
  const lastUnit = node => node?.units?.[node.units.length - 1] || null;
  const attachCodaN = (node, componentIndex = null) => {
    const unit = lastUnit(node);
    if (!unit) return false;
    if (!String(unit.baseText || '').endsWith('n')) unit.baseText = String(unit.baseText || '') + 'n';
    if (Number.isFinite(componentIndex)) unit.componentIndices.push(Number(componentIndex));
    return true;
  };

  let cursor = 0;
  const withOffset = index => Number(index) + displayed.componentOffset;
  if (displayedWords[0] !== 'noka' || displayedWords[1] !== ':' || displayedWords[displayedWords.length - 1] !== 'noka') return [];

  // One whole numeric Noka audio unit maps to the visible noka + colon head.
  addNode('opening', [{ baseText: 'noka', componentIndices: [withOffset(cursor), withOffset(cursor + 1)] }]);
  cursor += 2;

  const syllableMap = options.relaxedNanpaLinjanRendering
    ? HEX_RELAXED_DIGIT_SYLLABLE_FOR_AUDIO
    : HEX_STRICT_DIGIT_SYLLABLE_FOR_AUDIO;

  for (let partIndex = 0; partIndex < parsed.binaryParts.length; partIndex++) {
    const part = parsed.binaryParts[partIndex];
    if (part?.kind === 'digits') {
      const digits = String(part.digits || '');
      if (!/^[01]+$/.test(digits)) return [];

      // Binary digit runs are continuous. Unlike hexadecimal, binary does not
      // insert automatic Eke grouping boundaries; only an explicit source
      // delimiter creates a separate Ene word.
      const units = [];
      for (const digit of digits) {
        const syllable = syllableMap[digit];
        if (!syllable) return [];
        const componentIndices = abbreviated
          ? [withOffset(cursor)]
          : [withOffset(cursor), withOffset(cursor + 1)];
        cursor += abbreviated ? 1 : 2;
        units.push({ baseText: syllable, componentIndices });
      }
      addNode('digits', units);
      continue;
    }

    if (part?.kind === 'delimiter') {
      const previous = lastNode();
      if (!previous) return [];
      if (abbreviated) {
        attachCodaN(previous);
        addNode('ene', [{ baseText: 'ene', componentIndices: [withOffset(cursor)] }]);
        cursor += 1;
      } else {
        attachCodaN(previous, withOffset(cursor));
        addNode('ene', [{
          baseText: 'ene',
          componentIndices: [withOffset(cursor + 1), withOffset(cursor + 2), withOffset(cursor + 3)]
        }]);
        cursor += 4;
      }
      continue;
    }

    return [];
  }

  // The closing noka supplies the proper-name terminal -n to the final digit.
  const finalNode = lastNode();
  if (!finalNode || cursor >= displayedWords.length) return [];
  attachCodaN(finalNode, withOffset(cursor));
  cursor += 1;
  if (cursor !== displayedWords.length) return [];

  const unitsOut = [];
  let unitIndex = 0;
  for (let wordIndex = 0; wordIndex < nodes.length; wordIndex++) {
    const node = nodes[wordIndex];
    const wordLower = node.units.map(unit => String(unit.baseText || '')).join('').toLowerCase();
    if (!wordLower) return [];
    const word = titleCaseAudioUnit(wordLower);
    for (let unitIndexInWord = 0; unitIndexInWord < node.units.length; unitIndexInWord++) {
      const sourceUnit = node.units[unitIndexInWord];
      const text = unitIndexInWord === 0
        ? titleCaseAudioUnit(sourceUnit.baseText)
        : String(sourceUnit.baseText || '').toLowerCase();
      const wholeNumericPunctuationWord = node.kind === 'eke' || node.kind === 'ene';
      unitsOut.push({
        text,
        timingText: text,
        timingSyllables: [String(sourceUnit.baseText || '').toLowerCase()],
        kind: wholeNumericPunctuationWord ? 'numeric-punctuation-word' : 'cartouche-syllable',
        word,
        wordIndex,
        unitIndex,
        unitIndexInWord,
        wholeNumericPunctuationWord,
        suppressActiveHighlight: false,
        numericCartouche,
        recognizedNumericCartouche: true,
        binaryCartouche: true,
        numericBase: 2,
        cartoucheAudioGroupId: options?.cartoucheAudioGroupId || null,
        cartoucheAudioMode: numericCartouche ? 'binary' : 'ordinary',
        forceOrdinarySyllableAudio: !numericCartouche,
        audioBank: null,
        audioUnitKey: '',
        numericCartoucheRunId,
        numericCartouchePhrase,
        numericAudioUnitKey: numericCartouche ? normalizeAudioWord(sourceUnit.baseText) : '',
        visualTargets: [
          visualTargetForComponentIndices(
            run,
            sourceUnit.componentIndices,
            fallbackRunIndex,
            lineIndex
          )
        ]
      });
      unitIndex += 1;
    }
  }

  const rebuiltProperName = nodes.map(node => titleCaseAudioUnit(
    node.units.map(unit => String(unit.baseText || '')).join('')
  )).join(' ');
  if (normalizeAudioProperNameCompareText(rebuiltProperName) !== normalizeAudioProperNameCompareText(parsed.properName)) return [];
  return unitsOut;
}

function buildCartoucheSpeechUnits(run, speech, fallbackRunIndex, lineIndex, options = {}, confirmedNumericPhrase = null) {
  const sourceText = String(run?.sourceText ?? run?.encodedText ?? '').trim();

  let renderedNumericProperName = '', sourceNumericProperName = '';
  if (!confirmedNumericPhrase) {
    const renderedBinaryParsed = tryRenderedBinaryCartoucheToParsed(run, options);
    const sourceBinaryParsed = renderedBinaryParsed ? null : trySourceTextToBinaryParsed(sourceText, options);
    const binaryParsed = renderedBinaryParsed || sourceBinaryParsed;
    if (binaryParsed) {
      const binaryUnits = buildBinaryCartoucheSpeechUnits(run, binaryParsed, fallbackRunIndex, lineIndex, options);
      if (binaryUnits.length) return binaryUnits;
    }

    const renderedHexParsed = tryRenderedHexCartoucheToParsed(run, options);
    const sourceHexParsed = renderedHexParsed ? null : trySourceTextToHexParsed(sourceText, options);
    const hexParsed = renderedHexParsed || sourceHexParsed;
    if (hexParsed) {
      const hexUnits = buildHexCartoucheSpeechUnits(run, hexParsed, fallbackRunIndex, lineIndex, options);
      if (hexUnits.length) return hexUnits;
    }

    const coordinateUnits = buildCoordinateCartoucheSpeechUnits(
      run,
      fallbackRunIndex,
      lineIndex,
      options
    );
    if (coordinateUnits.length) return coordinateUnits;

    renderedNumericProperName = tryRenderedNumericCartoucheToProperName(run, options);
    sourceNumericProperName = trySourceTextToNanpaProperName(sourceText, options);
  }
  const numericProperName = confirmedNumericPhrase || renderedNumericProperName || sourceNumericProperName;
  const recognizedNumericCartouche = !!numericProperName || isConfirmedNumericCartoucheRun(run, options);
  const forceOrdinaryCartoucheAudio = options?.cartoucheAudioMode === 'ordinary';
  const numericCartouche = recognizedNumericCartouche && !forceOrdinaryCartoucheAudio;
  const forceOrdinarySyllableAudio = !numericCartouche;
  const effectiveSpeech = compactSpeechWhitespace(
    numericCartouche ? (numericProperName || speech) : speech
  );
  const words = spokenWordTokens(effectiveSpeech);
  if (!words.length) return [];

  const numericCartoucheRunId = numericCartouche
    ? runIdForAudio(run, fallbackRunIndex, lineIndex)
    : null;
  const numericCartouchePhrase = numericCartouche ? effectiveSpeech : '';

  if (!recognizedNumericCartouche) {
    const ordinaryPhonetic = analyzeOrdinaryPhoneticCartoucheSource(sourceText);
    if (ordinaryPhonetic) {
      return buildOrdinaryPhoneticCartoucheSpeechUnits(
        run,
        ordinaryPhonetic,
        fallbackRunIndex,
        lineIndex,
        options
      );
    }
  }

  const displayedCps = runCodepointsForAudio(run);
  const componentCount = Math.max(1, displayedCps.length);
  let sourceCps = runAudioSourceCodepoints(run);
  let sourceIndices = runAudioSourceIndices(run, componentCount);

  // A direct bracketed abbreviated cartouche is rendered from only its visible
  // glyphs, so its renderer metadata has an identity source map. Reconstruct
  // the same expanded numeric source used by an equivalent decimal/#~ input;
  // this makes syllable-to-glyph highlighting identical for both spellings.
  const expandedAbbreviatedSource = confirmedNumericPhrase ? null : expandedAudioSourceForAbbreviatedNumericCartouche(
    run,
    options,
    displayedCps
  );
  if (expandedAbbreviatedSource) {
    sourceCps = expandedAbbreviatedSource.sourceCps;
    sourceIndices = expandedAbbreviatedSource.sourceIndices;
  }

  const sourceCount = Math.max(1, sourceCps.length);

  // A renderer-confirmed dedicated numeric head is mapped explicitly before
  // the proportional body mapping. In Nanpa format the head and colon are one
  // visual/audio unit. Toki may also be the configured head in the legacy form,
  // where only the Toki glyph belongs to that first unit. This keeps every later
  // numeric audio/highlight index anchored to the actual source position.
  const expectedTypedHeadWord = typedDecimalAudioHeadWordFromCodepoints(sourceCps, options);
  const numericHeadSourceWidth =
    numericCartouche &&
    !!expectedTypedHeadWord &&
    words.length > 1 &&
    normalizeAudioWord(words[0]) === normalizeAudioWord(expectedTypedHeadWord) &&
    AUDIO_TYPED_DECIMAL_HEAD_CPS.has(Number(sourceCps[0]))
      ? (Number(sourceCps[1]) === AUDIO_CP_COLON ? 2 : (Number(sourceCps[0]) === AUDIO_CP_TOKI ? 1 : 0))
      : 0;
  const hasTypedNumericSpeechHead = numericHeadSourceWidth > 0;
  const mappingSourceStart = numericHeadSourceWidth;
  const mappingSourceCount = Math.max(0, sourceCount - mappingSourceStart);
  const mappingSpeechWords = hasTypedNumericSpeechHead ? words.slice(1) : words;
  const mappingSpeechLetterCount = Math.max(
    1,
    mappingSpeechWords.reduce(
      (sum, candidate) => sum + Math.max(1, normalizedSpeechLetters(candidate).length),
      0
    )
  );
  const sourceScale = Math.max(1, mappingSourceCount) / mappingSpeechLetterCount;

  const wordRecords = [];
  let speechLetterCursor = 0;
  let unitIndex = 0;

  for (let wordIndex = 0; wordIndex < words.length; wordIndex++) {
    const word = words[wordIndex];
    const wordLetters = Math.max(1, normalizedSpeechLetters(word).length);
    const isTypedNumericHeadWord = hasTypedNumericSpeechHead && wordIndex === 0;
    const wordSpeechStart = speechLetterCursor;
    const wordSpeechEnd = speechLetterCursor + wordLetters;
    const wordSourceRange = isTypedNumericHeadWord
      ? { start: 0, end: Math.min(sourceCount, numericHeadSourceWidth) }
      : {
          start: Math.min(
            sourceCount,
            mappingSourceStart + Math.max(0, Math.floor(wordSpeechStart * sourceScale))
          ),
          end: Math.min(
            sourceCount,
            Math.max(
              mappingSourceStart + 1,
              mappingSourceStart + Math.ceil(wordSpeechEnd * sourceScale)
            )
          )
        };
    if (!isTypedNumericHeadWord) speechLetterCursor = wordSpeechEnd;

    const wholeNumeric = WHOLE_NUMERIC_AUDIO_WORDS.has(word.toLowerCase());
    const pieces = wholeNumeric ? [word] : (splitAudioTpWordIntoSyllables(word).length ? splitAudioTpWordIntoSyllables(word) : [word]);
    let pieceLetterCursor = wordSpeechStart;

    for (let unitIndexInWord = 0; unitIndexInWord < pieces.length; unitIndexInWord++) {
      const piece = pieces[unitIndexInWord];
      const pieceLetters = Math.max(1, normalizedSpeechLetters(piece).length);
      const pieceSpeechStart = pieceLetterCursor;
      const pieceSpeechEnd = Math.min(wordSpeechEnd, pieceLetterCursor + pieceLetters);
      pieceLetterCursor += pieceLetters;

      const rangeStart = isTypedNumericHeadWord
        ? 0
        : Math.min(
            sourceCount,
            mappingSourceStart + Math.max(0, Math.floor(pieceSpeechStart * sourceScale))
          );
      const rangeEnd = isTypedNumericHeadWord
        ? Math.min(sourceCount, numericHeadSourceWidth)
        : Math.min(
            sourceCount,
            Math.max(
              rangeStart + 1,
              mappingSourceStart + Math.ceil(pieceSpeechEnd * sourceScale)
            )
          );
      let componentIndices = nearestDisplayedComponentsForSourceRange(
        sourceIndices,
        rangeStart,
        rangeEnd,
        wordSourceRange
      );

      // Numeric opening heads are exact visual structures, not proportional
      // text ranges. When the renderer confirms a whole-word numeric head,
      // bind the first audio unit directly to the visible head glyph and, when
      // present, its immediately following colon. This is the same invariant
      // used by the dedicated hex/binary builders and prevents an off-by-one
      // shift from propagating to every later highlight unit.
      if (numericCartouche && isTypedNumericHeadWord) {
        const expectedHeadCp = Number(sourceCps[0]);
        const visibleHeadIndex = displayedCps.findIndex(cp => Number(cp) === expectedHeadCp);
        if (visibleHeadIndex >= 0) {
          componentIndices = [visibleHeadIndex];
          if (Number(displayedCps[visibleHeadIndex + 1]) === AUDIO_CP_COLON) {
            componentIndices.push(visibleHeadIndex + 1);
          }
        }
      }

      // Do not rely on proportional source-range matching for a no-value
      // spacer. The nth spoken Ene targets the nth canonical spacer occurrence.
      // In full rendering this is the visible e nena e sequence (not the
      // leading nena, which belongs to the preceding word). In abbreviated
      // rendering it is the one preserved e/en glyph, or no active target when
      // that optional spacer is hidden.
      let suppressActiveHighlight = false;
      const normalizedNumericWord = normalizeAudioWord(word);
      if (numericCartouche && wholeNumeric && normalizedNumericWord === 'nanpa' && !isTypedNumericHeadWord) {
        const nanpaIndex = displayedCps.findIndex(cp => Number(cp) === AUDIO_CP_NANPA);
        if (nanpaIndex >= 0) {
          componentIndices = [nanpaIndex];
          if (Number(displayedCps[nanpaIndex + 1]) === AUDIO_CP_COLON) componentIndices.push(nanpaIndex + 1);
        }
      }
      if (numericCartouche && wholeNumeric && normalizedNumericWord === 'ene') {
        const spacerGroups = numericSpacerVisualComponentGroups(run);
        const eneOrdinal = words
          .slice(0, wordIndex + 1)
          .filter(candidate => normalizeAudioWord(candidate) === 'ene')
          .length - 1;

        // In abbreviated rendering a canonical Ene spacer may be intentionally
        // omitted from the visible component stream.  The audio still says
        // Ene, so do not suppress the moving highlight.  Leave componentIndices
        // empty when the spacer is hidden; the page's active-rect resolver then
        // falls back to the complete numeric-cartouche run for that spoken
        // interval.  When a spacer glyph is retained, keep the precise component
        // highlight exactly as before.
        componentIndices = [];
        if (eneOrdinal >= 0 && eneOrdinal < spacerGroups.length) {
          componentIndices = Array.from(spacerGroups[eneOrdinal] || []);
        }
        suppressActiveHighlight = false;
      }

      wordRecords.push({
        text: piece,
        timingText: piece,
        timingSyllables: wholeNumeric ? [word] : [piece],
        kind: wholeNumeric ? 'numeric-punctuation-word' : 'cartouche-syllable',
        word,
        wordIndex,
        unitIndex,
        unitIndexInWord,
        wholeNumericPunctuationWord: wholeNumeric,
        suppressActiveHighlight,
        numericCartouche,
        recognizedNumericCartouche,
        cartoucheAudioGroupId: options?.cartoucheAudioGroupId || null,
        cartoucheAudioMode: numericCartouche ? 'numeric' : 'ordinary',
        forceOrdinarySyllableAudio,
        numericCartoucheRunId,
        numericCartouchePhrase,
        numericAudioUnitKey: numericCartouche ? normalizeAudioWord(piece) : '',
        visualTargets: [
          visualTargetForComponentIndices(run, componentIndices, fallbackRunIndex, lineIndex)
        ]
      });
      unitIndex += 1;
    }
  }

  return wordRecords;
}


function offsetRawVisualTargets(units, offset) {
  return Array.from(units || []).map(unit => ({
    ...unit,
    visualTargets: Array.from(unit?.visualTargets || []).map(target => ({
      ...target,
      componentIndices: Array.from(target?.componentIndices || []).map(index => Number(index) + offset)
    }))
  }));
}

function rawCompoundComponentIndices(cps, componentIndex) {
  const input = Array.from(cps || []).map(Number);
  let start = componentIndex;
  let end = componentIndex;

  while (start >= 2 && AUDIO_COMPOUND_JOINER_CPS.has(input[start - 1])) start -= 2;
  while (end + 2 < input.length && AUDIO_COMPOUND_JOINER_CPS.has(input[end + 1])) end += 2;

  if (start === end) return [componentIndex];
  return Array.from({ length: end - start + 1 }, (_unused, offset) => start + offset);
}

function buildRawCodepointSpeechUnits(run, fallbackRunIndex, lineIndex, options = {}) {
  const analyzed = analyzeExplicitRawCodepointRun(run, options);
  if (!analyzed?.speech) return [];

  const out = [];
  for (const segment of analyzed.segments) {
    if (segment.kind === 'punctuation') continue;

    if (segment.kind === 'word') {
      const word = String(segment.speech || '');
      if (!word) continue;
      out.push({
        text: word,
        timingText: word,
        timingSyllables: splitAudioTpWordIntoSyllables(word),
        kind: 'raw-codepoint-word',
        word,
        wordIndex: out.length,
        wholeNumericPunctuationWord: false,
        visualTargets: [
          visualTargetForComponentIndices(
            run,
            rawCompoundComponentIndices(runCodepointsForAudio(run), segment.startIndex),
            fallbackRunIndex,
            lineIndex
          )
        ]
      });
      continue;
    }

    if (segment.kind === 'cartouche') {
      const spanCps = runCodepointsForAudio(run).slice(segment.startIndex, segment.endIndex + 1);
      const innerCps = spanCps.slice(1, -1);
      let audioSourceCps = Array.isArray(segment.semanticInnerCps)
        ? segment.semanticInnerCps
        : innerCps;
      let innerSourceIndices = Array.isArray(segment.ordinaryInnerSourceIndices)
        ? segment.ordinaryInnerSourceIndices
        : Array.from({ length: innerCps.length }, (_unused, index) => index);

      if (segment.numericSource) {
        audioSourceCps = segment.numericSource.sourceCps;
        innerSourceIndices = segment.numericSource.innerSourceIndices;
      }

      const lastSourceIndex = Math.max(0, audioSourceCps.length - 1);
      const audioSourceIndices = [
        innerSourceIndices[0] ?? 0,
        ...innerSourceIndices,
        innerSourceIndices[innerSourceIndices.length - 1] ?? lastSourceIndex
      ];

      const proxyRun = {
        ...run,
        cps: spanCps,
        sourceText: segment.sourceText,
        audioSourceCps,
        audioSourceIndices,
        _element: {
          ...(run?._element || {}),
          cps: spanCps,
          sourceText: segment.sourceText,
          audioSourceCps,
          audioSourceIndices
        }
      };

      const units = buildCartoucheSpeechUnits(
        proxyRun,
        segment.speech,
        fallbackRunIndex,
        lineIndex,
        options
      );
      out.push(...offsetRawVisualTargets(units, segment.startIndex));
    }
  }

  return out;
}

function currentExtendedGlyphAudioStructure(cps) {
  const source = Array.from(cps || []).map(Number);
  const reverseStartIndex = source.indexOf(0xF199A);
  const reverseEndIndex = reverseStartIndex >= 0
    ? source.indexOf(0xF199B, reverseStartIndex + 1)
    : -1;
  const forwardStartIndex = source.indexOf(0xF1997);
  const forwardEndIndex = forwardStartIndex >= 0
    ? source.indexOf(0xF1998, forwardStartIndex + 1)
    : -1;

  const hasReverse = reverseStartIndex >= 0 && reverseEndIndex > reverseStartIndex;
  const hasForward = forwardStartIndex > 0 && forwardEndIndex > forwardStartIndex;
  if (!hasReverse && !hasForward) return null;

  const reverseHeadIndex = hasReverse ? reverseEndIndex + 1 : -1;
  const forwardHeadIndex = hasForward ? forwardStartIndex - 1 : -1;
  if (hasReverse && (reverseHeadIndex < 0 || reverseHeadIndex >= source.length)) return null;
  if (hasForward && (forwardHeadIndex < 0 || forwardHeadIndex >= source.length)) return null;
  if (hasReverse && hasForward && reverseHeadIndex !== forwardHeadIndex) return null;

  const headIndex = hasForward ? forwardHeadIndex : reverseHeadIndex;
  return {
    hasReverse,
    hasForward,
    headIndex,
    headCp: source[headIndex]
  };
}

function longGlyphPresentationForAudioRun(run) {
  const value = String(
    run?.longGlyphPresentation ??
    run?._element?.longGlyphPresentation ??
    ''
  ).trim().toLowerCase();
  return value === 'decomposed' ? 'decomposed' : 'connected';
}

function buildLongPiSpeechUnits(run, speech, fallbackRunIndex, lineIndex) {
  const words = spokenWordTokens(speech);
  if (!words.length) return [];

  const cps = runCodepointsForAudio(run);
  const out = [];
  const currentStructure = currentExtendedGlyphAudioStructure(cps);
  const currentGroups = currentStructure ? visibleComponentGroups(cps) : null;
  const headGroupIndex = currentGroups?.findIndex(group => group.includes(currentStructure.headIndex)) ?? -1;
  const currentPiHead = headGroupIndex >= 0 && Number(currentStructure?.headCp) === 0xF194D;
  const longGlyphPresentation = longGlyphPresentationForAudioRun(run);

  for (let wordIndex = 0; wordIndex < words.length; wordIndex++) {
    let componentIndices = [];
    let semanticRole = 'long-pi-member';

    if (currentGroups?.length) {
      // Source speech follows the visual order: reverse members, long head,
      // then forward members. Map each word to that semantic group rather than
      // assuming the first word is always pi. This restores the reverse side of
      // forms such as {pona}ala(pona).
      const groupIndex = words.length === currentGroups.length
        ? wordIndex
        : Math.min(
            currentGroups.length - 1,
            Math.floor(currentGroups.length * wordIndex / Math.max(1, words.length))
          );

      if (currentPiHead && groupIndex === headGroupIndex) {
        // A connected long pi has a thin shaped head, so speaking pi identifies
        // the complete construction. A decomposed font fallback renders pi as
        // an ordinary full-width glyph and must highlight only that head cell.
        componentIndices = longGlyphPresentation === 'decomposed'
          ? Array.from(currentGroups[headGroupIndex] || [])
          : Array.from({ length: cps.length }, (_unused, index) => index);
        semanticRole = 'long-pi-head';
      } else {
        componentIndices = Array.from(currentGroups[groupIndex] || []);
        if (groupIndex < headGroupIndex) semanticRole = 'reverse-long-member';
        else if (groupIndex === headGroupIndex) semanticRole = 'long-glyph-head';
        else semanticRole = 'forward-long-member';
      }
    } else if (wordIndex === 0) {
      // Deprecated START OF LONG PI encoding renders the opening control as pi.
      // Preserve the established behavior: pi identifies the complete legacy
      // long-pi construction.
      componentIndices = Array.from({ length: cps.length }, (_unused, index) => index);
      semanticRole = 'long-pi-head';
    } else {
      // Deprecated START OF LONG PI encoding: member glyphs follow the opening
      // control with an extension control between later members.
      const memberIndex = wordIndex - 1;
      const glyphCpIndex = 1 + memberIndex * 2;
      componentIndices = memberIndex === 0
        ? [glyphCpIndex]
        : [glyphCpIndex - 1, glyphCpIndex];
      componentIndices = componentIndices.filter(index => index >= 0 && index < cps.length);
    }

    // A compound is one rendered glyph even though each member is a separate
    // spoken word. Every member therefore receives the identical complete
    // compound target for its whole audio duration. Preserve the established
    // connected-long-pi head behaviour, which highlights the full construction.
    if (semanticRole !== 'long-pi-head') {
      componentIndices = compoundVisualComponentIndices(cps, componentIndices);
    }

    const word = words[wordIndex];
    out.push({
      text: word,
      timingText: word,
      timingSyllables: splitAudioTpWordIntoSyllables(word),
      kind: semanticRole,
      word,
      wordIndex,
      wholeNumericPunctuationWord: false,
      visualTargets: [
        visualTargetForComponentIndices(run, componentIndices, fallbackRunIndex, lineIndex)
      ]
    });
  }

  return out;
}

function visibleComponentGroups(cps) {
  if (!cps.length) return [];
  const visibleIndices = [];
  for (let i = 0; i < cps.length; i++) {
    if (!AUDIO_VISUAL_CONTROL_CPS.has(Number(cps[i]))) visibleIndices.push(i);
  }
  if (!visibleIndices.length) return [];

  const groups = [];
  let previousVisible = -1;
  for (const visibleIndex of visibleIndices) {
    const start = previousVisible + 1;
    groups.push(Array.from({ length: visibleIndex - start + 1 }, (_unused, offset) => start + offset));
    previousVisible = visibleIndex;
  }
  if (previousVisible < cps.length - 1) {
    groups[groups.length - 1].push(...Array.from(
      { length: cps.length - previousVisible - 1 },
      (_unused, offset) => previousVisible + 1 + offset
    ));
  }
  return groups;
}

function buildGenericRunSpeechUnits(run, speech, fallbackRunIndex, lineIndex) {
  const words = spokenWordTokens(speech);
  if (!words.length) return [];

  const cps = runCodepointsForAudio(run);
  const groups = visibleComponentGroups(cps);
  const isCompoundRun = cps.some(cp => AUDIO_COMPOUND_JOINER_CPS.has(Number(cp)));
  const isPhonotacticUnknownRun = run?.isUnrecognized === true;
  const completeRunComponentIndices = (isCompoundRun || isPhonotacticUnknownRun)
    ? Array.from({ length: cps.length }, (_unused, index) => index)
    : [];

  return words.map((word, wordIndex) => {
    let componentIndices = completeRunComponentIndices.slice();
    if (!isCompoundRun && !isPhonotacticUnknownRun && groups.length) {
      const start = Math.floor(groups.length * wordIndex / words.length);
      const end = Math.max(start + 1, Math.ceil(groups.length * (wordIndex + 1) / words.length));
      componentIndices = groups.slice(start, end).flat();
    }

    return {
      text: word,
      timingText: word,
      timingSyllables: splitAudioTpWordIntoSyllables(word),
      kind: isPhonotacticUnknownRun ? 'phonotactic-unknown-word' : 'word',
      word,
      wordIndex,
      wholeNumericPunctuationWord: false,
      visualTargets: [
        visualTargetForComponentIndices(run, componentIndices, fallbackRunIndex, lineIndex)
      ]
    };
  });
}

export function speechUnitsForRenderRun(run, speech, {
  fallbackRunIndex = 0,
  lineIndex = 0,
  ...audioOptions
} = {}) {
  const text = compactSpeechWhitespace(speech);
  if (!text) return [];

  const kind = String(run?.kind ?? '').toLowerCase();
  const sourceKind = String(run?.sourceKind ?? '').toLowerCase();
  if (isLiteralNumericCartoucheRun(run)) {
    return buildLiteralNumericCartoucheSpeechUnits(run, text, fallbackRunIndex, lineIndex, audioOptions);
  }

  if (run?.isQuoted || sourceKind === 'quote') return [];

  if (isExplicitRawCodepointAudioRun(run)) {
    return buildRawCodepointSpeechUnits(run, fallbackRunIndex, lineIndex, audioOptions);
  }

  if (kind === 'cartouche') {
    return buildCartoucheSpeechUnits(run, text, fallbackRunIndex, lineIndex, audioOptions);
  }

  const cps = runCodepointsForAudio(run);
  if (cps.includes(0xF1993) || cps.includes(0xF1997) || cps.includes(0xF199A)) {
    return buildLongPiSpeechUnits(run, text, fallbackRunIndex, lineIndex);
  }

  return buildGenericRunSpeechUnits(run, text, fallbackRunIndex, lineIndex);
}

/**
 * Extract sentence-sized speech segments while preserving the physical render
 * line and sentence ordinal needed by an opt-in visual playback UI.
 *
 * Newlines are hard boundaries. Within one line, '.', '!' and '?' terminate a
 * sentence. The final spoken segment on every physical line is marked as a
 * line boundary so callers can use line spacing instead of adding both a
 * punctuation pause and a line pause.
 */
export function extractSpeechSegmentsFromRenderPlan(plan, options = {}) {
  const skipped = [];
  const segments = [];
  const rawInput = options.rawInput ?? options.sourceInput ?? '';
  const rawProperNameQueues = extractRawCapitalizedProperNameQueuesByLine(rawInput);
  const renderLines = Array.isArray(plan?.lines) ? plan.lines : [];

  for (let lineIndex = 0; lineIndex < renderLines.length; lineIndex++) {
    const line = renderLines[lineIndex];
    const sourceLineIndex = Number.isFinite(Number(line?.sourceLineIndex))
      ? Number(line.sourceLineIndex)
      : lineIndex;
    const rawProperNameQueue = rawProperNameQueues[sourceLineIndex] || [];
    const firstSegmentIndexForLine = segments.length;
    let sentenceIndexInLine = 0;
    let parts = [];
    let speechUnits = [];
    let visualRunRefs = [];
    let terminalPunctuation = '';

    const flush = (boundaryAfter) => {
      const text = compactSpeechWhitespace(parts.join(' '));
      if (text && containsSpokenWord(text)) {
        segments.push({
          text,
          speechText: text,
          lineIndex,
          sentenceIndexInLine,
          boundaryAfter,
          terminalPunctuation,
          visualRunRefs: visualRunRefs.slice(),
          speechUnits: speechUnits.map(unit => ({
            ...unit,
            timingSyllables: Array.isArray(unit.timingSyllables) ? unit.timingSyllables.slice() : [],
            visualTargets: Array.isArray(unit.visualTargets)
              ? unit.visualTargets.map(target => ({
                  ...target,
                  componentIndices: Array.isArray(target.componentIndices)
                    ? target.componentIndices.slice()
                    : []
                }))
              : []
          }))
        });
      }
      parts = [];
      speechUnits = [];
      visualRunRefs = [];
      terminalPunctuation = '';
    };

    const runs = Array.isArray(line?.runs) ? line.runs : [];
    const cartoucheAudioGroups = classifyIndependentCartoucheAudioGroups(runs, {
      ...options,
      lineIndex
    });
    for (let fallbackRunIndex = 0; fallbackRunIndex < runs.length; fallbackRunIndex++) {
      const run = runs[fallbackRunIndex];
      const speech = speechTextForRenderRun(run, skipped, {
        ...options,
        rawProperNameQueue,
        lineIndex
      });

      const cartoucheAudioGroup = cartoucheAudioGroups.get(fallbackRunIndex) || null;
      const runUnits = speechUnitsForRenderRun(run, speech, {
        ...options,
        fallbackRunIndex,
        lineIndex,
        cartoucheAudioGroupId: cartoucheAudioGroup?.groupId || null,
        cartoucheAudioMode: cartoucheAudioGroup?.audioMode || null
      });
      const groupsByWord = [];
      for (const unit of runUnits) {
        const wordIndex = Number.isFinite(Number(unit?.wordIndex)) ? Number(unit.wordIndex) : groupsByWord.length;
        let group = groupsByWord.find(item => item.wordIndex === wordIndex);
        if (!group) {
          group = { wordIndex, units: [] };
          groupsByWord.push(group);
        }
        group.units.push(unit);
      }
      groupsByWord.sort((a, b) => a.wordIndex - b.wordIndex);
      let groupCursor = 0;

      const fragments = splitSpeechTextIntoSentenceFragments(speech);
      if (!fragments.length && containsSpokenWord(speech)) {
        const core = compactSpeechWhitespace(speech);
        if (core) parts.push(core);
        speechUnits.push(...runUnits);
        appendUniqueRunRef(visualRunRefs, run, fallbackRunIndex, lineIndex);
      }

      let speechBoundaryCount = 0;
      for (const fragment of fragments) {
        const core = stripTerminalSentencePunctuation(fragment.text);
        const fragmentWordCount = spokenWordTokens(core).length;
        if (core && fragmentWordCount > 0) {
          parts.push(core);
          const selectedGroups = groupsByWord.slice(groupCursor, groupCursor + fragmentWordCount);
          groupCursor += selectedGroups.length;
          speechUnits.push(...selectedGroups.flatMap(group => group.units));
          appendUniqueRunRef(visualRunRefs, run, fallbackRunIndex, lineIndex);
        }

        if (fragment.endsSentence) {
          speechBoundaryCount += 1;
          terminalPunctuation = String(fragment.text || '').match(/[.!?]+\s*$/u)?.[0]?.trim() || '.';
          flush('punctuation');
          sentenceIndexInLine += 1;
        }
      }

      if (speechBoundaryCount === 0) {
        const sourceText = String(run?.sourceText ?? run?.encodedText ?? '');
        const sourceBoundaryCount = countSentenceBoundariesInSourceText(sourceText, run);
        for (let i = 0; i < sourceBoundaryCount; i++) {
          flush('punctuation');
          sentenceIndexInLine += 1;
        }
      }
    }

    if (parts.length) flush('line');

    // The explicit line pause replaces terminal punctuation immediately before
    // a newline, matching the pre-existing playback behaviour.
    if (segments.length > firstSegmentIndexForLine) {
      segments[segments.length - 1].boundaryAfter = 'line';
    }
  }

  return { segments, skipped, warnings: [] };
}

export async function buildSitelenSentenceAudioPlan(options = {}) {
  const base = await buildSitelenAudioPlan(options);
  const enableHexParsing = options.enableHexParsing != null
    ? options.enableHexParsing === true
    : options.rendererConfig?.parser?.enableHexParsing === true;
  const enableBinaryParsing = options.enableBinaryParsing != null
    ? options.enableBinaryParsing === true
    : options.rendererConfig?.parser?.enableBinaryParsing === true;
  const enableBinaryRendering = options.enableBinaryRendering != null
    ? options.enableBinaryRendering === true
    : options.rendererConfig?.parser?.enableBinaryRendering === true;
  const extracted = extractSpeechSegmentsFromRenderPlan(base.audioPlan, {
    sourceInput: base.audioInput,
    rawInput: base.rawText,
    audioManifest: options.audioManifest || REFERENCE_AUDIO_MANIFEST,
    NanpaParser: options.NanpaParser || options.nanpaParser,
    nanpaParser: options.nanpaParser || options.NanpaParser,
    nanpaLinjanMode: options.nanpaLinjanMode,
    mixedStyle: options.mixedStyle,
    relaxedNanpaLinjanParsing: !!options.relaxedNanpaLinjanParsing,
    relaxedNanpaLinjanRendering: !!options.relaxedNanpaLinjanRendering,
    nanpaColonParsing: options.nanpaColonParsing === true || options.nanpaColonRendering === true ||
      options.rendererConfig?.parser?.nanpaColonParsing === true || options.rendererConfig?.parser?.nanpaColonRendering === true,
    nanpaColonRendering: options.nanpaColonRendering === true || options.rendererConfig?.parser?.nanpaColonRendering === true,
    enableHexParsing,
    enableBinaryParsing,
    enableBinaryRendering,
    silenceTeToAudio: options.silenceTeToAudio === true,
    soundOutPhonotacticUnknownWords: options.soundOutPhonotacticUnknownWords === true,
    interpretDoubleQuotesAsTeTo: !!options.interpretDoubleQuotesAsTeTo
  });

  return {
    ...base,
    speechSegments: extracted.segments,
    sentenceSegments: extracted.segments,
    sentenceSkipped: extracted.skipped,
    skipped: extracted.skipped,
    warnings: [...(base.warnings || []), ...(extracted.warnings || [])]
  };
}

function stripTerminalSentencePunctuation(text) {
  return compactSpeechWhitespace(String(text ?? '').replace(/[.!?]+\s*$/u, ''));
}

/**
 * Render pre-extracted sentence segments as separate sample buffers.
 * This is additive and does not change the existing line-concatenation API.
 */
function cloneAudioVisualTargets(targets) {
  return Array.isArray(targets)
    ? targets.map(target => ({
        ...target,
        componentIndices: Array.isArray(target?.componentIndices)
          ? target.componentIndices.slice()
          : []
      }))
    : [];
}

const VOICE_FINAL_WORD_PAUSE_SECONDS = 0.055;
const VOICE_CROSSFADE_SECONDS = 0.006;
const VOICE_NANPA_BOUNDARY_WORDS = new Set([
  'one', 'ono', 'oko', 'eke', 'eko', 'ene', 'oken'
]);

function normalizedVoiceSpeed(renderOptions = {}) {
  return Math.max(0.3, Number(renderOptions?.speed) || 1);
}

function normalizedVoicePauseScale(renderOptions = {}) {
  const n = Number(renderOptions?.pauseScale);
  if (!Number.isFinite(n)) return 1;
  return Math.min(6, Math.max(0.5, n));
}

function voiceScaledPauseSeconds(seconds, renderOptions = {}) {
  return Math.max(0, Number(seconds) || 0) *
    normalizedVoicePauseScale(renderOptions) /
    normalizedVoiceSpeed(renderOptions);
}

function voiceSpeedScaledSeconds(seconds, renderOptions = {}) {
  return Math.max(0, Number(seconds) || 0) / normalizedVoiceSpeed(renderOptions);
}

function voicePunctuationPauseSeconds(punctuation) {
  const p = String(punctuation || '').trim()[0] || '';
  if (p === '?') return 0.30;
  if (p === '.' || p === '!') return 0.32;
  if (p === ',' || p === ';' || p === ':') return 0.18;
  return 0.12;
}

function isCartoucheAudioUnit(unit) {
  const kind = String(unit?.kind || '').toLowerCase();
  return kind === 'cartouche-syllable' ||
    kind === 'cartouche-word' ||
    kind === 'cartouche-letter-sound' ||
    kind === 'numeric-punctuation-word';
}

function sameCartoucheWord(currentUnit, nextUnit) {
  if (!isCartoucheAudioUnit(currentUnit) || !isCartoucheAudioUnit(nextUnit)) return false;
  return Number.isFinite(Number(currentUnit?.wordIndex)) &&
    Number(currentUnit.wordIndex) === Number(nextUnit?.wordIndex);
}

function cartoucheWordBoundaryPauseSeconds(currentUnit, nextUnit) {
  const currentWord = normalizeAudioWord(currentUnit?.word || currentUnit?.text);
  const nextWord = normalizeAudioWord(nextUnit?.word || nextUnit?.text);
  return VOICE_NANPA_BOUNDARY_WORDS.has(currentWord) || VOICE_NANPA_BOUNDARY_WORDS.has(nextWord)
    ? 0.14
    : 0.075;
}

function exactUnitPauseAfterSeconds({
  unit,
  nextUnit,
  segment,
  crossesLine,
  lineDistance,
  linePauseSeconds,
  renderOptions,
  hasFollowingSegment
}) {
  if (nextUnit) {
    if (sameCartoucheWord(unit, nextUnit)) {
      return voiceSpeedScaledSeconds(renderOptions?.syllableGapSeconds, renderOptions);
    }
    if (isCartoucheAudioUnit(unit) && isCartoucheAudioUnit(nextUnit)) {
      return voiceScaledPauseSeconds(
        cartoucheWordBoundaryPauseSeconds(unit, nextUnit),
        renderOptions
      );
    }
    return voiceScaledPauseSeconds(VOICE_FINAL_WORD_PAUSE_SECONDS, renderOptions);
  }

  if (crossesLine) {
    return voiceScaledPauseSeconds(VOICE_FINAL_WORD_PAUSE_SECONDS, renderOptions) +
      Math.max(0, Number(linePauseSeconds) || 0) * Math.min(2, Math.max(1, lineDistance));
  }

  if (segment?.boundaryAfter === 'punctuation' && hasFollowingSegment) {
    return voiceScaledPauseSeconds(VOICE_FINAL_WORD_PAUSE_SECONDS, renderOptions) +
      voiceScaledPauseSeconds(
        voicePunctuationPauseSeconds(segment?.terminalPunctuation),
        renderOptions
      );
  }

  return 0;
}

function trimVoiceGeneratedFinalWordPause(samples, sampleRate, renderOptions = {}) {
  const source = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  if (!source.length || !sampleRate) return source;

  const generatedGapSamples = Math.max(0, Math.round(
    voiceScaledPauseSeconds(VOICE_FINAL_WORD_PAUSE_SECONDS, renderOptions) * sampleRate
  ));
  const crossfadeSamples = Math.max(0, Math.round(VOICE_CROSSFADE_SECONDS * sampleRate));
  const removableSamples = Math.max(0, generatedGapSamples - crossfadeSamples);
  if (!removableSamples || source.length <= removableSamples) return source;

  let trailingNearZero = 0;
  for (let index = source.length - 1; index >= 0 && trailingNearZero < removableSamples; index--) {
    if (Math.abs(Number(source[index]) || 0) > 1e-7) break;
    trailingNearZero += 1;
  }
  if (trailingNearZero < removableSamples) return source;
  return source.slice(0, source.length - removableSamples);
}

async function renderExactSpeechUnitEntry({
  unit,
  unitIndex,
  unitCount,
  nextUnit,
  segment,
  segmentIndex,
  voice,
  renderOptions,
  crossesLine,
  lineDistance,
  linePauseSeconds,
  expectedSampleRate,
  hasFollowingSegment
}) {
  const renderText = compactSpeechWhitespace(unit?.timingText ?? unit?.text ?? '');
  if (!renderText || !containsSpokenWord(renderText)) return null;

  const forceOrdinarySyllables = unit?.forceOrdinarySyllableAudio === true;
  const audioBank = String(unit?.audioBank || '').trim();
  const audioUnitKey = String(unit?.audioUnitKey || '').trim();
  const rendered = await voice.render(renderText, {
    ...(renderOptions || {}),
    alreadyPreprocessed: true,
    ...(forceOrdinarySyllables ? { forceOrdinarySyllables: true } : {}),
    ...(audioBank ? { audioBank, audioUnitKey } : {})
  });

  if (!rendered?.samples?.length || !rendered?.sampleRate) {
    throw new Error(`No audio samples were produced for speech unit \"${renderText}\".`);
  }
  if (expectedSampleRate != null && rendered.sampleRate !== expectedSampleRate) {
    throw new Error('Audio sample-rate changed between rendered speech units.');
  }

  const renderedSamples = rendered.samples instanceof Float32Array
    ? rendered.samples
    : Float32Array.from(rendered.samples || []);
  const samples = trimVoiceGeneratedFinalWordPause(
    renderedSamples,
    rendered.sampleRate,
    renderOptions
  );

  return {
    ...segment,
    text: unit?.text ?? renderText,
    speechUnitText: unit?.text ?? renderText,
    speechUnitKind: unit?.kind || 'word',
    speechUnitIndex: unitIndex,
    segmentSpeechUnitIndex: unitIndex,
    speechUnitCount: unitCount,
    wholeNumericPunctuationWord: !!unit?.wholeNumericPunctuationWord,
    suppressActiveHighlight: !!unit?.suppressActiveHighlight,
    cartoucheAudioMode: unit?.cartoucheAudioMode || null,
    forceOrdinarySyllableAudio: forceOrdinarySyllables,
    audioBank: audioBank || null,
    audioUnitKey: audioUnitKey || null,
    warnings: Array.from(rendered.warnings || []),
    visualTargets: cloneAudioVisualTargets(unit?.visualTargets),
    sourceSegmentIndex: segmentIndex,
    renderText,
    renderedAsWholeSegment: false,
    renderedAsExactUnit: true,
    samples,
    sampleRate: rendered.sampleRate,
    durationSeconds: samples.length / rendered.sampleRate,
    pauseAfterSeconds: exactUnitPauseAfterSeconds({
      unit,
      nextUnit,
      segment,
      crossesLine,
      lineDistance,
      linePauseSeconds,
      renderOptions,
      hasFollowingSegment
    })
  };
}


function isNumericCartoucheAudioUnit(unit) {
  return !!unit?.numericCartouche && !!unit?.numericCartoucheRunId;
}

export const SITELEN_AUDIO_PLAN_BUILD = '20261209-compact-literal-tail-audio-v5';

function numericCartoucheUnitOrdinal(unit) {
  const value = Number(unit?.unitIndex);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function sameNumericCartoucheAudioGroup(previous, next) {
  if (!isNumericCartoucheAudioUnit(previous) || !isNumericCartoucheAudioUnit(next)) return false;
  if (String(previous.numericCartouchePhrase || '') !== String(next.numericCartouchePhrase || '')) return false;

  // Normal case: all units belong to one renderer cartouche run.
  if (String(previous.numericCartoucheRunId) === String(next.numericCartoucheRunId)) return true;

  // Some font/render-plan paths expose one logical numeric cartouche through
  // more than one visual run. The extraction layer already gives every such
  // run the same cartoucheAudioGroupId. Continue the audio group only when the
  // unit ordinals are sequential; this prevents two adjacent identical
  // cartouches from being merged when the second cartouche restarts at unit 0.
  const previousGroupId = String(previous.cartoucheAudioGroupId || '');
  const nextGroupId = String(next.cartoucheAudioGroupId || '');
  if (!previousGroupId || previousGroupId !== nextGroupId) return false;

  const previousOrdinal = numericCartoucheUnitOrdinal(previous);
  const nextOrdinal = numericCartoucheUnitOrdinal(next);
  return previousOrdinal != null && nextOrdinal === previousOrdinal + 1;
}

function numericCartoucheBoundaryPauseSeconds({
  segment,
  crossesLine,
  lineDistance,
  linePauseSeconds,
  renderOptions,
  hasFollowingSegment,
  isLastUnitInSegment
}) {
  if (!isLastUnitInSegment) return 0;

  // The voice-rendered nanpa phrase already contains the same final 0.055 s
  // word gap used by Review and History. Only add the boundary beyond it.
  if (crossesLine) {
    return Math.max(0, Number(linePauseSeconds) || 0) *
      Math.min(2, Math.max(1, lineDistance));
  }

  if (segment?.boundaryAfter === 'punctuation' && hasFollowingSegment) {
    return voiceScaledPauseSeconds(
      voicePunctuationPauseSeconds(segment?.terminalPunctuation),
      renderOptions
    );
  }

  return 0;
}

function validateContiguousVoiceTimeline(timeline, sampleLength) {
  const records = Array.from(timeline || [])
    .map(record => ({
      ...record,
      startSample: Math.max(0, Math.round(Number(record?.startSample) || 0)),
      endSample: Math.max(0, Math.round(Number(record?.endSample) || 0))
    }))
    .filter(record => record.endSample > record.startSample);

  if (!records.length) throw new Error('The voice API did not return a usable nanpa-unit timeline.');
  if (records[0].startSample !== 0 || records[records.length - 1].endSample !== sampleLength) {
    throw new Error('The voice API nanpa-unit timeline does not cover the complete rendered waveform.');
  }
  for (let index = 1; index < records.length; index++) {
    if (records[index - 1].endSample !== records[index].startSample) {
      throw new Error('The voice API nanpa-unit timeline is not contiguous.');
    }
  }
  return records;
}

async function renderExactNumericCartoucheEntries({
  units,
  segment,
  segmentIndex,
  segmentUnitStartIndex,
  voice,
  renderOptions,
  crossesLine,
  lineDistance,
  linePauseSeconds,
  expectedSampleRate,
  hasFollowingSegment,
  isLastUnitInSegment
}) {
  const groupUnits = Array.from(units || []);
  if (!groupUnits.length) return [];

  const phrase = compactSpeechWhitespace(groupUnits[0]?.numericCartouchePhrase || '');
  if (!phrase) throw new Error('Numeric cartouche audio is missing its nanpa-linja-n proper-name phrase.');

  const rendered = await voice.render(phrase, {
    ...(renderOptions || {}),
    synthesis_mode: 'reference_audio',
    alreadyPreprocessed: true,
    // Typed numeric heads use their dedicated whole-word nanpa reference units,
    // never the ordinary words/ recordings. The
    // legacy private option name is retained to avoid changing external callers.
    numericTypedHeadSyllableAudio: groupUnits[0]?.literalNumericBody !== true
  });

  if (!rendered?.samples?.length || !rendered?.sampleRate) {
    throw new Error(`No nanpa reference-audio samples were produced for numeric cartouche "${phrase}".`);
  }
  if (expectedSampleRate != null && rendered.sampleRate !== expectedSampleRate) {
    throw new Error('Audio sample-rate changed while rendering a numeric cartouche.');
  }

  const renderedSamples = rendered.samples instanceof Float32Array
    ? rendered.samples
    : Float32Array.from(rendered.samples || []);
  const timeline = validateContiguousVoiceTimeline(rendered.timeline, renderedSamples.length);
  const speechRecords = timeline.filter(record => record.kind === 'speech' && record.nanpaUnit);

  if (speechRecords.length !== groupUnits.length) {
    throw new Error(
      `Nanpa reference-audio timeline mismatch for "${phrase}": ` +
      `${speechRecords.length} nanpa units for ${groupUnits.length} highlight units. ` +
      `Audio-plan build ${SITELEN_AUDIO_PLAN_BUILD}.`
    );
  }

  for (let index = 0; index < groupUnits.length; index++) {
    const expected = normalizeAudioWord(groupUnits[index]?.numericAudioUnitKey || groupUnits[index]?.text);
    const actual = normalizeAudioWord(speechRecords[index]?.audioUnitKey);
    if (!expected || expected !== actual) {
      throw new Error(
        `Nanpa reference-audio unit mismatch for "${phrase}" at unit ${index + 1}: ` +
        `expected "${expected}", received "${actual || 'none'}".`
      );
    }
  }

  const entries = [];
  let speechCursor = 0;
  for (const record of timeline) {
    const samples = renderedSamples.slice(record.startSample, record.endSample);
    if (!samples.length) continue;

    if (record.kind === 'speech' && record.nanpaUnit) {
      const unit = groupUnits[speechCursor];
      entries.push({
        ...segment,
        text: unit?.text || record.audioUnitKey || '',
        speechUnitText: unit?.text || record.audioUnitKey || '',
        speechUnitKind: unit?.kind || 'cartouche-syllable',
        speechUnitIndex: speechCursor,
        segmentSpeechUnitIndex: Math.max(0, Number(segmentUnitStartIndex) || 0) + speechCursor,
        speechUnitCount: groupUnits.length,
        wholeNumericPunctuationWord: !!unit?.wholeNumericPunctuationWord,
        suppressActiveHighlight: !!unit?.suppressActiveHighlight,
        numericCartouche: true,
        numericCartoucheRunId: unit?.numericCartoucheRunId || null,
        numericCartouchePhrase: phrase,
        nanpaAudioUnitKey: record.audioUnitKey || '',
        visualTargets: cloneAudioVisualTargets(unit?.visualTargets),
        sourceSegmentIndex: segmentIndex,
        renderText: phrase,
        renderedAsWholeSegment: false,
        renderedAsExactUnit: true,
        renderedAsNanpaReferencePhrase: true,
        samples,
        sampleRate: rendered.sampleRate,
        durationSeconds: samples.length / rendered.sampleRate,
        pauseAfterSeconds: 0
      });
      speechCursor += 1;
      continue;
    }

    entries.push({
      ...segment,
      text: '',
      speechUnitText: '',
      speechUnitKind: 'audio-gap',
      speechUnitIndex: null,
      segmentSpeechUnitIndex: null,
      speechUnitCount: groupUnits.length,
      wholeNumericPunctuationWord: false,
      numericCartouche: true,
      numericCartoucheRunId: groupUnits[0]?.numericCartoucheRunId || null,
      numericCartouchePhrase: phrase,
      nanpaAudioGapKind: record.gapKind || 'gap',
      visualTargets: [],
      sourceSegmentIndex: segmentIndex,
      renderText: phrase,
      renderedAsWholeSegment: false,
      renderedAsExactUnit: true,
      renderedAsNanpaReferencePhrase: true,
      samples,
      sampleRate: rendered.sampleRate,
      durationSeconds: samples.length / rendered.sampleRate,
      pauseAfterSeconds: 0
    });
  }

  if (speechCursor !== groupUnits.length) {
    throw new Error(`Not all numeric-cartouche highlight units were assigned for "${phrase}".`);
  }

  if (entries.length) {
    entries[entries.length - 1].pauseAfterSeconds = numericCartoucheBoundaryPauseSeconds({
      segment,
      crossesLine,
      lineDistance,
      linePauseSeconds,
      renderOptions,
      hasFollowingSegment,
      isLastUnitInSegment
    });
  }
  return entries;
}

/**
 * Render ordinary highlight units as exact individual waveforms. Numeric
 * cartouches are rendered once as the complete nanpa-linja-n proper-name phrase,
 * through the same reference-audio path used by Review and History, and are then
 * divided only at exact sample boundaries supplied by the voice API timeline.
 *
 * No character-count or proportional waveform timing is used. The renderer plan
 * and all visual-target mappings remain unchanged.
 */
export async function renderSpeechSegmentsToAudioBuffers({
  segments,
  voice,
  renderOptions = {},
  linePauseSeconds = 0.35,
  shouldCancel = null
} = {}) {
  if (!voice || typeof voice.render !== 'function') {
    throw new Error('renderSpeechSegmentsToAudioBuffers requires a voice with render().');
  }

  const inputSegments = Array.from(segments || []);
  const entries = [];
  let sampleRate = null;
  let spokenSegmentCount = 0;

  for (let segmentIndex = 0; segmentIndex < inputSegments.length; segmentIndex++) {
    if (isSitelenAudioCancelled(shouldCancel)) {
      return { cancelled: true, entries, sampleRate, spokenSentenceCount: spokenSegmentCount };
    }

    const segment = inputSegments[segmentIndex] || {};
    const nextSegment = inputSegments[segmentIndex + 1] || null;
    const crossesLine = !!nextSegment && Number(nextSegment.lineIndex) > Number(segment.lineIndex);
    const lineDistance = crossesLine
      ? Math.max(1, Number(nextSegment.lineIndex) - Number(segment.lineIndex))
      : 0;

    const units = Array.isArray(segment.speechUnits) && segment.speechUnits.length
      ? segment.speechUnits
      : [{
          text: segment.text,
          timingText: segment.text,
          timingSyllables: splitAudioTpWordIntoSyllables(segment.text),
          kind: 'segment',
          wholeNumericPunctuationWord: false,
          visualTargets: (segment.visualRunRefs || []).map(ref => ({
            runId: ref.id,
            lineIndex: ref.lineIndex,
            runIndex: ref.runIndex,
            componentIndices: []
          }))
        }];

    let entriesBeforeSegment = entries.length;
    for (let unitIndex = 0; unitIndex < units.length;) {
      if (isSitelenAudioCancelled(shouldCancel)) {
        return { cancelled: true, entries, sampleRate, spokenSentenceCount: spokenSegmentCount };
      }

      const unit = units[unitIndex];
      if (isNumericCartoucheAudioUnit(unit)) {
        let groupEnd = unitIndex + 1;
        while (
          groupEnd < units.length &&
          sameNumericCartoucheAudioGroup(units[groupEnd - 1], units[groupEnd])
        ) {
          groupEnd += 1;
        }

        const groupEntries = await renderExactNumericCartoucheEntries({
          units: units.slice(unitIndex, groupEnd),
          segment,
          segmentIndex,
          segmentUnitStartIndex: unitIndex,
          voice,
          renderOptions,
          crossesLine,
          lineDistance,
          linePauseSeconds,
          expectedSampleRate: sampleRate,
          hasFollowingSegment: !!nextSegment,
          isLastUnitInSegment: groupEnd >= units.length
        });

        if (isSitelenAudioCancelled(shouldCancel)) {
          return { cancelled: true, entries, sampleRate, spokenSentenceCount: spokenSegmentCount };
        }
        if (groupEntries.length) {
          if (sampleRate == null) sampleRate = groupEntries[0].sampleRate;
          entries.push(...groupEntries);
        }
        unitIndex = groupEnd;
        continue;
      }

      const entry = await renderExactSpeechUnitEntry({
        unit,
        unitIndex,
        unitCount: units.length,
        nextUnit: units[unitIndex + 1] || null,
        segment,
        segmentIndex,
        voice,
        renderOptions,
        crossesLine,
        lineDistance,
        linePauseSeconds,
        expectedSampleRate: sampleRate,
        hasFollowingSegment: !!nextSegment
      });

      if (isSitelenAudioCancelled(shouldCancel)) {
        return { cancelled: true, entries, sampleRate, spokenSentenceCount: spokenSegmentCount };
      }
      if (entry) {
        if (sampleRate == null) sampleRate = entry.sampleRate;
        entries.push(entry);
      }
      unitIndex += 1;
    }

    if (entries.length > entriesBeforeSegment) spokenSegmentCount += 1;
  }

  for (let index = 0; index < entries.length; index++) entries[index].index = index;

  return {
    cancelled: false,
    entries,
    buffers: entries,
    sampleRate,
    spokenSentenceCount: spokenSegmentCount
  };
}

export async function buildSitelenSentenceAudioBuffersFromRawText({
  rawText,
  pageMap,
  renderer,
  rendererConfig = {},
  CartoucheApi,
  NanpaParser = null,
  nanpaParser = null,
  nanpaLinjanMode = 'uniform',
  mixedStyle = 'short',
  relaxedNanpaLinjanParsing = false,
  relaxedNanpaLinjanRendering = false,
  nanpaColonParsing = rendererConfig?.parser?.nanpaColonParsing === true,
  nanpaColonRendering = rendererConfig?.parser?.nanpaColonRendering === true,
  enableHexParsing = rendererConfig?.parser?.enableHexParsing === true,
  enableBinaryParsing = rendererConfig?.parser?.enableBinaryParsing === true,
  enableBinaryRendering = rendererConfig?.parser?.enableBinaryRendering === true,
  silenceTeToAudio = false,
  soundOutPhonotacticUnknownWords = false,
  interpretDoubleQuotesAsTeTo = false,
  normalizeNonDrawableSourceTokens = true,
  audioManifest = null,
  voice = null,
  getVoice = null,
  renderOptions = {},
  linePauseSeconds = 0.35,
  shouldCancel = null
} = {}) {
  const audioPlan = await buildSitelenSentenceAudioPlan({
    rawText,
    pageMap,
    renderer,
    rendererConfig,
    CartoucheApi,
    NanpaParser,
    nanpaParser,
    nanpaLinjanMode,
    mixedStyle,
    relaxedNanpaLinjanParsing,
    relaxedNanpaLinjanRendering,
    nanpaColonParsing,
    nanpaColonRendering,
    enableHexParsing,
    enableBinaryParsing,
    enableBinaryRendering,
    silenceTeToAudio,
    soundOutPhonotacticUnknownWords,
    interpretDoubleQuotesAsTeTo,
    normalizeNonDrawableSourceTokens,
    audioManifest: audioManifest || voice?.manifest || REFERENCE_AUDIO_MANIFEST
  });

  const segments = Array.isArray(audioPlan?.speechSegments) ? audioPlan.speechSegments : [];
  const hasSpeech = segments.some(segment => containsSpokenWord(segment?.text));
  if (!hasSpeech) {
    return {
      status: 'no-speech',
      played: false,
      hasSpeech: false,
      audioPlan,
      segments,
      entries: [],
      buffers: [],
      skipped: audioPlan?.skipped || [],
      sampleRate: null,
      spokenSentenceCount: 0,
      cancelled: false
    };
  }

  if (isSitelenAudioCancelled(shouldCancel)) {
    return {
      status: 'cancelled',
      played: false,
      hasSpeech,
      audioPlan,
      segments,
      entries: [],
      buffers: [],
      skipped: audioPlan?.skipped || [],
      cancelled: true
    };
  }

  const resolvedVoice = voice || (typeof getVoice === 'function' ? await getVoice() : null);
  if (!resolvedVoice) throw new Error('buildSitelenSentenceAudioBuffersFromRawText requires voice or getVoice().');

  const rendered = await renderSpeechSegmentsToAudioBuffers({
    segments,
    voice: resolvedVoice,
    renderOptions,
    linePauseSeconds,
    shouldCancel
  });

  if (rendered.cancelled) {
    return {
      status: 'cancelled',
      played: false,
      hasSpeech,
      audioPlan,
      segments,
      skipped: audioPlan?.skipped || [],
      ...rendered
    };
  }

  return {
    status: rendered.entries.length ? 'rendered' : 'no-samples',
    played: false,
    hasSpeech,
    audioPlan,
    segments,
    skipped: audioPlan?.skipped || [],
    ...rendered
  };
}

export async function renderSpeechLinesToAudioSamples({
  lines,
  voice,
  renderOptions = {},
  linePauseSeconds = 0.35,
  shouldCancel = null
} = {}) {
  if (!voice || typeof voice.render !== 'function') {
    throw new Error('renderSpeechLinesToAudioSamples requires a voice with render().');
  }

  const chunks = [];
  let sampleRate = null;
  let sawSpeech = false;
  let pendingLinePauses = 0;
  let spokenLineCount = 0;

  for (const rawLine of (lines || [])) {
    if (isSitelenAudioCancelled(shouldCancel)) {
      return { cancelled: true, samples: null, chunks, sampleRate, spokenLineCount };
    }

    const lineText = String(rawLine ?? '').trim();
    if (!lineText) {
      if (sawSpeech) pendingLinePauses = Math.min(2, pendingLinePauses + 1);
      continue;
    }

    if (sawSpeech && sampleRate) {
      const pauses = Math.max(1, Math.min(2, pendingLinePauses || 1));
      chunks.push(makeSilenceSamples(Number(linePauseSeconds || 0) * pauses, sampleRate));
    }

    const rendered = await voice.render(lineText, {
      ...(renderOptions || {}),
      alreadyPreprocessed: true,
      allowLetterSoundFallback: true
    });

    if (isSitelenAudioCancelled(shouldCancel)) {
      return { cancelled: true, samples: null, chunks, sampleRate, spokenLineCount };
    }

    if (rendered?.sampleRate != null) {
      if (sampleRate != null && rendered.sampleRate !== sampleRate) {
        throw new Error('Audio sample-rate changed between rendered lines.');
      }
      sampleRate = rendered.sampleRate;
    }

    if (rendered?.samples?.length) chunks.push(rendered.samples);
    sawSpeech = true;
    pendingLinePauses = 1;
    spokenLineCount += 1;
  }

  const samples = sampleRate && chunks.length ? concatAudioSampleChunks(chunks) : null;
  return {
    cancelled: false,
    samples,
    chunks,
    sampleRate,
    spokenLineCount
  };
}

export async function playSitelenAudioPlan({
  audioPlan,
  voice,
  getVoice = null,
  renderOptions = {},
  linePauseSeconds = 0.35,
  shouldCancel = null,
  playSamples = true
} = {}) {
  const lines = Array.isArray(audioPlan?.speechLines)
    ? audioPlan.speechLines
    : (Array.isArray(audioPlan?.lines) ? audioPlan.lines : []);
  const skipped = Array.isArray(audioPlan?.skipped) ? audioPlan.skipped : [];
  const hasSpeech = lines.some(line => String(line || '').trim().length > 0);

  if (!hasSpeech) {
    return {
      status: 'no-speech',
      played: false,
      hasSpeech: false,
      audioPlan,
      lines,
      skipped,
      samples: null,
      sampleRate: null,
      spokenLineCount: 0,
      cancelled: false
    };
  }

  if (isSitelenAudioCancelled(shouldCancel)) {
    return { status: 'cancelled', played: false, hasSpeech, audioPlan, lines, skipped, cancelled: true };
  }

  const resolvedVoice = voice || (typeof getVoice === 'function' ? await getVoice() : null);
  if (!resolvedVoice) throw new Error('playSitelenAudioPlan requires voice or getVoice().');

  if (isSitelenAudioCancelled(shouldCancel)) {
    return { status: 'cancelled', played: false, hasSpeech, audioPlan, lines, skipped, cancelled: true };
  }

  let rendered;
  if (Array.isArray(audioPlan?.literalSpeechSegments)) {
    const structured = await renderSpeechSegmentsToAudioBuffers({
      segments:audioPlan.literalSpeechSegments, voice:resolvedVoice,
      renderOptions,linePauseSeconds,shouldCancel
    });
    const chunks = structured.entries.flatMap(entry => [entry.samples,
      ...(entry.pauseAfterSeconds > 0 ? [makeSilenceSamples(entry.pauseAfterSeconds,structured.sampleRate)] : [])]);
    rendered = {...structured,chunks,
      samples:!structured.cancelled && structured.sampleRate && chunks.length ? concatAudioSampleChunks(chunks) : null,
      spokenLineCount:new Set(structured.entries.map(entry=>entry.lineIndex)).size};
  } else {
    rendered = await renderSpeechLinesToAudioSamples({lines,voice:resolvedVoice,renderOptions,linePauseSeconds,shouldCancel});
  }

  if (rendered.cancelled) {
    return { status: 'cancelled', played: false, hasSpeech, audioPlan, lines, skipped, ...rendered };
  }

  if (!rendered.sampleRate || !rendered.samples?.length) {
    return { status: 'no-samples', played: false, hasSpeech, audioPlan, lines, skipped, ...rendered };
  }

  if (playSamples) {
    if (typeof resolvedVoice.playSamples !== 'function') {
      throw new Error('playSitelenAudioPlan requires voice.playSamples() when playSamples is true.');
    }
    resolvedVoice.playSamples(rendered.samples, rendered.sampleRate);
  }

  return {
    status: playSamples ? 'playing' : 'rendered',
    played: !!playSamples,
    hasSpeech,
    audioPlan,
    lines,
    skipped,
    ...rendered
  };
}

export async function buildAndPlaySitelenAudioFromRawText({
  rawText,
  pageMap,
  renderer,
  rendererConfig = {},
  CartoucheApi,
  NanpaParser = null,
  nanpaParser = null,
  nanpaLinjanMode = 'uniform',
  mixedStyle = 'short',
  relaxedNanpaLinjanParsing = false,
  relaxedNanpaLinjanRendering = false,
  nanpaColonParsing = rendererConfig?.parser?.nanpaColonParsing === true,
  nanpaColonRendering = rendererConfig?.parser?.nanpaColonRendering === true,
  enableHexParsing = rendererConfig?.parser?.enableHexParsing === true,
  enableBinaryParsing = rendererConfig?.parser?.enableBinaryParsing === true,
  enableBinaryRendering = rendererConfig?.parser?.enableBinaryRendering === true,
  silenceTeToAudio = false,
  soundOutPhonotacticUnknownWords = false,
  interpretDoubleQuotesAsTeTo = false,
  normalizeNonDrawableSourceTokens = true,
  audioManifest = null,
  voice = null,
  getVoice = null,
  renderOptions = {},
  linePauseSeconds = 0.35,
  shouldCancel = null,
  playSamples = true
} = {}) {
  const audioPlan = await buildSitelenAudioPlan({
    rawText,
    pageMap,
    renderer,
    rendererConfig,
    CartoucheApi,
    NanpaParser,
    nanpaParser,
    nanpaLinjanMode,
    mixedStyle,
    relaxedNanpaLinjanParsing,
    relaxedNanpaLinjanRendering,
    nanpaColonParsing,
    nanpaColonRendering,
    enableHexParsing,
    enableBinaryParsing,
    enableBinaryRendering,
    silenceTeToAudio,
    soundOutPhonotacticUnknownWords,
    interpretDoubleQuotesAsTeTo,
    normalizeNonDrawableSourceTokens,
    audioManifest: audioManifest || voice?.manifest || REFERENCE_AUDIO_MANIFEST
  });

  if (isSitelenAudioCancelled(shouldCancel)) {
    return {
      status: 'cancelled',
      played: false,
      hasSpeech: false,
      audioPlan,
      lines: audioPlan?.speechLines || [],
      skipped: audioPlan?.skipped || [],
      cancelled: true
    };
  }

  return await playSitelenAudioPlan({
    audioPlan,
    voice,
    getVoice,
    renderOptions,
    linePauseSeconds,
    shouldCancel,
    playSamples
  });
}

export async function stopSitelenAudioPlayback({ voice = null, getVoice = null } = {}) {
  const resolvedVoice = voice || (typeof getVoice === 'function' ? await getVoice() : null);
  try { resolvedVoice?.stop?.(); } catch {}
}

export function summarizeSkippedAudio(skipped, { limit = 4, textLimit = 40 } = {}) {
  const seen = new Set();
  const sample = [];
  for (const item of skipped || []) {
    const label = `${item.kind}: ${String(item.text || '').slice(0, textLimit)}`;
    if (seen.has(label)) continue;
    seen.add(label);
    sample.push(label);
    if (sample.length >= limit) break;
  }
  return sample.join('; ');
}

export default {
  resolveLiteralHeadAudio,
  buildSitelenAudioPlan,
  buildAndPlaySitelenAudioFromRawText,
  playSitelenAudioPlan,
  renderSpeechLinesToAudioSamples,
  buildSitelenSentenceAudioPlan,
  buildSitelenSentenceAudioBuffersFromRawText,
  renderSpeechSegmentsToAudioBuffers,
  extractSpeechSegmentsFromRenderPlan,
  speechUnitsForRenderRun,
  splitAudioTpWordIntoSyllables,
  splitAudioTpWordIntoMorae,
  splitSpeechTextIntoSentenceFragments,
  makeSilenceSamples,
  concatAudioSampleChunks,
  stopSitelenAudioPlayback,
  prepareAudioInputForPlan,
  extractSpeechLinesFromRenderPlan,
  buildTextAudioLinesFromRenderPlan,
  speechTextForRenderRun,
  summarizeSkippedAudio,
  compactSpeechWhitespace,
  normalizeNonDrawableSourceTokensForAudioInput,
  sanitizeTextToSitelenAudioText,
  isReadableAudioTokiPonaText,
  isAudioTpPhonotacticWord,
  isCapitalizedAudioProperNameText,
  isCapitalizedAudioProperNamePhraseText,
  tryCartoucheSourceToSpokenSyllableText,
  tryAbbreviatedNanpaLinjanCartoucheSourceToProperName,
  nanpaCapsForAudioMode,
  trySourceTextToNanpaProperName
};
