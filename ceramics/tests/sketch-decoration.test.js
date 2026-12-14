import assert from "node:assert/strict";
import test from "node:test";

import { projectSketchStrokes } from "../src/core/sketch-decoration.js";

const pink = "#e091a3";

test("both freehand flowers stay on separate parts of the same visible side", () => {
  const strokes = [
    { color: pink, width: 0.02, points: [[0.18, 0.30], [0.30, 0.40], [0.18, 0.30]] },
    { color: pink, width: 0.03, points: [[0.66, 0.68], [0.78, 0.73], [0.66, 0.68]] },
    { color: "#6e8951", width: 0.02, points: [[0.5, 0.54]] }
  ];
  const front = Math.PI / 2;
  const projected = projectSketchStrokes(strokes, front);
  assert.equal(projected.strokeCount, 3);
  assert.equal(projected.pointCount, 7);
  const [upperLeft, lowerRight, tap] = projected.strokes;
  assert.equal(upperLeft.color, pink);
  assert.equal(lowerRight.color, pink);
  assert.ok(upperLeft.size < lowerRight.size);
  for (const [index, stroke] of projected.strokes.entries()) {
    assert.equal(stroke.type, "brush");
    assert.equal(stroke.pts.length, strokes[index].points.length);
    stroke.pts.forEach(({ u, v }, pointIndex) => {
      const [x, y] = strokes[index].points[pointIndex];
      const angle = u * Math.PI * 2 - front;
      assert.ok(Math.cos(angle) >= 0);
      assert.ok(Math.abs((Math.sin(angle) + 1) / 2 - x) < 1e-10);
      assert.equal(v, y);
    });
  }
  assert.deepEqual(tap.pts, [{ u: 0.25, v: 0.54 }]);
});

test("a corrupted segment or drawing beyond the point limit rejects the whole batch", () => {
  const good = { color: pink, width: 0.03, points: [[0.5, 0.54]] };
  for (const invalid of [
    { ...good, points: [[0.1, -0.1]] },
    { ...good, points: [["0.2", 0.5]] },
    { ...good, points: [[0.2, Infinity]] },
    { ...good, points: [new Array(2)] },
    { ...good, points: [] },
    { ...good, width: 0.081 },
    { ...good, color: "pink" }
  ]) assert.equal(projectSketchStrokes([good, invalid]), null);
  assert.equal(projectSketchStrokes([]), null);
  assert.equal(projectSketchStrokes(Array.from({ length: 65 }, () => good)), null);
  const full = { ...good, points: Array.from({ length: 96 }, () => [0.2, 0.5]) };
  assert.equal(projectSketchStrokes(Array.from({ length: 43 }, () => full)), null);
});
