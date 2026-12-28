// Single-chunk reliable Remotion renderer (concurrency: 1 to avoid SwiftShader CPU thrashing).
// Usage:
//   REMOTION_TMP=/home/antigravity/remotion-tmp node scripts/render-chunk.mjs <startFrame> <endFrame> <out.mp4> [compId=MonkBridgeDraft]
import fs from "node:fs";
import path from "node:path";

const tmpRoot = process.env.REMOTION_TMP || "/home/antigravity/remotion-tmp";
fs.mkdirSync(tmpRoot, { recursive: true });
process.env.TMPDIR = process.env.TEMP = process.env.TMP = tmpRoot;

import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const [aStr = "0", bStr = "119", outPath = "out/shots/chunk.mp4", compId = "MonkBridgeDraft"] = process.argv.slice(2);
const a = Number(aStr), b = Number(bStr);
const browserExecutable = "/usr/bin/google-chrome";
const chromiumOptions = { gl: "swangle" };
const inputProps = { post: { dpr: 1, msaa: 4, fastDof: true } };

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });

// Reuse cached bundle dir if already built in this session
const bundleMarker = path.join(tmpRoot, "monk_bundle_path.txt");
let serveUrl = "";
if (fs.existsSync(bundleMarker)) {
  const cached = fs.readFileSync(bundleMarker, "utf8").trim();
  if (cached && fs.existsSync(path.join(cached, "index.html"))) serveUrl = cached;
}
if (!serveUrl) {
  const tB = Date.now();
  serveUrl = await bundle({ entryPoint: path.resolve("src/index.tsx"), publicDir: path.resolve("public") });
  fs.writeFileSync(bundleMarker, serveUrl);
  console.log("bundled in", ((Date.now() - tB) / 1000).toFixed(1) + "s ->", serveUrl);
} else {
  console.log("reusing bundle:", serveUrl);
}

const composition = await selectComposition({ serveUrl, id: compId, inputProps, browserExecutable, chromiumOptions });
const t0 = Date.now();
let lastPct = -10;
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
    if (pct >= lastPct + 10) {
      lastPct = pct;
      const sec = (Date.now() - t0) / 1000;
      console.log(`[${a}-${b}] ${pct}% (${renderedFrames}/${b - a + 1}f, ${sec.toFixed(1)}s)`);
    }
  },
});
console.log(`[${a}-${b}] DONE in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outPath}`);
