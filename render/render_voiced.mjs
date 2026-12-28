import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PROJECT = process.env.PROJECT || "project_render.json";
const FPS = Number(process.env.FPS || 12);
const FORMATS = {
  "vertical-preview": [720, 1280],
  "vertical": [1080, 1920],
  "vertical-hq": [1440, 2560],
  "horizontal": [1280, 720]
};
const FORMAT = process.env.FORMAT || "vertical-preview";
if (!FORMATS[FORMAT] && !(process.env.WIDTH && process.env.HEIGHT)) throw new Error(`Unknown FORMAT "${FORMAT}". Use: ${Object.keys(FORMATS).join(", ")}`);
const W = Number(process.env.WIDTH || FORMATS[FORMAT][0]);
const H = Number(process.env.HEIGHT || FORMATS[FORMAT][1]);
console.log(`Output format: ${FORMAT} ${W}x${H} (${H > W ? "vertical" : "horizontal"})`);
const DIR = process.env.VOICE_IN || "out_voice/render_in";
const OUT = process.env.OUT || "out/final.mp4";
const BURN = (process.env.SUBS || "yes") === "yes";
const ROOT = process.cwd();

const timeline = JSON.parse(fs.readFileSync(path.join(DIR, "timeline.json"), "utf8"));
const audio = path.join(DIR, "dialogue.wav");

// Patch the viewer in memory (the file on disk is never changed).
let html = fs.readFileSync("animation/index.html", "utf8");
const re = /function buildTimeline\(p\) \{[\s\S]*?\n\}\n/;
if (!re.test(html)) throw new Error("Could not find buildTimeline() in animation/index.html. The viewer changed; this script needs updating.");
const NEW_TIMELINE = `function buildTimeline(p) {
  const V = window.__voice;
  if (!V || !Array.isArray(V.scenes)) throw new Error("Voice timeline missing");
  const out = [];
  for (const s of p.scenes) {
    const e = V.scenes.find(x => x.number === s.number);
    if (!e) throw new Error("Scene " + s.number + " missing from voice timeline");
    out.push({ scene: s, start: e.start, end: e.end, lines: e.lines.map(l => ({ ...l })) });
  }
  return { out, total: V.total };
}
`;
html = html.replace(re, () => NEW_TIMELINE);
if (!html.includes("window.__voice")) throw new Error("Viewer patch failed.");

// Lip sync: drive mouths from the real audio loudness when envelope.json exists.
const envPath = path.join(DIR, "envelope.json");
let envelope = null;
if (fs.existsSync(envPath)) {
  envelope = JSON.parse(fs.readFileSync(envPath, "utf8"));
  const mouthRe = /const open = speaking \? ([\d.]+) \+ ([\d.]+) \* Math\.abs\(Math\.sin\(t \* 13 \+ ph\)\) : 0;/g;
  const hits = (html.match(mouthRe) || []).length;
  if (hits > 0) {
    html = html.replace(mouthRe, (m, a, b) => `const open = speaking ? (window.__mouth ? window.__mouth(t) : ${a} + ${b} * Math.abs(Math.sin(t * 13 + ph))) : 0;`);
    console.log(`Lip sync: patched ${hits} mouth expression(s) in the viewer`);
  } else {
    console.log("WARNING: lip-sync patch not applied (mouth code not found in the viewer). The old mouth animation will be used.");
    envelope = null;
  }
} else {
  console.log("No envelope.json found: using the old mouth animation.");
}

// Vertical framing and face fix, applied in memory only (animation/index.html is not changed).
function patch(label, re, replacer) {
  const n = (html.match(re) || []).length;
  if (n) { html = html.replace(re, replacer); console.log(`Patch "${label}": applied (${n})`); }
  else console.log(`WARNING: patch "${label}" not applied (viewer code differs). The default behaviour is used.`);
}
if (H > W) {
  // In portrait, frame the current speaker instead of the whole cast (the cast would be tiny).
  patch("vertical framing", /const half = actors\.reduce\(\(m, a\) => Math\.max\(m, Math\.abs\(a\.baseX\)\), 0\) \+ hero \* 0\.7;/,
    () => "const spk = speaker && actors.find(x => x.name === speaker); const half = (camera.aspect < 1 && spk) ? hero * 0.4 : actors.reduce((m, a) => Math.max(m, Math.abs(a.baseX)), 0) + hero * 0.7;");
  patch("vertical focus", /const focusX = sp \? sp\.baseX \* \(close \? 0\.9 : 0\.3\) : 0;/,
    () => "const focusX = sp ? sp.baseX * (camera.aspect < 1 ? 1 : (close ? 0.9 : 0.3)) : 0;");
}
// The hair shell used to cover the eyes and eyebrows of human characters.
patch("visible eyes", /(SphereGeometry\(0\.315, 24, 16, 0, Math\.PI \* 2, 0, Math\.PI \* )0\.55\)/g,
  (m, pre) => pre + "0.38)");

