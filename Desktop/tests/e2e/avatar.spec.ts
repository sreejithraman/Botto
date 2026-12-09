import type { Locator, Page, TestInfo } from "@playwright/test";
import { writeFile } from "node:fs/promises";

import type { TextureId } from "@botto/core/contract";
import { shapes, textureIds } from "@botto/core/domain";
import { avatarLook, botActivities, type BotActivity } from "../../src/ui/avatar/activity.ts";
import { expect, test } from "./fixtures.ts";

const gallery = "botto-app://app/avatar-gallery.html";
/** The engine's own materials; Sticker and Neon are drawn around `flat`. */
const materialNames = ["flat", "fluffy", "glass"] as const;
const shapeCount = shapes.length;

// The test deadline bounds readiness while the browser schedules drawing and intersections.
const expectGalleryReady = expect.configure({ timeout: 0 });

/** Screenshots until two in a row match, so material stills that paint one a frame have all landed. */
async function settled(target: Locator, tries = 40): Promise<Buffer> {
  let last = await target.screenshot({ animations: "allow" });
  for (let i = 0; i < tries; i++) {
    await target.page().waitForTimeout(150);
    const next = await target.screenshot({ animations: "allow" });
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Error("The avatars never held still.");
}

/** A still's host is mounted before the engine draws its SVG or paints its canvas. */
async function waitForStills(target: Locator): Promise<void> {
  await expectGalleryReady(target.locator(".botto-avatar").first()).toBeAttached();
  await expectGalleryReady(target.locator(".botto-avatar:not([data-still]:has(svg, canvas))")).toHaveCount(0);
}

async function captureStill(target: Locator): Promise<Buffer> {
  await waitForStills(target);
  return target.screenshot({ animations: "disabled" });
}

interface Difference {
  readonly width: number;
  readonly height: number;
  /** Pixels that aren't plain page background in either image. */
  readonly drawn: number;
  /** Pixels whose color differs from the same pixel by more than the channel tolerance. */
  readonly strict: number;
  /** Pixels with no match within `reach` device pixels either way, so edges a pixel apart still match. */
  readonly mismatched: number;
}

/** Compares two PNGs in the window, which can decode them without a PNG library. */
async function compare(page: Page, a: Buffer, b: Buffer, reach = 2, tolerance = 40): Promise<Difference> {
  return page.evaluate(
    async ([first, second, radius, channel]) => {
      const pixels = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [x, y] = await Promise.all([pixels(first), pixels(second)]);
      if (x.width !== y.width || x.height !== y.height) throw new Error(`Sizes differ: ${x.width}x${x.height} vs ${y.width}x${y.height}`);
      const { width, height } = x;
      const same = (i: number, j: number) =>
        Math.abs(x.data[i]! - y.data[j]!) <= channel &&
        Math.abs(x.data[i + 1]! - y.data[j + 1]!) <= channel &&
        Math.abs(x.data[i + 2]! - y.data[j + 2]!) <= channel;
      const near = (i: number, px: number, py: number, swap: boolean) => {
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const qx = px + dx, qy = py + dy;
            if (qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
            const j = 4 * (qy * width + qx);
            if (swap ? same(j, i) : same(i, j)) return true;
          }
        }
        return false;
      };
      let drawn = 0, strict = 0, mismatched = 0;
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          const i = 4 * (py * width + px);
          const background = (d: Uint8ClampedArray) => d[i]! > 250 && d[i + 1]! > 250 && d[i + 2]! > 250;
          if (!background(x.data) || !background(y.data)) drawn++;
          if (same(i, i)) continue;
          strict++;
          if (!near(i, px, py, false) || !near(i, px, py, true)) mismatched++;
        }
      }
      return { width, height, drawn, strict, mismatched };
    },
    [a.toString("base64"), b.toString("base64"), reach, tolerance] as const,
  );
}

/**
 * How much of a face's silhouette is outlined against Botto's light paper:
 * of the rows that show the face at all, the share holding a pixel at 2:1 or
 * more against the paper. Eyes alone reach about a quarter of the rows; an
 * edge reaches nearly every row (Sticker's shadow leaves a few without).
 */
