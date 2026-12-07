import type { Space } from "@botto/core/contract";
import { displayTitle, needsYou } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { Button, ContextMenu, Host, RNHostView } from "@expo/ui/swift-ui";
import { SymbolView } from "expo-symbols";
import type { ComponentType, PropsWithChildren, ReactElement, ReactNode } from "react";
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

export function SpaceRow({ item, selected, bare, onPress, actions = [], menuActions = [], trailing, face, Status = View, Title = View }: {
  item: Space;
  selected?: boolean;
  /** Drawn without its icon or selection: the iPad's rail carries those while it morphs into the sidebar. */
  bare?: boolean;
  onPress: () => void;
  actions?: readonly RowAction[];
  menuActions?: readonly SpaceMenuAction[];
  trailing?: ReactNode;
  face?: ReturnType<typeof import("./shellIcons").useStillFace>;
  /** Holds the status and unread dot. The iPad's sidebar fades them in once its surface holds them whole. */
  Status?: ComponentType<PropsWithChildren<{ style?: StyleProp<ViewStyle> }>>;
  /** Holds the name. The iPad's sidebar shows a gliding row's name once its surface holds it whole. */
  Title?: ComponentType<PropsWithChildren<{ style?: StyleProp<ViewStyle> }>>;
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
      <Title style={styles.titleBox}>
        <Text numberOfLines={1} style={[rowTitle, { color: color.ink[tone] }]}>{title}</Text>
      </Title>
      {(status || unread) && (
        <Status style={styles.status}>
          {status && <Text numberOfLines={1} style={[styles.caption, { color: secondaryStatus ? color.inkSecondary[tone] : color.action[tone] }]}>{status}</Text>}
          {unread && <View style={[styles.dot, { backgroundColor: color.action[tone] }]} />}
        </Status>
      )}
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

/** A row's name: Allo Text semibold at the 17 pt of system rows, as in W6 A·5 and W19's sidebar. */
export const rowTitle = { ...textStyle("footnote"), fontSize: 17 };

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 14 },
  menu: { flex: 1, alignSelf: "stretch" },
  item: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10 },
  titleBox: { flex: 1 },
  tile: { width: 28, height: 28 },
  hidden: { opacity: 0 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { maxWidth: "40%", flexDirection: "row", alignItems: "center", gap: 10 },
  caption: { ...textStyle("caption"), flexShrink: 1 },
});
