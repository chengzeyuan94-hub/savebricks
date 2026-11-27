# Recognition evaluation

Generated: 2026-11-27T02:01:30

## test-spread

- images: 15, GT targets: 802, mean parts/image: 53.5
- detection recall: 0.9077
- detection precision: 0.9066
- shape top-1 matched: 0.5604
- shape top-3 matched: 0.8352
- colour accuracy matched: 0.9203
- uncertain share: 0.8140
- top-1 among non-uncertain matched: 0.9157
- confident precision: 0.8398 (152/181)
- seconds/image mean: 40.869, max: 69.416

Top confusions:
- 3660 → other: 6
- 3005 → other: 6
- 3023 → other: 6
- 11477 → other: 5
- 3666 → 3009: 5
- 3068 → 3022: 5
- 6636 → 2431: 5
- 3004 → other: 4
- 3460 → 3666: 4
- 3003 → other: 4
- 3070 → 54200: 4
- 6141 → other: 4
- 2420 → 2357: 4
- 3021 → 3002: 4
- 4032 → 3941: 4
Top colour confusions:
- colour 15 → 71: 6
- colour 71 → 15: 6
- colour 0 → 72: 5
- colour 72 → 71: 5
- colour 1 → 73: 4

## test-crowded

- images: 13, GT targets: 1060, mean parts/image: 81.5
- detection recall: 0.7906
- detection precision: 0.7536
- shape top-1 matched: 0.3484
- shape top-3 matched: 0.6575
- colour accuracy matched: 0.8628
- uncertain share: 0.9399
- top-1 among non-uncertain matched: 0.8119
- confident precision: 0.7593 (82/108)
- seconds/image mean: 55.902, max: 86.236

Top confusions:
- 3024 → other: 10
- 3710 → other: 10
- 3622 → other: 9
- 2420 → other: 7
- 3298 → 3039: 7
- 6141 → other: 7
- 2431 → other: 7
- 3941 → other: 7
- 11477 → other: 7
- 2357 → other: 6
- 3023 → other: 6
- 63864 → other: 6
- 3070 → 54200: 5
- 3660 → other: 5
- 3665 → 3040: 5
Top colour confusions:
- colour 15 → 71: 18
- colour 15 → 19: 15
- colour 72 → 70: 13
- colour 71 → 72: 12
- colour 19 → 25: 7
