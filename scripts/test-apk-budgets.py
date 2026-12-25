import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from subprocess import run
from zipfile import ZipFile

SCRIPT = Path(__file__).with_name("bench-apk.py")
APP = "eva"
BUDGET = json.loads(SCRIPT.with_name("apk-budgets.json").read_text())[APP]
REFERENCE = BUDGET["buildSeconds"]


class ReleaseBudgets(unittest.TestCase):
    def check_apk(self, *args, abi="arm64-v8a", font_bytes=0, apk_bytes=0, expected=0):
        with tempfile.TemporaryDirectory() as directory:
            apk = Path(directory) / "release.apk"
            with ZipFile(apk, "w") as archive:
                archive.writestr("assets/index.android.bundle", b"test")
                archive.writestr(f"lib/{abi}/test.so", b"test")
                archive.writestr("assets/font.ttf", bytes(font_bytes))
            if apk_bytes:
                content = apk.read_bytes()
                with apk.open("wb") as output:
                    output.seek(apk_bytes - len(content))
                    output.write(content)
            result = run(
                [sys.executable, SCRIPT, APP, apk, *args],
                capture_output=True, text=True, env={**os.environ, "GITHUB_STEP_SUMMARY": ""},
            )
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        return result.stdout + result.stderr

    def test_build_budget(self):
        limit = REFERENCE * 7 // 5
        self.assertNotIn("::warning::", self.check_apk("--build-seconds", str(REFERENCE)))
        self.assertIn("::warning::", self.check_apk("--build-seconds", str(limit)))
        self.assertIn("exceeded", self.check_apk("--build-seconds", str(limit + 1), expected=1))
        self.check_apk("--build-seconds", "0", expected=2)
        self.check_apk("--build-seconds", "", expected=2)
        self.check_apk("--report-only", "--build-seconds", str(limit + 1))

    def test_packaging(self):
        limit = BUDGET["bytes"] + 4096
        self.check_apk(apk_bytes=limit)
        self.assertIn("budget exceeded", self.check_apk(apk_bytes=limit + 1, expected=1))
        self.assertIn("arm64", self.check_apk(abi="x86_64", expected=1))
        self.assertIn("budget exceeded", self.check_apk(font_bytes=600 * 1024 + 1, expected=1))


if __name__ == "__main__":
    unittest.main()
