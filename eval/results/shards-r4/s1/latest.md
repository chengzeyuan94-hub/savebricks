# Recognition evaluation

Generated: 2026-11-27T04:26:21

## test-spread

- images: 15, GT targets: 718, mean parts/image: 47.9
- detection recall: 0.8426
- detection precision: 0.9351
- raw counts: matched targets 605, detections 852, counted false positives 42, unmatched/distractor other 205, unmatched/distractor catalogue 42
- shape top-1 matched: 0.5355
- shape top-3 matched: 0.8149
- colour accuracy matched: 0.9190
- uncertain share: 0.8603
- top-1 among non-uncertain matched: 0.9068
- confident precision: 0.8992 (107/119)
- seconds/image mean: 28.520, max: 61.590

Top confusions:
- 3023 → other: 6
- 3795 → 2456: 5
- 3069 → 85984: 4
- 4032 → other: 4
- 6091 → other: 4
- 87079 → other: 4
- 3022 → other: 4
- 2431 → 3710: 4
- 3032 → other: 4
- 2420 → other: 4
- 3039 → 3003: 3
- 3002 → other: 3
- 2420 → 3022: 3
- 3460 → 3008: 3
- 11477 → other: 3
Top colour confusions:
- colour 15 → 71: 8
- colour 72 → 71: 7
- colour 71 → 15: 6
- colour 71 → 72: 5
- colour 73 → 1: 4

Per-image: image, targets, detections, matched targets, total seconds
- 000001: targets 73, detections 78, matches 67, total_s 30.827
- 000005: targets 58, detections 56, matches 55, total_s 27.832
- 000009: targets 26, detections 31, matches 23, total_s 27.883
- 000013: targets 17, detections 34, matches 13, total_s 26.161
- 000017: targets 29, detections 38, matches 25, total_s 28.432
- 000021: targets 44, detections 92, matches 40, total_s 21.644
- 000025: targets 66, detections 75, matches 62, total_s 31.379
- 000029: targets 40, detections 48, matches 37, total_s 25.324
- 000033: targets 76, detections 71, matches 51, total_s 30.137
- 000037: targets 80, detections 84, matches 72, total_s 19.911
- 000041: targets 22, detections 30, matches 19, total_s 25.723
- 000045: targets 13, detections 28, matches 9, total_s 25.213
- 000049: targets 33, detections 42, matches 27, total_s 22.811
- 000053: targets 126, detections 103, matches 92, total_s 61.590
- 000057: targets 15, detections 42, matches 13, total_s 22.928

## test-crowded

- images: 13, GT targets: 940, mean parts/image: 72.3
- detection recall: 0.7787
- detection precision: 0.7922
- raw counts: matched targets 732, detections 1420, counted false positives 192, unmatched/distractor other 496, unmatched/distractor catalogue 192
- shape top-1 matched: 0.3320
- shape top-3 matched: 0.5997
- colour accuracy matched: 0.8689
- uncertain share: 0.9401
- top-1 among non-uncertain matched: 0.8625
- confident precision: 0.8118 (69/85)
- seconds/image mean: 36.607, max: 83.237

Top confusions:
- 3622 → other: 9
- 3004 → other: 9
- 3070 → other: 8
- 4286 → other: 7
- 3039 → other: 7
- 3660 → other: 7
- 2431 → other: 7
- 59900 → other: 7
- 2420 → other: 6
- 2357 → other: 6
- 85984 → other: 6
- 3460 → other: 6
- 15068 → other: 6
- 3009 → other: 6
- 3069 → other: 6
Top colour confusions:
- colour 71 → 72: 15
- colour 0 → 72: 8
- colour 71 → 19: 8
- colour 320 → 4: 7
- colour 15 → 71: 7

Per-image: image, targets, detections, matched targets, total seconds
- 000001: targets 33, detections 72, matches 24, total_s 22.283
- 000005: targets 33, detections 79, matches 28, total_s 19.918
- 000009: targets 43, detections 98, matches 35, total_s 26.623
- 000013: targets 141, detections 102, matches 74, total_s 26.112
- 000017: targets 38, detections 93, matches 35, total_s 23.761
- 000021: targets 77, detections 141, matches 65, total_s 62.554
- 000025: targets 43, detections 72, matches 36, total_s 29.721
- 000029: targets 50, detections 94, matches 43, total_s 26.355
- 000033: targets 89, detections 118, matches 75, total_s 22.910
- 000037: targets 86, detections 78, matches 58, total_s 26.011
- 000041: targets 48, detections 69, matches 39, total_s 25.172
- 000045: targets 101, detections 175, matches 92, total_s 81.240
- 000049: targets 158, detections 229, matches 128, total_s 83.237
