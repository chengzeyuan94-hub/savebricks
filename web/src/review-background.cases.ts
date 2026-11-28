import { describe, expect, it } from "vitest";
import { distinctDetections } from "./review-background";
import { canBatchWithPhoto } from "./uncertain";
import type { Detection } from "./types";

type RGB = [number, number, number];
const red: RGB = [200, 38, 42];
const pale: RGB = [224, 211, 181];

function image(background: RGB, fill: (x: number, y: number) => RGB) {
  const width = 40,
    height = 40,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const colour = x >= 10 && x < 30 && y >= 10 && y < 30 ? fill(x, y) : background;
      data.set([...colour, 255], 4 * (y * width + x));
    }
  }
  return { width, height, data };
}
const det: Detection = {
  id: "piece",
  bbox: [10, 10, 20, 20],
  polygon: [],
  part: "3004",
  colour: 4,
  uncertain: true,
  confidence: 0.7,
  candidates: [{ part: "3004", score: 0.7 }],
  colour_candidates: [],
};
const hex = () => "#C8262A";

describe("background contrast gates the batch ballot", () => {
  it.each<RGB[]>([[pale], [[45, 153, 164]], [[198, 162, 141]]])(
    "uses the photographed surface with different backgrounds",
    (bg) => {
      const pixels = image(bg, (x) => (x < 22 ? bg : red));
      expect(distinctDetections(pixels, pixels, [det], hex).size).toBe(0);
      const contrasting = image(bg, () => red);
      expect(distinctDetections(contrasting, contrasting, [det], hex)).toEqual(new Set([det.id]));
    },
  );

  it("routes matching model swatches, flagged detections, unreadable photos and insufficient samples to individual review", () => {
    const pixels = image(pale, () => red);
    expect(distinctDetections(pixels, pixels, [det], () => "#e0d3b5").size).toBe(0);
    expect(distinctDetections(pixels, pixels, [{ ...det, background_risk: true }], hex).size).toBe(0);
    expect(distinctDetections(pixels, pixels, [{ ...det, bbox: [0, 0, 40, 40] }], hex).size).toBe(0);
    const item = {
      detection: { det, part: det.part, colour: det.colour },
      choice: { part: det.part, colour: det.colour },
    };
    expect(canBatchWithPhoto(item)).toBe(false);
    expect(canBatchWithPhoto(item, new Set())).toBe(false);
    const distinct = new Set([det.id]);
    expect(canBatchWithPhoto(item, distinct)).toBe(true);
    expect(canBatchWithPhoto({ ...item, detection: { ...item.detection, det: { ...det, uncertain: false } } }, distinct)).toBe(false);
    expect(canBatchWithPhoto({ ...item, choice: { ...item.choice, part: "3023" } }, distinct)).toBe(false);
    expect(
      canBatchWithPhoto(
        { ...item, detection: { ...item.detection, det: { ...det, background_risk: true } } },
        distinct,
      ),
    ).toBe(false);
  });

  it.each([null, "", "false", "review", 1])("uses the photo contrast gate when the risk flag is unfamiliar: %j", risk => {
    const recorded: Detection = JSON.parse(JSON.stringify({ ...det, background_risk: risk }));
    const item = { detection: { det: recorded, part: det.part, colour: det.colour }, choice: { part: det.part, colour: det.colour } };
    const clear = image(pale, () => red);
    expect(canBatchWithPhoto(item, distinctDetections(clear, clear, [recorded], hex))).toBe(true);
    const floor = image(pale, () => pale);
    expect(canBatchWithPhoto(item, distinctDetections(floor, floor, [recorded], hex))).toBe(false);
  });

  it("samples the segmentation polygon in recognition coordinates and counts solid pieces inside loose boxes", () => {
    const pixels = image(pale, (x, y) => (x + y < 40 ? red : pale));
    const triangle: Detection = {
      ...det,
      bbox: [16, 16, 48, 48],
      polygon: [
        [20, 20],
        [60, 20],
        [20, 60],
      ],
    };
    expect(distinctDetections(pixels, { width: 80, height: 80 }, [triangle], hex)).toEqual(new Set([det.id]));
    expect(distinctDetections(pixels, { width: 80, height: 80 }, [{ ...triangle, polygon: [] }], hex).size).toBe(
      0,
    );
  });

  it("compares with shadows observed elsewhere on the surface while keeping a dark contrasting piece eligible", () => {
    const board: RGB = [122, 77, 38];
    const shade: RGB = [29, 18, 9];
    const shadowed = (piece: RGB) => {
      const pixels = image(board, () => piece);
      // A strip of the same cast shadow is visible away from the proposed piece.
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < pixels.width; x++) pixels.data.set([...shade, 255], (y * pixels.width + x) * 4);
      }
      return distinctDetections(pixels, pixels, [det], hex);
    };
    expect(shadowed(shade)).toEqual(new Set());
    expect(shadowed([7, 10, 64])).toEqual(new Set([det.id]));
    const shadeHiddenOutsideBoxes = image(board, () => shade);
    expect(distinctDetections(shadeHiddenOutsideBoxes, shadeHiddenOutsideBoxes, [det], hex)).toEqual(new Set());
    const glare = image([215, 202, 189], () => shade);
    expect(distinctDetections(glare, glare, [det], hex)).toEqual(new Set());
    const contrastingBlue = image(board, () => [7, 10, 64]);
    expect(distinctDetections(contrastingBlue, contrastingBlue, [det], hex)).toEqual(new Set([det.id]));
    const neutralSurface = image([190, 190, 190], () => [35, 35, 35]);
    expect(distinctDetections(neutralSurface, neutralSurface, [det], hex)).toEqual(new Set([det.id]));
  });
});
