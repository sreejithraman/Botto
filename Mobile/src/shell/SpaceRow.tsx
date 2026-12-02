import type { Space } from "@botto/core/contract";
import { derivedTileColor, displayTitle, needsYou, sanitizeSpaceIconSVG } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { Button, ContextMenu, Host, RNHostView } from "@expo/ui/swift-ui";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { useTone } from "./ShellControls";
import { spaceLetter } from "./shellIcons";
import type { SpaceMenuAction } from "./spaceActions";

export interface RowAction {
  name: string;
  label: string;
  perform: () => void;
}

export function SpaceRow({ item, selected, onPress, actions = [], menuActions = [], trailing, face }: {
  item: Space;
  selected?: boolean;
  onPress: () => void;
  actions?: readonly RowAction[];
  menuActions?: readonly SpaceMenuAction[];
  trailing?: ReactNode;
  face?: ReturnType<typeof import("./shellIcons").useStillFace>;
}) {
  const tone = useTone();
  const title = displayTitle(item);
  const status = item.isArchived ? "Archived" : needsYou(item) ? "Needs you" : item.status === "working" ? "Working" : item.isMain ? "Main Space" : undefined;
  const secondaryStatus = item.isArchived || (item.isMain && item.status === "idle");
  const available = [...menuActions, ...actions];
  const unread = item.isUnread && !item.isArchived;
  const row = (
    <Pressable
      style={styles.item}
      accessibilityRole="button"
      accessibilityLabel={[title, status, unread ? "Unread" : undefined].filter(Boolean).join(", ")}
      accessibilityState={{ selected }}
      accessibilityActions={available.map(({ name, label }) => ({ name, label }))}
      onAccessibilityAction={({ nativeEvent }) => available.find(({ name }) => name === nativeEvent.actionName)?.perform()}
      onPress={onPress}
      testID={`space-row-${item.id}`}
    >
      {item.isMain ? (
        face ? <Image accessible={false} source={face} style={styles.tile} /> :
          <SymbolView accessible={false} name="face.smiling.fill" size={26} tintColor={color.action[tone]} />
      ) : <SpaceTile item={item} />}
      <Text numberOfLines={1} style={[item.isMain ? styles.headline : styles.callout, styles.title, { color: color.ink[tone] }]}>
        {title}
      </Text>
      {status && <Text numberOfLines={1} style={[styles.caption, { color: secondaryStatus ? color.inkSecondary[tone] : color.action[tone] }]}>{status}</Text>}
      {unread && <View style={[styles.dot, { backgroundColor: color.action[tone] }]} />}
    </Pressable>
  );
  return (
    <View style={[styles.row, selected && { backgroundColor: color.selection[tone] }]}>
      {menuActions.length ? (
        <Host style={styles.menu} ignoreSafeArea="all">
          <ContextMenu>
            <ContextMenu.Trigger><RNHostView>{row}</RNHostView></ContextMenu.Trigger>
            <ContextMenu.Items>
              {menuActions.map(({ name, label, icon, perform }) => (
                <Button key={name} label={label} systemImage={icon} onPress={perform} />
              ))}
            </ContextMenu.Items>
          </ContextMenu>
        </Host>
      ) : row}
      {trailing}
    </View>
  );
}

function SpaceTile({ item }: { item: Space }) {
  const svg = sanitizeSpaceIconSVG(item.icon?.svg);
  const fill = item.icon?.color ?? derivedTileColor(item.id).hex;
  return (
    <View accessible={false} style={[styles.tile, { backgroundColor: fill }]}>
      {svg ? <SvgXml xml={svg} color="white" width={19} height={19} /> :
        <Text allowFontScaling={false} style={styles.letter}>{spaceLetter(item)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 14 },
  menu: { flex: 1, alignSelf: "stretch" },
  item: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10 },
  title: { flex: 1 },
  tile: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  dot: { width: 7, height: 7, borderRadius: 4 },
  headline: textStyle("headline"),
  callout: textStyle("callout"),
  caption: { ...textStyle("caption"), maxWidth: "40%" },
  letter: { ...textStyle("headline"), color: "#FFFFFF" },
});
