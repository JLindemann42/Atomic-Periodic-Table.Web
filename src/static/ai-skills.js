// Ask Atomic's skills beyond looking up one value (assets/ai.js asks them first, then answers lookups itself).
// Ports of the Windows app's Atomic.Core.Ai: ElementQuiz/QuizRun (quizzes from the flashcard generators),
// ElementNarrative (uses, biological role, name origin), ElementMoreInfo ("tell me more"), DataFacts and the shipped
// facts, AppFeatures, the concept and trend answers, isotopes and nuclides (ISOTOPES, NUCLIDE_COUNT,
// ISOTOPE_COMPARISON), NEIGHBOUR, SAFETY, EMISSION_SPECTRUM, FILTER_LIST/AGGREGATE, and the calculators the engine
// runs: molar mass, moles, unit conversion, equation balancing, solutions, half-life decay, ideal gas and pH.
//
// Strings whose text is the Android app's own (res/values/strings.xml, ai_*) are written here exactly as there, with
// %1$s as {1}: their translations come from the app's (scripts: Android strings import). Everything is answered
// from Atomic's data or plain arithmetic, never guessed.
import { molarMass, balance, convertUnit, UNITS, toKelvin, R } from './chem.js';
import { quizQuestions } from './flashcards.js';
import { loadProgress, saveProgress } from './state.js';
import { SKILLS, record, due, parseKey } from './study.js';

