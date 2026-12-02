import { requireNativeModule } from "expo";

// The scaffold opens the in-memory demo. Smoke builds require an explicit demo launch.
if (process.env.EXPO_PUBLIC_BOTTO_DEMO_SMOKE === "1") {
  const { isDemoLaunch } = requireNativeModule<{ isDemoLaunch: boolean }>("BottoDemoLaunch");
  if (!isDemoLaunch) throw new Error("Launch the Botto smoke build with --demo. W111 artifact reuse proof.");
}
