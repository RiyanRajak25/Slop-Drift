// Display names show on public leaderboards, in party rooms and above cars online. This keeps out slurs,
// sexual terms and impersonation (English plus common Hindi abuse, with leetspeak and repeated letters undone).
// Shared by the client (rename dialog, saved profiles) and the Worker (every name it stores or relays).
//
// Short words only match as whole words, because innocent names contain them: Kshitij has "shit", Nazia has
// "nazi", Niki Lauda (it is a racing game) has "lauda", Torpedo has "pedo", Swanky has "wank".
// Anything here is a judgement call; extend with care.

const LEET = Object.freeze({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' });

/** Matched anywhere in the name with spaces, digits-as-letters and doubled letters squashed out. */
const ANYWHERE = Object.freeze([
  'fuck', 'cunt', 'nigger', 'nigga', 'faggot', 'retard', 'rapist', 'hitler', 'bitch', 'whore', 'slut',
  'penis', 'vagina', 'porn', 'pussy', 'dildo', 'jizz', 'molest',
  'chutiya', 'chutia', 'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'bhosdi', 'bhosad', 'gandu',
  'lavda', 'lodu', 'harami', 'kutiya', 'chinal',
  // impersonation
  'admin', 'moderator', 'slopdrift', 'crazygames', 'official',
]);

/** Matched only as a whole word (split on spaces, - _ .). */
const WORDS = Object.freeze([
  'ass', 'arse', 'shit', 'nazi', 'rape', 'cum', 'sex', 'fag', 'tits', 'kkk', 'wank', 'pedo', 'chod', 'randi', 'gand', 'lund',
  'mod', 'dev', 'staff', 'support', 'system', 'owner',
]);

const squashRepeats = (text) => text.replace(/(.)\1+/g, '$1');

function normalise(text) {
  return String(text ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[0134578@$!|]/g, (ch) => LEET[ch] ?? ch);
}

const ANYWHERE_SQUASHED = ANYWHERE.map(squashRepeats);
const WORD_SET = new Set(WORDS);

/** False when a display name must not be shown. Empty or non-string names are not this function's job. */
/**
 * Display-name shape shared by the profile, the rename dialog and the server (server/src/validate.js NAME_RE,
 * minus '.'): 2-16 letters, digits, space, _ and -, starting with a letter or digit and not ending in a space.
 */
export const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,14}[\p{L}\p{N}_-]$/u;

export function isNameAllowed(name) {
  const text = normalise(name);
  const squashed = squashRepeats(text.replace(/[^a-z]/g, ''));
  if (ANYWHERE_SQUASHED.some((word) => squashed.includes(word))) return false;
  const words = text.split(/[\s._-]+/).filter(Boolean);
  return !words.some((word) => WORD_SET.has(word) || WORD_SET.has(squashRepeats(word)));
}
