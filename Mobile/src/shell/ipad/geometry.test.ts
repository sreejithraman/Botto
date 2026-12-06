import { clamp, heldWhole, ipad, lerp, placement, railFade, railFrame, railIcon, rowIcon, sideFrame, surfaceFrame, toggleFrame, travellers } from "./geometry";

const landscape = { width: 1180, height: 820, top: 24 };
const portrait = { width: 820, height: 1180, top: 24 };

test("pushes from 1000 pt wide, floats over the content below that, and closes on pick in portrait", () => {
  expect(placement({ width: 1000, height: 700 })).toEqual({ pushes: true, closesOnPick: false });
  expect(placement({ width: 999, height: 700 })).toEqual({ pushes: false, closesOnPick: true });
  // iPad Pro 13 in portrait is wide enough to push, and still closes on pick.
  expect(placement({ width: 1032, height: 1376 })).toEqual({ pushes: true, closesOnPick: true });
});

test("keeps the sidebar and rail 12 pt in from the left, top (below the status bar) and bottom", () => {
  expect(sideFrame(landscape)).toEqual({ x: 12, y: 36, width: 320, height: 820 - 36 - 12 });
  const rail = railFrame(5, landscape);
  expect(rail.x).toBe(12);
  expect(rail.width).toBe(64);
  // Centred in the space below the status bar.
  const side = sideFrame(landscape);
  expect(Math.abs(rail.y - side.y - (side.y + side.height - rail.y - rail.height))).toBeLessThanOrEqual(1);
});

test("caps a tall rail at the sidebar's height so its pins scroll", () => {
  const side = sideFrame(landscape);
  expect(railFrame(40, landscape)).toMatchObject({ y: side.y, height: side.height });
});

test("draws touch targets of at least 44 pt", () => {
  expect(Math.min(ipad.item, ipad.toggle, ipad.toggleWidth, ipad.row)).toBeGreaterThanOrEqual(44);
});

test("keeps one radius and grows the surface from the rail to the panel", () => {
  const rail = railFrame(3, portrait);
  const side = sideFrame(portrait);
  expect(surfaceFrame(rail, side, 0)).toEqual(rail);
  expect(surfaceFrame(rail, side, 1)).toEqual(side);
  expect(surfaceFrame(rail, side, 0.5).width).toBe((64 + 320) / 2);
  expect(ipad.radius).toBe(32);
});

test("shows the sidebar's backgrounds only once the surface holds them whole", () => {
  const rail = railFrame(3, landscape);
  const side = sideFrame(landscape);
  expect(heldWhole(rail, side, 0)).toBe(0);
  expect(heldWhole(rail, side, 0.9)).toBe(0);
  expect(heldWhole(rail, side, 1)).toBe(1);
  // Inside the last 10 pt it arrives gradually.
  const p = 1 - 5 / (side.width - rail.width);
  expect(heldWhole(rail, side, p)).toBeGreaterThan(0);
  expect(heldWhole(rail, side, p)).toBeLessThan(1);
});

test("moves the sidebar button from the rail's top to the end of the open sidebar's top bar", () => {
  const rail = railFrame(2, landscape);
  const side = sideFrame(landscape);
  expect(toggleFrame(rail, side, 0)).toMatchObject({ x: 18, y: rail.y + ipad.gap });
  const open = toggleFrame(rail, side, 1);
  expect(open.x + open.width).toBe(side.x + side.width - ipad.rowInset);
  expect(open.y).toBeGreaterThanOrEqual(side.y);
});

test("glides only the pins whose rail icon and Pinned row both show", () => {
  const rail = railFrame(3, landscape);
  const side = sideFrame(landscape);
  const rows = { viewport: { x: side.x, y: side.y + 58, width: side.width, height: side.height - 58 - 64 }, firstRow: side.y + 90, rowHeight: 48 };
  const paths = travellers(rail, side, rows, 3);
  expect(paths.every(Boolean)).toBe(true);
  expect(paths[1]).toEqual({ from: railIcon(rail, 1), to: rowIcon(side, rows, 1) });
  expect(paths[0]!.from.width).toBe(36);
  expect(paths[0]!.to.width).toBe(28);

  // Scrolled out of the sidebar's list, a pin fades with the rest instead.
  const scrolled = travellers(rail, side, { ...rows, firstRow: side.y - 200 }, 3);
  expect(scrolled).toEqual([null, null, null]);
});

test("fades a low pin on a tall rail whose path would leave the sidebar's list", () => {
  const rail = railFrame(12, landscape);
  const side = sideFrame(landscape);
  const rows = { viewport: { x: side.x, y: side.y + 58, width: side.width, height: 560 }, firstRow: side.y + 90, rowHeight: 48 };
  const paths = travellers(rail, side, rows, 12);
  const bottom = rows.viewport.y + rows.viewport.height;
  paths.forEach((path, index) => {
    const from = railIcon(rail, index);
    if (from.y + from.height > bottom) expect(path).toBeNull();
  });
  expect(paths.some((path) => path === null)).toBe(true);
  expect(paths[0]).not.toBeNull();
});

test("compiles every helper the morph's animated styles call as a worklet", () => {
  // Jest's Reanimated stub runs animated styles on the JS thread; on device a plain function here throws on mount.
  for (const helper of [surfaceFrame, heldWhole, toggleFrame, railFade, lerp, clamp]) {
    expect(helper).toHaveProperty("__workletHash");
  }
});
