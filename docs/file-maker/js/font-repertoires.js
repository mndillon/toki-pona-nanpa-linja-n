// Pure repertoire policy; the font compiler supplies the authoritative TP and
// structural repertoire, custom word mappings and actual available donor cmap.
function scalar(n) {
  if (!Number.isInteger(n) || n < 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) {
    throw new RangeError(`Invalid Unicode scalar: ${n}`);
  }
  return n;
}
function addList(set, list = []) {
  if (!Array.isArray(list)) throw new TypeError('Expected codepoint array');
  for (const n of list) set.add(scalar(n));
}
function addRanges(set, ranges = []) {
  if (!Array.isArray(ranges)) throw new TypeError('Expected range array');
  for (const pair of ranges) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new TypeError('Invalid range');
    const [a,b] = pair.map(scalar);
    if (b < a || (a <= 0xdfff && b >= 0xd800)) throw new RangeError('Invalid scalar range');
    for (let cp = a; cp <= b; cp++) set.add(cp);
  }
}
export function resolveRepertoires(manifest, { requiredCodepoints, donorCodepoints }) {
  if (manifest?.schemaVersion !== 1 || manifest?.compact?.includeHtmlNamedReferences !== false ||
      manifest?.extended?.inherits !== 'compact' || manifest.extended.includeAllDonorCharacters !== true ||
      manifest.extended.includeHtmlNamedReferences !== true) throw new Error('Unsupported or invalid profile policy');
  if (!Array.isArray(requiredCodepoints) || !requiredCodepoints.length || !Array.isArray(donorCodepoints)) {
    throw new Error('Compiler must supply the authoritative required and donor codepoint lists');
  }
  const compact = new Set();
  addList(compact, requiredCodepoints);
  // Printable ASCII is a mandatory minimum even if the manifest is edited.
  addRanges(compact, [[32,126]]);
  for (const name of manifest.compact.includeGroups ?? []) {
    if (!Object.hasOwn(manifest.groups ?? {}, name)) throw new Error(`Unknown repertoire group: ${name}`);
    const group = manifest.groups[name];
    addList(compact, group.codepoints); addRanges(compact, group.ranges);
  }
  addList(compact, manifest.compact.includeCodepoints);
  addRanges(compact, manifest.compact.includeRanges);
  const extended = new Set(compact);
  addList(extended, donorCodepoints);
  return {
    compact: { codepoints: [...compact].sort((a,b)=>a-b), includeHtmlNamedReferences: false },
    extended: { codepoints: [...extended].sort((a,b)=>a-b), includeHtmlNamedReferences: true }
  };
}
// Check the finished cmap, not the presence of outlines in an input donor.
export function missingCodepoints(profile, outputCmapCodepoints) {
  const have = new Set(outputCmapCodepoints.map(scalar));
  return profile.codepoints.filter(cp => !have.has(cp));
}
