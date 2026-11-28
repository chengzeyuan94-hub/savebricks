import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colourDecision, createColourPolicy, type ColourPolicySource } from "./colour-policy";
import type { Placement } from "./types";
import { makeColourFields, partsCSV } from "../models/gen/entries";
import { catalogue, root } from "../models/src/lib";

const library = path.join(root, "web/public/library");
interface Published extends ColourPolicySource, ReturnType<typeof makeColourFields> { csv: string; metadata?: string }
const models: Published[] = JSON.parse(fs.readFileSync(path.join(library, "index.json"), "utf8")).models;
const byId = new Map(models.map(model => [model.id, model]));
function decisions(id: string, pick: (p: Placement) => boolean) {
  const model = byId.get(id)!;
  const chosen = model.placements.flat().filter(pick);
  if (!chosen.length) throw new Error("No matching placement in " + id);
  return chosen.map(p => colourDecision(model, p));
}

describe("colour policy used for publication and matching", () => {
  it("looks through colour-only region tags to recognise a divider spanning the outside wall", () => {
    const bars = decisions("box-medium-divider", p => p.z === 3 && p.colour === 25);
    expect(bars).toHaveLength(4);
    expect(bars.every(d => d.group === "divider" && !d.colourImportant)).toBe(true);
  });

  it("allows a single-colour bonded wall and fixes actual patterned courses, leaving the floor flexible", () => {
    const box = byId.get("box-small-bond")!;
    const monochrome = { ...box, placements: box.placements.map(step => step.map(p => ({ ...p, colour: 15, region: "colour-15" }))) };
    expect(createColourPolicy(monochrome).regions).toEqual({ floor: { colourImportant: false }, wall: { colourImportant: false } });
    for (const id of ["box-small-bond", "box-plate-wall-4x4-h1", "desk-tray-4x6"]) {
      expect(decisions(id, p => p.layer === 0).every(d => !d.colourImportant), id).toBe(true);
      expect(decisions(id, p => p.layer > 0).every(d => d.colourImportant), id).toBe(true);
    }
    expect(decisions("desk-tray-6x6", p => p.layer > 0).every(d => d.group === "wall" && !d.colourImportant)).toBe(true);
  });

  it("recognises the snowcap by its complete contact with a cup opening", () => {
    const snow = decisions("desk-pen-cups-8x8-3-4-6", p => p.colour === 15);
    expect(snow.every(d => d.colourImportant && d.group.startsWith("rim-"))).toBe(true);
    const blue = decisions("desk-pen-cups-8x8-3-4-6", p => p.colour === 322);
    expect(blue.some(d => !d.colourImportant && d.group === "divider")).toBe(true);
    expect(blue.some(d => d.colourImportant && d.group.startsWith("rim-"))).toBe(true);
  });

  it("gives fixed and replaceable units of the same giraffe mould and colour separate counts", () => {
    const bom = byId.get("giraffe-mvp")!.partsList;
    for (const [part, fixed, flexible] of [["3023", 1, 2], ["3024", 2, 2]] as const) {
      expect(bom.find(r => r.part === part && r.colour === 70 && r.colourImportant)?.count).toBe(fixed);
      expect(bom.find(r => r.part === part && r.colour === 70 && !r.colourImportant)?.count).toBe(flexible);
    }
  });

  it("distinguishes facial features, rocket tips and piano keys from similarly coloured structure", () => {
    expect(decisions("dog", p => p.region === "nose").every(d => d.colourImportant)).toBe(true);
    expect(decisions("rocket", p => p.region === "nose").every(d => !d.colourImportant)).toBe(true);
    const piano = byId.get("handful-piano")!;
    for (const p of piano.placements.flat()) expect(colourDecision(piano, p).colourImportant)
      .toBe((p.part === "3024" && p.layer === 5) || (p.part === "3710" && p.layer === 4));
  });

  it("keeps the original region together across different moulds and designer swatches", () => {
    const deck = models.find(m => {
      const colours = m.placements.flat().filter(p => p.region === "display-deck").map(p => p.colour);
      return new Set(colours).size > 1;
    })!;
    expect(decisions(deck.id, p => p.region === "display-deck").every(d => d.group === "display-deck" && !d.colourImportant)).toBe(true);
    expect(decisions("robot-small", p => !!p.region?.startsWith("body-")).every(d => d.group === "body")).toBe(true);
  });

  it("requires an explicit decision for any new role or unnamed design", () => {
    const first = byId.get("dog")!.placements[0][0];
    for (const region of [undefined, "brand-new-role"]) expect(() => createColourPolicy({
      id: "unreviewed", placements: [[{ ...first, region }]],
    })).toThrow(/待裁定/);
  });

  it("publishes the same complete policy, BOM and CSV through archive and generated entry points", () => {
    for (const model of models) {
      const fields = makeColourFields(model);
      expect(model.colourPolicy, model.id).toEqual(fields.colourPolicy);
      expect(model.partsList, model.id).toEqual(fields.partsList);
      const csv = fs.readFileSync(path.join(library, model.csv), "utf8");
      expect(csv, model.id).toBe(partsCSV(fields.partsList, catalogue));
      if (model.metadata) {
        const meta = JSON.parse(fs.readFileSync(path.join(library, model.metadata), "utf8"));
        expect(meta.colourPolicy, model.id).toEqual(fields.colourPolicy);
      }
    }
  });
});
