import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeEdge, pathData } from '../src/route.js';

const box = (x, y, w = 100) => ({ x, y, w });

test('child to the right: parent east -> child west', () => {
  const pts = routeEdge(box(0, 0), 10, box(200, 50), 70);
  assert.deepEqual(pts[0], { x: 100, y: 10 });
  assert.deepEqual(pts.at(-1), { x: 200, y: 70 });
  assert.equal(pts[1].x, 150);
});

test('child to the left: parent west -> child east', () => {
  const pts = routeEdge(box(300, 0), 10, box(0, 0), 30);
  assert.deepEqual(pts[0], { x: 300, y: 10 });
  assert.deepEqual(pts.at(-1), { x: 100, y: 30 });
});

test('overlapping and self reference loop on the east side', () => {
  const b = box(0, 0);
  const self = routeEdge(b, 10, b, 40);
  assert.deepEqual(self, [{ x: 100, y: 10 }, { x: 120, y: 10 }, { x: 120, y: 40 }, { x: 100, y: 40 }]);
  const over = routeEdge(box(0, 0), 10, box(50, 200), 210);
  assert.equal(over[1].x, 170);
});

test('every segment is horizontal or vertical', () => {
  for (const [p, c] of [[box(0, 0), box(500, 300)], [box(500, 0), box(0, 300)], [box(0, 0), box(30, 300)]]) {
    const pts = routeEdge(p, 5, c, 305);
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y);
  }
});

test('pathData', () => {
  assert.equal(pathData([{ x: 0, y: 0 }, { x: 1.234, y: 5 }]), 'M0,0L1.2,5');
});
