import argparse
import json
import os
from pathlib import Path
from zipfile import ZipFile

BUDGETS = json.loads(Path(__file__).with_name("apk-budgets.json").read_text())

parser = argparse.ArgumentParser()
parser.add_argument("app", choices=BUDGETS)
parser.add_argument("apk", type=Path)
parser.add_argument("--report-only", action="store_true")
parser.add_argument("--build-seconds", type=int)
args = parser.parse_args()
if args.build_seconds is not None and args.build_seconds <= 0:
    parser.error("--build-seconds must be positive")
size = args.apk.stat().st_size
with ZipFile(args.apk) as apk:
    fonts = sum(f.compress_size for f in apk.infolist() if f.filename.endswith((".ttf", ".otf")))
    bundle = apk.getinfo("assets/index.android.bundle").compress_size
    libraries = [f for f in apk.infolist() if f.filename.startswith("lib/") and f.filename.endswith(".so")]
    architectures = {f.filename.split("/")[1] for f in libraries}
    native = sum(f.compress_size for f in libraries)
baseline = BUDGETS[args.app]["bytes"]
summary = (
    f"{args.app} APK {size:,} bytes ({size - baseline:+,} vs previous release baseline). "
    f"Compressed fonts {fonts:,}, JS {bundle:,}, native libraries {native:,} bytes."
)
if args.build_seconds is not None:
    reference = BUDGETS[args.app]["buildSeconds"]
    limit = reference * 7 // 5
    summary += f" Signed build {args.build_seconds}s (reference {reference}s, limit {limit}s)."
print(summary)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as report:
        print(summary, file=report)
if not args.report_only and architectures != {"arm64-v8a"}:
    raise SystemExit(f"Expected only arm64-v8a libraries, got {sorted(architectures)}")
if not args.report_only and (size > baseline + 4096 or fonts > 600 * 1024):
    raise SystemExit("APK or font budget exceeded. Check new dependencies and icon imports.")
if not args.report_only and args.build_seconds is not None:
    if args.build_seconds > limit:
        raise SystemExit(f"{args.app} signed build exceeded {limit}s. Inspect Gradle and cache timings.")
    if args.build_seconds * 4 > reference * 5:
        print(f"::warning::{args.app} signed build took over 25% longer than its reference ({reference}s).")
