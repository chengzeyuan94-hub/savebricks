import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Home } from "./screens/Home";
import { Inventory } from "./screens/Inventory";
import { Results } from "./screens/Results";
import { AppSnapshot, getState, inventoryCounts, type AppState } from "./state";
import type { Detection } from "./types";

it("shows the same available and pending physical stock on Home, Results and Inventory", () => {
  const det = (id: string, uncertain = true, part = "3004"): Detection => ({
    id, uncertain, part, colour: 4, candidates: [], colour_candidates: [], confidence: .6,
    bbox: [0, 0, 10, 10], polygon: [],
  });
  const state: AppState = {
    ...getState(),
    recognition: { image: { width: 100, height: 100 }, crowded: false,
      detections: [det("certain", false), det("confirmed"), det("pending"), det("colour-only"),
        det("unknown", true, "other"), det("rejected"), det("deleted"), det("used", false)] },
    edits: { confirmed: { confirmed: true }, "colour-only": { colour: 15 }, rejected: { noCandidate: true }, deleted: { deleted: true } },
    consumedDetections: ["used"], added: [{part:"3001", colour:1, count:5}], consumedAdded: [{part:"3001", colour:1, count:2}],
  };
  const noop = () => {};
  const screens = [
    <Home onPhoto={noop} onTarget={noop} onSettings={noop} onReuse={noop} />, <Results />, <Inventory />,
  ];
  for (const [snapshot, available, pending] of [[state, 5, 2], [getState(), 0, 0]] as const) {
    expect(inventoryCounts(snapshot)).toEqual({ available, pending });
    for (const screen of screens) {
      const text = renderToStaticMarkup(<AppSnapshot.Provider value={snapshot}>{screen}</AppSnapshot.Provider>).replace(/<[^>]*>/g, " ");
      expect(text).toMatch(new RegExp(`可用\\s*${available}\\s*块`));
      expect(text).toMatch(new RegExp(`待确认\\s*${pending}\\b`));
    }
  }
});
