import { spawn, execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, test } from "bun:test";
import {
  buildKillEntityRunnerCmd,
  entityDaemonPaths,
  runnerLockPath,
  runnerPidPath,
} from "../convex/_sandbox_runtime/daemonPaths";
import { killTree } from "./_helpers/killTree";

describe("buildKillEntityRunnerCmd reaps the daemon's process tree", () => {
  const cmd = buildKillEntityRunnerCmd("chatId", "chat123");

  test("walks the tree by parent pid, never by command line", () => {
    expect(cmd).toContain('pgrep -P "$1"');
    expect(cmd).not.toContain("pgrep -f");
    expect(cmd).not.toContain("pkill -f");
    expect(cmd).not.toContain("pkill");
  });

  test("escalates SIGTERM to SIGKILL after waiting for the whole tree to exit", () => {
    expect(cmd).toContain("TERM");
    expect(cmd).toContain("KILL");
    expect(cmd).toContain("seq 1 15");
    expect(cmd).toContain("sleep 0.2");
  });

  test("reaps the entity's pidfile and removes its markers", () => {
    const scoped = entityDaemonPaths("chatId", "chat123");
    expect(cmd).toContain(`reap ${JSON.stringify(scoped.pid)}`);
    const cleanup = cmd.slice(cmd.lastIndexOf("rm -f "));
    for (const marker of [scoped.pid, scoped.opts, scoped.entity]) {
      expect(cleanup).toContain(JSON.stringify(marker));
    }
  });

  test("ends with `true` so a missing daemon is not an exec failure", () => {
    expect(cmd.endsWith("; true")).toBe(true);
  });
});

