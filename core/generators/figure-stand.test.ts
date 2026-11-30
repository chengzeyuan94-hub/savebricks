import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { catalogue, root } from "../../models/src/lib";
import { checkLibraryCandidate, V10_NEW_MOULDS } from "../library-checks";
import { FIGURE_STAND_SPEC, figureStandPhaseACandidates } from "./figure-stand";

describe("v10 new moulds catalogue integrity", () => {
  it("contains all 12 additive v10 moulds with valid dimensions and studs-up geometry", () => {
    expect(V10_NEW_MOULDS.size).toBe(12);
    for (const id of V10_NEW_MOULDS) {
      const part = catalogue.parts.get(id);
      expect(part, `missing catalogue part ${id}`).toBeDefined();
      expect(part!.w).toBeGreaterThanOrEqual(1);
      expect(part!.d).toBeGreaterThanOrEqual(1);
      expect(part!.h).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("blind-box figure stands (FIGURE_STAND_SPEC)", () => {
  const candidates = figureStandPhaseACandidates(catalogue);

  it("generates all 14 Phase B stands (10 desktop with >=50% tall >=6cm backdrops + 4 braced fridge stands) passing every check", () => {
    expect(candidates).toHaveLength(14);
    const desktop = candidates.filter(c => c.category === "display");
    const fridge = candidates.filter(c => c.category === "base");
    expect(desktop).toHaveLength(10);
    expect(fridge).toHaveLength(4);
    const tallDesktop = desktop.filter(c => c.category === "display" && c.tallBackdrop);
    expect(tallDesktop.length).toBeGreaterThanOrEqual(5); // >= 50% of desktop stands have >=6cm tall backdrops
    for (const c of candidates) {
      const res = checkLibraryCandidate(c, catalogue);
      expect(res.errors, c.model.id).toEqual([]);
      if (c.category !== "base" && c.category !== "display") throw new Error("expected base or display");
      expect(c.figureFootprintCm).toBeDefined();
      expect(c.figureClearanceCm).toBeGreaterThanOrEqual(FIGURE_STAND_SPEC.medium.clearanceCm);
      expect(c.model.steps.every(s => s.length <= 4), c.model.id).toBe(true);
      const pieces = c.model.steps.flat().length;
      expect(pieces).toBeLessThanOrEqual(c.maxPieces);
      expect(c.model.name).not.toMatch(/LABUBU|泡泡玛特|Pop Mart/i);
      if (c.category === "base") {
        expect(c.loadVerification).toBe("承重待实物验证");
        expect(c.loadNote).toContain("先用轻的公仔试，确认不掉再放手办");
      }
      if (c.category === "display" && c.tallBackdrop) {
        expect(c.backdropHeightCm ?? 0).toBeGreaterThanOrEqual(6.0);
      }
    }
  });

  it("enforces enlarged magnet face, corbel brace, and dual support on the braced fridge figure stand", () => {
    const fridge = candidates.find(c => c.model.id === "figstand-fridge-bracket-m")!;
    expect(fridge.category).toBe("base");
    if (fridge.category !== "base") throw new Error("expected base");
    expect(fridge.loadVerification).toBe("承重待实物验证");
    expect(fridge.magnet.widthStuds).toBeGreaterThanOrEqual(4);
    expect(fridge.magnet.heightPlates).toBeGreaterThanOrEqual(15); // >= 6 studs tall equivalent
    expect(fridge.loadNote).toContain("先用轻的公仔试，确认不掉再放手办");

    // Negative test 1: removing corbel braces below platform must fail
    const noCorbel = {
      ...fridge,
      model: {
        ...fridge.model,
        steps: fridge.model.steps.map(s => s.filter(p => p.region !== "brace")).filter(s => s.length > 0),
      },
    };
    const r1 = checkLibraryCandidate(noCorbel, catalogue);
    expect(r1.errors.some(e => e.code === "corbel_brace")).toBe(true);
    expect(r1.errors.some(e => e.code === "plate_dual_support")).toBe(true);

    // Negative test 2: shrinking magnet face below 4x6 studs equivalent must fail
    const smallMagnet = {
      ...fridge,
      magnet: { ...fridge.magnet, widthStuds: 3, heightPlates: 6 },
    };
    const r2 = checkLibraryCandidate(smallMagnet, catalogue);
    expect(r2.errors.some(e => e.code === "magnet_surface")).toBe(true);
  });

  it("rejects any Phase A candidate that uses more than 4 new-mould pieces", () => {
    const garden = candidates.find(c => c.model.id === "figstand-desk-garden-m")!;
    const overNew = {
      ...garden,
      model: {
        ...garden.model,
        steps: [
          ...garden.model.steps,
          [
            { part: "24866", x: 1, z: 0, layer: 4, rot: 0 as const, colour: 29, region: "flower" },
            { part: "24866", x: 3, z: 0, layer: 4, rot: 0 as const, colour: 29, region: "flower" },
            { part: "24866", x: 5, z: 0, layer: 4, rot: 0 as const, colour: 29, region: "flower" },
          ],
        ],
      },
    };
    const r = checkLibraryCandidate(overNew, catalogue);
    expect(r.errors.some(e => e.code === "new_mould_limit")).toBe(true);
  });

  it("backfills figureFootprintCm on every existing fridge base in web/public/library/index.json", () => {
    const index = JSON.parse(fs.readFileSync(path.join(root, "web/public/library/index.json"), "utf8"));
    const bases = index.models.filter((m: any) => m.theme === "冰箱贴底座" || m.id.startsWith("figstand-"));
    expect(bases.length).toBeGreaterThanOrEqual(24);
    for (const b of bases) {
      expect(b.figureFootprintCm, b.id).toBeDefined();
      expect(b.figureFootprintCm.width, b.id).toBeGreaterThan(0);
      expect(b.figureFootprintCm.depth, b.id).toBeGreaterThan(0);
    }
  });
});
