// An answer as a branded image (roadmap 2.10; AnswerShareImage in the apps): the question, the answer and its visual
// under the Atomic mark. It is drawn here, in the browser, at a fixed width, so it looks the same from any window; the
// visitor then shares, copies or saves it. Nothing is uploaded.
import { parseMarkdown } from './text.js';

const WIDTH = 400, PAD = 24, SCALE = 2, FONT = 'Manrope, "Segoe UI", system-ui, sans-serif';
const INK = '#1a1c1e', SOFT = '#5b5f66', ACCENT = '#1f5fbf', PAPER = '#ffffff', TINT = '#eaf2fd';

const picture = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('image'));
  img.src = src;
});

/** Words onto lines of `width`: [[{ text, bold }]]. A word longer than a line, or text without spaces, breaks anywhere. */
function wrap(ctx, spans, width, size) {
  const lines = [[]];
  let x = 0;
  for (const s of spans) {
    ctx.font = `${s.bold ? 800 : 500} ${size}px ${FONT}`;
    const pieces = (s.text.match(/\s+|[^\s]+/g) || []).flatMap((w) => (ctx.measureText(w).width > width ? [...w] : [w]));
    for (const w of pieces) {
      const wide = ctx.measureText(w).width;
      if (x + wide > width && x > 0) { lines.push([]); x = 0; if (!w.trim()) continue; }
      lines[lines.length - 1].push({ text: w, bold: s.bold, x, wide });
      x += wide;
    }
  }
  return lines;
}

