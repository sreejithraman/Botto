import type { BotLook } from "@botto/core/contract";
import { color } from "@botto/core/tokens";
import { avatarFrame, type Matrix } from "open-bot-avatar";
import { useId, useMemo } from "react";
import { StyleSheet } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Path, Pattern, Rect } from "react-native-svg";
import { avatarFinish, drawnLook } from "./look";

const indigo = "#6366f1";

type Box = { x: number; y: number; w: number; h: number };

function verticalBounds(box: Box, [a, b, c, d, x, y]: Matrix, [, rb, , rd, , ry]: Matrix) {
  const ys = [box.x, box.x + box.w].flatMap((u) => [box.y, box.y + box.h].map((v) =>
    rb * (a * u + c * v + x) + rd * (b * u + d * v + y) + ry));
  return { top: Math.min(...ys), bottom: Math.max(...ys) };
}

function fitAttire(look: BotLook, size: number) {
  const drawn = drawnLook(look);
  const finish = avatarFinish("flat", drawn.color, size);
  const frame = avatarFrame(drawn.definition, { depth: finish.depth, time: 0, reducedMotion: true });
  const paths = new Map(frame.paths.map((path) => [path.id, path]));
  // The renderer supplies the silhouette and eye positions in its resting pose.
  const slices = frame.shapes.flatMap((layer) => layer.kind === "slice"
    ? [{ ...paths.get(layer.path)!, transform: layer.matrix }]
    : []);
  const body = slices.map(({ box, transform }) => verticalBounds(box, transform, frame.root));
  const eyes = frame.shapes.flatMap((layer) => {
    if (layer.kind !== "eye" || layer.mark.shape !== "pill") return [];
    const { x, y, width, height } = layer.mark;
    return [verticalBounds({ x, y, w: width, h: height }, layer.matrix, frame.root)];
  });
  const bodyTop = Math.min(...body.map(({ top }) => top));
  const bodyBottom = Math.max(...body.map(({ bottom }) => bottom));
  const eyeTop = eyes.length ? Math.min(...eyes.map(({ top }) => top)) : drawn.definition.eyes.y - 6;
  const eyeBottom = eyes.length ? Math.max(...eyes.map(({ bottom }) => bottom)) : drawn.definition.eyes.y + 6;
  const coatTop = Math.min(eyeBottom + 5, bodyBottom - 16);
  const hemTop = coatTop + (bodyBottom - coatTop) * 0.55;
  const band = Math.max(bodyTop + 4, eyeTop - 17);
  return { slices, root: frame.root, coatTop, hemTop, band, bodyColor: finish.body };
}

function matrix(value: Matrix) {
  return `matrix(${value.join(" ")})`;
}

function braid(band: number, strand: number, crossings = false) {
  return Array.from({ length: 11 }, (_, segment) => {
    if (crossings && segment % 2 !== strand) return "";
    const point = (t: number) => {
      const x = 1 + (segment + t) * 9;
      const sign = (segment + strand) % 2 === 0 ? -1 : 1;
      const arch = (x - 50) / 42;
      const ease = 3 * t * t - 2 * t * t * t;
      return {
        x, y: band + 3 + 2.7 * arch * arch + sign * 1.65 * (1 - 2 * ease),
        slope: 5.4 * (x - 50) / (42 * 42) + sign * 1.65 * (-12 * t + 12 * t * t) / 9,
      };
    };
    const start = point(crossings ? 0.19 : 0);
    const end = point(crossings ? 0.81 : 1);
    const dx = (end.x - start.x) / 3;
    return `M${start.x} ${start.y} C${start.x + dx} ${start.y + dx * start.slope} ${end.x - dx} ${end.y - dx * end.slope} ${end.x} ${end.y}`;
  }).join(" ");
}

export function FestivalAttire({ look, size, dressed, back = false }: {
  look: BotLook;
  size: number;
  dressed: boolean;
  back?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { slices, root, coatTop, hemTop, band, bodyColor } = useMemo(() => fitAttire(look, size), [look, size]);
  const lapel = coatTop + 9;
  const coat = back ? `M0 ${coatTop} H100 V100 H0 Z`
    : `M0 ${coatTop} H34 L42 ${lapel} V100 H0 Z M100 ${coatTop} H66 L58 ${lapel} V100 H100 Z`;
  const lapels = `M34 ${coatTop} L42 ${lapel} V100 M66 ${coatTop} L58 ${lapel} V100`;
  const cords = ["#fff", indigo].map((fill, strand) => ({
    fill, full: braid(band, strand), crossings: braid(band, strand, true),
  }));

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" pointerEvents="none" style={StyleSheet.absoluteFill}
      testID={dressed && !back ? "festival-attire" : undefined}>
      <Defs>
        <ClipPath id={`${id}face`}>
          <G transform={matrix(root)}>
            {slices.map(({ id: slice, d, evenOdd, transform }, index) => (
              <Path key={`${slice}-${index}`} d={d} transform={matrix(transform)} clipRule={evenOdd ? "evenodd" : "nonzero"} />
            ))}
          </G>
        </ClipPath>
        <ClipPath id={`${id}coat`}><Path d={coat} /></ClipPath>
        <Pattern id={`${id}checks`} width={14} height={14} patternUnits="userSpaceOnUse">
          <Rect width={7} height={7} fill="#fff" />
          <Rect x={7} y={7} width={7} height={7} fill="#fff" />
        </Pattern>
        <Pattern id={`${id}crests`} width={22} height={20} patternUnits="userSpaceOnUse">
          <Circle cx={11} cy={10} r={4.7} fill="none" stroke="#fff" strokeWidth={1.4} />
          <Circle cx={11} cy={8.2} r={1} fill="#fff" />
          <Circle cx={9.4} cy={11.2} r={1} fill="#fff" />
          <Circle cx={12.6} cy={11.2} r={1} fill="#fff" />
        </Pattern>
      </Defs>
      <G clipPath={`url(#${id}face)`}>
        {back && <Rect width={100} height={100} fill={bodyColor} />}
        {dressed && <>
          <G clipPath={`url(#${id}coat)`}>
            <Path d={coat} fill={indigo} />
            <Rect y={coatTop} width={100} height={hemTop - coatTop} fill={`url(#${id}crests)`} />
            <Rect y={hemTop} width={100} height={100 - hemTop} fill={`url(#${id}checks)`} />
          </G>
          {!back && <Path d={lapels} fill="none" stroke={color.surface.dark} strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />}
          {cords.map(({ fill, full }) => <G key={fill} fill="none" strokeLinecap="round">
            <Path d={full} stroke={color.surface.dark} strokeOpacity={0.4} strokeWidth={4.5} />
            <Path d={full} stroke={fill} strokeWidth={3.7} />
          </G>)}
          {cords.map(({ fill, crossings }) => <G key={fill} fill="none" strokeLinecap="round">
            <Path d={crossings} stroke={color.surface.dark} strokeOpacity={0.23} strokeWidth={4.3} />
            <Path d={crossings} stroke={fill} strokeWidth={3.7} />
            <Path d={crossings} transform="translate(0 -0.65)" stroke="#fff" strokeOpacity={0.28} strokeWidth={0.55} />
          </G>)}
        </>}
      </G>
    </Svg>
  );
}
