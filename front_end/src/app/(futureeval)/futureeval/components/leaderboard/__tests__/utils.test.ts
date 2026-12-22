import type { LeaderboardEntry } from "@/types/scoring";

import { entryLabel, leaderboardRowId } from "../utils";

describe("leaderboardRowId", () => {
  it("uses the user id for entries with a user", () => {
    const entry = {
      user: { id: 42, username: "some-bot" },
    } as Partial<LeaderboardEntry>;
    expect(leaderboardRowId(entry)).toBe("42");
  });

  it("keeps userless entries distinct when their labels match", () => {
    const proAggregate: Partial<LeaderboardEntry> = {
      aggregation_method: "Pro Aggregate",
    };
    const thirdPartyBot: Partial<LeaderboardEntry> = {
      aggregation_method: "probot",
    };
    expect(entryLabel(proAggregate)).toBe(entryLabel(thirdPartyBot));
    expect(leaderboardRowId(proAggregate)).not.toBe(
      leaderboardRowId(thirdPartyBot)
    );
  });
});
