// One page per element: ElementDetailsPage.xaml, at /elements/{slug}/.
import { html, raw, value, text, truncate, wikimediaImage, esc, isRaw } from '../format.mjs';

// Try the original once if a thumbnail fails, then hide the image's figure/section.
const IMG_ONERROR =
  "if(this.dataset.fallback&&this.src!==this.dataset.fallback){this.src=this.dataset.fallback}else{this.closest('figure,section').hidden=true}";
import { present } from '../data.mjs';
import { icon } from '../icons.mjs';
import { FAVORITE_PROPERTIES, DEFAULT_FAVORITES } from '../favorites.mjs';

/** Every non-PRO favorite-bar value for this element, pre-formatted. PRO ones come from the PRO file. */
function favoriteValues(el) {
  const out = {};
  for (const f of FAVORITE_PROPERTIES) {
    if (f.pro) continue;
    const v = el.raw[f.field];
    if (present(v)) out[f.key] = value(v).toString();
  }
  return out;
}

function favoriteBar(site, el) {
  const values = favoriteValues(el);
  const items = DEFAULT_FAVORITES.filter((k) => values[k]).map((k) => {
    const f = FAVORITE_PROPERTIES.find((p) => p.key === k);
    return html`<li class="fav-item" data-key="${k}"><span class="fav-label">${f.label}:</span> <span class="fav-value">${raw(values[k])}</span></li>`;
  });
  return html`<div class="favorite-bar card" data-favorite-bar>
      <ul class="fav-items" role="list" aria-label="Favorite properties" data-fav-items>${items}</ul>
      <button class="nav-btn fav-edit" type="button" data-action="edit-favorites" aria-label="Edit favorite properties" title="Edit favorite properties">${raw(icon('edit'))}</button>
      <script type="application/json" data-fav-values>${raw(JSON.stringify(values).replace(/</g, '\\u003c'))}</script>
    </div>`;
}

const objText = (o) =>
  o && typeof o === 'object'
    ? Object.entries(o)
        .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
        .join(', ')
    : o;

function temps(e, kind) {
  const c = e[`element_${kind}_celsius`];
  if (!present(c)) return undefined;
  // All three units, the one chosen in Settings (Default temperature unit) shown first: see .temps in styles.css.
  const parts = [['celsius', c], ['kelvin', e[`element_${kind}_kelvin`]], ['fahrenheit', e[`element_${kind}_fahrenheit`]]].filter(([, v]) => present(v));
  return raw(`<span class="temps">${parts.map(([u, v]) => `<span class="t-${u}">${esc(text(v))}</span>`).join('')}</span>`);
}

/**
 * Section definitions, in the order of the Windows details page. Rows with no data are dropped.
 * A row is [label, value], or P(label, id, value) for a PRO field: the static page shows "Requires PRO" and the
 * value is written to /assets/pro/{slug}.json under `id`, which account.js fills in for PRO users.
 */
const P = (label, id, v) => ({ label, id, v, pro: true });
const rowValue = (r) => (Array.isArray(r) ? r[1] : r.v);

