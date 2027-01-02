// Imports the reference tables from the Windows app into data/tables/*.json, and the equation images into
// src/static/equations/. Run it again when the apps' tables change:
//
//   node scripts/import-tables.mjs <path to a clone of Atomic-Periodic-Table.Windows>
//
// Source of truth: the Windows app's Atomic.Core/Models. Most are generated from the Android app's Kotlin models
// (tools/port/kt2cs_model.py there); the electrochemical series, alloys and solubility are hand-written in Windows.
// Each model is a C# record plus a list of `new(...)` rows, which this reads with a small literal parser rather than
// running any C#.
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.argv[2];
if (!windows) {
  console.error('usage: node scripts/import-tables.mjs <path to Atomic-Periodic-Table.Windows>');
  process.exit(2);
}
const models = join(windows, 'src', 'Atomic.Core', 'Models');

/** Parse C# literals: "strings" (with escapes), numbers, and [ ... ] lists. */
function parseArgs(src, i) {
  // src[i] is just after "new(" ; returns [values, indexAfterCloseParen]
  const values = [];
  const skipWs = () => {
    while (i < src.length) {
      if (/\s/.test(src[i])) i++;
      else if (src.startsWith('//', i)) i = src.indexOf('\n', i) + 1 || src.length;
      else break;
    }
  };
  function value() {
    skipWs();
    const c = src[i];
    if (c === '"') {
      let out = '';
      i++;
      while (src[i] !== '"') {
        if (src[i] === '\\') {
          const n = src[i + 1];
          const map = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', 0: '\0' };
          if (n === 'u') {
            out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          out += map[n] ?? n;
          i += 2;
        } else out += src[i++];
      }
      i++;
      return out;
    }
    if (c === '[') {
      i++;
      const list = [];
      skipWs();
      while (src[i] !== ']') {
        list.push(value());
        skipWs();
        if (src[i] === ',') i++;
        skipWs();
      }
      i++;
      return list;
    }
    const m = /^-?\d+(\.\d+)?([eE][-+]?\d+)?[dDfFmM]?/.exec(src.slice(i));
    if (m) {
      i += m[0].length;
      return Number(m[0].replace(/[dDfFmM]$/, ''));
    }
    if (src.startsWith('null', i)) {
      i += 4;
      return null;
    }
    if (src.startsWith('true', i) || src.startsWith('false', i)) {
      const t = src.startsWith('true', i);
      i += t ? 4 : 5;
      return t;
    }
    throw new Error(`unexpected "${src.slice(i, i + 30)}"`);
  }
  for (;;) {
    skipWs();
    if (src[i] === ')') return [values, i + 1];
    values.push(value());
    skipWs();
    if (src[i] === ',') i++;
  }
}

/** Every `new(...)` (or `new Type(...)`) row after `marker`, as arrays of values. */
function rows(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  const out = [];
  const re = /\bnew(?:\s+[A-Za-z]+)?\(/g;
  re.lastIndex = start;
  const end = src.indexOf('];', start);
  let m;
  while ((m = re.exec(src)) && m.index < end) {
    const [vals, next] = parseArgs(src, m.index + m[0].length);
    out.push(vals);
    re.lastIndex = next;
  }
  return out;
}

/** Parameter names of `record Name(Type a, Type b, ...)`. */
function recordFields(src, name) {
  const m = new RegExp(`record\\s+${name}\\s*\\(([^)]*)\\)`).exec(src);
  if (!m) throw new Error(`record ${name} not found`);
  return m[1].split(',').map((p) => {
    const w = p.trim().split(/\s+/).pop();
    return w[0].toLowerCase() + w.slice(1);
  });
}

async function model(file, record, marker = 'All =') {
  const src = await readFile(join(models, file), 'utf8');
  const fields = recordFields(src, record);
  return rows(src, marker).map((vals) => Object.fromEntries(fields.map((f, k) => [f, vals[k]])));
}

const out = join(root, 'data', 'tables');
await mkdir(out, { recursive: true });
const tables = {
  indicators: await model('IndicatorModel.g.cs', 'Indicator'),
  poisson: await model('PoissonModel.g.cs', 'Poisson'),
  constants: await model('ConstantModel.g.cs', 'Constant'),
  geology: await model('GeologyModel.g.cs', 'Geology'),
  equations: await model('EquationModel.g.cs', 'Equation'),
  alloys: await model('AlloyModel.cs', 'Alloy'),
  series: await model('SeriesModel.cs', 'Series'),
  dictionary: await model('DictionaryModel.g.cs', 'Dictionary'),
};
{
  const src = await readFile(join(models, 'SolubilityData.cs'), 'utf8');
  const anionsSrc = /Anions\s*=\s*\[([\s\S]*?)\];/.exec(src)[1];
  const anions = [...anionsSrc.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const columns = rows(src, 'Columns =').map(([cation, values]) => ({ cation, values }));
  tables.solubility = { anions, columns };
}

// Two more that only Ask Atomic reads (its DatasetIndex): ions and the unit catalog.
tables.ions = await model('IonModel.g.cs', 'Ion');
{
  const src = (await readFile(join(models, 'UnitCatalog.cs'), 'utf8')).replace(/(\d)_(?=\d)/g, '$1');
  const body = src.slice(src.indexOf('Categories ='));
  const units = [];
  for (const m of body.matchAll(/\[(?:"([^"]+)"|(Temperature))\]\s*=\s*\[([\s\S]*?)\]\s*,/g)) {
    const category = m[1] ?? 'Temperature';
    const list = [...m[3].matchAll(/new\("([^"]+)",\s*(-?[\d.]+(?:[eE][-+]?\d+)?)\)/g)].map((u) => ({ name: u[1], factor: Number(u[2]) }));
    units.push({ category, units: list });
  }
  tables.units = units;
}

for (const [name, data] of Object.entries(tables)) {
  await writeFile(join(out, `${name}.json`), JSON.stringify(data, null, 2) + '\n');
  console.log(`${name}: ${Array.isArray(data) ? data.length + ' rows' : data.columns.length + ' columns'}`);
}

// Equation images
const eqSrc = join(windows, 'src', 'Atomic.App', 'Equations');
const eqOut = join(root, 'src', 'static', 'equations');
await mkdir(eqOut, { recursive: true });
let copied = 0;
for (const f of await readdir(eqSrc)) {
  if (/^e_[a-z0-9_]+\.png$/.test(f)) {
    await copyFile(join(eqSrc, f), join(eqOut, f));
    copied++;
  }
}
console.log(`equation images: ${copied}`);
