"""Run Terminal-Bench 2.0 with vanilla Claude Code and Eva layer ablations."""

import argparse
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from eva_agent import ALL_LAYERS, read_pins

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1] / "packages" / "backend"
DATASET = "terminal-bench@2.0"
EVA_AGENT = "eva_agent:EvaAgent"
EFFORTS = ("low", "medium", "high", "xhigh", "max")


def without(layer: str) -> str:
    return ",".join(name for name in ALL_LAYERS.split(",") if name != layer)


ARMS: dict[str, tuple[str, str | None]] = {
    "vanilla": ("claude-code", None),
    "eva": (EVA_AGENT, ALL_LAYERS),
    "eva-no-system": (EVA_AGENT, without("system")),
    "eva-no-wrapper": (EVA_AGENT, without("wrapper")),
    "eva-no-mcp": (EVA_AGENT, without("mcp")),
    "eva-no-skills": (EVA_AGENT, without("skills")),
    "eva-sdk-only": (EVA_AGENT, ""),
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--arms",
        default=",".join(ARMS),
        help=f"Comma list of arms (default: all). Choices: {', '.join(ARMS)}.",
    )
    parser.add_argument(
        "--model",
        help="Claude model id or alias. Default: Eva's DEFAULT_AI_MODEL.",
    )
    parser.add_argument(
        "--effort",
        choices=EFFORTS,
        help="Reasoning effort for every arm. Default: the CLI default.",
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help=f"Whole {DATASET}, 5 trials per task, leaderboard rules.",
    )
    parser.add_argument("--n-concurrent", type=int, default=1)
    parser.add_argument(
        "--no-resource-limits",
        action="store_true",
        help="Do not enforce task CPU and memory limits (hosts without cgroup limits). Breaks leaderboard rules.",
    )
    parser.add_argument("--jobs-dir", type=Path, default=HERE / "jobs")
    args = parser.parse_args()
    unknown = set(args.arms.split(",")) - ARMS.keys()
    if unknown:
        parser.error(f"unknown arms: {', '.join(sorted(unknown))}")
    return args


def subset_tasks() -> list[str]:
    lines = (HERE / "subset.txt").read_text().splitlines()
    return [line.strip() for line in lines if line.strip()]


def harbor_command(
    args: argparse.Namespace, arm: str, model: str, cli_version: str, stamp: str
) -> list[str]:
    agent, layers = ARMS[arm]
    command = [
        str(Path(sys.executable).parent / "harbor"),
        "run",
        "--yes",
        "-d", DATASET,
        "-a", agent,
        "-m", f"anthropic/{model}",
        "--ak", f"version={cli_version}",
        "-k", "5" if args.full else "3",
        "-n", str(args.n_concurrent),
        "-o", str(args.jobs_dir),
        "--job-name", f"{arm}__{stamp}",
    ]
    if layers is not None:
        command += ["--ak", f"layers={layers}"]
    if args.effort:
        command += ["--effort", args.effort]
    if args.no_resource_limits:
        command += ["--cpus", "ignore", "--memory", "ignore"]
    if not args.full:
        for task in subset_tasks():
            command += ["-i", task]
    return command


def main() -> int:
    args = parse_args()
    if not (os.environ.get("CLAUDE_CODE_OAUTH_TOKEN") or os.environ.get("ANTHROPIC_API_KEY")):
        print(
            "Set CLAUDE_CODE_OAUTH_TOKEN (preferred) or ANTHROPIC_API_KEY first.",
            file=sys.stderr,
        )
        return 2
    subprocess.run(["node", "scripts/build-bench-runner.mjs"], cwd=BACKEND, check=True)
    pins = read_pins()
    model = args.model or pins["defaultModel"].removeprefix("claude:")
    stamp = datetime.now().strftime("%Y-%m-%d__%H-%M-%S")
    env = {**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, [str(HERE), os.environ.get("PYTHONPATH")]))}
    failed: list[str] = []
    for arm in args.arms.split(","):
        command = harbor_command(args, arm, model, pins["claudeCodeVersion"], stamp)
        print(f"\n== {arm}: {' '.join(command)}", flush=True)
        if subprocess.run(command, cwd=HERE, env=env).returncode != 0:
            failed.append(arm)
    print(f"\nJobs in {args.jobs_dir}. Report: uv run python report.py {args.jobs_dir}")
    if failed:
        print(f"harbor failed for: {', '.join(failed)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
