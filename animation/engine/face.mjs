// Procedural human face for Three.js. Pure code: no model files, no textures.
// Units are metres (a head is about 0.23 m from chin to crown). The face looks along +z.
// Everything is deterministic: the same options always give the same person.
import * as THREE from "three";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- who is this person? ----------
export function faceParams(o = {}) {
  const r = rng(o.seed ?? 1);
  const f = o.gender === "female" ? 1 : 0;
  const j = (m, s) => m + (r() - 0.5) * 2 * s;
  const age = o.age ?? 30;
  return {
    seed: o.seed ?? 1, gender: f ? "female" : "male", age,
    skin: o.skin ?? 0xb07850, eye: o.eye ?? 0x4a2e1c, hair: o.hair ?? 0x120c08,
    kid: clamp((16 - age) / 12), elder: clamp((age - 45) / 35),
    width: j(f ? 0.96 : 1.0, 0.04) * (1 + 0.05 * clamp((16 - age) / 12)), length: j(1, 0.035) * (1 - 0.13 * clamp((16 - age) / 12)), taper: j(f ? 1.05 : 0.9, 0.1),
    brow: j(f ? 0.55 : 1.05, 0.2), nose: j(f ? 0.92 : 1.05, 0.14), noseW: j(f ? 0.92 : 1.02, 0.14),
    lips: j(f ? 1.2 : 0.9, 0.15), cheek: j(f ? 1.1 : 0.9, 0.12), chin: j(f ? 0.85 : 1.1, 0.15),
    jaw: j(f ? 0.75 : 1.15, 0.15), ear: j(1, 0.12), eyeSize: j(f ? 1.06 : 1, 0.05),
    stubble: o.stubble ?? (f ? 0 : 0.0)
  };
}

// ---------- base skull: an ellipsoid with a narrower lower face ----------
function baseRadius(dx, dy, dz, P) {
  const low = smooth(-0.10, -0.85, dy);
  const a = 0.075 * P.width * (1 - 0.14 * low * P.taper);
  const b = 0.110 * P.length * (1 + 0.05 * smooth(0.1, -0.5, dy));
  const c = 0.097 * (1 - 0.07 * low);
  return 1 / Math.sqrt((dx / a) ** 2 + (dy / b) ** 2 + (dz / c) ** 2);
}
function baseZ(x, y, P) {
  let z = 0.09;
  for (let i = 0; i < 8; i++) {
    const l = Math.hypot(x, y, z);
    const r = baseRadius(x / l, y / l, z / l, P);
    z = Math.sqrt(Math.max(1e-8, r * r - x * x - y * y));
  }
  return z;
}

