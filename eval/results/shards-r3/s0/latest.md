# Recognition evaluation

Generated: 2026-11-27T03:58:49

## test-spread

- images: 15, GT targets: 802, mean parts/image: 53.5
- detection recall: 0.8953
- detection precision: 0.9472
- raw counts: matched targets 718, detections 943, counted false positives 40, unmatched/distractor other 185, unmatched/distractor catalogue 40
- shape top-1 matched: 0.5446
- shape top-3 matched: 0.8496
- colour accuracy matched: 0.9234
- uncertain share: 0.8643
- top-1 among non-uncertain matched: 0.9291
- confident precision: 0.9219 (118/128)
- seconds/image mean: 30.279, max: 56.824

Top confusions:
- 3023 → other: 8
- 3660 → other: 6
- 3005 → other: 6
- 6141 → other: 6
- 3004 → other: 5
- 11477 → other: 5
- 3003 → other: 5
- 3068 → 3022: 5
- 6636 → 2431: 5
- 63864 → 85984: 5
- 3021 → 3002: 5
- 3460 → 3666: 4
- 3666 → 3009: 4
- 3005 → 3040: 4
- 2420 → 2357: 4
Top colour confusions:
- colour 15 → 71: 6
- colour 71 → 15: 6
- colour 1 → 73: 4
- colour 0 → 72: 4
- colour 70 → 71: 4

Per-image: image, targets, detections, matched targets, total seconds
- 000000: targets 124, detections 125, matches 113, total_s 55.058
- 000004: targets 23, detections 28, matches 20, total_s 25.825
- 000008: targets 66, detections 71, matches 61, total_s 27.134
- 000012: targets 116, detections 114, matches 99, total_s 56.824
- 000016: targets 51, detections 50, matches 44, total_s 23.748
- 000020: targets 24, detections 27, matches 23, total_s 28.082
- 000024: targets 94, detections 110, matches 88, total_s 24.487
- 000028: targets 35, detections 48, matches 28, total_s 23.813
- 000032: targets 72, detections 78, matches 63, total_s 28.761
- 000036: targets 67, detections 72, matches 61, total_s 36.082
- 000040: targets 34, detections 45, matches 32, total_s 24.425
- 000044: targets 33, detections 37, matches 32, total_s 22.979
- 000048: targets 14, detections 18, matches 14, total_s 25.625
- 000052: targets 30, detections 68, matches 26, total_s 27.331
- 000056: targets 19, detections 52, matches 14, total_s 24.017

## test-crowded

- images: 13, GT targets: 1060, mean parts/image: 81.5
- detection recall: 0.7830
- detection precision: 0.7808
- raw counts: matched targets 830, detections 1765, counted false positives 233, unmatched/distractor other 702, unmatched/distractor catalogue 233
- shape top-1 matched: 0.3434
- shape top-3 matched: 0.6614
- colour accuracy matched: 0.8614
- uncertain share: 0.9530
- top-1 among non-uncertain matched: 0.8718
- confident precision: 0.8193 (68/83)
- seconds/image mean: 41.452, max: 70.543

Top confusions:
- 3024 → other: 12
- 3622 → other: 10
- 3710 → other: 9
- 6141 → other: 8
- 2431 → other: 8
- 3069 → other: 8
- 63864 → other: 8
- 2420 → other: 7
- 3298 → 3039: 7
- 59900 → other: 6
- 3941 → other: 6
- 54200 → other: 6
- 87079 → other: 6
- 11477 → other: 6
- 3070 → other: 5
Top colour confusions:
- colour 15 → 71: 15
- colour 71 → 72: 12
- colour 72 → 70: 11
- colour 15 → 19: 11
- colour 320 → 4: 7

Per-image: image, targets, detections, matched targets, total seconds
- 000000: targets 80, detections 144, matches 67, total_s 51.582
- 000004: targets 44, detections 74, matches 37, total_s 22.917
- 000008: targets 43, detections 79, matches 32, total_s 22.816
- 000012: targets 103, detections 209, matches 92, total_s 61.770
- 000016: targets 57, detections 93, matches 43, total_s 24.523
- 000020: targets 68, detections 170, matches 55, total_s 49.750
- 000024: targets 43, detections 93, matches 37, total_s 19.542
- 000028: targets 106, detections 153, matches 78, total_s 59.228
- 000032: targets 112, detections 176, matches 79, total_s 62.029
- 000036: targets 144, detections 157, matches 105, total_s 70.543
- 000040: targets 58, detections 84, matches 48, total_s 21.553
- 000044: targets 109, detections 204, matches 95, total_s 38.208
- 000048: targets 93, detections 129, matches 62, total_s 34.417
