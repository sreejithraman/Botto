import type { Space } from "@botto/core/contract";
import { displayTitle, needsYou } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { Button, ContextMenu, Host, RNHostView } from "@expo/ui/swift-ui";
import { SymbolView } from "expo-symbols";
import type { ReactElement, ReactNode } from "react";
import { Image, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { textStyle } from "../design/fonts";
import { useTone } from "./ShellControls";
import { SpaceIcon } from "./SpaceIcon";
import type { SpaceMenuAction } from "./spaceActions";

export interface RowAction {
  name: string;
  label: string;
  perform: () => void;
}

export function SpaceRow({ item, selected, bare, onPress, actions = [], menuActions = [], trailing, face }: {
  item: Space;
  selected?: boolean;
  /** Drawn without its icon or selection: the iPad's rail carries those while it morphs into the sidebar. */
  bare?: boolean;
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
      <View style={bare && styles.hidden}>
        {item.isMain ? (
          face ? <Image accessible={false} source={face} style={styles.tile} /> :
            <SymbolView accessible={false} name="face.smiling.fill" size={26} tintColor={color.action[tone]} />
        ) : <SpaceIcon space={item} size={28} />}
      </View>
      <Text numberOfLines={1} style={[item.isMain ? styles.headline : styles.callout, styles.title, { color: color.ink[tone] }]}>
        {title}
      </Text>
      {status && <Text numberOfLines={1} style={[styles.caption, { color: secondaryStatus ? color.inkSecondary[tone] : color.action[tone] }]}>{status}</Text>}
      {unread && <View style={[styles.dot, { backgroundColor: color.action[tone] }]} />}
    </Pressable>
  );
  return (
    <View style={[styles.row, selected && !bare && { backgroundColor: color.selection[tone] }]}>
      <SpaceMenu actions={menuActions} style={styles.menu}>{row}</SpaceMenu>
      {trailing}
    </View>
  );
}

/** A Space's long-press menu: W96's actions, wherever the Space shows. */
export function SpaceMenu({ actions, style, children }: {
  actions: readonly SpaceMenuAction[];
  style?: StyleProp<ViewStyle>;
  children: ReactElement;
}) {
  if (!actions.length) return children;
  return (
    <Host style={style} ignoreSafeArea="all">
      <ContextMenu>
        <ContextMenu.Trigger><RNHostView>{children}</RNHostView></ContextMenu.Trigger>
        <ContextMenu.Items>
          {actions.map(({ name, label, icon, perform }) => (
            <Button key={name} label={label} systemImage={icon} onPress={perform} />
          ))}
        </ContextMenu.Items>
      </ContextMenu>
    </Host>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 14 },
  menu: { flex: 1, alignSelf: "stretch" },
  item: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10 },
  title: { flex: 1 },
  tile: { width: 28, height: 28 },
  hidden: { opacity: 0 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  headline: textStyle("headline"),
  callout: textStyle("callout"),
  caption: { ...textStyle("caption"), maxWidth: "40%" },
});