// ---------- facial landmarks as smooth bumps (positive = out, negative = in) ----------
function buildBumps(P) {
  const k = P.kid, e = P.elder, B = [];
  const add = (x, y, z, sx, sy, sz, a, mirror = true) => {
    const zc = z === null ? baseZ(x, y, P) : z;
    B.push({ c: [x, y, zc], s: [sx, sy, sz], a });
    if (mirror && x !== 0) B.push({ c: [-x, y, zc], s: [sx, sy, sz], a });
  };
  const nose = P.nose * (1 - 0.35 * k), brow = P.brow * (1 - 0.3 * k), chin = P.chin * (1 - 0.25 * k), jaw = P.jaw * (1 - 0.3 * k);
  const F = 0.03; // front-only depth sigma
  add(0.033, 0.0, null, 0.017, 0.012, F, -0.0095);              // eye sockets
  add(0.032, 0.021, null, 0.030, 0.0085, F, 0.0075 * brow);     // brow ridge
  add(0, 0.014, null, 0.014, 0.011, F, 0.003 * brow, false);    // glabella
  add(0, -0.010, null, 0.0115, 0.030, F, 0.0085 * nose, false); // nose bridge
  add(0, -0.040, null, 0.0105, 0.0105, F, 0.0175 * nose, false); // nose tip
  add(0, -0.050, null, 0.0075, 0.0065, F, 0.0050 * nose, false); // under the tip
  add(0.0165, -0.045, null, 0.0085, 0.0085, F, 0.0075 * P.noseW); // nostril wings
  add(0.0095, -0.0515, null, 0.0045, 0.0042, F, -0.0055);       // nostrils
  add(0, -0.0615, null, 0.0065, 0.009, F, -0.0035, false);      // philtrum
  add(0.050, -0.012, null, 0.020, 0.016, F, 0.0065 * P.cheek);  // cheekbones
  add(0.045, -0.050, null, 0.016, 0.016, F, -0.0028 * (1 - 0.6 * k) - 0.003 * e); // cheek hollows
  add(0, -0.070, null, 0.028, 0.026, F, 0.0035, false);         // muzzle fullness
  add(0, -0.0670, null, 0.020, 0.0050, F, 0.0062 * P.lips, false);  // upper lip
  add(0, -0.0815, null, 0.019, 0.0062, F, 0.0075 * P.lips, false);  // lower lip
  add(0.028, -0.0735, null, 0.006, 0.006, F, -0.004);           // mouth corners
  add(0, -0.0738, null, 0.0235, 0.0017, F, -0.0038, false);     // mouth line
  add(0, -0.0915, null, 0.018, 0.0050, F, -0.0060, false);      // chin groove
  add(0, -0.102, null, 0.026, 0.016, F, 0.016 * chin, false);   // chin
  add(0.060, -0.085, 0.0, 0.018, 0.028, 0.045, 0.011 * jaw);    // jaw angles
  add(0.060, 0.040, 0.04, 0.020, 0.030, 0.040, -0.004);         // temples
  if (e > 0) {
    add(0.031, -0.052, null, 0.0085, 0.024, F, -0.0050 * e);    // nasolabial folds
    add(0.032, -0.014, null, 0.016, 0.007, F, -0.0040 * e);     // eye bags
  }
  return B;
}
function displacement(p, B) {
  let s = 0;
  for (const b of B) {
    const dx = (p[0] - b.c[0]) / b.s[0], dy = (p[1] - b.c[1]) / b.s[1], dz = (p[2] - b.c[2]) / b.s[2];
    const q = dx * dx + dy * dy + dz * dz;
    if (q < 16) s += b.a * Math.exp(-q);
  }
  return s;
}

