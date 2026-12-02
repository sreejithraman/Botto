import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, StyleSheet, View } from "react-native";
import { LinkField, PasteLink } from "./pairingFields";
import { SetupButton, SetupNotice, SetupPage, SetupText } from "./setupUI";

export function PairingScanner({ onScan, onClose }: {
  onScan: (value: string) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [active, setActive] = useState(AppState.currentState !== "background");
  const [cameraUnavailable, setCameraUnavailable] = useState(false);
  const [input, setInput] = useState("");
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<string>();
  const live = useRef(false);
  const delivered = useRef(false);
  const importing = useRef(false);
  const asked = useRef(false);

  useEffect(() => {
    live.current = true;
    const subscription = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
      if (state === "active") void getPermission().catch(() => setCameraUnavailable(true));
    });
    return () => {
      live.current = false;
      subscription.remove();
    };
  }, [getPermission]);

  useEffect(() => {
    if (permission?.status !== "undetermined" || !active || asked.current) return;
    asked.current = true;
    void requestPermission().catch(() => setCameraUnavailable(true));
  }, [active, permission, requestPermission]);

  function deliver(value: string) {
    if (!live.current || delivered.current || !value.trim()) return;
    delivered.current = true;
    onScan(value);
  }

  async function importPhoto() {
    if (importing.current) return;
    importing.current = true;
    setReading(true);
    setMessage(undefined);
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"] });
      if (result.canceled || !live.current || delivered.current) return;
      const photo = result.assets[0];
      if (!photo) return;
      if (photo.fileSize !== undefined && photo.fileSize > 20 * 1024 * 1024) {
        setMessage("Choose a QR image smaller than 20 MB.");
        return;
      }
      const matches = await scanFromURLAsync(photo.uri, ["qr"]);
      const codes = [...new Set(matches.map(({ data }) => data).filter(Boolean))];
      if (!live.current || delivered.current) return;
      if (codes.length === 1) deliver(codes[0]!);
      else setMessage(codes.length > 1
        ? "This image has several QR codes. Crop it to one connection code and try again."
        : "No QR code found. Try a clearer image or paste the address.");
    } catch {
      if (live.current) setMessage("Couldn’t read this image. Try another image or paste the address.");
    } finally {
      importing.current = false;
      if (live.current) setReading(false);
    }
  }

  const showsCamera = permission?.granted && active && !cameraUnavailable && !reading;
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SetupPage>
        <View style={{ gap: 16 }}>
          <SetupText kind="title2">Scan your Mac’s code</SetupText>
          <SetupButton label="Cancel" kind="secondary" onPress={onClose} />
          {showsCamera ? (
            <View style={styles.camera}>
              <CameraView style={StyleSheet.absoluteFill} accessibilityLabel="QR connection code camera"
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onMountError={() => setCameraUnavailable(true)}
                onBarcodeScanned={({ data }) => deliver(data)} />
            </View>
          ) : (
            <SetupText kind="callout" tone="inkSecondary">
              {permission && !permission.granted || cameraUnavailable
                ? "Camera access is unavailable. Paste a pairing link or import a QR image."
                : "Checking camera availability…"}
            </SetupText>
          )}
          {permission?.status === "denied" &&
            <SetupButton label="Open Camera Settings" kind="secondary" onPress={() => {
              void Linking.openSettings().catch(() => setMessage("Couldn’t open Camera Settings."));
            }} />}
          <SetupText kind="footnote" tone="inkSecondary">
            Point at the code in Botto’s Pair Phone window on your Mac. You’ll review the address before connecting.
          </SetupText>
          <SetupText kind="title3">Paste or enter a pairing link</SetupText>
          <LinkField label="Pairing link" value={input} onChangeText={setInput} />
          <View style={{ alignItems: "center" }}><PasteLink onPaste={setInput} /></View>
          <SetupButton label="Review Address" kind="secondary" onPress={() => deliver(input)} disabled={!input.trim()} />
          <SetupText kind="title3">QR image</SetupText>
          <SetupButton label={reading ? "Reading QR image…" : "Import QR Image"} kind="secondary"
            disabled={reading} onPress={() => void importPhoto()} />
          {message && <SetupNotice message={message} />}
        </View>
      </SetupPage>
    </Modal>
  );
}

const styles = StyleSheet.create({ camera: { height: 280, borderRadius: 20, overflow: "hidden" } });
