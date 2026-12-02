import { fireEvent, render, screen } from "@testing-library/react-native";
import { PermissionStatus } from "expo";
import { scanFromURLAsync, useCameraPermissions } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { Linking } from "react-native";
import { PairingScanner } from "./PairingScanner";

jest.mock("expo-camera", () => ({
  CameraView: () => null,
  useCameraPermissions: jest.fn(),
  scanFromURLAsync: jest.fn(),
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));

const denied = { status: PermissionStatus.DENIED, granted: false, canAskAgain: false, expires: "never" } as const;
const request = jest.fn().mockResolvedValue(denied);
const read = jest.fn().mockResolvedValue(denied);

beforeEach(() => {
  jest.mocked(useCameraPermissions).mockReturnValue([denied, request, read]);
});
afterEach(() => jest.restoreAllMocks());

test("a denied camera leaves paste and import available, and opens Camera Settings on request", async () => {
  const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  const onScan = jest.fn();
  await render(<PairingScanner onScan={onScan} onClose={jest.fn()} />);
  expect(screen.getByText(/Camera access is unavailable/)).toBeVisible();
  await fireEvent.press(screen.getByRole("button", { name: "Open Camera Settings" }));
  expect(openSettings).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Import QR Image" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Review Address" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Pairing link"), "https://studio.example/pair#token=sample");
  await fireEvent.press(screen.getByRole("button", { name: "Review Address" }));
  expect(onScan).toHaveBeenCalledTimes(1);
});

test("import reads the selected photo and hands its single QR code to review", async () => {
  const link = "https://studio.example/pair#token=sample";
  const photo = { uri: "file:///pairing-qr.png", width: 400, height: 400 };
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: false, assets: [photo] });
  jest.mocked(scanFromURLAsync).mockResolvedValueOnce([{ type: "qr", data: link, cornerPoints: [],
    bounds: { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } },
  }]);
  const onScan = jest.fn();
  await render(<PairingScanner onScan={onScan} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByRole("button", { name: "Import QR Image" }));
  expect(scanFromURLAsync).toHaveBeenCalledWith(photo.uri, ["qr"]);
  expect(onScan).toHaveBeenCalledWith(link);
});
