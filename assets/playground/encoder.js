// Port of the nlp-ui word encoder (crates/text + crates/bits): a word is
// tokenized against the token statistics trie, the best tokenization variants
// are encoded into 128-bit codes with prefix/suffix accents, and the codes
// become the map selection (the same selection a tile click produces).
//
// References:
// - crates/model/src/lib.rs encode_word
// - crates/text/src/tokenizer.rs tokenize, flatten_with
// - crates/text/src/encoder.rs encode_dist, encode_dist_with, encode_colored
// - crates/bits/src/colored_code.rs ColoredCode or, merge_max

// EncodeMode: accent to the word beginning / end / both, per fragment
// accents, or both plus per fragment accents.
export const ENCODE_MODES = ["prefix", "suffix", "both", "fragment", "full"];

// The selection should fit into the viewer's MAX_SELECTION: top 20 variants
// x 2 accents (prefix + suffix) would be 40, but variants repeat heavily, so
// the deduplicated selection stays well below this cap.
export const MAX_VARIANTS = 20;

// ---------------------------------------------------------------------------
// ColoredCode: a 128-bit vector with a color (priority) byte per bit.
// Bits are little-endian: bit i lives in word[i >>> 5], bit (i & 31).
// ---------------------------------------------------------------------------

function defaultCode() {
  return { bits: new Uint32Array(4), colors: new Uint8Array(128) };
}

// ColoredCode | ColoredCode: bits are ORed, per-bit color is the min of the
// two when both are set (colored_code.rs BitOr).
function orCode(a, b) {
  const result = defaultCode();
  for (let w = 0; w < 4; ++w) {
    result.bits[w] = a.bits[w] | b.bits[w];
  }
  for (let i = 0; i < 128; ++i) {
    const inA = (a.bits[i >>> 5] >>> (i & 31)) & 1;
    const inB = (b.bits[i >>> 5] >>> (i & 31)) & 1;
    result.colors[i] = inA && inB ? Math.min(a.colors[i], b.colors[i]) : inA ? a.colors[i] : b.colors[i];
  }
  return result;
}

// merge_max: the union of the set (bit, color) pairs, sorted by color, keeps
// only the first max_bits distinct bits (colored_code.rs merge_max).
function mergeMax(a, maxBits) {
  const pairs = [];
  for (let i = 0; i < 128; ++i) {
    if ((a.bits[i >>> 5] >>> (i & 31)) & 1) pairs.push([i, a.colors[i]]);
  }
  pairs.sort((x, y) => x[1] - y[1]);

  const result = defaultCode();
  let count = maxBits;
  for (const [index, color] of pairs) {
    if (count === 0) break;
    if (result.bits[index >>> 5] & (1 << (index & 31))) continue;
    result.colors[index] = color;
    result.bits[index >>> 5] |= 1 << (index & 31);
    count -= 1;
  }
  return result;
}

function codeKey(bits) {
  return `${bits[0]}:${bits[1]}:${bits[2]}:${bits[3]}`;
}

// ---------------------------------------------------------------------------
// Alphabet: (char, position) -> ColoredCode, parsed from alphabet.bin
// (char u32 LE, position u8, set-bit count u8, then count x (bit u8, color u8)).
// ---------------------------------------------------------------------------

export function parseAlphabet(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const alphabet = new Map(); // char codepoint -> Array(50) of codes
  let pos = 0;

  while (pos < view.byteLength) {
    const char = view.getUint32(pos, true);
    const position = view.getUint8(pos + 4);
    const count = view.getUint8(pos + 5);
    pos += 6;

    const code = defaultCode();
    for (let n = 0; n < count; ++n) {
      const index = view.getUint8(pos);
      const color = view.getUint8(pos + 1);
      pos += 2;
      code.colors[index] = color;
      code.bits[index >>> 5] |= 1 << (index & 31);
    }

    let slots = alphabet.get(char);
    if (!slots) {
      slots = new Array(50).fill(null);
      alphabet.set(char, slots);
    }
    slots[position] = code;
  }

  return alphabet;
}

function alphabetCode(alphabet, char, position) {
  const slots = alphabet.get(char.codePointAt(0));
  return slots ? slots[position] ?? null : null;
}

// ---------------------------------------------------------------------------
// Token statistics: parsed from tokens.txt ("token weight energy" lines),
// bucketed by the two-character prefix, which replaces the radix trie's
// get_raw_descendant(word[..2]) subtree lookup.
// ---------------------------------------------------------------------------

export function parseTokens(text) {
  const buckets = new Map();

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const firstSpace = trimmed.indexOf(" ");
    if (firstSpace < 0) continue;
    const token = trimmed.slice(0, firstSpace);
    const rest = trimmed.slice(firstSpace + 1);
    const lastSpace = rest.lastIndexOf(" ");
    if (lastSpace < 0) continue;
    const weight = Number(rest.slice(0, lastSpace));
    const energy = Number(rest.slice(lastSpace + 1));
    if (!token || !Number.isFinite(weight) || !Number.isFinite(energy)) continue;

    const key = token.slice(0, 2);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
    }
    bucket.push({ token, weight, energy });
  }

  return buckets;
}

// ---------------------------------------------------------------------------
// Tokenization (tokenizer.rs)
// ---------------------------------------------------------------------------

const EMPTY = null;

