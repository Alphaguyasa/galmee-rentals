import { describe, expect, it } from "vitest";
import { orderMatches } from "./broker-matches";

describe("orderMatches", () => {
  it("puts listings in the asked area first, then the price closest under the budget", () => {
    const out = orderMatches(
      [
        { id: "a", area: "Kebele 04", price: 5000 },
        { id: "b", area: "Arada", price: 7500 },
        { id: "c", area: "arada (near the market)", price: 6000 },
        { id: "d", area: null, price: 7900 },
      ],
      { area: "Arada", maxPrice: 8000 },
    );
    expect(out.map((m) => m.id)).toEqual(["b", "c", "d", "a"]);
    expect(out[0]).toMatchObject({ under: 500, sameArea: true });
  });

  it("orders by price alone when no area was asked", () => {
    expect(orderMatches([{ id: "x", area: "A", price: 100 }, { id: "y", area: "B", price: 900 }], { area: null, maxPrice: 1000 }).map((m) => m.id)).toEqual(["y", "x"]);
  });
});