function sections(el, site) {
  const e = el.raw;
  const p = el.pro;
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
        P('Electron Affinity', 'electron_affinity', p.electron_affinity),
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
        P('Curie Point', 'curie_point', p.curie_point),
        P('Néel Point', 'neel_point', p.neel_point),
        P('Refractive Index', 'refractive_index', p.refractive_index),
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
        ? html`<details class="subtable" id="isotopes"><summary>Isotopes (${el.isotopes.length})</summary>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th scope="col">Isotope</th><th scope="col">Z</th><th scope="col">N</th><th scope="col">Half-life</th><th scope="col">Decay</th></tr></thead>
            <tbody>${el.isotopes.map((i) => html`<tr><th scope="row">${i.name}</th><td>${i.z}</td><td>${i.n}</td><td>${value(i.halfLife)}</td><td>${value(i.decay)}</td></tr>`)}</tbody>
          </table></div></details>`
        : '',
    },
    {
      id: 'hardness',
      title: 'Hardness Properties',
      rows: [
        P('Mohs Hardness', 'mohs_hardness', p.mohs_hardness),
        P('Vickers Hardness', 'vickers_hardness', p.vickers_hardness),
        P('Brinell Hardness', 'brinell_hardness', p.brinell_hardness),
      ],
    },
    {
      id: 'additional',
      title: 'Additional Properties',
      rows: [
        P('Speed of Sound (Solid)', 'speed_of_sound_solid', p.speed_of_sound_solid),
        P('Speed of Sound (Liquid)', 'speed_of_sound_liquid', p.speed_of_sound_liquid),
        P('Speed of Sound (Gas)', 'speed_of_sound_gas', p.speed_of_sound_gas),
        P("Poisson's Ratio", 'poisson_ratio', p.poisson_ratio),
        P("Young's Modulus", 'young_modulus', p.young_modulus),
        P('Bulk Modulus', 'bulk_modulus', p.bulk_modulus),
        P('Shear Modulus', 'shear_modulus', p.shear_modulus),
      ],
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
    {
      id: 'hazard',
      title: 'Hazard of Materials (NFPA 704)',
      rows: [
        P('Health Hazard', 'health', p.health),
        P('Fire Hazard', 'flammability', p.flammability),
        P('Reactivity', 'instability', p.instability),
        P('Specific Hazard', 'special', p.special),
      ],
    },
    {
      id: 'grid',
      title: 'Grid Properties',
      rows: [
        ['Crystal Structure', e.crystal_structure],
        ['Lattice Constants', objText(e.lattice_constants)],
        P('Space Group', 'space_group', present(p.space_group_name) ? `${p.space_group_name}${present(p.space_group_number) ? ` (No. ${p.space_group_number})` : ''}` : undefined),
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
    .map((s) => {
      const rows = s.rows.filter((r) => present(rowValue(r)));
      return { ...s, rows, proOnly: rows.length > 0 && rows.every((r) => r.pro) };
    })
    .filter((s) => s.rows.length || s.extra);
}

function row(site, r) {
  if (!r.pro) return html`<div><dt>${r[0]}</dt><dd>${isRaw(r[1]) ? r[1] : value(r[1])}</dd></div>`;
  return html`<div class="pro-row" data-pro="${r.id}"><dt>${r.label}</dt>
    <dd><a class="pro-lock" href="${site.href('pro/')}">${raw(icon('lock', 'icon icon-inline'))} Requires PRO</a></dd></div>`;
}

/** PRO values for one element, pre-formatted as HTML, keyed by row id. Written to /assets/pro/{slug}.json. */
export function elementProJson(site, el) {
  const out = {};
  for (const s of sections(el, site)) for (const r of s.rows) if (r.pro) out[r.id] = value(r.v).toString();
  return { tier: 'pro', values: out };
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
  <article class="element" data-slug="${el.slug}" data-number="${el.number}" data-pro-src="${site.href(`assets/pro/${el.slug}.json`)}" data-element-code="${present(el.code) ? el.code : ''}">
    <div class="element-actions">
      ${el.isotopes.length ? html`<a class="btn" href="${site.href(`tables/isotopes/${el.slug}/`)}">Isotopes</a>` : ''}
      ${present(e.wikilink) ? html`<a class="btn" href="${e.wikilink}" rel="noopener" target="_blank">Wikipedia</a>` : ''}
      <span class="spacer"></span>
      ${present(el.code) ? html`<button class="btn" type="button" data-action="open-notes" data-notes-button>${raw(icon('note'))}<span>Notes</span></button>` : ''}
    </div>

    ${favoriteBar(site, el)}

    <section class="card overview" id="overview" aria-labelledby="h-overview">
      <h2 id="h-overview">Overview</h2>
      <div class="overview-top">
        ${image
          ? html`<figure class="overview-img"><img src="${image}" data-fallback="${imageFallback}" alt="${`Sample of ${el.name}`}" width="120" height="120" loading="eager" decoding="async" onerror="${IMG_ONERROR}"></figure>`
          : html`<div class="overview-img overview-tile cat-${el.category.key}" aria-hidden="true"><span>${el.symbol}</span></div>`}
        <div class="overview-desc">
          <h3>Description:</h3>
          <p class="description">${present(e.description) ? e.description : description}</p>
        </div>
      </div>
      <dl class="stacked">
        ${[
          ['Year Discovered', e.element_year],
          ['Discovered By', e.element_discovered_name],
          ['Group', e.element_group],
          ['Appearance', e.element_appearance],
          ['Electrons', e.element_electrons],
        ]
          .filter(([, v]) => present(v))
          .map(([k, v]) => html`<div><dt>${k}:</dt><dd>${value(v)}</dd></div>`)}
      </dl>
      <div class="isotope-box">
        <h3>Most Common Isotope</h3>
        <div class="particles">
          <div><span>Electrons</span><span class="particle-n">${value(e.element_electrons)}</span></div>
          <div><span>Protons</span><span class="particle-n">${value(e.element_protons)}</span></div>
          <div><span>Neutrons</span><span class="particle-n">${value(e.element_neutron_common)}</span></div>
        </div>
      </div>
      ${image ? html`<p class="source">Image: Wikimedia Commons${present(e.wikilink) ? raw(' · Description: ') : ''}${present(e.wikilink) ? html`<a href="${e.wikilink}" rel="noopener" target="_blank">Wikipedia</a>` : ''}</p>` : ''}
    </section>

    ${present(el.code)
      ? html`<dialog class="dialog" data-notes data-notes-dialog aria-labelledby="notes-title">
          <form method="dialog" class="dialog-body">
            <h2 id="notes-title">${`${el.name} Notes`}</h2>
            <label class="visually-hidden" for="note-text">${`Your notes on ${el.name}`}</label>
            <textarea id="note-text" class="note-text" rows="7" placeholder="${`Write your own notes about ${el.name}…`}" data-note-input></textarea>
            <p class="note-status muted small" data-note-status>Saved on this device.</p>
            <div class="dialog-buttons">
              <button class="btn btn-accent" type="submit" value="save" data-action="save-notes">Save</button>
              <button class="btn" type="submit" value="cancel">Cancel</button>
            </div>
          </form>
        </dialog>`
      : ''}

    <dialog class="dialog" data-favorites-dialog aria-labelledby="fav-title">
      <form method="dialog" class="dialog-body">
        <h2 id="fav-title">Select Favorite Properties</h2>
        <div class="fav-choices" data-fav-choices></div>
        <p class="muted small" data-fav-status></p>
        <div class="dialog-buttons">
          <button class="btn btn-accent" type="submit" value="save" data-action="save-favorites">Save</button>
          <button class="btn" type="submit" value="cancel">Cancel</button>
        </div>
      </form>
    </dialog>

    <div class="cards">
      ${secs.filter((s) => s.id !== 'overview').map(
        (s) => html`<section class="card" id="${s.id}" aria-labelledby="h-${s.id}">
          <h2 id="h-${s.id}">${s.title}${s.proOnly ? raw(' <span class="tier-badge" data-pro-badge>PRO</span>') : ''}</h2>
          <dl class="props">${s.rows.map((r) => row(site, r))}</dl>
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
      ...secs.flatMap((s) => s.rows.filter((r) => !r.pro).map(([k, v]) => [k, text(v)])),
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
    bodyClass: 'page-element',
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
