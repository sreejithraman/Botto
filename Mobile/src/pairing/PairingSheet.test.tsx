import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PhonePairingError } from "@botto/core/pairing";
import { AppState } from "react-native";
import { PairingSheet } from "./PairingSheet";
import { redirectSystemPath } from "../../app/+native-intent";
import { usePairingIntent } from "./intent";
import { pairingFixture } from "./fixture";

jest.mock("../avatar", () => ({ BotAvatar: () => null }));

const exchange = jest.fn();
const onConnect = jest.fn();

function PairRoute() {
  const intent = usePairingIntent();
  return <PairingSheet key={intent?.id} initialLink={intent?.link} exchange={exchange}
    onConnect={onConnect} />;
}

test("a t3code deep link always stops to review its destination and consent before a connection", async () => {
  expect(redirectSystemPath({
    path: "t3code://pair?url=http%3A%2F%2F192.168.1.10%3A3774&token=sample",
    initial: true,
  })).toBe("/pair");
  await render(<PairRoute />);
  expect(await screen.findByText("Is this your Mac?")).toBeVisible();
  expect(screen.getByTestId("t3-pair-destination")).toHaveTextContent("http://192.168.1.10:3774");
  const connect = screen.getByRole("button", { name: "Connect" });
  expect(connect).toBeDisabled();
  await fireEvent(screen.getByRole("switch", { name: "Allow an HTTP connection" }), "valueChange", true);
  expect(connect).toBeEnabled();
  expect(exchange).not.toHaveBeenCalled();
  expect(onConnect).not.toHaveBeenCalled();
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove() {} });
});

test("multi-route review lists trusted destinations and resets HTTP consent after editing", async () => {
  const link = "http://192.168.1.10:24680/pair#token=sample&route=http%3A%2F%2F100.64.1.2%3A24680&route=https%3A%2F%2Fstudio.example&route=http%3A%2F%2Fother.example";
  await render(<PairingSheet initialLink={link} olderSetup exchange={exchange} onConnect={onConnect} />);
  expect(screen.getByText("http://192.168.1.10:24680")).toBeVisible();
  expect(screen.getByText("http://100.64.1.2:24680")).toBeVisible();
  expect(screen.getByText("https://studio.example")).toBeVisible();
  expect(screen.queryByText("http://other.example")).toBeNull();
  expect(screen.getByText(/Pairing replaces the older setup/)).toBeVisible();
  await fireEvent(screen.getByRole("switch"), "valueChange", true);
  await fireEvent.press(screen.getByRole("button", { name: "Change address" }));
  await fireEvent.press(screen.getByRole("button", { name: "Review address" }));
  expect(screen.getByRole("switch")).toHaveProp("value", false);
  expect(exchange).not.toHaveBeenCalled();
});

test("backgrounding after a typed code can have left the phone clears the code and keeps the address", async () => {
  let appState: ((state: "background") => void) | undefined;
  jest.mocked(AppState.addEventListener).mockImplementation((_, receive) => {
    appState = receive;
    return { remove() {} };
  });
  exchange.mockImplementationOnce((_review, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new PhonePairingError("codeMayBeUsed")));
  }));
  await render(<PairingSheet exchange={exchange} onConnect={onConnect} />);
  await fireEvent.press(screen.getByRole("button", { name: "Type it instead" }));
  await fireEvent.changeText(screen.getByLabelText("Pairing link or address"), "https://studio.example");
  await fireEvent.changeText(screen.getByLabelText("Pairing code"), "sample");
  await fireEvent.press(screen.getByRole("button", { name: "Review address" }));
  await fireEvent.press(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByRole("button", { name: "Connecting…" })).toBeDisabled();
  await act(async () => appState?.("background"));
  expect(screen.queryByText("Is this your Mac?")).toBeNull();
  expect(screen.getByLabelText("Pairing link or address")).toHaveDisplayValue("https://studio.example");
  expect(screen.getByLabelText("Pairing code")).toHaveDisplayValue("");
  expect(screen.getByText(/Get a fresh link/)).toBeVisible();
  expect(onConnect).not.toHaveBeenCalled();
  expect(exchange).toHaveBeenCalledTimes(1);
});

test("an overlong link is rejected through the external entry point before exchange", async () => {
  const link = "t3code://pair?url=https%3A%2F%2Fstudio.example&token=sample" +
    "&route=https%3A%2F%2Fa.example".repeat(4);
  redirectSystemPath({ path: link, initial: false });
  await render(<PairRoute />);
  expect(await screen.findByText(/lists more addresses/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  expect(exchange).not.toHaveBeenCalled();
});

test("a refused code returns a pasted link to an empty form with a request for a fresh one", async () => {
  exchange.mockRejectedValueOnce(new PhonePairingError("credentialRefused"));
  await render(<PairingSheet initialLink="https://studio.example/pair#token=used" exchange={exchange} onConnect={onConnect} />);
  await fireEvent.press(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByText(/expired or was already used/)).toBeVisible();
  expect(screen.getByLabelText("Pairing link or address")).toHaveDisplayValue("");
  expect(screen.getByRole("button", { name: "Review address" })).toBeDisabled();
  expect(onConnect).not.toHaveBeenCalled();
});

test("a second system link replaces the address review and asks for fresh HTTP consent", async () => {
  const from = (host: string) => "t3code://pair?url=" + encodeURIComponent(host) + "&token=sample";
  redirectSystemPath({ path: from("http://192.168.1.10"), initial: true });
  await render(<PairRoute />);
  await fireEvent(screen.getByRole("switch"), "valueChange", true);
  expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
  await act(async () => {
    redirectSystemPath({ path: from("http://192.168.1.20"), initial: false });
  });
  expect(screen.getByTestId("t3-pair-destination")).toHaveTextContent("http://192.168.1.20");
  expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
  expect(exchange).not.toHaveBeenCalled();
});


test("changing the address after a redeemed code asks for a fresh link", async () => {
  exchange.mockImplementationOnce(pairingFixture().exchange);
  onConnect.mockRejectedValueOnce(new Error("The Mac disconnected after exchange"));
  await render(<PairingSheet initialLink="https://studio.example/pair#token=sample"
    exchange={exchange} onConnect={onConnect} />);
  await fireEvent.press(screen.getByRole("button", { name: "Connect" }));
  expect(await screen.findByText(/Couldn’t connect/)).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Change address" }));
  expect(screen.getByText(/may already have used this pairing code/)).toBeVisible();
  expect(screen.getByLabelText("Pairing link or address")).toHaveDisplayValue("");
  expect(exchange).toHaveBeenCalledTimes(1);
});