async function edgedRows(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const paper = [0xfb, 0xf9, 0xf4];
    const luminance = (rgb: readonly number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ground = luminance(paper);
    let rows = 0;
    let edged = 0;
    for (let y = 0; y < height; y++) {
      let shown = false;
      let strong = false;
      for (let x = 0; x < width; x++) {
        const rgb = [data[4 * (y * width + x)]!, data[4 * (y * width + x) + 1]!, data[4 * (y * width + x) + 2]!];
        if (rgb.some((v, i) => Math.abs(v - paper[i]!) > 6)) shown = true;
        const l = luminance(rgb);
        if ((Math.max(l, ground) + 0.05) / (Math.min(l, ground) + 0.05) >= 2) strong = true;
      }
      if (shown) rows++;
      if (strong) edged++;
    }
    return rows === 0 ? 0 : edged / rows;
  }, png.toString("base64"));
}

/** Writes evidence into the test's output folder and attaches it to the report. */
async function keep(testInfo: TestInfo, name: string, body: Buffer | string): Promise<void> {
  const path = testInfo.outputPath(name);
  await writeFile(path, body);
  await testInfo.attach(name, { path });
}

/** Each face's `state/mood`, read in one go. */
function looksOf(faces: Locator): Promise<string[]> {
  return faces.evaluateAll((elements) => elements.map((element) => `${element.getAttribute("data-state")}/${element.getAttribute("data-mood")}`));
}

async function webgl2(page: Page): Promise<boolean> {
  return page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null);
}

