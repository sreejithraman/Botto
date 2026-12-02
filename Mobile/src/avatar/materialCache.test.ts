import { placeholderLook } from "@botto/core/domain";
import { materialKey, MaterialStills, type MaterialRequest } from "./materialCache";

const fluffy: MaterialRequest = {
  definition: placeholderLook.definition!, color: "#ffcc00", texture: "fluffy", state: "idle", mood: "neutral", pixels: 144,
};
const glass = { ...fluffy, texture: "glass" } as const;
const signal = () => new AbortController().signal;

function cache(draw: (request: MaterialRequest) => Promise<string | null>, now?: () => number) {
  const disk = new Map<string, string>();
  const storage = {
    read: async (key: string) => disk.get(key) ?? null,
    write: async (key: string, png: string) => { disk.set(key, png); },
  };
  return { stills: new MaterialStills(storage, draw, now), storage };
}

test("matching stills share one render, disk survives a new cache, and different stills render serially", async () => {
  let finish: (png: string) => void = () => {};
  let started: () => void = () => {};
  const rendering = new Promise<void>((resolve) => { started = resolve; });
  const draw = jest.fn(async ({ texture }: MaterialRequest) => texture === "glass" ? "glass-png"
    : new Promise<string>((resolve) => { finish = resolve; started(); }));
  const { stills, storage } = cache(draw);

  const first = stills.load(fluffy, signal());
  const same = stills.load({ ...fluffy }, signal());
  const next = stills.load(glass, signal());
  await rendering;
  expect(draw.mock.calls).toEqual([[fluffy]]);
  finish("fluffy-png");
  await expect(Promise.all([first, same, next])).resolves.toEqual(["fluffy-png", "fluffy-png", "glass-png"]);
  expect(stills.peek(materialKey(fluffy))).toBe("fluffy-png");
  const reopened = new MaterialStills(storage, draw);
  await expect(reopened.load(glass, signal())).resolves.toBe("glass-png");
  expect(draw.mock.calls).toEqual([[fluffy], [glass]]);
});

test("a failed still draws flat after two attempts and can retry at 30 seconds", async () => {
  let now = 0;
  const draw = jest.fn<Promise<string | null>, [MaterialRequest]>()
    .mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue("png");
  const { stills } = cache(draw, () => now);
  await expect(stills.load(fluffy, signal())).resolves.toBeNull();
  expect(draw).toHaveBeenCalledTimes(2);
  now = 29_999;
  await expect(stills.load(fluffy, signal())).resolves.toBeNull();
  expect(draw).toHaveBeenCalledTimes(2);
  now = 30_000;
  await expect(stills.load(fluffy, signal())).resolves.toBe("png");
  expect(draw).toHaveBeenCalledTimes(3);
});

test("queued work with no remaining faces never draws", async () => {
  const draw = jest.fn(async () => "png");
  const { stills } = cache(draw);
  const abort = new AbortController();
  const first = stills.load(fluffy, signal());
  const abandoned = stills.load(glass, abort.signal);
  abort.abort();
  await expect(Promise.all([first, abandoned])).resolves.toEqual(["png", null]);
  expect(draw.mock.calls).toHaveLength(1);
});
