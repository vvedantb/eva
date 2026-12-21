import { readFileSync, readdirSync, statSync, writeFileSync } from "fs";
import { log } from "../utils.js";

/**
 * VM memory pressure, sent on the turn heartbeat so the Convex logs (and Axiom)
 * show how close the VM was to running out before it died. Vercel reports a
 * crashed VM only as "stopped", with no reason (session 427, 2026-11-12).
 */
export type VmMemory = {
  memTotalMb: number;
  memAvailableMb: number;
  swapTotalMb: number;
  swapUsedMb: number;
};

const VM_MEMORY_SAMPLE_INTERVAL_MS = 30_000;
let lastSampleAt = 0;

function parseMeminfo(text: string): VmMemory | null {
  const kb = (key: string): number | null => {
    const match = new RegExp(`^${key}:\\s+(\\d+) kB$`, "m").exec(text);
    return match ? Number(match[1]) : null;
  };
  const total = kb("MemTotal");
  const available = kb("MemAvailable");
  const swapTotal = kb("SwapTotal");
  const swapFree = kb("SwapFree");
  if (
    total === null ||
    available === null ||
    swapTotal === null ||
    swapFree === null
  ) {
    return null;
  }
  return {
    memTotalMb: Math.round(total / 1024),
    memAvailableMb: Math.round(available / 1024),
    swapTotalMb: Math.round(swapTotal / 1024),
    swapUsedMb: Math.round((swapTotal - swapFree) / 1024),
  };
}

function parseOomKills(vmstat: string): number | null {
  const match = /^oom_kill (\d+)$/m.exec(vmstat);
  return match ? Number(match[1]) : null;
}

function readVmMemory(): VmMemory | null {
  try {
    return parseMeminfo(readFileSync("/proc/meminfo", "utf8"));
  } catch {
    return null;
  }
}

function readOomKills(): number | null {
  try {
    return parseOomKills(readFileSync("/proc/vmstat", "utf8"));
  } catch {
    return null;
  }
}

export function appendVmMemory(body: URLSearchParams, now = Date.now()): void {
  if (now - lastSampleAt < VM_MEMORY_SAMPLE_INTERVAL_MS) return;
  const sample = readVmMemory();
  if (sample === null) return;
  lastSampleAt = now;
  body.set("memTotalMb", String(sample.memTotalMb));
  body.set("memAvailableMb", String(sample.memAvailableMb));
  body.set("swapUsedMb", String(sample.swapUsedMb));
  const oomKills = readOomKills();
  if (oomKills !== null) body.set("oomKills", String(oomKills));
  if (memoryGuardKills > 0) {
    body.set("memGuardKills", String(memoryGuardKills));
    body.set("memGuardVictim", lastMemoryGuardVictim);
  }
}

const LOW_MEMORY_AVAILABLE_MB = 1024;

function isLowMemory(sample: VmMemory): boolean {
  return (
    sample.memAvailableMb < LOW_MEMORY_AVAILABLE_MB ||
    (sample.swapTotalMb > 0 && sample.swapUsedMb * 2 > sample.swapTotalMb)
  );
}

let lowMemoryReported = false;

/** The notice, once each time memory goes from normal to low. */
export function lowMemoryNotice(
  sample: VmMemory | null = readVmMemory(),
): string | null {
  if (sample === null) return null;
  const alreadyReported = lowMemoryReported;
  lowMemoryReported = isLowMemory(sample);
  if (!lowMemoryReported || alreadyReported) return null;
  return [
    `Eva: this sandbox is low on memory (${sample.memAvailableMb} MB RAM free, ${sample.swapUsedMb} of ${sample.swapTotalMb} MB swap used).`,
    "A memory-heavy command now can freeze the VM and end this turn.",
    "Avoid full-repo type checks, builds and test suites; check one package or file instead.",
    "Never start a second dev server.",
  ].join(" ");
}

const MEMORY_GUARD_INTERVAL_MS = 2_000;
const MEMORY_GUARD_COOLDOWN_MS = 10_000;
const CRITICAL_MEMORY_AVAILABLE_MB = 256;
const MIN_VICTIM_RSS_MB = 200;
const SANDBOX_WIDE_GUARD_COOLDOWN_STAMP = "/tmp/eva-memory-guard-kill";

let memoryGuardKills = 0;
let lastMemoryGuardVictim = "";

/**
 * True when the VM is about to freeze: almost no free RAM and swap at least
 * 90% full. The kernel OOM killer does not step in here: it keeps paging
 * instead, so every process (the agent and its heartbeat too) stalls for
 * minutes. Task #126 on 18 Dec 2026 sat at 71 MB free with 6144 of 6144 MB
 * swap used and `oomKills=0` until the watchdog gave up on the turn.
 */
