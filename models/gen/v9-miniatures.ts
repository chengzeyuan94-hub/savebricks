import { C, p, type Design } from "../src/lib";

// Series E. The two exposed tan studs form the seats, with a blue grip in front of each.
// The six-stud plank is fixed horizontally to the central two-stud support.
export const v9HandfulDesigns: Design[] = [{
  id: "handful-seesaw", name: "游乐场跷跷板", theme: "运动",
  pieces: [
    p("P23", C.lime,    0, 0, 0, "x", "base"),
    p("P22", C.lgrey,   0, 0, 1, "x", "plinth"),
    p("B12", C.yellow,  0, 0, 2, "x", "pier"),
    p("P16", C.red,    -2, 0, 5, "x", "frame"),
    p("P12", C.tan,    -2, 0, 6, "x", "seat"),
    p("P12", C.tan,     2, 0, 6, "x", "seat"),
    p("B11", C.blue,   -1, 0, 7, "x", "post"),
    p("B11", C.blue,    2, 0, 7, "x", "post"),
    p("P11", C.white,   0, 0, 6, "x", "cap"),
  ],
}];