// ---------- head mesh ----------
const MOUTH_Y = -0.0738, HINGE = [0, -0.015, -0.015];
const LID_OPEN = -0.25, LID_CLOSED = 0.62;   // upper-eyelid rotation (radians)
export function headGeometry(P, cols = 160, rows = 112) {
  const B = buildBumps(P);
  const n = (rows + 1) * (cols + 1);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const base = new THREE.Color(P.skin), hair = new THREE.Color(P.hair);
  const lip = base.clone().lerp(new THREE.Color(0x9a4040), 0.75 * (P.gender === "female" ? 1 : 0.8));
  const eyeSock = base.clone().multiplyScalar(0.84).lerp(new THREE.Color(0x6a4a5a), 0.12);
  const blush = base.clone().lerp(new THREE.Color(0xd8705a), 0.12);
  const stub = base.clone().lerp(new THREE.Color(0x2a2e3a), 0.45);
  const c = new THREE.Color();
  let v = 0;
  for (let i = 0; i <= rows; i++) {
    const th = (i / rows) * Math.PI;
    for (let j = 0; j <= cols; j++) {
      const ph = (j / cols) * Math.PI * 2 + Math.PI;   // seam at the back of the head, not on the nose
      const dx = Math.sin(th) * Math.sin(ph), dy = Math.cos(th), dz = Math.sin(th) * Math.cos(ph);
      const r0 = baseRadius(dx, dy, dz, P);
      const p0 = [dx * r0, dy * r0, dz * r0];
      const r = r0 + displacement(p0, B);
      const x = dx * r, y = dy * r, z = dz * r;
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;

      // painted details (colours)
      const ax = Math.abs(x), front = smooth(0.02, 0.06, z);
      c.copy(base);
      c.lerp(eyeSock, Math.exp(-(((ax - 0.033) / 0.02) ** 2 + ((y - 0.0) / 0.014) ** 2)) * front * 0.8);
      c.lerp(blush, Math.exp(-(((ax - 0.048) / 0.024) ** 2 + ((y + 0.030) / 0.022) ** 2)) * front * 0.5);
      if (P.stubble > 0) {
        const lowFace = smooth(-0.052, -0.085, y) * smooth(0.02, 0.05, z) + smooth(0.0, -0.03, y) * 0.0;
        const mous = Math.exp(-((ax / 0.026) ** 2 + ((y + 0.060) / 0.010) ** 2)) * front;
        c.lerp(stub, clamp(P.stubble * (lowFace * 0.8 + mous)));
      }
      const lipMask = Math.exp(-((ax / 0.0235) ** 2 + ((y - MOUTH_Y + 0.001) / 0.0095) ** 2)) * front;
      c.lerp(lip, clamp(lipMask * 1.15));
      // eyebrows painted as soft arcs
      const bx = clamp((ax - 0.010) / 0.050);
      const yb = 0.012 + 0.011 * Math.sin(bx * Math.PI * 0.85) - 0.005 * bx * bx;
      const th2 = 0.0072 * (1 - 0.5 * bx) * (0.85 + 0.3 * P.brow);
      const inRange = smooth(0.008, 0.013, ax) * (1 - smooth(0.054, 0.062, ax)) * front;
      c.lerp(hair, clamp(Math.exp(-(((y - yb) / th2) ** 2)) * inRange * 0.95));
      // nostril shadows
      c.multiplyScalar(1 - 0.7 * Math.exp(-(((ax - 0.0095) / 0.0045) ** 2 + ((y + 0.0515) / 0.0042) ** 2)) * front);
      col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
      v++;
    }
  }
  const idx = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    if (i !== 0) idx.push(a, b, a + 1);
    if (i !== rows - 1) idx.push(a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  // ----- expression morph targets (stored as position deltas) -----
  const deltas = { jawOpen: new Float32Array(n * 3), smile: new Float32Array(n * 3), frown: new Float32Array(n * 3),
    pucker: new Float32Array(n * 3), browUp: new Float32Array(n * 3), browDown: new Float32Array(n * 3) };
  const MAX_JAW = 0.42;
  for (let k = 0; k < n; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], ax = Math.abs(x), sx = x < 0 ? -1 : 1;
    // jaw: rotate the lower front of the face about the jaw hinge
    const w = smooth(MOUTH_Y + 0.005, MOUTH_Y - 0.006, y) * smooth(-0.025, 0.02, z);
    if (w > 0) {
      const ang = MAX_JAW * w, cs = Math.cos(ang), sn = Math.sin(ang);
      const py = y - HINGE[1], pz = z - HINGE[2];
      deltas.jawOpen[k * 3 + 1] = (py * cs - pz * sn + HINGE[1]) - y;
      deltas.jawOpen[k * 3 + 2] = (py * sn + pz * cs + HINGE[2]) - z;
    }
    // mouth corners
    const gc = Math.exp(-(((ax - 0.027) / 0.014) ** 2 + ((y - MOUTH_Y) / 0.014) ** 2)) * smooth(0.03, 0.07, z);
    deltas.smile[k * 3] = sx * 0.007 * gc; deltas.smile[k * 3 + 1] = 0.007 * gc; deltas.smile[k * 3 + 2] = -0.002 * gc;
    const gk = Math.exp(-(((ax - 0.046) / 0.02) ** 2 + ((y + 0.03) / 0.02) ** 2)) * smooth(0.03, 0.07, z);
    deltas.smile[k * 3 + 1] += 0.0035 * gk; deltas.smile[k * 3 + 2] += 0.002 * gk;
    deltas.frown[k * 3 + 1] = -0.0065 * gc; deltas.frown[k * 3] = -sx * 0.002 * gc;
    // pucker (rounded lips, for "oo" and "o")
    const gp = Math.exp(-((ax / 0.034) ** 2 + ((y - MOUTH_Y) / 0.020) ** 2)) * smooth(0.03, 0.07, z);
    deltas.pucker[k * 3] = -x * 0.36 * gp; deltas.pucker[k * 3 + 2] = 0.0075 * gp;
    // brows
    const gb = Math.exp(-(((ax - 0.034) / 0.026) ** 2 + ((y - 0.022) / 0.016) ** 2)) * smooth(0.03, 0.07, z);
    deltas.browUp[k * 3 + 1] = 0.0075 * gb;
    const gi = Math.exp(-(((ax - 0.016) / 0.014) ** 2 + ((y - 0.020) / 0.012) ** 2)) * smooth(0.03, 0.07, z);
    deltas.browDown[k * 3 + 1] = -0.0065 * gi + 0.0025 * gb; deltas.browDown[k * 3] = -sx * 0.003 * gi; deltas.browDown[k * 3 + 2] = 0.002 * gi;
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = Object.entries(deltas).map(([name, arr]) => {
    const a = new THREE.BufferAttribute(arr, 3); a.name = name; return a;
  });
  g.userData.morphNames = Object.keys(deltas);
  return g;
}

// ---------- eyes ----------
function eyeGeometry(P, radius) {
  const g = new THREE.SphereGeometry(radius, 96, 64);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const iris = new THREE.Color(P.eye), dark = iris.clone().multiplyScalar(0.35), light = iris.clone().lerp(new THREE.Color(0xd8c090), 0.35);
  const sclera = new THREE.Color(0xf0ece6), edge = new THREE.Color(0xd8b8a8), black = new THREE.Color(0x050505), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / radius, y = p.getY(i) / radius, z = p.getZ(i) / radius;
    const ang = Math.acos(clamp(z, -1, 1));
    const around = Math.atan2(y, x);
    if (ang < 0.235) c.copy(black);
    else if (ang < 0.52) {
      const t = (ang - 0.235) / 0.285;
      c.copy(dark).lerp(iris, smooth(0.0, 0.35, t)).lerp(light, 0.35 * (0.5 + 0.5 * Math.sin(around * 14 + t * 6)) * smooth(0.2, 0.9, t));
      c.lerp(dark, smooth(0.82, 1.0, t) * 0.85);
    } else {
      c.copy(sclera).lerp(edge, smooth(0.9, 1.45, Math.abs(Math.atan2(x, z))) * 0.5).multiplyScalar(0.85 + 0.15 * z);
    }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}
function lidGeometry(P, radius) {
  const g = new THREE.SphereGeometry(radius, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.46);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const skin = new THREE.Color(P.skin).multiplyScalar(0.80), lash = new THREE.Color(0x0c0806), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const ang = Math.acos(clamp(p.getY(i) / radius, -1, 1));
    c.copy(skin).lerp(lash, smooth(0.40 * Math.PI, 0.46 * Math.PI, ang) * 0.9);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

// ---------- the whole face ----------
export function makeFace(opts = {}) {
  const P = faceParams(opts);
  const group = new THREE.Group();
  const skinMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xff9a80) });
  const head = new THREE.Mesh(headGeometry(P), skinMat);
  head.castShadow = true; head.name = "head";
  group.add(head);

  // neck
  const neckMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.skin).multiplyScalar(0.9), roughness: 0.6 });
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.070, 0.12, 40, 1, true), neckMat);
  neck.position.set(0, -0.115, -0.022); neck.castShadow = true; neck.name = "neck";
  group.add(neck);

  // eyes and eyelids
  const er = 0.0118 * P.eyeSize * (1 + 0.15 * P.kid);
  const eyeGeo = eyeGeometry(P, er), lidGeo = lidGeometry(P, er * 1.09);
  const eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03 });
  const lidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const eyes = [], lids = [];
  for (const s of [-1, 1]) {
    const x = 0.0325 * s, y = 0.0, z = baseZ(0.0325, 0.0, P) - 0.0095 - er * 0.55;
    const piv = new THREE.Group(); piv.position.set(x, y, z);
    const eye = new THREE.Mesh(eyeGeo, eyeMat); piv.add(eye); group.add(piv); eyes.push(piv);
    const lidPiv = new THREE.Group(); lidPiv.position.set(x, y, z); lidPiv.rotation.x = LID_OPEN;
    const lid = new THREE.Mesh(lidGeo, lidMat); lid.scale.set(1.22, 1.0, 1.22); lid.castShadow = true; lidPiv.add(lid); group.add(lidPiv); lids.push(lidPiv);
  }

  // ears
  const earMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.skin).lerp(new THREE.Color(0xc07068), 0.12), roughness: 0.6 });
  const earInner = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.skin).multiplyScalar(0.62).lerp(new THREE.Color(0x8a3a3a), 0.25), roughness: 0.7 });
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(0.0735 * s, -0.012, -0.010);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), earMat);
    outer.scale.set(0.0075 * P.ear, 0.031 * P.ear, 0.019 * P.ear); outer.castShadow = true;
    const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), earInner);
    inner.scale.set(0.0045 * P.ear, 0.021 * P.ear, 0.011 * P.ear); inner.position.set(0.0025 * s, -0.001, 0.003);
    e.add(outer, inner); e.rotation.set(0.0, -0.32 * s, 0.10 * s);
    group.add(e);
  }

  // mouth opening (dark gap with upper teeth), shown only when the jaw opens
  const mouth = new THREE.Group();
  const gap = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x1a0606 }));
  const teeth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xe8e2d6 }));
  teeth.position.set(0, 0.36, 0.0003);
  mouth.add(gap, teeth); mouth.visible = false; group.add(mouth);
  const mouthZ = baseZ(0, MOUTH_Y, P) + 0.0062 * P.lips * 0.4 + 0.0006;

  const state = { jawOpen: 0, smile: 0, frown: 0, pucker: 0, browUp: 0, browDown: 0, blink: 0, lookX: 0, lookY: 0 };
  function setExpression(e = {}) {
    Object.assign(state, e);
    const d = head.morphTargetDictionary || {};
    const inf = head.morphTargetInfluences;
    for (const name of head.geometry.userData.morphNames) {
      const i = d[name];
      if (i !== undefined && inf) inf[i] = clamp(state[name] ?? 0);
    }
    for (const lp of lids) lp.rotation.x = LID_OPEN + clamp(state.blink) * (LID_CLOSED - LID_OPEN);
    for (const ep of eyes) { ep.rotation.y = clamp(state.lookX, -1, 1) * 0.38; ep.rotation.x = -clamp(state.lookY, -1, 1) * 0.30; }
    const open = clamp(state.jawOpen) * 0.034;
    const pk = 1 - 0.45 * clamp(state.pucker);
    if (open > 0.0015) {
      mouth.visible = true;
      mouth.position.set(0, MOUTH_Y - open * 0.45, mouthZ - 0.0012);
      gap.scale.set(0.0185 * pk, open * 0.46 + 0.001, 1);
      teeth.scale.set(0.030 * pk, open * 0.24, 1); teeth.position.y = open * 0.46 - open * 0.12;
    } else mouth.visible = false;
  }
  setExpression();
  return { group, params: P, setExpression, parts: { head, eyes, lids, neck, mouth }, height: 0.23 };
}
