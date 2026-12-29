/**
 * Unified Lighting Moods, Procedural Sky IBL, Color Grade & HDR Bloom Facade
 * (`templates/shared/lighting/postAndMoods.ts`)
 * --------------------------------------------------------------------------
 * Single convenience entry re-exporting all bright split-toned `MOOD_PRESETS`,
 * procedural `PMREMGenerator` sky-dome IBL (`createProceduralSkyEnvMap`),
 * `makeHotEmitterMaterial`, rich orange-gold fire shader (`createFireVFXShaderMaterial`),
 * and the locked post-processing stack (`createLockedPostStack`, `VividColorGradeEffect`,
 * `createSelectiveBloom`, `createVanillaUnrealBloomConfig`) in one import.
 */
export * from "./moods";
export * from "../post/pipeline";
