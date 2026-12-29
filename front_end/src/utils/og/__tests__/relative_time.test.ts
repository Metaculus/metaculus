import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  setSystemTime,
} from "bun:test";

import { formatRelativeTime } from "../relative_time";

// Expected strings recorded from <relative-time lang="en"> 5.5.0 in Chromium,
// in UTC, with the clock pinned to NOW. Dates use the local calendar, so the
// test pins the time zone too.
const NOW = Date.UTC(2026, 11, 15, 12);
const originalTimeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "UTC";
  setSystemTime(NOW);
});

afterAll(() => {
  setSystemTime();
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

const CASES: [offsetSeconds: number, expected: string][] = [
  [0, "now"],
  [12, "in 12 seconds"],
  [-40, "40 seconds ago"],
  [56, "in 1 minute"],
  [-190, "3 minutes ago"],
  [3360, "in 1 hour"],
  [-43200, "12 hours ago"],
  [75600, "tomorrow"],
  [-75600, "yesterday"],
  [129600, "in 2 days"],
  [-129600, "yesterday"],
  [518400, "next week"],
  [1987200, "in 3 weeks"],
  [2250000, "next month"],
  [2592000, "on Jan 14, 2027"],
  [-2592000, "on Nov 15"],
  [17280000, "on Jul 3, 2027"],
  [-69120000, "on Oct 6, 2024"],
];

describe("formatRelativeTime", () => {
  for (const [offset, expected] of CASES) {
    it(`formats ${offset}s from now as "${expected}"`, () => {
      const date = new Date(NOW + offset * 1000);
      expect(formatRelativeTime(date)).toBe(expected);
    });
  }
});
