// "The Bridge That Fell for a Song": our original 67 s short in the flat-characters-in-a-3D-toon-world style.
// One three.js world (world.ts) posed per frame from the story timeline (story.ts). Post chain (look-match pass):
//   InkPass (world ink lines, own pass) -> lens blur pre + main (thin-lens DOF per shot from dofAt) ->
//   [bloom (emissive only) + NEUTRAL tone mapping + colour grade] (one merged EffectPass), MSAA 4.
// Ink runs before the DOF so lines blur with what they belong to; bloom after the DOF so glows defocus with their
// source; the grade is display-referred, so it comes after tone mapping. Every pixel-sized parameter is specified at
// 1080x1920 and scaled with the output size, so stills at --scale 0.5 and the 1440x2560 final match.
// Place changes crossfade by stacking a second canvas for the fade frames; the hook ends on a 4-frame white flash.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, getInputProps, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { World, loadKit } from "./world";
import { Kit } from "./build";
import { TOTAL, FLASH_AT, SHOTS, layersAt, dofAt } from "./story";
import { createLockedPostStack } from "../shared/post/pipeline";
import { CaptionsOverlay, DocumentaryTitleCard } from "../shared/ui/CaptionsOverlay";
import type { WordTiming } from "../shared/audio/voicePacing";

export const BRIDGE_FRAMES = TOTAL;

/** A/B switches for test stills only (Remotion inputProps `{ post: { ink: false, smaa: true, tone: "agx", ... } }`);
 *  everything core is on by default, including subtle anti-banding grain (`~0.007` so 8-bit sky/fog gradients never band). */
type PostToggles = {
  ink: boolean;
  lens: boolean;
  pre: boolean;
  bloom: boolean;
  vignette: boolean;
  grain: boolean;
  grade: boolean;
  smaa: boolean;
  tone: "agx" | "aces_filmic";
};
const toggles = (): PostToggles => ({
  ink: true,
  lens: true,
  pre: true,
  bloom: true,
  vignette: true,
  grain: true,
  grade: true,
  smaa: false,
  tone: "agx",
  ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}),
});

const fpt = new THREE.Vector3();

const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("bridge kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

const Inner: React.FC<{ id: number; kit: Kit }> = ({ id, kit }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(kit), [kit]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(
    () =>
      createLockedPostStack(scene, camera as THREE.PerspectiveCamera, {
        mood: SHOTS[id - 1].light,
        toneMappingMode: on.tone,
        enableSMAA: on.smaa,
      }),
    [camera, scene, id, on.tone, on.smaa],
  );
  useEffect(() => () => fx.dispose(), [fx]);
  // Locked composer pass order:
  //   Scene -> Selective Ink -> Thin-Lens DOF -> HDR Bloom -> ToneMapping (AgX / ACES_FILMIC)
  //   -> Color Grade (VividColorGradeEffect + optional GradeEffect) -> Vignette -> Anti-Banding Grain -> [SMAA]
  const post = useMemo(() => {
    const passes: React.ReactElement[] = [];
    if (on.ink) passes.push(<primitive key="ink" object={fx.ink} dispose={null} />);
    if (on.lens && on.pre) passes.push(<primitive key="lens-pre" object={fx.lens.pre} dispose={null} />);
    if (on.lens) passes.push(<primitive key="lens-main" object={fx.lens.main} dispose={null} />);
    if (on.bloom) passes.push(<primitive key="bloom" object={fx.bloom} dispose={null} />);
    passes.push(<primitive key="tone" object={fx.tone} dispose={null} />);
    if (on.grade) passes.push(<primitive key="color-grade" object={fx.colorGrade} dispose={null} />);
    if (on.grade) passes.push(<primitive key="grade" object={fx.grade} dispose={null} />);
    if (on.vignette) passes.push(<primitive key="vignette" object={fx.vignette} dispose={null} />);
    if (on.grain) passes.push(<primitive key="grain" object={fx.grain} dispose={null} />);
    if (on.smaa && fx.smaa) passes.push(<primitive key="smaa" object={fx.smaa} dispose={null} />);
    return <EffectComposer multisampling={4}>{passes}</EffectComposer>;
  }, [fx, on]);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(id, f, cam, scene));
  fx.prepareFrame(f, world.root);
  // Thin-lens focus pinned dynamically along the view axis to the active subject every frame
  const d = dofAt(f);
  if (d.focus) fpt.set(...d.focus(f)); else fpt.copy(target);
  fx.pinFocusToSubject(cam, fpt, d.cInf);
  fx.applyMood(SHOTS[id - 1].light);
  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

/** test stills only: inputProps `{ post: { dpr: 0.5 } }` forces the WebGL buffer size (R3F clamps dpr to >= 1 by default) */
const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;
const ShotView: React.FC<{ id: number; kit: Kit; alpha: number }> = ({ id, kit, alpha }) => (
  <AbsoluteFill style={{ opacity: alpha }}>
    <ThreeCanvas width={1080} height={1920} {...(dprOverride() ? { dpr: dprOverride() } : {})} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.22 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} kit={kit} />
    </ThreeCanvas>
  </AbsoluteFill>
);

type BridgeOverlayProps = {
  captions?: WordTiming[];
  titleCards?: DocumentaryTitleCard[];
  fps?: number;
};

export const BridgeShort: React.FC = () => {
  const f = useCurrentFrame();
  const kit = useKit();
  const overlayProps = getInputProps() as BridgeOverlayProps;
  if (!kit) return null;
  const flash = f >= FLASH_AT && f < FLASH_AT + 4 ? [1, 0.75, 0.45, 0.2][f - FLASH_AT] : 0;
  const hasOverlay =
    (overlayProps.captions && overlayProps.captions.length > 0) ||
    (overlayProps.titleCards && overlayProps.titleCards.length > 0);
  return (
    <AbsoluteFill style={{ background: "#cfe3f2" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} kit={kit} alpha={l.alpha} />)}
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash }} />}
      {hasOverlay && (
        <CaptionsOverlay
          words={overlayProps.captions}
          titleCards={overlayProps.titleCards}
          fps={overlayProps.fps ?? 30}
        />
      )}
    </AbsoluteFill>
  );
};
