// Imports the generated word lists of Ask Atomic from the Windows app, so the web assistant reads the same
// vocabulary. Run it again when the apps' Lexicon or FieldAliases change:
//
//   node scripts/import-ai.mjs <path to a clone of Atomic-Periodic-Table.Windows>
//
// Writes src/static/ai/lexicon.js (from Atomic.Core/Ai/Nlu/Lexicon.g.cs) and src/static/ai/fieldaliases.js (from
// FieldAliases.g.cs). Both C# files are themselves generated from Android's Kotlin and hold only literals, which a
// small literal parser reads; nothing in them is run.
import { readFile, writeFile, readdir } from "node:fs/promises";
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.argv[2];
if (!windows) {
  console.error('usage: node scripts/import-ai.mjs <path to Atomic-Periodic-Table.Windows>');
  process.exit(2);
}
const nlu = join(windows, 'src', 'Atomic.Core', 'Ai', 'Nlu');

/** Parses one C# literal expression starting at src[i]; returns [value, next index]. */
function parse(src, i) {
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('//', i)) i = src.indexOf('\n', i) + 1 || src.length;
      else if (src.startsWith('/*', i)) i = src.indexOf('*/', i) + 2;
      else return;
    }
  };
  const expect = (s) => {
    ws();
    if (!src.startsWith(s, i)) throw new Error(`expected ${s} at ${src.slice(i, i + 40)}`);
    i += s.length;
  };
  const balanced = (open, close) => {
    // skips a balanced (...) or <...> group
    let depth = 0;
    do {
      if (src[i] === open) depth++;
      else if (src[i] === close) depth--;
      i++;
    } while (depth > 0);
  };
  function list(close) {
    const out = [];
    ws();
    while (src[i] !== close) {
      out.push(value());
      ws();
      if (src[i] === ',') i++;
      ws();
    }
    i++;
    return out;
  }
  function value() {
    ws();
    const c = src[i];
    if (c === '"') {
      let s = '';
      i++;
      while (src[i] !== '"') {
        if (src[i] === '\\') {
          const n = src[i + 1];
          if (n === 'u') {
            s += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          s += { n: '\n', t: '\t', r: '\r', 0: '\0' }[n] ?? n;
          i += 2;
        } else s += src[i++];
      }
      i++;
      return s;
    }
    if (c === "'") {
      const s = src[i + 1] === '\\' ? src[i + 2] : src[i + 1];
      i = src.indexOf("'", i + 2) + 1;
      return s;
    }
    if (c === '[') {
      i++;
      return list(']');
    }
    if (c === '(') {
      i++;
      return list(')');
    }
    const num = /^-?\d[\d_]*(\.\d+)?([eE][-+]?\d+)?[dDfFmM]?/.exec(src.slice(i));
    if (num) {
      i += num[0].length;
      return Number(num[0].replace(/_/g, '').replace(/[dDfFmM]$/, ''));
    }
    if (src.startsWith('new', i) && /\W/.test(src[i + 3])) {
      i += 3;
      ws();
      // Type name, generic arguments, constructor arguments.
      while (/[\w.\[\]]/.test(src[i])) i++;
      ws();
      if (src[i] === '<') balanced('<', '>');
      ws();
      if (src[i] === '[' && src[i + 1] === ']') i += 2;
      ws();
      if (src[i] === '(') balanced('(', ')');
      ws();
      let result = [];
      if (src[i] === '{') {
        i++;
        ws();
        if (src[i] === '[') {
          // { ["key"] = value, ... }
          const entries = [];
          while (src[i] !== '}') {
            expect('[');
            const k = value();
            expect(']');
            expect('=');
            entries.push([k, value()]);
            ws();
            if (src[i] === ',') i++;
            ws();
          }
          i++;
          result = { map: entries };
        } else result = list('}');
      }
      return suffix(result);
    }
    const id = /^[A-Za-z_][\w]*(\.[A-Za-z_]\w*)*/.exec(src.slice(i));
    if (id) {
      i += id[0].length;
      if (id[0] === 'true') return true;
      if (id[0] === 'false') return false;
      if (id[0] === 'null') return null;
      return { member: id[0].split('.').pop() };
    }
    throw new Error(`cannot parse at ${src.slice(i, i + 60)}`);
  }
  function suffix(v) {
    ws();
    while (src[i] === '.') {
      const m = /^\.(\w+)/.exec(src.slice(i));
      i += m[0].length;
      ws();
      if (src[i] === '(') balanced('(', ')');
      if (m[1] === 'ToFrozenSet' || m[1] === 'ToHashSet') v = { set: Array.isArray(v) ? v : v.map };
      ws();
    }
    return v;
  }
  const v = value();
  return [suffix(v), i];
}

