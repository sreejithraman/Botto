import { FakeBottoService } from "@botto/core/fake";
import { spaceTabs, tabForSpace } from "./spaceTabs";

test("keeps Main first and counts Spaces that need you on the tabs that can reach them", async () => {
  const service = new FakeBottoService();
  const readTabs = async () => {
    const { bot, spaces } = await service.snapshot();
    return spaceTabs(spaces, bot?.name);
  };

  const initial = await readTabs();
  expect(initial.slots.map(({ name, label, badge, hidden }) => [name, label, badge, hidden])).toEqual([
    ["main", "Pip", 1, false],
    ["pin-1", "Lisbon", 0, false],
    ["pin-2", "", 0, true],
    ["pin-3", "", 0, true],
    ["pin-4", "", 0, true],
    ["more", "More", 0, true],
  ]);

  await service.setSpacePinned("thread-garden", true, { before: "thread-lisbon" });
  const pinned = await readTabs();
  expect(pinned.slots[0]).toMatchObject({ badge: 0 });
  expect(pinned.slots[1]).toMatchObject({ label: "Garden", badge: 1 });
  expect(tabForSpace(pinned, "thread-garden")).toBe("pin-1");

  await service.setSpacePinned("thread-garden", false);
  expect(await readTabs()).toEqual(initial);
  expect(tabForSpace(initial, "thread-garden")).toBe("main");
});

test("replaces the fourth pin with More when more than five tabs would appear", async () => {
  const service = new FakeBottoService();
  const addPin = async (title: string) => {
    const space = await service.createSpace({ title });
    await service.setSpacePinned(space.id, true);
    return space.id;
  };
  const weekend = await addPin("Weekend research");
  await addPin("Weekend plan");
  const studio = await addPin("Studio plans");
  const fourPins = spaceTabs((await service.snapshot()).spaces, "Pip");
  expect(fourPins.slots.filter((slot) => !slot.hidden).map((slot) => slot.label))
    .toEqual(["Pip", "Lisbon", "Weekend r…", "Weekend p…", "Studio"]);

  await service.setSpacePinned("thread-garden", true);
  const overflow = spaceTabs((await service.snapshot()).spaces, "Pip");
  expect(overflow.slots.filter((slot) => !slot.hidden).map((slot) => slot.label))
    .toEqual(["Pip", "Lisbon", "Weekend r…", "Weekend p…", "More"]);
  expect(overflow.overflow.map((item) => item.id)).toEqual([studio, "thread-garden"]);
  expect(overflow.slots.at(-1)).toMatchObject({ badge: 1 });
  expect(tabForSpace(overflow, weekend)).toBe("pin-2");
  expect(tabForSpace(overflow, studio)).toBe("more");
});

test("keeps shortened labels apart and VoiceOver reading whole names", async () => {
  const service = new FakeBottoService();
  for (const title of ["Customer support", "Customer success", "Photography"]) {
    const space = await service.createSpace({ title });
    await service.setSpacePinned(space.id, true);
  }
  const tabs = spaceTabs((await service.snapshot()).spaces, "Professor Pipsqueak");
  expect(tabs.slots.filter((slot) => !slot.hidden).map(({ label, title }) => [label, title])).toEqual([
    ["Professor…", "Professor Pipsqueak"],
    ["Lisbon", "Lisbon trip"],
    ["Custo…port", "Customer support"],
    ["Custo…cess", "Customer success"],
    ["Photograp…", "Photography"],
  ]);
});

test("tells apart titles that differ inside a word and fits wide characters", async () => {
  const service = new FakeBottoService();
  for (const title of ["Photography", "Photographs", "週末の京都旅行の計画"]) {
    const space = await service.createSpace({ title });
    await service.setSpacePinned(space.id, true);
  }
  const tabs = spaceTabs((await service.snapshot()).spaces, "Pip");
  expect(tabs.slots.filter((slot) => !slot.hidden).map(({ label }) => label))
    .toEqual(["Pip", "Lisbon", "Photo…aphy", "Photo…aphs", "週末の京…"]);
});
