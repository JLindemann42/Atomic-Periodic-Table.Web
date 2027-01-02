// Loads element data from Atomic-Shared-Data (elements_{lang}.json) and shapes it for the pages.
import { readFile } from 'node:fs/promises';
import { _t } from './i18n.mjs';
import { latticeOf } from './static/crystal.js';

export async function loadRaw(source) {
  if (/^https?:\/\//.test(source)) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`Fetching ${source} failed: ${res.status} ${res.statusText}`);
    return res.json();
  }
  return JSON.parse(await readFile(source, 'utf8'));
}

/**
 * Fields only PRO users see, as in the Android app's FieldRegistry (tier = PRO). They are kept out of the static
 * pages, JSON-LD and data.json; signed-in PRO users get them from /assets/pro/{slug}.json, which the page loads
 * after checking their plan. Note the source data is public in Atomic-Shared-Data, so like in the apps this is a
 * gate in the interface, not a secret.
 */
export const PRO_KEYS = [
  'mohs_hardness', 'vickers_hardness', 'brinell_hardness',
  'speed_of_sound_solid', 'speed_of_sound_liquid', 'speed_of_sound_gas',
  'poisson_ratio', 'young_modulus', 'bulk_modulus', 'shear_modulus',
  'health', 'flammability', 'instability', 'special',
  'electron_affinity', 'curie_point', 'neel_point', 'refractive_index',
  'space_group_name', 'space_group_number',
];

export function onlyPro(e) {
  return Object.fromEntries(PRO_KEYS.filter((k) => k in e).map((k) => [k, e[k]]));
}

export function withoutPro(e) {
  const out = { ...e };
  for (const k of PRO_KEYS) delete out[k];
  return out;
}

/** Treat the data's placeholders as missing. */
export function present(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  const s = String(v).trim();
  return s !== '' && !/^-{2,}/.test(s) && s !== '-' && s !== 'null'; // darmstadtium's lattice constants are the text "null"
}

/** Grid position, matching PeriodicTablePage.xaml (row 8/9 hold the f-block, starting in column 4). */
export function position(n) {
  if (n === 1) return [1, 1];
  if (n === 2) return [1, 18];
  if (n <= 4) return [2, n - 2];
  if (n <= 10) return [2, n + 8];
  if (n <= 12) return [3, n - 10];
  if (n <= 18) return [3, n];
  if (n <= 36) return [4, n - 18];
  if (n <= 54) return [5, n - 36];
  if (n <= 56) return [6, n - 54];
  if (n <= 71) return [8, n - 53];
  if (n <= 86) return [6, n - 68];
  if (n <= 88) return [7, n - 86];
  if (n <= 103) return [9, n - 85];
  return [7, n - 100];
}

const CATEGORY = [
  [/alkaline/i, 'alkaline-earth', _t('Alkaline Earth Metals')],
  [/alkali/i, 'alkali', _t('Alkali Metals')],
  [/lanthan/i, 'lanthanide', _t('Lanthanides')],
  [/actin/i, 'actinide', _t('Actinides')],
  [/post-transition/i, 'post-transition', _t('Post-transition Metals')],
  [/transition/i, 'transition', _t('Transition Metals')],
  [/metalloid/i, 'metalloid', _t('Metalloids')],
  [/halogen/i, 'halogen', _t('Halogens')],
  [/noble/i, 'noble-gas', _t('Noble Gases')],
  [/nonmetal/i, 'nonmetal', _t('Other Nonmetals')],
];

export function category(group) {
  for (const [re, key, label] of CATEGORY) if (re.test(group || '')) return { key, label };
  return { key: 'unknown', label: 'Unknown' };
}

export const categories = CATEGORY.map(([, key, label]) => ({ key, label }));

function isotopes(e) {
  const list = [];
  for (let i = 1; present(e[`iso_${i}`]); i++) {
    list.push({
      name: e[`iso_${i}`],
      mass: e[`iso_mass_${i}`],
      decay: e[`decay_type_${i}`],
      halfLife: e[`iso_half_${i}`],
      z: e[`iso_Z_${i}`],
      n: e[`iso_N_${i}`],
      a: e[`iso_A_${i}`],
    });
  }
  return list;
}

function ionizationEnergies(e) {
  const list = [];
  for (let i = 1; present(e[`element_ionization_energy${i}`]); i++) list.push(e[`element_ionization_energy${i}`]);
  return list;
}

/**
 * @param raw    elements_{lang}.json
 * @param enRaw  elements_en.json, for the group: groups are written in each language, and the category (colour,
 *               filter) is worked out from the English name.
 * @param t      translation function for the category labels (src/i18n.mjs)
 */
export function normalize(raw, enRaw = raw, t = (s) => s) {
  const elements = Object.entries(raw).map(([slug, e]) => {
    const number = Number(e.element_atomic_number);
    const [row, col] = position(number);
    return {
      slug,
      number,
      symbol: e.short,
      name: e.element,
      row,
      col,
      category: (({ key, label }) => ({ key, label: t(label) }))(category((enRaw[slug] || e).element_group)),
      isotopes: isotopes(e),
      ionizationEnergies: ionizationEnergies(e),
      raw: withoutPro(e), // PRO fields never reach a static page
      pro: onlyPro(e), // served to PRO users only, see build.mjs
      crystal: latticeOf((enRaw[slug] || e).crystal_structure), // the wireframe goes by the English name
      code: e.element_code, // the key element notes are stored under in users/{uid}.notes, on every platform

    };
  });
  elements.sort((a, b) => a.number - b.number);
  const problems = [];
  if (elements.length !== 118) problems.push(`expected 118 elements, got ${elements.length}`);
  elements.forEach((el, i) => {
    if (el.number !== i + 1) problems.push(`missing or duplicate atomic number near ${el.slug} (${el.number})`);
  });
  if (problems.length) throw new Error('Element data looks wrong:\n  ' + problems.join('\n  '));
  return elements;
}
