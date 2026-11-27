// Designs removed after review (models/DROPPED.md lists the reasons). build.ts skips them and
// deletes any stale models/fixed/<id>.json.
export const DROPPED: Record<string, string> = {
  crab: "two versions: the claws (slopes / cheese V) never read as pincers; looks like a red bench or slab with stalks",
  lantern: "two versions: reads as a red box/diamond with yellow caps, not as a Chinese lantern (no round body, no tassel)",
  panda: "two versions: black/white bands read as a striped box or robot; no panda face (eye patches) possible on a 4-wide studs-up head",
  cat: "three versions: side view looked like a horned goat (cone ears); sitting front view looked like a box/castle tower with turrets; no clear cat",
  fish: "five versions in total (diagonal slab, flat mosaic, upright on table, on a stand, on two posts): at 2 studs thick the 2×2 slopes give a chunky orange block; a forked tail needs pieces held only from above",
};
