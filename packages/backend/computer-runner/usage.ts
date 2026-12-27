import { cpus, freemem, totalmem } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { diskUsedBytes } from "./docker";
import { messageOf } from "./perform";

const GB = 1024 ** 3;
const CPU_SAMPLE_MS = 1_000;
const DISK_EVERY_MS = 10 * 60_000;

let diskUsedGb: number | undefined;

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** Docker walks every file of the chats for this, so no heartbeat waits for it. */
export async function measureDisk(): Promise<void> {
  try {
    diskUsedGb = oneDecimal((await diskUsedBytes()) / GB);
  } catch (error) {
    console.error(`disk use: ${messageOf(error)}`);
  }
}

export function keepMeasuringDisk(): void {
  setInterval(() => void measureDisk(), DISK_EVERY_MS);
}

function cpuTimes(): { idle: number; total: number } {
  const times = cpus().map((cpu) => cpu.times);
  const total = times.flatMap((time) => Object.values(time)).reduce((sum, ms) => sum + ms, 0);
  return { idle: times.reduce((sum, { idle }) => sum + idle, 0), total };
}

async function cpuPercent(): Promise<number> {
  const before = cpuTimes();
  await wait(CPU_SAMPLE_MS);
  const after = cpuTimes();
  const total = after.total - before.total;
  return total > 0 ? Math.round(100 * (1 - (after.idle - before.idle) / total)) : 0;
}

/** What the computer, or on Windows and macOS its Linux, uses now. */
export async function currentUsage() {
  return {
    cpuPercent: await cpuPercent(),
    memoryUsedGb: oneDecimal((totalmem() - freemem()) / GB),
    diskUsedGb,
  };
}
