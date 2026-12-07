// Ask Atomic: the data the chat answers from, written to assets/ai/elements.json (see build.mjs and
// src/static/ai.js). Like the apps' engine, it runs entirely in the browser and answers only from Atomic's own
// element data, so every answer can be traced to a field on an element page.
//
// `label` is the field's name on the element page, so it is already translated in every language pack, and the
// engine also recognises the field by that translated name. `aliases` are the extra words people ask with, in the
// site's languages (matched at the start of a word, so "densiteten" and "Schmelzpunkte" count too).
// PRO fields carry no values here: a PRO user's browser reads them from assets/pro/{slug}.json for one element.
import { _t } from './i18n.mjs';
import { present } from './data.mjs';

export const AI_FIELDS = [
  { k: 'mass', field: 'element_atomicmass', label: _t('Atomic Weight'), num: true,
    aliases: ['atomic weight', 'atomic mass', 'molar mass', 'mass', 'weight', 'heavy', 'heavier', 'heaviest', 'light', 'lighter', 'lightest',
      'atomvikt', 'atommassa', 'massa', 'tung', 'tyngre', 'tyngst', 'lätt', 'lättare', 'lättast',
      'atomgewicht', 'atommasse', 'masse', 'schwer', 'leicht', 'peso', 'pesado', 'ligero', 'poids', 'lourd', 'léger', 'pesante', 'leggero', 'leve', 'massa atomica'] },
  { k: 'density', field: 'element_density', label: _t('Density'), num: true,
    aliases: ['density', 'dense', 'denser', 'densest', 'densitet', 'täthet', 'tät', 'dichte', 'densidad', 'densité', 'densità', 'densidade'] },
  { k: 'en', field: 'element_electronegativty', label: _t('Electronegativity'), num: true,
    aliases: ['electronegativ', 'elektronegativ', 'electronegatividad', 'électronégativ', 'elettronegativ', 'eletronegativ'] },
  { k: 'melt', field: 'element_melting_celsius', label: _t('Melting Point'), num: true, temp: 'melting',
    aliases: ['melting', 'melt', 'smält', 'schmelz', 'fusión', 'point de fusion', 'fusione', 'fusão', 'gelmeer'] },
  { k: 'boil', field: 'element_boiling_celsius', label: _t('Boiling Point'), num: true, temp: 'boiling',
    aliases: ['boiling', 'boil', 'kok', 'sied', 'ebullición', 'ébullition', 'ebollizione', 'ebulição', 'kookpunt'] },
  { k: 'number', field: 'element_atomic_number', label: _t('Atomic Number'), num: true,
    aliases: ['atomic number', 'atomnummer', 'ordningstal', 'ordnungszahl', 'número atómico', 'numéro atomique', 'numero atomico', 'número atômico'] },
  { k: 'protons', field: 'element_protons', label: _t('Protons'), num: true, aliases: ['proton'] },
  { k: 'neutrons', field: 'element_neutron_common', label: _t('Neutrons'), num: true, aliases: ['neutron', 'neutrón'] },
  { k: 'electrons', field: 'element_electrons', label: _t('Electrons'), num: true, aliases: ['electrons', 'elektroner', 'elektronen', 'electrones', 'électrons', 'elettroni', 'elétrons'] },
  { k: 'phase', field: 'element_phase', label: _t('Phase (STP)'), aliases: ['phase', 'state of matter', 'aggregationstillstånd', 'aggregatzustand', 'estado', 'état', 'stato', 'solid at', 'liquid at', 'gas at'] },
  { k: 'appearance', field: 'element_appearance', label: _t('Appearance'),
    aliases: ['appearance', 'look like', 'looks like', 'colour', 'color', 'utseende', 'färg', 'ser ut', 'aussehen', 'farbe', 'apariencia', 'apparence', 'couleur', 'aspetto', 'colore', 'aparência', 'cor'] },
  { k: 'year', field: 'element_year', label: _t('Year Discovered'),
    aliases: ['when was', 'what year', 'year', 'discovered', 'discovery', 'upptäckt', 'år', 'entdeckt', 'jahr', 'descubiert', 'découvert', 'scopert', 'descobert'] },
  { k: 'discoverer', field: 'element_discovered_name', label: _t('Discovered By'),
    aliases: ['who discovered', 'discovered by', 'discoverer', 'vem upptäckte', 'upptäckare', 'upptäckt av', 'wer entdeckte', 'entdecker', 'quién descubrió', 'qui a découvert', 'chi ha scoperto', 'quem descobriu'] },
  { k: 'config', field: 'element_electron_config', label: _t('Electron Configuration'), aliases: ['configuration', 'konfiguration', 'configuración', 'configurazione', 'configuração'] },
  { k: 'shells', field: 'element_shells_electrons', label: _t('Electrons per Shell'), aliases: ['shell', 'skal', 'schale', 'capa', 'couche', 'guscio', 'camada'] },
  { k: 'ion', field: 'element_ion_charge', label: _t('Ion Charge'), aliases: ['ion charge', 'jonladdning', 'ionenladung', 'carga iónica', 'charge ionique', 'carica ionica', 'carga iônica'] },
  { k: 'ie', field: 'element_ionization_energy1', label: _t('Ionization Energy'), num: true,
    aliases: ['ionization', 'ionisation', 'jonisering', 'ionisierung', 'ionización', 'ionizzazione', 'ionização'] },
  { k: 'radius', field: 'element_atomic_radius_e', label: _t('Atomic Radius (Empirical)'), num: true,
    aliases: ['atomic radius', 'radius', 'size', 'biggest atom', 'largest atom', 'smallest atom', 'atomradie', 'radie', 'atomradius', 'radio atómico', 'rayon atomique', 'raggio atomico', 'raio atômico'] },
  { k: 'covalent', field: 'element_covalent_radius', label: _t('Covalent Radius'), num: true, aliases: ['covalent', 'kovalent', 'covalente'] },
  { k: 'vdw', field: 'element_van_der_waals', label: _t('Van der Waals Radius'), num: true, aliases: ['van der waals'] },
  { k: 'electrical', field: 'electrical_type', label: _t('Electrical Type'), aliases: ['conductor', 'conduct', 'electrical type', 'ledare', 'leder', 'leiter', 'conductor', 'conducteur', 'conduttore', 'condutor'] },
  { k: 'resistivity', field: 'resistivity', label: _t('Electrical Resistivity'), num: true, aliases: ['resistivity', 'resistance', 'resistivitet', 'widerstand', 'resistividad', 'résistivité', 'resistività', 'resistividade'] },
  { k: 'magnetic', field: 'magnetic_type', label: _t('Magnetic Type'), aliases: ['magnet', 'magnéti', 'magnéti', 'magneti', 'magnéti'] },
  { k: 'superconducting', field: 'superconducting_point', label: _t('Superconducting Point'), num: true, aliases: ['superconduct', 'supraled', 'supraleit', 'superconduct', 'supracondu', 'supercondu'] },
  { k: 'fusion', field: 'element_fusion_heat', label: _t('Fusion Heat'), num: true, aliases: ['fusion heat', 'heat of fusion', 'smältvärme', 'schmelzwärme'] },
  { k: 'specific', field: 'element_specific_heat_capacity', label: _t('Specific Heat Capacity'), num: true, aliases: ['specific heat', 'heat capacity', 'värmekapacitet', 'wärmekapazität', 'calor específico', 'capacité thermique', 'calore specifico'] },
  { k: 'vaporization', field: 'element_vaporization_heat', label: _t('Vaporization Heat'), num: true, aliases: ['vaporization', 'vaporisation', 'ångbildningsvärme', 'verdampfung', 'vaporización', 'vaporizzazione', 'vaporização'] },
  { k: 'radioactive', field: 'radioactive', label: _t('Radioactive'), aliases: ['radioactiv', 'radioaktiv', 'radiactiv', 'radioattiv', 'radioativ'] },
  { k: 'block', field: 'element_block', label: _t('Block'), aliases: ['block', 'blocket', 'bloque', 'bloc', 'blocco', 'bloco'] },
  { k: 'group', field: 'element_group', label: _t('Group'), aliases: ['group', 'category', 'family', 'grupp', 'kategori', 'familj', 'gruppe', 'kategorie', 'grupo', 'categoría', 'groupe', 'famille', 'gruppo', 'famiglia'] },
  { k: 'cas', field: 'cas_number', label: _t('CAS Number'), aliases: ['cas'] },
  // PRO, as on the element page
  { k: 'mohs', pro: 'mohs_hardness', label: _t('Mohs Hardness'), num: true, aliases: ['hardness', 'hard', 'harder', 'hardest', 'mohs', 'hårdhet', 'hård', 'härte', 'dureza', 'dureté', 'durezza'] },
  { k: 'vickers', pro: 'vickers_hardness', label: _t('Vickers Hardness'), num: true, aliases: ['vickers'] },
  { k: 'brinell', pro: 'brinell_hardness', label: _t('Brinell Hardness'), num: true, aliases: ['brinell'] },
  { k: 'affinity', pro: 'electron_affinity', label: _t('Electron Affinity'), num: true, aliases: ['electron affinity', 'affinity', 'elektronaffinitet', 'affinität', 'afinidad', 'affinité', 'affinità', 'afinidade'] },
  { k: 'sound', pro: 'speed_of_sound_solid', label: _t('Speed of Sound (Solid)'), num: true, aliases: ['speed of sound', 'ljudhastighet', 'schallgeschwindigkeit', 'velocidad del sonido', 'vitesse du son'] },
  { k: 'curie', pro: 'curie_point', label: _t('Curie Point'), num: true, aliases: ['curie'] },
  { k: 'refractive', pro: 'refractive_index', label: _t('Refractive Index'), num: true, aliases: ['refractive', 'refraction', 'brytningsindex', 'brechungsindex', 'índice de refracción', "indice de réfraction"] },
];

