// Ask Atomic, the data layer: the port of the Windows app's Atomic.Core/Ai/Data. Every number an answer gives comes
// from here, parsed from the element data (elements_en.json) and the reference tables.
import { jre, replaceAll, matchesOf, isLetterOrDigit, isLetter, isAsciiDigit, isUpper, trimChars, roundAway, numberText, orderBy, desc, distinct } from './text.js';
import { Entitlements, F, filterMatches } from './plan.js';

// ---------- Quantity and FieldValue ----------
export function quantity(value, o = {}) {
  return {
    value,
    high: o.high ?? null,
    unit: o.unit ?? null,
    display: o.display ?? '',
    approximate: o.approximate ?? false,
    note: o.note ?? null,
    unitAuthored: o.unitAuthored ?? false,
  };
}
export const isRange = (q) => q.high != null;
export const mid = (q) => (q.high != null ? (q.value + q.high) / 2 : q.value);

export const FV = {
  missing: Object.freeze({ kind: 'missing' }),
  trace: Object.freeze({ kind: 'trace' }),
  num: (q) => ({ kind: 'num', quantity: q }),
  text: (raw) => ({ kind: 'text', raw }),
  enumOf: (canonical, localized) => ({ kind: 'enum', canonical, localized }),
  struct: (parts) => ({ kind: 'struct', parts }),
};
export const isMissing = (v) => !v || v.kind === 'missing';
export const asQuantity = (v) => (v && v.kind === 'num' ? v.quantity : null);

// ---------- FieldSpec ----------
export const DeepLinkTarget = Object.freeze(Object.fromEntries([
  'ElementInfo', 'Nuclide', 'Emission', 'Constants', 'Dictionary', 'Equations', 'Poisson', 'Geology', 'Solubility', 'Ion',
  'Electrode', 'Ph', 'MolarMassCalc', 'UnitConverter', 'IdealGas', 'ReactionBalancer', 'LearningGames', 'Flashcards',
  'ResendQuery', 'ProPage', 'ReportQuestion',
].map((n) => [n, n])));

function fieldSpec(id, jsonKeys, kind, category, labelKey, o = {}) {
  return {
    id, jsonKeys, kind, category, labelKey,
    dimension: o.dimension ?? null,
    canonicalUnit: o.canonicalUnit ?? null,
    deepLink: o.deepLink ?? 'ElementInfo',
    allowsRange: o.allowsRange ?? false,
    localized: o.localized ?? false,
    higherIsMore: o.higherIsMore ?? true,
    ordinalRange: o.ordinalRange ?? null,
    enumValues: o.enumValues ?? null,
    sentenceLabelKey: o.sentenceLabelKey ?? null,
    unitLabelKey: o.unitLabelKey ?? null,
    surfaceUnit: o.surfaceUnit ?? false,
    tier: o.tier ?? 'Free',
  };
}
export const sentenceLabel = (spec) => spec.sentenceLabelKey ?? spec.labelKey;
export function jsonKeyForOrdinal(spec, ordinal) {
  if (!spec.ordinalRange) return spec.jsonKeys[0];
  const [min, max] = spec.ordinalRange;
  const slot = Math.min(Math.max(ordinal ?? 1, min), max);
  let stem = spec.jsonKeys[0];
  if (stem.endsWith('1')) stem = stem.slice(0, -1);
  return stem + slot;
}
export function canonicalise(spec, raw) {
  if (isNullToken(raw)) return null;
  switch (spec.id) {
    case 'series': {
      const s = SeriesCanon.series(raw);
      return s !== 'Unknown' ? s : null;
    }
    case 'block': {
      const b = SeriesCanon.block(raw);
      return b !== 'Unknown' ? b : null;
    }
    case 'phase': return SeriesCanon.phase(raw);
    case 'radioactive': return SeriesCanon.radioactive(raw) ? 'YES' : 'NO';
    default: {
      const t = raw.trim().toLowerCase();
      return t.length > 0 ? t : null;
    }
  }
}
export const asScalar = (spec) => (spec.kind === 'Struct' ? { ...spec, kind: 'Numeric' } : spec);
export function displayWithUnit(spec, q, unitLabel) {
  if (!spec.surfaceUnit || q.unitAuthored) return q.display;
  let label = null;
  if (spec.unitLabelKey != null) {
    try {
      label = unitLabel(spec.unitLabelKey)?.trim() ?? null;
    } catch {
      label = null;
    }
  }
  if (!label || label.startsWith('str:')) return q.display;
  return q.display + ' ' + label;
}

// ---------- FieldRegistry ----------
export const DERIVED_PERIOD = '__derived_period';
export const DERIVED_GROUP = '__derived_group';
export const DERIVED_VALENCE = '__derived_valence';
export const DERIVED_SYNTHETIC = '__derived_synthetic';
export const UNIT_UG_PER_L = 'µg/l';
export const UNIT_ATOMS_PER_SI = 'Si=10^6';

export const isSynthetic = (z) => z === 43 || z === 61 || z > 92;
export function valenceElectrons(z) {
  if (z === 2) return 2;
  const g = groupOf(z);
  if (g == null) return null;
  if (g === 1 || g === 2) return g;
  if (g >= 13 && g <= 18) return g - 10;
  return null;
}
export function periodOf(z) {
  if (z <= 0) return 0;
  if (z <= 2) return 1;
  if (z <= 10) return 2;
  if (z <= 18) return 3;
  if (z <= 36) return 4;
  if (z <= 54) return 5;
  if (z <= 86) return 6;
  if (z <= 118) return 7;
  return 0;
}
const GROUP_OF_Z = (() => {
  const g = new Array(119).fill(0);
  g[1] = 1; g[2] = 18;
  g[3] = 1; g[4] = 2; g[5] = 13; g[6] = 14; g[7] = 15; g[8] = 16; g[9] = 17; g[10] = 18;
  g[11] = 1; g[12] = 2; g[13] = 13; g[14] = 14; g[15] = 15; g[16] = 16; g[17] = 17; g[18] = 18;
  g[19] = 1; g[20] = 2;
  for (let z = 21; z <= 36; z++) g[z] = z - 18;
  g[37] = 1; g[38] = 2;
  for (let z = 39; z <= 54; z++) g[z] = z - 36;
  g[55] = 1; g[56] = 2; g[71] = 3;
  for (let z = 72; z <= 86; z++) g[z] = z - 68;
  g[87] = 1; g[88] = 2; g[103] = 3;
  for (let z = 104; z <= 118; z++) g[z] = z - 100;
  return g;
})();
export const groupOf = (z) => (z >= 0 && z < GROUP_OF_Z.length && GROUP_OF_Z[z] > 0 ? GROUP_OF_Z[z] : null);

const spec = (id, jsonKey, kind, category, labelKey, o = {}) => fieldSpec(id, [jsonKey], kind, category, labelKey, o);
const multiUnit = (id, keys, labelKey) => fieldSpec(id, keys, 'Numeric', 'Thermo', labelKey, { dimension: 'Temperature', canonicalUnit: 'K' });
const abundance = (id, jsonKey, labelKey, sentenceLabelKey, o = {}) =>
  fieldSpec(id, [jsonKey], 'Numeric', 'Abundance', labelKey, {
    dimension: o.dimension ?? 'Concentration',
    canonicalUnit: o.canonicalUnit ?? 'mg/kg',
    sentenceLabelKey,
    unitLabelKey: o.unitLabelKey ?? 'ai_unit_mg_per_kg',
    surfaceUnit: true,
  });

