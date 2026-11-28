import { describe, expect, it } from "vitest";
import { realCatalogue, put } from "../__fixtures__/catalogues";
import { resolvePieces } from "../checker";
import type { Placement } from "../types";
import { baseCandidates } from "./base";
import { checkPlatformSeams } from "./platform-check";

const catalogue = realCatalogue()!;
const plate = (part: string, x: number, z: number, layer: number) => put(catalogue, part, x, z, layer);
function errors(ground: Placement[], upper: Placement[]) {
  return checkPlatformSeams(resolvePieces({ id: "shelf", name: "平台", steps: [ground, upper] }, catalogue));
}
const floor = [plate("3031", 0, 0, 0), plate("3031", 4, 0, 0)];

describe("冰箱贴平台的前沿接缝", () => {
  it("正好在第二排、同时扣住接缝两侧的上层板能跨接", () => {
    expect(errors(floor, [plate("3023", 3, 1, 1)])).toEqual([]);
  });
  it("在第三排跨接不能补偿前沿接缝", () => {
    expect(errors(floor, [plate("3023", 3, 2, 1)])).toMatchObject([{ code: "platform_front_seam" }]);
  });
  it("两块板分别扣在接缝两侧没有跨接，悬在上方也没有跨接", () => {
    expect(errors(floor, [plate("3024", 3, 1, 1), plate("3024", 4, 1, 1)])).toHaveLength(1);
    expect(errors(floor, [plate("3023", 3, 0, 2)])).toHaveLength(1);
  });
  it("每一对相邻底板都需要被跨接", () => {
    const third = plate("3031", 8, 0, 0);
    expect(errors([...floor, third], [plate("3023", 3, 0, 1)])).toMatchObject([{ placements: [[0, 1], [0, 2]] }]);
  });
  it("原系列的每个候选都有完整跨接", () => {
    for (const candidate of baseCandidates(catalogue)) {
      expect(checkPlatformSeams(resolvePieces(candidate.model, catalogue))).toEqual([]);
    }
  });
});
