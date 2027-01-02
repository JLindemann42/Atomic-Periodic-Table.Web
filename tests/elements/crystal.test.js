import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latticeOf, wireframe, SIZE, START } from '../../src/static/crystal.js';
import lattices from '../../src/static/ai/lattices.js';

test('every structure in the element data has a wireframe', () => {
  const expected = {
    'Face-centered cubic (fcc)': 'Face-centered cubic (fcc)',
    'Body-centered cubic (bcc)': 'Body-centered cubic (bcc)',
    'Hexagonal close-packed (hcp)': 'Hexagonal',
    'Double hexagonal close-packed (dhcp)': 'Hexagonal',
    Hexagonal: 'Hexagonal',
    Rhombohedral: 'Rhombohedral',
    Orthorhombic: 'Orthorhombic',
    Tetragonal: 'Tetragonal',
    Monoclinic: 'Monoclinic',
    Cubic: 'Cubic',
    'Simple cubic': 'Cubic',
    'Diamond cubic': 'Cubic',
  };
  for (const [structure, name] of Object.entries(expected)) {
    assert.equal(latticeOf(structure), name);
    assert.ok(lattices[name], name);
  }
});

test('an element without a structure has none', () => {
  assert.equal(latticeOf(null), null);
  assert.equal(latticeOf(undefined), null);
  assert.equal(latticeOf(' '), null);
});

test('every wireframe is a solid whose edges join two different corners', () => {
  for (const [name, { vertices, edges }] of Object.entries(lattices)) {
    assert.ok(vertices.flat().every(Number.isFinite), `${name}: a coordinate is missing`);
    for (const axis of [0, 1, 2]) assert.ok(new Set(vertices.map((v) => v[axis])).size > 1, `${name} is flat`);
    assert.equal(new Set(vertices.map(String)).size, vertices.length, `${name}: two corners in one place`);
    for (const [a, b] of edges) assert.ok(a !== b && vertices[a] && vertices[b], name);
  }
});

test('every wireframe stays inside its square however it is turned', () => {
  for (const [name, { edges }] of Object.entries(lattices)) {
    for (let a = 0; a < 6.3; a += 0.35) {
      const path = wireframe(name, START.yaw + a, START.pitch + a / 2);
      assert.equal(path.match(/M/g).length, edges.length);
      for (const n of path.match(/-?[\d.]+/g).map(Number)) assert.ok(n >= 0 && n <= SIZE, `${name}: ${n}`);
    }
  }
});
