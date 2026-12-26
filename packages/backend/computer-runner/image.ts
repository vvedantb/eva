const NODE_VERSION = "v24.24.0";

const PACKAGES = [
  "bash ca-certificates curl gnupg git git-lfs sudo jq ripgrep fd-find tmux",
  "python3 python3-pip python3-venv build-essential pkg-config",
  "unzip zip xz-utils file less procps psmisc lsof iproute2 openssh-client",
  "tigervnc-standalone-server tigervnc-common x11-utils x11-xserver-utils",
  "xterm dbus-x11 ffmpeg fonts-liberation fonts-noto-color-emoji",
];

/** What every local chat starts from. Each computer builds it once. */
export const DOCKERFILE = `
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update && apt-get install -y --no-install-recommends ${PACKAGES.join(" ")} && rm -rf /var/lib/apt/lists/*
RUN arch=$(dpkg --print-architecture | sed s/amd64/x64/) \\
 && curl -fsSL https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-$arch.tar.xz | tar -xJ -C /usr/local --strip-components=1 --no-same-owner \\
 && corepack enable && ln -sf "$(command -v fdfind)" /usr/local/bin/fd
RUN mkdir -p -m 755 /etc/apt/keyrings \\
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/github.gpg \\
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/github.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \\
 && apt-get update && apt-get install -y --no-install-recommends gh && rm -rf /var/lib/apt/lists/*
RUN if [ "$(dpkg --print-architecture)" = amd64 ]; then \\
      curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb \\
      && apt-get update && apt-get install -y /tmp/chrome.deb && rm -rf /tmp/chrome.deb /var/lib/apt/lists/*; fi
RUN python3 -m pip install --break-system-packages websockify \\
 && git clone -q --depth 1 https://github.com/novnc/noVNC.git /opt/novnc
RUN npm install -g @anthropic-ai/claude-code @openai/codex agent-browser && npm cache clean --force
RUN useradd -m -s /bin/bash vercel-sandbox \\
 && echo 'vercel-sandbox ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/eva && chmod 440 /etc/sudoers.d/eva \\
 && git lfs install --system \\
 && install -d -o vercel-sandbox -g vercel-sandbox /vercel /vercel/sandbox /tmp/repo /home/eva \\
 && install -d -m 1777 /tmp/.X11-unix
WORKDIR /vercel/sandbox
CMD ["sleep", "infinity"]
`;