export const FIELDS = [
  spec('name', 'element', 'Text', 'Identity', 'english_name_colon', { localized: true }),
  spec('symbol', 'short', 'Text', 'Identity', 'symbol_colon'),
  spec('atomic_number', 'element_atomic_number', 'Numeric', 'Identity', 'atomic_number_label'),
  spec('description', 'description', 'Text', 'Identity', 'description_colon', { localized: true }),
  spec('appearance', 'element_appearance', 'Text', 'Identity', 'appearance_colon', { localized: true }),
  spec('year_discovered', 'element_year', 'Numeric', 'Identity', 'year_discovered_colon'),
  spec('discovered_by', 'element_discovered_name', 'Text', 'Identity', 'discovered_by_colon'),
  spec('series', 'element_group', 'Enum', 'Identity', 'group_label', { localized: true }),
  spec('block', 'element_block', 'Enum', 'Identity', 'block_colon'),
  spec('period', DERIVED_PERIOD, 'Numeric', 'Identity', 'period_colon'),
  spec('group_number', DERIVED_GROUP, 'Numeric', 'Identity', 'group_number_colon'),
  spec('valence_electrons', DERIVED_VALENCE, 'Numeric', 'Atomic', 'valence_electrons_colon'),
  spec('synthetic', DERIVED_SYNTHETIC, 'Enum', 'Identity', 'synthetic_colon'),
  spec('phase', 'element_phase', 'Enum', 'Identity', 'phase_stp_colon', { localized: true }),
  spec('wikilink', 'wikilink', 'Link', 'Identity', 'description_colon'),
  spec('atomic_mass', 'element_atomicmass', 'Numeric', 'Atomic', 'atomic_mass_colon', { dimension: 'Mass', canonicalUnit: 'u' }),
  spec('density', 'element_density', 'Numeric', 'Atomic', 'density_colon', { dimension: 'Density', canonicalUnit: 'g/cm³' }),
  spec('electronegativity', 'element_electronegativty', 'Numeric', 'Atomic', 'electronegativity_colon', { dimension: 'Dimensionless' }),
  spec('electronegativity_allen', 'electronegativity_allen', 'Numeric', 'Atomic', 'electronegativity_allen_colon', { dimension: 'Dimensionless' }),
  spec('electron_configuration', 'element_electron_config', 'Text', 'Atomic', 'electron_configuration_colon'),
  spec('electron_shells', 'element_shells_electrons', 'Text', 'Atomic', 'electron_shell_colon'),
  spec('electrons', 'element_electrons', 'Numeric', 'Atomic', 'element_electrons'),
  spec('protons', 'element_protons', 'Numeric', 'Atomic', 'atomic_number_label'),
  spec('atomic_radius', 'element_atomic_radius', 'Numeric', 'Atomic', 'atomic_radius_calculated_colon', { dimension: 'Length', canonicalUnit: 'pm' }),
  spec('atomic_radius_empirical', 'element_atomic_radius_e', 'Numeric', 'Atomic', 'atomic_radius_empirical_colon', { dimension: 'Length', canonicalUnit: 'pm' }),
  spec('covalent_radius', 'element_covalent_radius', 'Numeric', 'Atomic', 'covalent_radius_colon', { dimension: 'Length', canonicalUnit: 'pm' }),
  spec('van_der_waals_radius', 'element_van_der_waals', 'Numeric', 'Atomic', 'van_der_waals_radius_colon', { dimension: 'Length', canonicalUnit: 'pm' }),
  spec('electron_affinity', 'electron_affinity', 'Numeric', 'Atomic', 'electron_affinity_colon', { dimension: 'EnergyPerMol', canonicalUnit: 'kJ/mol', tier: 'Pro' }),
  spec('work_function', 'work_function', 'Numeric', 'Atomic', 'work_function_colon', { dimension: 'Energy', canonicalUnit: 'eV' }),
  spec('molar_volume', 'molar_volume', 'Numeric', 'Atomic', 'molar_volume_colon', { dimension: 'VolumePerMol', canonicalUnit: 'cm³/mol' }),
  spec('ion_charge', 'element_ion_charge', 'Text', 'Atomic', 'ion_charge_colon'),
  spec('oxidation_states', 'oxidation_state_pos', 'Text', 'Atomic', 'oxidation_states_colon'),
  spec('oxidation_states_negative', 'oxidation_state_neg', 'Text', 'Atomic', 'oxidation_states_colon'),
  fieldSpec('ionization_energy', Array.from({ length: 30 }, (_, i) => `element_ionization_energy${i + 1}`), 'Numeric', 'Atomic', 'ionization_energies_colon',
    { dimension: 'Energy', canonicalUnit: 'eV', deepLink: 'Ion', ordinalRange: [1, 30] }),
  multiUnit('melting_point', ['element_melting_kelvin', 'element_melting_celsius', 'element_melting_fahrenheit'], 'melting_point_colon'),
  multiUnit('boiling_point', ['element_boiling_kelvin', 'element_boiling_celsius', 'element_boiling_fahrenheit'], 'boiling_point_colon'),
  multiUnit('sublimation_point', ['element_sublimation_kelvin', 'element_sublimation_celsius', 'element_sublimation_fahrenheit'], 'melting_point_colon'),
  spec('fusion_heat', 'element_fusion_heat', 'Numeric', 'Thermo', 'fusion_heat_colon', { dimension: 'EnergyPerMol', canonicalUnit: 'kJ/mol' }),
  spec('vaporization_heat', 'element_vaporization_heat', 'Numeric', 'Thermo', 'vaporization_heat_colon', { dimension: 'EnergyPerMol', canonicalUnit: 'kJ/mol' }),
  spec('specific_heat_capacity', 'element_specific_heat_capacity', 'Numeric', 'Thermo', 'specific_heat_capacity_colon', { dimension: 'HeatCapacity', canonicalUnit: 'J/(g·K)' }),
  spec('molar_heat_capacity', 'molar_heat_capacity', 'Numeric', 'Thermo', 'molar_heat_capacity_colon', { dimension: 'HeatCapacity', canonicalUnit: 'J/(mol·K)' }),
  spec('thermal_conductivity', 'thermal_conductivity', 'Numeric', 'Thermo', 'thermal_conductivity_colon', { dimension: 'Conductivity', canonicalUnit: 'W/(m·K)' }),
  spec('thermal_expansion', 'thermal_expansion', 'Numeric', 'Thermo', 'thermal_expansion_colon', { dimension: 'Dimensionless', canonicalUnit: 'μm/(m·K)' }),
  spec('debye_temperature', 'debye_temperature', 'Struct', 'Thermo', 'debye_temperature_room_temperature', { dimension: 'Temperature', canonicalUnit: 'K' }),
  spec('electrical_type', 'electrical_type', 'Enum', 'Electromagnetic', 'electrical_type_colon', { localized: true }),
  spec('resistivity', 'resistivity', 'Numeric', 'Electromagnetic', 'electrical_resistivity_colon', { dimension: 'Resistivity', canonicalUnit: 'nΩm' }),
  spec('magnetic_type', 'magnetic_type', 'Enum', 'Electromagnetic', 'magnetic_type_colon', { localized: true }),
  spec('superconducting_point', 'superconducting_point', 'Numeric', 'Electromagnetic', 'superconducting_point_colon', { dimension: 'Temperature', canonicalUnit: 'K', allowsRange: true }),
  spec('curie_point', 'curie_point', 'Numeric', 'Electromagnetic', 'curie_point_colon', { dimension: 'Temperature', canonicalUnit: 'K', tier: 'Pro' }),
  spec('neel_point', 'neel_point', 'Numeric', 'Electromagnetic', 'neel_point_colon', { dimension: 'Temperature', canonicalUnit: 'K', tier: 'Pro' }),
  spec('refractive_index', 'refractive_index', 'Numeric', 'Electromagnetic', 'refractive_index_colon', { dimension: 'Dimensionless', allowsRange: true, tier: 'Pro' }),
  spec('crystal_structure', 'crystal_structure', 'Enum', 'Crystal', 'crystal_structure'),
  spec('lattice_constants', 'lattice_constants', 'Struct', 'Crystal', 'crystal_structure', { dimension: 'Length', canonicalUnit: 'Å' }),
  spec('space_group_name', 'space_group_name', 'Text', 'Crystal', 'space_group_name_colon', { tier: 'Pro' }),
  spec('space_group_number', 'space_group_number', 'Numeric', 'Crystal', 'space_group_number_colon', { tier: 'Pro' }),
  spec('young_modulus', 'young_modulus', 'Numeric', 'Mechanical', 'element_young_modulus', { dimension: 'Pressure', canonicalUnit: 'GPa', allowsRange: true, tier: 'Pro' }),
  spec('bulk_modulus', 'bulk_modulus', 'Numeric', 'Mechanical', 'element_bulk_modulus', { dimension: 'Pressure', canonicalUnit: 'GPa', allowsRange: true, tier: 'Pro' }),
  spec('shear_modulus', 'shear_modulus', 'Numeric', 'Mechanical', 'element_shear_modulus', { dimension: 'Pressure', canonicalUnit: 'GPa', allowsRange: true, tier: 'Pro' }),
  spec('poisson_ratio', 'poisson_ratio', 'Numeric', 'Mechanical', 'element_poisson_ratio', { dimension: 'Dimensionless', allowsRange: true, deepLink: 'Poisson', tier: 'Pro' }),
  spec('mohs_hardness', 'mohs_hardness', 'Numeric', 'Mechanical', 'mohs_hardness_colon', { dimension: 'Dimensionless', allowsRange: true, tier: 'Pro' }),
  spec('vickers_hardness', 'vickers_hardness', 'Numeric', 'Mechanical', 'vickers_hardness_colon', { dimension: 'Pressure', canonicalUnit: 'MPa', allowsRange: true, tier: 'Pro' }),
  spec('brinell_hardness', 'brinell_hardness', 'Numeric', 'Mechanical', 'brinell_hardness_colon', { dimension: 'Pressure', canonicalUnit: 'MPa', allowsRange: true, tier: 'Pro' }),
  spec('speed_of_sound_solid', 'speed_of_sound_solid', 'Numeric', 'Mechanical', 'element_speed_sound', { dimension: 'Velocity', canonicalUnit: 'm/s', allowsRange: true, tier: 'Pro' }),
  spec('speed_of_sound_liquid', 'speed_of_sound_liquid', 'Numeric', 'Mechanical', 'element_speed_sound', { dimension: 'Velocity', canonicalUnit: 'm/s', allowsRange: true, tier: 'Pro' }),
  spec('speed_of_sound_gas', 'speed_of_sound_gas', 'Numeric', 'Mechanical', 'element_speed_sound', { dimension: 'Velocity', canonicalUnit: 'm/s', allowsRange: true, tier: 'Pro' }),
  spec('radioactive', 'radioactive', 'Enum', 'Nuclear', 'radioactive_colon'),
  spec('neutron_cross_section', 'neutron_cross_sectional', 'Numeric', 'Nuclear', 'neutron_cross_sectional_colon', { dimension: 'Area', canonicalUnit: 'b', deepLink: 'Nuclide' }),
  spec('common_neutrons', 'element_neutron_common', 'Numeric', 'Nuclear', 'isotopes_colon', { deepLink: 'Nuclide', sentenceLabelKey: 'ai_label_neutrons' }),
  abundance('abundance_earth_crust', 'earth_crust', 'abundance_earth_crust', 'ai_field_abundance_earth_crust'),
  abundance('abundance_earth_soils', 'earth_soils', 'abundance_earth_soils', 'ai_field_abundance_earth_soils'),
  abundance('abundance_urban_soils', 'urban_soils', 'abundance_urban_soil', 'ai_field_abundance_urban_soils'),
  abundance('abundance_sea_water', 'sea_water', 'abundance_sea_water', 'ai_field_abundance_sea_water', { canonicalUnit: UNIT_UG_PER_L, unitLabelKey: 'ai_unit_ug_per_l' }),
  abundance('abundance_crustal_rocks', 'crustal_rocks', 'abundance_crustal_rocks', 'ai_field_abundance_crustal_rocks'),
  abundance('abundance_sun', 'sun', 'abundance_sun', 'ai_field_abundance_sun', { dimension: 'Dimensionless', canonicalUnit: UNIT_ATOMS_PER_SI, unitLabelKey: 'ai_unit_atoms_per_si' }),
  abundance('abundance_solar_system', 'solar_system', 'abundance_solar_system', 'ai_field_abundance_solar_system', { dimension: 'Dimensionless', canonicalUnit: UNIT_ATOMS_PER_SI, unitLabelKey: 'ai_unit_atoms_per_si' }),
  abundance('abundance_meteorites', 'meteorites', 'abundance_meteorites', 'ai_field_abundance_meteorites'),
  abundance('abundance_human_body', 'human_body', 'abundance_human_body', 'ai_field_abundance_human_body'),
  spec('nfpa_health', 'health', 'Numeric', 'Safety', 'ai_field_nfpa_health', { tier: 'Pro' }),
  spec('nfpa_flammability', 'flammability', 'Numeric', 'Safety', 'ai_field_nfpa_flammability', { tier: 'Pro' }),
  spec('nfpa_instability', 'instability', 'Numeric', 'Safety', 'ai_field_nfpa_instability', { tier: 'Pro' }),
  spec('nfpa_special', 'special', 'Text', 'Safety', 'ai_field_nfpa_special', { tier: 'Pro' }),
  spec('cas_number', 'cas_number', 'Id', 'Ids', 'cas_number_colon'),
  spec('eg_number', 'eg_number', 'Id', 'Ids', 'eg_number_colon'),
];
export const FIELD_BY_ID = new Map(FIELDS.map((s) => [s.id, s]));
export const FIELD_BY_JSON_KEY = new Map(FIELDS.flatMap((s) => s.jsonKeys.map((k) => [k, s])));
export const NUMERIC_FIELDS = FIELDS.filter((s) => s.kind === 'Numeric');
export const fieldsInCategory = (c) => FIELDS.filter((s) => s.category === c);
Entitlements.registry = FIELD_BY_ID;

// ---------- ValueParser ----------
const NULL_TOKENS = new Set(['', '---', '--', 'n/a', 'none', 'null', '?', '???', 'unknown']);
const APPROX = ['~', '≈', '<', '>', '≲', '≳'];
const BRACKET_NOTE = jre('\\[([^\\[\\]]*)]');
const FORM_PREFIX = jre('^([A-Za-z][A-Za-z0-9]{0,7})\\s*:\\s*');
const MOLECULE_INFIX = jre('\\((?:Cl|F|H|I|N|O|Br)\\d\\)\\s*');
const GLUED_UNCERTAINTY = jre('(\\d)\\((\\d+)\\)');
const SCIENTIFIC = jre('^([+-]?\\d+(?:[.,]\\d+)?)\\s*[×xX*]\\s*10\\s*\\^?\\s*([+\\-−–]?\\d+)');
const BARE_POWER = jre('^10\\s*\\^\\s*([+\\-−–]?\\d+)');
const RANGE = jre('^(\\d+(?:\\.\\d+)?)\\s*[-–—]\\s*(\\d+(?:\\.\\d+)?)');
const LEADING_NUMBER = jre('^([+\\-−]?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|[+\\-−]?\\d*\\.?\\d+)');

export function isNullToken(value) {
  const t = String(value).trim();
  if (NULL_TOKENS.has(t.toLowerCase())) return true;
  if (t.startsWith('---')) {
    const rest = t.slice(3).trim();
    return rest.length === 0 || rest[0] === '(' || isLetter(rest[0]);
  }
  return false;
}

export function normaliseUnit(raw) {
  let u = raw.trim().normalize('NFKC').trim();
  if (!u) return null;
  if (u.startsWith('(') && u.endsWith(')') && count(u, '(') === count(u, ')')) u = u.slice(1, -1).trim();
  u = u.replace(/[ \t\n\x0B\f\r]+/g, ' ').replaceAll('^3', '³').replaceAll('^2', '²').replaceAll('^-1', '⁻¹');
  return u.length ? u : null;
}
const count = (s, c) => [...s].filter((x) => x === c).length;
const unitFrom = (rem, spec) => {
  const u = normaliseUnit(rem);
  return u ? { unit: u, authored: true } : { unit: spec.canonicalUnit, authored: false };
};
const normaliseSign = (raw) => raw.replace(/[−–—]/g, '-').replaceAll('+', '');
export function parseDouble(s) {
  const t = String(s).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
  return Number(t);
}
const parseInt10 = (s) => (/^[+-]?\d+$/.test(s.trim()) ? Number(s.trim()) : null);
function pow10(e) {
  let r = 1;
  for (let i = 0; i < Math.abs(e); i++) r *= 10;
  return e < 0 ? 1 / r : r;
}
const join = (a, b) => (!a ? (!b ? null : b) : !b ? a : a + '; ' + b);

export function parseValue(raw, spec) {
  if (raw === null || raw === undefined) return FV.missing;
  if (typeof raw === 'number' && Number.isInteger(raw)) return FV.num(quantity(raw, { unit: spec.canonicalUnit, display: String(raw) }));
  if (typeof raw === 'object') {
    const parts = {};
    for (const [k, v] of Object.entries(raw)) {
      const p = parseValue(v, asScalar(spec));
      if (p.kind === 'num') parts[k] = p.quantity;
    }
    return Object.keys(parts).length === 0 ? FV.missing : FV.struct(parts);
  }
  const original = String(raw);
  let s = original.trim();
  if (isNullToken(s)) return FV.missing;
  let extraNote = null;
  if (s.includes('\n')) {
    const lines = s.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) extraNote = lines.slice(1).join('; ');
    if (!lines.length) return FV.missing;
    s = lines[0];
  }
  let note = null;
  const bracket = BRACKET_NOTE.exec(s);
  if (bracket) {
    const inner = bracket[1].trim();
    note = inner.length === 0 ? null : inner;
    s = replaceAll(BRACKET_NOTE, s, ' ').trim();
  }
  const form = FORM_PREFIX.exec(s);
  if (form) {
    const candidate = form[1];
    const rest = s.slice(form[0].length).trimStart();
    if (rest.length > 0 && (/^\p{Nd}/u.test(rest) || APPROX.includes(rest[0]) || rest[0] === '-')) {
      note = note == null ? candidate : candidate + ', ' + note;
      s = rest;
    }
  }
  s = replaceAll(MOLECULE_INFIX, s, '').trim();
  if (isNullToken(s)) return FV.missing;
  if (spec.kind === 'Enum') {
    const c = canonicalise(spec, original.trim());
    return c == null ? FV.missing : FV.enumOf(c, original.trim());
  }
  if (s.toLowerCase() === 'trace') return FV.trace;
  if (spec.kind === 'Text' || spec.kind === 'Id' || spec.kind === 'Link') return FV.text(original.trim());
  s = replaceAll(GLUED_UNCERTAINTY, s, (m) => m[1]);
  let approximate = false;
  while (s.length > 0 && APPROX.includes(s[0])) {
    approximate = true;
    s = s.slice(1).trimStart();
  }
  note = join(note, extraNote);
  const display = original.trim();
  const sci = SCIENTIFIC.exec(s);
  if (sci) {
    const mantissa = parseDouble(sci[1].replace(',', '.'));
    const exponent = parseInt10(normaliseSign(sci[2]));
    if (mantissa != null && exponent != null) {
      const u = unitFrom(s.slice(sci[0].length), spec);
      return FV.num(quantity(mantissa * pow10(exponent), { unit: u.unit, display, approximate, note, unitAuthored: u.authored }));
    }
  }
  const bare = BARE_POWER.exec(s);
  if (bare) {
    const exponent = parseInt10(normaliseSign(bare[1]));
    if (exponent != null) {
      const u = unitFrom(s.slice(bare[0].length), spec);
      return FV.num(quantity(pow10(exponent), { unit: u.unit, display, approximate, note, unitAuthored: u.authored }));
    }
  }
  if (spec.allowsRange) {
    const r = RANGE.exec(s);
    if (r) {
      const lo = parseDouble(r[1]);
      const hi = parseDouble(r[2]);
      if (lo != null && hi != null) {
        const u = unitFrom(s.slice(r[0].length), spec);
        return FV.num(quantity(lo, { high: hi, unit: u.unit, display, approximate, note, unitAuthored: u.authored }));
      }
    }
  }
  const lead = LEADING_NUMBER.exec(s);
  if (lead) {
    const n = parseDouble(normaliseSign(lead[1]).replaceAll(',', ''));
    if (n != null) {
      const rem = s.slice(lead[0].length);
      const u = rem.trimStart().startsWith('%') ? { unit: '%', authored: true } : unitFrom(rem, spec);
      return FV.num(quantity(n, { unit: u.unit, display, approximate, note, unitAuthored: u.authored }));
    }
  }
  return FV.text(original.trim());
}

