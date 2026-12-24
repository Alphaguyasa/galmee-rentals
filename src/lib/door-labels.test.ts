import { describe, expect, it } from "vitest";
import { doorLabels } from "./door-labels";

describe("doors typed in one go", () => {
  it.each([
    ["A-3", ["A-3"]],
    ["Room 1-3, Shop 2", ["Room 1", "Room 2", "Room 3", "Shop 2"]],
    ["101 – 102፣ 102; 205", ["101", "102", "205"]],
    ["B08-10", ["B08", "B09", "B10"]],
    ["Behind the well, 12-B", ["Behind the well", "12-B"]],
  ])("reads %s", (typed, doors) => expect(doorLabels(typed)).toEqual(doors));

  it.each(["", " , ", "12-1", "1-500", "x".repeat(41)])("refuses %s", (typed) => expect(doorLabels(typed)).toBeNull());
});
