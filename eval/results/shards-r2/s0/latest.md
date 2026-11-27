# Recognition evaluation

Generated: 2026-11-27T03:00:24

## test-spread

- images: 15, GT targets: 802, mean parts/image: 53.5
- detection recall: 0.8953
- detection precision: 0.9435
- raw counts: matched targets 718, detections 943, counted false positives 43, unmatched/distractor other 182, unmatched/distractor catalogue 43
- shape top-1 matched: 0.5529
- shape top-3 matched: 0.8496
- colour accuracy matched: 0.9220
- uncertain share: 0.8462
- top-1 among non-uncertain matched: 0.9375
- confident precision: 0.9310 (135/145)
- seconds/image mean: 34.923, max: 57.792

Top confusions:
- 3023 → other: 8
- 3660 → other: 6
- 3004 → other: 5
- 11477 → other: 5
- 3003 → other: 5
- 3068 → 3022: 5
- 3005 → other: 5
- 6636 → 2431: 5
- 63864 → 85984: 5
- 3021 → 3002: 5
- 3460 → 3666: 4
- 3666 → 3009: 4
- 3005 → 3040: 4
- 2420 → 2357: 4
- 4032 → 3941: 4
Top colour confusions:
- colour 71 → 15: 7
- colour 15 → 71: 6
- colour 1 → 73: 4
- colour 0 → 72: 4
- colour 70 → 71: 4

Per-image: image, targets, detections, matched targets, total seconds
- 000000: targets 124, detections 125, matches 113, total_s 55.718
- 000004: targets 23, detections 28, matches 20, total_s 25.077
- 000008: targets 66, detections 71, matches 61, total_s 25.746
- 000012: targets 116, detections 114, matches 99, total_s 57.792
- 000016: targets 51, detections 50, matches 44, total_s 23.679
- 000020: targets 24, detections 27, matches 23, total_s 36.878
- 000024: targets 94, detections 110, matches 88, total_s 34.436
- 000028: targets 35, detections 48, matches 28, total_s 41.273
- 000032: targets 72, detections 78, matches 63, total_s 46.661
- 000036: targets 67, detections 72, matches 61, total_s 44.356
- 000040: targets 34, detections 45, matches 32, total_s 25.386
- 000044: targets 33, detections 37, matches 32, total_s 27.084
- 000048: targets 14, detections 18, matches 14, total_s 25.730
- 000052: targets 30, detections 68, matches 26, total_s 25.342
- 000056: targets 19, detections 52, matches 14, total_s 28.686

## test-crowded

- images: 13, GT targets: 1060, mean parts/image: 81.5
- detection recall: 0.7830
- detection precision: 0.7764
- raw counts: matched targets 830, detections 1765, counted false positives 239, unmatched/distractor other 696, unmatched/distractor catalogue 239
- shape top-1 matched: 0.3470
- shape top-3 matched: 0.6614
- colour accuracy matched: 0.8614
- uncertain share: 0.9501
- top-1 among non-uncertain matched: 0.8554
- confident precision: 0.8068 (71/88)
- seconds/image mean: 39.460, max: 61.688

Top confusions:
- 3024 → other: 11
- 3622 → other: 10
- 3710 → other: 9
- 2431 → other: 8
- 63864 → other: 8
- 2420 → other: 7
- 3298 → 3039: 7
- 6141 → other: 7
- 3069 → other: 7
- 3941 → other: 6
- 87079 → other: 6
- 11477 → other: 6
- 3070 → 54200: 5
- 3660 → other: 5
- 59900 → other: 5
Top colour confusions:
- colour 15 → 71: 18
- colour 15 → 19: 15
- colour 72 → 70: 13
- colour 71 → 72: 12
- colour 19 → 25: 7

Per-image: image, targets, detections, matched targets, total seconds
- 000000: targets 80, detections 144, matches 67, total_s 51.262
- 000004: targets 44, detections 74, matches 37, total_s 23.911
- 000008: targets 43, detections 79, matches 32, total_s 22.016
- 000012: targets 103, detections 209, matches 92, total_s 56.167
- 000016: targets 57, detections 93, matches 43, total_s 25.854
- 000020: targets 68, detections 170, matches 55, total_s 46.862
- 000024: targets 43, detections 93, matches 37, total_s 19.022
- 000028: targets 106, detections 153, matches 78, total_s 55.242
- 000032: targets 112, detections 176, matches 79, total_s 59.535
- 000036: targets 144, detections 157, matches 105, total_s 61.688
- 000040: targets 58, detections 84, matches 48, total_s 18.448
- 000044: targets 109, detections 204, matches 95, total_s 36.475
- 000048: targets 93, detections 129, matches 62, total_s 36.504
