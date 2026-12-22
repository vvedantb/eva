"""Harbor agent that runs one Claude turn through Eva's production SDK options."""

import json
import shlex
from pathlib import Path, PurePosixPath
from typing import override

from pydantic import Field

from harbor.agents.installed.base import with_prompt_template
from harbor.agents.installed.claude_code import ClaudeCode, ClaudeCodeOptions
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

DIST_DIR = Path(__file__).resolve().parent / "dist"
ALL_LAYERS = "system,wrapper,mcp,skills"
NODE_VERSION = "22.12.0"
REMOTE_ROOT = PurePosixPath("/opt/eva-bench")
REMOTE_NODE = REMOTE_ROOT / "node"
REMOTE_DIST = REMOTE_ROOT / "dist"
STREAM_FILE = "claude-code.txt"


def dist_file(name: str) -> Path:
    path = DIST_DIR / name
    if not path.is_file():
        raise RuntimeError(
            f"{path} is missing. Build it with "
            "`node packages/backend/scripts/build-bench-runner.mjs`."
        )
    return path


def read_pins() -> dict[str, str]:
    pins: dict[str, str] = json.loads(dist_file("pins.json").read_text())
    return pins


class EvaOptions(ClaudeCodeOptions):
    layers: str = Field(
        default=ALL_LAYERS,
        description="Comma list of Eva layers to turn on: system, wrapper, mcp, skills.",
    )


class EvaAgent(ClaudeCode):
    options_model = EvaOptions
    options: EvaOptions

    @staticmethod
    @override
    def name() -> str:
        return "eva"

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        await super().install(environment)
        sdk = f"@anthropic-ai/claude-agent-sdk@{read_pins()['agentSdkVersion']}"
        node_dir = shlex.quote(REMOTE_NODE.as_posix())
        await self.exec_as_root(
            environment,
            command=(
                "set -eu; "
                f"if [ ! -x {node_dir}/bin/node ]; then "
                'case "$(uname -m)" in x86_64) arch=x64;; aarch64|arm64) arch=arm64;; '
                '*) echo "eva-bench: unsupported arch $(uname -m)" >&2; exit 1;; esac; '
                "if [ -f /etc/alpine-release ]; then "
                "base=https://unofficial-builds.nodejs.org/download/release; libc=-musl; "
                "else base=https://nodejs.org/dist; libc=; fi; "
                f"mkdir -p {node_dir}; "
                f'curl -fsSL "$base/v{NODE_VERSION}/node-v{NODE_VERSION}-linux-$arch$libc.tar.gz"'
                f" | tar -xz -C {node_dir} --strip-components=1; "
                "fi; "
                f'PATH={node_dir}/bin:"$PATH" npm install -g --no-fund --no-audit {sdk}'
            ),
        )

    @override
    async def configure(self, environment: BaseEnvironment) -> None:
        await super().configure(environment)
        dist_file("eva-bench-runner.mjs")
        await self.exec_as_root(
            environment, command=f"mkdir -p {shlex.quote(REMOTE_DIST.as_posix())}"
        )
        await environment.upload_dir(DIST_DIR, REMOTE_DIST.as_posix())
        await self.exec_as_root(
            environment, command=f"chmod -R a+rX {shlex.quote(REMOTE_ROOT.as_posix())}"
        )

    @override
    @with_prompt_template
    async def run(
        self, instruction: str, environment: BaseEnvironment, context: AgentContext
    ) -> None:
        model = self._resolved_model_name()
        if not model:
            raise ValueError("The eva agent needs a model (-m anthropic/<model>).")
        logs = self.environment_logs_dir
        instruction_path = (logs / "instruction.md").as_posix()
        await self._upload_config_text(
            environment,
            content=instruction,
            remote_path=instruction_path,
            filename="instruction.md",
        )
        env = self._resolve_auth_env()
        env.update(
            {
                "AI_MODEL": f"claude:{model}",
                "EVA_BENCH_LAYERS": self.options.layers,
                "EVA_BENCH_INSTRUCTION_FILE": instruction_path,
                "EVA_BENCH_OUTPUT_FILE": (logs / STREAM_FILE).as_posix(),
                "CLAUDE_RUNTIME_CONFIG_DIR": (logs / "sessions").as_posix(),
            }
        )
        if self.options.reasoning_effort:
            env["AI_REASONING_EFFORT"] = self.options.reasoning_effort
        runner = shlex.quote((REMOTE_DIST / "eva-bench-runner.mjs").as_posix())
        node = shlex.quote((REMOTE_NODE / "bin" / "node").as_posix())
        await self.exec_as_agent(
            environment,
            command=(
                'export PATH="$HOME/.local/bin:$PATH"; '
                'mkdir -p "$CLAUDE_RUNTIME_CONFIG_DIR"; '
                f"{node} {runner} 2>&1 | tee {shlex.quote((logs / 'eva-runner.txt').as_posix())}"
            ),
            env=env,
        )

    @override
    def populate_context_post_run(self, context: AgentContext) -> None:
        super().populate_context_post_run(context)
        if context.n_output_tokens is not None:
            return
        stream = self.logs_dir / STREAM_FILE
        if not stream.is_file():
            return
        for line in stream.read_text(encoding="utf-8").splitlines():
            if not line.startswith("{"):
                continue
            message = json.loads(line)
            if message.get("type") != "result":
                continue
            usage = message.get("usage") or {}
            cached = usage.get("cache_read_input_tokens") or 0
            context.n_input_tokens = (
                (usage.get("input_tokens") or 0)
                + cached
                + (usage.get("cache_creation_input_tokens") or 0)
            )
            context.n_cache_tokens = cached
            context.n_output_tokens = usage.get("output_tokens") or 0
            context.cost_usd = message.get("total_cost_usd")
