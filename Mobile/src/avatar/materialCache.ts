import type { AvatarDefinition } from "@botto/core/contract";
import type { AvatarPose } from "./pose";

export type MaterialRequest = AvatarPose & {
  readonly definition: AvatarDefinition;
  readonly color: string;
  readonly texture: "fluffy" | "glass";
  readonly pixels: number;
};

export function materialKey(input: MaterialRequest) {
  const { definition, color, texture, state, mood, pixels } = input;
  const { x, y, spacing, scale } = definition.eyes;
  return JSON.stringify([definition.version, definition.id, definition.name, definition.body.path,
    x, y, spacing, scale, color, texture, state, mood, pixels]);
}

export const materialRetryMs = 30_000;

interface MaterialDisk {
  read(key: string): Promise<string | null>;
  write(key: string, png: string): Promise<void>;
}

type StillRenderer = (input: MaterialRequest) => Promise<string | null>;

interface Pending {
  readonly waiters: Set<symbol>;
  readonly promise: Promise<string | null>;
}

/** Equal stills share one job. Different stills take turns using the renderer. */
export class MaterialStills {
  private memory = new Map<string, string>();
  private failedUntil = new Map<string, number>();
  private pending = new Map<string, Pending>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly disk: MaterialDisk, private readonly draw: StillRenderer, private readonly now = Date.now) {}

  peek(key: string): string | undefined {
    return this.memory.get(key);
  }

  load(input: MaterialRequest, signal: AbortSignal): Promise<string | null> {
    if (signal.aborted) return Promise.resolve(null);
    const key = materialKey(input);
    const cached = this.peek(key);
    if (cached) return Promise.resolve(cached);
    const now = this.now();
    for (const [failed, until] of this.failedUntil) {
      if (until <= now) this.failedUntil.delete(failed);
    }
    if (this.failedUntil.has(key)) return Promise.resolve(null);

    const job = this.pending.get(key) ?? this.enqueue(key, input);
    const waiter = Symbol();
    job.waiters.add(waiter);
    const release = () => job.waiters.delete(waiter);
    signal.addEventListener("abort", release, { once: true });
    return job.promise.then((png) => {
      release();
      signal.removeEventListener("abort", release);
      return signal.aborted ? null : png;
    });
  }

  private enqueue(key: string, input: MaterialRequest): Pending {
    const waiters = new Set<symbol>();
    const promise = this.queue.then(async () => {
      if (!waiters.size) return null;
      let png = await this.disk.read(key).catch(() => null);
      if (!png && waiters.size) {
        png = await this.draw(input).catch(() => null);
        if (!png && waiters.size) png = await this.draw(input).catch(() => null);
        if (png) await this.disk.write(key, png).catch(() => undefined);
        else if (waiters.size) this.failedUntil.set(key, this.now() + materialRetryMs);
      }
      if (png) {
        if (this.memory.size >= 256) this.memory.delete(this.memory.keys().next().value!);
        this.memory.set(key, png);
      }
      return png;
    }).finally(() => this.pending.delete(key));
    const job = { waiters, promise };
    this.pending.set(key, job);
    this.queue = promise;
    return job;
  }
}
