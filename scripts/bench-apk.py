import argparse
import os
from pathlib import Path
from zipfile import ZipFile

BASELINES = {
    "eva": 22801626
}

parser = argparse.ArgumentParser()
parser.add_argument("app", choices=BASELINES)
parser.add_argument("apk", type=Path)
parser.add_argument("--report-only", action="store_true")
args = parser.parse_args()
size = args.apk.stat().st_size
with ZipFile(args.apk) as apk:
    fonts = sum(f.compress_size for f in apk.infolist() if f.filename.endswith((".ttf", ".otf")))
    bundle = apk.getinfo("assets/index.android.bundle").compress_size
    native = sum(f.compress_size for f in apk.infolist() if f.filename.endswith(".so"))
baseline = BASELINES[args.app]
summary = (
    f"{args.app} APK {size:,} bytes ({size - baseline:+,} vs previous release baseline). "
    f"Compressed fonts {fonts:,}, JS {bundle:,}, native libraries {native:,} bytes."
)
print(summary)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as report:
        print(summary, file=report)
if not args.report_only and (size > baseline or fonts > 900 * 1024):
    raise SystemExit("APK or font budget exceeded. Check new dependencies and icon imports.")
