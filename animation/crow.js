import * as THREE from "three";

const key = (ks, t) => {
  for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const [a, va] = ks[i - 1], [b, vb] = ks[i]; return va + (vb - va) * (t - a) / (b - a); }
  return ks[ks.length - 1][1];
};

function loft(pts, rx, ry, seg = 20) {
  const n = pts.length, pos = [], uv = [], idx = [], Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), tan = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    const side = new THREE.Vector3().crossVectors(tan, Y).normalize(), up = new THREE.Vector3().crossVectors(side, tan).normalize();
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, v = pts[i].clone().addScaledVector(side, Math.cos(a) * rx(t)).addScaledVector(up, Math.sin(a) * ry(t));
      pos.push(v.x, v.y, v.z); uv.push(t * 2, j / seg);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

function feather(L, W, axis, seg = 6) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, w = W * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.55), z = -L * t, bend = -0.12 * L * t * t;
    for (const s of [-1, 1]) { if (axis === "y") pos.push(0, bend + s * w, z); else pos.push(s * w, bend, z); uv.push(s < 0 ? 0 : 1, t); }
  }
  for (let i = 0; i < seg; i++) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

function featherTex(hex) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#" + hex.toString(16).padStart(6, "0"); g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 10) for (let x = (y / 10 % 2) * 7; x < 256; x += 14) {
    g.beginPath(); g.arc(x, y, 8, 0, Math.PI);
    g.fillStyle = "rgba(255,255,255,0.07)"; g.fill();
    g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1.2; g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function makeCrowModel(colors) {
  const g = new THREE.Group(), parts = { eyes: [], legs: [], arms: [] };
  const lifted = new THREE.Color(colors.skin).lerp(new THREE.Color(0x2a2a30), 0.35).getHex();
  const m = new THREE.MeshPhysicalMaterial({map: featherTex(lifted), emissive: 0x050608, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.35, sheen: 0.5, sheenColor: new THREE.Color(0x45506a), side: THREE.DoubleSide });
  const beakM = new THREE.MeshStandardMaterial({ color: 0x17171b, roughness: 0.3, side: THREE.DoubleSide });
  const legM = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.8 });
  const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.05, clearcoat: 1 });
  const add = (o, parent = g) => { o.castShadow = true; parent.add(o); return o; };
  const V = a => a.map(([y, z]) => new THREE.Vector3(0, y, z));

  const RX = [[0, 0.012], [0.15, 0.05], [0.4, 0.078], [0.6, 0.08], [0.78, 0.058], [0.92, 0.045], [1, 0.04]];
  const spine = new THREE.CatmullRomCurve3(V([[0.255, -0.13], [0.25, -0.04], [0.255, 0.05], [0.285, 0.115], [0.34, 0.155], [0.385, 0.175]])).getPoints(40);
  const body = add(new THREE.Mesh(loft(spine, t => key(RX, t), t => key(RX, t) * 1.08), m));
  parts.breathe = b => body.scale.set(1 + b, 1 + b, 1);

  const head = new THREE.Group(); head.position.set(0, 0.405, 0.185); g.add(head); parts.head = head;
  const skull = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), m), head); skull.scale.set(0.048, 0.046, 0.066); skull.position.set(0, 0.02, 0.03);
  add(new THREE.Mesh(loft(V([[0.015, 0.085], [0.012, 0.12], [0.004, 0.155], [-0.008, 0.185]]), t => 0.021 * Math.pow(1 - t, 0.9) + 0.002, t => 0.024 * Math.pow(1 - t, 0.9) + 0.003, 14), beakM), head);
  const jaw = new THREE.Group(); jaw.position.set(0, 0, 0.085); head.add(jaw); parts.jaw = jaw;
  add(new THREE.Mesh(loft(V([[-0.006, 0], [-0.01, 0.035], [-0.016, 0.07], [-0.02, 0.095]]), t => 0.015 * (1 - t) + 0.002, t => 0.013 * (1 - t) + 0.002, 12), beakM), jaw);
  for (const sx of [-1, 1]) {
    const eye = add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), eyeM), head); eye.position.set(sx * 0.036, 0.035, 0.045); parts.eyes.push(eye);
  }

  for (const sx of [-1, 1]) {
    const l = new THREE.Group(); l.position.set(sx * 0.04, 0.2, 0.03);
    const th = add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), m), l); th.scale.set(0.035, 0.055, 0.045); th.position.y = -0.01;
    const ts = add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.006, 0.18, 8), legM), l); ts.position.y = -0.1;
    for (const a of [-0.35, 0, 0.35]) { const toe = add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.008, 0.055), legM), l); toe.position.set(0, -0.19, 0.022); toe.rotation.y = a; }
    g.add(l); parts.legs.push(l);
  }

  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sx * 0.083, 0.285, 0.06);
    for (let k = 0; k < 8; k++) { const f = add(new THREE.Mesh(feather(0.21 - k * 0.006, 0.028, "y"), m), w); f.position.set(0, -k * 0.003, -k * 0.01); f.rotation.set(0.05 + k * 0.01, sx * (0.02 + k * 0.004), 0); }
    for (let k = 0; k < 6; k++) { const f = add(new THREE.Mesh(feather(0.15 - k * 0.004, 0.032, "y"), m), w); f.position.set(0, -0.03 - k * 0.012, 0.03 - k * 0.01); f.rotation.set(-0.1 - k * 0.03, sx * 0.03, 0); }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) { const f = add(new THREE.Mesh(feather(0.07, 0.026, "y"), m), w); f.position.set(0, 0.04 - r * 0.022, 0.06 - c * 0.018); f.rotation.set(-0.05 * r, sx * 0.02, 0); }
    g.add(w);
    parts.arms.push({ rotation: { set z(v) { w.rotation.y = -v; } } });
  }

  const tail = new THREE.Group(); tail.position.set(0, 0.255, -0.12); g.add(tail);
  for (let k = 0; k < 7; k++) { const f = add(new THREE.Mesh(feather(0.2 - Math.abs(k - 3) * 0.012, 0.04, "x"), m), tail); f.rotation.set(-0.05, (k - 3) * 0.1, 0); f.position.y = (k % 2) * 0.002; }

  return { group: g, parts, kind: "bird", height: 0.47 };
}
