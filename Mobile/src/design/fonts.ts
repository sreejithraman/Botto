import { type, typeface, type TypeName } from "@botto/core/tokens";
import type { TextStyle } from "react-native";

export function textStyle(name: TypeName): TextStyle {
  const token = type[name];
  const { family, size, weight } = token;
  return {
    fontFamily: family === "mono"
      ? "Menlo"
      : `${typeface[family].family.replace(" ", "")}-${weight}`,
    fontSize: size,
  };
}
