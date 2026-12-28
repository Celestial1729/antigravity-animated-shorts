// Universal Pre-Render Stills & Consecutive-Frame Pan Strip QA Helper
// Usage:
//   Key-beat stills:
//     node scripts/bridge-stills.mjs <outPrefix> <frame,frame,...> [scale=0.5]
//   Consecutive-frame pan strip (5-6 back-to-back frames during fastest camera move):
//     node scripts/bridge-stills.mjs <outPrefix> --pan-strip <startFrame> [count=6] [scale=0.5]
//
// Env overrides:
//   BRIDGE_ENTRY=src/index.ts        Entry point to bundle
//   BRIDGE_COMP=BridgeShort          Remotion composition ID
//   CHROME_EXECUTABLE=/path/to/bin   Optional explicit browser binary (auto-detected if omitted)
//   REMOTION_GL=angle|swiftshader    WebGL backend (defaults to angle on Windows/macOS, swiftshader on Linux)
//   REMOTION_TMP=/big/tmp/dir        Temp bundle directory
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

if (process.env.REMOTION_TMP) {
  fs.mkdirSync(process.env.REMOTION_TMP, { recursive: true });
  process.env.TEMP = process.env.TMP = process.env.REMOTION_TMP;
}

function detectBrowserExecutable() {
  if (process.env.CHROME_EXECUTABLE && fs.existsSync(process.env.CHROME_EXECUTABLE)) {
    return process.env.CHROME_EXECUTABLE;
  }
  const candidates =
    process.platform === "win32"
      ? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"]
      : process.platform === "darwin"
        ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return candidates.find((p) => fs.existsSync(p));
}

const args = process.argv.slice(2);
const prefix = args[0];
if (!prefix || !args[1]) {
  console.error(
    "Usage:\n  node scripts/bridge-stills.mjs <outPrefix> <f1,f2,...> [scale=0.5]\n  node scripts/bridge-stills.mjs <outPrefix> --pan-strip <startFrame> [count=6] [scale=0.5]",
  );
  process.exit(1);
}

let frameList = [];
let scale = 0.5;
let panStripMode = false;

if (args[1] === "--pan-strip") {
  panStripMode = true;
  const startFrame = Number(args[2]);
  const count = Math.max(2, Math.min(12, Number(args[3] ?? 6)));
  scale = Number(args[4] ?? 0.5);
  for (let i = 0; i < count; i++) frameList.push(startFrame + i);
} else {
  frameList = args[1].split(",").map(Number);
  scale = Number(args[2] ?? 0.5);
}

const browserExecutable = detectBrowserExecutable();
const gl = process.env.REMOTION_GL || (process.platform === "linux" ? "swiftshader" : "angle");
const chromiumOptions = { gl };
const compId = process.env.BRIDGE_COMP || "BridgeShort";
const serveUrl = await bundle({
  entryPoint: path.resolve(process.env.BRIDGE_ENTRY || "src/index.ts"),
  publicDir: fs.existsSync(path.resolve("public")) ? path.resolve("public") : undefined,
});
const composition = await selectComposition({
  serveUrl,
  id: compId,
  ...(browserExecutable ? { browserExecutable } : {}),
  chromiumOptions,
});
const onBrowserLog = (l) => {
  if (l.type === "error" || l.type === "warning") console.log(`[${l.type}]`, l.text.slice(0, 300));
};

const outDir = path.dirname(path.resolve(`${prefix}0.jpg`));
fs.mkdirSync(outDir, { recursive: true });

const renderedPaths = [];
for (const f of frameList) {
  const t0 = Date.now();
  const outPath = `${prefix}${f}.jpg`;
  await renderStill({
    composition,
    serveUrl,
    frame: f,
    output: outPath,
    imageFormat: "jpeg",
    jpegQuality: 90,
    scale,
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions,
    timeoutInMilliseconds: 180000,
    onBrowserLog,
  });
  renderedPaths.push(outPath);
  console.log("still", f, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}

// Assemble consecutive-frame horizontal inspection strip when --pan-strip is requested
if (panStripMode && renderedPaths.length >= 2) {
  const stripPath = `${prefix}pan_strip_${frameList[0]}_${frameList[frameList.length - 1]}.jpg`;
  const ffArgs = ["-y"];
  for (const p of renderedPaths) ffArgs.push("-i", p);
  const filters = renderedPaths.map(
    (_, i) =>
      `[${i}:v]drawbox=x=0:y=0:w=135:h=34:color=black@0.72:t=fill,drawtext=text='f${frameList[i]}':x=10:y=8:fontsize=20:fontcolor=yellow[v${i}]`,
  );
  const concatInputs = renderedPaths.map((_, i) => `[v${i}]`).join("");
  filters.push(`${concatInputs}hstack=inputs=${renderedPaths.length}[out]`);
  ffArgs.push("-filter_complex", filters.join(";"), "-map", "[out]", "-q:v", "3", stripPath);
  try {
    execFileSync("ffmpeg", ffArgs, { stdio: "pipe" });
    console.log("pan strip saved:", stripPath);
  } catch (err) {
    console.warn("Could not composite pan strip via ffmpeg (individual consecutive stills were saved):", err?.message ?? err);
  }
}
