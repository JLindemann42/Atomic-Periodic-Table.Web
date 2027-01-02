// Everyday units, for "100 km to miles" (EverydayUnits in the apps). The engine converts the units its data is in;
// lengths, masses and volumes from daily life would only confuse it ("in" and "m" are words and symbols), so they are
// read here, and only when the whole message is a conversion. Two units the engine knows are left to it.
import { UnitConverter } from './data.js';
import { workingsNumber } from './compose.js';

// Symbol: [kind, size in the kind's base unit, the words for it]
const UNITS = {
  km: ['length', 1000, 'km kilometer kilometers kilometre kilometres kilometern kilometro kilometros quilometro quilometros chilometro chilometri'],
  m: ['length', 1, 'm meter meters metre metres metern metro metros metri'],
  dm: ['length', 0.1, 'dm decimeter decimeters decimetre decimetres'],
  cm: ['length', 0.01, 'cm centimeter centimeters centimetre centimetres centimetro centimetros centimetri'],
  mm: ['length', 0.001, 'mm millimeter millimeters millimetre millimetres milimetro milimetros millimetri'],
  mi: ['length', 1609.344, 'mi mile miles meile meilen milla millas milha milhas miglio miglia'],
  yd: ['length', 0.9144, 'yd yard yards'],
  ft: ['length', 0.3048, 'ft foot feet fuss pie pies pied pieds piede piedi'],
  in: ['length', 0.0254, 'in inch inches tum zoll pulgada pulgadas pouce pouces polegada polegadas pollice pollici'],
  kg: ['mass', 1000, 'kg kilo kilos kilogram kilograms kilogramme kilogrammes kilogramm kilogramo kilogramos quilograma quilogramas chilogrammo chilogrammi'],
  g: ['mass', 1, 'g gram grams gramme grammes gramm gramo gramos grama gramas grammo grammi'],
  mg: ['mass', 0.001, 'mg milligram milligrams milligramme milligrammes milligramm miligramo miligramos'],
  lb: ['mass', 453.59237, 'lb lbs pound pounds pund pfund libra libras livre livres libbra libbre'],
  oz: ['mass', 28.349523125, 'oz ounce ounces unze unzen onza onzas once onces oncia once'],
  L: ['volume', 1, 'l liter liters litre litres litro litros litri'],
  dL: ['volume', 0.1, 'dl deciliter deciliters decilitre decilitres'],
  mL: ['volume', 0.001, 'ml milliliter milliliters millilitre millilitres mililitro mililitros millilitri'],
  gal: ['volume', 3.785411784, 'gal gallon gallons gallonen galon galones galao galoes gallone galloni'],
  J: ['energy', 1, 'j joule joules'],
  kJ: ['energy', 1000, 'kj kilojoule kilojoules'],
  cal: ['energy', 4.184, 'cal calorie calories kalori kalorien caloria calorias calorie'],
  kcal: ['energy', 4184, 'kcal kilocalorie kilocalories kilokalori kilokalorien kilocaloria kilocalorias'],
};
const BY_WORD = new Map(Object.entries(UNITS).flatMap(([symbol, [, , words]]) => words.split(' ').map((w) => [w, symbol])));
const LINK = 'to|in|into|as|till|i|nach|zu|en|a|em|para|vers|na|sa';
const NUMBER = '(-?\\d+(?:[.,]\\d+)?)';
const FORWARD = new RegExp(`^(?:\\S+ ){0,3}?${NUMBER} ?(\\p{L}+) (?:${LINK}) (\\p{L}+)$`, 'u');
const HOW_MANY = new RegExp(`^how (?:many|much) (\\p{L}+) (?:is|are|in|are in|is in|are there in) ${NUMBER} ?(\\p{L}+)$`, 'u');

/** The answer to `message`, when all of it is one everyday conversion; null for anything else. */
export function everydayUnits(message, strings) {
  const q = String(message).toLowerCase().normalize('NFD').replace(/\p{Mn}+/gu, '').replace(/[?!=]/g, ' ').replace(/\.\s*$/, '').replace(/\s+/g, ' ').trim();
  const f = FORWARD.exec(q);
  const h = f ? null : HOW_MANY.exec(q);
  if (!f && !h) return null;
  const [amount, fromWord, toWord] = f ? [f[1], f[2], f[3]] : [h[2], h[3], h[1]];
  const from = BY_WORD.get(fromWord), to = BY_WORD.get(toWord);
  if (!from || !to || from === to || UNITS[from][0] !== UNITS[to][0]) return null;
  if (UnitConverter.knownUnit(from) != null && UnitConverter.knownUnit(to) != null && UnitConverter.convertible(from, to)) return null;
  const value = Number(amount.replace(',', '.'));
  return strings.get('ai_unit_converted', workingsNumber(value), from, workingsNumber((value * UNITS[from][1]) / UNITS[to][1]), to);
}
