import { NativeTabs } from "expo-router/native-tabs";
import { useState } from "react";
import { pinSlotNames } from "../../src/shell/spaceTabs";
import { SpikeContext } from "../../src/shell/TabSpike";

export default function TabSpikeLayout() {
  const [pinCount, setPinCount] = useState(1);
  const [draft, setDraft] = useState("");
  const more = pinCount > pinSlotNames.length;
  const visible = more ? pinSlotNames.length - 1 : pinCount;
  return (
    <SpikeContext value={{ setPinCount, draft, setDraft }}>
      <NativeTabs sidebarAdaptable={false} disableTransparentOnScrollEdge>
        <NativeTabs.Trigger name="index" testID="spike-main">
          <NativeTabs.Trigger.Label>Main</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="house" />
        </NativeTabs.Trigger>
        {pinSlotNames.map((name, index) => (
          <NativeTabs.Trigger key={name} name={name} hidden={index >= visible} testID={`spike-${name}`}>
            <NativeTabs.Trigger.Label>{`Pin ${index + 1}`}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon sf="pin" />
          </NativeTabs.Trigger>
        ))}
        <NativeTabs.Trigger name="more" hidden={!more} testID="spike-more">
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="ellipsis" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </SpikeContext>
  );
}