const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".hdr": "application/octet-stream" };
const server = http.createServer((req, res) => {
  const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (pn === "/animation/voiced.html") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(html); }
  const p = path.join(ROOT, pn);
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(8080, r));

fs.rmSync("frames", { recursive: true, force: true });
fs.mkdirSync("frames", { recursive: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"]
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log("[browser]", m.type(), m.text()); });
page.on("pageerror", e => console.log("[pageerror]", e.message));
await page.addInitScript(t => { window.__voice = t; }, timeline);
if (envelope) {
  await page.addInitScript(([env, fps]) => {
    const v = env.values, hz = env.hz, half = 0.5 / fps, lead = 0.04;
    window.__mouth = t => {
      const a = Math.max(0, Math.floor((t - half + lead) * hz));
      const b = Math.min(v.length - 1, Math.ceil((t + half + lead) * hz));
      if (b < a) return 0;
      let s = 0;
      for (let i = a; i <= b; i++) s += v[i];
      return s / (b - a + 1) / 100;
    };
  }, [envelope, FPS]);
}

await page.goto(`http://localhost:8080/animation/voiced.html?project=${encodeURIComponent(PROJECT)}`);
const ok = await page.evaluate(() => window.studio.ready);
if (!ok) throw new Error("Viewer failed to load the project. See browser messages above.");
console.log("Viewer status:\n" + await page.evaluate(() => document.getElementById("status").textContent));
console.log("NOTE: characters listed as 'procedural' are placeholder shapes, not realistic human models.");
const mouthOk = await page.evaluate(() => typeof window.__mouth === "function");
console.log("Lip sync active in the page:", mouthOk);
await page.click("#btnPause");
await page.evaluate(([w, h]) => window.studio.setSize(w, h), [W, H]);

const duration = await page.evaluate(() => window.studio.duration);
if (Math.abs(duration - timeline.total) > 0.05) console.log(`WARNING: viewer duration ${duration} differs from timeline ${timeline.total}`);
const frames = Math.floor(duration * FPS);
console.log(`Duration ${duration.toFixed(1)}s, ${frames} frames at ${FPS} fps, ${W}x${H}`);

const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  const data = await page.evaluate(t => {
    window.studio.renderFrame(t);
    return document.querySelector("#viewer canvas").toDataURL("image/jpeg", 0.92);
  }, i / FPS);
  fs.writeFileSync(`frames/f_${String(i).padStart(5, "0")}.jpg`, Buffer.from(data.split(",")[1], "base64"));
  if (i % 20 === 0 || i === frames - 1) {
    const sec = (Date.now() - t0) / 1000;
    console.log(`frame ${i + 1}/${frames} | ${(sec / (i + 1)).toFixed(2)} s/frame | elapsed ${sec.toFixed(0)}s`);
  }
}
await browser.close();
server.close();
console.log(`RENDER TIME: ${((Date.now() - t0) / 1000).toFixed(0)}s for ${duration.toFixed(1)}s of video`);

const subList = path.join(DIR, "subs", "list.txt");
const args = ["-y", "-framerate", String(FPS), "-i", "frames/f_%05d.jpg", "-i", audio];
if (BURN) {
  if (!fs.existsSync(subList)) throw new Error("Subtitle images missing: run tts/make_sub_images.py first.");
  args.push("-f", "concat", "-safe", "0", "-i", subList,
    "-filter_complex", `[2:v]fps=${FPS},format=rgba[s];[0:v][s]overlay=0:0:eof_action=pass[v]`,
    "-map", "[v]", "-map", "1:a");
}
args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "medium", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", OUT);
const ff = spawnSync("ffmpeg", args, { stdio: "inherit" });
if (ff.status !== 0) throw new Error("FFmpeg failed");
console.log("Saved", OUT, (fs.statSync(OUT).size / 1048576).toFixed(2), "MB");
