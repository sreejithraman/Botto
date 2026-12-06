import { attachmentLimits, attachmentUploadIssue, type Attachment, type BottoService } from "@botto/core/contract";
import { attachmentBudgetNotice, type AttachmentInput, type AttachmentPick } from "./attachmentSources";

interface Owner {
  readonly service: BottoService;
  readonly spaceId: string;
  readonly selection: string;
}

interface Job {
  readonly id: number;
  readonly input: AttachmentInput;
  readonly controller: AbortController;
}

interface Batch {
  readonly owner: Owner;
  jobs: readonly Job[];
  current?: Job;
  uploading: boolean;
}

export interface PendingAttachment {
  readonly id: number;
  readonly name: string;
  readonly mimeType: string;
  readonly thumbnail?: string;
  readonly phase: "Waiting to attach" | "Reading" | "Uploading" | "Cancelling";
}

export interface StagedAttachment {
  readonly file: Attachment;
  readonly bytes: number;
  readonly thumbnail?: string;
  readonly excerpt?: string;
  readonly opening: Owner;
}

interface Snapshot {
  readonly ready: readonly StagedAttachment[];
  readonly pending: readonly PendingAttachment[];
  readonly busy: boolean;
  readonly notice?: string;
}

export const importStoppedNotice = "Attachment import stopped. Check the attached files before sending.";

/** One picker and ordered upload batch for a mounted Space's current opening. */
export class AttachmentImports {
  private state: Snapshot = { ready: [], pending: [], busy: false };
  private readonly listeners = new Set<() => void>();
  private space?: Pick<Owner, "service" | "spaceId">;
  private owner?: Owner;
  private lastSelection?: string;
  private batch?: Batch;
  private nextId = 0;

  snapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(patch: Partial<Snapshot>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Hiding or backgrounding the Space (no selection) or renewing its opening stops an import, as SwiftUI does.
   * Only a different Space or service clears an interruption notice.
   */
  bind(space: Pick<Owner, "service" | "spaceId">, selection?: string) {
    const otherSpace = this.space !== undefined &&
      (space.service !== this.space.service || space.spaceId !== this.space.spaceId);
    if (!otherSpace && this.space && this.owner?.selection === selection) return;
    // Returning from background to the same opening is not an owner change in SwiftUI.
    const renewed = selection !== undefined && selection !== this.lastSelection;
    this.space = space;
    this.owner = selection === undefined ? undefined : { ...space, selection };
    if (otherSpace) {
      this.lastSelection = selection;
      this.stop(false);
      if (this.state.notice !== undefined) this.publish({ notice: undefined });
      return;
    }
    if (selection !== undefined) this.lastSelection = selection;
    if (renewed && this.state.notice !== importStoppedNotice && this.state.notice !== undefined) this.publish({ notice: undefined });
    this.stop(true);
  }

  /** Hides the bound Space without changing which Space it is. */
  hide() {
    if (this.space) this.bind(this.space);
  }

  remove(path: string) {
    this.publish({ ready: this.state.ready.filter(({ file }) => file.path !== path) });
  }

  consume(files: readonly Attachment[]) {
    if (files.length) this.publish({ ready: this.state.ready.filter(({ file }) => !files.some(({ path }) => path === file.path)) });
  }

  cancel(id: number) {
    const batch = this.batch;
    const job = batch?.jobs.find((item) => item.id === id);
    if (!batch || !job || !this.state.pending.some((item) => item.id === id) || job.controller.signal.aborted) return;
    this.stopJob(batch, job);
    const settling = batch.current === job && batch.uploading;
    this.publish({ pending: this.state.pending.flatMap((item) => item.id !== id ? [item] :
      settling ? [{ ...item, phase: "Cancelling" }] : []) });
  }

  cancelAll() {
    this.stop(true);
  }

  private stop(notify: boolean) {
    const batch = this.batch;
    if (!batch) return;
    // Like SwiftUI, only an import started for this Space and service counts. A picker still open has not started one.
    const interrupted = notify && batch.owner.service === this.space?.service && batch.owner.spaceId === this.space.spaceId &&
      batch.jobs.length > 0 && this.state.pending.length > 0;
    const draining = batch.uploading ? batch.current : undefined;
    for (const job of batch.jobs) {
      if (this.state.pending.some(({ id }) => id === job.id) && !job.controller.signal.aborted) this.stopJob(batch, job);
    }
    if (!draining) this.batch = undefined;
    this.publish({ ...(interrupted && { notice: importStoppedNotice }), busy: Boolean(draining), pending: this.state.pending.flatMap((item) => item.id === draining?.id
      ? [{ ...item, phase: "Cancelling" }] : []) });
  }

  private stopJob(batch: Batch, job: Job) {
    job.controller.abort();
    if (batch.current !== job) job.input.discard();
  }

  async start(pick: (room: number) => Promise<AttachmentPick>, pasteText?: (text: string) => void) {
    const owner = this.owner;
    if (!owner || this.batch) return;
    const batch: Batch = { owner, jobs: [], uploading: false };
    this.batch = batch;
    this.publish({ busy: true, notice: undefined });
    try {
      const room = attachmentLimits.count - this.state.ready.length;
      const { inputs, text } = await pick(room);
      if (!this.owns(batch)) {
        for (const input of inputs) input.discard();
        return;
      }
      if (text) pasteText?.(text);
      batch.jobs = inputs.map((input) => ({ id: ++this.nextId, input, controller: new AbortController() }));
      this.publish({ pending: batch.jobs.map(({ id, input }) => ({
        id, name: input.name, mimeType: input.mimeType, phase: "Waiting to attach",
      })) });
      for (const job of batch.jobs) {
        if (!this.owns(batch)) break;
        if (!job.controller.signal.aborted) await this.attach(batch, job);
      }
    } catch (error) {
      if (this.owns(batch)) this.report(error);
    } finally {
      if (this.batch === batch) {
        this.batch = undefined;
        this.publish({ busy: false, pending: [] });
      }
    }
  }

  private owns(batch: Batch): boolean {
    return this.batch === batch && this.owner === batch.owner;
  }

  private async attach(batch: Batch, job: Job) {
    const { id, input, controller: { signal } } = job;
    const { service, spaceId, selection } = batch.owner;
    batch.current = job;
    let reading = false;
    try {
      const ready = this.state.ready;
      if (ready.length >= attachmentLimits.count) throw new Error(attachmentBudgetNotice);
      const remaining = attachmentLimits.totalBytes - ready.reduce((bytes, item) => bytes + item.bytes, 0);
      this.updatePending(id, { phase: "Reading" });
      reading = true;
      const payload = await readUntilCancelled(input, remaining, signal);
      if (!payload || signal.aborted || !this.owns(batch)) return;
      const { data, thumbnail, excerpt, name = input.name, mimeType = input.mimeType } = payload;
      const issue = attachmentUploadIssue(name, mimeType, data.byteLength);
      if (issue) throw new Error(issue);
      if (data.byteLength > remaining) throw new Error(attachmentBudgetNotice);
      this.updatePending(id, { name, mimeType, phase: "Uploading", thumbnail });
      batch.uploading = true;
      const file = await service.uploadAttachment({ spaceId, name, mimeType, data }, { origin: { selection }, signal });
      if (signal.aborted || !this.owns(batch)) return;
      this.publish({ ready: [...this.state.ready, { file, bytes: data.byteLength, thumbnail, excerpt, opening: batch.owner }] });
    } catch (error) {
      if (!signal.aborted && this.owns(batch)) this.report(error);
    } finally {
      if (!reading) input.discard();
      batch.current = undefined;
      batch.uploading = false;
      if (this.batch === batch) this.publish({ pending: this.state.pending.filter((item) => item.id !== id) });
    }
  }

  private updatePending(id: number, patch: Partial<PendingAttachment>) {
    this.publish({ pending: this.state.pending.map((item) => item.id === id ? { ...item, ...patch } : item) });
  }

  private report(error: unknown) {
    this.publish({ notice: error instanceof Error ? error.message : "Couldn’t add the attachment." });
  }
}

async function readUntilCancelled(input: AttachmentInput, remaining: number, signal: AbortSignal) {
  let cancel!: () => void;
  const cancelled = new Promise<undefined>((resolve) => { cancel = () => resolve(undefined); });
  signal.addEventListener("abort", cancel);
  try {
    // The provider can ignore cancellation. Its copy still belongs to the reader until it returns.
    const read = async () => {
      try { return await input.read(remaining); }
      finally { input.discard(); }
    };
    return await Promise.race([read(), cancelled]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
