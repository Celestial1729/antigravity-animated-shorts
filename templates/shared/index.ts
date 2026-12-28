/**
 * Universal Shared Modules Barrel (`templates/shared/`)
 * -----------------------------------------------------
 * Every new Short built from this skill MUST import these universal modules
 * before writing scene code:
 *  - `materials/proceduralPBR`: Offline seamless CanvasTexture PBR presets, water, sky/celestial/clouds
 *  - `lighting/moods`: 5 universal moods (`daylight`, `overcast_coastal`, `golden_hour`, `sunset`, `night`), `FogExp2`, HDR-safe practical lights
 *  - `fx/particles`: Non-clipart soft noise puffs, additive contact glow, fine debris streaks, smooth shockwaves, un-outlined motes
 *  - `staging/grounding`: Single `getSurfaceY(x, z)` contract, slope-aligned feathered AO contact shadows, anti-tangent head checker
 *  - `staging/camera`: Editorial cut continuity validator, dynamic per-frame DOF focus pinning, decaying camera shake
 *  - `rig/characterRig`: Connected 2-bone limb IK, structured hand drawing, rig validation, continuous breathing/wind/blink/head-tilt, weightful impact choreography
 *  - `post/pipeline`: Locked composer pass order (`3D Scene -> Selective Ink -> Thin-Lens DOF -> Selective Bloom -> NEUTRAL Tone Map -> Grade/Vignette -> Subtle Anti-Banding Grain`)
 */
export * from "./materials/proceduralPBR";
export * from "./lighting/moods";
export * from "./fx/particles";
export * from "./staging/grounding";
export * from "./staging/camera";
export * from "./rig/characterRig";
export * from "./post/pipeline";
