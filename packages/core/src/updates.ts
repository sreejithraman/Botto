import type { ServiceSnapshot } from "./contract/model.ts";
import type { BottoEvent } from "./contract/service.ts";

/** Both services publish changes in the order a client can safely apply them. */
export class ServiceUpdates {
  private readonly delivered = new Map<BottoEvent["type"], string>();

  constructor(private readonly emit: (event: BottoEvent) => void) {}

  reset(): void {
    this.delivered.clear();
  }

  send(event: BottoEvent): void {
    const value = JSON.stringify(event);
    if (this.delivered.get(event.type) === value) return;
    this.delivered.set(event.type, value);
    if (event.type === "selection") {
      this.delivered.delete("conversation");
      this.delivered.delete("workflowRoutineActivity");
    }
    this.emit(event);
  }

  publish({ connection, bot, spaces, selectedSpaceId, conversation }: ServiceSnapshot): void {
    // Revoke access first on loss. On recovery, restore the selection before enabling actions.
    if (connection.state !== "connected") this.send({ type: "connection", connection });
    this.send({ type: "bot", bot: bot ?? null });
    this.send({ type: "spaces", spaces });
    this.send({ type: "selection", spaceId: selectedSpaceId ?? null });
    if (conversation) this.send({ type: "conversation", conversation });
    if (connection.state === "connected") this.send({ type: "connection", connection });
  }
}
