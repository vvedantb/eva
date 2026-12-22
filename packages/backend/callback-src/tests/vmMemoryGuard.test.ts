import { describe, expect, test } from "bun:test";
import {
  isCriticalMemory,
  lowMemoryNotice,
  rankOomVictims,
} from "../runtime/vmMemory";

describe("memory guard", () => {
  test("acts on the task #126 freeze: 71 MB free, swap full", () => {
    expect(
      isCriticalMemory({
        memTotalMb: 16643,
        memAvailableMb: 71,
        swapTotalMb: 6144,
        swapUsedMb: 6144,
      }),
    ).toBe(true);
  });

  test("leaves a busy VM alone while swap still has room", () => {
    expect(
      isCriticalMemory({
        memTotalMb: 16643,
        memAvailableMb: 200,
        swapTotalMb: 6144,
        swapUsedMb: 4050,
      }),
    ).toBe(false);
  });

  test("picks the dev server before the agent's type check, and skips small and protected processes", () => {
    const ranked = rankOomVictims(
      [
        { pid: 1, name: "init", oomScore: 1000, rssMb: 900 },
        { pid: 40, name: "callback", oomScore: 300, rssMb: 400 },
        { pid: 50, name: "bash", oomScore: 1000, rssMb: 5 },
        { pid: 60, name: "tsc", oomScore: 700, rssMb: 4000 },
        { pid: 70, name: "vite", oomScore: 1600, rssMb: 1500 },
      ],
      new Set([1, 40]),
    );
    expect(ranked.map((victim) => victim.name)).toEqual(["vite", "tsc"]);
  });
});

test("the low-memory notice comes once each time memory goes low", () => {
  const low = {
    memTotalMb: 16643,
    memAvailableMb: 500,
    swapTotalMb: 6144,
    swapUsedMb: 100,
  };
  const normal = { ...low, memAvailableMb: 8000 };

  expect(lowMemoryNotice(low)).toContain("500 MB RAM free");
  expect(lowMemoryNotice(low)).toBeNull();
  expect(lowMemoryNotice(normal)).toBeNull();
  expect(lowMemoryNotice(low)).not.toBeNull();
});
