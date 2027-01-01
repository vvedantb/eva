import { COREPACK_SANDBOX_ENV } from "../convex/_sandbox/evaEnvFile";
import { INSTALL_DOCKER } from "./chatDocker";
import {
  AGENT_PACKAGES,
  CODE_SERVER_VERSION,
  INSTALL_CLAUDE_PLUGINS,
  LATEST_PACKAGES,
  OPENCODE_PACKAGES,
  PNPM_VERSION,
  SUPABASE_CLI_VERSION,
  YARN_VERSION,
} from "../convex/_sandbox_runtime/agentTools";

const NODE_VERSION = "v24.24.0";

const PACKAGES = [
  "bash ca-certificates curl gnupg git git-lfs sudo jq ripgrep fd-find tmux",
  "python3 python3-pip python3-venv build-essential pkg-config",
  "unzip zip xz-utils file less procps psmisc lsof iproute2 openssh-client",
  "tigervnc-standalone-server tigervnc-common x11-utils x11-xserver-utils",
  "xterm dbus-x11 chromium ffmpeg fonts-liberation fonts-noto-color-emoji",
];

/** What every local chat starts from. Each computer builds it once. */
export const DOCKERFILE = `
FROM debian:trixie
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update && apt-get install -y --no-install-recommends ${PACKAGES.join(" ")} && rm -rf /var/lib/apt/lists/*
RUN arch=$(dpkg --print-architecture | sed s/amd64/x64/) \\
 && curl -fsSL https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-$arch.tar.xz | tar -xJ -C /usr/local --strip-components=1 --no-same-owner \\
 && ln -sf "$(command -v fdfind)" /usr/local/bin/fd \\
 && useradd -m -s /bin/bash vercel-sandbox && chown -R vercel-sandbox: /usr/local
RUN mkdir -p -m 755 /etc/apt/keyrings \\
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/github.gpg \\
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/github.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \\
 && apt-get update && apt-get install -y --no-install-recommends gh && rm -rf /var/lib/apt/lists/*${INSTALL_DOCKER}
RUN curl -fsSL https://github.com/supabase/cli/releases/download/v${SUPABASE_CLI_VERSION}/supabase_linux_$(dpkg --print-architecture).tar.gz | tar -xz -C /usr/bin supabase
RUN python3 -m pip install --break-system-packages websockify \\
 && git clone -q --depth 1 https://github.com/novnc/noVNC.git /opt/novnc
RUN curl -fsSL -o /tmp/code-server.deb https://github.com/coder/code-server/releases/download/v${CODE_SERVER_VERSION}/code-server_${CODE_SERVER_VERSION}_$(dpkg --print-architecture).deb \\
 && dpkg -i /tmp/code-server.deb && rm /tmp/code-server.deb
ENV ${Object.entries(COREPACK_SANDBOX_ENV).map(([name, value]) => `${name}=${value}`).join(" ")}
RUN sudo -H --preserve-env -u vercel-sandbox bash -c 'corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate && corepack prepare yarn@${YARN_VERSION} --activate \\
 && npm install -g @anthropic-ai/claude-code @openai/codex ${AGENT_PACKAGES} ${LATEST_PACKAGES} ${OPENCODE_PACKAGES} && npm cache clean --force'
RUN git config --system --add safe.directory '*'; (${INSTALL_CLAUDE_PLUGINS}) || echo "The Claude plugins are missing"; chown -R vercel-sandbox: /home/eva
RUN echo 'vercel-sandbox ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/eva && chmod 440 /etc/sudoers.d/eva \\
 && git lfs install --system \\
 && install -d -o vercel-sandbox -g vercel-sandbox /vercel /vercel/sandbox /tmp/repo /home/eva \\
 && install -d -m 1777 /tmp/.X11-unix
WORKDIR /vercel/sandbox
CMD ["sleep", "infinity"]
`;