export function createSkills(c) {
  const { T, norm, has, words, num, LANG, BASE, DATA } = c;
  const data = () => c.data();
  const fmt = (v, d = 4) => (Number.isFinite(v) ? num(Number(v.toPrecision(d))) : '—');
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  const fieldByKey = (k) => data().fields.find((f) => f.k === k);

  // ---------- Element data that is not in assets/ai/elements.json, loaded when a question needs it ----------
  const detail = {};
  const fullData = (el) => (detail[el.slug] ||= fetch(`${BASE}elements/${el.slug}/data.json`).then((r) => r.json()).then((j) => j.data || {}).catch(() => ({})));
  let toolEls = null;
  const symbols = () => (toolEls ||= fetch(`${DATA}tool-data/elements.json`).then((r) => r.json()));

  const isotopesOf = async (el) => {
    const d = await fullData(el);
    const out = [];
    for (let i = 1; d[`iso_${i}`]; i++) out.push({ name: d[`iso_${i}`], half: d[`iso_half_${i}`], decay: d[`decay_type_${i}`], z: Number(d[`iso_Z_${i}`]), n: Number(d[`iso_N_${i}`]), a: Number(d[`iso_A_${i}`]) });
    return out;
  };
  const stable = (i) => /stable/i.test(`${i.half} ${i.decay}`);
  const clean = (s) => String(s ?? '').replace(/\s*\(([^()]*)\)\s*$/, ' $1').replace(/\^([−-]?\d+)/g, (m, p) => p.replace(/[−-]/, '⁻').replace(/\d/g, (x) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[x])).trim();

  // ---------- Vocabulary (folded like the questions: lower case, no accents) ----------
  const QUIZ = words(['quiz', 'test me', 'frågesport', 'förhör', 'testa mig', 'quizza', 'prüf mich', 'teste mich', 'cuestionario', 'ponme a prueba', 'interroge', 'questionnaire', 'interrogami', 'mettimi alla prova', 'teste-me', 'me teste', 'toets my', 'vasvra', 'pagsusulit', 'subukin mo ako', 'प्रश्नोत्तरी', 'क्विज़', 'کوئز', '测验', '考考我', '小测']);
  const STOP = words(['stop', 'end', 'quit', 'cancel', 'sluta', 'avbryt', 'stopp', 'aufhören', 'beenden', 'parar', 'detener', 'basta', 'arrêter', 'arrête', 'fermati', 'fine', 'para', 'tama na', 'ihinto', 'रुको', 'बंद', 'روکو', 'بند', '停止', '结束']);
  const FACT = words(['fun fact', 'fact', 'interesting', 'did you know', 'rolig fakta', 'fakta', 'intressant', 'visste du', 'fakt', 'wusstest', 'interessant', 'dato curioso', 'curiosidad', 'dato', 'fait', 'anecdote', 'curiosité', 'curiosità', 'fato', 'curiosidade', 'feit', 'katotohanan', 'तथ्य', 'रोचक', 'حقیقت', 'دلچسپ', '趣事', '事实', '有趣', '冷知识']);
  const MORE = words(['tell me more', 'more', 'something else', 'berätta mer', 'mer', 'mehr', 'erzähl mehr', 'más', 'cuéntame más', 'plus', 'dis m’en plus', 'di più', 'dimmi di più', 'mais', 'conte mais', 'meer', 'vertel meer', 'higit pa', 'और बताओ', 'और', 'مزید', '更多', '再说']);
  const YES = /^ (yes|yeah|yep|sure|ok|okay|ja|jo|gärna|si|sí|oui|sim|oo|हाँ|ہاں|好|是的) $/;
  const TREND = words(['trend', 'tendens', 'tendenz', 'tendencia', 'tendance', 'tendenza', 'tendência', 'kalakaran', 'प्रवृत्ति', 'رجحان', '趋势', '规律']);
  const ISO = words(['isotope', 'isotop', 'isótopo', 'isotopo', 'isotoop', 'isotopo', 'आइसोटोप', 'समस्थानिक', 'آئسوٹوپ', '同位素']);
  const NEUTRON = words(['neutron', 'neutrón', 'nêutron', 'न्यूट्रॉन', 'نیوٹران', '中子']);
  const AFTER = words(['after', 'next', 'follows', 'efter', 'nästa', 'nach', 'nächste', 'después', 'siguiente', 'après', 'suivant', 'dopo', 'successivo', 'depois', 'próximo', 'na', 'volgende', 'kasunod', 'pagkatapos', 'बाद', 'اگلا', 'بعد', '之后', '后面', '下一个']);
  const BEFORE = words(['before', 'previous', 'precedes', 'före', 'innan', 'föregående', 'vor', 'vorherige', 'antes', 'anterior', 'avant', 'précédent', 'prima', 'precedente', 'voor', 'vorige', 'bago', 'nauna', 'पहले', 'پہلے', '之前', '前面', '上一个']);
  const SAFETY = words(['dangerous', 'danger', 'safe', 'safety', 'hazard', 'toxic', 'poisonous', 'farlig', 'säker', 'säkerhet', 'giftig', 'gefährlich', 'gefahr', 'sicher', 'sicherheit', 'peligroso', 'seguro', 'seguridad', 'dangereux', 'sécurité', 'pericoloso', 'sicuro', 'sicurezza', 'perigoso', 'segurança', 'gevaarlik', 'veilig', 'mapanganib', 'ligtas', 'खतरनाक', 'सुरक्षित', 'خطرناک', 'محفوظ', '危险', '安全', '有毒']);
  const SPECTRUM = words(['spectrum', 'spectra', 'emission', 'spektrum', 'emissionsspektrum', 'espectro', 'spectre', 'spettro', 'spektrum', 'spektro', 'स्पेक्ट्रम', 'سپیکٹرم', '光谱']);
  const VALENCE = words(['valence', 'valency', 'valens', 'valenz', 'valencia', 'valência', 'valenza', 'valensie', 'balensiya', 'संयोजी', 'ویلنس', '价电子']);
  const OXIDATION = words(['oxidation', 'oxidationstal', 'oxidationstillstånd', 'oxidationszahl', 'oxidationsstufe', 'oxidación', 'oxydation', 'ossidazione', 'oxidação', 'oksidasie', 'oksidasyon', 'ऑक्सीकरण', 'تکسید', '氧化态']);
  const COUNT = words(['how many', 'number of', 'hur många', 'antal', 'wie viele', 'anzahl', 'cuántos', 'cuántas', 'combien', 'quanti', 'quante', 'quantos', 'quantas', 'hoeveel', 'ilan', 'कितने', 'کتنے', '多少', '几个']);
  const LIST = words(['elements', 'grundämnen', 'grundämnena', 'elemente', 'elementos', 'éléments', 'elementi', 'mga elemento', 'तत्व', 'عناصر', '元素', 'list', 'which elements', 'what elements', 'show', 'lista', 'vilka', 'liste', 'welche', 'zeige', 'cuáles', 'qué elementos', 'quels', 'quali', 'quais', 'lys', 'watter', 'ilista', 'alin', 'कौन', 'सूची', 'کون', 'فہرست', '哪些', '列出']);
  const AVG = words(['average', 'mean', 'medel', 'genomsnitt', 'snitt', 'durchschnitt', 'mittel', 'promedio', 'media', 'moyenne', 'média', 'gemiddeld', 'karaniwan', 'औसत', 'اوسط', '平均']);
  const MEDIAN = words(['median', 'mediana', 'médiane', 'मध्यिका', 'میڈین', '中位数']);
  const TOTAL = words(['total', 'sum', 'summa', 'gesamt', 'summe', 'suma', 'somme', 'totale', 'somma', 'soma', 'totaal', 'kabuuan', 'कुल', 'کل', '总']);
  const PHASES = {
    Gas: words(['gas', 'gases', 'gaser', 'gasformig', 'gase', 'gasförmig', 'gaseoso', 'gaz', 'gazeux', 'gassoso', 'gasoso', 'gasse', 'गैस', 'گیس', '气体', '气态']),
    Liquid: words(['liquid', 'liquids', 'flytande', 'vätska', 'vätskor', 'flüssig', 'líquido', 'liquide', 'liquido', 'vloeibaar', 'vloeistof', 'likido', 'तरल', 'مائع', '液体', '液态']),
    Solid: words(['solid', 'solids', 'fast', 'fasta', 'fest', 'feste', 'sólido', 'solide', 'solido', 'vaste', 'solido', 'ठोस', 'ٹھوس', '固体', '固态']),
  };
  const ABOVE_RAW = '(?:above|over|greater than|more than|higher than|exceeding|at least|över|mer än|högre än|minst|über|mehr als|größer als|höher als|mindestens|más de|mayor que|por encima de|al menos|plus de|supérieur à|au dessus de|au moins|più di|superiore a|sopra|almeno|mais de|acima de|maior que|pelo menos|bo|meer as|hoër as|higit sa|mas mataas sa|से अधिक|से ज़्यादा|سے زیادہ|高于|超过|大于|>)';
  const BELOW_RAW = '(?:below|under|less than|lower than|at most|mindre än|lägre än|unter|weniger als|kleiner als|niedriger als|menos de|menor que|por debajo de|moins de|inférieur à|en dessous de|meno di|inferiore a|sotto|abaixo de|onder|minder as|laer as|mas mababa sa|से कम|سے کم|低于|小于|少于|<)';
  // Folded like the question but keeping signs and decimals, for the numbers in a condition.
  const fold = (s) => ` ${String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()} `;
  const ABOVE = fold(ABOVE_RAW).trim();
  const BELOW = fold(BELOW_RAW).trim();
  const RADIOACTIVE = words(['radioactive', 'radioaktiv', 'radiactivo', 'radiactiva', 'radioactif', 'radioattivo', 'radioativo', 'radioaktief', 'radyoaktibo', 'रेडियोधर्मी', 'تابکار', '放射性']);
  const NUMBER ='(-?\\d+(?:[.,]\\d+)?)\\s*(°?\\s?[ckf]\\b|kelvin|celsius|fahrenheit)?';

  // ---------- Quizzes (QuizRun.cs), from the flashcard question generators ----------
  // A run is a few multiple-choice questions; the options come back as chips. Right answers earn the flashcards' XP.
  const QUIZ_TOPICS = { mass: 'atomic_mass', density: 'density', en: 'electronegativity', melt: 'element_melting_celsius', boil: 'element_boiling_celsius', number: 'atomic_number', discoverer: 'discovered_by', year: 'discovery_year', phase: 'phase_stp', appearance: 'appearance', block: 'block', radioactive: 'radioactive', electrical: 'electrical_type', magnetic: 'magnetic_type', neutrons: 'isotope_neutrons' };
  const QUIZ_MIX = ['valence_electrons', 'isotope_neutrons', 'element_symbols', 'element_names', 'atomic_number', 'discovered_by', 'discovery_year', 'appearance', 'element_classifications', 'periodic_period', 'periodic_group', 'atomic_mass', 'density', 'phase_stp', 'compare_pair', 'odd_one_out_series'];
  const QUIZ_SCOPED = ['element_symbols', 'atomic_number', 'discovered_by', 'discovery_year', 'appearance', 'atomic_mass', 'density', 'phase_stp', 'block', 'electronegativity'];
  let run = null;
  // "Review", "what should I study": the study coach's due cards as a run (QuizRun.AsksForReview).
  const REVIEW = words(['review', 'revise', 'what should i study', 'study session', 'study coach', 'repetera', 'plugga', 'vad ska jag plugga', 'wiederholen', 'wiederholung', 'was soll ich lernen', 'réviser', 'révision', 'que dois je réviser', 'repasar', 'repaso', 'qué debo estudiar', 'ripassare', 'ripasso', 'cosa devo studiare', 'revisar', 'revisão', 'o que devo estudar', 'hersien', 'hersiening', 'balikan', 'pagbabalik-aral', 'दोहराना', 'दोहराव', 'دہرائی', '复习', '复习一下']);
  const studying = () => c.getAccount().rank >= 1;

  async function startReview() {
    if (!studying()) return { text: T('The study coach is part of PRO: it remembers the quiz questions you miss and brings each one back just before you’d forget it.'), actions: [{ label: T('Get PRO'), href: `${BASE}pro/` }] };
    const qs = [];
    for (const key of due()) {
      const card = parseKey(key);
      if (!card || !SKILLS.has(card.skill)) continue;
      const [q] = await quizQuestions([card.skill], 1, [card.slug]);
      if (q) qs.push(q);
    }
    if (!qs.length) return { text: T('Nothing is due for review right now. The quiz questions you miss come back here when it’s time to practise them.'), suggestions: [T('Start a quiz')] };
    run = { qs, i: 0, right: 0, xp: 0 };
    return { text: `${T('Time to review: **{1} questions** you’re due to practise. Tap an answer, or say stop to end it.', { 1: num(qs.length) })}\n\n${runQuestion()}`, options: options() };
  }

  const runQuestion = () => T('**Question {1} of {2}.** {3}', { 1: num(run.i + 1), 2: num(run.qs.length), 3: run.qs[run.i].text });
  const options = () => run.qs[run.i].options.map(String);

  async function startQuiz(q, ctx) {
    const m = q.match(/ (\d{1,2}) /);
    const count = Math.min(Math.max(m ? Number(m[1]) : 5, 1), 20);
    let slugs = null, label = null;
    if (ctx.cat) { slugs = data().elements.filter((e) => e.cat === ctx.cat.key).map((e) => e.slug); label = ctx.cat.label; }
    else if (ctx.els.length) { const list = ctx.els.map(c.byNumber); slugs = list.map((e) => e.slug); label = list.length <= 3 ? list.map(c.elName).join(', ') : T('{1} elements', { 1: num(list.length) }); }
    const keys = ctx.field && QUIZ_TOPICS[ctx.field.k] ? [QUIZ_TOPICS[ctx.field.k]] : slugs ? QUIZ_SCOPED : QUIZ_MIX;
    const qs = await quizQuestions(keys, count, slugs);
    if (!qs.length) return { text: T('I couldn’t make questions on that. Try a group, a period, a family of elements or a single element.') };
    run = { qs, i: 0, right: 0, xp: 0 };
    const intro = label ? T('A quiz of **{1} questions** on {2}. Tap an answer, or say stop to end it.', { 1: num(qs.length), 2: label }) : T('A quiz of **{1} questions** from the whole table. Tap an answer, or say stop to end it.', { 1: num(qs.length) });
    return { text: `${intro}\n\n${runQuestion()}`, options: options() };
  }

  function answerQuiz(raw, q) {
    if (has(q, STOP) && q.trim().split(' ').length <= 3) {
      const r = run; run = null;
      return { text: T('Quiz stopped: **{1} of {2}** right, **{3} XP** earned.', { 1: num(r.right), 2: num(r.i), 3: num(r.xp) }) };
    }
    const cur = run.qs[run.i];
    const chosen = cur.options.map(String).find((o) => norm(o) === q);
    if (!chosen) { run = null; return null; } // anything else is a new question: the run ends quietly
    let verdict;
    // Every answer in a run reviews its card, in a quiz or a review (roadmap 2.6), for PRO.
    if (studying() && SKILLS.has(cur.key) && cur.subject) record(cur.key, cur.subject, chosen === String(cur.answer));
    if (chosen === String(cur.answer)) {
      run.right++; run.xp += cur.xp;
      try { const p = loadProgress(); p.xp = (p.xp || 0) + cur.xp; saveProgress(p); } catch {}
      verdict = T('✨ Right! **+{1} XP**.', { 1: num(cur.xp) });
    } else verdict = T('Not quite: the answer was **{1}**.', { 1: cur.answer });
    run.i++;
    if (run.i >= run.qs.length) {
      const r = run; run = null;
      return { text: `${verdict}\n\n${T('That’s the quiz: **{1} of {2}** right, **{3} XP** earned.', { 1: num(r.right), 2: num(r.qs.length), 3: num(r.xp) })}`, suggestions: [T('Start a quiz')] };
    }
    return { text: `${verdict}\n\n${runQuestion()}`, options: options() };
  }

  // ---------- Facts (strings.xml ai_facts, and DataFacts.cs: extremes read off the data) ----------
  // T() needs the literal strings to find their translations: listed once here for the extractor.
  const _FACTS_T = () => [T('Did you know? Oxygen is the most abundant element in Earth’s crust!'), T('Fun fact: Gold never rusts or corrodes. It stays shiny forever!'), T('Here’s something cool: Hydrogen is the most abundant element in the universe! 🌌'), T('Amazing: Carbon is the basis for all known life on Earth!'), T('Interesting: Helium is the only element that doesn’t solidify under normal pressure!'), T('Fun fact: Mercury is the only element that is liquid at room temperature! 💧'), T('Did you know? The element francium is so radioactive it would vaporize instantly!')];
  function fact() {
    if (Math.random() < 0.5) return pick(_FACTS_T());
    const f = fieldByKey(pick(['density', 'melt', 'boil', 'en', 'mass', 'radius', 'ie']));
    const ranked = c.rank(f);
    const high = Math.random() < 0.5;
    const r = high ? ranked[0] : ranked[ranked.length - 1];
    const el = c.byNumber(r.n);
    return high
      ? T('**{1}** has the highest {2} of the {3} elements with a recorded value: {4}.', { 1: c.capName(el), 2: c.fieldName(f), 3: num(ranked.length), 4: c.show(el, f) })
      : T('**{1}** has the lowest {2} of the {3} elements with a recorded value: {4}.', { 1: c.capName(el), 2: c.fieldName(f), 3: num(ranked.length), 4: c.show(el, f) });
  }

  // ---------- The app's own features (AppFeatures.cs), with a link to the tool ----------
  const FEATURES = [
    [words(['flashcard', 'flash card', 'mini game', 'minispel', 'karteikarte', 'tarjetas', 'cartes mémoire', 'flashcards']), 'The app has several **flashcard mini-games** for element symbols, atomic masses and classifications, with a level and XP to track.', 'flashcards/'],
    [words(['unit converter', 'enhetsomvandlare', 'einheitenumrechner', 'conversor de unidades', 'convertisseur', 'convertitore']), 'The app includes a **unit converter** for temperatures and other scientific units. You can also just ask me, for example "convert 500 K to °C".', 'unit-converter/'],
    [words(['balancer', 'balance equation', 'ekvationsbalanserare', 'balansera', 'ausgleichen', 'balancear', 'équilibrer', 'bilanciare']), 'The **chemical reaction balancer** helps you balance equations and save favourites. You can also ask me here — write something like Fe + O2 -> Fe2O3.', 'equation-balancer/'],
    [words(['molar mass calculator', 'calculator', 'kalkylator', 'rechner', 'calculadora', 'calculatrice', 'calcolatrice']), 'There is a built-in **molar mass calculator** for working out the molecular weight of complex compounds. I can also do it here — just give me a formula.', 'calculator/'],
    [words(['ideal gas', 'idealgas', 'gas ideal', 'gaz parfait', 'gas ideale']), 'Use the **ideal gas calculator** to find pressure, volume, moles or temperature from PV = nRT.', 'ideal-gas/'],
    [words(['nuclide', 'nuklid', 'núclido', 'nucléide', 'nuclide table']), 'The app includes a comprehensive **Table of Nuclides** showing isotopes for all elements, colour-coded by decay type (alpha, beta, and so on).', 'tables/'],
    [words(['achievement', 'prestation', 'utmärkelse', 'erfolg', 'logro', 'succès', 'obiettivo', 'conquista']), 'Track your progress with **achievements** and usage statistics on the user page.', 'account/'],
  ];
  const _FEATURES_T = { 'flashcards/': () => T('The app has several **flashcard mini-games** for element symbols, atomic masses and classifications, with a level and XP to track.'), 'unit-converter/': () => T('The app includes a **unit converter** for temperatures and other scientific units. You can also just ask me, for example "convert 500 K to °C".'), 'equation-balancer/': () => T('The **chemical reaction balancer** helps you balance equations and save favourites. You can also ask me here — write something like Fe + O2 -> Fe2O3.'), 'calculator/': () => T('There is a built-in **molar mass calculator** for working out the molecular weight of complex compounds. I can also do it here — just give me a formula.'), 'ideal-gas/': () => T('Use the **ideal gas calculator** to find pressure, volume, moles or temperature from PV = nRT.'), 'tables/': () => T('The app includes a comprehensive **Table of Nuclides** showing isotopes for all elements, colour-coded by decay type (alpha, beta, and so on).'), 'account/': () => T('Track your progress with **achievements** and usage statistics on the user page.') };
  const PAGE_NAMES = { 'flashcards/': 'Flashcards', 'unit-converter/': 'Unit Converter', 'equation-balancer/': 'Equation Balancer', 'calculator/': 'Calculator', 'ideal-gas/': 'Ideal Gas Calculator', 'tables/': 'Tables', 'account/': 'User Page' };

  // ---------- Concepts, trends and blocks (the strings the Android personality answers with) ----------
  const CONCEPTS = [
    ['isotope', words(['isotope', 'isotop', 'isótopo', 'isotopo', 'isotoop', 'आइसोटोप', 'آئسوٹوپ', '同位素']), () => T('An **isotope** is a variation of an element with the same number of protons but a different number of neutrons. This affects its atomic mass!')],
    ['en', words(['electronegativ', 'elektronegativ', 'electronegatividad', 'électronégativité', 'elettronegatività', 'eletronegatividade', 'elektronegatiwiteit', 'elektronegatibidad', 'इलेक्ट्रोनगेटिविटी', 'الیکٹرون نیگیٹوٹی', '电负性']), () => T('**Electronegativity** measures how strongly an atom pulls electrons towards itself in a chemical bond. Fluorine is the most electronegative!')],
    ['ie', words(['ionization energy', 'ionisation energy', 'joniseringsenergi', 'ionisierungsenergie', 'energía de ionización', 'énergie d’ionisation', 'energia di ionizzazione', 'energia de ionização', '电离能']), () => T('**Ionization energy** is the energy required to remove an electron from an atom. It generally increases as you move right across the periodic table.')],
    ['radio', words(['radioactivity', 'radioaktivitet', 'radioaktivität', 'radiactividad', 'radioactivité', 'radioattività', 'radioatividade', 'रेडियोधर्मिता', 'تابکاری', '放射性']), () => T('**Radioactivity** is the process by which an unstable atomic nucleus loses energy by emitting radiation. Elements like Uranium are famous for this!')],
    ['valence', words(['valence electron', 'valenselektron', 'valenzelektron', 'electrones de valencia', 'électrons de valence', 'elettroni di valenza', 'elétrons de valência', '价电子']), () => T('**Valence electrons** are the electrons in the outermost shell of an atom. they determine how an element reacts with others.')],
    ['shell', words(['electron shell', 'elektronskal', 'elektronenschale', 'capa electrónica', 'couche électronique', 'guscio elettronico', 'camada eletrônica', '电子层']), () => T('Electrons reside in **shells** (energy levels) around the nucleus. The configuration determines the element’s position in the table.')],
    ['orbital', words(['orbital', 'orbitaler', 'orbitale', 'orbitales', 'orbitais', '轨道']), () => T('**Orbitals** are regions in space around a nucleus where there is a high probability of finding an electron. They have shapes like s, p, d, and f.')],
    ['proton', words(['proton', 'protón', 'próton', 'प्रोटॉन', 'پروٹون', '质子']), () => T('**Protons** are positively charged particles in the nucleus. The number of protons (Atomic Number) defines which element it is!')],
    ['neutron', words(['neutron', 'neutrón', 'nêutron', 'न्यूट्रॉन', 'نیوٹران', '中子']), () => T('**Neutrons** are neutral particles in the nucleus. They add mass and help stabilize the nucleus, especially in heavier elements.')],
    ['electron', words(['electron', 'elektron', 'electrón', 'électron', 'elettrone', 'elétron', 'इलेक्ट्रॉन', 'الیکٹران', '电子']), () => T('**Electrons** are negatively charged particles that orbit the nucleus. They are involved in bonding and electricity.')],
    ['number', words(['atomic number', 'atomnummer', 'ordningstal', 'ordnungszahl', 'número atómico', 'numéro atomique', 'numero atomico', 'número atômico', '原子序数']), () => T('The **Atomic Number** is the number of protons in an atom. It’s the primary way elements are ordered in the periodic table.')],
    ['period', words(['period', 'periode', 'periodo', 'período', 'आवर्त', 'دور', '周期']), () => T('A **Period** is a horizontal row in the periodic table. Elements in the same period have the same number of electron shells.')],
    ['group', words(['group', 'grupp', 'gruppe', 'grupo', 'groupe', 'gruppo', 'groep', 'pangkat', 'समूह', 'گروپ', '族']), () => T('A **Group** is a vertical column. Elements in a group usually have similar chemical properties and the same number of valence electrons.')],
  ];
  const DEFINE = /^ (what is|what are|whats|what s|define|explain|meaning of|vad ar|vad betyder|forklara|was ist|was sind|erklare|que es|que son|explica|qu est ce qu|qu est ce que|c est quoi|explique|cos e|che cos e|spiega|o que e|o que sao|explique|wat is|verduidelik|ano ang|ipaliwanag|क्या है|کیا ہے|什么是|解释)\b|(क्या है|کیا ہے|是什么) $/;

  function concept(q) {
    for (const [, list, say] of CONCEPTS) if (has(q, list)) return say();
    return null;
  }

  function trend(q, field) {
    const k = field && field.k;
    if (k === 'en' || has(q, words(['electronegativ', 'elektronegativ', '电负性']))) return T('Electronegativity generally increases from left to right across a period and decreases down a group. Fluorine is the champion here!');
    if (k === 'radius' || k === 'covalent' || k === 'vdw') return T('Atomic radius decreases across a period (left to right) because the nucleus pulls electrons tighter, and increases down a group as more shells are added.');
    if (k === 'ie') return T('Ionization energy increases across a period and decreases down a group. It gets harder to pull away an electron as you move right!');
    if (has(q, words(['metallic', 'metallisk', 'metallisch', 'metálico', 'métallique', 'metallico', '金属性']))) return T('Metallic character decreases across a period and increases down a group. The most metallic elements are at the bottom left (like Francium).');
    return T('Periodic trends are patterns in the properties of elements! Which trend are you curious about: Atomic Radius, Electronegativity, or Ionization Energy?');
  }

  function block(q) {
    const m = q.match(/ ([spdf]) ?(?:block|blocket|block|bloque|bloc|blocco|bloco|blok|区) /);
    if (!m) return null;
    return { s: T('The s-block consists of the first two groups: alkali metals, alkaline earth metals, plus hydrogen and helium.'), p: T('The p-block contains groups 13 to 18, including all nonmetals (except H and He), metalloids, and post-transition metals.'), d: T('The d-block contains the transition metals from groups 3 to 12.'), f: T('The f-block contains the lanthanide and actinide series, usually shown below the main table.') }[m[1]];
  }

  // ---------- One element: valence, oxidation states, neighbours, safety, spectrum, narrative ----------
  function valence(el) {
    if (el.cat === 'alkali') return T('As an Alkali Metal, it has **1 valence electron** in its outer shell.');
    if (el.cat === 'alkaline-earth') return T('As an Alkaline Earth Metal, it has **2 valence electrons**.');
    if (el.cat === 'halogen') return T('As a Halogen, it has **7 valence electrons** and is very eager to gain one more!');
    if (el.slug === 'helium') return T('Helium has **2 valence electrons**, completing its only shell.');
    if (el.cat === 'noble-gas') return T('It has a full outer shell of **8 valence electrons**, making it very stable.');
    const g = el.group;
    if (g === 1 || g === 2) return T('**{name}** has **{n}** valence electrons.', { name: c.elName(el), n: num(g) });
    if (g >= 13 && g <= 18) return T('**{name}** has **{n}** valence electrons.', { name: c.elName(el), n: num(g - 10) });
    return T('**{name}** is a transition metal: its valence electrons are spread over two shells, so the number depends on the compound. Its electron configuration is {config}.', { name: c.elName(el), config: c.show(el, fieldByKey('config')) || '—' });
  }

  async function oxidation(el) {
    const d = await fullData(el);
    const list = (v) => (v && !/^-{2,}/.test(v) ? String(v).trim().split(/[\s,]+/).filter((x) => x && x !== '0') : []);
    const pos = list(d.oxidation_state_pos).map((x) => `+${x}`), neg = list(d.oxidation_state_neg).map((x) => `−${x}`);
    if (!pos.length && !neg.length) return T('I don’t have the {field} of {name} in Atomic’s data.', { field: T('Oxidation States').toLocaleLowerCase(LANG), name: c.elName(el) });
    return [T('{1} has several possible oxidation states.', { 1: c.capName(el) }), pos.length && T('• Positive: {1}', { 1: pos.join(', ') }), neg.length && T('• Negative: {1}', { 1: neg.join(', ') })].filter(Boolean).join('\n');
  }

  function neighbour(el, after) {
    const other = c.byNumber(el.n + (after ? 1 : -1));
    if (!other) return null;
    c.state.focus = other.n;
    return { text: after ? T('**{1}** (atomic number {2}) comes immediately after {3}.', { 1: c.capName(other), 2: num(other.n), 3: c.elName(el) }) : T('**{1}** (atomic number {2}) comes immediately before {3}.', { 1: c.capName(other), 2: num(other.n), 3: c.elName(el) }), actions: [c.link(other)] };
  }

  async function safety(el) {
    const lines = [];
    const radioactive = /yes/i.test(el.v.radioactive || '');
    if (c.getAccount().rank < 1) {
      if (radioactive) lines.push(T('This element is radioactive.'));
      lines.push(T('That answer is part of {1}. Upgrade to unlock it.', { 1: 'PRO' }));
      return { text: lines.join(' '), actions: [{ label: T('Get PRO'), href: `${BASE}pro/` }, c.link(el)] };
    }
    const p = await c.proValues(el);
    const h = Number(p.health), f = Number(p.flammability), i = Number(p.instability);
    if (![h, f, i].some(Number.isFinite)) {
      lines.push(T('No NFPA hazard ratings are recorded for {1}.', { 1: c.elName(el) }));
    } else {
      lines.push(T('Safety profile for {1} (NFPA 704):', { 1: c.capName(el) }));
      const HEALTH = [T('Normal material'), T('Slightly hazardous'), T('Hazardous'), T('Extreme danger'), T('Deadly')];
      const FIRE = [T('Will not burn'), T('Must be preheated to burn'), T('Ignites when moderately heated'), T('Ignites at normal temperatures'), T('Extremely flammable')];
      if (Number.isFinite(h)) lines.push(T('• **Health:** {1}/4 ({2})', { 1: num(h), 2: HEALTH[h] }));
      if (Number.isFinite(f)) lines.push(T('• **Flammability:** {1}/4 ({2})', { 1: num(f), 2: FIRE[f] }));
      if (Number.isFinite(i)) lines.push(T('• **Instability:** {1}/4', { 1: num(i) }));
      const sp = String(p.special || '').toUpperCase();
      const special = /W/.test(sp) ? T('Reacts with water') : /OX/.test(sp) ? T('Oxidiser') : /SA/.test(sp) ? T('Simple asphyxiant') : null;
      if (special) lines.push(T('• **Special:** {1}', { 1: special }));
      if (h >= 3) lines.push(T('Caution: This element is highly hazardous to health!'));
      if (f >= 3) lines.push(T('Caution: This element is extremely flammable!'));
    }
    if (radioactive) lines.push(T('This element is radioactive.'));
    const sp2 = String(p.special || '').trim();
    const chart = [h, f, i].some(Number.isFinite) ? { kind: 'nfpa', title: 'NFPA 704', health: Number.isFinite(h) ? h : '', fire: Number.isFinite(f) ? f : '', instability: Number.isFinite(i) ? i : '', special: /^-*$/.test(sp2) ? '' : sp2 } : null;
    return { text: lines.join('\n'), actions: [c.link(el)], chart };
  }

  function spectrum(el) {
    return { text: T('Here is the emission spectrum of {1}: the light its atoms give off when excited electrons drop back down. The app stores it as an image, so I can show the pattern but cannot name individual lines.', { 1: c.elName(el) }), image: { src: data().spectrum.replace('{symbol}', el.s), alt: T('Emission spectrum of {name}', { name: c.elName(el) }) }, actions: [c.link(el)] };
  }

  // ElementNarrative.cs: the sentences of the element's description that are about this topic.
  const NARRATIVE = {
    usage: [words(['use', 'uses', 'used', 'application', 'industry', 'används', 'användning', 'användningsområde', 'verwendung', 'verwendet', 'nutzen', 'utilisation', 'utilisé', 'uso', 'usos', 'utilizado', 'usi', 'impiego', 'utilizzato', 'utilização', 'gebruik', 'gamit', 'उपयोग', 'प्रयोग', 'استعمال', '用途', '应用']), ['use', 'used', 'industr', 'medic', 'applica', 'important', 'alloy', 'produc', 'manufact', 'fuel', 'battery', 'weapon', 'catalys']],
    bio: [words(['body', 'blood', 'health', 'biological', 'biology', 'diet', 'nutrition', 'kropp', 'kroppen', 'blod', 'hälsa', 'biologisk', 'körper', 'blut', 'gesundheit', 'biologisch', 'cuerpo', 'sangre', 'salud', 'biológico', 'corps', 'sang', 'santé', 'biologique', 'corpo', 'sangue', 'salute', 'biologico', 'saúde', 'liggaam', 'katawan', 'शरीर', 'जैविक', 'جسم', '身体', '生物']), ['living', 'organism', 'biolog', 'body', 'blood', 'health', 'toxic', 'essential', 'nutri', 'enzyme', 'protein', 'cell', 'life', 'human']],
    name: [words(['name', 'named', 'called', 'origin', 'etymology', 'namn', 'heter', 'ursprung', 'namnet', 'kommer namnet', 'name', 'herkunft', 'nombre', 'origen', 'nom', 'origine', 'nome', 'origem', 'naam', 'pangalan', 'नाम', 'نام', '名字', '名称', '起源']), ['name', 'named', 'greek', 'latin', 'word', 'from the', 'derive', 'honou', 'after']],
  };
  const WHY_HOW = /\b(why|how|where|what|varför|hur|var|vad|warum|wie|wo|was|por que|cómo|como|dónde|qué|pourquoi|comment|où|quel|perché|come|dove|cosa|porque|onde|o que|hoekom|hoe|waar|wat|bakit|paano|saan|ano)\b|क्यों|कैसे|कहाँ|क्या|کیوں|کیسے|کہاں|کیا|为什么|怎么|哪里|什么/;

  function narrativeTopic(q) {
    if (has(q, NARRATIVE.bio[0])) return 'bio';
    if (has(q, NARRATIVE.name[0]) && WHY_HOW.test(q)) return 'name';
    if (has(q, NARRATIVE.usage[0])) return 'usage';
    return null;
  }

  const sentences = (s) => String(s || '').replace(/\s*\(\/[^)]*\/\)/g, '').match(/[^.!?。！？।۔]+(?:[.!?]+(?:\s|$)|[。！？।۔]+)/g) || [];
  function narrative(el, topic) {
    const en = sentences(el.d);
    const want = NARRATIVE[topic][1];
    const idx = en.map((s, i) => (want.some((w) => s.toLowerCase().includes(w)) ? i : -1)).filter((i) => i >= 0);
    const name = c.elName(el);
    if (!idx.length) {
      if (topic === 'usage') return T('I don’t have a specific list of uses for {1}, but it’s a fascinating element! You can read more in the detailed description.', { 1: name });
      if (topic === 'bio') return T('I don’t have detailed biological data for {1}, but standard safety says:', { 1: name }).replace(/[:：]\s*$/, '.');
      const who = c.show(el, fieldByKey('discoverer')), year = c.show(el, fieldByKey('year'));
      return T('I’m not exactly sure about the root of its name, but it was discovered by {2} in {3}.', { 2: who || '—', 3: year || '—' });
    }
    // The same sentences in the visitor's language when the translation splits into as many; otherwise English.
    const tr = sentences(c.trValue(el.d, el.slug));
    const useTr = LANG !== 'en' && tr.length === en.length;
    const body = idx.slice(0, 4).map((i) => (useTr ? tr[i] : en[i]).trim()).join(' ');
    const header = topic === 'usage' ? T('Here are some common applications and facts about **{1}**:', { 1: name }) : topic === 'bio' ? T('Regarding its biological role, here’s what I found about **{1}**:', { 1: name }) : T('The name **{1}** has an interesting origin:', { 1: name });
    return `${header}\n\n${body}${LANG !== 'en' && !useTr ? `\n\n${T('*This reference entry is only available in English.*')}` : ''}`;
  }

  // ---------- "Tell me more" (ElementMoreInfo.cs): the next value not yet shared about the element ----------
  const TOUR = ['mass', 'phase', 'density', 'en', 'melt', 'boil', 'config', 'year', 'discoverer', 'appearance', 'radius', 'ie', 'electrical', 'magnetic', 'block', 'radioactive'];
  const shared = {};
  const noteShared = (n, k) => (shared[n] ||= new Set()).add(k);

  // ---------- Isotopes and nuclides ----------
  // Followed by a space, the end or punctuation: "How many neutrons are in carbon-14?".
  const HALF_LIFE = words(['half-life', 'half life', 'halflife', 'halveringstid', 'halbwertszeit', 'semivida', 'vida media', 'periodo de semidesintegracion', 'demi-vie', 'emivita', 'tempo di dimezzamento', 'meia-vida', 'halfleeftyd', 'halfwaardetyd', 'kalahating-buhay', 'अर्धायु', 'نصف عمر', '半衰期']);
  const NUCLIDE = /(?:^|\s)([\p{L}]{1,14})[\s-]?(\d{1,3})(?=\s|$|[?.,!;:)])/gu;
  function nuclides(q, raw) {
    const out = [];
    const tryName = (word, a) => {
      const w = word.toLowerCase();
      let el = data().elements.find((e) => e.s.toLowerCase() === w && (word === e.s || word.length > 1)) || null;
      if (!el) { const hit = data().names.find(([n]) => n === norm(word).trim()); if (hit) el = c.byNumber(hit[1]); }
      if (el && a >= el.n && a <= 300) out.push({ el, a });
    };
    for (const m of raw.matchAll(NUCLIDE)) tryName(m[1], Number(m[2]));
    for (const m of raw.matchAll(/(?:^|\s)(\d{1,3})([A-Z][a-z]?)(?=\s|$|[?.,])/g)) tryName(m[2], Number(m[1])); // "14C"
    return out.filter((x, i) => out.findIndex((y) => y.el.n === x.el.n && y.a === x.a) === i);
  }

  async function isotopeList(el) {
    const list = await isotopesOf(el);
    if (!list.length) return { text: T('I don’t have a detailed list of isotopes for {1} in my quick-access data, but you can find a comprehensive list in the Isotopes Table!', { 1: c.elName(el) }), actions: [c.link(el)] };
    const st = list.filter(stable);
    const shown = [...st, ...list.filter((i) => !stable(i) && Number.isFinite(halfSeconds(i.half))).sort((a, b) => halfSeconds(b.half) - halfSeconds(a.half))].slice(0, 8);
    const rows = shown.map((i) => (stable(i) ? T('• **{1}** — stable', { 1: i.name }) : T('• **{1}** — {2}, half-life {3}', { 1: i.name, 2: clean(i.decay), 3: clean(i.half) })));
    return { text: `**${T('Isotopes of {1}', { 1: c.capName(el) })}**\n${T('{1} known isotopes, {2} of them stable.', { 1: num(list.length), 2: num(st.length) })}\n${rows.join('\n')}`, actions: [c.link(el)], suggestions: [T('How many neutrons does {name} have?', { name: `${el.s}-${shown[0].a}` })] };
  }

  async function nuclide({ el, a }, q = '') {
    const list = await isotopesOf(el);
    const iso = list.find((i) => i.a === a);
    const n = a - el.n;
    // "What is the half-life of carbon-14?": the half-life first, then the rest.
    if (iso && has(q, HALF_LIFE)) {
      const head = stable(iso) ? T('**{1}** is stable: it does not decay, so it has no half-life.', { 1: `${el.s}-${a}` }) : T('The half-life of **{1}** is **{2}** ({3}).', { 1: `${el.s}-${a}`, 2: clean(iso.half).replace(/\b(Years?|Days?|Hours?|Minutes?|Seconds?)\b/g, (w) => w.toLowerCase()), 3: clean(iso.decay).replace(/\bB-/g, 'β⁻').replace(/\bB\+/g, 'β⁺').replace(/^A$/, 'α') });
      c.state.focus = el.n;
      return { text: head, actions: [c.link(el)] };
    }
    let text = `**${T('{1}-{2}', { 1: c.capName(el), 2: num(a) })}**\n${T('• **Protons:** {1}\n• **Neutrons:** {2}\n• **Mass number:** {3}', { 1: num(el.n), 2: num(n), 3: num(a) })}\n${T('Neutrons = mass number − atomic number = {1} − {2} = **{3}**.', { 1: num(a), 2: num(el.n), 3: num(n) })}`;
    if (iso) text += '\n' + (stable(iso) ? T('• **{1}** — stable', { 1: iso.name }) : T('• **{1}** — {2}, half-life {3}', { 1: iso.name, 2: clean(iso.decay), 3: clean(iso.half) }));
    else if (list.length) text += '\n' + T('not listed in the isotope table');
    c.state.focus = el.n;
    return { text, actions: [c.link(el)] };
  }

  function compareNuclides(x, y) {
    const nx = x.a - x.el.n, ny = y.a - y.el.n;
    const lx = `${x.el.s}-${x.a}`, ly = `${y.el.s}-${y.a}`;
    const rows = [[T('Protons'), num(x.el.n), num(y.el.n)], [T('Neutrons'), num(nx), num(ny)], [T('Mass number'), num(x.a), num(y.a)]].map(([l, a, b]) => T('• **{1}**: {2} vs {3}', { 1: l, 2: a, 3: b }));
    let text = `**${T('{1} vs {2}', { 1: lx, 2: ly })}**\n${rows.join('\n')}`;
    if (x.el.n === y.el.n) text += '\n' + T('Both are isotopes of {1}, so they have the same {2} protons and differ only in neutrons.', { 1: c.elName(x.el), 2: num(x.el.n) }) + ' ' + T('{1} has {2} neutrons, {3} has {4} — a difference of {5}.', { 1: lx, 2: num(nx), 3: ly, 4: num(ny), 5: num(Math.abs(nx - ny)) });
    return { text, actions: [c.link(x.el)] };
  }

  // Half-lives as written in the data ("5,730 years", "3.5×10^−21 (s)", "126.5 (ms)") in seconds.
  const UNIT_S = [[/^(ys|yoctoseconds?)$/, 1e-24], [/^(zs|zeptoseconds?)$/, 1e-21], [/^(as|attoseconds?)$/, 1e-18], [/^(fs|femtoseconds?)$/, 1e-15], [/^(ps|picoseconds?)$/, 1e-12], [/^(ns|nanoseconds?)$/, 1e-9], [/^(µs|μs|us|microseconds?)$/, 1e-6], [/^(ms|milliseconds?)$/, 1e-3], [/^(s|sec|seconds?)$/, 1], [/^(m|min|minutes?)$/, 60], [/^(h|hr|hours?)$/, 3600], [/^(d|days?)$/, 86400], [/^(y|yr|years?|a)$/, 31557600], [/^(ky|kyr|ka)$/, 31557600e3], [/^(my|myr|ma)$/, 31557600e6], [/^(gy|gyr|ga)$/, 31557600e9]];
  function halfSeconds(h) {
    const s = String(h || '').replace(/,(?=\d{3})/g, '').replace(/[()]/g, ' ').replace(/[−–]/g, '-');
    const m = s.match(/(\d+(?:\.\d+)?)\s*(?:[×x*]\s*10\^?\s*(-?\d+))?\s*([a-zµμ]+)/i);
    if (!m) return NaN;
    const unit = UNIT_S.find(([re]) => re.test(m[3].toLowerCase()));
    return unit ? Number(m[1]) * 10 ** Number(m[2] || 0) * unit[1] : NaN;
  }

  // ---------- Filters, counts and aggregates (FILTER_LIST, AGGREGATE) ----------
  function filters(q, ctx) {
    const conds = [];
    let field = ctx.field && ctx.field.num ? ctx.field : null;
    const toC = (v, u) => { u = (u || '').replace(/[°\s]/g, '').toLowerCase(); return u === 'k' || u === 'kelvin' ? v - 273.15 : u === 'f' || u === 'fahrenheit' ? ((v - 32) * 5) / 9 : v; };
    const val = (m) => (field && field.temp ? toC(Number(m[1].replace(',', '.')), m[2]) : Number(m[1].replace(',', '.')));
    let m, ranged = false;
    const qn = fold(ctx.raw);
    if (field && (m = qn.match(new RegExp(`${ABOVE}\\s*${NUMBER}`)))) { const lim = val(m); conds.push((e) => c.numeric(e.v[field.k]) > lim); ranged = true; }
    if (field && (m = qn.match(new RegExp(`${BELOW}\\s*${NUMBER}`)))) { const lim = val(m); conds.push((e) => c.numeric(e.v[field.k]) < lim); ranged = true; }
    for (const [phase, list] of Object.entries(PHASES)) if (has(q, list)) conds.push((e) => (e.v.phase || '').toLowerCase() === phase.toLowerCase());
    if (has(q, RADIOACTIVE)) conds.push((e) => /yes/i.test(e.v.radioactive || ''));
    if (ctx.cat) conds.push((e) => e.cat === ctx.cat.key);
    if (ctx.period) conds.push((e) => e.period === ctx.period);
    if (ctx.group) conds.push((e) => e.group === ctx.group);
    const counting = has(q, COUNT), listing = has(q, LIST), agg = has(q, AVG) ? 'avg' : has(q, MEDIAN) ? 'median' : has(q, TOTAL) && field ? 'sum' : null;
    const comparing = conds.length && (qn.match(new RegExp(ABOVE)) || qn.match(new RegExp(BELOW)));
    if (!conds.length) return null;
    if (!(counting || listing || agg || comparing || (conds.length >= 2))) return null;
    // "Which noble gas has the lowest boiling point?": a ranking (assets/ai.js superlative), even though "gas" reads as a phase too.
    if ((ctx.high || ctx.low) && field && !counting && !agg && !ranged) return null;
    if (ctx.els.length) return null;
    const list = data().elements.filter((e) => conds.every((f) => f(e)));
    if (agg && field) {
      const vals = list.map((e) => ({ e, x: c.numeric(e.v[field.k]) })).filter((r) => Number.isFinite(r.x)).sort((a, b) => a.x - b.x);
      if (!vals.length) return { text: T('No elements match those conditions.') };
      const xs = vals.map((r) => r.x);
      const value = agg === 'avg' ? xs.reduce((a, b) => a + b, 0) / xs.length : agg === 'sum' ? xs.reduce((a, b) => a + b, 0) : xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
      const unit = (c.show(vals[0].e, field) || '').replace(/^[-−\d.,\s]+/, '').split(' (')[0];
      const label = agg === 'avg' ? T('Average {1}', { 1: c.fieldName(field) }) : agg === 'sum' ? T('Total {1}', { 1: c.fieldName(field) }) : T('Median {1}', { 1: c.fieldName(field) });
      const lines = [T('**{1}**: {2}', { 1: c.cap(label), 2: `${fmt(value)} ${unit}`.trim() }), T('Calculated over {1} of {2} matching elements.', { 1: num(vals.length), 2: num(list.length) }), T('Ranges from {1} ({2}) to {3} ({4}).', { 1: c.capName(vals[0].e), 2: c.show(vals[0].e, field), 3: c.capName(vals[vals.length - 1].e), 4: c.show(vals[vals.length - 1].e, field) })];
      return { text: lines.join('\n') };
    }
    if (!list.length) return { text: T('No elements match those conditions.') };
    if (counting) return { text: T('**{1}** elements match.', { 1: num(list.length) }) + (list.length <= 30 ? `\n${list.map(c.capName).join(', ')}.` : '') };
    const max = 30;
    const shown = field ? [...list].sort((a, b) => c.numeric(b.v[field.k]) - c.numeric(a.v[field.k])).slice(0, max) : list.slice(0, max);
    const head = list.length > max ? T('Top {1} of {2} matching elements:', { 1: num(max), 2: num(list.length) }) : T('{1} elements match:', { 1: num(list.length) });
    if (field) return { text: head, table: { head: [T('Element'), T(field.label)], rows: shown.map((e) => [c.capName(e), c.show(e, field)]) } };
    return { text: `${head}\n${shown.map(c.capName).join(', ')}.` };
  }

  // ---------- Calculations ----------
  const formulaLike = (t) => /^(?:\d*(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+(?:[·*.]\d*(?:[A-Z][a-z]?\d*)+)?)$/.test(t) && (/\d/.test(t) || /[A-Z][a-z]?[A-Z]/.test(t));
  // Not "14C" (a nuclide) and no count of 100 or more ("U235").
  const sane = (t) => !/^\d+[A-Z][a-z]?$/.test(t) && !/\d{3}/.test(t);
  const findFormula = (raw) => (raw.match(/[A-Za-z0-9()·*.]+/g) || []).map((t) => t.replace(/[.]+$/, '')).find((t) => formulaLike(t) && sane(t)) || null;

  async function formulaMass(f, steps) {
    const els = await symbols();
    const r = molarMass(f, els);
    if (!r || !r.parts.length) return null;
    const rows = r.parts.map((p) => T('• **{1}** ×{2} — {3} g/mol ({4}%)', { 1: p.symbol, 2: num(p.count), 3: fmt(p.mass, 6), 4: fmt(p.percent, 3) }));
    return { r, text: `${T('The molar mass of **{1}** is **{2} g/mol**.', { 1: f, 2: fmt(r.total, 6) })}\n\n**${T('Composition of {1}', { 1: f })}**\n${rows.join('\n')}`, actions: [{ label: T('Calculator'), href: `${BASE}calculator/` }] };
  }

  async function moles(q, raw, f) {
    const g = raw.match(/(\d+(?:[.,]\d+)?)\s*(g|grams?|gram|gramm|gramos|grammes|grammi|gramas)\b/i);
    const mol = raw.match(/(\d+(?:[.,]\d+)?)\s*(mol|moles?|mols?|mole)\b/i);
    const toN = (s) => Number(s.replace(',', '.'));
    const els = await symbols();
    const m = molarMass(f, els);
    if (!m || !m.total) return null;
    const steps = `\n\n${T('m is the mass, M the molar mass, n the amount in moles, N the number of particles and N_A Avogadro’s constant.')}`;
    if (g) {
      const n = toN(g[1]) / m.total;
      const parts = has(q, words(['atom', 'molecule', 'particle', 'partikel', 'molekyl', 'teilchen', 'molekül', 'partícula', 'molécula', 'particule', 'particella', 'molecola', '粒子', '分子', '原子'])) ? `\n${T('**{1} mol** contains **{2}** particles.', { 1: fmt(n), 2: sci(n * 6.02214076e23) })} ${T('Using Avogadro’s number, 6.02214076 × 10²³ per mole.')}` : '';
      return { text: `${T('**{1} g** of {2} is **{3} mol**.', { 1: num(toN(g[1])), 2: f, 3: fmt(n) })}${parts}\n\nn = m / M = ${num(toN(g[1]))} g / ${fmt(m.total, 6)} g/mol${steps}` };
    }
    if (mol) {
      const n = toN(mol[1]);
      return { text: `${T('**{1} mol** contains **{2}** particles.', { 1: num(n), 2: sci(n * 6.02214076e23) })}\nm = n × M = ${num(n)} mol × ${fmt(m.total, 6)} g/mol = **${fmt(n * m.total)} g**\n${T('Using Avogadro’s number, 6.02214076 × 10²³ per mole.')}` };
    }
    return null;
  }
  const sci = (v) => { if (!Number.isFinite(v)) return '—'; const e = Math.floor(Math.log10(Math.abs(v))); return `${num(Number((v / 10 ** e).toFixed(3)))} × 10${String(e).replace(/-/, '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])}`; };

  async function equation(raw) {
    if (!/(->|→|=>|⟶|=)/.test(raw)) return null;
    // The equation itself, without "Balance" or "please" around it: formulas joined by "+" on both sides.
    const F = '\\d*[A-Z][A-Za-z0-9()·]*';
    const m = raw.match(new RegExp(`((?:${F}\\s*\\+\\s*)*${F})\\s*(->|→|=>|⟶|=)\\s*(${F}(?:\\s*\\+\\s*${F})*)`));
    if (!m) return null;
    const expr = `${m[1]} -> ${m[3]}`;
    const els = await symbols();
    const r = balance(expr, (s) => s in els);
    const link = [{ label: T('Equation Balancer'), href: `${BASE}equation-balancer/` }];
    if (!r.ok) {
      const text = r.reason === 'one-sided' ? (r.detail ? T('That equation cannot be balanced: {1} appears on only one side, so no set of coefficients can even it out.', { 1: r.detail }) : T('That equation cannot be balanced: an element appears on only one side, so no set of coefficients can even it out.'))
        : r.reason === 'underdetermined' ? T('That equation has more than one independent balance — it reads as two reactions written as one. Split it and I can balance each.')
        : r.reason === 'too-large' ? T('That equation needs coefficients too large to be a real reaction. Check the formulas.')
        : r.reason === 'no-solution' ? T('That equation has no balance with whole positive coefficients.')
        : T('I could not read that as a chemical equation. Try a form like Fe + O2 -> Fe2O3.');
      return { text, actions: link };
    }
    const term = (t) => (t.coef === 1 ? '' : t.coef) + t.formula;
    const tally = r.tally.map((t) => T('• **{1}** — {2} on the left, {3} on the right', { 1: t.symbol, 2: num(t.left), 3: num(t.right) }));
    return { text: `${T('**{1} → {2}**', { 1: r.reactants.map(term).join(' + '), 2: r.products.map(term).join(' + ') })}\n\n**${T('Atom check')}**\n${tally.join('\n')}`, actions: link };
  }

  // Unit conversion: "convert 500 K to °C", "100 km in miles".
  const UNIT_WORDS = {
    Temperature: { Celsius: ['°c', 'c', 'celsius', 'degrees celsius', 'grader celsius'], Fahrenheit: ['°f', 'f', 'fahrenheit'], Kelvin: ['k', 'kelvin'] },
    Length: { Meter: ['m', 'meter', 'meters', 'metre', 'metres', 'metro', 'metros', 'mètre'], Kilometer: ['km', 'kilometer', 'kilometers', 'kilometre', 'kilómetro', 'kilomètre'], Centimeter: ['cm', 'centimeter', 'centimeters', 'centimetre'], Millimeter: ['mm', 'millimeter', 'millimeters', 'millimetre'], Inch: ['in', 'inch', 'inches', 'tum'], Foot: ['ft', 'foot', 'feet', 'fot'], Yard: ['yd', 'yard', 'yards'], Mile: ['mi', 'mile', 'miles', 'mil'] },
    Mass: { Kilogram: ['kg', 'kilogram', 'kilograms', 'kilo', 'kilogramm', 'kilogramo'], Gram: ['g', 'gram', 'grams', 'gramm', 'gramo', 'gramme'], Milligram: ['mg', 'milligram', 'milligrams'], Pound: ['lb', 'lbs', 'pound', 'pounds', 'pund'], Ounce: ['oz', 'ounce', 'ounces'] },
    Volume: { Liter: ['l', 'liter', 'liters', 'litre', 'litres', 'litro', 'litros'], Milliliter: ['ml', 'milliliter', 'milliliters', 'millilitre'], 'Cubic meter': ['m3', 'm³', 'cubic meter', 'cubic meters'], Gallon: ['gal', 'gallon', 'gallons'], Pint: ['pt', 'pint', 'pints'] },
    Energy: { Joule: ['j', 'joule', 'joules'], Kilojoule: ['kj', 'kilojoule', 'kilojoules'], Calorie: ['cal', 'calorie', 'calories', 'kalori'], Kilocalorie: ['kcal', 'kilocalorie', 'kilocalories'], 'Watt hour': ['wh', 'watt hour', 'watt hours'] },
    Pressure: { Pascal: ['pa', 'pascal'], Kilopascal: ['kpa', 'kilopascal'], Bar: ['bar'], Atmosphere: ['atm', 'atmosphere', 'atmospheres'], PSI: ['psi'] },
    Time: { Second: ['s', 'sec', 'second', 'seconds', 'sekund', 'sekunder'], Millisecond: ['ms', 'millisecond', 'milliseconds'], Minute: ['min', 'minute', 'minutes', 'minut', 'minuter'], Hour: ['h', 'hr', 'hour', 'hours', 'timme', 'timmar'], Day: ['day', 'days', 'dag', 'dagar'] },
    Velocity: { 'Meter/second': ['m/s'], 'Kilometer/hour': ['km/h', 'kmh', 'kph'], 'Mile/hour': ['mph'], 'Foot/second': ['ft/s'] },
    Power: { Watt: ['w', 'watt', 'watts'], Kilowatt: ['kw', 'kilowatt', 'kilowatts'], Megawatt: ['mw', 'megawatt'], Horsepower: ['hp', 'horsepower', 'hästkrafter'] },
    Frequency: { Hertz: ['hz', 'hertz'], Kilohertz: ['khz'], Megahertz: ['mhz'], Gigahertz: ['ghz'] },
    Force: { Newton: ['n', 'newton', 'newtons'], Kilonewton: ['kn', 'kilonewton'] },
  };
  function unitOf(word) {
    const w = word.toLowerCase().replace(/^(degrees?|grader|grad|grados|degrés|gradi|graus)\s+/, '').replace(/^°\s*/, '°').trim();
    for (const [cat, units] of Object.entries(UNIT_WORDS)) for (const [u, names] of Object.entries(units)) if (names.includes(w)) return [cat, u];
    return null;
  }
  function convert(raw) {
    const m = raw.match(/(-?\d+(?:[.,]\d+)?)\s*([°a-zA-Zµ/³3 ]{1,24}?)\s+(?:to|in|into|till|i|in|nach|zu|a|en|em|para|na|sa|में|میں|到|换成|转换为)\s+([°a-zA-Zµ/³3 ]{1,24}?)\s*[?.!]*$/i);
    if (!m) return null;
    const from = unitOf(m[2]), to = unitOf(m[3]);
    if (!from || !to || from[0] !== to[0]) return null;
    const v = Number(m[1].replace(',', '.'));
    const r = convertUnit(from[0], from[1], to[1], v);
    if (!Number.isFinite(r.result)) return null;
    const label = (u) => T(u);
    return { text: `${T('**{1} {2}** is **{3} {4}**.', { 1: num(v), 2: label(from[1]), 3: fmt(r.result, 6), 4: label(to[1]) })}${r.formula && r.formula !== 'Same unit' && from[0] === 'Temperature' ? `\n${r.formula}` : ''}`, actions: [{ label: T('Unit Converter'), href: `${BASE}unit-converter/` }] };
  }

  // Solutions: "how many grams of NaCl for 250 mL of 0.5 mol/L", "molarity of 5 g NaCl in 250 mL".
  async function solution(raw, f) {
    const vol = raw.match(/(\d+(?:[.,]\d+)?)\s*(ml|mL|l|L|liters?|litres?)\b/);
    const conc = raw.match(/(\d+(?:[.,]\d+)?)\s*(mol\/l|mol\/L|M\b|mol\s*per\s*l)/i);
    const g = raw.match(/(\d+(?:[.,]\d+)?)\s*(g|grams?)\b/i);
    if (!vol || !f) return null;
    const N = (s) => Number(s.replace(',', '.'));
    const L = /^m/i.test(vol[2]) ? N(vol[1]) / 1000 : N(vol[1]);
    const els = await symbols();
    const m = molarMass(f, els);
    if (!m || !m.total) return null;
    const work = `**${T('Working')}**\n`;
    if (conc && !g) {
      const c2 = N(conc[1]), n = c2 * L, mass = n * m.total;
      return { text: `${T('You need **{1} g** of {2} for {3} mL of {4} mol/L solution.', { 1: fmt(mass), 2: f, 3: num(L * 1000), 4: num(c2) })}\n\n${work}${T('n = c × V → {1} mol = {2} mol/L × {3} L', { 1: fmt(n), 2: num(c2), 3: num(L) })}\n${T('m = n × M → {1} g = {2} mol × {3} g/mol', { 1: fmt(mass), 2: fmt(n), 3: fmt(m.total, 6) })}` };
    }
    if (g && !conc) {
      const n = N(g[1]) / m.total, c2 = n / L;
      return { text: `${T('The concentration of {2} is **{1} mol/L**.', { 1: fmt(c2), 2: f })} ${T('That is **{1} mol** of {2}.', { 1: fmt(n), 2: f })}\n\n${work}n = m / M = ${num(N(g[1]))} g / ${fmt(m.total, 6)} g/mol\nc = n / V = ${fmt(n)} mol / ${num(L)} L` };
    }
    return null;
  }

  // Half-life decay: "how much of 100 g of carbon-14 is left after 11460 years".
  async function decay(raw, nucl) {
    const t = raw.match(/(\d+(?:[.,]\d+)?)\s*(years?|yrs?|år|jahre?n?|años?|ans?|anni|anos?|jaar|taon|days?|dagar|tage?n?|días?|jours?|giorni|dias|hours?|timmar|stunden|horas?|heures?|ore|minutes?|minuter|minuten|minutos?|minuti|seconds?|sekunder|sekunden|segundos?|secondes?|secondi)\b/i);
    const amount = raw.match(/(\d+(?:[.,]\d+)?)\s*(g|grams?|kg|mg|%)(?=\s|$|[,.?])/i);
    if (!t || !nucl) return null;
    const N = (s) => Number(s.replace(',', '.'));
    const unitS = /^(y|år|jahr|año|an|ann|ano|jaar|taon)/i.test(t[2]) ? 31557600 : /^(d|dag|tag|día|jour|giorn|dia)/i.test(t[2]) ? 86400 : /^(h|tim|stund|hora|heure|ore)/i.test(t[2]) ? 3600 : /^(min)/i.test(t[2]) ? 60 : 1;
    const list = await isotopesOf(nucl.el);
    const iso = list.find((i) => i.a === nucl.a);
    const label = `${nucl.el.s}-${nucl.a}`;
    if (!iso) return { text: T('The app does not list {1} among that element’s isotopes, so I have no half-life for it.', { 1: label }) };
    if (stable(iso)) return { text: T('{1} is stable — it does not decay, so nothing is lost over time.', { 1: label }) };
    const half = halfSeconds(iso.half);
    if (!Number.isFinite(half)) return { text: T('{1} is listed, but its half-life is recorded as "{2}", so I cannot compute a decay from it.', { 1: label, 2: clean(iso.half) }) };
    const elapsed = N(t[1]) * unitS, n = elapsed / half, left = 2 ** -n;
    const a0 = amount ? N(amount[1]) : 100, unit = amount ? amount[2] : '%';
    if (left < 1e-9) return { text: T('After {2} {3}, effectively none of the {1} is left.', { 1: label, 2: num(N(t[1])), 3: t[2] }) };
    return { chart: { kind: 'decay', title: T('Half-life'), halfLives: n }, text: `${T('About **{1} {2}** of the original {3} g of {4} is left after {5} {6}.', { 1: fmt(a0 * left), 2: unit, 3: num(a0), 4: label, 5: num(N(t[1])), 6: t[2] }).replace(/ g of/, unit === 'g' ? ' g of' : ` ${unit} of`)} ${T('In that time {1} goes through **{2}** half-lives, leaving about **{3}%** of the sample.', { 1: label, 2: fmt(n, 3), 3: fmt(left * 100, 3) })}\n\n**${T('Working')}**\n${T('Half-life of {1}: {2}', { 1: label, 2: clean(iso.half) })}\n${T('n = t / t½ = {1} → 2⁻ⁿ = {2}%', { 1: fmt(n, 4), 2: fmt(left * 100, 4) })}` };
  }

  // Ideal gas at STP: "volume of 2 mol of gas at STP".
  function gas(raw, q) {
    if (!/\b(stp|ntp)\b/i.test(raw) && !has(q, words(['ideal gas', 'idealgas', 'gas ideal', 'gaz parfait', 'gas ideale']))) return null;
    const n = raw.match(/(\d+(?:[.,]\d+)?)\s*(mol|moles?)\b/i);
    if (!n) return null;
    const moles = Number(n[1].replace(',', '.'));
    const V = (moles * R * 273.15) / 1;
    return { text: `${T('By the ideal gas law, PV = nRT: **{1}**.', { 1: `V = ${fmt(V)} L` })} ${T('STP is taken as 1 atm and 273.15 K.')}\n\nV = nRT / P = ${num(moles)} × 0.08206 × 273.15 / 1`, actions: [{ label: T('Ideal Gas Calculator'), href: `${BASE}ideal-gas/` }] };
  }

  // pH of a strong acid or base: "pH of 0.01 M HCl".
  const STRONG = { HCl: ['acid', 1], HBr: ['acid', 1], HI: ['acid', 1], HNO3: ['acid', 1], H2SO4: ['acid', 2], HClO4: ['acid', 1], NaOH: ['base', 1], KOH: ['base', 1], LiOH: ['base', 1], 'Ca(OH)2': ['base', 2], 'Ba(OH)2': ['base', 2] };
  function ph(raw) {
    if (!/\bph\b/i.test(raw)) return null;
    const m = raw.match(/(\d+(?:[.,]\d+)?(?:e-?\d+)?)\s*(?:m|mol\/l)\b\s*(?:of\s+)?([A-Za-z0-9()]+)/i);
    if (!m || !STRONG[m[2]]) return null;
    const [kind, k] = STRONG[m[2]];
    const conc = Number(m[1].replace(',', '.'));
    const ion = conc * k;
    if (kind === 'acid') return { text: T('{1} is a strong acid, so a {2} M solution has [H⁺] = {3} M and a pH of **{4}**.', { 1: m[2], 2: num(conc), 3: fmt(ion), 4: fmt(-Math.log10(ion), 3) }) };
    const poh = -Math.log10(ion);
    return { text: T('{1} is a strong base, so a {2} M solution has [OH⁻] = {3} M, a pOH of {4} and a pH of **{5}**.', { 1: m[2], 2: num(conc), 3: fmt(ion), 4: fmt(poh, 3), 5: fmt(14 - poh, 3) }) };
  }

  // ---------- The order the skills are tried in (ChatOrchestrator.Ask) ----------
  async function early(raw, q, ctx) {
    // A quiz on the table: an option answers it, "stop" ends it, anything else leaves it.
    if (run) { const r = answerQuiz(raw, q); if (r) return r; }
    // A question a guide asks, or maths: answered as the guide does, even in the middle of a quiz.
    const g = c.guideFirst && (await c.guideFirst(raw));
    if (g) return g;
    if (has(q, REVIEW) && q.trim().split(' ').length <= 6) return startReview();
    if (has(q, QUIZ)) return startQuiz(q, ctx);

    // Calculations come before element lookups: "H2O" names hydrogen and oxygen too.
    const eq = await equation(raw);
    if (eq) return eq;
    const conv = convert(raw);
    if (conv) return conv;
    const p = ph(raw);
    if (p) return p;
    const gs = gas(raw, q);
    if (gs) return gs;
    const nucl = nuclides(q, raw);
    if (nucl.length && /\d+\s*(years?|yrs?|år|days?|dagar|hours?|timmar|minutes?|seconds?|jahre?|años?|ans?|anni|anos?|jaar|taon)\b/i.test(raw)) { const d = await decay(raw, nucl[0]); if (d) return d; }
    const f = findFormula(raw);
    if (f) {
      const s = await solution(raw, f);
      if (s) return s;
      const mo = await moles(q, raw, f);
      if (mo) return mo;
      const fm = await formulaMass(f);
      if (fm) return { text: fm.text, actions: fm.actions };
    }
    if (nucl.length >= 2) return compareNuclides(nucl[0], nucl[1]);
    if (nucl.length === 1 && (!has(q, ISO) || has(q, HALF_LIFE))) return nuclide(nucl[0], q);
    return null;
  }

  /** After reactions and look-alikes, before the lookups. */
  async function later(raw, q, ctx) {

    // Facts, the app, concepts, trends and blocks: questions with no element in them.
    if (!ctx.els.length) {
      if (has(q, FACT)) return { text: fact(), suggestions: [T('Tell me a fun fact'), T('Start a quiz')] };
      for (const [list, , page] of FEATURES) if (has(q, list)) return { text: _FEATURES_T[page](), actions: [{ label: T(PAGE_NAMES[page]), href: `${BASE}${page}` }] };
      if (has(q, TREND)) return { text: trend(q, ctx.field), chart: c.heatChart(ctx.field || (has(q, words(['electronegativ', 'elektronegativ', '电负性'])) ? data().fields.find((x) => x.k === 'en') : null)), suggestions: [T('Electronegativity trend'), T('Atomic radius trend'), T('Ionization energy')] };
      const b = block(q);
      if (b) return { text: b };
      if (DEFINE.test(q) && !ctx.cat && !ctx.period && !ctx.group) { const k = concept(q); if (k) return { text: k }; }
    }

    const fl = filters(q, ctx);
    if (fl) return fl;

    // One element: what is not a stored field.
    const n = ctx.els[0] || (ctx.field ? null : c.state.focus);
    const el = n ? c.byNumber(n) : null;
    if (el) {
      if (has(q, ISO) && !has(q, NEUTRON)) { c.state.focus = el.n; return isotopeList(el); }
      if (has(q, VALENCE)) { c.state.focus = el.n; return { text: valence(el), actions: [c.link(el)] }; }
      if (has(q, OXIDATION)) { c.state.focus = el.n; return { text: await oxidation(el), actions: [c.link(el)] }; }
      if (has(q, SPECTRUM) && !ctx.field) { c.state.focus = el.n; return spectrum(el); }
      if (has(q, SAFETY) && !ctx.field) { c.state.focus = el.n; return safety(el); }
      if (ctx.els.length === 1 && !ctx.field && (has(q, AFTER) || has(q, BEFORE))) { const r = neighbour(el, has(q, AFTER)); if (r) return r; }
      const topic = !ctx.field || ctx.field.k === 'year' || ctx.field.k === 'discoverer' ? narrativeTopic(q) : null;
      if (topic && (ctx.els.length || topic !== 'name')) { c.state.focus = el.n; return { text: narrative(el, topic), actions: [c.link(el)] }; }
    }

    // "Tell me more", or "yes" after something was shared.
    if ((has(q, MORE) && q.trim().split(' ').length <= 5 && !ctx.field && !ctx.high && !ctx.low) ||(YES.test(q) && c.state.focus && shared[c.state.focus])) {
      const target = c.byNumber(ctx.els[0] || c.state.focus);
      if (target) return more(target);
    }
    return null;
  }

  async function more(el) {
    c.state.focus = el.n;
    const next = TOUR.find((k) => el.v[k] && !(shared[el.n] && shared[el.n].has(k)));
    if (!next) return { text: `${T('Great question! 🌟')} ${T('We’ve covered a lot about **{1}**!', { 1: c.elName(el) })}\n\n${fact()}` };
    noteShared(el.n, next);
    const r = await c.single(el, fieldByKey(next));
    return r;
  }

  /** The greeting, personal when the visitor keeps coming back to one element (InterestProfile.cs). */
  function greeting() {
    const fav = c.favourite();
    if (fav) return T('Hey! I remember you were checking out {1} recently. Want to see some more details?', { 1: c.elName(c.byNumber(fav)) });
    return T('Hey there! 👋 I’m your chemistry buddy. Ask me anything about elements!');
  }

  return { early, later, greeting, noteShared, fact, inQuiz: () => Boolean(run) };
}
