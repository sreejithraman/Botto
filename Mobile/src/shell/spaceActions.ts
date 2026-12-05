import { BottoServiceError, type Space } from "@botto/core/contract";
import { displayTitle, untitledWireTitle } from "@botto/core/domain";
import type { ButtonProps } from "@expo/ui/swift-ui";
import { useLayoutEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useShell } from "./Shell";
import type { RowAction } from "./SpaceRow";

export interface SpaceMenuAction extends RowAction {
  readonly icon: NonNullable<ButtonProps["systemImage"]>;
}

/**
 * `onChangeIcon` adds Change icon to the menu. `onFailure` hears every failed change, including a repeat of the
 * same message.
 */
export function useSpaceActions(enabled: boolean, { onChangeIcon, onFailure }: {
  onChangeIcon?: (id: string) => void;
  onFailure?: (message: string) => void;
} = {}) {
  const { service, workspaceScope } = useShell();
  const active = useRef<object | undefined>(undefined);
  const changing = useRef(new Set<string>());
  const [error, setError] = useState<string>();

  useLayoutEffect(() => {
    setError(undefined);
    active.current = enabled ? {} : undefined;
    return () => { active.current = undefined; };
  }, [enabled, service, workspaceScope]);

  async function change(id: string, run: () => Promise<unknown>, failureLabel: string) {
    const scope = active.current;
    if (!scope || changing.current.has(id)) return;
    changing.current.add(id);
    setError(undefined);
    try {
      await run();
    } catch (failure) {
      if (active.current === scope) {
        const message = failure instanceof BottoServiceError ? failure.message : failureLabel;
        setError(message);
        onFailure?.(message);
      }
    } finally {
      changing.current.delete(id);
    }
  }

  function rename(item: Space) {
    const scope = active.current;
    if (!scope || changing.current.has(item.id)) return;
    const current = item.title === untitledWireTitle ? "" : displayTitle(item);
    Alert.prompt("Rename Space", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Rename", onPress: (value) => {
        const title = value?.trim();
        if (active.current !== scope || !title || title === current) return;
        void change(item.id, () => service.renameSpace(item.id, title), "Couldn’t rename this Space.");
      } },
    ], "plain-text", current);
  }

  function actionsFor(item: Space): SpaceMenuAction[] {
    const actions: SpaceMenuAction[] = [];
    if (!item.isArchived) {
      if (item.isUnread) {
        actions.push({
          name: "read", label: "Mark as read", icon: "checkmark.circle",
          perform: () => void change(item.id, () => service.markSpaceRead(item.id), "Couldn’t mark this Space as read."),
        });
      }
      if (!item.isMain) {
        actions.push({
          name: item.isPinned ? "unpin" : "pin",
          label: item.isPinned ? "Unpin" : "Pin",
          icon: item.isPinned ? "pin.slash" : "pin",
          perform: () => void change(item.id, () => service.setSpacePinned(item.id, !item.isPinned), "Couldn’t update this pin."),
        });
        if (onChangeIcon) actions.push({
          name: "changeIcon", label: "Change icon…", icon: "square.on.square",
          perform: () => { if (active.current) onChangeIcon(item.id); },
        });
      }
      actions.push({ name: "rename", label: "Rename", icon: "pencil", perform: () => rename(item) });
    }
    if (!item.isMain) {
      actions.push({
        name: item.isArchived ? "unarchive" : "archive",
        label: item.isArchived ? "Unarchive" : "Archive",
        icon: item.isArchived ? "tray.and.arrow.up" : "archivebox",
        perform: () => void change(item.id, () => service.setSpaceArchived(item.id, !item.isArchived), "Couldn’t update the archive."),
      });
    }
    return actions;
  }

  return { actionsFor, error };
}
