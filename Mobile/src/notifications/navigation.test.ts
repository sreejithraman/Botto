import { FakeBottoService } from "@botto/core/fake";
import type { PushScope } from "../../modules/botto-push";
import { NotificationNavigation, type NotificationWorkspace } from "./navigation";

const scope: PushScope = { environmentID: "studio-id", projectID: "bot-project" };
const destination = { profile_id: scope.projectID, root_id: "thread-garden", stored_id: "thread-garden" };
const alert = { botto: { opaque: "authenticated fixture" } };

function setup() {
  const service = new FakeBottoService();
  const read = service.snapshot.bind(service);
  const snapshot = jest.spyOn(service, "snapshot").mockImplementation(async () => {
    const current = await read();
    return { ...current, bot: { ...current.bot!, id: scope.projectID } };
  });
  const select = jest.spyOn(service, "selectSpace");
  const authenticate = jest.fn((payload) => payload === alert ? destination : undefined);
  const commit = jest.fn();
  const open = jest.fn(async (id: string, isCurrent: () => boolean) => {
    const conversation = await service.selectSpace(id);
    if (isCurrent() && conversation?.spaceId === id) commit(id);
    return isCurrent() && conversation?.spaceId === id;
  });
  let workspace: NotificationWorkspace = { scope, service, ready: true, open, navigationVersion: () => 0 };
  const navigation = new NotificationNavigation(() => workspace, authenticate);
  return { navigation, service, snapshot, select, authenticate, commit, open,
    setWorkspace: (update: Partial<NotificationWorkspace>) => { workspace = { ...workspace, ...update }; } };
}

test.each(["cold", "warm"])("%s taps queue and open only the host-verified Space without answering a request", async (launch) => {
  const { navigation, service, select, commit, setWorkspace } = setup();
  if (launch === "cold") setWorkspace({ ready: false, scope: undefined });
  navigation.admit({ botto: { opaque: "tampered" } });
  navigation.admit(alert);
  if (launch === "cold") {
    await navigation.resume();
    expect(select).not.toHaveBeenCalled();
    setWorkspace({ ready: true, scope });
  }
  await navigation.resume();

  expect(select.mock.calls).toEqual([["thread-garden"]]);
  expect(commit).toHaveBeenCalledWith("thread-garden");
  expect(service.mutationLog()).toEqual([{ method: "selectSpace", args: ["thread-garden"] }]);
});

test.each([
  { ...destination, profile_id: "another-project" },
  { ...destination, root_id: "another-root" },
  { ...destination, stored_id: "another-tip" },
  { ...destination, root_id: "missing", stored_id: "missing" },
])("a different profile, root, stored tip or missing Space never opens (%j)", async (other) => {
  const { navigation, authenticate, select, commit } = setup();
  authenticate.mockReturnValue(other);
  navigation.admit(alert);
  await navigation.resume();
  expect(select).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
});

test("an offline tap makes no host calls and can resume on the same workspace", async () => {
  const { navigation, snapshot, select, setWorkspace, commit } = setup();
  setWorkspace({ ready: false });
  navigation.admit(alert);
  await navigation.resume();
  expect(snapshot).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
  setWorkspace({ ready: true });
  await navigation.resume();
  expect(commit).toHaveBeenCalledWith("thread-garden");
});

test.each(["revoked", "newer navigation", "failed open", "different workspace", "wrong conversation"])(
  "an in-flight tap with %s does not take over the screen", async (reason) => {
    const { navigation, authenticate, commit, service, open, setWorkspace } = setup();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const selectSpace = service.selectSpace.bind(service);
    open.mockImplementationOnce(async (id, isCurrent) => {
      entered();
      await gate;
      if (reason === "failed open") throw new Error("Connection lost");
      const conversation = await selectSpace(reason === "wrong conversation" ? "thread-lisbon" : id);
      if (!isCurrent() || conversation?.spaceId !== id) return false;
      commit(id);
      return true;
    });
    navigation.admit(alert);
    const attempt = navigation.resume();
    await started;
    if (reason === "revoked") authenticate.mockReturnValue(undefined);
    if (reason === "newer navigation") navigation.cancel();
    if (reason === "different workspace") setWorkspace({ scope: { ...scope, environmentID: "other" } });
    release();

    await attempt;
    expect(commit).not.toHaveBeenCalled();
  },
);

test("a newer manual choice wins while a tap is waiting for the directory", async () => {
  const { navigation, select, service, snapshot, setWorkspace } = setup();
  const current = await service.snapshot();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  snapshot.mockImplementationOnce(async () => { await gate; return current; });
  navigation.admit(alert);
  const attempt = navigation.resume();
  setWorkspace({ navigationVersion: () => 1 });
  release();
  await attempt;
  expect(select).not.toHaveBeenCalled();
});
