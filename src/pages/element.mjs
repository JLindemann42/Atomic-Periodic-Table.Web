// One page per element: ElementDetailsPage.xaml, at /elements/{slug}/.
import { html, raw, value, text, truncate, wikimediaImage, esc, isRaw } from '../format.mjs';

// Try the original once if a thumbnail fails, then hide the image's figure/section.
const IMG_ONERROR =
  "if(this.dataset.fallback&&this.src!==this.dataset.fallback){this.src=this.dataset.fallback}else{this.closest('figure,section').hidden=true}";
// The same inside a card: on failure only the picture goes.
const IMG_ONERROR_INLINE =
  "if(this.dataset.fallback&&this.src!==this.dataset.fallback){this.src=this.dataset.fallback}else{this.remove()}";
import { present } from '../data.mjs';
import { icon } from '../icons.mjs';
import { SIZE, START, wireframe } from '../static/crystal.js';
import { FAVORITE_PROPERTIES, DEFAULT_FAVORITES } from '../favorites.mjs';
import { _t } from '../i18n.mjs';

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
  const t = site.t;
  const values = favoriteValues(el);
  const items = DEFAULT_FAVORITES.filter((k) => values[k]).map((k) => {
    const f = FAVORITE_PROPERTIES.find((p) => p.key === k);
    return html`<li class="fav-item" data-key="${k}"><span class="fav-label">${t(f.label)}:</span> <span class="fav-value">${raw(values[k])}</span></li>`;
  });
  return html`<div class="favorite-bar card" data-favorite-bar>
      <ul class="fav-items" role="list" aria-label="${t('Favorite properties')}" data-fav-items>${items}</ul>
      <button class="nav-btn fav-edit" type="button" data-action="edit-favorites" aria-label="${t('Edit favorite properties')}" title="${t('Edit favorite properties')}">${raw(icon('edit'))}</button>
      <script type="application/json" data-fav-values>${raw(JSON.stringify(values).replace(/</g, '\\u003c'))}</script>
    </div>`;
}

// Labels inside a value (Debye temperature): low_temperature_limit, room_temperature.
const DATA_LABELS = { low_temperature_limit: _t('low temperature limit'), room_temperature: _t('room temperature') };
/** "a: 3.6 Å, c: 5.9 Å", without the parts that have no value; undefined when none has. */
export const objText = (o, t = (x) => x) =>
  o && typeof o === 'object'
    ? Object.entries(o)
        .filter(([, v]) => present(v))
        .map(([k, v]) => `${DATA_LABELS[k] ? t(DATA_LABELS[k]) : k.replace(/_/g, ' ')}: ${v}`)
        .join(', ') || undefined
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
const rowValue = (r) => (Array.isArray(r) ? r[1] : r.html !== undefined ? r.html : r.v);
/** A row with its own markup (a picture, a sub-table) at its place in the card, as in the apps. */
const H = (markup) => ({ html: markup });