export function isCriticalMemory(sample: VmMemory): boolean {
  return (
    sample.memAvailableMb < CRITICAL_MEMORY_AVAILABLE_MB &&
    sample.swapUsedMb * 10 >= sample.swapTotalMb * 9
  );
}

export type OomCandidate = {
  pid: number;
  name: string;
  oomScore: number;
  rssMb: number;
};

/**
 * The processes to kill first, best first: big ones only (killing a small
 * one frees nothing), ranked by the kernel's own `oom_score`, so the
 * `oom_score_adj` order Eva sets holds (dev services, then agent workers,
 * the callback last). `protectedPids` are never picked.
 */
export function rankOomVictims(
  candidates: readonly OomCandidate[],
  protectedPids: ReadonlySet<number>,
): OomCandidate[] {
  return candidates
    .filter(
      (candidate) =>
        !protectedPids.has(candidate.pid) &&
        candidate.oomScore > 0 &&
        candidate.rssMb >= MIN_VICTIM_RSS_MB,
    )
    .sort((a, b) => b.oomScore - a.oomScore);
}

function readOomCandidate(pid: number): OomCandidate | null {
  try {
    const status = readFileSync(`/proc/${pid}/status`, "utf8");
    const rss = /^VmRSS:\s+(\d+) kB$/m.exec(status);
    if (!rss) return null;
    return {
      pid,
      name: readFileSync(`/proc/${pid}/comm`, "utf8").trim(),
      oomScore: Number(readFileSync(`/proc/${pid}/oom_score`, "utf8").trim()),
      rssMb: Math.round(Number(rss[1]) / 1024),
    };
  } catch {
    return null;
  }
}

function readOomCandidates(): OomCandidate[] {
  let entries: string[];
  try {
    entries = readdirSync("/proc");
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (!/^\d+$/.test(entry)) return [];
    const candidate = readOomCandidate(Number(entry));
    return candidate ? [candidate] : [];
  });
}

/** Returns the name of the killed process, or null when nothing was killed. */
function killWorstProcess(sample: VmMemory): string | null {
  const victims = rankOomVictims(
    readOomCandidates(),
    new Set([1, process.pid]),
  );
  for (const victim of victims) {
    try {
      process.kill(victim.pid, "SIGKILL");
    } catch {
      continue;
    }
    memoryGuardKills += 1;
    lastMemoryGuardVictim = victim.name;
    log(
      `memory guard killed pid=${victim.pid} name=${victim.name} rssMb=${victim.rssMb} oomScore=${victim.oomScore} memAvailableMb=${sample.memAvailableMb} swapUsedMb=${sample.swapUsedMb}/${sample.swapTotalMb}`,
    );
    return victim.name;
  }
  return null;
}

/**
 * Kills the most expendable big process when memory is critical, before the
 * VM freezes, the way the kernel would if it acted in time: a freeze loses
 * the turn and every process with it, one kill loses one command or a dev
 * server Eva restarts. At most one kill per cooldown across every chat
 * daemon in the sandbox, so memory can drain.
 */
export function startMemoryGuard(): void {
  const timer = setInterval(() => {
    const sample = readVmMemory();
    if (sample === null || !isCriticalMemory(sample)) return;
    if (Date.now() - lastGuardKillAt() < MEMORY_GUARD_COOLDOWN_MS) return;
    const victimName = killWorstProcess(sample);
    if (victimName === null) return;
    try {
      writeFileSync(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP, victimName);
    } catch {
    }
  }, MEMORY_GUARD_INTERVAL_MS);
  timer.unref();
}

function lastGuardKillAt(): number {
  try {
    return statSync(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP).mtimeMs;
  } catch {
    return 0;
  }
}

let lastReportedKillAt = Date.now();

/**
 * Tells the agent about a guard kill since its last command, by any chat in
 * the sandbox: a killed command looks like a plain failure, so the agent runs
 * the same heavy command again.
 */
export function memoryKillNotice(): string | null {
  const killedAt = lastGuardKillAt();
  if (killedAt <= lastReportedKillAt) return null;
  lastReportedKillAt = killedAt;
  let victimName = "";
  try {
    victimName = readFileSync(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP, "utf8");
  } catch {
  }
  return `Eva stopped the process ${victimName || "(unknown)"} because this sandbox was about to run out of memory. If it was your command, run it on one package or file instead. If it was the dev server, Eva restarts it.`;
}
