# Recognition evaluation

Generated: 2026-11-27T02:01:30

## test-spread

- images: 15, GT targets: 718, mean parts/image: 47.9
- detection recall: 0.8705
- detection precision: 0.8865
- shape top-1 matched: 0.5408
- shape top-3 matched: 0.8176
- colour accuracy matched: 0.9216
- uncertain share: 0.8544
- top-1 among non-uncertain matched: 0.8951
- confident precision: 0.8889 (128/144)
- seconds/image mean: 39.618, max: 65.976

Top confusions:
- 3023 → other: 6
- 6091 → other: 5
- 3069 → 85984: 5
- 3024 → other: 5
- 3795 → 2456: 5
- 2431 → 3710: 5
- 2420 → 3022: 4
- 3460 → 3008: 4
- 3022 → 3003: 4
- 3068 → other: 4
- 3666 → 3009: 4
- 3005 → other: 4
- 3022 → other: 4
- 3032 → other: 4
- 3005 → 3024: 4
Top colour confusions:
- colour 72 → 71: 8
- colour 15 → 71: 6
- colour 71 → 15: 6
- colour 71 → 72: 4
- colour 73 → 1: 4

## test-crowded

- images: 13, GT targets: 940, mean parts/image: 72.3
- detection recall: 0.7713
- detection precision: 0.7688
- shape top-1 matched: 0.3393
- shape top-3 matched: 0.5903
- colour accuracy matched: 0.8717
- uncertain share: 0.9202
- top-1 among non-uncertain matched: 0.8738
- confident precision: 0.7826 (90/115)
- seconds/image mean: 52.117, max: 79.818

Top confusions:
- 3070 → other: 7
- 3941 → other: 7
- 15068 → other: 6
- 3460 → other: 6
- 2431 → other: 6
- 3666 → 3710: 6
- 3022 → other: 5
- 2420 → other: 5
- 3070 → 54200: 5
- 2357 → other: 5
- 11477 → other: 5
- 6636 → other: 5
- 3031 → other: 5
- 85984 → other: 5
- 3622 → other: 5
Top colour confusions:
- colour 71 → 72: 14
- colour 0 → 72: 8
- colour 15 → 71: 8
- colour 320 → 4: 7
- colour 71 → 19: 7