// ---------- SeriesCanon ----------
export const SERIES_LABEL_KEY = {
  AlkaliMetal: 'ai_series_alkali_metal_label',
  AlkalineEarthMetal: 'ai_series_alkaline_earth_label',
  TransitionMetal: 'ai_series_transition_metal_label',
  PostTransitionMetal: 'ai_series_transition_metal_label',
  Metalloid: 'ai_series_metalloid_label',
  ReactiveNonmetal: 'ai_series_nonmetal_label',
  OtherNonmetal: 'ai_series_nonmetal_label',
  NobleGas: 'ai_series_noble_gas_label',
  Halogen: 'ai_series_halogen_label',
  Lanthanoid: 'ai_series_lanthanide_label',
  Actinide: 'ai_series_actinide_label',
  Unknown: 'ai_series_nonmetal_label',
};
export const SERIES_IDS = ['AlkaliMetal', 'AlkalineEarthMetal', 'TransitionMetal', 'PostTransitionMetal', 'Metalloid', 'ReactiveNonmetal', 'OtherNonmetal', 'NobleGas', 'Halogen', 'Lanthanoid', 'Actinide', 'Unknown'];

const canonNorm = (raw) => [...raw.toLowerCase().normalize('NFD')].filter(isLetterOrDigit).join('');
export const SeriesCanon = {
  series(raw) {
    if (raw == null) return 'Unknown';
    const k = canonNorm(raw);
    if (!k) return 'Unknown';
    if (k.includes('alkalineearth') || k.includes('alkaliearth')) return 'AlkalineEarthMetal';
    if (k.includes('alkali')) return 'AlkaliMetal';
    if (k.includes('posttransition')) return 'PostTransitionMetal';
    if (k.includes('transition')) return 'TransitionMetal';
    if (k.includes('metalloid') || k.includes('semimetal')) return 'Metalloid';
    if (k.includes('noblegas') || k.includes('inertgas')) return 'NobleGas';
    if (k.includes('halogen')) return 'Halogen';
    if (k.startsWith('lanthan')) return 'Lanthanoid';
    if (k.startsWith('actin')) return 'Actinide';
    if (k.includes('reactivenonmetal')) return 'ReactiveNonmetal';
    if (k.includes('othernonmetal')) return 'OtherNonmetal';
    if (k.includes('nonmetal')) return 'OtherNonmetal';
    return 'Unknown';
  },
  block(raw) {
    if (raw == null) return 'Unknown';
    const k = canonNorm(raw);
    if (k.startsWith('s')) return 'S';
    if (k.startsWith('p')) return 'P';
    if (k.startsWith('d')) return 'D';
    if (k.startsWith('f')) return 'F';
    return 'Unknown';
  },
  phase(raw) {
    if (raw == null) return null;
    const k = canonNorm(raw);
    return k === 'solid' || k === 'liquid' || k === 'gas' ? k : null;
  },
  radioactive: (raw) => raw != null && canonNorm(raw).startsWith('y'),
};

// ---------- IsotopeParser ----------
const YEAR = 3.15576e7;
const UNIT_SECONDS = orderBy([
  ['nanoseconds', 1e-9], ['nanosecond', 1e-9], ['microseconds', 1e-6], ['microsecond', 1e-6],
  ['milliseconds', 1e-3], ['millisecond', 1e-3], ['million years', YEAR * 1e6], ['million y', YEAR * 1e6],
  ['billion years', YEAR * 1e9], ['seconds', 1], ['second', 1], ['minutes', 60], ['minute', 60],
  ['hours', 3600], ['hour', 3600], ['days', 86400], ['day', 86400], ['years', YEAR], ['year', YEAR],
  ['ps', 1e-12], ['ns', 1e-9], ['μs', 1e-6], ['µs', 1e-6], ['us', 1e-6], ['ms', 1e-3], ['min', 60], ['hr', 3600],
  ['s', 1], ['h', 3600], ['d', 86400], ['y', YEAR], ['a', YEAR], ['m', 60],
], desc((p) => p[0].length));
const ISO_SCIENTIFIC = jre('([\\d.]+)\\s*[×xX*]\\s*10\\s*\\^?\\s*([+\\-−–]?\\d+)');
const ISO_LEADING = jre('^\\s*([\\d.]+)');
const DIGITS_SEPS = jre('[\\d.,]', 'g');

export const isStableHalfLife = (h) => {
  const l = h.trim().toLowerCase();
  return l.startsWith('stable') || l.startsWith('observationally stable');
};
export function halfLifeSeconds(raw) {
  let s = raw.trim();
  if (!s || isNullToken(s) || isStableHalfLife(s)) return null;
  s = s.replace(/minu-Tes/gi, 'minutes');
  s = replaceAll(GLUED_UNCERTAINTY, s, (m) => m[1]);
  s = s.replace(/[−–]/g, '-');
  s = trimChars(s, ['~', '≈', '<', '>', ' '], true, false);
  let magnitude, remainder;
  const sci = ISO_SCIENTIFIC.exec(s);
  if (sci) {
    const mantissa = parseDouble(sci[1]);
    if (mantissa == null) return null;
    const e = parseInt10(sci[2].replaceAll('+', ''));
    if (e == null) return null;
    magnitude = mantissa * Math.pow(10, e);
    remainder = s.slice(sci.index + sci[0].length);
  } else {
    const m = ISO_LEADING.exec(s);
    if (!m) return null;
    const v = parseDouble(m[1]);
    if (v == null) return null;
    magnitude = v;
    remainder = s.slice(m.index + m[0].length);
  }
  const f = unitFactor(remainder);
  return f != null ? magnitude * f : null;
}
function unitFactor(rem) {
  let c = rem.toLowerCase().replaceAll('(', ' ').replaceAll(')', ' ').replaceAll('^', ' ');
  c = replaceAll(DIGITS_SEPS, c, ' ').trim();
  if (!c) return null;
  for (const [t, sec] of UNIT_SECONDS) if (c === t || c.startsWith(t + ' ')) return sec;
  const sp = c.indexOf(' ');
  const first = sp < 0 ? c : c.slice(0, sp);
  for (const [t, sec] of UNIT_SECONDS) if (t === first) return sec;
  return null;
}
const rowStr = (row, k) => (k in row && row[k] != null ? String(row[k]).trim() : null);
function intOf(row, k) {
  const s = rowStr(row, k);
  if (s == null || isNullToken(s)) return null;
  const digits = [...s].filter(isAsciiDigit).join('');
  return digits.length ? parseInt(digits, 10) : null;
}
function roundedMass(row, k) {
  const s = rowStr(row, k);
  if (s == null || isNullToken(s)) return null;
  const m = parseDouble(s);
  return m != null && m > 0 ? roundAway(m) : null;
}
export function parseIsotopes(row) {
  const out = [];
  for (let slot = 1; slot <= 42; slot++) {
    const name = rowStr(row, `iso_${slot}`);
    if (!name || isNullToken(name)) continue;
    const half = rowStr(row, `iso_half_${slot}`) ?? '';
    const decay = rowStr(row, `decay_type_${slot}`);
    out.push({
      name,
      massNumber: intOf(row, `iso_A_${slot}`) ?? roundedMass(row, `iso_mass_${slot}`),
      decayType: decay != null && !isNullToken(decay) ? decay : null,
      halfLifeSeconds: halfLifeSeconds(half),
      halfLifeDisplay: half,
      stable: isStableHalfLife(half),
      protons: intOf(row, `iso_Z_${slot}`),
      neutrons: intOf(row, `iso_N_${slot}`),
      nucleons: intOf(row, `iso_A_${slot}`),
    });
  }
  return out;
}

