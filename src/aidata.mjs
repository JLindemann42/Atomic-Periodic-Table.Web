// What Ask Atomic's data files carry (scripts/build.mjs writes them; tests/ai/harness.mjs reads the same).
import { FIELDS } from './static/ai/data.js';
import { PRO_KEYS } from './data.mjs';

const KEEP = new Set(['element', 'short', 'element_group', 'element_block', 'element_phase', 'radioactive', 'element_atomic_number', ...FIELDS.flatMap((f) => f.jsonKeys)]);
const ISOTOPE_KEY = /^(iso_(half_|A_|Z_|N_|mass_)?\d+|decay_type_\d+)$/;
// Placeholders read exactly like a missing key, so they are left out; so is every key of an isotope slot with no
// isotope in it. The engine sees the same values either way.
const empty = (v) => v == null || (typeof v === 'string' && /^\s*(-{2,3}|n\/a|none|null|\?{1,3}|unknown)?\s*$/i.test(v));

/** The English element rows the engine reads, split into the free part and the PRO fields: { core, pro }. */
export function assistantRows(enRaw) {
  const core = {};
  const pro = {};
  for (const [slug, row] of Object.entries(enRaw)) {
    core[slug] = {};
    for (const [k, v] of Object.entries(row)) {
      const isotope = ISOTOPE_KEY.test(k);
      if (!KEEP.has(k) && !isotope) continue;
      const slot = /_(\d+)$/.exec(k);
      if (isotope && slot && empty(row[`iso_${slot[1]}`])) continue;
      if (!isotope && empty(v)) continue;
      if (PRO_KEYS.includes(k)) (pro[slug] ||= {})[k] = v;
      else core[slug][k] = v;
    }
  }
  return { core, pro };
}

/** Each language's element name, symbol and atomic number, for recognising elements in any language. */
export const assistantAliases = (rawBy, codes) =>
  codes.filter((c) => rawBy[c]).map((c) => [c, Object.fromEntries(Object.entries(rawBy[c]).map(([slug, r]) => [slug, [String(r.element ?? ''), String(r.short ?? ''), String(r.element_atomic_number ?? '')]]))]);

/** The seven texts of an element that differ between languages. */
export const OVERLAY_KEYS = ['element', 'description', 'element_group', 'element_appearance', 'element_phase', 'electrical_type', 'magnetic_type'];
export const assistantOverlay = (raw) => Object.fromEntries(Object.entries(raw || {}).map(([slug, r]) => [slug, Object.fromEntries(OVERLAY_KEYS.map((k) => [k, r[k] ?? '']))]));

export const AI_TABLES = ['dictionary', 'equations', 'constants', 'poisson', 'geology', 'ions', 'indicators', 'series', 'alloys', 'solubility', 'units'];
