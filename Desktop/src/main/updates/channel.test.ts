import { expect, it, vi } from "vitest";

import { checkForUpdates } from "./check.ts";

it("selects stable or beta metadata and never offers an older build", async () => {
  const updater = {
    channel: "" as string | null,
    allowPrerelease: false,
    allowDowngrade: true,
    checkForUpdates: vi.fn(async () => null),
  };

  await checkForUpdates(updater, "beta");
  expect(updater).toMatchObject({ channel: "beta", allowPrerelease: true, allowDowngrade: false });
  await checkForUpdates(updater, "stable");
  expect(updater).toMatchObject({ channel: "latest", allowPrerelease: false, allowDowngrade: false });
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
});
