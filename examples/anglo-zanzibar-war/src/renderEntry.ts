// Browser entry point bundled via esbuild for ultra-fast native 1080x1920 headless Chrome rendering!
import * as THREE from "three";
import { ZanzibarWorld } from "./world";
import { FastPostPipeline } from "./postEngine";

const W = 720, H = 1280;
const canvas = document.getElementById("c") as HTMLCanvasElement;
canvas.width = W; canvas.height = H;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  stencil: false,
  powerPreference: "high-performance",
  preserveDrawingBuffer: true,
});
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // handled by FastPostPipeline's Khronos PBR-Neutral!

const cam = new THREE.PerspectiveCamera(40, W / H, 0.2, 1200);
const world = new ZanzibarWorld();
const post = new FastPostPipeline(W, H);

const params = new URLSearchParams(location.search);
const mode = params.get("mode") || "stills";

async function run() {
  if (mode === "stills") {
    const frames = (params.get("frames") || "60").split(",").map(Number);
    for (const f of frames) {
      const opts = world.update(f, cam);
      post.render(renderer, world.scene, cam, opts);
      renderer.getContext().finish();
      const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), "image/png"));
      await fetch(`/still/${f}`, { method: "POST", body: blob });
    }
    await fetch("/done", { method: "POST", body: JSON.stringify({ ok: true, count: frames.length }) });
  } else {
    const a = Number(params.get("a") || "0");
    const b = Number(params.get("b") || "23");
    let pendingUpload: Promise<Response> | null = null;
    for (let f = a; f <= b; f++) {
      const opts = world.update(f, cam);
      post.render(renderer, world.scene, cam, opts);
      renderer.getContext().finish();
      const blob = await new Promise<Blob>((res) => canvas.toBlob((bl) => res(bl!), "image/jpeg", 0.94));
      if (pendingUpload) await pendingUpload;
      pendingUpload = fetch(`/frame/${f}`, { method: "POST", body: blob });
    }
    if (pendingUpload) await pendingUpload;
    await fetch("/done", { method: "POST", body: JSON.stringify({ ok: true, a, b }) });
  }
}

run().catch(async (err) => {
  console.error(err);
  await fetch("/error", { method: "POST", body: String(err?.stack || err) });
});
