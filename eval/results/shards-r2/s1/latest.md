# Recognition evaluation

Generated: 2026-11-27T03:00:24

## test-spread

- images: 15, GT targets: 718, mean parts/image: 47.9
- detection recall: 0.8426
- detection precision: 0.9336
- raw counts: matched targets 605, detections 852, counted false positives 43, unmatched/distractor other 204, unmatched/distractor catalogue 43
- shape top-1 matched: 0.5405
- shape top-3 matched: 0.8149
- colour accuracy matched: 0.9157
- uncertain share: 0.8545
- top-1 among non-uncertain matched: 0.9106
- confident precision: 0.9032 (112/124)
- seconds/image mean: 29.243, max: 60.071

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
- colour 72 → 71: 8
- colour 71 → 15: 6
- colour 71 → 72: 4
- colour 73 → 1: 4

Per-image: image, targets, detections, matched targets, total seconds
- 000001: targets 73, detections 78, matches 67, total_s 30.884
- 000005: targets 58, detections 56, matches 55, total_s 26.275
- 000009: targets 26, detections 31, matches 23, total_s 29.536
- 000013: targets 17, detections 34, matches 13, total_s 24.186
- 000017: targets 29, detections 38, matches 25, total_s 25.892
- 000021: targets 44, detections 92, matches 40, total_s 22.737
- 000025: targets 66, detections 75, matches 62, total_s 29.989
- 000029: targets 40, detections 48, matches 37, total_s 28.030
- 000033: targets 76, detections 71, matches 51, total_s 28.727
- 000037: targets 80, detections 84, matches 72, total_s 20.190
- 000041: targets 22, detections 30, matches 19, total_s 27.436
- 000045: targets 13, detections 28, matches 9, total_s 30.787
- 000049: targets 33, detections 42, matches 27, total_s 29.326
- 000053: targets 126, detections 103, matches 92, total_s 60.071
- 000057: targets 15, detections 42, matches 13, total_s 24.585

## test-crowded

- images: 13, GT targets: 940, mean parts/image: 72.3
- detection recall: 0.7787
- detection precision: 0.7896
- raw counts: matched targets 732, detections 1420, counted false positives 195, unmatched/distractor other 493, unmatched/distractor catalogue 195
- shape top-1 matched: 0.3333
- shape top-3 matched: 0.5997
- colour accuracy matched: 0.8689
- uncertain share: 0.9387
- top-1 among non-uncertain matched: 0.8519
- confident precision: 0.7931 (69/87)
- seconds/image mean: 33.255, max: 62.193

Top confusions:
- 3622 → other: 9
- 3004 → other: 9
- 4286 → other: 7
- 3039 → other: 7
- 3660 → other: 7
- 2431 → other: 7
- 3070 → other: 7
- 2420 → other: 6
- 2357 → other: 6
- 85984 → other: 6
- 3460 → other: 6
- 15068 → other: 6
- 3009 → other: 6
- 3069 → other: 6
- 3941 → other: 6
Top colour confusions:
- colour 71 → 72: 12
- colour 0 → 72: 8
- colour 71 → 19: 8
- colour 320 → 4: 7
- colour 15 → 71: 7

Per-image: image, targets, detections, matched targets, total seconds
- 000001: targets 33, detections 72, matches 24, total_s 22.187
- 000005: targets 33, detections 79, matches 28, total_s 16.976
- 000009: targets 43, detections 98, matches 35, total_s 28.291
- 000013: targets 141, detections 102, matches 74, total_s 27.360
- 000017: targets 38, detections 93, matches 35, total_s 21.930
- 000021: targets 77, detections 141, matches 65, total_s 61.502
- 000025: targets 43, detections 72, matches 36, total_s 31.408
- 000029: targets 50, detections 94, matches 43, total_s 24.648
- 000033: targets 89, detections 118, matches 75, total_s 24.302
- 000037: targets 86, detections 78, matches 58, total_s 28.166
- 000041: targets 48, detections 69, matches 39, total_s 27.881
- 000045: targets 101, detections 175, matches 92, total_s 55.476
- 000049: targets 158, detections 229, matches 128, total_s 62.193
