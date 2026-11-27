# Recognition evaluation

Generated: 2026-11-27T02:01:30

## test-spread

- images: 15, GT targets: 633, mean parts/image: 42.2
- detection recall: 0.9131
- detection precision: 0.7497
- shape top-1 matched: 0.5208
- shape top-3 matched: 0.8426
- colour accuracy matched: 0.8253
- uncertain share: 0.8945
- top-1 among non-uncertain matched: 0.8739
- confident precision: 0.7886 (97/123)
- seconds/image mean: 39.041, max: 62.291

Top confusions:
- 3622 → other: 8
- 3062 → other: 7
- 3070 → other: 5
- 3795 → 2456: 5
- 3010 → 3710: 5
- 4032 → 3941: 5
- 3023 → 3004: 4
- 2431 → 3710: 4
- 3022 → 3003: 4
- 98138 → 6141: 4
- 3040 → other: 4
- 3069 → 85984: 3
- 2420 → 3022: 3
- 59900 → 3062: 3
- 3024 → 3005: 3
Top colour confusions:
- colour 15 → 19: 11
- colour 72 → 71: 9
- colour 0 → 72: 9
- colour 72 → 70: 8
- colour 19 → 25: 7

## test-crowded

- images: 12, GT targets: 833, mean parts/image: 69.4
- detection recall: 0.7695
- detection precision: 0.6601
- shape top-1 matched: 0.4150
- shape top-3 matched: 0.6708
- colour accuracy matched: 0.8846
- uncertain share: 0.9079
- top-1 among non-uncertain matched: 0.8598
- confident precision: 0.6479 (92/142)
- seconds/image mean: 66.304, max: 92.836

Top confusions:
- 4286 → other: 6
- 3039 → other: 6
- 2456 → other: 5
- 2420 → other: 5
- 3660 → other: 5
- 85984 → other: 5
- 3069 → other: 5
- 3460 → 3666: 4
- 3002 → 3003: 4
- 3022 → other: 4
- 6636 → 2431: 4
- 2456 → 3001: 4
- 3070 → 54200: 4
- 6141 → other: 4
- 3009 → other: 4
Top colour confusions:
- colour 71 → 72: 8
- colour 4 → 320: 7
- colour 72 → 71: 6
- colour 72 → 0: 5
- colour 15 → 71: 5
