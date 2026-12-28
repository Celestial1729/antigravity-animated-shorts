// Render PNG stills for visual inspection using headless Chrome + SwiftShader (swangle).
// Usage: REMOTION_TMP=/home/antigravity/remotion-tmp node scripts/render-stills.mjs out/beat_ 45,185,272 0.5
import fs from "node:fs";
import path from "node:path";
if (process.env.REMOTION_TMP) {
  fs.mkdirSync(process.env.REMOTION_TMP, { recursive: true });
  process.env.TMPDIR = process.env.TEMP = process.env.TMP = process.env.REMOTION_TMP;
}
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const [prefix = "out/still_", framesArg = "45,185,272", scaleArg = "0.5"] = process.argv.slice(2);
const scale = Number(scaleArg);
const browserExecutable = "/usr/bin/google-chrome";
const chromiumOptions = { gl: "swangle" };

fs.mkdirSync(path.dirname(path.resolve(prefix + "0.png")), { recursive: true });
const tBundle = Date.now();
const serveUrl = await bundle({
  entryPoint: path.resolve("src/index.tsx"),
  publicDir: path.resolve("public"),
});
console.log("bundled in", ((Date.now() - tBundle) / 1000).toFixed(1) + "s");

const composition = await selectComposition({
  serveUrl,
  id: "MonkBridgeShort",
  browserExecutable,
  chromiumOptions,
});

const onBrowserLog = (l) => {
  if (l.type === "error" || l.type === "warning") console.log(`[${l.type}]`, l.text.slice(0, 300));
};

for (const f of framesArg.split(",").map(Number)) {
  const t0 = Date.now();
  const outPath = `${prefix}${f}.png`;
  await renderStill({
    composition,
    serveUrl,
    frame: f,
    output: outPath,
    imageFormat: "png",
    scale,
    browserExecutable,
    chromiumOptions,
    timeoutInMilliseconds: 180000,
    onBrowserLog,
  });
  console.log("rendered", outPath, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}
