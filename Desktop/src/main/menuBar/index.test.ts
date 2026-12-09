import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({}));

const { unseenStatusItem } = await import("./index.ts");

describe("the status item of a background launch", () => {
  it("never reaches the menu bar, and ends as a real one would", () => {
    const item = unseenStatusItem();
    expect(item.isDestroyed()).toBe(false);
    item.setImage({} as never);
    item.setToolTip("Botto");
    item.setContextMenu(null);
    item.destroy();
    expect(item.isDestroyed()).toBe(true);
  });
});