/** A visual on screen as a picture: its styles come from the page's sheet, so they are written into the copy. */
async function visual(figure) {
  const svg = figure && figure.querySelector('svg.ai-chart');
  if (!svg) return null;
  const copy = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((e, i) => {
    const c = getComputedStyle(e);
    for (const p of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-family', 'font-weight', 'font-size']) to[i].style.setProperty(p, c.getPropertyValue(p));
  });
  const name = figure.querySelector('.ai-card-title');
  const { width, height } = svg.viewBox.baseVal;
  copy.setAttribute('width', width * SCALE);
  copy.setAttribute('height', height * SCALE);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    return { img: await picture(url), ratio: height / width, back: getComputedStyle(figure).backgroundColor, name: name?.textContent, ink: name && getComputedStyle(name).color };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `pieces`: the answer in the order it is read, [{ text, figures }]. */
export async function render({ question, pieces, title }) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const inner = WIDTH - 2 * PAD;
  const rtl = document.documentElement.dir === 'rtl';
  const mark = await picture(document.querySelector('link[rel~="icon"]')?.href || '').catch(() => null);
  const shots = await Promise.all(pieces.map(async (p) => (await Promise.all(p.figures.map((f) => visual(f).catch(() => null)))).filter(Boolean)));

  // Laid out first, then drawn: the canvas needs its height before anything is on it.
  const ops = [];
  let y = PAD;
  ops.push(() => {
    if (mark) ctx.drawImage(mark, rtl ? WIDTH - PAD - 28 : PAD, PAD, 28, 28);
    ctx.font = `800 17px ${FONT}`;
    ctx.fillStyle = ACCENT;
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? WIDTH - PAD - (mark ? 38 : 0) : PAD + (mark ? 38 : 0), PAD + 20);
  });
  y += 44;
  const block = (spans, size, lead, colour, indent = 0) => {
    for (const line of wrap(ctx, spans, inner - indent, size)) {
      const top = y;
      ops.push(() => {
        ctx.fillStyle = colour;
        if (rtl) {
          // Shaping and order inside a line are the browser's: the whole line is written as one text.
          ctx.textAlign = 'right';
          ctx.direction = 'rtl';
          ctx.font = `${line.some((w) => w.bold) ? 700 : 500} ${size}px ${FONT}`;
          ctx.fillText(line.map((w) => w.text).join(''), WIDTH - PAD - indent, top + size);
          return;
        }
        ctx.textAlign = 'left';
        for (const w of line) {
          ctx.font = `${w.bold ? 800 : 500} ${size}px ${FONT}`;
          ctx.fillText(w.text, PAD + indent + w.x, top + size);
        }
      });
      y += lead;
    }
  };
  if (question) {
    const top = y;
    y += 12;
    const at = ops.length;
    block([{ text: question, bold: true }], 15, 21, INK, 14);
    y += 10;
    const bottom = y;
    ops.splice(at, 0, () => {
      ctx.fillStyle = TINT;
      ctx.beginPath();
      ctx.roundRect(PAD, top, inner, bottom - top, 14);
      ctx.fill();
    });
    y += 16;
  }
  /** Visuals beside each other: what scrolls sideways on screen stands two to a line here. */
  const beside = (row, of) => {
    const wide = (inner - (of - 1) * 8) / of;
    const named = row.some((s) => s.name) ? 20 : 0;
    const top = y + 14, tall = named + Math.max(...row.map((s) => (wide - 20) * s.ratio));
    row.forEach((shot, i) => {
      const x = PAD + (rtl ? of - 1 - i : i) * (wide + 8), h = (wide - 20) * shot.ratio;
      ops.push(() => {
        ctx.fillStyle = shot.back;
        ctx.beginPath();
        ctx.roundRect(x, top, wide, tall + 20, 16);
        ctx.fill();
        ctx.drawImage(shot.img, x + 10, top + 10 + named + (tall - named - h) / 2, wide - 20, h);
        if (!shot.name) return;
        ctx.font = `700 12px ${FONT}`;
        ctx.fillStyle = shot.ink;
        ctx.textAlign = rtl ? 'right' : 'left';
        ctx.direction = rtl ? 'rtl' : 'ltr';
        ctx.fillText(shot.name, rtl ? x + wide - 10 : x + 10, top + 20, wide - 20);
      });
    });
    y = top + tall + 20;
  };
  pieces.forEach((piece, n) => {
    if (n) y += 14;
    for (const line of parseMarkdown(piece.text)) {
      if (line.block === 'blank') y += 8;
      else if (line.block === 'heading') block(line.spans.map((s) => ({ ...s, bold: true })), 16, 24, INK);
      else if (line.block === 'bullet') {
        const top = y;
        ops.push(() => { ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(rtl ? WIDTH - PAD - 5 : PAD + 5, top + 9, 2.5, 0, 7); ctx.fill(); });
        block(line.spans, 14, 21, INK, 16);
      } else block(line.spans, 14, 21, INK);
    }
    for (let i = 0; i < shots[n].length; i += 2) beside(shots[n].slice(i, i + 2), shots[n].length > 1 ? 2 : 1);
  });
  y += 18;
  const foot = y;
  ops.push(() => { ctx.textAlign = 'left'; ctx.direction = 'ltr'; ctx.font = `600 11px ${FONT}`; ctx.fillStyle = SOFT; ctx.fillText(location.host, PAD, foot + 11); });
  y += 14 + PAD;

  canvas.width = WIDTH * SCALE;
  canvas.height = Math.ceil(y) * SCALE;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, y);
  for (const draw of ops) draw();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));
}

/** Shows the image, with what this browser can do with it: share, copy, save. */
export async function shareAnswer({ labels, host, ...what }) {
  const blob = await render(what);
  const file = new File([blob], 'atomic_answer.png', { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement('dialog');
  dialog.className = 'ai-dialog ai-share-dialog';
  const img = new Image();
  img.src = url;
  img.alt = what.answer.replace(/\*\*|### /g, '');
  const row = document.createElement('div');
  row.className = 'ai-dialog-buttons';
  const close = () => dialog.close();
  dialog.addEventListener('close', () => { dialog.remove(); URL.revokeObjectURL(url); });
  const button = (label, accent, act) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = accent ? 'btn btn-accent' : 'btn';
    b.textContent = label;
    b.addEventListener('click', act);
    row.append(b);
  };
  button(labels.close, false, close);
  if (navigator.clipboard && window.ClipboardItem) button(labels.copy, false, () => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(close, console.warn));
  if (navigator.canShare && navigator.canShare({ files: [file] })) button(labels.share, true, () => navigator.share({ files: [file] }).then(close, () => {}));
  else button(labels.save, true, () => { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(close, 100); });
  dialog.append(img, row);
  host.append(dialog);
  dialog.showModal();
}
