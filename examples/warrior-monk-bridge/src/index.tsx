import React from "react";
import { Composition, registerRoot } from "remotion";
import { MonkShort, MONK_FRAMES } from "./videos/monk/MonkShort";

const Root: React.FC = () => (
  <>
    <Composition id="MonkBridgeShort" component={MonkShort} durationInFrames={MONK_FRAMES} fps={30} width={1080} height={1920} />
    <Composition id="MonkBridge720" component={MonkShort} durationInFrames={MONK_FRAMES} fps={30} width={720} height={1280} />
    <Composition id="MonkBridgeDraft" component={MonkShort} durationInFrames={MONK_FRAMES} fps={30} width={540} height={960} />
  </>
);

registerRoot(Root);
