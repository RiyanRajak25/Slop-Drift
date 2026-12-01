// Progress storage that writes to both the CrazyGames data module (cloud) and localStorage. When the two
// copies differ, the one with more XP is the base and the other's unlocks are merged in, so a player keeps
// their career across devices and cleared browser storage, and nothing earned on either copy is lost.

function read(store, key) {
  try {
    const value = store?.getItem(key);
    // An async (promise) API is not something this synchronous storage can use: treat it as empty.
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

function write(store, key, value) {
  try {
    store?.setItem(key, value);
  } catch {
    // A full or blocked store must not stop the game; the other copy still saves.
  }
}

/** XP in a saved profile, or -1 when it cannot be read. */
export function profileXp(text) {
  try {
    const xp = JSON.parse(text)?.xp;
    return Number.isFinite(xp) ? xp : -1;
  } catch {
    return -1;
  }
}

const TIERS = ['bronze', 'silver', 'gold', 'author'];

/**
 * Two saved profiles as one: the higher-XP copy is the base (XP, credits, name, cosmetics and streak
 * come from it: credits can't be added without double-counting spends); unlocks, medals, achievements,
 * upgrades, mastery and rival wins from the other copy are kept too. Unreadable text loses to readable.
 */
export function mergeProfiles(aText, bText) {
  let a; let b;
  try { a = JSON.parse(aText); } catch { return bText; }
  try { b = JSON.parse(bText); } catch { return aText; }
  if (!a || typeof a !== 'object') return bText;
  if (!b || typeof b !== 'object') return aText;
  const [base, other] = (Number(b.xp) || 0) > (Number(a.xp) || 0) ? [b, a] : [a, b];
  const out = { ...base };
  const union = (k) => { out[k] = [...new Set([...(base[k] || []), ...(other[k] || [])])]; };
  union('unlockedCars');
  union('unlockedMaps');
  union('favorites');
  out.achievements = { ...(other.achievements || {}), ...(base.achievements || {}) };
  out.medals = { ...(base.medals || {}) };
  for (const [track, tier] of Object.entries(other.medals || {})) {
    if (TIERS.indexOf(tier) > TIERS.indexOf(out.medals[track])) out.medals[track] = tier;
  }
  out.upgrades = { ...(base.upgrades || {}) };
  for (const [car, slots] of Object.entries(other.upgrades || {})) {
    out.upgrades[car] = { ...(out.upgrades[car] || {}) };
    for (const [slot, stage] of Object.entries(slots || {})) out.upgrades[car][slot] = Math.max(Number(out.upgrades[car][slot]) || 0, Number(stage) || 0);
  }
  out.mastery = { ...(base.mastery || {}) };
  for (const [car, xp] of Object.entries(other.mastery || {})) out.mastery[car] = Math.max(Number(out.mastery[car]) || 0, Number(xp) || 0);
  out.rivals = { ...(base.rivals || {}) };
  for (const [id, time] of Object.entries(other.rivals || {})) out.rivals[id] = Math.min(Number(out.rivals[id]) || Infinity, Number(time) || Infinity);
  out.speedTraps = { ...(base.speedTraps || {}) };
  for (const [k, kmh] of Object.entries(other.speedTraps || {})) out.speedTraps[k] = Math.max(Number(out.speedTraps[k]) || 0, Number(kmh) || 0);
  // The daily streak is whichever copy played the most recent daily; never lose a longer streak to an older copy.
  const da = base.daily || {};
  const db = other.daily || {};
  if (String(db.lastDoneDate || '') > String(da.lastDoneDate || '')) out.daily = { ...db };
  else if (db.lastDoneDate === da.lastDoneDate && (Number(db.streak) || 0) > (Number(da.streak) || 0)) out.daily = { ...da, streak: db.streak };
  // shortcut: credits stay with the higher-XP copy (no spend log to reconcile two wallets); add a delta log if duping shows up.
  return JSON.stringify(out);
}

/**
 * @param {{getItem:Function,setItem:Function}} cloud
 * @param {{getItem:Function,setItem:Function}|null} local
 * @param {(a:string,b:string)=>string} [merge] combine two differing copies (default: mergeProfiles)
 */
export function mirroredStorage(cloud, local, merge = mergeProfiles) {
  return {
    getItem(key) {
      const a = read(cloud, key);
      const b = read(local, key);
      const best = a == null ? b : b == null || a === b ? a : merge(a, b);
      if (best != null && best !== a) write(cloud, key, best);
      if (best != null && best !== b) write(local, key, best);
      return best;
    },
    setItem(key, value) {
      write(local, key, value);
      write(cloud, key, value);
    },
  };
}
