import { readFileSync } from "node:fs";

/**
 * How many browser workers a local run may start: one to three, fewer when the
 * machine is busy or short of memory. The rule is the one the
 * career-intelligence-lakehouse project uses for its own test workers.
 *
 * It is read once, at start-up, so two runs started together can both see an
 * idle machine. Run one full suite at a time.
 */
export function chooseTestWorkers(cores: number, load: number, freeGb: number | null): number {
  let workers = Math.floor((cores - load) / 2);
  if (freeGb !== null) workers = Math.min(workers, Math.floor(freeGb / 2));
  return Math.max(1, Math.min(workers, 3));
}

/** `MemAvailable` in GB, or null where `/proc/meminfo` does not exist. */
export function availableMemoryGb(): number | null {
  try {
    const match = /^MemAvailable:\s+(\d+)/m.exec(readFileSync("/proc/meminfo", "utf-8"));
    return match ? Number(match[1]) / 1024 ** 2 : null;
  } catch {
    return null;
  }
}
