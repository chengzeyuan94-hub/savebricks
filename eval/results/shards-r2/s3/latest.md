# Recognition evaluation

Generated: 2026-11-27T03:00:24

## test-spread

- images: 15, GT targets: 876, mean parts/image: 58.4
- detection recall: 0.8459
- detection precision: 0.8749
- raw counts: matched targets 741, detections 1278, counted false positives 106, unmatched/distractor other 431, unmatched/distractor catalogue 106
- shape top-1 matched: 0.4669
- shape top-3 matched: 0.7625
- colour accuracy matched: 0.8381
- uncertain share: 0.9171
- top-1 among non-uncertain matched: 0.9307
- confident precision: 0.8868 (94/106)
- seconds/image mean: 32.248, max: 61.157

Top confusions:
- 3010 → other: 11
- 3941 → other: 7
- 3666 → 3009: 6
- 63864 → other: 6
- 6141 → other: 6
- 3004 → other: 6
- 15068 → other: 6
- 50950 → other: 6
- 3008 → other: 5
- 4032 → 3941: 5
- 2357 → other: 5
- 3795 → 2456: 5
- 4032 → other: 5
- 3039 → other: 5
- 3660 → other: 5
Top colour confusions:
- colour 71 → 15: 15
- colour 15 → 71: 13
- colour 1 → 73: 12
- colour 72 → 71: 10
- colour 72 → 70: 8

Per-image: image, targets, detections, matched targets, total seconds
- 000003: targets 50, detections 66, matches 44, total_s 20.483
- 000007: targets 28, detections 28, matches 25, total_s 23.553
- 000011: targets 19, detections 32, matches 18, total_s 25.446
- 000015: targets 38, detections 45, matches 32, total_s 17.038
- 000019: targets 73, detections 84, matches 67, total_s 26.244
- 000023: targets 105, detections 91, matches 84, total_s 25.258
- 000027: targets 84, detections 71, matches 61, total_s 26.785
- 000031: targets 96, detections 112, matches 86, total_s 54.262
- 000035: targets 14, detections 40, matches 12, total_s 27.383
- 000039: targets 79, detections 89, matches 74, total_s 34.362
- 000043: targets 70, detections 83, matches 66, total_s 27.448
- 000047: targets 79, detections 103, matches 69, total_s 47.519
- 000051: targets 104, detections 86, matches 67, total_s 33.318
- 000055: targets 15, detections 321, matches 14, total_s 61.157
- 000059: targets 22, detections 27, matches 22, total_s 33.471

## test-crowded

- images: 12, GT targets: 1108, mean parts/image: 92.3
- detection recall: 0.7491
- detection precision: 0.7431
- raw counts: matched targets 830, detections 1944, counted false positives 287, unmatched/distractor other 827, unmatched/distractor catalogue 287
- shape top-1 matched: 0.3205
- shape top-3 matched: 0.5988
- colour accuracy matched: 0.8422
- uncertain share: 0.9414
- top-1 among non-uncertain matched: 0.9326
- confident precision: 0.7281 (83/114)
- seconds/image mean: 40.794, max: 58.385

Top confusions:
- 3665 → other: 13
- 50950 → other: 12
- 6141 → other: 9
- 11477 → other: 8
- 2420 → other: 8
- 26603 → other: 8
- 3001 → other: 8
- 3070 → other: 7
- 3622 → other: 7
- 3039 → other: 7
- 3004 → other: 7
- 3009 → other: 7
- 3021 → other: 7
- 4032 → other: 6
- 3062 → other: 6
Top colour confusions:
- colour 71 → 15: 11
- colour 15 → 71: 11
- colour 72 → 70: 10
- colour 19 → 25: 7
- colour 0 → 72: 7

Per-image: image, targets, detections, matched targets, total seconds
- 000003: targets 36, detections 70, matches 31, total_s 19.935
- 000007: targets 28, detections 83, matches 18, total_s 23.361
- 000011: targets 118, detections 243, matches 88, total_s 55.643
- 000015: targets 85, detections 201, matches 73, total_s 54.219
- 000019: targets 114, detections 112, matches 71, total_s 58.385
- 000023: targets 113, detections 214, matches 91, total_s 51.080
- 000027: targets 140, detections 224, matches 114, total_s 57.666
- 000031: targets 78, detections 179, matches 52, total_s 54.175
- 000035: targets 181, detections 233, matches 134, total_s 39.740
- 000039: targets 94, detections 201, matches 73, total_s 34.976
- 000043: targets 32, detections 107, matches 25, total_s 18.958
- 000047: targets 89, detections 77, matches 60, total_s 21.395
