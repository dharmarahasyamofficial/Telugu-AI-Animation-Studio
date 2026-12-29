import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT = "out_lab";
fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(8081, r));

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"]
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1300 } });
let failed = false;
page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log("[browser]", m.type(), m.text()); });
page.on("pageerror", e => { failed = true; console.log("[pageerror]", e.message); });

const roster = process.env.ROSTER ? `?roster=${encodeURIComponent(process.env.ROSTER)}` : "";
await page.goto(`http://localhost:8081/animation/lab.html${roster}`);
await page.waitForFunction(() => window.lab, null, { timeout: 60000 });
await page.evaluate(() => window.lab.ready);

const save = (name, dataUrl) => { fs.writeFileSync(path.join(OUT, name), Buffer.from(dataUrl.split(",")[1], "base64")); console.log("saved", name, (fs.statSync(path.join(OUT, name)).size / 1024).toFixed(0), "KB"); };
const t0 = Date.now();
save("identities.png", await page.evaluate(() => window.lab.identities()));
console.log(`identities sheet: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const t1 = Date.now();
save("expressions.png", await page.evaluate(() => window.lab.expressions(0)));
console.log(`expressions sheet: ${((Date.now() - t1) / 1000).toFixed(1)} s`);
await browser.close();
server.close();
if (failed) { console.log("Page errors occurred."); process.exit(1); }
