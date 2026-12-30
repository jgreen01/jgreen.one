import { describe, it, expect } from "vitest";
import { chooseTestWorkers } from "../e2e/workers";

describe("chooseTestWorkers", () => {
  it("never uses more than three, however idle the machine", () => {
    expect(chooseTestWorkers(32, 0, 64)).toBe(3);
  });

  it("backs off as the machine gets busier", () => {
    expect(chooseTestWorkers(8, 4, 16)).toBe(2);
    expect(chooseTestWorkers(8, 6, 16)).toBe(1);
  });

  it("allows one worker per 2 GB of available memory", () => {
    expect(chooseTestWorkers(8, 0, 4.5)).toBe(2);
  });

  it("always runs at least one", () => {
    expect(chooseTestWorkers(8, 30, 0.5)).toBe(1);
  });

  it("goes by cores and load when memory cannot be read", () => {
    expect(chooseTestWorkers(8, 0, null)).toBe(3);
  });
});
