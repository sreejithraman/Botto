import type { BottoService, DownloadedFile, OutputFile } from "@botto/core/contract";
import { previewKind } from "@botto/core/presentation";
import { space } from "@botto/core/tokens";
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { textStyle } from "../design/fonts";
import { Action, Detail, errorMessage, Section, useBotColors } from "./ui";

export function Outputs({ service, botName, connected }: {
  readonly service: BottoService;
  readonly botName: string;
  readonly connected: boolean;
}) {
  const [files, setFiles] = useState<readonly OutputFile[]>();
  const [openPath, setOpenPath] = useState<string>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!connected) return;
    let current = true;
    setError(undefined);
    void service.listOutputs().then(
      (listed) => { if (current) setFiles(listed.filter(({ relativePath }) => isOutputPath(relativePath))); },
      (failure: unknown) => { if (current) setError(errorMessage(failure)); },
    );
    return () => { current = false; };
  }, [service, connected, attempt]);

  return (
    <Section title={`Made by ${botName}`}>
      {files === undefined && !error && <Detail>{connected ? "Loading files…" : "Connect to load files."}</Detail>}
      {files?.length === 0 && <Detail>No files yet.</Detail>}
      {files?.map((file) => (
        <View key={file.relativePath} style={{ gap: space[2] }}>
          <Action label={file.name} expanded={openPath === file.relativePath} onPress={() => setOpenPath(openPath === file.relativePath ? undefined : file.relativePath)} />
          {openPath === file.relativePath && <OutputPreview service={service} output={file} connected={connected} />}
        </View>
      ))}
      {error && (
        <>
          <Detail error>{error}</Detail>
          <Action label="Retry files" disabled={!connected} onPress={() => setAttempt((value) => value + 1)} />
        </>
      )}
    </Section>
  );
}

export function isOutputPath(path: string): boolean {
  return path.startsWith("outputs/") && !/[\\:\0]/u.test(path)
    && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

export function OutputPreview({ service, output, connected }: {
  readonly service: BottoService;
  readonly output: OutputFile;
  readonly connected: boolean;
}) {
  const colors = useBotColors();
  const [file, setFile] = useState<DownloadedFile>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string>();
  const sharingRef = useRef(false);
  const visible = useRef(false);
  const path = output.relativePath;

  useEffect(() => {
    visible.current = true;
    return () => { visible.current = false; };
  }, []);

  useEffect(() => {
    if (!connected || file) return;
    let current = true;
    setError(undefined);
    void service.downloadOutput(path).then(
      (downloaded) => { if (current) setFile(downloaded); },
      (failure: unknown) => { if (current) setError(errorMessage(failure)); },
    );
    return () => { current = false; };
  }, [service, path, connected, attempt, file]);

  async function share(downloaded: DownloadedFile) {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    setShareError(undefined);
    let directory: Directory | undefined;
    try {
      directory = new Directory(Paths.cache, `botto-output-${randomUUID()}`);
      // Use the listed path's last component, already checked to be a relative workspace path.
      const name = path.slice(path.lastIndexOf("/") + 1);
      const local = new File(directory, name);
      directory.create();
      await local.write(downloaded.data);
      if (visible.current) await shareAsync(local.uri);
    } catch (failure) {
      if (visible.current) setShareError(errorMessage(failure));
    } finally {
      try {
        if (directory?.exists) directory.delete();
      } catch (failure) {
        if (visible.current) setShareError(errorMessage(failure));
      } finally {
        sharingRef.current = false;
        if (visible.current) setSharing(false);
      }
    }
  }

  if (error) {
    return (
      <>
        <Detail error>{error}</Detail>
        <Action label="Retry file" disabled={!connected} onPress={() => setAttempt((value) => value + 1)} />
      </>
    );
  }
  if (!file) return <Detail>{connected ? "Opening file…" : "Connect to open this file."}</Detail>;

  const kind = previewKind(file.name, file.mimeType);
  const text = kind === "text" || kind === "markdown" || kind === "code" ? new TextDecoder().decode(file.data) : undefined;
  return (
    <>
      {text === "" && <Detail>This file is empty.</Detail>}
      {text && <Text selectable style={[textStyle("body"), { color: colors.ink }]}>{text}</Text>}
      <Action label={sharing ? "Sharing…" : "Share file"} disabled={sharing} onPress={() => void share(file)} />
      {shareError && <Detail error>{shareError}</Detail>}
    </>
  );
}