test.describe("bot avatar", () => {
  for (const material of materialNames) {
    test(`draws every catalog look ${material} like the engine's own still output, in each state`, { tag: "@macos" }, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.goto(gallery);
      if (material !== "flat") expect(await webgl2(page), "materials need WebGL2 to be tested").toBe(true);
      // Activities that together cover idle and all six engine states.
      const covering: readonly BotActivity[] = ["idle", "thinking", "working", "needsYou", "failed", "succeeded", "replying"];
      const results: Record<string, Difference & { readonly share: number }> = {};
      for (const activity of covering) {
        await page.goto(`${gallery}?mode=compare&material=${material}&activity=${activity}&size=72`);
        const reference = await settled(page.locator('[data-grid="reference"]'));
        // Mount the component only now; its activity begins then, so a Turn reaction is still playing when it's captured.
        await page.getByRole("button", { name: "Show BotAvatar" }).click();
        const looks = await page.locator('[data-grid="reference"] .cell').count();
        const cells = page.locator('[data-grid="component"] .botto-avatar');
        await expect(cells).toHaveCount(looks);
        const component = await settled(page.locator('[data-grid="component"]'));
        // Read once, right after the capture: every face still showed the activity's look.
        const expected = avatarLook(activity, 0);
        expect(await looksOf(cells)).toEqual(Array(looks).fill(`${expected.state}/${expected.mood}`));
        await keep(testInfo, `${material}-${activity}-reference.png`, reference);
        await keep(testInfo, `${material}-${activity}-component.png`, component);
        const difference = await compare(page, reference, component);
        const share = difference.mismatched / difference.drawn;
        results[activity] = { ...difference, share };
        // Something was drawn (thinking's three dots are the least), and under 1% of the drawn pixels
        // lack a match within one CSS pixel: canvas and SVG antialias edges differently.
        expect(difference.drawn, `${material} ${activity} drew avatars`).toBeGreaterThan(difference.width * difference.height * 0.01);
        expect(share, `${material} ${activity}: ${JSON.stringify(difference)}`).toBeLessThan(0.01);
      }
      await keep(testInfo, `${material}-comparison.json`, JSON.stringify(results, null, 2));
    });
  }

  test("materials change the finish", { tag: "@macos" }, async ({ page }) => {
    await page.goto(gallery);
    expect(await webgl2(page)).toBe(true);
    const shots: Record<string, Buffer> = {};
    for (const material of materialNames) {
      await page.goto(`${gallery}?mode=compare&material=${material}&activity=idle&size=72`);
      await page.getByRole("button", { name: "Show BotAvatar" }).click();
      shots[material] = await settled(page.locator('[data-grid="component"]'));
    }
    for (const material of ["fluffy", "glass"] as const) {
      const difference = await compare(page, shots["flat"]!, shots[material]!);
      expect(difference.strict / difference.drawn, `${material} differs from flat`).toBeGreaterThan(0.2);
    }
  });

  test("holds still under the system's Reduce Motion and moves without it", { tag: "@macos" }, async ({ page }) => {
    const avatar = page.getByRole("img", { name: "Test bot" });
    const frames = async () => {
      const first = await avatar.screenshot();
      await page.waitForTimeout(500);
      const second = await avatar.screenshot();
      await page.waitForTimeout(500);
      return [first, second, await avatar.screenshot()];
    };
    for (const activity of ["idle", "working", "succeeded"] as const) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${gallery}?mode=single&activity=${activity}&reduced=system&size=160`);
      await expect(avatar).toBeVisible();
      await page.waitForTimeout(600); // Let the easing into the state settle.
      const still = await frames();
      expect(still[1]!.equals(still[0]!) && still[2]!.equals(still[1]!), `${activity} holds still under Reduce Motion`).toBe(true);
      // The frames were all of the state under test, not of the rest after a celebration.
      expect(await looksOf(page.locator(".botto-avatar"))).toEqual([`${avatarLook(activity, 0).state}/${avatarLook(activity, 0).mood}`]);

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(`${gallery}?mode=single&activity=${activity}&reduced=system&size=160`);
      await expect(avatar).toBeVisible();
      const moving = await frames();
      expect(moving[1]!.equals(moving[0]!) && moving[2]!.equals(moving[1]!), `${activity} moves without Reduce Motion`).toBe(false);
    }
  });

  // Count and time animation-frame callbacks, before the page's scripts run.
  const instrumentFrames = (page: Page) =>
    page.addInitScript(() => {
      const original = window.requestAnimationFrame.bind(window);
      // How many frame callbacks are asked for, and how long each one's JavaScript runs.
      const stats = { requests: 0, work: [] as number[] };
      (window as unknown as { avatarFrameStats: typeof stats }).avatarFrameStats = stats;
      window.requestAnimationFrame = (callback) => {
        stats.requests++;
        // The measuring loop marks its own callback, so only the avatars' work is timed.
        if ((callback as { measuring?: boolean }).measuring) return original(callback);
        return original((time) => {
          const started = performance.now();
          try {
            callback(time);
          } finally {
            stats.work.push(performance.now() - started);
          }
        });
      };
    });

  /** Engine work below this, in milliseconds, is a tick that only checked the time. */
  const drawingTickMs = 0.2;

  /**
   * Over three seconds: frame intervals, animation-frame requests per frame, and
   * how long the engine's frame JavaScript runs on ticks that draw. Faces under
   * 128 px draw at 30 fps while the loop ticks at the display's rate, so ticks
   * that only check the time are left out of the work figures. Frame intervals
   * also carry layout, paint and the machine's scheduling, which is noisy on
   * shared CI.
   */
  async function frameStats(page: Page) {
    await page.waitForTimeout(1000);
    return page.evaluate(async (drawingTickMs) => {
      const stats = (window as unknown as { avatarFrameStats: { requests: number; work: number[] } }).avatarFrameStats;
      const intervals: number[] = [];
      const before = stats.requests;
      const workBefore = stats.work.length;
      let last = performance.now();
      const started = last;
      // Our own measuring loop adds one request a frame.
      await new Promise<void>((done) => {
        const step = (now: number) => {
          intervals.push(now - last);
          last = now;
          if (now - started < 3000) requestAnimationFrame(step);
          else done();
        };
        (step as { measuring?: boolean }).measuring = true;
        requestAnimationFrame(step);
      });
      const frames = intervals.length;
      const work = stats.work.slice(workBefore).filter((ms) => ms > drawingTickMs);
      // Undefined when nothing drew, which fails any limit rather than passing it.
      const at = (values: number[], share: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * share)]!;
      return {
        frames,
        requestsPerFrame: (stats.requests - before) / frames,
        drawingTicks: work.length,
        median: at(intervals, 0.5),
        p95: at(intervals, 0.95),
        workMedian: at(work, 0.5),
        workP95: at(work, 0.95),
        workMax: Math.max(...work),
      };
    }, drawingTickMs);
  }

  /**
   * On real hardware, the engine's JavaScript on ticks that draw stays under one
   * 60 Hz frame (16.7 ms) at the 95th percentile, the median frame takes under
   * 20 ms, and fewer than 1 in 20 frames takes over 40 ms (a 120 Hz Mac measures
   * about 5, 8 and 10 ms). Shared CI runners are several times slower and swing
   * widely between runs, so CI records these numbers and checks only what
   * doesn't depend on the machine: one frame loop and the texture cap.
   */
  function expectResponsive(result: Awaited<ReturnType<typeof frameStats>>) {
    if (process.env["CI"]) return;
    expect(result.workP95, JSON.stringify(result)).toBeLessThan(1000 / 60);
    expect(result.median, JSON.stringify(result)).toBeLessThan(20);
    expect(result.p95, JSON.stringify(result)).toBeLessThan(40);
  }

  async function allOnScreen(page: Page, count: number) {
    await expect(page.locator(".botto-avatar")).toHaveCount(count);
    // None is paused for being out of view.
    const height = await page.evaluate(() => innerHeight);
    const lastBox = await page.locator(".botto-avatar").last().boundingBox();
    expect(lastBox!.y + lastBox!.height).toBeLessThan(height);
  }

  test("many live avatars share one frame loop and keep the window responsive", { tag: "@macos" }, async ({ page }, testInfo) => {
    await instrumentFrames(page);
    await page.goto(`${gallery}?mode=many&count=120&size=32`);
    await allOnScreen(page, 120);
    const result = await frameStats(page);
    await keep(testInfo, "many-avatars.json", JSON.stringify(result, null, 2));
    await keep(testInfo, "many-avatars.png", await page.screenshot());
    // The engine's loop and ours: about two requests a frame however many avatars there are.
    expect(result.requestsPerFrame).toBeGreaterThan(1.5);
    expect(result.requestsPerFrame).toBeLessThan(2.5);
    expectResponsive(result);
  });

  test("textures only faces of 44 px or more, at most 12 animating at once, and stays responsive", { tag: "@macos" }, async ({ page }, testInfo) => {
    await page.goto(gallery);
    expect(await webgl2(page), "textures need WebGL2 to be measured").toBe(true);
    // Small faces draw flat whatever their finish.
    await page.goto(`${gallery}?mode=many&count=24&size=32&material=glass`);
    await allOnScreen(page, 24);
    await expect(page.locator('.botto-avatar[data-finish="flat"]')).toHaveCount(24);

    await instrumentFrames(page);
    // The most animating textured faces ever in the page, even for one frame.
    await page.addInitScript(() => {
      const seen = { most: 0 };
      (window as unknown as { texturedPeak: typeof seen }).texturedPeak = seen;
      new MutationObserver(() => {
        const now = document.querySelectorAll('.botto-avatar:not([data-still])[data-finish="fluffy"]').length;
        seen.most = Math.max(seen.most, now);
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-finish", "data-still"] });
    });
    await page.goto(`${gallery}?mode=many&count=60&size=48&material=fluffy`);
    await allOnScreen(page, 60);
    // Still faces (offline, every ninth row) paint once, keep their finish and don't count toward the cap.
    const stillFaces = page.locator(".botto-avatar[data-still]");
    await expect(stillFaces).toHaveCount(6);
    await expect(page.locator('.botto-avatar[data-still][data-finish="fluffy"]')).toHaveCount(6);
    await expect(page.locator('.botto-avatar:not([data-still])[data-finish="fluffy"]')).toHaveCount(12);
    await expect(page.locator('.botto-avatar:not([data-still])[data-finish="flat"]')).toHaveCount(42);
    expect(await page.evaluate(() => (window as unknown as { texturedPeak: { most: number } }).texturedPeak.most)).toBe(12);
    const result = await frameStats(page);
    await keep(testInfo, "many-textured-avatars.json", JSON.stringify(result, null, 2));
    await keep(testInfo, "many-textured-avatars.png", await page.screenshot());
    expect(result.requestsPerFrame).toBeGreaterThan(1.5);
    expect(result.requestsPerFrame).toBeLessThan(2.5);
    expectResponsive(result);
  });

  test("faces on screen win texture places from faces scrolled away (W5-F3)", { tag: "@macos" }, async ({ page }) => {
    await page.goto(`${gallery}?mode=many&count=90&size=120&material=fluffy`);
    /** Animating textured faces that are out of view, and those in view. */
    const census = () =>
      page.evaluate(() => {
        const faces = [...document.querySelectorAll('.botto-avatar:not([data-still])[data-finish="fluffy"]')];
        const shown = (face: Element) => {
          const box = face.getBoundingClientRect();
          return box.bottom > 0 && box.top < innerHeight;
        };
        return { offscreen: faces.filter((face) => !shown(face)).length, onScreen: faces.filter(shown).length };
      });
    const expected = { offscreen: 0, onScreen: 12 };
    await expectGalleryReady.poll(census, { message: "texture places before scrolling" }).toEqual(expected);
    // The last faces were flat while the first held every place; on screen now, they take the places over.
    const scrollY = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return window.scrollY;
    });
    expect(scrollY).toBeGreaterThan(0);
    await expectGalleryReady.poll(census, { message: "texture places after scrolling" }).toEqual(expected);
  });

  test("changes look as the activity changes, celebrates a turn once and never replays an old one", { tag: "@macos" }, async ({ page }) => {
    const avatar = page.locator(".botto-avatar");
    const choose = (name: string) => page.getByRole("group", { name: "Activity" }).getByRole("button", { name, exact: true }).click();

    /** Reads the look a few times over a second: a replayed celebration would show done. */
    const staysIdle = async () => {
      for (let i = 0; i < 5; i++) {
        expect(await looksOf(avatar)).toEqual(["idle/neutral"]);
        await page.waitForTimeout(250);
      }
    };
    // Still faces, so a screenshot shows only what the activity changed.
    await page.emulateMedia({ reducedMotion: "reduce" });

    // A reaction already there when the avatar appears is an old one.
    await page.goto(`${gallery}?mode=lifecycle&activity=succeeded&size=120`);
    await expect(avatar).toBeVisible();
    await staysIdle();

    // Changes reach the engine: thinking replaces the body with three dots.
    const before = await settled(avatar);
    await choose("thinking");
    await expect(avatar).toHaveAttribute("data-state", "thinking");
    const thinking = await settled(avatar);
    expect((await compare(page, before, thinking)).strict).toBeGreaterThan(1000);

    // A turn that ends celebrates once, then rests.
    await choose("succeeded");
    expect(await looksOf(avatar)).toEqual(["done/happy"]);
    await expect(avatar).toHaveAttribute("data-state", "idle", { timeout: 6_000 });

    // The same reaction for a newer turn celebrates again.
    await page.getByRole("button", { name: "Another turn succeeded" }).click();
    expect(await looksOf(avatar)).toEqual(["done/happy"]);
    await expect(avatar).toHaveAttribute("data-state", "idle", { timeout: 6_000 });

    // Reaching a reaction without a turn ending (opening a Space, reconnecting) doesn't replay it.
    await choose("offline");
    await expect(avatar).toHaveAttribute("data-still", "");
    await choose("succeeded");
    await expect(avatar).not.toHaveAttribute("data-still", "");
    await staysIdle();

    // A failed turn holds its mark, across a remount too.
    await choose("working");
    await choose("failed");
    await expect(avatar).toHaveAttribute("data-state", "blocked");
    await page.getByRole("button", { name: "Remount" }).click();
    await expect(avatar).toHaveAttribute("data-state", "blocked");
  });

  test("Sticker and Neon change the finish, drawn around the engine's flat body", async ({ page }) => {
    const sheet = async (texture: TextureId, theme: "light" | "dark") => {
      await page.goto(`${gallery}?mode=sizes&texture=${texture}&theme=${theme}`);
      const cells = page.locator(".botto-avatar");
      await expect(cells).toHaveCount(shapeCount * 4);
      await expect(cells.first()).toHaveAttribute("data-texture", texture);
      await expect(cells.first()).toHaveAttribute("data-finish", "flat");
      return captureStill(page.locator("table"));
    };
    // Neon recolours every body.
    const neon = await compare(page, await sheet("flat", "light"), await sheet("neon", "light"));
    // Shares of the whole sheet: the paper isn't the plain white `compare` leaves out.
    expect(neon.strict / (neon.width * neon.height), `neon differs from flat: ${JSON.stringify(neon)}`).toBeGreaterThan(0.08);
    // Sticker changes only edges and depth; its white edge shows on dark paper.
    const sticker = await compare(page, await sheet("flat", "dark"), await sheet("sticker", "dark"));
    expect(sticker.strict / (sticker.width * sticker.height), `sticker differs from flat: ${JSON.stringify(sticker)}`).toBeGreaterThan(0.02);
  });

  /** Wait for the faces in the row whose rims will be measured. */
  async function drawnRow(page: Page, name: string): Promise<Locator> {
    const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name, exact: true }) });
    await waitForStills(row);
    return row;
  }

  test("captures the drawn rim when the avatar's first frame is slow", async ({ page }) => {
    await page.addInitScript(() => {
      const nextFrame = window.requestAnimationFrame.bind(window);
      let firstFrameAt: number | undefined;
      window.requestAnimationFrame = (draw) => {
        const readyAt = (firstFrameAt ??= performance.now() + 2_000);
        return nextFrame((time) => {
          const wait = readyAt - performance.now();
          if (wait > 0) setTimeout(() => draw(performance.now()), wait);
          else draw(time);
        });
      };
    });
    await page.goto(`${gallery}?mode=sizes&theme=light&texture=sticker&color=lemon&sizes=22`);
    const duck = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Duck", exact: true }) });
    const cell = duck.getByRole("cell");
    await expect(cell.locator(".botto-avatar")).toHaveAttribute("data-edge", "");
    expect(await edgedRows(page, await captureStill(cell))).toBeGreaterThan(0.5);
  });

  // One test per texture, waiting only for the rows it reads.
  for (const texture of textureIds) {
    test(`white faces keep an edge on light paper at list-row, message and toolbar sizes in ${texture}`, async ({ page }) => {
      await page.goto(`${gallery}?mode=sizes&texture=${texture}&theme=light`);
      await expect(page.locator(".botto-avatar")).toHaveCount(shapeCount * 4);
      for (const name of ["Ghost", "Egg", "Mug"]) {
        const cells = (await drawnRow(page, name)).getByRole("cell");
        // 22, 28 and 30 px: the last cell is the 72 px tile.
        for (const index of [0, 1, 2]) {
          const cell = cells.nth(index);
          // Neon's dark body stands out by itself and takes no rim.
          if (texture === "neon") await expect(cell.locator(".botto-avatar")).not.toHaveAttribute("data-edge");
          else await expect(cell.locator(".botto-avatar")).toHaveAttribute("data-edge", "");
          const share = await edgedRows(page, await cell.screenshot({ animations: "disabled" }));
          // Without the rim, only the eyes' rows stand out: about a quarter.
          expect(share, `${name} ${texture} cell ${index}`).toBeGreaterThan(0.5);
        }
      }
    });
  }

  for (const { color, names, sizes, textures } of [
    { color: "white", names: ["Ghost", "Egg", "Mug"], sizes: [48, 60], textures: ["fluffy", "glass"] },
    { color: "lemon", names: ["Duck", "Star", "Cloud"], sizes: [22, 30, 48], textures: ["flat", "sticker", "fluffy", "glass"] },
  ]) {
    for (const texture of textures) {
      test(`${color} rims stand out on light paper at ${sizes.join(", ")} px in ${texture}`, async ({ page }, testInfo) => {
        const params = new URLSearchParams({ mode: "sizes", theme: "light", sizes: sizes.join(","), texture });
        if (color === "lemon") params.set("color", color);
        await page.goto(`${gallery}?${params}`);
        const hasWebGL2 = await webgl2(page);
        if (texture === "fluffy" || texture === "glass") expect(hasWebGL2, "materials need WebGL2 to be tested").toBe(true);
        await expect(page.locator(".botto-avatar")).toHaveCount(shapeCount * sizes.length);
        const results = [];
        for (const name of names) {
          const cells = (await drawnRow(page, name)).getByRole("cell");
          for (const [index, size] of sizes.entries()) {
            const cell = cells.nth(index);
            const avatar = cell.locator(".botto-avatar");
            await expect(avatar).toHaveAttribute("data-edge", "");
            const finish = await avatar.getAttribute("data-finish");
            // Glass shading darkens rows on its own, so faces that draw a material need the higher mark.
            const passMark = finish === "fluffy" || finish === "glass" ? 0.85 : 0.5;
            const share = await edgedRows(page, await cell.screenshot({ animations: "disabled" }));
            results.push({ name, size, finish, hasWebGL2, share, passMark });
            expect.soft(share, `${color} ${name} ${texture} at ${size} px`).toBeGreaterThan(passMark);
          }
        }
        await keep(testInfo, `${color}-${texture}-rim-shares.json`, JSON.stringify(results, null, 2));
      });
    }
  }

  test("keeps the rim one device pixel wide when the window scale changes", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    try {
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      // Chromium delivers the resolution media-query change when the viewport updates.
      const setScale = (deviceScaleFactor: number) =>
        cdp.send("Emulation.setDeviceMetricsOverride", {
          ...viewport, width: viewport.width + deviceScaleFactor - 1, deviceScaleFactor, mobile: false,
        });
      await setScale(1);
      await page.goto(`${gallery}?mode=sizes&texture=flat&theme=light`);
      const cells = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Ghost", exact: true }) }).getByRole("cell");
      const avatar = cells.first().locator(".botto-avatar");
      await expect(avatar).toHaveAttribute("data-edge", "");
      const hairline = () => avatar.evaluate((element) => (element as HTMLElement).style.getPropertyValue("--avatar-hairline"));
      await expect.poll(hairline).toBe("1px");
      for (const [scale, width] of [[2, "0.5px"], [1, "1px"]] as const) {
        await setScale(scale);
        await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(scale);
        await expect.poll(hairline, { message: `hairline at DPR ${scale}` }).toBe(width);
      }
    } finally {
      await cdp.detach();
    }
  });

  for (const texture of textureIds) {
    const tags = texture === "fluffy" ? ["@reduce-motion-on-linux"] : [];
    test(`draws every shape at list-row, message and toolbar sizes in ${texture}`, { tag: tags }, async ({ page }, testInfo) => {
      for (const theme of ["light", "dark"] as const) {
        await page.goto(`${gallery}?mode=sizes&texture=${texture}&theme=${theme}`);
        await expect(page.locator(".botto-avatar")).toHaveCount(shapeCount * 4);
        const sheet = page.locator("main");
        await waitForStills(sheet);
        await sheet.screenshot({ animations: "disabled", path: testInfo.outputPath(`shapes-${texture}-${theme}.png`) });
      }
    });
  }

  test("contact sheet of every look, texture and activity", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.goto(gallery);
    await expect(page.locator(".botto-avatar")).toHaveCount(shapeCount * textureIds.length + 4 * textureIds.length * botActivities.length);
    const sheet = page.locator("main");
    await settled(sheet);
    await sheet.screenshot({ path: testInfo.outputPath("avatar-contact-sheet.png") });
  });
});
