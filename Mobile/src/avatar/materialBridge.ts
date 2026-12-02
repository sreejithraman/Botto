import { materialRetryMs, type MaterialRequest } from "./materialCache";
import { materialCommand, type MaterialMessage } from "./materialPage";

const startupTimeoutMs = 45_000;
const stillTimeoutMs = 2_000;

interface Job {
  readonly id: number;
  readonly input: MaterialRequest;
  readonly resolve: (png: string | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** One in-flight render, with a separate budget for the page's first load. */
export class StillBridge {
  private page?: { inject: (script: string) => void; reload: () => void };
  private ready = false;
  private demanded = false;
  private listeners = new Set<() => void>();
  private sequence = 0;
  private startupFailedUntil = 0;
  private job?: Job;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  hasDemand = () => this.demanded;

  attach(page: { inject: (script: string) => void; reload: () => void }) {
    this.page = page;
    return () => this.close();
  }

  close() {
    this.page = undefined;
    this.ready = false;
    this.demanded = false;
    this.finish(null);
  }

  draw(input: MaterialRequest): Promise<string | null> {
    if (this.startupFailedUntil > Date.now()) return Promise.resolve(null);
    if (this.startupFailedUntil) {
      this.startupFailedUntil = 0;
      this.page?.reload();
    }
    return new Promise((resolve) => {
      this.job = {
        id: ++this.sequence, input, resolve,
        timer: setTimeout(() => this.fail(), startupTimeoutMs),
      };
      if (!this.demanded) {
        this.demanded = true;
        for (const listener of this.listeners) listener();
      }
      this.send();
    });
  }

  receive(message: MaterialMessage) {
    if (message.type === "ready") {
      this.startupFailedUntil = 0;
      this.ready = true;
      this.send();
    } else if (message.type === "failed") {
      this.fail();
    } else if (message.type === "still" && this.job?.id === message.id) {
      this.finish(message.png);
    }
  }

  fail() {
    if (this.ready) this.page?.reload();
    else this.startupFailedUntil = Date.now() + materialRetryMs;
    this.ready = false;
    this.finish(null);
  }

  private send() {
    if (!this.ready || !this.page || !this.job) return;
    const { id, input: { pixels, ...input } } = this.job;
    clearTimeout(this.job.timer);
    this.job.timer = setTimeout(() => this.fail(), stillTimeoutMs);
    this.page.inject(materialCommand({ kind: "still", id, input: { ...input, size: pixels } }));
  }

  private finish(png: string | null) {
    const job = this.job;
    if (!job) return;
    this.job = undefined;
    clearTimeout(job.timer);
    job.resolve(png);
  }
}
