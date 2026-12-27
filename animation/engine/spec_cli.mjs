import fs from "node:fs";
import { loadRegistry, buildSpec } from "./scene_spec.mjs";

const registry = loadRegistry(JSON.parse(fs.readFileSync(new URL("./tags.json", import.meta.url), "utf8")));
const arg = process.argv[2];
if (!arg) { console.log("usage: node spec_cli.mjs <project.json | 'a simple prompt'>"); process.exit(1); }

let project;
if (fs.existsSync(arg)) project = JSON.parse(fs.readFileSync(arg, "utf8"));
else project = { story: arg, characters: [], scenes: [{ number: 1, background: arg, action: arg, characters: [], dialogues: [] }] };

for (const sc of project.scenes) {
  const s = buildSpec(sc, project, registry);
  console.log(`\n=== Scene ${s.scene}${s.generic ? " (generic: no environment recognised)" : ""} ===`);
  console.log("Tags:", s.tags.join(", "));
  console.log(`Camera: ${s.camera.shot} ${s.camera.lens_mm}mm, ${s.camera.movement.join(" + ")} [${s.camera.source}] ${s.camera.reason}`);
  console.log("Drawn by the current renderer:", s.support.now.join(", ") || "none");
  for (const [phase, list] of Object.entries(s.support.planned)) console.log(`Planned (${phase}):`, list.join(", "));
  if (s.support.limits.length) console.log("Cannot be delivered on this stack:", s.support.limits.join(", "));
  console.log("Enhanced:", s.enhanced_prompt);
}