// Tokenization::Variants: [{ token, stat: {weight, energy}, tails }]
function tokenize(word, alphabet, buckets) {
  const charCount = [...word].length;

  if (charCount === 0) {
    return EMPTY; // Tokenization::WordEmpty
  }

  // A single letter can always be encoded directly
  if (charCount === 1) {
    return [
      { token: word, stat: { weight: 1, energy: 1 }, tails: null },
    ];
  }

  const uniquePrefixes = new Map(); // token -> stat, first occurrence wins

  // All tokens sharing the first two characters with the word
  const bucket = buckets.get(word.slice(0, 2));
  if (bucket) {
    for (const { token, weight, energy } of bucket) {
      if (word.startsWith(token)) {
        if (!uniquePrefixes.has(token)) {
          uniquePrefixes.set(token, { weight, energy });
        }
      }
    }
  }

  const variants = [];
  for (const [prefix, stat] of uniquePrefixes) {
    if (prefix === word) {
      variants.push({ token: prefix, stat, tails: null });
      continue;
    }

    const suffix = word.slice(prefix.length);
    if ([...suffix].length > 1) {
      const tails = tokenize(suffix, alphabet, buckets);
      if (tails) {
        variants.push({ token: prefix, stat, tails });
      }
    }
  }

  return variants.length > 0 ? variants : EMPTY;
}

function median(sorted) {
  const len = sorted.length;
  if (len === 0) return 0;
  if (len === 1) return sorted[0];
  if (len === 2) return (sorted[0] + sorted[1]) / 2;
  return len % 2 === 0 ? (sorted[len / 2 - 1] + sorted[len / 2]) / 2 : sorted[(len - 1) / 2];
}

// flatten_with with entry_score = ln(weight * energy) (model lib.rs)
function flattenWith(tokenization, prefix, flat, uniqueTokens) {
  if (!tokenization) return;
  for (const variant of tokenization) {
    const entryScore = Math.log(variant.stat.weight * variant.stat.energy);
    const segments = [...prefix, [variant.token, entryScore]];
    uniqueTokens.add(variant.token);

    if (variant.tails) {
      flattenWith(variant.tails, segments, flat, uniqueTokens);
    } else {
      const weights = segments.map(([, score]) => score).sort((a, b) => a - b);
      const score = median(weights) / Math.max(segments.length, 1);
      flat.push([segments, score]);
    }
  }
}

// ---------------------------------------------------------------------------
// Distributed encoding (encoder.rs)
// ---------------------------------------------------------------------------

// encode_dist: bits per fragment for the prefix and the suffix accent
const BITS_PER_FRAGMENT = [
  [15],
  [15, 5],
  [15, 7, 3],
  [15, 7, 3, 2],
  [15, 6, 5, 3, 1],
];

function encodeDistWith(fragments, alphabet, density) {
  const encodeFragment = (acc, fragIndex, fragment) => {
    // Plain OR of the per-character codes
    let fragmentCode = defaultCode();
    let charIndex = 0;
    for (const char of fragment) {
      const entry = alphabetCode(alphabet, char, charIndex);
      if (entry) fragmentCode = orCode(fragmentCode, entry);
      charIndex += 1;
    }

    // Keep only the top `num_bits` bits of the fragment, then OR into acc
    return orCode(acc, mergeMax(fragmentCode, density(fragIndex)));
  };

  let prefix = defaultCode();
  fragments.slice(0, 5).forEach((fragment, fragIndex) => {
    prefix = encodeFragment(prefix, fragIndex, fragment);
  });

  let suffix = defaultCode();
  [...fragments].reverse().slice(0, 5).forEach((fragment, fragIndex) => {
    suffix = encodeFragment(suffix, fragIndex, fragment);
  });

  return [prefix, suffix];
}

function encodeDist(fragments, alphabet) {
  const charCounts = fragments.map((fragment) => [...fragment].length);
  const bits = BITS_PER_FRAGMENT[Math.min(fragments.length, 5) - 1];
  return encodeDistWith(fragments, alphabet, (fragIndex) =>
    Math.max(bits[fragIndex], charCounts[fragIndex]),
  );
}

// ---------------------------------------------------------------------------
// encode_word (model lib.rs): word -> a set of 128-bit selection codes
// ---------------------------------------------------------------------------

export function encodeWord(input, mode, alphabet, buckets) {
  const trimmed = input.trim();
  if (!trimmed) return [];
  const word = trimmed.startsWith("_") ? trimmed : `_${trimmed}_`;

  const tokenization = tokenize(word, alphabet, buckets);
  if (!tokenization) return [];

  const flattened = [];
  const uniqueTokens = new Set();
  flattenWith(tokenization, [], flattened, uniqueTokens);
  if (flattened.length === 0) return [];

  // Best variants first
  flattened.sort((a, b) => b[1] - a[1]);

  const selection = new Map(); // code key -> Uint32Array(4)
  const insert = (code) => selection.set(codeKey(code.bits), code.bits);

  for (const [segments] of flattened.slice(0, MAX_VARIANTS)) {
    // Markers are needed for tokenization but carry no information
    const fragments = segments.map(([token]) =>
      token.replace(/^_/, "").replace(/_$/, ""),
    );

    if (mode === "fragment" || mode === "full") {
      if (fragments.length > 2) {
        // Per fragment accents
        for (let focusIndex = 1; focusIndex < fragments.length - 1; ++focusIndex) {
          const [accent] = encodeDistWith(
            fragments, alphabet,
            (fragIndex) => (fragIndex === focusIndex ? 15 : [...fragments[fragIndex]].length),
          );
          insert(accent);
        }
      }

      if (mode === "full") {
        const [prefix, suffix] = encodeDist(fragments, alphabet);
        insert(prefix);
        insert(suffix);
      }
    } else {
      const [prefix, suffix] = encodeDist(fragments, alphabet);
      if (mode === "prefix") insert(prefix);
      if (mode === "suffix") insert(suffix);
      if (mode === "both") {
        insert(prefix);
        insert(suffix);
      }
    }
  }

  return [...selection.values()];
}
