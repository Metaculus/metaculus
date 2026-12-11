import { describe, expect, test } from "bun:test";

import {
  CONSUMER_SIDEBAR_VARIANTS,
  parseAssignment,
  serializeAssignment,
} from "@/constants/experiments";

describe("parseAssignment", () => {
  test("defaults to the control/test variant set", () => {
    expect(parseAssignment("abc:test")).toEqual({
      distinctId: "abc",
      variant: "test",
    });
    expect(parseAssignment("abc:grid")).toBeNull();
  });

  test("accepts only the variants it is given", () => {
    expect(parseAssignment("abc:grid", CONSUMER_SIDEBAR_VARIANTS)).toEqual({
      distinctId: "abc",
      variant: "grid",
    });
    expect(parseAssignment("abc:test", CONSUMER_SIDEBAR_VARIANTS)).toBeNull();
  });

  test("round-trips ids that contain the separator", () => {
    const assignment = { distinctId: "user:42", variant: "rail" as const };
    expect(
      parseAssignment(
        serializeAssignment(assignment),
        CONSUMER_SIDEBAR_VARIANTS
      )
    ).toEqual(assignment);
  });

  test("rejects malformed values", () => {
    expect(parseAssignment(undefined)).toBeNull();
    expect(parseAssignment("grid", CONSUMER_SIDEBAR_VARIANTS)).toBeNull();
    expect(parseAssignment(":grid", CONSUMER_SIDEBAR_VARIANTS)).toBeNull();
  });
});
