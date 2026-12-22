export const DOCKER_STALE_RUNTIME_PATHS = [
  "/var/run/docker.pid",
  "/var/run/docker.sock",
  "/run/docker/containerd/containerd.pid",
  "/run/docker/containerd/containerd.sock",
  "/run/docker/containerd/containerd.sock.ttrpc",
  "/run/docker/containerd/containerd-debug.sock",
] as const;

export function buildDockerInfoWaitLoop(attempts: number): string {
  return `for i in $(seq 1 ${attempts}); do docker info >/dev/null 2>&1 && break; sleep 1; done`;
}

export function buildDockerdBackgroundStart(): string {
  return "sudo setsid dockerd </dev/null >/tmp/dockerd.log 2>&1 &";
}

export function buildDockerSockPerms(): string {
  return "sudo chmod 666 /var/run/docker.sock 2>/dev/null || true";
}

export function buildDockerdStaleRuntimeCleanup(ignoreErrors = false): string {
  const suffix = ignoreErrors ? " || true" : "";
  return `sudo rm -f ${DOCKER_STALE_RUNTIME_PATHS.join(" ")} 2>/dev/null${suffix}`;
}

export function buildDockerBootstrapLock(waitSeconds: number): string[] {
  return [
    `exec 9>/tmp/eva-docker-bootstrap.lock`,
    `flock -w ${waitSeconds} 9 || true`,
    'if docker info >/dev/null 2>&1; then echo "bootstrap-docker:already-running"; exit 0; fi',
  ];
}

export function buildDockerdProcessCleanup(ignoreErrors = false): string[] {
  const suffix = ignoreErrors ? " || true" : "";
  return [
    `sudo pkill -9 dockerd 2>/dev/null${suffix}`,
    `sudo pkill -9 containerd 2>/dev/null${suffix}`,
  ];
}

export function buildSeedRunDockerStartCommand(): string {
  return (
    `docker info >/dev/null 2>&1 || ${buildDockerdBackgroundStart()} ` +
    `${buildDockerInfoWaitLoop(60)}; ${buildDockerSockPerms()}; ` +
    `docker info >/dev/null 2>&1 || { echo "SEEDRUN-FAILED:docker-start"; exit 1; }`
  );
}
