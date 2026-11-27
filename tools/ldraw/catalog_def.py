"""Catalogue definition: the 52 moulds of 拼啥.

Columns: (id, preferred LDraw file stem, kind, rank, name_zh, name_en).
rank, preferred file and name_en were copied from the project's allowed_parts.tsv
(research/studio/prd/mvp/allowed_parts.tsv, matched by stripping trailing variant letters),
so a fresh clone can rebuild without that file.
"""

PARTS = [
    ("3024", "3024", "plate", 3, "1×1 薄板", "Plate 1 x 1"),
    ("3023", "3023b", "plate", 1, "1×2 薄板", "Plate 1 x 2"),
    ("3623", "3623", "plate", 16, "1×3 薄板", "Plate 1 x 3"),
    ("3710", "3710", "plate", 6, "1×4 薄板", "Plate 1 x 4"),
    ("3666", "3666", "plate", 18, "1×6 薄板", "Plate 1 x 6"),
    ("3460", "3460", "plate", 45, "1×8 薄板", "Plate 1 x 8"),
    ("3022", "3022", "plate", 11, "2×2 薄板", "Plate 2 x 2"),
    ("3021", "3021", "plate", 15, "2×3 薄板", "Plate 2 x 3"),
    ("3020", "3020", "plate", 10, "2×4 薄板", "Plate 2 x 4"),
    ("3795", "3795", "plate", 32, "2×6 薄板", "Plate 2 x 6"),
    ("3034", "3034", "plate", 64, "2×8 薄板", "Plate 2 x 8"),
    ("2420", "2420", "plate", 26, "2×2 转角薄板", "Plate 2 x 2 Corner"),
    ("3031", "3031", "plate", 101, "4×4 薄板", "Plate 4 x 4"),
    ("3032", "3032", "plate", 105, "4×6 薄板", "Plate 4 x 6"),
    ("3005", "3005", "brick", 8, "1×1 砖", "Brick 1 x 1"),
    ("3004", "3004", "brick", 7, "1×2 砖", "Brick 1 x 2"),
    ("3622", "3622", "brick", 40, "1×3 砖", "Brick 1 x 3"),
    ("3010", "3010", "brick", 21, "1×4 砖", "Brick 1 x 4"),
    ("3009", "3009", "brick", 48, "1×6 砖", "Brick 1 x 6"),
    ("3008", "3008", "brick", 110, "1×8 砖", "Brick 1 x 8"),
    ("3003", "3003", "brick", 22, "2×2 砖", "Brick 2 x 2"),
    ("3002", "3002", "brick", 86, "2×3 砖", "Brick 2 x 3"),
    ("3001", "3001", "brick", 30, "2×4 砖", "Brick 2 x 4"),
    ("2357", "2357", "brick", 59, "2×2 转角砖", "Brick 2 x 2 Corner"),
    ("2456", "2456", "brick", 122, "2×6 砖", "Brick 2 x 6"),
    ("3070", "3070b", "tile", 12, "1×1 光面板", "Tile 1 x 1 with Groove"),
    ("3069", "3069b", "tile", 5, "1×2 光面板", "Tile 1 x 2 with Groove"),
    ("63864", "63864", "tile", 44, "1×3 光面板", "Tile 1 x 3"),
    ("2431", "2431", "tile", 20, "1×4 光面板", "Tile 1 x 4 with Groove"),
    ("6636", "6636", "tile", 37, "1×6 光面板", "Tile 1 x 6 with Groove"),
    ("3068", "3068b", "tile", 28, "2×2 光面板", "Tile 2 x 2 with Groove"),
    ("26603", "26603", "tile", 97, "2×3 光面板", "Tile 2 x 3"),
    ("87079", "87079", "tile", 34, "2×4 光面板", "Tile 2 x 4 with Groove"),
    ("54200", "54200", "slope", 9, "1×1 小斜坡", "Brick Sloped 30° 1 x 1 x 2/3 (Cheese Slope)"),
    ("85984", "85984", "slope", 24, "1×2 小斜坡", "Brick Sloped 30° 1 x 2 x 2/3"),
    ("3040", "3040b", "slope", 41, "1×2 斜坡", "Brick Sloped 45° 2 x 1 with Bottom Pin"),
    ("3039", "3039", "slope", 66, "2×2 斜坡", "Brick Sloped 45° 2 x 2"),
    ("4286", "4286", "slope", 115, "1×3 缓斜坡", "Brick Sloped 33° 3 x 1"),
    ("3298", "3298", "slope", 214, "2×3 缓斜坡", "Brick Sloped 33° 3 x 2"),
    ("3665", "3665b", "slope-inverted", 71, "1×2 反斜坡", "Brick Sloped Inverted 45° 2 x 1"),
    ("3660", "3660b", "slope-inverted", 87, "2×2 反斜坡", "Brick Sloped Inverted 45° 2 x 2 [Ovoid Bottom Pin, Bar-sized Stud Holes]"),
    ("6141", "6141", "round", 2, "1×1 圆薄板", "Plate Round 1 x 1 with Solid Stud"),
    ("98138", "98138", "round", 4, "1×1 圆光面板", "Tile Round 1 x 1"),
    ("3062", "3062b", "round", 27, "1×1 圆砖", "Brick Round 1 x 1 Open Stud"),
    ("4032", "4032a", "round", 35, "2×2 圆薄板", "Plate Round 2 x 2 with Axle Hole Type 1 (+ Opening)"),
    ("3941", "3941", "round", 56, "2×2 圆砖", "Brick Round 2 x 2 with Axle Hole"),
    ("59900", "59900", "cone", 46, "1×1 圆锥", "Cone 1 x 1 [Top Groove]"),
    ("11477", "11477", "curved", 25, "1×2 弧形砖", "Brick Curved 2 x 1 No Studs [1/2 Bow]"),
    ("15068", "15068", "curved", 33, "2×2 弧形砖", "Brick Curved 2 x 2 x 2/3"),
    ("6091", "6091", "curved", 73, "1×2 拱顶砖", "Brick Curved 1 x 2 x 1 1/3 with Curved Top"),
    ("50950", "50950", "curved", 94, "1×3 弧形砖", "Brick Curved 3 x 1 No Studs"),
]

COLOURS = [
    # (code, name_zh)
    (0, "黑"), (1, "蓝"), (2, "绿"), (4, "红"), (14, "黄"), (15, "白"), (19, "米色"), (25, "橙"),
    (27, "草绿"), (29, "粉"), (70, "棕"), (71, "浅灰"), (72, "深灰"), (73, "中蓝"), (320, "深红"),
    (322, "天蓝"),
]
