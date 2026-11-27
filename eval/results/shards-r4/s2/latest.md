# Recognition evaluation

Generated: 2026-11-27T04:26:21

## test-spread

- images: 15, GT targets: 633, mean parts/image: 42.2
- detection recall: 0.9100
- detection precision: 0.8807
- raw counts: matched targets 576, detections 966, counted false positives 78, unmatched/distractor other 312, unmatched/distractor catalogue 78
- shape top-1 matched: 0.5174
- shape top-3 matched: 0.8472
- colour accuracy matched: 0.8333
- uncertain share: 0.9017
- top-1 among non-uncertain matched: 0.8817
- confident precision: 0.8632 (82/95)
- seconds/image mean: 28.042, max: 52.814

Top confusions:
- 3062 → other: 8
- 3622 → other: 8
- 4032 → 3941: 6
- 3070 → other: 6
- 3795 → 2456: 5
- 15068 → other: 5
- 2431 → 3710: 4
- 3010 → 3710: 4
- 3022 → 3003: 4
- 3024 → 3005: 4
- 3040 → other: 4
- 50950 → 11477: 3
- 3069 → 85984: 3
- 2420 → 3022: 3
- 3023 → 3004: 3
Top colour confusions:
- colour 72 → 70: 8
- colour 0 → 72: 8
- colour 19 → 25: 7
- colour 71 → 19: 7
- colour 72 → 71: 6

Per-image: image, targets, detections, matched targets, total seconds
- 000002: targets 13, detections 20, matches 11, total_s 21.474
- 000006: targets 23, detections 72, matches 18, total_s 20.991
- 000010: targets 72, detections 101, matches 63, total_s 52.814
- 000014: targets 59, detections 82, matches 55, total_s 23.675
- 000018: targets 39, detections 45, matches 36, total_s 17.907
- 000022: targets 23, detections 27, matches 20, total_s 23.660
- 000026: targets 40, detections 61, matches 36, total_s 18.170
- 000030: targets 11, detections 70, matches 10, total_s 23.547
- 000034: targets 50, detections 74, matches 50, total_s 25.231
- 000038: targets 129, detections 144, matches 121, total_s 46.959
- 000042: targets 17, detections 32, matches 13, total_s 20.825
- 000046: targets 50, detections 49, matches 46, total_s 23.480
- 000050: targets 15, detections 18, matches 10, total_s 28.102
- 000054: targets 65, detections 135, matches 61, total_s 49.211
- 000058: targets 27, detections 36, matches 26, total_s 24.585

## test-crowded

- images: 12, GT targets: 833, mean parts/image: 69.4
- detection recall: 0.7671
- detection precision: 0.7092
- raw counts: matched targets 639, detections 1523, counted false positives 262, unmatched/distractor other 622, unmatched/distractor catalogue 262
- shape top-1 matched: 0.4100
- shape top-3 matched: 0.6714
- colour accuracy matched: 0.8873
- uncertain share: 0.9317
- top-1 among non-uncertain matched: 0.9072
- confident precision: 0.8462 (88/104)
- seconds/image mean: 51.491, max: 84.623

Top confusions:
- 3298 → other: 8
- 3003 → other: 7
- 2420 → other: 6
- 3622 → other: 5
- 3023 → other: 5
- 4286 → other: 5
- 85984 → other: 5
- 3460 → 3666: 4
- 3002 → 3003: 4
- 2456 → other: 4
- 3022 → other: 4
- 6636 → 2431: 4
- 2456 → 3001: 4
- 59900 → other: 4
- 3070 → 54200: 4
Top colour confusions:
- colour 4 → 320: 8
- colour 71 → 72: 8
- colour 15 → 71: 6
- colour 72 → 0: 5
- colour 72 → 71: 5

Per-image: image, targets, detections, matched targets, total seconds
- 000002: targets 64, detections 142, matches 55, total_s 58.742
- 000006: targets 69, detections 121, matches 59, total_s 32.418
- 000010: targets 50, detections 122, matches 39, total_s 51.119
- 000014: targets 33, detections 90, matches 24, total_s 19.926
- 000018: targets 71, detections 89, matches 47, total_s 25.768
- 000022: targets 67, detections 123, matches 57, total_s 51.200
- 000026: targets 83, detections 131, matches 70, total_s 68.757
- 000030: targets 51, detections 116, matches 40, total_s 80.832
- 000034: targets 120, detections 231, matches 92, total_s 84.623
- 000038: targets 68, detections 149, matches 60, total_s 57.976
- 000042: targets 52, detections 120, matches 41, total_s 56.348
- 000046: targets 105, detections 89, matches 55, total_s 30.181
