from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import unittest


PREPARE = Path(__file__).resolve().parents[2] / "Mobile/scripts/prepare-ci-simulator-provider.sh"
PROVIDER = """internal import ExpoModulesCore
let modules = [
  ApplicationModule.self,
  SQLiteModule.self,
  BottoDemoLaunchModule.self,
  BottoFilesModule.self,
  BottoRichContentModule.self,
]
"""


class ExpoProviderTests(unittest.TestCase):
    def test_retries_scan_timeout_and_reuses_the_validated_provider(self):
        with TemporaryDirectory() as directory:
            ios = Path(directory)
            support = ios / "Pods/Target Support Files/Pods-Botto"
            support.mkdir(parents=True)
            generator = support / "expo-configure-project.sh"
            generated = support / "ExpoModulesProvider.swift"
            cached = ios / "cache/ExpoModulesProvider.swift"
            generator.write_text("""#!/bin/bash
if [ ! -e attempted ]; then
  touch attempted
  echo 'warning: `ExpoModulesMacros scan-modules` timed out after 5000 ms.' >&2
  exit 1
fi
cat > "$PODS_ROOT/Target Support Files/Pods-Botto/ExpoModulesProvider.swift" <<'EOF'
""" + PROVIDER + "EOF\n")
            command = ["bash", str(PREPARE), str(cached)]
            result = subprocess.run(command, cwd=ios, capture_output=True, text=True, timeout=12)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("retrying", result.stdout)
            self.assertEqual(generated.read_text(), PROVIDER)
            self.assertEqual(cached.read_text(), PROVIDER)

            generator.unlink()
            generated.unlink()
            result = subprocess.run(command, cwd=ios, capture_output=True, text=True, timeout=12)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(generated.read_text(), PROVIDER)

    def test_missing_provider_class_is_named_and_does_not_enter_the_cache(self):
        for module in ("SQLiteModule", "BottoFilesModule", "BottoRichContentModule"):
            with self.subTest(module=module), TemporaryDirectory() as directory:
                ios = Path(directory)
                support = ios / "Pods/Target Support Files/Pods-Botto"
                support.mkdir(parents=True)
                provider = PROVIDER.replace(f"  {module}.self,\n", "")
                (support / "expo-configure-project.sh").write_text(
                    "cat > \"$PODS_ROOT/Target Support Files/Pods-Botto/ExpoModulesProvider.swift\" <<'EOF'\n"
                    + provider + "EOF\n"
                )
                cached = ios / "cache/ExpoModulesProvider.swift"
                result = subprocess.run(["bash", str(PREPARE), str(cached)], cwd=ios,
                                        capture_output=True, text=True, timeout=12)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(f"Expo modules provider is missing {module}", result.stderr)
                self.assertFalse(cached.exists())
