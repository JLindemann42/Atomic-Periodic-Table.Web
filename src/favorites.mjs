import { _t } from './i18n.mjs';

// The favorite bar: properties a user can pin above an element's overview.
//
// Keys are the Windows app's (ElementDetailsPage.InitializeAllProperties), in the same order, so the list the user
// picks means the same thing on every platform. They are wire identifiers: the choice syncs as
// users/{uid}.favoriteBar = { keys: [...], updatedAt: <epoch ms> } (see src/static/sync.js).
//
// `field` reads the element data; `pro` marks a PRO-only property, whose value comes from /assets/pro/{slug}.json
// under `proId` for users whose plan includes PRO.

/** Sections of the Favorite Bar page, as on Android, and which properties each holds. */
export const FAVORITE_GROUPS = [
  [_t('General'), ['AtomicNumber', 'ElementAtomicWeight', 'Phase', 'ElementElectronegativity', 'ElementDensity', 'ElementBlock', 'ElementGroup', 'ElementAppearance']],
  [_t('Temperatures'), ['BoilingPointKelvin', 'BoilingPointCelsius', 'BoilingPointFahrenheit', 'MeltingPointKelvin', 'MeltingPointCelsius', 'MeltingPointFahrenheit']],
  [_t('Atomic Properties'), ['ElectronConfiguration', 'IonCharge', 'IonizationEnergies', 'AtomicRadiusEmpirical', 'AtomicRadiusCalculated', 'CovalentRadius', 'VanDerWallsRadius']],
  [_t('Electromagnetic Properties'), ['ElectricalType', 'ElectricalResistivity', 'MagneticType', 'SuperconductingPoint']],
  [_t('Thermodynamic Properties'), ['FusionHeat', 'SpecificHeatCapacity', 'VaporizationHeat']],
  [_t('Nuclear Properties'), ['Radioactive', 'NeutronCrossSectional']],
  [_t('Hardness Properties'), ['MohsHardness', 'VickersHardness', 'BrinellHardness']],
  [_t('Others'), ['CASNumber', 'EGNumber']],
];

export const DEFAULT_FAVORITES = ['ElementAtomicWeight', 'ElementElectronegativity', 'Phase', 'ElementDensity'];

export const FAVORITE_PROPERTIES = [
  { key: 'AtomicNumber', label: _t('Atomic Number'), field: 'element_atomic_number' },
  { key: 'ElementAtomicWeight', label: _t('Atomic Weight'), field: 'element_atomicmass' },
  { key: 'ElementDensity', label: _t('Density'), field: 'element_density' },
  { key: 'ElementElectronegativity', label: _t('Electronegativity'), field: 'element_electronegativty' },
  { key: 'ElementBlock', label: _t('Block'), field: 'element_block' },
  { key: 'BoilingPointCelsius', label: _t('Boiling Point (°C)'), field: 'element_boiling_celsius' },
  { key: 'BoilingPointKelvin', label: _t('Boiling Point (K)'), field: 'element_boiling_kelvin' },
  { key: 'BoilingPointFahrenheit', label: _t('Boiling Point (°F)'), field: 'element_boiling_fahrenheit' },
  { key: 'MeltingPointCelsius', label: _t('Melting Point (°C)'), field: 'element_melting_celsius' },
  { key: 'MeltingPointKelvin', label: _t('Melting Point (K)'), field: 'element_melting_kelvin' },
  { key: 'MeltingPointFahrenheit', label: _t('Melting Point (°F)'), field: 'element_melting_fahrenheit' },
  { key: 'Phase', label: _t('Phase (STP)'), field: 'element_phase' },
  { key: 'Radioactive', label: _t('Radioactive'), field: 'radioactive' },
  { key: 'ElementGroup', label: _t('Group'), field: 'element_group' },
  { key: 'ElementAppearance', label: _t('Appearance'), field: 'element_appearance' },
  { key: 'ElectronConfiguration', label: _t('Electron Configuration'), field: 'element_electron_config' },
  { key: 'IonCharge', label: _t('Ion Charge'), field: 'element_ion_charge' },
  { key: 'IonizationEnergies', label: _t('Ionization Energy'), field: 'element_ionization_energy1' },
  { key: 'AtomicRadiusEmpirical', label: _t('Atomic Radius (Empirical)'), field: 'element_atomic_radius_e' },
  { key: 'AtomicRadiusCalculated', label: _t('Atomic Radius (Calculated)'), field: 'element_atomic_radius' },
  { key: 'CovalentRadius', label: _t('Covalent Radius'), field: 'element_covalent_radius' },
  { key: 'VanDerWallsRadius', label: _t('Van der Waals Radius'), field: 'element_van_der_waals' },
  { key: 'ElectricalType', label: _t('Electrical Type'), field: 'electrical_type' },
  { key: 'ElectricalResistivity', label: _t('Electrical Resistivity'), field: 'resistivity' },
  { key: 'MagneticType', label: _t('Magnetic Type'), field: 'magnetic_type' },
  { key: 'SuperconductingPoint', label: _t('Superconducting Point'), field: 'superconducting_point' },
  { key: 'FusionHeat', label: _t('Fusion Heat'), field: 'element_fusion_heat' },
  { key: 'SpecificHeatCapacity', label: _t('Specific Heat Capacity'), field: 'element_specific_heat_capacity' },
  { key: 'VaporizationHeat', label: _t('Vaporization Heat'), field: 'element_vaporization_heat' },
  { key: 'NeutronCrossSectional', label: _t('Neutron Cross Section'), field: 'neutron_cross_sectional' },
  { key: 'MohsHardness', label: _t('Mohs Hardness'), pro: true, proId: 'mohs_hardness' },
  { key: 'VickersHardness', label: _t('Vickers Hardness'), pro: true, proId: 'vickers_hardness' },
  { key: 'BrinellHardness', label: _t('Brinell Hardness'), pro: true, proId: 'brinell_hardness' },
  { key: 'CASNumber', label: _t('CAS Number'), field: 'cas_number' },
  { key: 'EGNumber', label: _t('EC Number'), field: 'eg_number' },
];