function js(v) {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(js).join(', ')}]`;
  if (v.member) return JSON.stringify(v.member);
  if (v.set) return `new Set(${js(v.set)})`;
  if (v.map) return `new Map([\n${v.map.map(([k, x]) => `  [${js(k)}, ${js(x)}],`).join('\n')}\n])`;
  throw new Error('unknown value');
}

async function convert(file, out, header) {
  const src = await readFile(join(nlu, file), 'utf8');
  const parts = [header];
  const re = /public static readonly [^=]+?\s(\w+)\s*=/g;
  let m;
  let count = 0;
  while ((m = re.exec(src))) {
    const [value, next] = parse(src, m.index + m[0].length);
    parts.push(`export const ${m[1]} = ${js(value)};\n`);
    re.lastIndex = next;
    count++;
  }
  await writeFile(join(root, 'src', 'static', 'ai', out), parts.join('\n'));
  console.log(`${out}: ${count} tables`);
}

const banner = (from) => `// Generated by scripts/import-ai.mjs from the Windows app's Atomic.Core/Ai/Nlu/${from}, which is generated from
// Android's Kotlin. Do not edit by hand, and do not "fix" the spelling: every entry is already lowercased and stripped
// of Latin diacritics, the shape the tokenizer produces. Re-run the script when the apps change.
`;
await convert('Lexicon.g.cs', 'lexicon.js', banner('Lexicon.g.cs'));
await convert('FieldAliases.g.cs', 'fieldaliases.js', banner('FieldAliases.g.cs'));

// The assistant's English strings, by the apps' resource key: every key the C# engine and the chat panel name
// (S.foo), the ones it builds at run time (prefixes below) and the arrays it reads. Their translations live in
// src/i18n/*.json like every other text, keyed by this English; scripts/i18n.mjs --from-apps fills them by key.
{
  const core = join(windows, 'src', 'Atomic.Core');
  const app = join(windows, 'src', 'Atomic.App');
  const DYNAMIC = /^(ai_nfpa_(health|flammable|instability)_\d|ai_feature_|ai_facts\.|ai_suggest_(element|general|tools)\.)/;
  const resw = (await readFile(join(windows, 'src', 'Atomic.App', 'Strings', 'en-US', 'Resources.resw'), 'utf8')) + (await readFile(join(windows, 'src', 'Atomic.App', 'Strings', 'en-US', 'App.resw'), 'utf8'));
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const en = {};
  for (const m of resw.matchAll(/<data name="([^"]+)"[^>]*>\s*<value>([\s\S]*?)<\/value>/g)) en[m[1]] = decode(m[2]);
  const named = new Set();
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (p.endsWith('.cs')) for (const m of (await readFile(p, 'utf8')).matchAll(/\bS\.([a-z][a-z0-9_]*)/g)) named.add(m[1]);
    }
  };
  await walk(join(core, 'Ai'));
  await walk(join(core, 'Quiz'));
  for (const f of ['Controls/AiChatPanel.xaml.cs', 'Controls/ChatCardView.cs', 'Controls/ChatCardLabels.cs', 'Controls/ChatQuizView.cs', 'Services/ChatMessage.cs', 'Services/ChatSession.cs', 'Services/AiChatLimiter.cs', 'Services/ChatHistorySync.cs']) {
    for (const m of (await readFile(join(app, f), 'utf8')).matchAll(/\bS\.([a-z][a-z0-9_]*)/g)) named.add(m[1]);
  }
  await walk(join(app, 'Controls', 'Charts'));
  const base = (k) => k.replace(/\.(\d+|One|Other)$/, '');
  const strings = {};
  for (const [k, v] of Object.entries(en)) if (DYNAMIC.test(k) || named.has(base(k))) strings[k] = v;
  await writeFile(join(root, 'src', 'static', 'ai', 'strings.json'), JSON.stringify(strings, null, 2) + '\n');
  console.log(`strings.json: ${Object.keys(strings).length} strings`);
}

// The crystal lattices the crystal-structure card draws (Atomic.App/Helpers/CrystalStructures.cs): per system, the
// unit cell's corner points and the edges between them.
{
  const src = await readFile(join(windows, 'src', 'Atomic.App', 'Helpers', 'CrystalStructures.cs'), 'utf8');
  const lattices = {};
  // Some coordinates are written as sums, such as -1 + 0.5 or -Math.Sqrt(3)/2.
  const number = (written) => {
    const sum = written.replace(/Math\.Sqrt\(([\d.]+)\)/g, (_, n) => String(Math.sqrt(Number(n)))).trim();
    const n = /^[\d\s.+\-*/()]+$/.test(sum) ? Number(new Function(`return (${sum})`)()) : NaN;
    if (!Number.isFinite(n)) throw new Error(`CrystalStructures.cs: cannot read the number "${written}"`);
    return Math.round(n * 1e4) / 1e4;
  };
  for (const m of src.matchAll(/\["([^"]+)"\]\s*=\s*\(\s*new double\[[^\]]*\]\s*\{([\s\S]*?)\}\s*,\s*new int\[[^\]]*\]\s*\{([\s\S]*?)\}\s*,\s*"/g)) {
    const groups = (body) => [...body.replace(/\/\/.*$/gm, '').matchAll(/\{([^{}]*)\}/g)].map((g) => g[1].split(',').map(number));
    lattices[m[1]] = { vertices: groups(m[2]), edges: groups(m[3]) };
  }
  await writeFile(join(root, 'src', 'static', 'ai', 'lattices.js'), `// Generated by scripts/import-ai.mjs from the Windows app's Atomic.App/Helpers/CrystalStructures.cs.\nexport default ${JSON.stringify(lattices)};\n`);
  console.log(`lattices.js: ${Object.keys(lattices).join(', ')}`);
}
