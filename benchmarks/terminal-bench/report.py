"""Summarise Harbor job directories as a markdown table per arm."""

import argparse
import math
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from statistics import mean

from harbor.models.trial.result import TimingInfo, TrialResult

HERE = Path(__file__).resolve().parent
BASELINE = "vanilla"
FOCUS = "eva"


@dataclass(frozen=True)
class Trial:
    task: str
    reward: float
    error: str | None
    cost_usd: float | None
    input_tokens: int | None
    output_tokens: int | None
    cache_tokens: int | None
    agent_seconds: float | None

    @property
    def passed(self) -> bool:
        return self.reward >= 1.0


def seconds(timing: TimingInfo | None) -> float | None:
    if timing is None or timing.started_at is None or timing.finished_at is None:
        return None
    return (timing.finished_at - timing.started_at).total_seconds()


def load_trial(path: Path) -> Trial | None:
    result = TrialResult.model_validate_json(path.read_text())
    if result.finished_at is None:
        return None
    rewards = result.verifier_result.rewards if result.verifier_result else None
    context = result.agent_result
    return Trial(
        task=result.task_name,
        reward=float((rewards or {}).get("reward", 0)),
        error=result.exception_info.exception_type if result.exception_info else None,
        cost_usd=context.cost_usd if context else None,
        input_tokens=context.n_input_tokens if context else None,
        output_tokens=context.n_output_tokens if context else None,
        cache_tokens=context.n_cache_tokens if context else None,
        agent_seconds=seconds(result.agent_execution),
    )


def job_dirs(paths: list[Path]) -> list[Path]:
    jobs: list[Path] = []
    for path in paths:
        if (path / "config.json").is_file():
            jobs.append(path)
        elif path.is_dir():
            jobs += sorted(child for child in path.iterdir() if (child / "config.json").is_file())
    return jobs


def load_arms(paths: list[Path]) -> dict[str, list[Trial]]:
    arms: dict[str, list[Trial]] = defaultdict(list)
    for job in job_dirs(paths):
        arm = job.name.split("__")[0]
        for result_path in sorted(job.glob("*/result.json")):
            trial = load_trial(result_path)
            if trial is not None:
                arms[arm].append(trial)
    return arms


def wilson(passes: int, n: int) -> tuple[float, float]:
    if n == 0:
        return 0.0, 0.0
    z = 1.96
    p = passes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def avg(values: list[float | int | None]) -> float | None:
    present = [value for value in values if value is not None]
    return mean(present) if present else None


def fmt(value: float | None, pattern: str) -> str:
    return "n/a" if value is None else format(value, pattern)


def pass_rate(trials: list[Trial]) -> float:
    return sum(trial.passed for trial in trials) / len(trials) if trials else 0.0


def arm_table(arms: dict[str, list[Trial]]) -> list[str]:
    baseline = arms.get(BASELINE)
    rows = [
        "| arm | trials | passes | pass rate (95% CI) | Δ vs vanilla | errors | timeouts "
        "| mean cost $ | mean input tok | mean output tok | mean cache tok | mean agent min |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for arm, trials in sorted(arms.items(), key=lambda item: (item[0] != BASELINE, item[0])):
        passes = sum(trial.passed for trial in trials)
        low, high = wilson(passes, len(trials))
        delta = (
            f"{(pass_rate(trials) - pass_rate(baseline)) * 100:+.1f} pp"
            if baseline and arm != BASELINE
            else "–"
        )
        errors = sum(trial.error is not None for trial in trials)
        timeouts = sum("Timeout" in (trial.error or "") for trial in trials)
        minutes = avg([trial.agent_seconds for trial in trials])
        rows.append(
            f"| {arm} | {len(trials)} | {passes} "
            f"| {pass_rate(trials) * 100:.1f}% ({low * 100:.1f}–{high * 100:.1f}%) | {delta} "
            f"| {errors} | {timeouts} "
            f"| {fmt(avg([t.cost_usd for t in trials]), '.3f')} "
            f"| {fmt(avg([t.input_tokens for t in trials]), ',.0f')} "
            f"| {fmt(avg([t.output_tokens for t in trials]), ',.0f')} "
            f"| {fmt(avg([t.cache_tokens for t in trials]), ',.0f')} "
            f"| {fmt(minutes / 60 if minutes is not None else None, '.1f')} |"
        )
    return rows


def by_task(trials: list[Trial]) -> dict[str, list[Trial]]:
    tasks: dict[str, list[Trial]] = defaultdict(list)
    for trial in trials:
        tasks[trial.task].append(trial)
    return tasks


def disagreements(arms: dict[str, list[Trial]]) -> list[str]:
    if FOCUS not in arms or BASELINE not in arms:
        return [f"(needs both `{FOCUS}` and `{BASELINE}` arms)"]
    focus, baseline = by_task(arms[FOCUS]), by_task(arms[BASELINE])
    lines: list[str] = []
    for task in sorted(focus.keys() & baseline.keys()):
        if pass_rate(focus[task]) != pass_rate(baseline[task]):
            lines.append(
                f"- {task}: {FOCUS} {sum(t.passed for t in focus[task])}/{len(focus[task])}, "
                f"{BASELINE} {sum(t.passed for t in baseline[task])}/{len(baseline[task])}"
            )
    return lines or ["- none"]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "paths",
        nargs="*",
        type=Path,
        default=[HERE / "jobs"],
        help="Job directories, or folders of job directories (default: ./jobs).",
    )
    arms = load_arms(parser.parse_args().paths)
    if not arms:
        raise SystemExit("No finished trials found.")
    print("\n".join(arm_table(arms)))
    print(f"\nTasks where `{FOCUS}` and `{BASELINE}` disagree:")
    print("\n".join(disagreements(arms)))
    print("\nErrored trials count as reward 0. The interval treats trials as independent.")


if __name__ == "__main__":
    main()
