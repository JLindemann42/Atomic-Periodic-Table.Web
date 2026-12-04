// Data files for the tools, written by the build:
//   assets/tool-data/elements.json    { symbol: { mass, name } } for the molar mass calculator and equation balancer
//   assets/tool-data/flashcards.json  the fields the flashcard games ask about
//   assets/pro/flashcards.json        { slug: {...} } fields only the PRO+ games use (PRO data, see data.mjs)
import { present } from './data.mjs';

const num = (v) => {
  const m = /-?\d+(?:\.\d+)?/.exec(String(v ?? '').replace(/,/g, ''));
  return m ? Number(m[0]) : null;
};
const val = (v) => (present(v) ? String(v).trim() : undefined);

export function toolElements(elements) {
  return Object.fromEntries(elements.map((el) => [el.symbol, { mass: num(el.raw.element_atomicmass), name: el.name }]));
}

function groupNo(el) {
  return el.row <= 7 && !(el.category.key === 'lanthanide' || el.category.key === 'actinide') ? el.col : undefined;
}
function valence(el) {
  const g = groupNo(el);
  if (!g || (g > 2 && g < 13)) return undefined;
  if (el.number === 2) return 2;
  return g <= 2 ? g : g - 10;
}

export function flashcardData(elements) {
  return elements.map((el) => {
    const e = el.raw;
    const full = { ...e, ...el.pro };
    return {
      slug: el.slug,
      name: el.name,
      symbol: el.symbol,
      number: String(el.number),
      group: el.category.label.replace(/s$/, ''),
      period: el.row <= 7 ? el.row : el.row - 2,
      groupNo: groupNo(el),
      valence: valence(el),
      year: val(e.element_year),
      discovered_by: val(e.element_discovered_name),
      appearance: val(e.element_appearance),
      electrical_type: val(e.electrical_type),
      radioactive: val(e.radioactive),
      atomic_mass: val(e.element_atomicmass),
      density: val(e.element_density),
      electronegativity: val(e.element_electronegativty),
      block: val(e.element_block),
      magnetic_type: val(e.magnetic_type),
      phase: val(e.element_phase),
      crystal_structure: val(e.crystal_structure),
      superconducting_point: val(e.superconducting_point),
      neutron_cross_section: val(e.neutron_cross_sectional),
      specific_heat_capacity: val(e.element_specific_heat_capacity),
      boiling_kelvin: val(e.element_boiling_kelvin),
      boiling_celsius: val(e.element_boiling_celsius),
      boiling_fahrenheit: val(e.element_boiling_fahrenheit),
      melting_kelvin: val(e.element_melting_kelvin),
      melting_celsius: val(e.element_melting_celsius),
      melting_fahrenheit: val(e.element_melting_fahrenheit),
      melting_k: val(e.element_melting_kelvin),
      boiling_k: val(e.element_boiling_kelvin),
      fusion_heat: val(e.element_fusion_heat),
      vaporization_heat: val(e.element_vaporization_heat),
      thermal_conductivity: val(e.thermal_conductivity),
      molar_volume: val(e.molar_volume),
      atomic_radius: val(e.element_atomic_radius_e),
      earth_crust: val(e.earth_crust),
      earth_soils: val(e.earth_soils),
      // The hazard games in level 35-39 that are not PRO+ ask these, as the apps do.
      health: val(full.health),
      flammability: val(full.flammability),
      isotopes: el.isotopes.map((i) => ({ name: i.name, n: val(i.n), decay: val(i.decay), halfLife: val(i.halfLife) })),
    };
  });
}

export function flashcardProData(elements) {
  return Object.fromEntries(
    elements.map((el) => {
      const p = el.pro;
      const out = {};
      for (const k of ['mohs_hardness', 'vickers_hardness', 'brinell_hardness', 'young_modulus', 'bulk_modulus', 'shear_modulus', 'instability']) {
        if (present(p[k])) out[k] = String(p[k]).trim();
      }
      if (present(p.health) && present(p.flammability) && present(p.instability)) out.nfpa_diamond = `${p.health} / ${p.flammability} / ${p.instability}`;
      return [el.slug, out];
    }),
  );
}
