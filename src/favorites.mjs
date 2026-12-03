// The favorite bar: properties a user can pin above an element's overview.
//
// Keys are the Windows app's (ElementDetailsPage.InitializeAllProperties), in the same order, so the list the user
// picks means the same thing on every platform. They are wire identifiers: the choice syncs as
// users/{uid}.favoriteBar = { keys: [...], updatedAt: <epoch ms> } (see src/static/sync.js).
//
// `field` reads the element data; `pro` marks a PRO-only property, whose value comes from /assets/pro/{slug}.json
// under `proId` for users whose plan includes PRO.

export const DEFAULT_FAVORITES = ['ElementAtomicWeight', 'ElementElectronegativity', 'Phase', 'ElementDensity'];

export const FAVORITE_PROPERTIES = [
  { key: 'AtomicNumber', label: 'Atomic Number', field: 'element_atomic_number' },
  { key: 'ElementAtomicWeight', label: 'Atomic Weight', field: 'element_atomicmass' },
  { key: 'ElementDensity', label: 'Density', field: 'element_density' },
  { key: 'ElementElectronegativity', label: 'Electronegativity', field: 'element_electronegativty' },
  { key: 'ElementBlock', label: 'Block', field: 'element_block' },
  { key: 'BoilingPointCelsius', label: 'Boiling Point (°C)', field: 'element_boiling_celsius' },
  { key: 'BoilingPointKelvin', label: 'Boiling Point (K)', field: 'element_boiling_kelvin' },
  { key: 'BoilingPointFahrenheit', label: 'Boiling Point (°F)', field: 'element_boiling_fahrenheit' },
  { key: 'MeltingPointCelsius', label: 'Melting Point (°C)', field: 'element_melting_celsius' },
  { key: 'MeltingPointKelvin', label: 'Melting Point (K)', field: 'element_melting_kelvin' },
  { key: 'MeltingPointFahrenheit', label: 'Melting Point (°F)', field: 'element_melting_fahrenheit' },
  { key: 'Phase', label: 'Phase (STP)', field: 'element_phase' },
  { key: 'Radioactive', label: 'Radioactive', field: 'radioactive' },
  { key: 'ElementGroup', label: 'Group', field: 'element_group' },
  { key: 'ElementAppearance', label: 'Appearance', field: 'element_appearance' },
  { key: 'ElectronConfiguration', label: 'Electron Configuration', field: 'element_electron_config' },
  { key: 'IonCharge', label: 'Ion Charge', field: 'element_ion_charge' },
  { key: 'IonizationEnergies', label: 'Ionization Energy', field: 'element_ionization_energy1' },
  { key: 'AtomicRadiusEmpirical', label: 'Atomic Radius (Empirical)', field: 'element_atomic_radius_e' },
  { key: 'AtomicRadiusCalculated', label: 'Atomic Radius (Calculated)', field: 'element_atomic_radius' },
  { key: 'CovalentRadius', label: 'Covalent Radius', field: 'element_covalent_radius' },
  { key: 'VanDerWallsRadius', label: 'Van der Waals Radius', field: 'element_van_der_waals' },
  { key: 'ElectricalType', label: 'Electrical Type', field: 'electrical_type' },
  { key: 'ElectricalResistivity', label: 'Electrical Resistivity', field: 'resistivity' },
  { key: 'MagneticType', label: 'Magnetic Type', field: 'magnetic_type' },
  { key: 'SuperconductingPoint', label: 'Superconducting Point', field: 'superconducting_point' },
  { key: 'FusionHeat', label: 'Fusion Heat', field: 'element_fusion_heat' },
  { key: 'SpecificHeatCapacity', label: 'Specific Heat Capacity', field: 'element_specific_heat_capacity' },
  { key: 'VaporizationHeat', label: 'Vaporization Heat', field: 'element_vaporization_heat' },
  { key: 'NeutronCrossSectional', label: 'Neutron Cross Section', field: 'neutron_cross_sectional' },
  { key: 'MohsHardness', label: 'Mohs Hardness', pro: true, proId: 'mohs_hardness' },
  { key: 'VickersHardness', label: 'Vickers Hardness', pro: true, proId: 'vickers_hardness' },
  { key: 'BrinellHardness', label: 'Brinell Hardness', pro: true, proId: 'brinell_hardness' },
  { key: 'CASNumber', label: 'CAS Number', field: 'cas_number' },
  { key: 'EGNumber', label: 'EC Number', field: 'eg_number' },
];
