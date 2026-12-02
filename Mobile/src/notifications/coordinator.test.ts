import type { PushInvitation, PushPairing, PushRegistration, PushRegistrationReply, PushScope } from "../../modules/botto-push";
import { NotificationCoordinator } from "./coordinator";

const scope: PushScope = { environmentID: "studio-id", projectID: "bot-project" };
const otherScope: PushScope = { environmentID: "old-mac", projectID: "old-project" };
const token = "12".repeat(32);
const installationID = "a".repeat(64);

function invite(digit: string, host = "192.0.2.5", workspace = scope): PushInvitation {
  return { host, port: 24680, scope: workspace, deviceID: digit.repeat(32), expiresAt: 2000000000, secret: "test-secret" };
}

function setup(
  invitations: Record<string, PushInvitation> = { first: invite("a") },
  exchange: (registration: PushRegistration, invitation: PushInvitation) => Promise<PushRegistrationReply> =
    async (registration) => ({ installationID, status: registration.target ? "registered" : "removed" }),
) {
  let saved: PushPairing[] = [];
  const send = jest.fn(exchange);
  const load = jest.fn(() => saved);
  const save = jest.fn((pairings: PushPairing[]) => { saved = JSON.parse(JSON.stringify(pairings)); });
  const requestPermission = jest.fn(async () => true);
  const deviceToken = jest.fn(async () => token);
  const create = () => new NotificationCoordinator({
    load, save, send, requestPermission, deviceToken,
    parseInvitation: (code) => {
      const invitation = invitations[code];
      if (invitation) return invitation;
      throw Object.assign(new Error("Calling the 'parseInvitation' function has failed → Caused by: Copy a notification code from Botto on your Mac."), {
        code: "invalidCode",
      });
    },
    registrationTarget: (token) => ({ token, bundleID: "com.sree.botto", environment: "sandbox" }),
  });
  return { coordinator: create(), create, load, save, send, requestPermission, deviceToken };
}

test("enrollment saves generation 1 before exchanging the raw APNs token and confirms it afterward", async () => {
  const { coordinator, send, save, load } = setup();
  send.mockImplementationOnce(async (request) => {
    expect(request.generation).toBe(1);
    expect(load()).toEqual([expect.objectContaining({ registration: request, confirmed: false })]);
    return { status: "registered", installationID };
  });

  await coordinator.enable("first", scope);

  expect(send).toHaveBeenCalledWith({
    scope, generation: 1, target: { token, bundleID: "com.sree.botto", environment: "sandbox" },
  }, invite("a"));
  expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ confirmed: true, installationID })]);
});

test("writes the removal before exchange, survives relaunch offline, and retries it at the new address", async () => {
  const first = invite("a");
  const fresh = invite("b", "192.0.2.9");
  const { coordinator, create, load, send } = setup({ first, fresh });
  await coordinator.enable("first", scope);
  send.mockImplementationOnce(async (request) => {
    expect(request).toEqual({ scope, generation: 2, target: null });
    expect(load()).toEqual([expect.objectContaining({ registration: request, confirmed: false })]);
    throw new Error("Bridge unavailable");
  });
  expect(await coordinator.disable(scope)).toBe(true);
  expect(load()[0]?.registration.target).toBeNull();

  const relaunched = create();
  send.mockRejectedValueOnce(new Error("Bridge unavailable"));
  await relaunched.resume(scope);
  expect(load()[0]?.registration.target).toBeNull();
  await relaunched.updateMacAddress("fresh", scope);
  expect(send).toHaveBeenLastCalledWith({ scope, generation: 2, target: null }, { ...first, host: fresh.host });
  expect(load()).toEqual([]);
});

test("fresh enrollment can coexist with an older removal, rotate, and be retired by the bridge", async () => {
  const first = invite("a");
  const fresh = invite("b", "192.0.2.9");
  const { coordinator, load, send } = setup({ first, fresh }, async (request) => {
    if (!request.target) throw new Error("Bridge unavailable");
    return { installationID, status: "registered" };
  });
  await coordinator.enable("first", scope);
  await coordinator.disable(scope);
  expect(await coordinator.enable("first", scope)).toBe(false);
  expect(await coordinator.enable("fresh", scope)).toBe(true);
  expect(load().map(({ registration }) => registration.generation)).toEqual([2, 1]);

  const rotated = "ab".repeat(32);
  await coordinator.didRegister(rotated, scope);
  expect(send).toHaveBeenLastCalledWith({
    scope, generation: 2, target: { token: rotated, bundleID: "com.sree.botto", environment: "sandbox" },
  }, fresh);
  send.mockResolvedValueOnce({ installationID, status: "retired" });
  await coordinator.didRegister(rotated, scope);
  expect(load().map(({ invitation }) => invitation.deviceID)).toEqual([first.deviceID]);
  expect(coordinator.snapshot().notice).toMatch(/no longer active/);
});

