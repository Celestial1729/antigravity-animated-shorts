// "Guardian of the Moonlit Bridge" — 12-second (360-frame, 1080x1920, 30 fps) 2D-in-3D vertical test short.
// Reuses the exact post-processing composer chain from templates/bridge/Bridge.tsx:
//   InkPass (world ink lines, own pass) -> LensBlur.pre + LensBlur.main (thin-lens DOF) ->
//   [BloomEffect (emissive > 1.0) + ToneMappingMode.NEUTRAL + GradeEffect(GRADES.moon)] (MSAA 4).
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill, getInputProps, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { MonkWorld } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { TOTAL, SHOTS, shotAt, dofAt } from "./story";

export const MONK_FRAMES = TOTAL;

type PostOpts = { dpr?: number; msaa?: number; fastDof?: boolean };
const postOpts = (): PostOpts => (getInputProps() as { post?: PostOpts }).post ?? {};

const makeBloom = (fast: boolean) => {
  const b = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    intensity: 0.55,
    luminanceThreshold: 1.0,
    luminanceSmoothing: 0.22,
    mipmapBlur: true,
    levels: fast ? 5 : 6,
    radius: 0.62,
  });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  const targetH = fast ? 960 : 1920;
  mip.setSize = (w: number, h: number) => setSize(Math.round((targetH * w) / Math.max(h, 1)), targetH);
  return b;
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const Inner: React.FC = () => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const opts = useMemo(postOpts, []);
  const world = useMemo(() => new MonkWorld(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera, {
      color: "#030303",
      widthNear: 4.4,
      widthFar: 2.7,
      distNear: 5.5,
      distFar: 85,
      creaseScale: 0.78,
      depthLo: 0.012,
      depthHi: 0.032,
      angleLo: 36,
      angleHi: 52,
      farOpacity: 0.92,
      fadeNear: 130,
      fadeFar: 320,
    }),
    lens: new LensBlur({ maxCoC: 22, nearScale: 1.15, fast: !!opts.fastDof }),
    bloom: makeBloom(!!opts.fastDof),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.moon, GRADE_STRENGTH.moon),
  }), [camera, scene, opts.fastDof]);
  useEffect(() => () => { fx.ink.dispose?.(); fx.lens.dispose?.(); }, [fx]);

  const msaa = opts.msaa ?? 4;
  const post = useMemo(() => (
    <EffectComposer multisampling={msaa}>
      <primitive object={fx.ink} dispose={null} />
      <primitive object={fx.lens.pre} dispose={null} />
      <primitive object={fx.lens.main} dispose={null} />
      <primitive object={fx.bloom} dispose={null} />
      <primitive object={fx.tone} dispose={null} />
      <primitive object={fx.grade} dispose={null} />
    </EffectComposer>
  ), [fx, msaa]);

  const shot = shotAt(f);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(shot.id, f, cam, scene));
  noInkFallback(world.root);

  const d = dofAt(f);
  cam.getWorldDirection(fwd);
  if (d.focus) fpt.set(...d.focus(f)); else fpt.copy(target);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = d.cInf;
  gradeFor(fx.grade, SHOTS[shot.id - 1].light);

  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

export const MonkShort: React.FC = () => {
  const { width, height } = useVideoConfig();
  const dpr = postOpts().dpr ?? 1;
  return (
    <AbsoluteFill style={{ background: "#142248" }}>
      <ThreeCanvas
        width={width}
        height={height}
        dpr={dpr}
        shadows
        gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
        camera={{ fov: 40, near: 0.2, far: 1200 }}
      >
        <Inner />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
