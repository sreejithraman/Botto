import type { BotLook, Space } from "@botto/core/contract";
import { color } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { Image } from "react-native";
import { useTone } from "../ShellControls";
import { SpaceIcon } from "../SpaceIcon";
import { useStillFace } from "../shellIcons";

/**
 * A pin as the rail draws it: the bot's still face for Main, the Space's icon for the rest. The open Space's
 * drawing is filled in the rail, as on Desktop; sidebar rows draw it outlined.
 */
export function PinIcon({ item, look, size, selected, still }: {
  item: Space;
  look?: BotLook;
  size: number;
  selected?: boolean;
  /** Without the drawing shimmer: for a copy laid over another that already shimmers. */
  still?: boolean;
}) {
  return item.isMain ? <MainFace look={look} size={size} /> :
    <SpaceIcon space={item} size={size} selected={selected} drawing={still ? false : undefined} />;
}

function MainFace({ look, size }: { look?: BotLook; size: number }) {
  const tone = useTone();
  const face = useStillFace(look, size);
  return face ? <Image accessible={false} source={face} style={{ width: size, height: size }} /> :
    <SymbolView accessible={false} name="face.smiling.fill" size={size} tintColor={color.action[tone]} />;
}