test.each([true, false])("Turn Off Other Macs preserves the current Mac and Forget retires all access (saved setup: %s)", async (hasSavedSetup) => {
  const first = invite("a");
  const other = invite("b", "192.0.2.9", otherScope);
  let reachable = false;
  const { coordinator, create, load, send } = setup({ first, other }, async (request) => {
    if (!request.target && !reachable) throw new Error("Bridge unavailable");
    return { installationID, status: request.target ? "registered" : "removed" };
  });

  await coordinator.enable("first", scope);
  await coordinator.enable("other", otherScope);
  await coordinator.turnOffOtherMacs(scope);
  expect(send).toHaveBeenLastCalledWith({ scope: otherScope, generation: 2, target: null }, other);
  expect(load().find((item) => item.invitation.deviceID === first.deviceID)?.registration.target).toBeTruthy();

  let setupValue: string | undefined = "saved setup";
  const credentials = {
    load: jest.fn(async () => setupValue),
    save: jest.fn(async () => {}),
    clear: jest.fn(async () => {
      expect(load().map(({ registration }) => [registration.target, registration.generation]))
        .toEqual([[null, 2], [null, 2]]);
      setupValue = undefined;
    }),
  };
  expect(await coordinator.forgetConnection(credentials, hasSavedSetup, () => true)).toBe(true);
  expect(credentials.clear).toHaveBeenCalledTimes(1);
  expect(coordinator.snapshot().notice).toMatch(/retry removal/);

  reachable = true;
  await create().resume();
  expect(load()).toEqual([]);
});

test("Forget preserves a configured connection when local retirement cannot be saved", async () => {
  const { coordinator, save, load, send } = setup();
  await coordinator.enable("first", scope);
  save.mockImplementationOnce(() => { throw new Error("Keychain locked"); });
  send.mockClear();
  const credentials = {
    load: jest.fn(async () => "saved setup"),
    save: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  };
  expect(await coordinator.forgetConnection(credentials, true, () => true)).toBe(false);
  expect(coordinator.snapshot().notice).toBe("Keychain locked");
  expect(credentials.clear).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(load()[0]?.registration.target).toBeTruthy();
});

test("Forget from Welcome can clear an unreadable setup when no active notification is known", async () => {
  const { coordinator, load, save } = setup();
  load.mockImplementation(() => { throw new Error("Keychain locked"); });
  const credentials = { load: jest.fn(), save: jest.fn(), clear: jest.fn() };
  expect(await coordinator.forgetConnection(credentials, false, () => true)).toBe(true);
  expect(credentials.clear).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

test.each([
  ["activation", "relay"], ["activation", "bridge"], ["token event", "relay"], ["token event", "bridge"],
])("a confirmed pairing stays on during a transient %s retry at the %s", async (event, unavailable) => {
  const { coordinator, load, send } = setup();
  await coordinator.enable("first", scope);
  if (unavailable === "relay") send.mockResolvedValueOnce({ status: "retry", installationID });
  else send.mockRejectedValueOnce(Object.assign(new Error("Bridge unavailable"), { code: "bridgeUnavailable" }));

  if (event === "activation") await coordinator.resume(scope);
  else await coordinator.didRegister(token, scope);

  expect(coordinator.snapshot().notice).toBeUndefined();
  expect(load()).toEqual([expect.objectContaining({ confirmed: true, installationID })]);
});

test("Forget checks that the saved setup was cleared before reporting success", async () => {
  const { coordinator, load } = setup();
  await coordinator.enable("first", scope);
  const credentials = {
    load: jest.fn(async () => "saved setup"),
    save: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  };

  expect(await coordinator.forgetConnection(credentials, true, () => true)).toBe(false);
  expect(load()).toEqual([]);
  expect(coordinator.snapshot().notice).toMatch(/couldn’t confirm/);
});

test("a native invitation error uses Botto’s copy without Expo’s wrapper", async () => {
  const { coordinator, requestPermission } = setup();
  await coordinator.enable("invalid code", scope);
  expect(requestPermission).not.toHaveBeenCalled();
  expect(coordinator.snapshot().notice).toBe("Copy a notification code from Botto on your Mac.");
});
