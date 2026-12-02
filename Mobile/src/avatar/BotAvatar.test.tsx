import type { BotLook } from "@botto/core/contract";
import { placeholderLook } from "@botto/core/domain";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BotAvatar } from "./BotAvatar";
import { materialPicture } from "./painter";

let mockDiskPng: string | undefined;

jest.mock("@shopify/react-native-skia", () => {
  const { View } = require("react-native");
  return {
    Canvas: () => <View testID="bot-avatar-picture" />,
    Picture: () => null,
    Skia: {
      Data: { fromBase64: (png: string) => png },
      Image: { MakeImageFromEncoded: () => ({}) },
    },
  };
});

jest.mock("./painter", () => ({
  avatarPicture: jest.fn(),
  materialPicture: jest.fn(),
  cueAnchor: () => ({ x: 50, y: 50 }),
}));

jest.mock("./motionPolicy", () => ({
  ...jest.requireActual("./motionPolicy"),
  useAvatarMotionPolicy: () => "live",
}));

jest.mock("expo-crypto", () => ({ CryptoDigestAlgorithm: { SHA256: "SHA-256" }, digestStringAsync: async () => "test-cache" }));
jest.mock("expo-file-system", () => ({
  Directory: class {},
  File: class {
    get exists() { return Boolean(mockDiskPng); }
    async base64() { return mockDiskPng; }
  },
  Paths: { cache: "/avatar-test-cache" },
}));

jest.mock("react-native-webview", () => {
  const { View } = require("react-native");
  return {
    WebView: ({ injectedJavaScript, onError, onMessage }: {
      injectedJavaScript: string;
      onError: () => void;
      onMessage: (message: unknown) => void;
    }) => (
      <View
        testID={injectedJavaScript.includes("if (true)") ? "still-web-view" : "live-web-view"}
        onMessage={onMessage}
        onError={onError}
      />
    ),
  };
});

const fluffy = { ...placeholderLook, texture: "fluffy" };
const glass = { ...placeholderLook, texture: "glass" };
const liveFace = (look: BotLook = fluffy) => <BotAvatar size={80} motion="live" look={look} />;

test("changing looks keeps the Skia fallback until each live material mount paints", async () => {
  const view = await render(liveFace());
  await fireEvent(screen.getByTestId("live-web-view", { includeHiddenElements: true }), "message", {
    nativeEvent: { url: "about:blank", data: '{"type":"live"}' },
  });
  expect(screen.queryByTestId("bot-avatar-picture", { includeHiddenElements: true })).toBeNull();
  await view.rerender(liveFace(placeholderLook));
  await view.rerender(liveFace());
  expect(screen.getByTestId("bot-avatar-picture", { includeHiddenElements: true })).toBeTruthy();
});

test("a WebView failure leaves Skia fallback and lets a different material play", async () => {
  const view = await render(liveFace());
  await fireEvent(screen.getByTestId("live-web-view", { includeHiddenElements: true }), "error");
  expect(screen.queryByTestId("live-web-view", { includeHiddenElements: true })).toBeNull();
  await view.rerender(liveFace(glass));
  expect(screen.getByTestId("live-web-view", { includeHiddenElements: true })).toBeTruthy();
});

test("live playback admits two large faces and promotes the next one", async () => {
  const view = await render(
    <>
      <BotAvatar key="fluffy" size={80} motion="live" look={fluffy} />
      <BotAvatar key="glass" size={80} motion="live" look={glass} />
      <BotAvatar key="waiting" size={64} motion="live" look={fluffy} />
      <BotAvatar key="small" size={63} motion="live" look={glass} />
    </>,
  );
  expect(screen.getAllByTestId("live-web-view", { includeHiddenElements: true })).toHaveLength(2);
  await view.rerender(
    <>
      <BotAvatar key="glass" size={80} motion="live" look={glass} />
      <BotAvatar key="waiting" size={64} motion="live" look={fluffy} />
      <BotAvatar key="small" size={63} motion="live" look={glass} />
    </>,
  );
  expect(screen.getAllByTestId("live-web-view", { includeHiddenElements: true })).toHaveLength(2);
});

test("a cached material still can paint without mounting a WebView", async () => {
  mockDiskPng = "iVBORw0KGgo=";
  try {
    await render(<BotAvatar size={32} look={{ ...glass, color: "#4973e2" }} />);
    await waitFor(() => expect(materialPicture).toHaveBeenCalled());
    expect(screen.queryByTestId("still-web-view", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("live-web-view", { includeHiddenElements: true })).toBeNull();
  } finally {
    mockDiskPng = undefined;
  }
});
