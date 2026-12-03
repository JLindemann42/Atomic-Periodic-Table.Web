// One page per element: ElementDetailsPage.xaml, at /elements/{slug}/.
import { html, raw, value, text, truncate, wikimediaImage } from '../format.mjs';

// Try the original once if a thumbnail fails, then hide the image's figure/section.
const IMG_ONERROR =
  "if(this.dataset.fallback&&this.src!==this.dataset.fallback){this.src=this.dataset.fallback}else{this.closest('figure,section').hidden=true}";
import { present } from '../data.mjs';
import { icon } from '../icons.mjs';

const objText = (o) =>
  o && typeof o === 'object'
    ? Object.entries(o)
        .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
        .join(', ')
    : o;

function temps(e, kind) {
  const c = e[`element_${kind}_celsius`];
  if (!present(c)) return undefined;
  return [c, e[`element_${kind}_kelvin`], e[`element_${kind}_fahrenheit`]]
    .filter(present)
    .map((v) => text(v))
    .join(' · ');
}

/** Section definitions, in the order of the Windows details page. Rows with no data are dropped. */
function sections(el, site) {
  const e = el.raw;
  const states = (v, sign) => (present(v) ? String(v).trim().split(/[\s,]+/) : []).map((n) => (n === '0' ? '0' : sign + n));
  const ox = [...new Set([...states(e.oxidation_state_pos, '+'), ...states(e.oxidation_state_neg, '−')])].join(', ');
  return [
    {
      id: 'overview',
      title: 'Overview',
      rows: [
        ['Year Discovered', e.element_year],
        ['Discovered By', e.element_discovered_name],
        ['Group', e.element_group],
        ['Appearance', e.element_appearance],
      ],
    },
    {
      id: 'properties',
      title: 'Properties',
      rows: [
        ['Atomic Number', e.element_atomic_number],
        ['Atomic Weight (Relative Atomic Mass)', e.element_atomicmass],
        ['Density', e.element_density],
        ['Electronegativity (Pauling)', e.element_electronegativty],
        ['Electronegativity (Allen)', e.electronegativity_allen],
        ['Block', e.element_block],
        ['Electrons per Shell', e.element_shells_electrons && String(e.element_shells_electrons).replace(/\s*[A-Z]0\b/g, '')],
      ],
    },
    {
      id: 'temperatures',
      title: 'Temperatures',
      rows: [
        ['Boiling Point', temps(e, 'boiling')],
        ['Melting Point', temps(e, 'melting')],
      ],
    },
    {
      id: 'atomic',
      title: 'Atomic Properties',
      rows: [
        ['Oxidation States', ox],
        ['Electron Configuration', e.element_electron_config],
        ['Ion Charge', e.element_ion_charge],
        ['Electron Affinity', e.electron_affinity],
        ['Atomic Radius (Empirical)', e.element_atomic_radius_e],
        ['Atomic Radius (Calculated)', e.element_atomic_radius],
        ['Covalent Radius', e.element_covalent_radius],
        ['Van der Waals Radius', e.element_van_der_waals],
        ['Work Function', e.work_function],
      ],
      extra: el.ionizationEnergies.length
        ? html`<details class="subtable"><summary>Ionization Energies (${el.ionizationEnergies.length})</summary>
            <ol class="ion-list">${el.ionizationEnergies.map((v) => html`<li>${value(v)}</li>`)}</ol></details>`
        : '',
    },
    {
      id: 'electromagnetic',
      title: 'Electromagnetic Properties',
      rows: [
        ['Electrical Type', e.electrical_type],
        ['Electrical Resistivity', e.resistivity],
        ['Magnetic Type', e.magnetic_type],
        ['Superconducting Point', present(e.superconducting_point) ? `${e.superconducting_point} K` : undefined],
        ['Curie Point', e.curie_point],
        ['Néel Point', e.neel_point],
        ['Refractive Index', e.refractive_index],
      ],
    },
    {
      id: 'thermodynamic',
      title: 'Thermodynamic Properties',
      rows: [
        ['Phase (STP)', e.element_phase],
        ['Fusion Heat', e.element_fusion_heat],
        ['Specific Heat Capacity', e.element_specific_heat_capacity],
        ['Vaporization Heat', e.element_vaporization_heat],
        ['Molar Heat Capacity', e.molar_heat_capacity],
        ['Molar Volume', e.molar_volume],
        ['Thermal Conductivity', e.thermal_conductivity],
        ['Thermal Expansion', e.thermal_expansion],
      ],
    },
    {
      id: 'nuclear',
      title: 'Nuclear Properties',
      rows: [
        ['Radioactive', e.radioactive],
        ['Neutron Cross Section', e.neutron_cross_sectional],
        ['Known Isotopes', el.isotopes.length || undefined],
      ],
      extra: el.isotopes.length
        ? html`<details class="subtable"><summary>Isotopes (${el.isotopes.length})</summary>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th scope="col">Isotope</th><th scope="col">Z</th><th scope="col">N</th><th scope="col">Half-life</th><th scope="col">Decay</th></tr></thead>
            <tbody>${el.isotopes.map((i) => html`<tr><th scope="row">${i.name}</th><td>${i.z}</td><td>${i.n}</td><td>${value(i.halfLife)}</td><td>${value(i.decay)}</td></tr>`)}</tbody>
          </table></div></details>`
        : '',
    },
    // PRO sections in the Windows app: labels only, no values (the data is stripped in data.mjs).
    { id: 'hardness', title: 'Hardness Properties', comingSoon: ['Mohs Hardness', 'Vickers Hardness', 'Brinell Hardness'] },
    {
      id: 'additional',
      title: 'Additional Properties',
      comingSoon: ['Speed of Sound', "Poisson's Ratio", "Young's Modulus", 'Bulk Modulus', 'Shear Modulus'],
    },
    {
      id: 'abundance',
      title: 'Abundance',
      rows: [
        // Units as the Windows app shows them.
        ["In Earth's Crust", unit(e.earth_crust, 'mg/kg (ppm)')],
        ["In Earth's Soil", unit(e.earth_soils, 'mg/kg (ppm)')],
        ['In Urban Soil', unit(e.urban_soils, 'mg/kg (ppm)')],
        ['In Crustal Rocks', unit(e.crustal_rocks, 'μg/l')],
        ['In Sea Water', unit(e.sea_water, 'mg/kg (ppm)')],
        ['In Sun', unit(e.sun, 'atoms per 10^6 atoms of silicon')],
        ['In Solar System', unit(e.solar_system, 'atoms per 10^6 atoms of silicon')],
        ['In Meteorites', e.meteorites],
        ['In Human Body', e.human_body],
      ],
    },
    { id: 'hazard', title: 'Hazard of Materials', comingSoon: ['Health Hazard', 'Fire Hazard', 'Reactivity', 'Specific Hazard'] },
    {
      id: 'grid',
      title: 'Grid Properties',
      rows: [
        ['Crystal Structure', e.crystal_structure],
        ['Lattice Constants', objText(e.lattice_constants)],
        ['Space Group', present(e.space_group_name) ? `${e.space_group_name}${present(e.space_group_number) ? ` (No. ${e.space_group_number})` : ''}` : undefined],
        ['Debye Temperature', objText(e.debye_temperature)],
      ],
    },
    {
      id: 'others',
      title: 'Others',
      rows: [
        ['CAS Number', e.cas_number],
        ['EC Number', e.eg_number],
      ],
    },
  ]
    .map((s) => ({ ...s, rows: (s.rows || []).filter(([, v]) => present(v)) }))
    .filter((s) => s.rows.length || s.extra || s.comingSoon);
}

