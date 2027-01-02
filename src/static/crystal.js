// The turning wireframe of an element's crystal system in the Grid Properties card, as the apps' 3D view
// (Android CrystalStructureView, Windows CrystalStructureRenderer): it turns slowly by itself, and by dragging.
// The page is built with the first frame in it, so the figure is there without this script too.
import lattices from './ai/lattices.js';

export const START = { yaw: 0.3, pitch: 0.3 };
export const SIZE = 250;
const SPEED = 0.24; // radians a second: Android's 0.004 a frame at 60 frames

/** The lattice an element is drawn with, from the English name of its structure. Null when it has none. */
export function latticeOf(structure) {
  const s = String(structure ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('hexagonal')) return 'Hexagonal';
  // Simple and diamond cubic are cubic systems without a wireframe of their own, drawn as a cube in the apps too.
  return Object.keys(lattices).find((k) => k.toLowerCase() === s) ?? 'Cubic';
}

/** The edges as an SVG path, in a square of SIZE. */
export function wireframe(name, yaw, pitch) {
  const { vertices: corners, edges } = lattices[name];
  // Around its own middle: a slanted cell is not written around zero.
  const middle = [0, 1, 2].map((axis) => corners.reduce((sum, v) => sum + v[axis], 0) / corners.length);
  const vertices = corners.map((v) => v.map((n, axis) => n - middle[axis]));
  // As large as it can be without a corner leaving the square, however it is turned.
  const scale = (SIZE * 0.48) / Math.max(...vertices.map((v) => Math.hypot(...v)));
  const points = vertices.map(([x, y, z]) => {
    const across = x * Math.cos(yaw) - z * Math.sin(yaw);
    const depth = x * Math.sin(yaw) + z * Math.cos(yaw);
    const up = y * Math.cos(pitch) - depth * Math.sin(pitch);
    return `${(SIZE / 2 + across * scale).toFixed(1)} ${(SIZE / 2 - up * scale).toFixed(1)}`;
  });
  return edges.map(([a, b]) => `M${points[a]}L${points[b]}`).join('');
}

function start(figure) {
  const name = figure.dataset.crystal;
  const path = figure.querySelector('path');
  if (!lattices[name] || !path || figure.dataset.running) return;
  figure.dataset.running = '1';

  let { yaw, pitch } = START;
  let last = 0; // time of the previous frame, 0 when standing still
  let visible = false;
  let drag = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const draw = () => path.setAttribute('d', wireframe(name, yaw, pitch));
  const turning = () => visible && !drag && !still.matches;

  function frame(now) {
    if (!turning()) {
      last = 0;
      return;
    }
    if (last) yaw += (Math.min(now - last, 100) / 1000) * SPEED;
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  const resume = () => turning() && !last && requestAnimationFrame(frame);

  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    resume();
  }).observe(figure);
  still.addEventListener('change', resume);

  figure.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    figure.setPointerCapture(ev.pointerId);
  });
  figure.addEventListener('pointermove', (ev) => {
    if (drag?.id !== ev.pointerId) return;
    yaw += (ev.clientX - drag.x) * 0.01;
    pitch += (ev.clientY - drag.y) * 0.01;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    draw();
  });
  const end = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    drag = null;
    resume();
  };
  figure.addEventListener('pointerup', end);
  figure.addEventListener('pointercancel', end);
}

if (typeof document !== 'undefined') {
  const startAll = (root) => root.querySelectorAll('[data-crystal]').forEach(start);
  startAll(document);
  // The second element of a comparison is added to the page later.
  document.addEventListener('atomic:compare', (ev) => ev.detail.article && startAll(ev.detail.article));
}
