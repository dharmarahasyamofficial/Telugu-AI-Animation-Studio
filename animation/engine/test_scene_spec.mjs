import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadRegistry, buildSpec, RULE_TAGS } from "./scene_spec.mjs";

const registry = loadRegistry(JSON.parse(fs.readFileSync(new URL("./tags.json", import.meta.url), "utf8")));
const project = (scenes, characters = []) => ({ story: "", characters, scenes });
const spec = (scene, chars = [], more = []) => buildSpec(scene, project([scene, ...more], chars), registry);

test("registry loads and every rule tag exists in it", () => {
  const missing = [...new Set(RULE_TAGS)].filter(t => !registry.tags.has(t));
  assert.deepEqual(missing, []);
  assert.ok(registry.tags.size > 250);
});

test("simple English prompt: farmer walking near a river", () => {
  const s = spec({ number: 1, background: "A farmer walking near a river.", action: "A farmer walking near a river.", characters: ["farmer"], dialogues: [] },
    [{ name: "farmer", gender: "male", description: "farmer" }]);
  for (const t of ["river", "farmland", "outdoor", "natural-walk", "reflection", "ripple", "soil", "skin", "daylight"]) assert.ok(s.tags.includes(t), "missing " + t);
  assert.ok(s.camera.movement.includes("tracking"), "walking should give a tracking shot");
  assert.equal(s.generic, false);
  console.log("\n" + s.enhanced_prompt);
});

test("Telugu forest at night with rain", () => {
  const s = spec({ number: 1, background: "రాత్రి అడవిలో వర్షం కురుస్తోంది.", characters: [], dialogues: [] });
  for (const t of ["forest", "moonlight", "rainy", "rain-fall", "puddle", "wind-motion"]) assert.ok(s.tags.includes(t), "missing " + t);
  assert.equal(s.camera.shot, "wide-shot");
});

test("user camera request wins over automatic choice", () => {
  const s = spec({ number: 1, background: "అడవి", camera: "Close-up shot", action: "నడుస్తున్నారు", characters: [], dialogues: [] });
  assert.equal(s.camera.source, "user");
  assert.equal(s.camera.shot, "close-up");
  assert.equal(s.camera.lens_mm, 85);
});

test("emotional single speaker gets a push-in close-up", () => {
  const chars = [{ name: "రాణి", gender: "female", description: "రాణి" }];
  const sc = { number: 2, background: "కోట ద్వారం", characters: ["రాణి"], dialogues: [{ speaker: "రాణి", type: "dialogue", text: "[Fear] శత్రువులు వచ్చేశారు!" }] };
  const s = spec(sc, chars, []);
  assert.ok(s.tags.includes("afraid") && s.tags.includes("cool"));
  assert.equal(s.camera.shot, "close-up");
  assert.ok(s.camera.movement.includes("push-in"));
});

test("animals and birds get fur and feathers, not skin", () => {
  const chars = [{ name: "కాకి", gender: "female", description: "ఆడ కాకి" }, { name: "నక్క", gender: "male", description: "మగ నక్క" }];
  const s = spec({ number: 1, background: "అడవి", characters: ["కాకి", "నక్క"], dialogues: [{ speaker: "కాకి", type: "dialogue", text: "హలో" }] }, chars);
  assert.ok(s.tags.includes("feather") && s.tags.includes("fur"));
  assert.ok(!s.tags.includes("skin"));
});

test("unknown topic falls back safely and says so", () => {
  const s = spec({ number: 1, background: "zxqv", characters: [], dialogues: [] });
  assert.equal(s.generic, true);
  assert.ok(s.tags.includes("daylight"));
});

test("unsupported tags are reported honestly", () => {
  const s = spec({ number: 1, background: "A river at sunset", characters: [], dialogues: [] });
  assert.ok(s.support.now.includes("river"));
  assert.ok(Object.keys(s.support.planned).length > 0, "water effects should be listed as planned");
  assert.ok(!s.support.now.includes("ripple"), "ripples are not drawn yet, so they must not be listed as current");
});

test("buildSpec does not modify its input", () => {
  const sc = { number: 1, background: "అడవి", characters: [], dialogues: [] };
  const before = JSON.stringify(sc);
  spec(sc);
  assert.equal(JSON.stringify(sc), before);
});

test("walking with no cast defined still gets a tracking shot", () => {
  const s = spec({ number: 1, background: "A farmer walking near a river.", action: "A farmer walking near a river.", characters: [], dialogues: [] });
  assert.ok(s.camera.movement.includes("tracking"), s.camera.reason);
});

test("Telugu castle gate is recognised, and the word for crore is not", () => {
  assert.ok(spec({ number: 1, background: "కోట ద్వారం", characters: [], dialogues: [] }).tags.includes("castle"));
  assert.ok(spec({ number: 1, background: "కోటలో రాత్రి", characters: [], dialogues: [] }).tags.includes("castle"));
  assert.ok(!spec({ number: 1, background: "పది కోటి రూపాయలు", characters: [], dialogues: [] }).tags.includes("castle"));
});

test("palace garden is outdoors, palace hall is indoors", () => {
  const garden = spec({ number: 1, background: "రాజభవనం తోట", characters: [], dialogues: [] });
  assert.ok(garden.tags.includes("outdoor") && !garden.tags.includes("indoor"));
  const hall = spec({ number: 1, background: "రాజభవనం", characters: [], dialogues: [] });
  assert.ok(hall.tags.includes("indoor") && !hall.tags.includes("outdoor"));
  assert.ok(hall.tags.includes("indoor-artificial"));
});

test("Telugu words are not matched inside longer words", () => {
  const has = (bg, tag) => spec({ number: 1, background: bg, characters: [], dialogues: [] }).tags.includes(tag);
  assert.ok(!has("రాజభవనం", "forest"), "రాజభవనం contains వనం but is a palace");
  assert.ok(has("రాజభవనం", "palace"));
  assert.ok(!has("అక్కడ ఒక ఇల్లు ఉన్నది", "river"), "ఉన్నది contains నది but is not a river");
  assert.ok(has("నది ఒడ్డున", "river"));
  assert.ok(has("ఊరి పక్కన నది ప్రవహిస్తోంది", "river"));
  assert.ok(!has("అతనికి మంటపం కనిపించింది", "fire"));
  assert.ok(!has("battlefield", "farmland"), "battlefield contains field");
  assert.ok(has("a green field", "farmland"));
});