function sections(el, site) {
  const t = site.t;
  const e = el.raw;
  const p = el.pro;
  const model = present(e.element_model) ? wikimediaImage(e.element_model, 500) : null;
  const shells = present(e.element_shells_electrons) ? String(e.element_shells_electrons).replace(/\s*[A-Z]0\b/g, '') : undefined;
  // Every state is one digit, so each digit is one: germanium's are written "4 3 2 10".
  const states = (v, sign) => (present(v) ? String(v).match(/\d/g) || [] : []).map((n) => (n === '0' ? '0' : sign + n));
  const ox = [...new Set([...states(e.oxidation_state_pos, '+'), ...states(e.oxidation_state_neg, '−')])].join(', ');
  return [
    {
      id: 'overview',
      title: t('Overview'),
      rows: [
        [t('Year Discovered'), e.element_year],
        [t('Discovered By'), e.element_discovered_name],
        [t('Group'), e.element_group],
        [t('Appearance'), e.element_appearance],
      ],
    },
    {
      id: 'properties',
      title: t('Properties'),
      rows: [
        [t('Atomic Number'), e.element_atomic_number],
        [t('Atomic Weight (Relative Atomic Mass)'), e.element_atomicmass],
        [t('Density'), e.element_density],
        [t('Electronegativity (Pauling)'), e.element_electronegativty],
        [t('Electronegativity (Allen)'), e.electronegativity_allen],
        [t('Block'), e.element_block],
        H(html`<div class="spectrum-row"><dt>${t('Emission Spectrum')}</dt>
          <dd><img class="spectrum" src="${site.config.emissionSpectrumUrl(el.symbol)}" alt="${t('Emission spectrum of {name}', { name: el.name })}" loading="lazy" decoding="async" onerror="this.closest('.spectrum-row').hidden=true"></dd></div>`),
      ],
    },
    {
      id: 'temperatures',
      title: t('Temperatures'),
      rows: [
        [t('Boiling Point'), temps(e, 'boiling')],
        [t('Melting Point'), temps(e, 'melting')],
      ],
    },
    {
      id: 'atomic',
      title: t('Atomic Properties'),
      rows: [
        shells || model
          ? H(html`<div class="shell-row"><dt>${t('Electrons per Shell')}</dt><dd>${shells ? value(shells) : ''}
              ${model ? html`<img class="shell-model" src="${model.src}" data-fallback="${model.original}" alt="${t('Electron shell diagram of {name}', { name: el.name }) + (shells ? ': ' + text(shells) : '')}" loading="lazy" decoding="async" onerror="${IMG_ONERROR_INLINE}">` : ''}</dd></div>`)
          : [t('Electrons per Shell'), undefined],
        [t('Oxidation States'), ox],
        [t('Electron Configuration'), e.element_electron_config],
        [t('Ion Charge'), e.element_ion_charge],
        el.ionizationEnergies.length
          ? H(html`<div data-row="ion"><dt>${t('Ionization Energies')}</dt><dd><details class="subtable"><summary>${t('Ionization Energies')} (${el.ionizationEnergies.length})</summary>
            <ol class="ion-list">${el.ionizationEnergies.map((v) => html`<li>${value(v)}</li>`)}</ol></details>
            <a class="btn btn-small ion-link" href="${site.href(`tables/ionization-energies/${el.slug}/`)}">${t('Ionization Energies')} ›</a></dd></div>`)
          : [t('Ionization Energies'), undefined],
        [t('Atomic Radius (Empirical)'), e.element_atomic_radius_e],
        [t('Atomic Radius (Calculated)'), e.element_atomic_radius],
        [t('Covalent Radius'), e.element_covalent_radius],
        [t('Van der Waals Radius'), e.element_van_der_waals],
        P(t('Electron Affinity'), 'electron_affinity', p.electron_affinity),
        [t('Work Function'), e.work_function],
      ],
    },
    {
      id: 'electromagnetic',
      title: t('Electromagnetic Properties'),
      rows: [
        [t('Electrical Type'), e.electrical_type],
        [t('Electrical Resistivity'), e.resistivity],
        [t('Magnetic Type'), e.magnetic_type],
        [t('Superconducting Point'), present(e.superconducting_point) ? `${e.superconducting_point} K` : undefined],
        P(t('Curie Point'), 'curie_point', p.curie_point),
        P(t('Néel Point'), 'neel_point', p.neel_point),
        P(t('Refractive Index'), 'refractive_index', p.refractive_index),
      ],
    },
    {
      id: 'thermodynamic',
      title: t('Thermodynamic Properties'),
      rows: [
        [t('Phase (STP)'), e.element_phase],
        [t('Fusion Heat'), e.element_fusion_heat],
        [t('Specific Heat Capacity'), e.element_specific_heat_capacity],
        [t('Vaporization Heat'), e.element_vaporization_heat],
        [t('Molar Heat Capacity'), e.molar_heat_capacity],
        [t('Molar Volume'), e.molar_volume],
        [t('Thermal Conductivity'), e.thermal_conductivity],
        [t('Thermal Expansion'), e.thermal_expansion],
      ],
    },
    {
      id: 'nuclear',
      title: t('Nuclear Properties'),
      rows: [
        [t('Radioactive'), e.radioactive],
        [t('Known Isotopes'), el.isotopes.length || undefined],
        [t('Neutron Cross Section'), e.neutron_cross_sectional],
      ],
      extra: el.isotopes.length
        ? html`<details class="subtable" id="isotopes"><summary>${t('Isotopes')} (${el.isotopes.length})</summary>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th scope="col">${t('Isotope')}</th><th scope="col">Z</th><th scope="col">N</th><th scope="col">${t('Half-life')}</th><th scope="col">${t('Decay')}</th></tr></thead>
            <tbody>${el.isotopes.map((i) => html`<tr><th scope="row">${i.name}</th><td>${i.z}</td><td>${i.n}</td><td>${value(i.halfLife)}</td><td>${value(i.decay)}</td></tr>`)}</tbody>
          </table></div></details>`
        : '',
    },
    {
      id: 'hardness',
      title: t('Hardness Properties'),
      rows: [
        P(t('Mohs Hardness'), 'mohs_hardness', p.mohs_hardness),
        P(t('Vickers Hardness'), 'vickers_hardness', p.vickers_hardness),
        P(t('Brinell Hardness'), 'brinell_hardness', p.brinell_hardness),
      ],
    },
    {
      id: 'additional',
      title: t('Additional Properties'),
      rows: [
        P(t('Speed of Sound (Solid)'), 'speed_of_sound_solid', p.speed_of_sound_solid),
        P(t('Speed of Sound (Liquid)'), 'speed_of_sound_liquid', p.speed_of_sound_liquid),
        P(t('Speed of Sound (Gas)'), 'speed_of_sound_gas', p.speed_of_sound_gas),
        P(t("Poisson's Ratio"), 'poisson_ratio', p.poisson_ratio),
        P(t("Young's Modulus"), 'young_modulus', p.young_modulus),
        P(t('Bulk Modulus'), 'bulk_modulus', p.bulk_modulus),
        P(t('Shear Modulus'), 'shear_modulus', p.shear_modulus),
      ],
    },
    {
      id: 'abundance',
      title: t('Abundance'),
      rows: [
        // Units as the Windows app shows them.
        [t("In Earth's Crust"), unit(e.earth_crust, 'mg/kg (ppm)')],
        [t("In Earth's Soil"), unit(e.earth_soils, 'mg/kg (ppm)')],
        [t('In Urban Soil'), unit(e.urban_soils, 'mg/kg (ppm)')],
        [t('In Crustal Rocks'), unit(e.crustal_rocks, 'mg/kg (ppm)')],
        [t('In Sea Water'), unit(e.sea_water, 'μg/l')],
        [t('In Sun'), unit(e.sun, t('atoms per 10^6 atoms of silicon'))],
        [t('In Solar System'), unit(e.solar_system, t('atoms per 10^6 atoms of silicon'))],
        [t('In Meteorites'), e.meteorites],
        [t('In Human Body'), e.human_body],
      ],
    },
    {
      id: 'grid',
      title: t('Grid Properties'),
      rows: [
        [t('Crystal Structure'), e.crystal_structure],
        [t('Lattice Constants'), objText(e.lattice_constants, t)],
        [t('Debye Temperature'), objText(e.debye_temperature, t)],
        P(t('Space Group'), 'space_group', present(p.space_group_name) ? `${p.space_group_name}${present(p.space_group_number) ? ` (${t('No.')} ${p.space_group_number})` : ''}` : undefined),
      ],
      extra: el.crystal
        ? html`<div class="crystal" data-crystal="${el.crystal}" role="img" aria-label="${t('Crystal Structure')}"><svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true"><path d="${wireframe(el.crystal, START.yaw, START.pitch)}"/></svg></div>`
        : undefined,
    },
    {
      id: 'hazard',
      title: t('Hazard of Materials (NFPA 704)'),
      rows: [
        P(t('Fire Hazard'), 'flammability', p.flammability),
        P(t('Health Hazard'), 'health', p.health),
        P(t('Reactivity'), 'instability', p.instability),
        P(t('Specific Hazard'), 'special', p.special),
      ],
    },
    {
      id: 'others',
      title: t('Others'),
      rows: [
        [t('CAS Number'), e.cas_number],
        [t('EC Number'), e.eg_number],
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
  if (r.html !== undefined) return r.html;
  if (!r.pro) return html`<div data-row="${r[0]}"><dt>${r[0]}</dt><dd>${isRaw(r[1]) ? r[1] : value(r[1])}</dd></div>`;
  return html`<div class="pro-row" data-pro="${r.id}" data-row="${r.id}"><dt>${r.label}</dt>
    <dd><a class="pro-lock" href="${site.href('pro/')}">${raw(icon('lock', 'icon icon-inline'))} ${site.t('Requires PRO')}</a></dd></div>`;
}

/** PRO values for one element, pre-formatted as HTML, keyed by row id. Written to /assets/pro/{slug}.json. */
export function elementProJson(site, el) {
  const out = {};
  for (const s of sections(el, site)) for (const r of s.rows) if (r.pro) out[r.id] = value(r.v).toString();
  return { tier: 'pro', values: out };
}

const unit = (v, u) => (present(v) ? `${v} ${u}` : undefined);

export function elementPage(site, el, elements) {
  const t = site.t;
  const e = el.raw;
  const prev = elements[el.number - 2];
  const next = elements[el.number];
  const secs = sections(el, site);
  const mass = text(e.element_atomicmass);
  const description = truncate(
    (mass
      ? t('{name} ({symbol}) is element {number} of the periodic table, atomic weight {mass}, in the {group} group.', { name: el.name, symbol: el.symbol, number: el.number, mass, group: el.category.label.toLowerCase() })
      : t('{name} ({symbol}) is element {number} of the periodic table, in the {group} group.', { name: el.name, symbol: el.symbol, number: el.number, group: el.category.label.toLowerCase() })) +
      ' ' + t('Properties, electron configuration, isotopes and more.'),
    160,
  );
  const crumbs = [
    { label: t('Periodic Table'), path: '' },
    { label: el.name, path: `elements/${el.slug}/` },
  ];
  const photo = present(e.link) ? wikimediaImage(e.link, 960) : null;
  const image = photo?.src;
  const imageFallback = photo?.original;

  const body = html`
  <article class="element" data-slug="${el.slug}" data-number="${el.number}" data-pro-src="${site.dataHref(`pro/${el.slug}.json`)}" data-element-code="${present(el.code) ? el.code : ''}">
    <div class="element-actions">
      ${el.isotopes.length ? html`<a class="btn" href="${site.href(`tables/isotopes/${el.slug}/`)}">${t('Isotopes')}</a>` : ''}
      ${present(e.wikilink) ? html`<a class="btn" href="${e.wikilink}" rel="noopener" target="_blank">Wikipedia</a>` : ''}
      <button class="btn" type="button" data-action="compare">${raw(icon('compare'))}<span>${t('Compare')}</span></button>
      <button class="btn" type="button" data-action="close-compare" hidden>${raw(icon('close'))}<span>${t('Close comparison')}</span></button>
      <span class="spacer"></span>
      ${present(el.code) ? html`<button class="btn" type="button" data-action="open-notes" data-notes-button>${raw(icon('note'))}<span>${t('Notes')}</span></button>` : ''}
    </div>

    ${favoriteBar(site, el)}

    <section class="card overview" id="overview" aria-labelledby="h-overview">
      <h2 id="h-overview">${t('Overview')}</h2>
      <div class="overview-top">
        ${image
          ? html`<figure class="overview-img"><img src="${image}" data-fallback="${imageFallback}" alt="${t('Sample of {name}', { name: el.name })}" width="120" height="120" loading="eager" decoding="async" onerror="${IMG_ONERROR}"></figure>`
          : html`<div class="overview-img overview-tile cat-${el.category.key}" aria-hidden="true"><span>${el.symbol}</span></div>`}
        <div class="overview-desc">
          <h3>${t('Description')}:</h3>
          <p class="description">${present(e.description) ? e.description : description}</p>
        </div>
      </div>
      <dl class="stacked">
        ${[
          [t('Year Discovered'), e.element_year],
          [t('Discovered By'), e.element_discovered_name],
          [t('Group'), e.element_group],
          [t('Appearance'), e.element_appearance],
          [t('Electrons'), e.element_electrons],
        ]
          .filter(([, v]) => present(v))
          .map(([k, v]) => html`<div data-row="${k}"><dt>${k}:</dt><dd>${value(v)}</dd></div>`)}
      </dl>
      <div class="isotope-box">
        <h3>${t('Most Common Isotope')}</h3>
        <div class="particles">
          <div><span>${t('Electrons')}</span><span class="particle-n">${value(e.element_electrons)}</span></div>
          <div><span>${t('Protons')}</span><span class="particle-n">${value(e.element_protons)}</span></div>
          <div><span>${t('Neutrons')}</span><span class="particle-n">${value(e.element_neutron_common)}</span></div>
        </div>
      </div>
      ${image ? html`<p class="source">${t('Image')}: Wikimedia Commons${present(e.wikilink) ? ` · ${t('Description')}: ` : ''}${present(e.wikilink) ? html`<a href="${e.wikilink}" rel="noopener" target="_blank">Wikipedia</a>` : ''}</p>` : ''}
    </section>

    ${present(el.code)
      ? html`<dialog class="dialog" data-notes data-notes-dialog aria-labelledby="notes-title">
          <form method="dialog" class="dialog-body">
            <h2 id="notes-title">${t('{name} Notes', { name: el.name })}</h2>
            <label class="visually-hidden" for="note-text">${t('Your notes on {name}', { name: el.name })}</label>
            <textarea id="note-text" class="note-text" rows="7" placeholder="${t('Write your own notes about {name}…', { name: el.name })}" data-note-input></textarea>
            <p class="note-status muted small" data-note-status>${t('Saved on this device.')}</p>
            <div class="dialog-buttons">
              <button class="btn btn-accent" type="submit" value="save" data-action="save-notes">${t('Save')}</button>
              <button class="btn" type="submit" value="cancel">${t('Cancel')}</button>
            </div>
          </form>
        </dialog>`
      : ''}

    <dialog class="dialog" data-favorites-dialog aria-labelledby="fav-title">
      <form method="dialog" class="dialog-body">
        <h2 id="fav-title">${t('Select Favorite Properties')}</h2>
        <div class="fav-choices" data-fav-choices></div>
        <p class="muted small" data-fav-status></p>
        <div class="dialog-buttons">
          <button class="btn btn-accent" type="submit" value="save" data-action="save-favorites">${t('Save')}</button>
          <button class="btn" type="submit" value="cancel">${t('Cancel')}</button>
        </div>
      </form>
    </dialog>

    <dialog class="dialog compare-dialog" data-compare-dialog aria-labelledby="compare-title">
      <form method="dialog" class="dialog-body">
        <h2 id="compare-title">${t('Select Element to Compare')}</h2>
        <label class="visually-hidden" for="compare-filter">${t('Search For Elements')}</label>
        <input id="compare-filter" class="text-input" type="search" placeholder="${t('Search For Elements')}" autocomplete="off" spellcheck="false" data-compare-filter>
        <div class="row-list compare-list" data-compare-list></div>
        <div class="dialog-buttons"><button class="btn" type="submit" value="cancel">${t('Cancel')}</button></div>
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
    </div>

    <nav class="pager" aria-label="${t('Adjacent elements')}">
      ${prev ? html`<a class="btn" rel="prev" href="${site.href(`elements/${prev.slug}/`)}">← ${prev.number}. <span>${prev.name}</span></a>` : raw('<span></span>')}
      ${next ? html`<a class="btn" rel="next" href="${site.href(`elements/${next.slug}/`)}">${next.number}. <span>${next.name}</span> →</a>` : ''}
    </nav>
    <script type="module" src="${site.asset('compare.js')}?v=${site.assetVersion}"></script>
    <script type="module" src="${site.asset('crystal.js')}?v=${site.assetVersion}"></script>
  </article>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ChemicalSubstance',
    inLanguage: site.lang,
    '@id': site.abs(`elements/${el.slug}/`) + '#element',
    name: el.name,
    alternateName: el.symbol,
    url: site.abs(`elements/${el.slug}/`),
    description: present(e.description) ? truncate(e.description, 500) : description,
    image,
    sameAs: present(e.wikilink) ? [e.wikilink] : undefined,
    identifier: present(e.cas_number) ? { '@type': 'PropertyValue', propertyID: 'CAS', value: e.cas_number } : undefined,
    additionalProperty: [
      [t('Atomic Number'), el.number],
      [t('Symbol'), el.symbol],
      ...secs.flatMap((s) => s.rows.filter((r) => Array.isArray(r)).map(([k, v]) => [k, isRaw(v) ? String(v).replace(/<\/span><span[^>]*>/g, ' · ').replace(/<[^>]+>/g, '') : text(v)])),
    ].map(([name, v]) => ({ '@type': 'PropertyValue', name, value: v })),
  };

  return {
    path: `elements/${el.slug}/`,
    title: `${el.name} (${el.symbol}) – ${t('Element {n}', { n: el.number })}`,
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
