// Publisher visibility is independent of deck version and stored content.
const KEY='tp_nln_bundled_inactive_v1';
let inactive=new Set();
function read(){try{const raw=globalThis.localStorage?.getItem(KEY);if(raw!==null&&raw!==undefined){const ids=JSON.parse(raw);if(Array.isArray(ids))inactive=new Set(ids.filter(id=>typeof id==='string'&&/^bundled:[-a-z0-9]{1,64}$/.test(id)));}}catch{}}
export function isBundleInactive(id){read();return inactive.has(id);}
export function assertBundleActive(id){if(isBundleInactive(id))throw Error('This bundled deck is currently unavailable.');}
export function rememberBundleAvailability(entries){read();for(const e of entries){const id='bundled:'+e.id;if(e.active===false)inactive.add(id);else inactive.delete(id);}try{globalThis.localStorage?.setItem(KEY,JSON.stringify([...inactive]));}catch{}}
