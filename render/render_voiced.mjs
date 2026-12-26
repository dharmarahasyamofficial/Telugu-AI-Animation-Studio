import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PROJECT = process.env.PROJECT || "project_render.json";
const FPS = Number(process.env.FPS || 12);
const W = Number(process.env.WIDTH || 1280);
const H = Number(process.env.HEIGHT || 720);
const DIR = process.env.VOICE_IN || "out_voice/render_in";
const OUT = process.env.OUT || "out/final.mp4";
const BURN = (process.env.SUBS || "yes") === "yes";
const ROOT = process.cwd();

const timeline = JSON.parse(
  fs.readFileSync(path.join(DIR, "timeline.json"), "utf8")
);

const audio = path.join(DIR, "dialogue.wav");

// Patch the viewer in memory.
// The original viewer file is never changed.

let html = fs.readFileSync("animation/index.html", "utf8");

const re = /function buildTimeline\(p\) \{[\s\S]*?\n\}\n/;

if (!re.test(html)) {
  throw new Error(
    "Could not find buildTimeline() in animation/index.html. The viewer changed; this script needs updating."
  );
}

const NEW_TIMELINE = `function buildTimeline(p) {
  const V = window.__voice;

  if (!V || !Array.isArray(V.scenes)) {
    throw new Error("Voice timeline missing");
  }

  const out = [];

  for (const s of p.scenes) {
    const e = V.scenes.find(x => x.number === s.number);

    if (!e) {
      throw new Error("Scene " + s.number + " missing from voice timeline");
    }

    out.push({
      scene: s,
      start: e.start,
      end: e.end,
      lines: e.lines.map(l => ({ ...l }))
    });
  }

  return { out, total: V.total };
}
`;

html = html.replace(re, () => NEW_TIMELINE);

if (!html.includes("window.__voice")) {
  throw new Error("Viewer patch failed.");
}

// Local HTTP server for the animation viewer.

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".hdr": "application/octet-stream"
};

const server = http.createServer((req, res) => {
  const pn = decodeURIComponent(
    new URL(req.url, "http://x").pathname
  );

  if (pn === "/animation/voiced.html") {
    res.writeHead(200, {
      "Content-Type": "text/html"
    });

    return res.end(html);
  }

  const p = path.join(ROOT, pn);

  if (
    !p.startsWith(ROOT) ||
    !fs.existsSync(p) ||
    fs.statSync(p).isDirectory()
  ) {
    res.writeHead(404);
    return res.end("not found");
  }

  res.writeHead(200, {
    "Content-Type":
      MIME[path.extname(p)] || "application/octet-stream"
  });

  fs.createReadStream(p).pipe(res);
});

await new Promise(r => server.listen(8080, r));

// Prepare output folders.

fs.rmSync("frames", {
  recursive: true,
  force: true
});

fs.mkdirSync("frames", {
  recursive: true
});

fs.mkdirSync(path.dirname(OUT), {
  recursive: true
});

// Launch Chromium.

const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--enable-webgl"
  ]
});

const page = await browser.newPage({
  viewport: {
    width: W,
    height: H
  }
});

page.on("console", m => {
  if (["error", "warning"].includes(m.type())) {
    console.log("[browser]", m.type(), m.text());
  }
});

page.on("pageerror", e => {
  console.log("[pageerror]", e.message);
});

await page.addInitScript(t => {
  window.__voice = t;
}, timeline);

// Load animation viewer.

await page.goto(
  `http://localhost:8080/animation/voiced.html?project=${encodeURIComponent(PROJECT)}`
);

const ok = await page.evaluate(() => window.studio.ready);

if (!ok) {
  throw new Error(
    "Viewer failed to load the project. See browser messages above."
  );
}

await page.click("#btnPause");

await page.evaluate(
  ([w, h]) => window.studio.setSize(w, h),
  [W, H]
);

const duration = await page.evaluate(
  () => window.studio.duration
);

if (Math.abs(duration - timeline.total) > 0.05) {
  console.log(
    `WARNING: viewer duration ${duration} differs from timeline ${timeline.total}`
  );
}

const frames = Math.floor(duration * FPS);

console.log(
  `Duration ${duration.toFixed(1)}s, ${frames} frames at ${FPS} fps, ${W}x${H}`
);

// Render animation frames.

const t0 = Date.now();

for (let i = 0; i < frames; i++) {
  const data = await page.evaluate(t => {
    window.studio.renderFrame(t);

    return document
      .querySelector("#viewer canvas")
      .toDataURL("image/jpeg", 0.92);

  }, i / FPS);

  fs.writeFileSync(
    `frames/f_${String(i).padStart(5, "0")}.jpg`,
    Buffer.from(data.split(",")[1], "base64")
  );

  if (i % 20 === 0 || i === frames - 1) {
    const sec = (Date.now() - t0) / 1000;

    console.log(
      `frame ${i + 1}/${frames} | ${(sec / (i + 1)).toFixed(2)} s/frame | elapsed ${sec.toFixed(0)}s`
    );
  }
}

await browser.close();
server.close();

console.log(
  `RENDER TIME: ${((Date.now() - t0) / 1000).toFixed(0)}s for ${duration.toFixed(1)}s of video`
);

// NEW: Render subtitles using transparent PNG images.
// This improves Telugu character shaping.

const subList = path.join(DIR, "subs", "list.txt");

const args = [
  "-y",
  "-framerate",
  String(FPS),
  "-i",
  "frames/f_%05d.jpg",
  "-i",
  audio
];

if (BURN) {
  if (!fs.existsSync(subList)) {
    throw new Error(
      "Subtitle images missing: run tts/make_sub_images.py first."
    );
  }

  args.push(
    "-f", "concat",
    "-safe", "0",
    "-i", subList,
    "-filter_complex",
    `[2:v]fps=${FPS},format=rgba[s];[0:v][s]overlay=0:0:eof_action=pass[v]`,
    "-map", "[v]",
    "-map", "1:a"
  );
}

// Encode final video and audio.

args.push(
  "-c:v", "libx264",
  "-pix_fmt", "yuv420p",
  "-crf", "23",
  "-preset", "medium",
  "-c:a", "aac",
  "-b:a", "160k",
  "-shortest",
  "-movflags", "+faststart",
  OUT
);

const ff = spawnSync("ffmpeg", args, {
  stdio: "inherit"
});

if (ff.status !== 0) {
  throw new Error("FFmpeg failed");
}

console.log(
  "Saved",
  OUT,
  (fs.statSync(OUT).size / 1048576).toFixed(2),
  "MB"
);
