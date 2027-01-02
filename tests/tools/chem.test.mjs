// The calculator's and the balancer's reading of formulas: the same cases as ChemistryMathTest in both apps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, balancedText, convertUnit, molarMass, parseGasSummary, shown, solveIdealGas, unitFormula } from '../../src/static/chem.js';

const elements = Object.fromEntries(
  Object.entries({ H: 1.008, C: 12.011, N: 14.007, O: 15.999, S: 32.06, K: 39.098, Ca: 40.078, Fe: 55.845, Cu: 63.546 }).map(([s, mass]) => [s, { mass, name: s }]),
);
const isSymbol = (s) => s in elements;
const reading = (input) => molarMass(input, elements)?.parts.map((p) => p.symbol + p.count).sort().join(' ');

test('the calculator reads what people type', () => {
  for (const [input, expected] of [
    ['H2O', 'H2 O1'],
    ['CH3COOH', 'C2 H4 O2'],
    ['2H2O + CO2', 'H4 O4 C1'],
    ['2 H2O', 'H4 O2'],
    ['Ca(OH)2', 'Ca1 O2 H2'],
    ['(NH4)2SO4', 'N2 H8 S1 O4'],
    ['K4[Fe(CN)6]', 'K4 Fe1 C6 N6'],
    ['[Fe(NH3)6]2(SO4)3', 'Fe2 N12 H36 S3 O12'],
    ['CuSO4·5H2O', 'Cu1 S1 O9 H10'],
    ['CuSO4•5H2O', 'Cu1 S1 O9 H10'],
    ['cuso4*5h2o', 'Cu1 S1 O9 H10'],
    ['H₂SO₄', 'H2 S1 O4'],
    ['h2so4', 'H2 S1 O4'],
    ['H2O +', 'H2 O1'],
  ]) {
    assert.equal(reading(input), expected.split(' ').sort().join(' '), input);
  }
});

test('no total for what cannot be read', () => {
  for (const input of ['+', 'Ca(', 'Ca(OH', 'Ca)', 'Xy2', 'H2,O', 'hello', 'CuSO4·', 'H999999999999', 'H99999999(H99999999)99999999']) assert.equal(molarMass(input, elements), null, input);
});

test('half a typed equation is not an error', () => {
  assert.equal(balance('Fe + O2', isSymbol).reason, 'no-arrow');
  assert.equal(balance('Fe + O2 ->', isSymbol).reason, 'parse');
  assert.equal(balancedText(balance('Fe + O2 -> Fe2O3', isSymbol)), '4Fe + 3O2 → 2Fe2O3');
  assert.equal(balancedText(balance('(NH4)2CO3 -> NH3 + CO2 + H2O', isSymbol)), '(NH4)2CO3 → 2NH3 + CO2 + H2O');
});

test('a unit conversion says how it is done', () => {
  assert.equal(unitFormula('Length', 'Kilometer', 'Mile'), '1 Kilometer = 0.62137119 Mile');
  assert.equal(unitFormula('Temperature', 'Fahrenheit', 'Celsius'), '°C = (°F − 32) × 5/9');
  assert.equal(convertUnit('Temperature', 'Celsius', 'Fahrenheit', 25), 77);
});

test('results have eight digits at most', () => {
  for (const [value, text] of [[0, '0'], [1000, '1000'], [0.6213711922373341, '0.62137119'], [1.0000000001, '1'], [1.5e-7, '1.5E-7'], [1e15, '1E15'], [-40, '-40'], [NaN, '—']]) assert.equal(shown(value), text);
});

test('the ideal gas law solves for the one that is missing', () => {
  assert.equal(solveIdealGas('pressure', { volume: 1, moles: 1, temperature: 100 }).toFixed(4), '8.2057');
  assert.equal(solveIdealGas('volume', { pressure: 1, moles: 1, temperature: 273.15 }).toFixed(3), '22.414');
  for (const bad of [0, -1, null, undefined]) assert.equal(solveIdealGas('moles', { pressure: 1, volume: bad, temperature: 300 }), null);
});

test('a saved gas calculation can be read back', () => {
  assert.deepEqual(parseGasSummary('P=1 atm, V=22.4 L, T=273 K'), {
    target: 'moles', values: { pressure: { value: '1', unit: 'atm' }, volume: { value: '22.4', unit: 'L' }, temperature: { value: '273', unit: 'K' } },
  });
  assert.equal(parseGasSummary('P=1 atm, V=22.4 L'), null);
});