function hasShellTools(): boolean {
  try {
    execSync("command -v bash && command -v pgrep && command -v setsid", {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

const pidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const processGone = (pid: number): boolean => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2).startsWith("Z");
  } catch {
    return !pidAlive(pid);
  }
};

const goneWithin = async (pid: number, ms: number): Promise<boolean> => {
  for (let waited = 0; waited < ms; waited += 20) {
    if (processGone(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return processGone(pid);
};

const readPid = async (file: string): Promise<number> => {
  for (let i = 0; i < 50; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    try {
      const pid = Number(readFileSync(file, "utf8").trim());
      if (pid > 0) return pid;
    } catch {
    }
  }
  return 0;
};

const bashDescribe = hasShellTools() ? describe : describe.skip;

bashDescribe("the generated command kills a real process tree", () => {
  test("the daemon and its child are both dead once the command returns", async () => {
    const entityId = randomUUID();
    const paths = entityDaemonPaths("testEntityId", entityId);
    const dir = mkdtempSync(join(tmpdir(), "eva-kill-tree-"));
    const script = join(dir, "run-design.mjs");
    const parentPidFile = join(dir, "parent.pid");
    const childPidFile = join(dir, "child.pid");
    writeFileSync(
      script,
      `echo $$ > ${parentPidFile}\nsleep 300 &\necho $! > ${childPidFile}\nwait\n`,
    );

    spawn("setsid", ["bash", script], {
      detached: true,
      stdio: "ignore",
    }).unref();

    let parentPid = 0;
    let childPid = 0;
    try {
      parentPid = await readPid(parentPidFile);
      childPid = await readPid(childPidFile);
      expect(parentPid).toBeGreaterThan(0);
      expect(childPid).toBeGreaterThan(0);
      expect(pidAlive(childPid)).toBe(true);

      writeFileSync(paths.pid, String(parentPid));
      execFileSync(
        "bash",
        ["-c", buildKillEntityRunnerCmd("testEntityId", entityId)],
        { stdio: "ignore", timeout: 10_000 },
      );

      expect(
        pidAlive(parentPid),
        "the command returned before the daemon exited",
      ).toBe(false);
      expect(
        await goneWithin(childPid, 1_000),
        "the daemon's child outlived it and would keep the inherited flock fd held",
      ).toBe(true);
    } finally {
      killTree(parentPid);
      killTree(childPid);
      rmSync(dir, { recursive: true, force: true });
      rmSync(paths.pid, { force: true });
    }
  }, 20_000);

  test("a pidfile whose pid was recycled by an unrelated process is spared", async () => {
    const entityId = randomUUID();
    const paths = entityDaemonPaths("testEntityId", entityId);
    const dir = mkdtempSync(join(tmpdir(), "eva-kill-bystander-"));
    const script = join(dir, "bystander.sh");
    const pidFile = join(dir, "bystander.pid");
    writeFileSync(script, `echo $$ > ${pidFile}\nsleep 300\n`);

    spawn("setsid", ["bash", script], {
      detached: true,
      stdio: "ignore",
    }).unref();

    let bystanderPid = 0;
    try {
      bystanderPid = await readPid(pidFile);
      expect(bystanderPid).toBeGreaterThan(0);

      writeFileSync(paths.pid, String(bystanderPid));
      execFileSync(
        "bash",
        ["-c", buildKillEntityRunnerCmd("testEntityId", entityId)],
        { stdio: "ignore", timeout: 10_000 },
      );

      expect(
        pidAlive(bystanderPid),
        "reap signalled a process that is not a callback runner",
      ).toBe(true);
    } finally {
      killTree(bystanderPid);
      rmSync(dir, { recursive: true, force: true });
      rmSync(paths.pid, { force: true });
    }
  }, 20_000);
});

bashDescribe("a one-shot runner behind its spawn lock", () => {
  type Runner = {
    dir: string;
    entityId: string;
    lock: string;
    wrapperPid: number;
    childPid: number;
    serverPid: number;
  };

  const startRunner = async (): Promise<Runner> => {
    const entityId = randomUUID();
    const lock = runnerLockPath("testEntityId", entityId);
    const dir = mkdtempSync(join(tmpdir(), "eva-kill-runner-"));
    const script = join(dir, "run-design.mjs");
    const child = join(dir, "claude");
    const server = join(dir, "opencode");
    writeFileSync(
      child,
      `#!/bin/bash\necho $$ > ${join(dir, "child.pid")}\nsleep 300 & wait\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      server,
      `#!/bin/bash\necho $$ > ${join(dir, "server.pid")}\nsleep 300 & wait\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      script,
      `import { spawn } from "node:child_process";
spawn(${JSON.stringify(child)}, { stdio: "ignore" });
spawn(${JSON.stringify(server)}, ["serve", "--port=1"], { stdio: "ignore", detached: true });
process.on("SIGTERM", () => setTimeout(() => process.exit(143), 600));
setInterval(() => {}, 1000);
`,
    );
    const wrapper = spawn(
      "flock",
      ["-n", "-E", "217", lock, "node", script],
      { detached: true, stdio: "ignore" },
    );
    wrapper.unref();
    writeFileSync(
      runnerPidPath("testEntityId", entityId),
      String(wrapper.pid),
    );
    return {
      dir,
      entityId,
      lock,
      wrapperPid: wrapper.pid ?? 0,
      childPid: await readPid(join(dir, "child.pid")),
      serverPid: await readPid(join(dir, "server.pid")),
    };
  };

  const stopRunner = (runner: Runner): void => {
    killTree(runner.wrapperPid);
    killTree(runner.childPid);
    killTree(runner.serverPid);
    rmSync(runner.dir, { recursive: true, force: true });
    rmSync(runner.lock, { force: true });
    rmSync(runnerPidPath("testEntityId", runner.entityId), { force: true });
  };

  const kill = (entityId: string, launchedBefore?: number): void => {
    execFileSync(
      "bash",
      ["-c", buildKillEntityRunnerCmd("testEntityId", entityId, launchedBefore)],
      { stdio: "ignore", timeout: 10_000 },
    );
  };

  const lockIsFree = (lock: string): boolean => {
    try {
      execFileSync("flock", ["-n", lock, "true"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  };

  test("the next launch can take the lock, and unrelated processes survive", async () => {
    const [stopped, other] = await Promise.all([startRunner(), startRunner()]);
    try {
      expect(lockIsFree(stopped.lock)).toBe(false);
      kill(stopped.entityId);
      expect(lockIsFree(stopped.lock)).toBe(true);
      expect(processGone(stopped.childPid)).toBe(true);
      expect(
        processGone(stopped.serverPid),
        "the OpenCode server that stays warm across turns was killed",
      ).toBe(false);
      expect(lockIsFree(other.lock)).toBe(false);
      expect(processGone(other.childPid)).toBe(false);
    } finally {
      stopRunner(stopped);
      stopRunner(other);
    }
  }, 20_000);

  test("a late kill spares a runner launched after the stop", async () => {
    const runner = await startRunner();
    try {
      kill(runner.entityId, Date.now() - 5_000);
      expect(lockIsFree(runner.lock)).toBe(false);
      kill(runner.entityId, Date.now() + 1_000);
      expect(lockIsFree(runner.lock)).toBe(true);
    } finally {
      stopRunner(runner);
    }
  }, 20_000);
});