// ---------- UnitConverter ----------
const ALIASES = {
  k: 'K', kelvin: 'K', kelvins: 'K', c: '°C', '°c': '°C', celsius: '°C', centigrade: '°C', degc: '°C',
  f: '°F', '°f': '°F', fahrenheit: '°F', degf: '°F', 'g/cm3': 'g/cm³', 'g/cm^3': 'g/cm³', 'g/cm³': 'g/cm³',
  'kg/m3': 'kg/m³', 'kg/m^3': 'kg/m³', 'kg/m³': 'kg/m³', u: 'u', amu: 'u', da: 'u', dalton: 'u',
  pm: 'pm', picometer: 'pm', picometre: 'pm', nm: 'nm', angstrom: 'Å', å: 'Å', a: 'Å',
  ev: 'eV', 'kj/mol': 'kJ/mol', 'j/mol': 'J/mol', gpa: 'GPa', mpa: 'MPa', pa: 'Pa', kpa: 'kPa',
  atm: 'atm', atmosphere: 'atm', atmospheres: 'atm', bar: 'bar', mmhg: 'mmHg', torr: 'Torr',
  'm/s': 'm/s', 'km/h': 'km/h', nωm: 'nΩm', nohmm: 'nΩm', μωm: 'µΩm', µωm: 'µΩm', ωm: 'Ωm',
  'cm3/mol': 'cm³/mol', 'cm^3/mol': 'cm³/mol', 'cm³/mol': 'cm³/mol', 'mg/kg': 'mg/kg', ppm: 'mg/kg', '%': '%',
  'μg/l': 'µg/l', 'ug/l': 'µg/l', b: 'b', barn: 'b', barns: 'b',
  'w/(m·k)': 'W/(m·K)', 'w/(m*k)': 'W/(m·K)', 'w/mk': 'W/(m·K)', 'j/(g·k)': 'J/(g·K)', 'j/(g*k)': 'J/(g·K)',
  'j/(mol·k)': 'J/(mol·K)', 'j/(mol*k)': 'J/(mol·K)',
  s: 's', sec: 's', second: 's', seconds: 's', sekund: 's', sekunder: 's', sekunde: 's', sekunden: 's', segundo: 's',
  segundos: 's', seconde: 's', secondes: 's', secondi: 's', ms: 'ms', millisecond: 'ms', milliseconds: 'ms',
  us: 'µs', microsecond: 'µs', microseconds: 'µs', ns: 'ns', nanosecond: 'ns', nanoseconds: 'ns',
  min: 'min', minute: 'min', minutes: 'min', minuter: 'min', minuten: 'min', minuto: 'min', minutos: 'min', minuti: 'min',
  h: 'h', hr: 'h', hrs: 'h', hour: 'h', hours: 'h', timme: 'h', timmar: 'h', stunde: 'h', stunden: 'h',
  hora: 'h', horas: 'h', heure: 'h', heures: 'h', ora: 'h', ore: 'h',
  d: 'd', day: 'd', days: 'd', dag: 'd', dagar: 'd', tag: 'd', tage: 'd', dia: 'd', dias: 'd', jour: 'd',
  jours: 'd', giorno: 'd', giorni: 'd',
  yr: 'yr', yrs: 'yr', year: 'yr', years: 'yr', ar: 'yr', år: 'yr', jahr: 'yr', jahre: 'yr', jahren: 'yr',
  ano: 'yr', anos: 'yr', año: 'yr', años: 'yr', ans: 'yr', annee: 'yr', annees: 'yr', anno: 'yr', anni: 'yr', taon: 'yr',
  kyr: 'kyr', myr: 'Myr', gyr: 'Gyr',
  l: 'L', litre: 'L', litres: 'L', liter: 'L', liters: 'L', ml: 'mL', millilitre: 'mL', millilitres: 'mL',
  milliliter: 'mL', milliliters: 'mL', cc: 'cm³', ul: 'µL', microlitre: 'µL', microliter: 'µL',
  dm3: 'dm³', 'dm^3': 'dm³', 'dm³': 'dm³', cm3: 'cm³', 'cm^3': 'cm³', 'cm³': 'cm³', m3: 'm³', 'm^3': 'm³', 'm³': 'm³',
  mole: 'mol', moles: 'mol', moli: 'mol', mols: 'mol', mmol: 'mmol', millimole: 'mmol', millimoles: 'mmol',
  umol: 'µmol', micromole: 'µmol', micromoles: 'µmol', molar: 'M', 'mol/l': 'M', 'mol/liter': 'M', 'mol/litre': 'M',
  'moles per litre': 'M', 'moles per liter': 'M', 'mol/dm3': 'mol/dm³', 'mol/m3': 'mol/m³', millimolar: 'mM', micromolar: 'µM',
};
const CASE_SENSITIVE = { M: 'M', mM: 'mM', µM: 'µM', μM: 'µM', m: 'm', L: 'L' };
const FACTORS = {
  pm: ['Length', 1e-12], Å: ['Length', 1e-10], nm: ['Length', 1e-9], m: ['Length', 1],
  'g/cm³': ['Density', 1000], 'kg/m³': ['Density', 1], u: ['Mass', 1], eV: ['Energy', 1],
  'kJ/mol': ['EnergyPerMol', 1], 'J/mol': ['EnergyPerMol', 0.001],
  Pa: ['Pressure', 1], kPa: ['Pressure', 1e3], MPa: ['Pressure', 1e6], GPa: ['Pressure', 1e9], atm: ['Pressure', 101325],
  bar: ['Pressure', 1e5], mmHg: ['Pressure', 133.322387415], Torr: ['Pressure', 101325 / 760],
  'm/s': ['Velocity', 1], 'km/h': ['Velocity', 1 / 3.6], nΩm: ['Resistivity', 1e-9], µΩm: ['Resistivity', 1e-6], Ωm: ['Resistivity', 1],
  'cm³/mol': ['VolumePerMol', 1], 'mg/kg': ['Concentration', 1], '%': ['Concentration', 10000], b: ['Area', 1],
  'W/(m·K)': ['Conductivity', 1], 'J/(g·K)': ['HeatCapacity', 1], 'J/(mol·K)': ['HeatCapacity', 1],
  s: ['Time', 1], ms: ['Time', 1e-3], µs: ['Time', 1e-6], ns: ['Time', 1e-9], min: ['Time', 60], h: ['Time', 3600], d: ['Time', 86400],
  yr: ['Time', 3.15576e7], kyr: ['Time', 3.15576e10], Myr: ['Time', 3.15576e13], Gyr: ['Time', 3.15576e16],
  L: ['Volume', 1], mL: ['Volume', 1e-3], µL: ['Volume', 1e-6], 'dm³': ['Volume', 1], 'cm³': ['Volume', 1e-3], 'm³': ['Volume', 1000],
  mol: ['Amount', 1], mmol: ['Amount', 1e-3], µmol: ['Amount', 1e-6],
  M: ['Molarity', 1], 'mol/dm³': ['Molarity', 1], mM: ['Molarity', 1e-3], µM: ['Molarity', 1e-6], 'mol/m³': ['Molarity', 1e-3],
};
const BRIDGES = { 'Energy>EnergyPerMol': 96.48533212, 'EnergyPerMol>Energy': 1 / 96.48533212 };
const TEMPS = new Set(['K', '°C', '°F']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const UnitConverter = {
  canonical(raw) {
    if (raw == null) return null;
    const t = trimChars(raw.normalize('NFKC').trim(), ['(', ')']).trim();
    if (!t) return null;
    if (own(CASE_SENSITIVE, t)) return CASE_SENSITIVE[t];
    const lower = t.toLowerCase();
    if (own(ALIASES, lower)) return ALIASES[lower];
    return t;
  },
  knownUnit(token) {
    const c = UnitConverter.canonical(token);
    if (c == null) return null;
    return TEMPS.has(c) || own(FACTORS, c) ? c : null;
  },
  dimensionOf(unit) {
    const c = UnitConverter.canonical(unit);
    if (c == null) return null;
    if (TEMPS.has(c)) return 'Temperature';
    return own(FACTORS, c) ? FACTORS[c][0] : null;
  },
  convert(value, from, to) {
    const f = UnitConverter.canonical(from);
    const t = UnitConverter.canonical(to);
    if (f == null || t == null) return null;
    if (f === t) return value;
    if (TEMPS.has(f) && TEMPS.has(t)) return UnitConverter.convertTemperature(value, f, t);
    if (!own(FACTORS, f) || !own(FACTORS, t)) return null;
    if (FACTORS[f][0] !== FACTORS[t][0]) return null;
    return (value * FACTORS[f][1]) / FACTORS[t][1];
  },
  convertAcrossBridges(value, from, to) {
    const direct = UnitConverter.convert(value, from, to);
    if (direct != null) return direct;
    const f = UnitConverter.canonical(from);
    const t = UnitConverter.canonical(to);
    if (f == null || t == null) return null;
    const fd = UnitConverter.dimensionOf(f);
    const td = UnitConverter.dimensionOf(t);
    if (fd == null || td == null) return null;
    const bridge = BRIDGES[`${fd}>${td}`];
    if (bridge == null || !own(FACTORS, f) || !own(FACTORS, t)) return null;
    return (value * FACTORS[f][1] * bridge) / FACTORS[t][1];
  },
  convertible(from, to) {
    const fd = UnitConverter.dimensionOf(from);
    const td = UnitConverter.dimensionOf(to);
    if (fd == null || td == null) return false;
    return fd === td || BRIDGES[`${fd}>${td}`] != null;
  },
  isBridged(from, to) {
    const fd = UnitConverter.dimensionOf(from);
    const td = UnitConverter.dimensionOf(to);
    if (fd == null || td == null) return false;
    return fd !== td && BRIDGES[`${fd}>${td}`] != null;
  },
  convertTemperature(value, from, to) {
    const k = from === 'K' ? value : from === '°C' ? value + 273.15 : from === '°F' ? ((value - 32) * 5) / 9 + 273.15 : null;
    if (k == null) return null;
    return to === 'K' ? k : to === '°C' ? k - 273.15 : to === '°F' ? ((k - 273.15) * 9) / 5 + 32 : null;
  },
  /** Convert(Quantity, to). */
  convertQuantity(q, to) {
    const value = UnitConverter.convert(q.value, q.unit, to);
    if (value == null) return null;
    const high = q.high != null ? UnitConverter.convert(q.high, q.unit, to) : null;
    const target = UnitConverter.canonical(to);
    return { ...q, value, high, unit: target, display: UnitConverter.formatValue(value) + (target == null ? '' : ' ' + target), unitAuthored: target != null };
  },
  formatValue(value) {
    const r = roundAway(value * 100) / 100;
    return r === Math.floor(r) && Math.abs(r) < 1e15 ? String(Math.trunc(r)) : numberText(r);
  },
};

// ---------- KnowledgeStore ----------
export class LocalizedView {
  constructor(language, elements, datasetTitles = null) {
    this.language = language;
    this.elements = elements; // Map key → { name, description, seriesName, appearance, phase, electricalType, magneticType }
    this.datasetTitles = datasetTitles ?? new Map();
  }
  name(key) {
    return this.elements.get(key)?.name ?? null;
  }
  tableNames(dataset) {
    return this.datasetTitles.get('dataset/' + dataset) ?? [];
  }
  datasetTitlesOf(row) {
    const t = this.datasetTitles.get(row.key);
    if (t) return t;
    if (row.dataset === 'ion' || row.dataset === 'electrode') {
      const n = this.name(row.title.toLowerCase());
      if (n && n.trim() && n !== row.title) return [n];
    }
    return [];
  }
  text(key, fieldId) {
    const e = this.elements.get(key);
    if (!e) return null;
    const v = { name: e.name, description: e.description, series: e.seriesName, appearance: e.appearance, phase: e.phase, electrical_type: e.electricalType, magnetic_type: e.magneticType }[fieldId] ?? null;
    return v != null && v.trim().length > 0 && !isNullToken(v) ? v : null;
  }
}

/** The seven display fields of one language's element table. */
export function buildOverlay(language, rows, titles) {
  const map = new Map();
  const tx = (r, k) => (r[k] == null ? '' : String(r[k]));
  for (const [key, r] of Object.entries(rows)) {
    map.set(key, {
      name: tx(r, 'element'), description: tx(r, 'description'), seriesName: tx(r, 'element_group'),
      appearance: tx(r, 'element_appearance'), phase: tx(r, 'element_phase'),
      electricalType: tx(r, 'electrical_type'), magneticType: tx(r, 'magnetic_type'),
    });
  }
  return new LocalizedView(language, map, titles);
}

export class KnowledgeStore {
  constructor(elements, coverage) {
    this.elements = elements;
    this.byKey = new Map(elements.map((r) => [r.key.toLowerCase(), r]));
    this.bySymbolMap = new Map();
    for (const r of elements) if (r.symbol) this.bySymbolMap.set(r.symbol.toLowerCase(), r);
    this.byAtomicNumber = new Map(elements.map((r) => [r.atomicNumber, r]));
    this.coverage = coverage;
  }
  get size() {
    return this.elements.length;
  }
  element(key) {
    return key != null ? this.byKey.get(key.toLowerCase()) ?? null : null;
  }
  bySymbol(symbol) {
    return symbol != null ? this.bySymbolMap.get(symbol.toLowerCase()) ?? null : null;
  }
  byNumber(z) {
    return z != null ? this.byAtomicNumber.get(z) ?? null : null;
  }
  inSeries(series) {
    return this.elements.filter((e) => e.series === series);
  }
  coverageOf(fieldId) {
    return this.coverage.get(fieldId) ?? 0;
  }
  quantityIn(record, fieldId, targetUnit) {
    const spec = FIELD_BY_ID.get(fieldId);
    if (!spec) return null;
    if (targetUnit != null && spec.jsonKeys.length > 1) {
      const wanted = UnitConverter.canonical(targetUnit);
      const stored = asQuantity(record.values.get(`${fieldId}@${wanted}`));
      if (stored) return stored;
    }
    const main = recQuantity(record, fieldId);
    if (!main) return null;
    if (targetUnit == null) return main;
    return UnitConverter.convertQuantity(main, targetUnit) ?? main;
  }

  /** KnowledgeStore.Build over the English element table ({ key: row }). */
  static build(rows) {
    const records = [];
    const coverage = new Map();
    const bump = (id) => coverage.set(id, (coverage.get(id) ?? 0) + 1);
    for (const [key, row] of Object.entries(rows)) {
      const values = new Map();
      const raw = (k) => (k in row ? row[k] : null);
      for (const s of FIELDS) {
        if (s.ordinalRange) {
          for (let slot = s.ordinalRange[0]; slot <= s.ordinalRange[1]; slot++) {
            const p = parseValue(raw(jsonKeyForOrdinal(s, slot)), s);
            if (!isMissing(p)) values.set(`${s.id}#${slot}`, p);
          }
          if (values.has(`${s.id}#1`)) values.set(s.id, values.get(`${s.id}#1`));
        } else if (s.jsonKeys.length > 1) {
          let primary = FV.missing;
          let fallback = FV.missing;
          for (const jk of s.jsonKeys) {
            const p = parseValue(raw(jk), s);
            if (isMissing(p)) continue;
            const unit = UnitConverter.canonical(asQuantity(p)?.unit ?? null);
            if (unit != null) values.set(`${s.id}@${unit}`, p);
            if (unit === s.canonicalUnit) primary = p;
            if (isMissing(fallback)) fallback = p;
          }
          if (isMissing(primary) && !isMissing(fallback)) {
            const q = asQuantity(fallback);
            const converted = q && s.canonicalUnit != null ? UnitConverter.convertQuantity(q, s.canonicalUnit) : null;
            primary = converted ? FV.num(converted) : fallback;
          }
          if (!isMissing(primary)) values.set(s.id, primary);
        } else {
          const p = parseValue(raw(s.jsonKeys[0]), s);
          if (!isMissing(p)) values.set(s.id, p);
        }
        if (values.has(s.id)) bump(s.id);
      }
      const z = Math.trunc(asQuantity(values.get('atomic_number'))?.value ?? 0);
      const numQ = (v) => quantity(v, { display: String(v) });
      const period = periodOf(z);
      if (period > 0) {
        values.set('period', FV.num(numQ(period)));
        bump('period');
      }
      const group = groupOf(z);
      if (group != null) {
        values.set('group_number', FV.num(numQ(group)));
        bump('group_number');
      }
      const valence = valenceElectrons(z);
      if (valence != null) {
        values.set('valence_electrons', FV.num(numQ(valence)));
        bump('valence_electrons');
      }
      const syn = isSynthetic(z);
      values.set('synthetic', FV.enumOf(syn ? 'YES' : 'NO', syn ? 'Synthetic' : 'Naturally occurring'));
      bump('synthetic');
      const intV = (id) => {
        const q = asQuantity(values.get(id));
        return q ? Math.trunc(q.value) : null;
      };
      const special = values.get('nfpa_special');
      const nfpa = { health: intV('nfpa_health'), flammability: intV('nfpa_flammability'), instability: intV('nfpa_instability'), special: special?.kind === 'text' ? special.raw : null };
      const txt = (k) => (row[k] == null ? null : String(row[k]));
      const sym = values.get('symbol');
      records.push({
        key,
        symbol: sym?.kind === 'text' ? sym.raw : '',
        atomicNumber: z,
        period: periodOf(z),
        groupNumber: groupOf(z),
        series: SeriesCanon.series(txt('element_group')),
        block: SeriesCanon.block(txt('element_block')),
        phase: SeriesCanon.phase(txt('element_phase')),
        radioactive: SeriesCanon.radioactive(txt('radioactive')),
        values,
        isotopes: parseIsotopes(row),
        nfpa: nfpa.health == null && nfpa.flammability == null && nfpa.instability == null && nfpa.special == null ? null : nfpa,
        get synthetic() {
          return isSynthetic(this.atomicNumber);
        },
        get stableIsotopeCount() {
          return this.isotopes.filter((i) => i.stable).length;
        },
      });
    }
    records.sort((a, b) => a.atomicNumber - b.atomicNumber);
    return new KnowledgeStore(records, coverage);
  }
}
export const recValue = (r, id) => r.values.get(id) ?? FV.missing;
export const recQuantity = (r, id) => asQuantity(recValue(r, id));

// ---------- Fraction (exact rationals, 64-bit like C# long with checked overflow) ----------
const LMAX = (1n << 63n) - 1n;
const LMIN = -(1n << 63n);
const chk = (x) => {
  if (x > LMAX || x < LMIN) throw new RangeError('overflow');
  return x;
};
const babs = (x) => (x < 0n ? -x : x);
export const bgcd = (a, b) => {
  while (b !== 0n) [a, b] = [b, a % b];
  return babs(a);
};
export class Fraction {
  constructor(num, den) {
    this.num = num;
    this.den = den;
  }
  static of(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) return null;
    if (n === LMIN || d === LMIN) return null;
    if (n === 0n) return Fraction.ZERO;
    const sign = n < 0n !== d < 0n ? -1n : 1n;
    const an = babs(n), ad = babs(d);
    const g = bgcd(an, ad);
    return new Fraction(sign * (an / g), ad / g);
  }
  get isZero() {
    return this.num === 0n;
  }
  add(b) {
    try {
      return Fraction.of(chk(chk(this.num * b.den) + chk(b.num * this.den)), chk(this.den * b.den));
    } catch {
      return null;
    }
  }
  neg() {
    return new Fraction(-this.num, this.den);
  }
  sub(b) {
    return this.add(b.neg());
  }
  mul(b) {
    try {
      return Fraction.of(chk(this.num * b.num), chk(this.den * b.den));
    } catch {
      return null;
    }
  }
  div(b) {
    if (b.isZero) return null;
    try {
      return Fraction.of(chk(this.num * b.den), chk(this.den * b.num));
    } catch {
      return null;
    }
  }
  toString() {
    return this.den === 1n ? String(this.num) : `${this.num}/${this.den}`;
  }
  static lcm(a, b) {
    if (a === 0n || b === 0n) return 0n;
    const g = bgcd(a, b);
    try {
      return chk((babs(a) / g) * babs(b));
    } catch {
      return null;
    }
  }
}
Fraction.ZERO = new Fraction(0n, 1n);
Fraction.ONE = new Fraction(1n, 1n);

