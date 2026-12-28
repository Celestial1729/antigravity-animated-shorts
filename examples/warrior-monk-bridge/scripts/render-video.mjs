// Parallel 3-shot renderer for the 12-second (360-frame, 30 fps) Warrior Monk short.
// Bundles once, then spawns 3 independent Chrome processes (one per 4-second shot: 0-119, 120-239, 240-359)
// so each gets its own SwiftShader process without single-browser thread contention.
// Usage:
//   REMOTION_TMP=/home/antigravity/remotion-tmp node scripts/render-video.mjs [compId=MonkBridgeDraft]
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const tmpRoot = process.env.REMOTION_TMP || "/home/antigravity/remotion-tmp";
fs.mkdirSync(tmpRoot, { recursive: true });
process.env.TMPDIR = process.env.TEMP = process.env.TMP = tmpRoot;

import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const browserExecutable = "/usr/bin/google-chrome";
const chromiumOptions = { gl: "swangle" };
const inputProps = { post: { dpr: 1, msaa: 4, fastDof: true } };

// Worker mode: render a single shot slice using an already-built bundle URL
if (process.argv[2] === "--worker") {
  const [, , , serveUrl, compId, aStr, bStr, outPath] = process.argv;
  const a = Number(aStr), b = Number(bStr);
  const composition = await selectComposition({ serveUrl, id: compId, inputProps, browserExecutable, chromiumOptions });
  const t0 = Date.now();
  let lastPct = -20;
  await renderMedia({
    composition,
    serveUrl,
    inputProps,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation: outPath,
    frameRange: [a, b],
    concurrency: 1,
    browserExecutable,
    chromiumOptions,
    timeoutInMilliseconds: 180000,
    onProgress: ({ progress, renderedFrames }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20) {
        lastPct = pct;
        const sec = (Date.now() - t0) / 1000;
        console.log(`[shot ${a}-${b}] ${pct}% (${renderedFrames}/${b - a + 1}f, ${sec.toFixed(1)}s)`);
      }
    },
  });
  console.log(`[shot ${a}-${b}] DONE in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outPath}`);
  process.exit(0);
}

// Coordinator mode: bundle once -> run 3 parallel shot workers -> write ffmpeg concat list
const compId = process.argv[2] || "MonkBridgeDraft";
fs.mkdirSync(path.resolve("out/shots"), { recursive: true });
const tAll = Date.now();
const serveUrl = await bundle({
  entryPoint: path.resolve("src/index.tsx"),
  publicDir: path.resolve("public"),
});
console.log("bundled once in", ((Date.now() - tAll) / 1000).toFixed(1) + "s ->", serveUrl);

const slices = [
  { name: "shot1", a: 0, b: 119, out: path.resolve("out/shots/shot1.mp4") },
  { name: "shot2", a: 120, b: 239, out: path.resolve("out/shots/shot2.mp4") },
  { name: "shot3", a: 240, b: 359, out: path.resolve("out/shots/shot3.mp4") },
];

await Promise.all(
  slices.map((s) => new Promise((resolve, reject) => {
    const wTmp = path.join(tmpRoot, s.name);
    fs.mkdirSync(wTmp, { recursive: true });
    const child = spawn(
      process.execPath,
      [path.resolve("scripts/render-video.mjs"), "--worker", serveUrl, compId, String(s.a), String(s.b), s.out],
      {
        stdio: "inherit",
        env: { ...process.env, REMOTION_TMP: wTmp, TMPDIR: wTmp, TEMP: wTmp, TMP: wTmp },
      },
    );
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${s.name} exited ${code}`))));
  })),
);

const concatFile = path.resolve("out/shots/concat.txt");
fs.writeFileSync(concatFile, slices.map((s) => `file '${s.out}'`).join("\n") + "\n");
console.log("ALL 3 SHOTS FINISHED in", ((Date.now() - tAll) / 1000).toFixed(1) + "s");
