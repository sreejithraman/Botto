import type { Locator, Page, TestInfo } from "@playwright/test";
import { writeFile } from "node:fs/promises";

import { botActivities, type BotActivity } from "../../src/ui/avatar/activity.ts";
import { expect, test } from "./fixtures.ts";

const gallery = "botto-app://app/avatar-gallery.html";
const materialNames = ["flat", "fluffy", "glass"] as const;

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

/** Writes evidence into the test's output folder and attaches it to the report. */
async function keep(testInfo: TestInfo, name: string, body: Buffer | string): Promise<void> {
  const path = testInfo.outputPath(name);
  await writeFile(path, body);
  await testInfo.attach(name, { path });
}

async function webgl2(page: Page): Promise<boolean> {
  return page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null);
}

test.describe("bot avatar", () => {
  for (const material of materialNames) {
    test(`draws every catalog look ${material} like the engine's own still output, in each state`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.goto(gallery);
      if (material !== "flat") expect(await webgl2(page), "materials need WebGL2 to be tested").toBe(true);
      // Activities that together cover idle and all six engine states.
      const covering: readonly BotActivity[] = ["idle", "thinking", "working", "needsYou", "failed", "succeeded", "replying"];
      const results: Record<string, Difference & { readonly share: number }> = {};
      for (const activity of covering) {
        await page.goto(`${gallery}?mode=compare&material=${material}&activity=${activity}&size=72`);
        const reference = await settled(page.locator('[data-grid="reference"]'));
        const component = await settled(page.locator('[data-grid="component"]'));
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

  test("materials change the finish", async ({ page }) => {
    await page.goto(gallery);
    expect(await webgl2(page)).toBe(true);
    const shots: Record<string, Buffer> = {};
    for (const material of materialNames) {
      await page.goto(`${gallery}?mode=compare&material=${material}&activity=idle&size=72`);
      shots[material] = await settled(page.locator('[data-grid="component"]'));
    }
    for (const material of ["fluffy", "glass"] as const) {
      const difference = await compare(page, shots["flat"]!, shots[material]!);
      expect(difference.strict / difference.drawn, `${material} differs from flat`).toBeGreaterThan(0.2);
    }
  });

  test("holds still under the system's Reduce Motion and moves without it", async ({ page }) => {
    const avatar = page.getByRole("img", { name: "Test bot" });
    const frames = async () => {
      const first = await avatar.screenshot();
      await page.waitForTimeout(700);
      const second = await avatar.screenshot();
      await page.waitForTimeout(700);
      return [first, second, await avatar.screenshot()];
    };
    for (const activity of ["idle", "working", "succeeded"] as const) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${gallery}?mode=single&activity=${activity}&reduced=system&size=160`);
      await expect(avatar).toBeVisible();
      await page.waitForTimeout(800); // Let the easing into the state settle.
      const still = await frames();
      expect(still[1]!.equals(still[0]!) && still[2]!.equals(still[1]!), `${activity} holds still under Reduce Motion`).toBe(true);

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(`${gallery}?mode=single&activity=${activity}&reduced=system&size=160`);
      await expect(avatar).toBeVisible();
      const moving = await frames();
      expect(moving[1]!.equals(moving[0]!) && moving[2]!.equals(moving[1]!), `${activity} moves without Reduce Motion`).toBe(false);
    }
  });

  test("many live avatars share one frame loop and keep the window responsive", async ({ page }, testInfo) => {
    // Count animation-frame requests per frame before the page's scripts run.
    await page.addInitScript(() => {
      const original = window.requestAnimationFrame.bind(window);
      const stats = { requests: 0 };
      (window as unknown as { avatarFrameStats: typeof stats }).avatarFrameStats = stats;
      window.requestAnimationFrame = (callback) => {
        stats.requests++;
        return original(callback);
      };
    });
    await page.goto(`${gallery}?mode=many&count=120&size=32`);
    await expect(page.locator(".botto-avatar")).toHaveCount(120);
    await page.waitForTimeout(1000);
    const result = await page.evaluate(async () => {
      const stats = (window as unknown as { avatarFrameStats: { requests: number } }).avatarFrameStats;
      const intervals: number[] = [];
      const before = stats.requests;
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
        requestAnimationFrame(step);
      });
      const frames = intervals.length;
      intervals.sort((a, b) => a - b);
      return {
        frames,
        requestsPerFrame: (stats.requests - before) / frames,
        median: intervals[Math.floor(frames / 2)]!,
        p95: intervals[Math.floor(frames * 0.95)]!,
      };
    });
    await keep(testInfo, "many-avatars.json", JSON.stringify(result, null, 2));
    await keep(testInfo, "many-avatars.png", await page.screenshot());
    // The engine's loop and ours: about two requests a frame however many avatars there are.
    expect(result.requestsPerFrame).toBeGreaterThan(1.5);
    expect(result.requestsPerFrame).toBeLessThan(2.5);
    // 120 live avatars keep the window near its refresh rate.
    expect(result.median).toBeLessThan(20);
    expect(result.p95).toBeLessThan(40);
  });

  test("contact sheet of every look, material and activity", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.goto(gallery);
    await expect(page.locator(".botto-avatar")).toHaveCount(23 * 3 + 4 * 3 * botActivities.length);
    const sheet = page.locator("main");
    await settled(sheet);
    await sheet.screenshot({ path: testInfo.outputPath("avatar-contact-sheet.png") });
  });
});