/** Period and group (1–18) from the grid position; the f-block has no group number. */
function periodGroup(el) {
  if (el.row === 8) return [6, null];
  if (el.row === 9) return [7, null];
  if ((el.number >= 57 && el.number <= 71) || (el.number >= 89 && el.number <= 103)) return [el.row, null];
  return [el.row, el.col];
}

/** assets/ai/elements.json */
export function aiData(elements, spectrum = '') {
  return {
    spectrum, // the emission-spectrum image, {symbol} filled in by the browser
    fields: AI_FIELDS.map(({ field, ...f }) => f),
    elements: elements.map((el) => {
      const [period, group] = periodGroup(el);
      const v = {};
      for (const f of AI_FIELDS) if (f.field && present(el.raw[f.field])) v[f.k] = String(el.raw[f.field]);
      for (const kind of ['melting', 'boiling']) {
        const t = ['kelvin', 'fahrenheit'].map((u) => el.raw[`element_${kind}_${u}`]);
        if (present(t[0]) || present(t[1])) v[`${kind}_kf`] = t.map((x) => (present(x) ? String(x) : ''));
      }
      return {
        n: el.number, s: el.symbol, name: el.name, slug: el.slug, cat: el.category.key, r: el.row, c: el.col,
        period, group, v,
        d: present(el.raw.description) ? String(el.raw.description) : '', // translated and shortened in the browser
      };
    }),
  };
}
