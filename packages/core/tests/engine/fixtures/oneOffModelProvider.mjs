// A Codex app-server peer with scripted replies. It never launches a model or executes a tool.
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [approvalLog, ...args] = process.argv.slice(2);
if (args.some((arg) => arg === "--version" || arg === "-V")) {
  console.log("codex-cli 0.159.0");
  process.exit(0);
}
const write = (message) => process.stdout.write(JSON.stringify(message) + "\n");
const message = (method, params) => write({ jsonrpc: "2.0", method, params });
const cwd = process.cwd();
const threadID = randomUUID();
const thread = {
  id: threadID, sessionId: threadID, projectId: null, preview: "", ephemeral: true, modelProvider: "openai",
  createdAt: Math.floor(Date.now() / 1_000), updatedAt: Math.floor(Date.now() / 1_000),
  status: { type: "idle" }, path: null, cwd, cliVersion: "0.159.0",
  source: "vscode", agentNickname: null, agentRole: null, gitInfo: null, name: null, turns: [],
};
let waiting;
const respond = (id, result) => write({ id, result });

createInterface({ input: process.stdin }).on("line", (line) => {
  const { method, id, params, result } = JSON.parse(line);
  if (method === undefined && id === 9000 && waiting) {
    appendFileSync(approvalLog, JSON.stringify(result) + "\n");
    message("serverRequest/resolved", { threadId: thread.id, requestId: 9000 });
    waiting = undefined;
    return;
  }
  if (id === undefined) return;
  switch (method) {
    case "initialize":
      respond(id, { userAgent: "codex-cli/0.159.0", codexHome: process.env.HOME, platformFamily: "unix", platformOs: "macos" });
      return;
    case "account/read":
      respond(id, { account: { type: "apiKey" }, requiresOpenaiAuth: false });
      return;
    case "model/list":
    case "skills/list":
      respond(id, { data: [], nextCursor: null });
      return;
    case "thread/start":
    case "thread/resume":
      respond(id, {
        thread, model: params.model ?? "gpt-5.6-sol", modelProvider: "openai",
        serviceTier: "default", cwd, runtimeWorkspaceRoots: [cwd], instructionSources: [],
        approvalPolicy: "on-request", approvalsReviewer: "user",
        sandbox: { type: "readOnly", networkAccess: false }, activePermissionProfile: null,
        reasoningEffort: "low",
      });
      return;
    case "turn/start": {
      const turn = { id: randomUUID(), items: [], itemsView: "notLoaded", status: "inProgress", error: null };
      respond(id, { turn });
      message("turn/started", { threadId: thread.id, turn });
      const prompt = params.input?.map((part) => part.text ?? "").join("\n") ?? "";
      if (prompt.includes("FIXTURE_HOLD")) return;
      if (prompt.includes("FIXTURE_APPROVAL")) {
        const itemId = randomUUID();
        waiting = turn;
        write({
          jsonrpc: "2.0", id: 9000, method: "item/commandExecution/requestApproval",
          params: {
            kind: "command", threadId: thread.id, turnId: turn.id, itemId, startedAtMs: Date.now(),
            environmentId: "local", command: "echo fixture", cwd, commandActions: [],
            availableDecisions: ["accept", "decline", "cancel"],
          },
        });
        return;
      }
      const text = prompt.includes("FIXTURE_MALFORMED") ? "No JSON"
        : prompt.includes("FIXTURE_BAD_SVG") ? '{"svg":"<svg/>"}'
        : prompt.includes("Draw one small SVG icon") ? JSON.stringify({ svg: '<svg><path d="M4 4H20V20H4Z"/></svg>' })
          : '{"value":42}';
      const item = prompt.includes("FIXTURE_PROPOSED_PLAN")
        ? { type: "plan", id: randomUUID(), text: '<proposed_plan>\n```json\n' + text + '\n```\n</proposed_plan>' }
        : { type: "agentMessage", id: randomUUID(), phase: "final_answer", text };
      message("item/completed", {
        threadId: thread.id, turnId: turn.id, completedAtMs: Date.now(),
        item,
      });
      message("turn/completed", { threadId: thread.id, turn: { ...turn, status: "completed" } });
      return;
    }
    default:
      respond(id, {});
  }
});
