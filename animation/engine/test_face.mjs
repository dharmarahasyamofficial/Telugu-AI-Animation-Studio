
import test from "node:test";
import assert from "node:assert/strict";
import { makeFace, faceParams, headGeometry } from "./face.mjs";

const COLS = 160, ROWS = 112;
const head = opts => {
  const P = faceParams(opts);
  return { P, g: headGeometry(P, COLS, ROWS) };
};

const pos = g => g.attributes.position.array;

test("every head triangle faces outward (otherwise the head is invisible with back-face culling)", () => {
  const { g } = head({ seed: 3 }), p = pos(g), ix = g.index.array;
  let inward = 0;

  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;

    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];

    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    const cx = p[a] + p[b] + p[c];
    const cy = p[a + 1] + p[b + 1] + p[c + 1];
    const cz = p[a + 2] + p[b + 2] + p[c + 2];

    if (nx * cx + ny * cy + nz * cz <= 0) inward++;
  }

  assert.equal(inward, 0);
});

test("no NaN or infinite values in positions, colours or morph targets", () => {
  const { g } = head({ seed: 7, gender: "female", age: 9 });

  const all = [
    pos(g),
    g.attributes.color.array,
    ...g.morphAttributes.position.map(m => m.array)
  ];

  for (const arr of all) {
    for (let i = 0; i < arr.length; i++) {
      assert.ok(Number.isFinite(arr[i]), "bad value at " + i);
    }
  }
});

test("head size is human: about 0.23 m tall and 0.15 m wide", () => {
  const { g } = head({ seed: 3 }), p = pos(g);
  let minY = 9, maxY = -9, maxX = 0;

  for (let i = 0; i < p.length; i += 3) {
    minY = Math.min(minY, p[i + 1]);
    maxY = Math.max(maxY, p[i + 1]);
    maxX = Math.max(maxX, Math.abs(p[i]));
  }

  assert.ok(
    maxY - minY > 0.21 && maxY - minY < 0.26,
    "height " + (maxY - minY)
  );

  assert.ok(
    maxX * 2 > 0.13 && maxX * 2 < 0.17,
    "width " + maxX * 2
  );
});

test("the face is left-right symmetric", () => {
  const { g } = head({ seed: 3 }), p = pos(g);
  let worst = 0;

  for (let i = 0; i <= ROWS; i++) {
    for (let j = 0; j <= COLS; j++) {
      const a = (i * (COLS + 1) + j) * 3;
      const b = (i * (COLS + 1) + (COLS - j)) * 3;

      worst = Math.max(
        worst,
        Math.abs(p[a] + p[b]),
        Math.abs(p[a + 1] - p[b + 1]),
        Math.abs(p[a + 2] - p[b + 2])
      );
    }
  }

  assert.ok(worst < 1e-5, "asymmetry " + worst);
});

test("the nose tip is the most forward point of the face", () => {
  const { g } = head({ seed: 3 }), p = pos(g);
  let best = -9, bx = 0, by = 0;

  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] > best) {
      best = p[i + 2];
      bx = p[i];
      by = p[i + 1];
    }
  }

  assert.ok(Math.abs(bx) < 0.006, "x " + bx);
  assert.ok(by < -0.02 && by > -0.06, "y " + by);
});

test("jaw morph moves the chin down and leaves the back of the head alone", () => {
  const { g } = head({ seed: 3 }), p = pos(g);
  const d = g.morphAttributes.position.find(m => m.name === "jawOpen").array;

  let chin = 0, chinY = 9, backMoved = 0;

  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] < chinY && p[i + 2] > 0.06) {
      chinY = p[i + 1];
      chin = d[i + 1];
    }

    if (p[i + 2] < -0.04) {
      backMoved = Math.max(
        backMoved,
        Math.abs(d[i]),
        Math.abs(d[i + 1]),
        Math.abs(d[i + 2])
      );
    }
  }

  assert.ok(chin < -0.02 && chin > -0.06, "chin delta " + chin);
  assert.equal(backMoved, 0);
});

test("all expression morphs exist and are small, smooth displacements", () => {
  const { g } = head({ seed: 3 });
  const names = g.morphAttributes.position.map(m => m.name).sort();

  assert.deepEqual(
    names,
    ["browDown", "browUp", "frown", "jawOpen", "pucker", "smile"]
  );

  for (const m of g.morphAttributes.position) {
    let max = 0;

    for (const v of m.array) {
      max = Math.max(max, Math.abs(v));
    }

    assert.ok(max > 0.001 && max < 0.05, m.name + " max " + max);
  }
});

test("same seed gives the same person, a different seed a different one", () => {
  const a = pos(head({ seed: 5 }).g);
  const b = pos(head({ seed: 5 }).g);
  const c = pos(head({ seed: 6 }).g);

  let same = true, diff = 0;

  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) same = false;
    diff = Math.max(diff, Math.abs(a[i] - c[i]));
  }

  assert.ok(same, "not deterministic");
  assert.ok(diff > 0.0008, "different seeds look identical (max diff " + diff + ")");
});

test("women, men, children and elders get different proportions", () => {
  const w = faceParams({ seed: 1, gender: "female" });
  const m = faceParams({ seed: 1, gender: "male" });

  assert.ok(m.brow > w.brow && m.jaw > w.jaw && w.lips > m.lips);

  assert.ok(
    faceParams({ age: 8 }).kid > 0.5 &&
    faceParams({ age: 30 }).kid === 0 &&
    faceParams({ age: 70 }).elder > 0.5
  );
});

test("makeFace builds all parts, and setExpression drives lids, gaze and mouth", () => {
  const f = makeFace({ seed: 2, gender: "female", age: 25 });

  for (const k of ["head", "eyes", "lids", "neck", "mouth"]) {
    assert.ok(f.parts[k], k);
  }

  const open0 = f.parts.lids[0].rotation.x;

  f.setExpression({ blink: 1, lookX: 1, jawOpen: 0.8 });

  assert.ok(
    f.parts.lids[0].rotation.x > open0 + 0.5,
    "blink should close the lids"
  );

  assert.ok(f.parts.eyes[0].rotation.y > 0.2, "gaze should turn");
  assert.equal(f.parts.mouth.visible, true);

  f.setExpression({ jawOpen: 0, blink: 0 });

  assert.equal(f.parts.mouth.visible, false);
  assert.equal(
    f.parts.head.morphTargetInfluences[
      f.parts.head.morphTargetDictionary.jawOpen
    ],
    0
  );
});

test("closed eyelids stay outside the eyeball (never hidden inside it)", () => {
  const f = makeFace({ seed: 3 });

  const lid = f.parts.lids[0].children[0];
  const eye = f.parts.eyes[0].children[0];

  lid.geometry.computeBoundingSphere();
  eye.geometry.computeBoundingSphere();

  const eyeR = eye.geometry.boundingSphere.radius;
  const p = lid.geometry.attributes.position;

  let minReach = 9;

  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * lid.scale.x;
    const y = p.getY(i) * lid.scale.y;
    const z = p.getZ(i) * lid.scale.z;

    minReach = Math.min(minReach, Math.hypot(x, y, z));
  }

  assert.ok(
    minReach > eyeR * 1.02,
    `lid reaches only ${minReach} from the eye centre, eyeball radius ${eyeR}`
  );
});