const unit = (v, u) => (present(v) ? `${v} ${u}` : undefined);

export function elementPage(site, el, elements) {
  const e = el.raw;
  const prev = elements[el.number - 2];
  const next = elements[el.number];
  const secs = sections(el, site);
  const mass = text(e.element_atomicmass);
  const description = truncate(
    `${el.name} (${el.symbol}) is element ${el.number} of the periodic table${mass ? `, atomic weight ${mass}` : ''}, in the ${el.category.label.toLowerCase()} group. ` +
      `Properties, electron configuration, isotopes and more.`,
    160,
  );
  const crumbs = [
    { label: 'Periodic Table', path: '' },
    { label: 'Elements', path: 'elements/' },
    { label: el.name, path: `elements/${el.slug}/` },
  ];
  const photo = present(e.link) ? wikimediaImage(e.link, 960) : null;
  const image = photo?.src;
  const imageFallback = photo?.original;
  const model = present(e.element_model) ? wikimediaImage(e.element_model, 500) : null;

  const body = html`
  <article class="element" data-number="${el.number}">
    <div class="hero card">
      <div class="hero-tile cat-${el.category.key}" aria-hidden="true">
        <span class="tile-num">${el.number}</span><span class="tile-sym">${el.symbol}</span><span class="tile-name">${el.name}</span>
        <span class="tile-mass">${text(e.element_atomicmass)}</span>
      </div>
      <div class="hero-text">
        <dl class="quick">
          <div><dt>Symbol</dt><dd>${el.symbol}</dd></div>
          <div><dt>Atomic number</dt><dd>${el.number}</dd></div>
          <div><dt>Atomic weight</dt><dd>${value(e.element_atomicmass)}</dd></div>
          <div><dt>Group</dt><dd>${el.category.label}</dd></div>
          <div><dt>Phase (STP)</dt><dd>${value(e.element_phase)}</dd></div>
          <div><dt>Electron configuration</dt><dd>${value(e.element_electron_config)}</dd></div>
        </dl>
        <div class="particles" aria-label="Particles">
          <div><span class="particle-n">${value(e.element_electrons)}</span><span>Electrons</span></div>
          <div><span class="particle-n">${value(e.element_protons)}</span><span>Protons</span></div>
          <div><span class="particle-n">${value(e.element_neutron_common)}</span><span>Neutrons</span></div>
        </div>
      </div>
      ${image ? html`<figure class="hero-img"><img src="${image}" data-fallback="${imageFallback}" alt="${`Sample of ${el.name}`}" loading="eager" decoding="async" onerror="${IMG_ONERROR}"><figcaption>Image: Wikimedia Commons</figcaption></figure>` : ''}
    </div>

    ${present(e.description)
      ? html`<section class="card" id="description" aria-labelledby="h-description">
          <h2 id="h-description">Description</h2>
          <p class="description">${e.description}</p>
          ${present(e.wikilink) ? html`<p class="source">Source: <a href="${e.wikilink}" rel="noopener" target="_blank">Wikipedia${raw(icon('external', 'icon icon-inline'))}</a></p>` : ''}
        </section>`
      : ''}

    <div class="cards">
      ${secs.map(
        (s) => html`<section class="card" id="${s.id}" aria-labelledby="h-${s.id}">
          <h2 id="h-${s.id}">${s.title}${s.comingSoon ? raw(' <span class="soon">Coming soon</span>') : ''}</h2>
          <dl class="props">
            ${s.rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${value(v)}</dd></div>`)}
            ${(s.comingSoon || []).map((k) => html`<div class="coming-soon"><dt>${k}</dt><dd>(coming soon)</dd></div>`)}
          </dl>
          ${s.extra || ''}
        </section>`,
      )}
      <section class="card" id="spectrum" aria-labelledby="h-spectrum">
        <h2 id="h-spectrum">Emission Spectrum</h2>
        <img class="spectrum" src="${site.config.emissionSpectrumUrl(el.symbol)}" alt="${`Emission spectrum of ${el.name}`}" loading="lazy" decoding="async" onerror="this.closest('section').hidden=true">
      </section>
      ${model
        ? html`<section class="card" id="model" aria-labelledby="h-model">
            <h2 id="h-model">Electron Shell Model</h2>
            <img class="shell-model" src="${model.src}" data-fallback="${model.original}" alt="${`Electron shell diagram of ${el.name}: ${text(e.element_shells_electrons)}`}" loading="lazy" decoding="async" onerror="${IMG_ONERROR}">
          </section>`
        : ''}
    </div>

    <nav class="pager" aria-label="Adjacent elements">
      ${prev ? html`<a class="btn" rel="prev" href="${site.href(`elements/${prev.slug}/`)}">← ${prev.number}. ${prev.name}</a>` : raw('<span></span>')}
      ${next ? html`<a class="btn" rel="next" href="${site.href(`elements/${next.slug}/`)}">${next.number}. ${next.name} →</a>` : ''}
    </nav>
    <p class="data-note">Data: <a href="${site.config.dataRepo}">Atomic-Shared-Data</a> ·
      Machine-readable: <a href="${site.href(`elements/${el.slug}/data.json`)}">JSON</a></p>
  </article>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ChemicalSubstance',
    '@id': site.abs(`elements/${el.slug}/`) + '#element',
    name: el.name,
    alternateName: el.symbol,
    url: site.abs(`elements/${el.slug}/`),
    description: present(e.description) ? truncate(e.description, 500) : description,
    image,
    sameAs: present(e.wikilink) ? [e.wikilink] : undefined,
    identifier: present(e.cas_number) ? { '@type': 'PropertyValue', propertyID: 'CAS', value: e.cas_number } : undefined,
    additionalProperty: [
      ['Atomic number', el.number],
      ['Symbol', el.symbol],
      ...secs.flatMap((s) => s.rows.map(([k, v]) => [k, text(v)])),
    ].map(([name, v]) => ({ '@type': 'PropertyValue', name, value: v })),
  };

  return {
    path: `elements/${el.slug}/`,
    title: `${el.name} (${el.symbol}) – Element ${el.number}`,
    heading: el.name,
    description,
    breadcrumbs: crumbs,
    image,
    navKey: '',
    alternateJson: site.href(`elements/${el.slug}/data.json`),
    jsonLd,
    body,
  };
}

/** Clean, documented JSON for one element (served next to its page). */
export function elementJson(site, el) {
  const { element_code, ...data } = el.raw;
  return {
    name: el.name,
    symbol: el.symbol,
    atomicNumber: el.number,
    category: el.category.label,
    url: site.abs(`elements/${el.slug}/`),
    source: site.config.dataRepo,
    data,
  };
}
