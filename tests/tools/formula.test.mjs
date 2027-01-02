// How formulas are printed: the same cases as FormulaTextTest in both apps and ElementTests in the iOS app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formulaText, formulasIn } from '../../src/static/formula.js';

test('a formula has its counts lowered and its charges raised', () => {
  for (const [plain, printed] of [
    ['H2SO4', 'H₂SO₄'],
    ['Fe2(SO4)3', 'Fe₂(SO₄)₃'],
    ['C12H22O11', 'C₁₂H₂₂O₁₁'],
    ['K4[Fe(CN)6]', 'K₄[Fe(CN)₆]'],
    ['CuSO4·5H2O', 'CuSO₄·5H₂O'],
    ['4Fe + 3O2 → 2Fe2O3', '4Fe + 3O₂ → 2Fe₂O₃'],
    ['SO4^2-', 'SO₄²⁻'],
    ['NH4^+', 'NH₄⁺'],
    ['Topaz (Al2(F,OH)2SiO4)', 'Topaz (Al₂(F,OH)₂SiO₄)'],
    ['Gypsum (CaSO4 2H2O)', 'Gypsum (CaSO₄ 2H₂O)'],
    ['NaCl', 'NaCl'],
    ['', ''],
  ]) assert.equal(formulaText(plain), printed);
});

test('formulas are found in running text', () => {
  for (const [plain, printed] of [
    ['The molar mass of **H2SO4** is 98.08 g/mol.', 'The molar mass of **H₂SO₄** is 98.08 g/mol.'],
    ['M(Ca(OH)2) = 74.09 g/mol', 'M(Ca(OH)₂) = 74.09 g/mol'],
    ['4Fe + 3O2 → 2Fe2O3', '4Fe + 3O₂ → 2Fe₂O₃'],
    ['(NH4)2SO4, O2 and O3', '(NH₄)₂SO₄, O₂ and O₃'],
    ['Quartz (SiO2)', 'Quartz (SiO₂)'],
    ['SO4^2- and Fe^3+', 'SO₄²⁻ and Fe³⁺'],
    ['4f^14 6s^2', '4f¹⁴ 6s²'],
  ]) assert.equal(formulasIn(plain), printed);
});

test('what only looks like a formula is left alone', () => {
  for (const text of [
    'K2 L8 M18 N2', 'K2 L8 M18 N18 O2 P0', 'U235 and C14', 'vitamin B12', 'P6_3/mmc', 'Fm-3m', 'Zn2+', 'SO42-', 'pH7.4',
    'UN1049', 'https://example.com/H2O', '?formula=H2O', 'Element 26, 2024', 'H₂O',
  ]) assert.equal(formulasIn(text), text);
});