// ---------- ChemistryMath ----------
export const AVOGADRO = 6.02214076e23;
export const MOLE_QUANTITY = jre('([\\d.]+)\\s*(?:mol(?:e|es|i|s)?\\b|मोल|مول|摩尔)');
const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
const STATE_ANNOTATION = jre('\\s*\\((?:s|l|g|aq)\\)\\s*$', 'i');
const isDigitU = (c) => /^\p{Nd}$/u.test(c);
const isLowerU = (c) => /^\p{Ll}$/u.test(c);

export const ChemistryMath = {
  stripStateAnnotation: (raw) => replaceAll(STATE_ANNOTATION, raw.trim(), '').trim(),
  parseFormula(raw, atomicMassOf) {
    const formula = normaliseFormula(raw);
    const strict = strictParse(formula, atomicMassOf);
    if (strict) return strict;
    if (![...formula].some(isDigitU)) return null;
    const fixedCase = recapitalise(formula, atomicMassOf);
    return fixedCase == null ? null : strictParse(fixedCase, atomicMassOf);
  },
  elementCounts(raw, isKnownSymbol) {
    const formula = normaliseFormula(ChemistryMath.stripStateAnnotation(raw));
    const counts = countAtomsWithHydrates(formula);
    if (counts && [...counts.keys()].every(isKnownSymbol)) return counts;
    if (![...formula].some(isDigitU)) return null;
    const fixedCase = recapitalise(formula, (s) => (isKnownSymbol(s) ? 1 : null));
    if (fixedCase == null) return null;
    const re = countAtomsWithHydrates(fixedCase);
    return re && [...re.keys()].every(isKnownSymbol) ? re : null;
  },
  neutronsIn: (a, z) => (a - z >= 0 ? a - z : null),
  molesToParticles: (m) => m * AVOGADRO,
  particlesToMoles: (p) => p / AVOGADRO,
  massToMoles: (g, mm) => (mm > 0 ? g / mm : null),
};
function recapitalise(formula, atomicMassOf) {
  if (!formula) return null;
  let sb = '';
  let i = 0;
  while (i < formula.length) {
    const c = formula[i];
    if (isDigitU(c) || c === '(' || c === ')' || c === '·') {
      sb += c;
      i++;
      continue;
    }
    if (!isLetter(c)) return null;
    let two = null;
    if (i + 1 < formula.length && isLetter(formula[i + 1])) {
      const pair = formula.substr(i, 2).toLowerCase();
      two = pair[0].toUpperCase() + pair.slice(1);
    }
    const one = c.toUpperCase();
    if (two != null && atomicMassOf(two) != null) {
      sb += two;
      i += 2;
    } else if (atomicMassOf(one) != null) {
      sb += one;
      i++;
    } else return null;
  }
  return sb;
}
function readNumber(text, from) {
  let i = from;
  while (i < text.length && isAsciiDigit(text[i])) i++;
  if (i === from) return [null, 0];
  return [parseInt(text.slice(from, i), 10), i - from];
}
const merge = (into, s, n) => into.set(s, (into.get(s) ?? 0) + n);
function countAtoms(formula) {
  // A formula may open with a group: (NH4)2SO4, [Co(NH3)6]Cl3.
  if (!formula || !(isUpper(formula[0]) || formula[0] === '(')) return null;
  const counts = new Map();
  const stack = [];
  let current = counts;
  let index = 0;
  let saw = false;
  while (index < formula.length) {
    const c = formula[index];
    if (c === '(') {
      stack.push(current);
      current = new Map();
      index++;
    } else if (c === ')') {
      if (!stack.length) return null;
      index++;
      const [mult, used] = readNumber(formula, index);
      index += used;
      const parent = stack.pop();
      for (const [s, n] of current) merge(parent, s, n * (mult ?? 1));
      current = parent;
    } else if (isUpper(c)) {
      let symbol = c;
      index++;
      if (index < formula.length && isLowerU(formula[index])) symbol += formula[index++];
      const [n, used] = readNumber(formula, index);
      index += used;
      merge(current, symbol, n ?? 1);
      saw = true;
    } else return null;
  }
  if (!saw || stack.length) return null;
  return counts;
}
function strictParse(formula, atomicMassOf) {
  const counts = countAtomsWithHydrates(formula);
  if (!counts) return null;
  let total = 0;
  const masses = new Map();
  for (const [s, n] of counts) {
    const m = atomicMassOf(s);
    if (m == null) return null;
    masses.set(s, m * n);
    total += m * n;
  }
  if (total <= 0) return null;
  const parts = [...counts].map(([s, n]) => ({ symbol: s, count: n, massContribution: masses.get(s), percent: (masses.get(s) / total) * 100 }));
  return { formula, molarMass: total, parts };
}
function normaliseFormula(raw) {
  let sb = '';
  for (const c of raw.trim()) {
    const sub = SUBSCRIPTS.indexOf(c);
    if (sub >= 0) sb += String(sub);
    else if (c === '·' || c === '•' || c === '*') sb += '·';
    // A complex's square brackets group just as round ones do.
    else if (c === '[') sb += '(';
    else if (c === ']') sb += ')';
    else if (isLetterOrDigit(c) || c === '(' || c === ')') sb += c;
  }
  return sb;
}
function countAtomsWithHydrates(formula) {
  const counts = countSegments(formula);
  // More atoms than the apps' integers hold: not a formula anybody means, there or here.
  return counts && [...counts.values()].every((n) => n <= 2147483647) ? counts : null;
}
function countSegments(formula) {
  if (!formula.includes('·')) return countAtoms(formula);
  const total = new Map();
  for (const seg of formula.split('·')) {
    if (!seg) return null;
    const [mult, used] = readNumber(seg, 0);
    const body = seg.slice(used);
    if (!body) return null;
    const counts = countAtoms(body);
    if (!counts) return null;
    for (const [s, n] of counts) merge(total, s, n * (mult ?? 1));
  }
  return total.size === 0 ? null : total;
}

// ---------- EquationBalancer ----------
export const ARROW = jre('(?:<->|-{1,2}>|=>|→|⇌|⇄|⟶|(?<![<>=!])=(?![=>]))');
const PLUS = jre('\\s\\+\\s|\\s\\+|\\+\\s', 'g');
const LEADING_COEFF = jre('^(\\d+)\\s*(?=[A-Za-z(])');
const PROSE = /^\p{Ll}+$/u;
const PUNCT = [',', ';', ':', '?', '!', '.'];
const allDigits = (s) => s.length > 0 && [...s].every(isDigitU);

