import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({}));

const { currentPlatform } = await import("../platform/index.ts");
const { backgroundLaunchProblem, backgroundVariable, windowPresentation } = await import("./presentation.ts");

/** A window and the app that record what Botto asks of them. */
function world(state: { minimized?: boolean; visible?: boolean } = {}) {
  const calls: string[] = [];
  const window = {
    show: () => void calls.push("show"),
    focus: () => void calls.push("focus"),
    isMinimized: () => state.minimized ?? false,
    restore: () => void calls.push("restore"),
    isVisible: () => state.visible ?? true,
    showInactive: () => void calls.push("showInactive"),
    setOpacity: (opacity: number) => void calls.push(`setOpacity ${opacity}`),
    setIgnoreMouseEvents: (ignore: boolean) => void calls.push(`setIgnoreMouseEvents ${ignore}`),
  };
  const app = {
    focus: (options?: { steal: boolean }) => void calls.push(`app.focus steal=${options?.steal}`),
    setActivationPolicy: (policy: string) => void calls.push(`app.setActivationPolicy ${policy}`),
  };
  return { calls, window, app };
}

const background = { [backgroundVariable]: "1" };

describe("a normal launch", () => {
  for (const os of ["darwin", "linux"] as const) {
    it(`on ${os}, shows windows focused and brings Botto forward, as before`, () => {
      const { calls, window, app } = world({ minimized: true });
      const presented = windowPresentation({}, currentPlatform(os), app);
      expect(presented.background).toBe(false);
      presented.show(window);
      presented.bringForward(window);
      presented.bringAppForward();
      expect(calls).toEqual(["show", "restore", "focus", "app.focus steal=true"]);
    });
  }

  it("treats any value but 1 as a normal launch", () => {
    for (const value of ["0", "", "true"]) {
      const { calls, window, app } = world();
      windowPresentation({ [backgroundVariable]: value }, currentPlatform("darwin"), app).show(window);
      expect(calls).toEqual(["show"]);
    }
  });
});

describe("a background launch on macOS", () => {
  it("keeps Botto from becoming active or showing in the Dock, before any window", () => {
    const { calls, app } = world();
    expect(windowPresentation(background, currentPlatform("darwin"), app).background).toBe(true);
    expect(calls).toEqual(["app.setActivationPolicy accessory"]);
  });

  it("shows windows without focus, unseen and click-through", () => {
    const { calls, window, app } = world();
    const presented = windowPresentation(background, currentPlatform("darwin"), app);
    calls.length = 0;
    presented.show(window);
    expect(calls).toEqual(["setOpacity 0", "setIgnoreMouseEvents true", "showInactive"]);
    expect(calls).not.toContain("show");
  });

  it("never focuses a window or steals focus for Botto afterwards", () => {
    const { calls, window, app } = world({ minimized: true, visible: true });
    const presented = windowPresentation(background, currentPlatform("darwin"), app);
    calls.length = 0;
    presented.bringForward(window);
    presented.bringAppForward();
    expect(calls).toEqual(["restore"]);
  });

  it("shows a hidden window unseen when it is brought forward", () => {
    const { calls, window, app } = world({ visible: false });
    const presented = windowPresentation(background, currentPlatform("darwin"), app);
    calls.length = 0;
    presented.bringForward(window);
    expect(calls).toEqual(["setOpacity 0", "setIgnoreMouseEvents true", "showInactive"]);
  });
});

describe("the background flag where the system has no background launch", () => {
  it("changes nothing on Linux, so its suite keeps proving real focus", () => {
    const { calls, window, app } = world();
    const presented = windowPresentation(background, currentPlatform("linux"), app);
    expect(presented.background).toBe(false);
    presented.show(window);
    presented.bringForward(window);
    presented.bringAppForward();
    expect(calls).toEqual(["show", "focus", "app.focus steal=true"]);
  });
});

describe("a background launch's settings folder", () => {
  it("must be its own, so it never shares the person's single-instance lock", () => {
    expect(backgroundLaunchProblem(background)).toMatch(/BOTTO_DESKTOP_USER_DATA/u);
    expect(backgroundLaunchProblem({ ...background, BOTTO_DESKTOP_USER_DATA: "/tmp/proof" })).toBeUndefined();
  });

  it("is never asked of a normal launch", () => {
    expect(backgroundLaunchProblem({})).toBeUndefined();
    expect(backgroundLaunchProblem({ [backgroundVariable]: "0" })).toBeUndefined();
  });
});
