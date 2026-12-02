import { displayTitle } from "@botto/core/domain";
import { color } from "@botto/core/tokens";
import { usePathname, useRouter } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { useShell } from "../../src/shell/Shell";
import { useTone } from "../../src/shell/ShellControls";
import { pinImagesFor, useStillFace } from "../../src/shell/shellIcons";

export default function SpaceTabsLayout() {
  const shell = useShell();
  const { scale } = useWindowDimensions();
  const tone = useTone();
  const face = useStillFace(shell.workspace.bot?.look);
  const router = useRouter();
  const path = usePathname();
  const target = `/${shell.activeTab}` as const;
  const onTabRoute = shell.tabs.slots.some(({ name }) => path === `/${name}`);
  useEffect(() => {
    if (shell.ready && onTabRoute && target !== path) router.navigate(target);
  }, [onTabRoute, path, router, shell.ready, target]);

  return (
    <NativeTabs
      tintColor={color.action[tone]}
      labelStyle={{ default: { color: color.ink[tone] }, selected: { color: color.action[tone] } }}
      backgroundColor={color.paper[tone]}
      sidebarAdaptable={false}
      disableTransparentOnScrollEdge
      screenListeners={({ route }) => ({
        tabPress: () => {
          const slot = shell.tabs.slots.find(({ name }) => name === route.name);
          if (slot) shell.selectTab(slot.name);
        },
      })}
    >
      {shell.tabs.slots.map(({ name, label, badge, hidden, space }) => {
        const pin = name !== "main" && space ? pinImagesFor(space, scale) : undefined;
        return (
          <NativeTabs.Trigger
            key={name}
            name={name}
            hidden={hidden}
            testID={`space-tab-${name}`}
            accessibilityLabel={name === "main" || !space ? label : displayTitle(space)}
            disableAutomaticContentInsets
            disableScrollToTop
          >
            <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
            {name === "main" ? (
              face ? <NativeTabs.Trigger.Icon src={face} renderingMode="original" /> :
                <NativeTabs.Trigger.Icon sf="face.smiling.fill" />
            ) : pin ? (
              <NativeTabs.Trigger.Icon src={pin} renderingMode="template" />
            ) : (
              <NativeTabs.Trigger.Icon sf={name === "more" ? "ellipsis" : "circle"} renderingMode="template" />
            )}
            {badge > 0 && <NativeTabs.Trigger.Badge>{String(badge)}</NativeTabs.Trigger.Badge>}
          </NativeTabs.Trigger>
        );
      })}
    </NativeTabs>
  );
}