export const EquationBalancer = {
  MAX_SPECIES: 12,
  MAX_COEFFICIENT: 1000,
  spanOf(raw, isKnownSymbol) {
    const arrow = ARROW.exec(raw);
    if (!arrow) return null;
    const before = matchesOf(/\S+/u, raw.slice(0, arrow.index)).reverse();
    const after = matchesOf(/\S+/u, raw.slice(arrow.index + arrow[0].length)).map((m) => ({ 0: m[0], index: m.index + arrow.index + arrow[0].length }));
    const left = walk(before, isKnownSymbol, true);
    if (!left) return null;
    const right = walk(after, isKnownSymbol, false);
    if (!right) return null;
    return { equation: [...left.tokens].reverse().join(' ') + ' -> ' + right.tokens.join(' '), start: left.edge, end: right.edge };
  },
  parse(raw, isKnownSymbol) {
    const arrow = ARROW.exec(raw);
    if (!arrow) return { kind: 'NoArrow' };
    const left = sideOf(raw.slice(0, arrow.index), isKnownSymbol);
    if (!left) return { kind: 'NotAnEquation' };
    const right = sideOf(raw.slice(arrow.index + arrow[0].length), isKnownSymbol);
    if (!right) return { kind: 'NotAnEquation' };
    if (!left.length || !right.length) return { kind: 'NotAnEquation' };
    if (left.length + right.length > 12) return { kind: 'TooManySpecies' };
    return { kind: 'Sides', reactants: left, products: right };
  },
  parseEquation(raw, isKnownSymbol) {
    const p = EquationBalancer.parse(raw, isKnownSymbol);
    return p.kind === 'Sides' ? { reactants: p.reactants, products: p.products } : null;
  },
  balance(reactants, products) {
    const failed = (reason, detail = null) => ({ kind: 'Failed', reason, detail });
    if (!reactants.length || !products.length) return failed('ParseFailed');
    if (reactants.length + products.length > 12) return failed('TooLarge');
    const species = [...reactants, ...products];
    const symbols = distinct(species.flatMap((s) => [...s.counts.keys()]));
    for (const sym of symbols) {
      if (!reactants.some((s) => s.counts.has(sym)) || !products.some((s) => s.counts.has(sym))) return failed('OneSidedElement', sym);
    }
    const matrix = [];
    for (const sym of symbols) {
      const row = [];
      for (let c = 0; c < species.length; c++) {
        const n = BigInt(species[c].counts.get(sym) ?? 0);
        row.push(Fraction.of(c < reactants.length ? n : -n));
      }
      matrix.push(row);
    }
    const pivots = reduce(matrix);
    if (!pivots) return failed('TooLarge');
    const pivotCols = new Set(pivots.values());
    const free = [...species.keys()].filter((c) => !pivotCols.has(c));
    if (free.length === 0) return failed('NoSolution');
    if (free.length > 1) return failed('Underdetermined');
    const fc = free[0];
    const solution = species.map(() => Fraction.ZERO);
    solution[fc] = Fraction.ONE;
    for (const [row, col] of pivots) solution[col] = matrix[row][fc].neg();
    const ints = toSmallestIntegers(solution);
    if (!ints) return failed('TooLarge');
    if (ints.some((v) => v <= 0n)) return failed('NoSolution');
    if (ints.some((v) => v > 1000n)) return failed('TooLarge');
    const coeffs = ints.map(Number);
    const tally = symbols.map((sym) => {
      let l = 0, r = 0;
      species.forEach((s, i) => {
        const atoms = (s.counts.get(sym) ?? 0) * coeffs[i];
        if (i < reactants.length) l += atoms;
        else r += atoms;
      });
      return { symbol: sym, left: l, right: r };
    });
    if (tally.some((t) => t.left !== t.right)) return failed('NoSolution');
    return {
      kind: 'Balanced',
      reactants: reactants.map((s, i) => ({ coefficient: coeffs[i], formula: s.formula })),
      products: products.map((s, i) => ({ coefficient: coeffs[reactants.length + i], formula: s.formula })),
      tally,
    };
  },
};
function walk(tokens, isKnownSymbol, backwards) {
  const taken = [];
  let edge = -1;
  let expectSpecies = true;
  for (let i = 0; i < tokens.length; i++) {
    const match = tokens[i];
    const token = trimChars(match[0], PUNCT);
    const parts = splitPlus(token);
    if (backwards) parts.reverse();
    let stop = false;
    for (const part of parts) {
      if (expectSpecies && isSpecies(part, isKnownSymbol)) {
        taken.push(part);
        expectSpecies = false;
      } else if (!expectSpecies && backwards && allDigits(part) && taken[taken.length - 1] !== '+') {
        taken[taken.length - 1] = part + taken[taken.length - 1];
      } else if (expectSpecies && !backwards && allDigits(part) && i + 1 < tokens.length && isSpecies(trimChars(tokens[i + 1][0], PUNCT), isKnownSymbol)) {
        taken.push(part);
      } else if (!expectSpecies && part === '+') {
        taken.push(part);
        expectSpecies = true;
      } else {
        stop = true;
        break;
      }
    }
    if (stop) break;
    edge = backwards ? match.index : match.index + match[0].length - 1;
  }
  const joined = [];
  for (const t of taken) {
    if (joined.length && allDigits(joined[joined.length - 1])) joined[joined.length - 1] += t;
    else joined.push(t);
  }
  while (joined.length && (joined[joined.length - 1] === '+' || allDigits(joined[joined.length - 1]))) joined.pop();
  if (!joined.length || edge < 0) return null;
  return { edge, tokens: joined };
}
function splitPlus(token) {
  if (token === '+' || token.length < 2 || !token.slice(0, -1).includes('+')) return [token];
  const out = [];
  token.split('+').forEach((p, i) => {
    if (i > 0) out.push('+');
    out.push(p);
  });
  return out.filter((p) => p.length > 0);
}
function isSpecies(token, isKnownSymbol) {
  if (!token || PROSE.test(token)) return false;
  const cleaned = replaceAll(LEADING_COEFF, ChemistryMath.stripStateAnnotation(token).trim(), '').trim();
  return cleaned.length > 0 && isUpper(cleaned[0]) && ChemistryMath.elementCounts(cleaned, isKnownSymbol) != null;
}
function sideOf(raw, isKnownSymbol) {
  const species = [];
  for (const token of raw.split(PLUS)) {
    const words = token.trim().split(' ').filter(Boolean);
    const formula = words.length > 1 ? words.filter((w) => !PROSE.test(w)).join(' ') : token;
    const cleaned = replaceAll(LEADING_COEFF, ChemistryMath.stripStateAnnotation(formula).trim(), '').trim();
    if (!cleaned) continue;
    const cands = [cleaned, ...cleaned.split(/[ :]/).map((p) => p.trim())];
    let parsed = null;
    for (const c of cands) {
      if (!c) continue;
      const counts = ChemistryMath.elementCounts(c, isKnownSymbol);
      if (counts) {
        parsed = { formula: c, counts };
        break;
      }
    }
    if (!parsed) {
      if (!species.length) continue;
      return null;
    }
    species.push(parsed);
    if (species.length > 40) return species;
  }
  return species;
}
function reduce(matrix) {
  const pivots = new Map();
  if (!matrix.length) return pivots;
  const cols = matrix[0].length;
  let row = 0;
  for (let col = 0; col < cols; col++) {
    let pr = -1;
    for (let r = row; r < matrix.length; r++) if (!matrix[r][col].isZero) { pr = r; break; }
    if (pr < 0) continue;
    [matrix[row], matrix[pr]] = [matrix[pr], matrix[row]];
    const pivot = matrix[row][col];
    for (let c = 0; c < cols; c++) {
      const d = matrix[row][c].div(pivot);
      if (!d) return null;
      matrix[row][c] = d;
    }
    for (let r = 0; r < matrix.length; r++) {
      if (r === row) continue;
      const factor = matrix[r][col];
      if (factor.isZero) continue;
      for (let c = 0; c < cols; c++) {
        const p = matrix[row][c].mul(factor);
        if (!p) return null;
        const d = matrix[r][c].sub(p);
        if (!d) return null;
        matrix[r][c] = d;
      }
    }
    pivots.set(row, col);
    row++;
    if (row === matrix.length) break;
  }
  return pivots;
}
function toSmallestIntegers(solution) {
  let mult = 1n;
  for (const f of solution) {
    const n = Fraction.lcm(mult, f.den);
    if (n == null) return null;
    mult = n;
  }
  const scaled = [];
  for (const f of solution) {
    try {
      scaled.push(chk(f.num * (mult / f.den)));
    } catch {
      return null;
    }
  }
  const divisor = scaled.reduce((a, b) => bgcd(a, b), 0n);
  if (divisor === 0n) return null;
  return scaled.map((v) => v / divisor);
}

// ---------- DecayMath, SolutionMath, ReactivityScale, ElementImages ----------
export const DecayMath = {
  EFFECTIVELY_GONE: 60,
  halfLives: (elapsed, half) => (half <= 0 || !Number.isFinite(half) || elapsed < 0 || !Number.isFinite(elapsed) ? null : elapsed / half),
  fractionRemaining: (n) => Math.pow(2, -n),
  remaining(initial, elapsed, half) {
    const n = DecayMath.halfLives(elapsed, half);
    return n == null ? null : initial * DecayMath.fractionRemaining(n);
  },
  elapsedFor(initial, remaining, half) {
    if (half <= 0 || !Number.isFinite(half) || initial <= 0 || remaining <= 0 || remaining > initial) return null;
    return (half * Math.log(initial / remaining)) / Math.log(2);
  },
  decayConstant: (half) => (half > 0 && Number.isFinite(half) ? Math.log(2) / half : null),
};
export const SolutionMath = {
  complete(moles, molarity, litres) {
    const known = [moles, molarity, litres].filter((v) => v != null);
    if (known.length < 2 || known.some((v) => v <= 0 || !Number.isFinite(v))) return null;
    if (moles != null && molarity != null) return { moles, molarity, litres: moles / molarity };
    if (moles != null && litres != null) return { moles, molarity: moles / litres, litres };
    if (molarity != null && litres != null) return { moles: molarity * litres, molarity, litres };
    return null;
  },
  massOf: (moles, mm) => (mm > 0 && Number.isFinite(moles) ? moles * mm : null),
  molesOf: (g, mm) => ChemistryMath.massToMoles(g, mm),
  dilutionOf(c1, v1, c2, v2) {
    const known = [c1, v1, c2, v2];
    if (known.filter((v) => v != null).length !== 3) return null;
    if (known.filter((v) => v != null).some((v) => v <= 0 || !Number.isFinite(v))) return null;
    if (c1 == null) return { c1: (c2 * v2) / v1, v1, c2, v2 };
    if (v1 == null) return { c1, v1: (c2 * v2) / c1, c2, v2 };
    if (c2 == null) return { c1, v1, c2: (c1 * v1) / v2, v2 };
    return { c1, v1, c2, v2: (c1 * v1) / c2 };
  },
  solventToAdd: (v1, v2) => v2 - v1,
};
export const ReactivityScale = {
  of(series, z, key) {
    const k = key.toLowerCase();
    if (k === 'fluorine') return 200;
    if (k === 'caesium' || k === 'cesium' || k === 'francium') return 190;
    switch (series) {
      case 'AlkaliMetal': return 100 + z;
      case 'AlkalineEarthMetal': return 80 + z;
      case 'Halogen': return 100 - z;
      case 'NobleGas': return 0;
      default: return 50;
    }
  },
  ofElement: (e) => ReactivityScale.of(e.series, e.atomicNumber, e.key),
  moreReactive(l, r) {
    const a = ReactivityScale.ofElement(l), b = ReactivityScale.ofElement(r);
    return a === b ? null : a > b ? l : r;
  },
};
export const ElementImages = {
  BASE_URL: 'https://jlindemann.se/atomic/element_images/',
  urlFor(name) {
    const n = name?.trim();
    if (!n || n === '---') return null;
    return ElementImages.BASE_URL + n[0].toUpperCase() + n.slice(1) + '.jpg';
  },
};

