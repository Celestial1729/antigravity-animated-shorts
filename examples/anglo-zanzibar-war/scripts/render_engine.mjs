#!/usr/bin/env node
// Fast native 1080x1920 @ 24fps renderer for "The 38-Minute War" (Anglo-Zanzibar War).
// Bundles TypeScript in ~0.2s via esbuild, drives headless Chrome (SwiftShader WebGL2),
// and streams native 1080x1920 frames straight into PNG stills OR lossless ffmpeg H.264 chunks!
//
// Usage:
//   node scripts/render_engine.mjs stills 150,350,660,1085,1260,1590,1945,2190,2350
//   node scripts/render_engine.mjs video 0 629 out/chunks/part1.mp4
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const bundlePath = path.join(ROOT, "out", "bundle.js");

function buildBundle() {
  fs.mkdirSync(path.join(ROOT, "out"), { recursive: true });
  const t0 = Date.now();
  const esbuildBin = path.join(ROOT, "node_modules", ".bin", "esbuild");
  execFileSync(esbuildBin, [
    path.join(ROOT, "src", "renderEntry.ts"),
    "--bundle", "--format=esm", "--target=es2022",
    `--outfile=${bundlePath}`,
  ], { stdio: "inherit" });
  console.log(`esbuild bundled in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
}

const [, , mode, arg1, arg2, arg3] = process.argv;
if (!mode) {
  console.error("Usage: render_engine.mjs stills <f1,f2,...> | video <a> <b> <out.mp4>");
  process.exit(1);
}

if (mode === "build") {
  buildBundle();
  process.exit(0);
}
if (!fs.existsSync(bundlePath) || process.env.REBUILD === "1") {
  buildBundle();
}

const bundleJS = fs.readFileSync(bundlePath);
const HTML = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="720" height="1280"></canvas><script type="module" src="/bundle.js"></script></body></html>`;

let ff = null;
let expectedCount = 0;
let received = 0;
const tStart = Date.now();
if (mode === "video") {
  const a = Number(arg1), b = Number(arg2), outMp4 = path.resolve(ROOT, arg3);
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  expectedCount = b - a + 1;
  ff = spawn("ffmpeg", [
    "-y", "-v", "warning",
    "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", "24", "-i", "-",
    "-c:v", "libx264", "-crf", "15", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-r", "24", outMp4,
  ], { stdio: ["pipe", "inherit", "inherit"] });
} else if (mode === "stills") {
  fs.mkdirSync(path.join(ROOT, "out", "stills"), { recursive: true });
}

let doneResolve, doneReject;
const doneP = new Promise((res, rej) => { doneResolve = res; doneReject = rej; });

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  if (u.pathname === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end(HTML); return; }
  if (u.pathname === "/bundle.js") { res.writeHead(200, { "content-type": "application/javascript" }); res.end(bundleJS); return; }
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const buf = Buffer.concat(chunks);
    if (u.pathname.startsWith("/still/")) {
      const f = u.pathname.split("/")[2];
      const out = path.join(ROOT, "out", "stills", `beat_${String(f).padStart(4, "0")}.png`);
      fs.writeFileSync(out, buf);
      received++;
      console.log(`saved ${out} (${(buf.length / 1024).toFixed(0)} KB, ${((Date.now() - tStart) / 1000).toFixed(1)}s)`);
      res.end("ok");
    } else if (u.pathname.startsWith("/frame/")) {
      received++;
      const ok = ff.stdin.write(buf);
      if (received % 60 === 0 || received === expectedCount) {
        const sec = (Date.now() - tStart) / 1000;
        console.log(`[${arg1}-${arg2}] ${received}/${expectedCount}f (${(received / sec).toFixed(2)} fps, ${sec.toFixed(1)}s)`);
      }
      if (!ok) ff.stdin.once("drain", () => res.end("ok"));
      else res.end("ok");
    } else if (u.pathname === "/done") {
      res.end("ok");
      doneResolve(JSON.parse(buf.toString()));
    } else if (u.pathname === "/error") {
      res.end("err");
      doneReject(new Error(buf.toString()));
    } else {
      res.writeHead(404); res.end();
    }
  });
});

await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;
const url = mode === "stills"
  ? `http://127.0.0.1:${port}/?mode=stills&frames=${encodeURIComponent(arg1)}`
  : `http://127.0.0.1:${port}/?mode=video&a=${arg1}&b=${arg2}`;

const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new", "--no-sandbox", "--disable-gpu-sandbox",
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  "--window-size=720,1280", url,
], { stdio: ["ignore", "ignore", "pipe"] });
chrome.stderr.on("data", (d) => {
  const s = d.toString();
  if (s.includes("ERROR") || s.includes("CONSOLE")) process.stderr.write(s);
});

try {
  await doneP;
  if (ff) {
    ff.stdin.end();
    await new Promise((res, rej) => ff.on("exit", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  }
  console.log(`COMPLETED ${mode} in ${((Date.now() - tStart) / 1000).toFixed(1)}s`);
} finally {
  chrome.kill();
  srv.close();
}
