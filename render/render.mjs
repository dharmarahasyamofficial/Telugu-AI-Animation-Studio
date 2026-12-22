import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PROJECT = process.env.PROJECT || "sample.json";
const FPS = Number(process.env.FPS || 12);
const W = Number(process.env.WIDTH || 1280);
const H = Number(process.env.HEIGHT || 720);
const OUT = process.env.OUT || "out/video.mp4";
const ROOT = process.cwd();

const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".hdr": "application/octet-stream" };

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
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

await page.goto(`http://localhost:8080/animation/index.html?project=${encodeURIComponent(PROJECT)}`);
const ok = await page.evaluate(() => window.studio.ready);
if (!ok) throw new Error("Viewer failed to load the project. See browser messages above.");
await page.click("#btnPause");
await page.evaluate(([w, h]) => window.studio.setSize(w, h), [W, H]);

const duration = await page.evaluate(() => window.studio.duration);
const frames = Math.floor(duration * FPS);
console.log(`Duration ${duration.toFixed(1)}s, ${frames} frames at ${FPS} fps, ${W}x${H}`);

const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  const data = await page.evaluate(t => {
    window.studio.renderFrame(t);
    return document.querySelector("#viewer canvas").toDataURL("image/jpeg", 0.92);
  }, i / FPS);
  fs.writeFileSync(`frames/f_${String(i).padStart(5, "0")}.jpg`, Buffer.from(data.split(",")[1], "base64"));
  if (i % 10 === 0 || i === frames - 1) {
    const sec = (Date.now() - t0) / 1000;
    console.log(`frame ${i + 1}/${frames} | ${(sec / (i + 1)).toFixed(2)} s/frame | elapsed ${sec.toFixed(0)}s`);
  }
}
await browser.close();
server.close();
console.log(`RENDER TIME: ${((Date.now() - t0) / 1000).toFixed(0)}s for ${duration.toFixed(1)}s of video`);

const ff = spawnSync("ffmpeg", ["-y", "-framerate", String(FPS), "-i", "frames/f_%05d.jpg", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "medium", OUT], { stdio: "inherit" });
if (ff.status !== 0) throw new Error("FFmpeg failed");
console.log("Saved", OUT, (fs.statSync(OUT).size / 1048576).toFixed(2), "MB");