// ---------- CalculatorMath: GasLaw, AcidBase, IonConfig, Empirical, Stoichiometry ----------
export const GasLaw = {
  R: 0.08205736608096,
  STP_KELVIN: 273.15,
  STP_ATM: 1,
  solve(atm, litres, moles, kelvin) {
    const given = [atm, litres, moles, kelvin].filter((v) => v != null);
    if (given.length !== 3 || given.some((v) => v <= 0 || !Number.isFinite(v))) return null;
    const R = GasLaw.R;
    const sol = (unknown, a, l, n, k) => ({ unknown, atm: a, litres: l, moles: n, kelvin: k, solved: { Pressure: a, Volume: l, Moles: n, Temperature: k }[unknown] });
    if (atm == null) return sol('Pressure', (moles * R * kelvin) / litres, litres, moles, kelvin);
    if (litres == null) return sol('Volume', atm, (moles * R * kelvin) / atm, moles, kelvin);
    if (moles == null) return sol('Moles', atm, litres, (atm * litres) / (R * kelvin), kelvin);
    return sol('Temperature', atm, litres, moles, (atm * litres) / (moles * R));
  },
};
const STRONG_ACIDS = { HCl: 1, HBr: 1, HI: 1, HNO3: 1, HClO4: 1, HClO3: 1, H2SO4: 2 };
const STRONG_BASES = { LiOH: 1, NaOH: 1, KOH: 1, RbOH: 1, CsOH: 1, 'Ca(OH)2': 2, 'Sr(OH)2': 2, 'Ba(OH)2': 2 };
const sameCounts = (a, b) => a != null && a.size === b.size && [...a].every(([k, n]) => b.get(k) === n);
export const AcidBase = {
  KW: 1e-14,
  strong(formula, composition) {
    const target = composition(formula);
    if (!target) return null;
    for (const acid of Object.keys(STRONG_ACIDS)) if (sameCounts(composition(acid), target)) return { formula: acid, base: false };
    for (const b of Object.keys(STRONG_BASES)) if (sameCounts(composition(b), target)) return { formula: b, base: true };
    return null;
  },
  solve(formula, base, molarity) {
    if (molarity <= 0 || !Number.isFinite(molarity)) return null;
    const factor = (base ? STRONG_BASES : STRONG_ACIDS)[formula];
    if (factor == null) return null;
    const supplied = molarity * factor;
    const major = (supplied + Math.sqrt(supplied * supplied + 4 * AcidBase.KW)) / 2;
    const minor = AcidBase.KW / major;
    const r = base ? { hydrogen: minor, hydroxide: major } : { hydrogen: major, hydroxide: minor };
    return { formula, molarity, factor, base, ...r, pH: -Math.log10(r.hydrogen), pOH: -Math.log10(r.hydroxide) };
  },
};
const NOBLE = [[2, 'He'], [10, 'Ne'], [18, 'Ar'], [36, 'Kr'], [54, 'Xe'], [86, 'Rn'], [118, 'Og']];
const FILLING = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'];
const CAPACITY = { s: 2, p: 6, d: 10, f: 14 };
const L_ORDER = { s: 0, p: 1, d: 2, f: 3 };
const SUPERS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n) => [...String(n)].map((c) => SUPERS[c.charCodeAt(0) - 48]).join('');
export const subshellText = (s) => `${s.n}${s.l}${superscript(s.electrons)}`;
export const configurationText = (c) => {
  const parts = [...(c.core == null ? [] : [`[${c.core}]`]), ...c.subshells.map(subshellText)];
  return parts.length ? parts.join(' ') : '—';
};
export const IonConfig = {
  parse: (text) => matchesOf(/(\d)([spdf])\^?(\d+)/, text).map((m) => ({ n: Number(m[1]), l: m[2], electrons: Number(m[3]) })),
  ion(z, outer, charge) {
    const subs = IonConfig.parse(outer);
    if (!subs.length) return null;
    const fillIndex = (s) => FILLING.indexOf(`${s.n}${s.l}`);
    const coreZ = z - subs.reduce((a, s) => a + s.electrons, 0);
    let core = null;
    if (coreZ !== 0) {
      const m = NOBLE.find(([nz]) => nz === coreZ);
      if (!m) return null;
      core = m[1];
    }
    if (charge > 0) {
      for (let i = 0; i < charge; i++) {
        const outermost = orderBy(subs.filter((s) => s.electrons > 0), desc((s) => s.n), desc((s) => L_ORDER[s.l]))[0];
        if (!outermost) return null;
        subs[subs.indexOf(outermost)] = { ...outermost, electrons: outermost.electrons - 1 };
      }
    } else if (charge < 0) {
      for (let i = 0; i < -charge; i++) {
        const last = Math.max(...subs.map(fillIndex));
        const open = orderBy(subs.filter((s) => s.electrons < CAPACITY[s.l]), desc(fillIndex))[0];
        if (open && fillIndex(open) >= last) subs[subs.indexOf(open)] = { ...open, electrons: open.electrons + 1 };
        else {
          if (last + 1 >= FILLING.length) return null;
          const next = FILLING[last + 1];
          subs.push({ n: Number(next[0]), l: next[1], electrons: 1 });
        }
      }
    }
    const remaining = subs.filter((s) => s.electrons > 0);
    const total = coreZ + remaining.reduce((a, s) => a + s.electrons, 0);
    const noble = NOBLE.find(([nz]) => nz === total)?.[1];
    return noble ? { core: noble, subshells: [], isoelectronicWith: noble } : { core, subshells: remaining, isoelectronicWith: null };
  },
  ionLabel(symbol, charge) {
    const size = Math.abs(charge);
    return symbol + (size === 1 ? '' : superscript(size)) + (charge > 0 ? '⁺' : '⁻');
  },
};
export const Empirical = {
  TOLERANCE: 0.1,
  MAX_MULTIPLIER: 8,
  MOLAR_MASS_TOLERANCE: 0.02,
  format: (counts) => [...counts].map(([s, n]) => (n === 1 ? s : s + n)).join(''),
  hill(symbols) {
    const all = [...symbols];
    const byOrd = (xs) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (!all.includes('C')) return byOrd(all);
    const order = ['C'];
    if (all.includes('H')) order.push('H');
    order.push(...byOrd(all.filter((s) => s !== 'C' && s !== 'H')));
    return order;
  },
  massOf(counts, atomicMassOf) {
    let t = 0;
    for (const [s, n] of counts) {
      const am = atomicMassOf(s);
      if (am == null) return null;
      t += am * n;
    }
    return t;
  },
  fromMasses(masses, atomicMassOf, molarMass = null) {
    if (masses.size < 2 || [...masses.values()].some((m) => m <= 0 || !Number.isFinite(m))) return null;
    const atomic = new Map();
    for (const s of masses.keys()) {
      const am = atomicMassOf(s);
      if (am == null) return null;
      atomic.set(s, am);
    }
    const moles = new Map([...masses].map(([k, v]) => [k, v / atomic.get(k)]));
    const smallest = Math.min(...moles.values());
    const ratios = new Map([...moles].map(([k, v]) => [k, v / smallest]));
    let multiplier = 0;
    for (let k = 1; k <= 8; k++) {
      if ([...ratios.values()].every((r) => Math.abs(r * k - roundAway(r * k)) <= 0.1)) {
        multiplier = k;
        break;
      }
    }
    if (multiplier === 0) return null;
    const order = Empirical.hill(masses.keys());
    const counts = new Map(order.map((s) => [s, roundAway(ratios.get(s) * multiplier)]));
    const rows = order.map((s) => ({ symbol: s, mass: masses.get(s), atomicMass: atomic.get(s), moles: moles.get(s), ratio: ratios.get(s), count: counts.get(s) }));
    const mass = Empirical.massOf(counts, (s) => atomic.get(s) ?? null);
    if (mass == null) return null;
    return { counts, empiricalMass: mass, rows, multiplier, from: null, divisor: 1, molecularFormula: molarMass != null ? Empirical.molecularOf(counts, mass, molarMass) : null };
  },
  fromFormula(formula, counts, atomicMassOf) {
    if (!counts.size || [...counts.values()].some((n) => n <= 0)) return null;
    const g = (a, b) => (b === 0 ? a : g(b, a % b));
    const divisor = [...counts.values()].reduce(g);
    const reduced = new Map([...counts].map(([s, n]) => [s, n / divisor]));
    const mass = Empirical.massOf(reduced, atomicMassOf);
    if (mass == null) return null;
    return { counts: reduced, empiricalMass: mass, rows: [], multiplier: 1, from: formula, divisor, molecularFormula: null };
  },
  molecularOf(counts, empiricalMass, molarMass) {
    if (molarMass <= 0 || empiricalMass <= 0) return null;
    const factor = roundAway(molarMass / empiricalMass);
    if (factor < 1 || Math.abs(molarMass / (empiricalMass * factor) - 1) > 0.02) return null;
    const m = new Map([...counts].map(([s, n]) => [s, n * factor]));
    return { factor, counts: m, molarMass, formula: Empirical.format(m) };
  },
};
export const Stoichiometry = {
  equation(lines) {
    const side = (r) => lines.filter((l) => l.reactant === r).map((l) => (l.coefficient === 1 ? '' : String(l.coefficient)) + l.formula).join(' + ');
    return side(true) + ' → ' + side(false);
  },
  solve(lines, givens) {
    if (!lines.length || !givens.length) return null;
    if (givens.some((g) => g.index < 0 || g.index >= lines.length || g.moles <= 0 || !Number.isFinite(g.moles))) return null;
    if (new Set(givens.map((g) => g.index)).size !== givens.length) return null;
    const reactants = givens.filter((g) => lines[g.index].reactant);
    const deciding = reactants.length ? reactants : [...givens];
    let first = deciding[0];
    for (const g of deciding) if (g.moles / lines[g.index].coefficient < first.moles / lines[first.index].coefficient) first = g;
    const extent = first.moles / lines[first.index].coefficient;
    const limiting = reactants.length >= 2 ? first.index : null;
    const amounts = lines.map((l, i) => ({ index: i, moles: extent * l.coefficient, grams: extent * l.coefficient * l.molarMass }));
    const leftovers = [];
    for (const g of reactants.filter((x) => x.index !== first.index)) {
      const left = g.moles - extent * lines[g.index].coefficient;
      if (left > 1e-9) leftovers.push({ index: g.index, moles: left, grams: left * lines[g.index].molarMass });
    }
    return { lines, givens, extent, limiting, amounts, leftovers, equation: Stoichiometry.equation(lines) };
  },
};

// ---------- DataFacts ----------
export const DATA_FACT_FIELDS = ['density', 'melting_point', 'boiling_point', 'electronegativity', 'atomic_radius', 'ionization_energy', 'thermal_conductivity', 'specific_heat_capacity', 'fusion_heat', 'vaporization_heat'];
export class DataFacts {
  constructor(store) {
    this.rankings = DATA_FACT_FIELDS.map((fieldId) => ({
      fieldId,
      ranked: orderBy(
        store.elements.filter((e) => e.atomicNumber >= 1 && e.atomicNumber <= 100).map((e) => ({ element: e, value: recQuantity(e, fieldId) })).filter((p) => p.value && !isRange(p.value)),
        desc((p) => mid(p.value)),
        (p) => p.element.atomicNumber,
      ),
    })).filter((r) => r.ranked.length >= 20);
  }
  extremes() {
    return this.rankings.flatMap((r) => {
      const top = r.ranked[0];
      const lowest = mid(r.ranked[r.ranked.length - 1].value);
      const bottom = orderBy(r.ranked.filter((p) => mid(p.value) === lowest), (p) => p.element.atomicNumber)[0];
      return [
        { elementKey: top.element.key, fieldId: r.fieldId, rank: 1, of: r.ranked.length, highest: true, quantity: top.value },
        { elementKey: bottom.element.key, fieldId: r.fieldId, rank: 1, of: r.ranked.length, highest: false, quantity: bottom.value },
      ];
    });
  }
  forElement(key) {
    const all = this.rankings.flatMap((r) => {
      const at = r.ranked.findIndex((p) => p.element.key === key);
      return at < 0 ? [] : [
        { elementKey: key, fieldId: r.fieldId, rank: at + 1, of: r.ranked.length, highest: true, quantity: r.ranked[at].value },
        { elementKey: key, fieldId: r.fieldId, rank: r.ranked.length - at, of: r.ranked.length, highest: false, quantity: r.ranked[at].value },
      ];
    }).filter((f) => f.rank <= 3);
    return orderBy(all, (f) => f.rank, (f) => DATA_FACT_FIELDS.indexOf(f.fieldId))[0] ?? null;
  }
  forDay(day) {
    const all = this.extremes();
    return all.length ? all[((day % all.length) + all.length) % all.length] : null;
  }
  static render(fact, strings, names) {
    const loc = names?.name(fact.elementKey);
    const name = loc ? loc : fact.elementKey[0].toUpperCase() + fact.elementKey.slice(1);
    const spec = FIELD_BY_ID.get(fact.fieldId);
    const value = spec ? displayWithUnit(spec, fact.quantity, (k) => strings.get(k)) : fact.quantity.display;
    const label = fieldLabelText(fact.fieldId, strings);
    return fact.rank === 1
      ? strings.get(fact.highest ? 'ai_fact_data_highest' : 'ai_fact_data_lowest', name, label, fact.of, value)
      : strings.get(fact.highest ? 'ai_fact_data_rank_high' : 'ai_fact_data_rank_low', name, fact.rank, fact.of, label, value);
  }
}
function fieldLabelText(fieldId, strings) {
  const s = FIELD_BY_ID.get(fieldId);
  if (!s) return fieldId.replaceAll('_', ' ');
  let label = strings.get(sentenceLabel(s));
  if (label != null && label.startsWith('str:')) label = null;
  label ??= strings.get(s.labelKey);
  const text = label == null || label.startsWith('str:') ? fieldId.replaceAll('_', ' ') : label.replaceAll(':', '').replaceAll('：', '').trim();
  return strings.language === 'de' ? text : text.toLowerCase();
}

// ---------- Explanations ----------
/**
 * Words a question can be asked with or without, dropped before two questions are compared. "Why" and "how" stay, and
 * so does "it": "what is its density" asks about the element before, not what density is.
 */
const QUESTION_FILLERS = new Set(('s re t a an the of is are was were be do does did to in on at for and or what whats which who whom ' +
  'when where can could would should will shall may might must i me my you your we our there here so then as by with from into about tell explain ' +
  'describe please mean means meaning meant definition define exactly actually simply basically simple word words term terms give some any know want hey ok have has').split(' '));
const QUESTION_WORDS = new Map(Object.entries({
  dont: 'don', doesnt: 'doesn', isnt: 'isn',
  aluminum: 'aluminium', sulphur: 'sulfur', cesium: 'caesium', colour: 'color', colored: 'color', coloured: 'color', gases: 'gas', batteries: 'battery',
  different: 'difference', differ: 'difference', differs: 'difference', vs: 'difference', versus: 'difference', compare: 'difference', compared: 'difference',
  skillnad: 'difference', skillnaden: 'difference', comparison: 'difference', distinguish: 'difference', distinction: 'difference', differentiate: 'difference',
  calculated: 'calculate', find: 'calculate', determine: 'calculate', compute: 'calculate', work: 'calculate', figure: 'calculate',
}));
/**
 * What a question asks, as a set of its meaningful words, so that "What's the difference between ionic and covalent
 * bonds?" and "ionic vs covalent bond" are one question. words: the question split into words, folded; stopwords:
 * the language's own, or null for English.
 */
export function questionWords(words, stopwords) {
  const out = new Set();
  for (const word of words) {
    if (QUESTION_FILLERS.has(word) || (stopwords && stopwords.has(word))) continue;
    let w = QUESTION_WORDS.get(word) ?? word;
    if (w === word && !stopwords) {
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
      w = w.replaceAll('isation', 'ization');
      w = QUESTION_WORDS.get(w) ?? w;
    }
    out.add(w);
  }
  if (out.has('difference')) for (const w of ['between', 'mellan', 'how']) out.delete(w);
  if (out.has('calculate')) for (const w of ['how', 'out']) out.delete(w);
  return out;
}
const sameWords = (a, b) => a.size === b.size && [...a].every((w) => b.has(w));

