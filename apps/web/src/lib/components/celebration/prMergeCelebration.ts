interface PrStateRow {
  _id: string;
  state: string;
}

export function hasNewlyMergedPr(
  before: ReadonlyArray<PrStateRow>,
  after: ReadonlyArray<PrStateRow>,
): boolean {
  const previous = new Map(before.map((row) => [row._id, row.state]));
  return after.some((row) => {
    const was = previous.get(row._id);
    return row.state === "merged" && was !== undefined && was !== "merged";
  });
}
