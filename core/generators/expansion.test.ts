import { expect, it } from "vitest";
import { catalogue } from "../../models/src/lib";
import { randomPiles, strictShortage } from "../../models/gen/simulate-piles";
import { mvpParts, recognitionFor } from "../../models/gen/recognition";
import type { Model, Placement } from "../types";

const plate = (part: string, colour: number, region: string): Placement =>
  ({ part, colour, region, x: 0, z: 0, rot: 0, layer: 0 });
it("classifies by the number of non-target pieces, counting repeated moulds separately", () => {
  const accent = plate("6141", 15, "flower");
  expect(recognitionFor([[accent, accent, accent, plate("3002", 4, "body")]])).toBe("mvp23");
  expect(recognitionFor([[accent, accent], [accent, accent]])).toBe("full");
});
it("reserves exact colours for picture pixels, allowing the backing to change colour", () => {
  const model: Model = { id: "test", name: "test", steps: [[plate("3020", 4, "backing")], [plate("3020", 4, "picture")]] };
  expect(strictShortage(model, [{ part: "3020", colour: 1, count: 2 }])).toBe(1);
  expect(strictShortage(model, [{ part: "3020", colour: 4, count: 1 }, { part: "3020", colour: 1, count: 1 }])).toBe(0);
  expect(strictShortage(model, [])).toBe(2);
});
it("replays all 300 independent piles with only target moulds and catalogue colours", () => {
  const piles = randomPiles();
  expect(piles).toHaveLength(300);
  expect(piles).toEqual(randomPiles());
  for (const pile of piles) {
    expect(pile.inventory.reduce((s, i) => s + i.count, 0)).toBe(pile.n);
    expect(pile.n).toBeGreaterThanOrEqual(15); expect(pile.n).toBeLessThanOrEqual(80);
    expect(pile.inventory.every(i => mvpParts.has(i.part) && catalogue.colours.has(i.colour))).toBe(true);
  }
});