const EXPL_FAMILY = { atomic_radius_empirical: 'atomic_radius', covalent_radius: 'atomic_radius', van_der_waals_radius: 'atomic_radius', electronegativity_allen: 'electronegativity' };
export class Explanations {
  /** read(text, stopwords): the words of a question, as questionWords takes them. */
  constructor(all, read = () => [], stopwords = null) {
    this.all = all;
    this.read = read;
    this.stopwords = stopwords;
    this.byKeyMap = new Map(all.map((e) => [e.key, e]));
    // The reader's own wordings and the English ones, each read by its own language's rules.
    this.asked = all.flatMap((e) => [
      ...e.questions.map((q) => ({ e, english: stopwords == null, words: questionWords(read(q), stopwords) })),
      ...e.englishQuestions.map((q) => ({ e, english: true, words: questionWords(read(q), null) })),
    ]).filter((a) => a.words.size > 0);
  }
  /** The explanation that lists `message` as one of its questions, word order, fillers and plurals aside. */
  forQuestion(message) {
    const words = this.read(message);
    if (words.length === 0 || words.length > 20) return null;
    const own = questionWords(words, this.stopwords), english = questionWords(words, null);
    return this.asked.find((a) => sameWords(a.words, a.english ? english : own))?.e ?? null;
  }
  /** Whether the reader's own language lists `message` as a question, not only English for it. */
  listsInOwnWords(message) {
    const words = this.read(message);
    if (words.length === 0 || words.length > 20) return false;
    const own = questionWords(words, this.stopwords);
    return this.asked.some((a) => (this.stopwords == null || !a.english) && sameWords(a.words, own));
  }
  /** What to ask after `key`: the first question of each explanation it names, in the reader's language. */
  nextQuestions(key) {
    return (this.byKey(key)?.next ?? []).map((k) => this.byKey(k)?.questions[0]).filter(Boolean);
  }
  byKey(key) {
    return this.byKeyMap.get(key) ?? null;
  }
  forTopic(normalized) {
    let best = null, bestLength = -1;
    for (const e of this.all) {
      for (const parts of e.topics) {
        if (!parts.every((p) => normalized.includes(p))) continue;
        const len = parts.reduce((a, p) => a + p.length, 0);
        if (len > bestLength) {
          best = e;
          bestLength = len;
        }
      }
    }
    return best;
  }
  forTrend(fieldId, scope) {
    const family = EXPL_FAMILY[fieldId] ?? fieldId;
    const cands = this.all.filter((e) => e.fieldId === family);
    return cands.find((e) => e.scope === scope) ?? (scope == null ? cands[0] ?? null : null);
  }
  /**
   * Explanations.Parse(spec, texts, english, language); normalize is TextMatching.NormalizeForLookup, read splits a
   * question into words and stopwords are the language's own, null for English.
   */
  static parse(spec, texts, english, language, normalize, read = () => [], stopwords = null) {
    const list = (cell, sep) => (cell ?? '').split(sep).map((p) => p.trim()).filter(Boolean);
    const lines = (t) => (t ?? '').split('\n').map((l) => l.replace(/\r+$/, '')).filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('key\t')).map((l) => l.split('\t'));
    const rows = (t) => {
      const m = new Map();
      for (const cells of lines(t)) {
        const topics = (cells.length > 2 ? cells[2] : '').split('|').map((p) => p.trim()).filter(Boolean)
          .map((phrase) => phrase.split('+').map((part) => normalize(part.trim())).filter(Boolean));
        m.set(cells[0], { topics, text: (cells.length > 3 ? cells[3] : '').trim().replaceAll('\\n', '\n'), questions: list(cells[4], '|') });
      }
      return m;
    };
    const local = rows(texts);
    const fallback = rows(english);
    const cell = (cells, i) => (cells.length > i && cells[i].trim() ? cells[i] : null);
    const out = [];
    for (const cells of lines(spec)) {
      const key = cells[0] ?? '';
      if (!key.trim()) continue;
      const row = local.get(key);
      const fb = fallback.get(key);
      const own = row && row.text.trim() ? row : null;
      const text = own?.text ?? fb?.text;
      if (text == null) continue;
      const topics = distinct([...(row?.topics ?? []), ...(fb?.topics ?? [])], (t) => t.join('+'));
      const scopeCell = cell(cells, 2);
      const scope = scopeCell ? ['Group', 'Period', 'Table'].find((s) => s.toLowerCase() === scopeCell.toLowerCase()) ?? null : null;
      const cardCell = cell(cells, 3);
      const isEnglish = language === 'en';
      out.push({
        key, fieldId: cell(cells, 1), scope, card: cardCell ? explanationCard(cardCell) : null, text, language: own ? language : 'en', topics,
        about: cell(cells, 4)?.trim() ?? null, next: list(cells[5], ','), row: cell(cells, 6)?.trim() ?? null,
        questions: (isEnglish ? fb?.questions : own?.questions) ?? [], englishQuestions: isEnglish ? [] : fb?.questions ?? [],
      });
    }
    return new Explanations(out, read, language === 'en' ? null : stopwords ?? new Set());
  }
}
Explanations.EMPTY = new Explanations([]);
const PICTURES = { shells: 'ElectronShell', crystal: 'CrystalStructure', isotopes: 'IsotopeDecay', hazard: 'NfpaDiamond', emission: 'EmissionSpectrum' };
function explanationCard(specText) {
  const parts = specText.trim().split(':');
  if (PICTURES[parts[0]]) return parts.length > 1 ? { type: 'Picture', kind: PICTURES[parts[0]], elementKey: parts[1] } : null;
  if (parts[0] === 'ionization') return parts.length > 1 ? { type: 'Ionization', elementKey: parts[1] } : null;
  if (parts[0] === 'trend') {
    if (parts.length < 3) return null;
    const fieldId = parts[1];
    if (parts[2] === 'table') return { type: 'Trend', fieldId, filter: null };
    const kv = parts[2].split('=');
    if (kv.length !== 2) return null;
    let filter = null;
    if (kv[0] === 'group' && /^-?\d+$/.test(kv[1])) filter = F.inGroup(Number(kv[1]));
    else if (kv[0] === 'period' && /^-?\d+$/.test(kv[1])) filter = F.inPeriod(Number(kv[1]));
    else if (kv[0] === 'series') {
      const s = SERIES_IDS.find((x) => x.toLowerCase() === kv[1].toLowerCase());
      if (s) filter = F.inSeries([s]);
    }
    return filter ? { type: 'Trend', fieldId, filter } : null;
  }
  return null;
}

// ---------- DatasetIndex ----------
export const Datasets = {
  Dictionary: 'dictionary', Equation: 'equation', Constant: 'constant', Poisson: 'poisson', Geology: 'geology', Ion: 'ion',
  Indicator: 'indicator', Electrode: 'electrode', Solubility: 'solubility', Unit: 'unit', Alloy: 'alloy',
};
Datasets.All = ['dictionary', 'equation', 'constant', 'poisson', 'geology', 'ion', 'indicator', 'electrode', 'solubility', 'unit', 'alloy'];
const ANION_NAMES = {
  'F^-': 'fluoride', 'Cl^-': 'chloride', 'Br^-': 'bromide', 'I^-': 'iodide', 'OH^-': 'hydroxide', 'S^2-': 'sulfide sulphide',
  'SO4^2-': 'sulfate sulphate', 'CO3^2-': 'carbonate', 'NO3^-': 'nitrate', 'PO4^3-': 'phosphate', 'CrO4^2-': 'chromate',
  'CH3CO2^-': 'acetate', 'SO3^2-': 'sulfite sulphite', 'SiO3^2-': 'silicate',
};
export const solubilityWord = (code) => ({ S: 'soluble', Ss: 'slightly soluble', I: 'insoluble' }[code] ?? code);

export function slug(text) {
  const d = text.normalize('NFKD').replace(/[\p{Mn}\p{Mc}\p{Me}]/gu, '');
  const s = d.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.length ? s : 'row';
}
/** "0.##########" */
export const numText = (v) => {
  const r = Math.round(v * 1e10) / 1e10;
  return numberText(r).includes('E') ? r.toFixed(10).replace(/\.?0+$/, '') : numberText(r);
};

export class DatasetIndex {
  constructor(rows) {
    const seen = new Map();
    this.rows = rows.map((row) => {
      const natural = row.dataset === 'unit' ? row.id : row.title;
      const key = row.dataset + '/' + slug(natural);
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return { ...row, key: n === 1 ? key : `${key}#${n}` };
    });
    this.byDataset = new Map();
    for (const r of this.rows) {
      if (!this.byDataset.has(r.dataset)) this.byDataset.set(r.dataset, []);
      this.byDataset.get(r.dataset).push(r);
    }
    this.byKeyMap = new Map(this.rows.map((r) => [r.key, r]));
  }
  inDataset(name) {
    return this.byDataset.get(name) ?? [];
  }
  row(dataset, id) {
    return this.inDataset(dataset).find((r) => r.id.toLowerCase() === id.toLowerCase()) ?? null;
  }
  byKey(key) {
    return this.byKeyMap.get(key) ?? null;
  }
  static parseTitles(text) {
    const out = new Map();
    if (!text || !text.trim()) return out;
    for (const line of text.split('\n')) {
      if (!line.trim() || line.startsWith('#') || line.startsWith('key\t')) continue;
      const cells = line.replace(/\r+$/, '').split('\t');
      const forms = (cells.length > 1 ? cells[1] : '').split('|').map((f) => f.trim()).filter(Boolean);
      if (forms.length) out.set(cells[0], forms);
    }
    return out;
  }
  /** DatasetIndex.Build from the reference tables (data/tables/*.json, as the build ships them). */
  static build(t, elementName = null) {
    const rows = [];
    const row = (o) => rows.push({ numericValue: null, unit: null, link: null, key: '', ...o });
    for (const d of t.dictionary) row({ dataset: 'dictionary', id: d.heading, title: d.heading, body: `${d.heading} ${d.category} ${d.text}`, detail: d.text, deepLink: 'Dictionary', link: d.wiki });
    for (const e of t.equations) {
      const detail = e.description.trim() ? e.description : `${e.title} — ${e.category}`;
      row({ dataset: 'equation', id: e.title, title: e.title, body: `${e.title} ${e.category} formula equation ${e.description}`, detail, deepLink: 'Equations' });
    }
    const hasUnit = (u) => u.trim().length > 0 && u !== '-';
    for (const c of t.constants) {
      let detail = c.value;
      if (hasUnit(c.unit)) detail += ' ' + c.unit;
      if (c.info.trim()) detail += ' — ' + c.info;
      row({ dataset: 'constant', id: c.name, title: c.name, body: `${c.name} ${c.category} ${c.info} ${c.unit}`, detail, deepLink: 'Constants', numericValue: parseDouble(c.value.replaceAll(',', '')), unit: hasUnit(c.unit) ? c.unit : null });
    }
    const poissonNames = new Map();
    for (const p of t.poisson) {
      const k = p.name.toLowerCase();
      const seen = poissonNames.get(k) ?? 0;
      poissonNames.set(k, seen + 1);
      const id = seen === 0 ? p.name : `${p.name} (${numText(p.start)}–${numText(p.end)})`;
      row({ dataset: 'poisson', id, title: p.name, body: `${p.name} ${p.type} poisson ratio`, detail: `${numText(p.start)} – ${numText(p.end)} (${p.type})`, deepLink: 'Poisson', numericValue: (p.start + p.end) / 2 });
    }
    for (const g of t.geology) row({ dataset: 'geology', id: g.name, title: g.name, body: `${g.name} ${g.type} ${g.group} ${g.color} ${g.streak} ${g.crystal} ${g.luster}`, detail: `${g.group} · ${g.color} · Mohs ${g.hardness} · ${g.luster}`, deepLink: 'Geology' });
    for (const i of t.ions) row({ dataset: 'ion', id: i.name, title: i.name, body: `${i.name} ${i.symbol} ionization energy`, detail: `${i.count} ionization energy values`, deepLink: 'Ion', numericValue: i.count });
    for (const ind of t.indicators) {
      const title = ind.name.replaceAll('_', ' ');
      row({
        dataset: 'indicator', id: ind.name, title,
        body: `${title} ph indicator ph range colour color turn turns changes ${ind.acidColor} ${ind.neutralColor} ${ind.alkaliColor}`,
        detail: `Acid ${ind.acid}: ${ind.acidColor} · Neutral ${ind.neutral}: ${ind.neutralColor} · Alkali ${ind.alkali}: ${ind.alkaliColor}`,
        deepLink: 'Ph',
      });
    }
    for (const s of t.series) {
      const name = elementName?.(s.elementKey) ?? s.elementKey[0].toUpperCase() + s.elementKey.slice(1);
      row({ dataset: 'electrode', id: s.symbol, title: name, body: `${name} ${s.symbol} ${s.charge} standard electrode potential reduction potential electrochemical series`, detail: `${s.charge}: ${numText(s.voltage)} V`, deepLink: 'Electrode', numericValue: s.voltage, unit: 'V' });
    }
    for (const col of t.solubility.columns) {
      const pairs = t.solubility.anions.map((anion, i) => ({ anion, code: col.values[i] })).filter((p) => p.code != null && p.code.trim() && p.code !== '---');
      row({
        dataset: 'solubility', id: col.cation, title: col.cation,
        body: `${col.cation} solubility soluble insoluble dissolve water ` + pairs.map((p) => `${p.anion} ${ANION_NAMES[p.anion] ?? ''}`).join(' '),
        detail: pairs.map((p) => `${p.anion} ${solubilityWord(p.code)}`).join(' · '),
        deepLink: 'Solubility',
      });
    }
    for (const a of t.alloys) row({ dataset: 'alloy', id: a.name, title: a.name, body: `${a.name} alloy ${a.base} ${a.composition} ${a.description}`, detail: `${a.composition}. ${a.description}`, deepLink: 'ElementInfo', link: a.wiki });
    for (const { category, units } of t.units) {
      const baseUnit = units.find((u) => u.factor === 1)?.name ?? '';
      for (const u of units) {
        row({
          dataset: 'unit', id: `${category}/${u.name}`, title: u.name, body: `${u.name} ${category} unit conversion ${baseUnit}`,
          detail: category === 'Temperature' ? category : `1 ${u.name} = ${numText(u.factor)} (base ${category} unit)`,
          deepLink: 'UnitConverter', numericValue: u.factor,
        });
      }
    }
    return new DatasetIndex(rows);
  }
}

export { filterMatches };
