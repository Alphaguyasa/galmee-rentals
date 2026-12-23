import { expect, it } from "vitest";
import { emptySince } from "./empty-doors";

it("counts from the last rental that ended, or from the day the door was added", () => {
  const doors = [{ id: "a", addedOn: "2026-01-01" }, { id: "b", addedOn: "2026-12-13" }, { id: "c", addedOn: "2026-01-01" }];
  const ended = [{ unitId: "a", endOn: "2026-05-01" }, { unitId: "a", endOn: "2026-12-03" }, { unitId: "c", endOn: "2026-12-30" }];
  expect([...emptySince(doors, ended, "2026-12-23")]).toEqual([
    ["a", { since: "2026-12-03", days: 20, neverRented: false }],
    ["b", { since: "2026-12-13", days: 10, neverRented: true }],
    ["c", { since: "2026-12-30", days: 0, neverRented: false }],
  ]);
});
