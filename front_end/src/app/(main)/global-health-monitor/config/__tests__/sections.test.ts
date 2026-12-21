import { getLatestEdition } from "../../editions";
import { getNewPostIds, getSectionRows, SectionConfig } from "../sections";

function section(id: string, layout?: "column"): SectionConfig {
  return { id, layout, cards: [] } as unknown as SectionConfig;
}

describe("getSectionRows", () => {
  it("puts every column section in one row, where the first one appears", () => {
    const rows = getSectionRows([
      section("respiratory"),
      section("h5", "column"),
      section("measles"),
      section("mpox", "column"),
    ]);

    expect(
      rows.map((row) =>
        row.kind === "section"
          ? row.section.id
          : row.sections.map(({ id }) => id)
      )
    ).toEqual(["respiratory", ["h5", "mpox"], "measles"]);
  });

  it("groups the live emerging diseases together", () => {
    const columns = getSectionRows(getLatestEdition().layout).filter(
      (row) => row.kind === "columns"
    );

    expect(columns).toHaveLength(1);
    expect(
      columns[0]?.kind === "columns" && columns[0].sections.map(({ id }) => id)
    ).toEqual(["h5", "plague"]);
  });
});

describe("getNewPostIds", () => {
  const layout = (...postIds: number[]) =>
    [
      { id: "respiratory", cards: postIds.map((postId) => ({ postId })) },
    ] as SectionConfig[];

  it("lists the cards the previous edition didn't have", () => {
    expect([...getNewPostIds(layout(1, 2, 3), layout(2, 4))]).toEqual([1, 3]);
  });

  it("marks nothing new in the first edition", () => {
    expect(getNewPostIds(layout(1, 2), null).size).toBe(0);
  });
});
