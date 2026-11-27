# Recognition evaluation

Generated: 2026-11-27T03:58:49

## test-spread

- images: 15, GT targets: 876, mean parts/image: 58.4
- detection recall: 0.8459
- detection precision: 0.8864
- raw counts: matched targets 741, detections 1278, counted false positives 95, unmatched/distractor other 442, unmatched/distractor catalogue 95
- shape top-1 matched: 0.4602
- shape top-3 matched: 0.7611
- colour accuracy matched: 0.8462
- uncertain share: 0.9272
- top-1 among non-uncertain matched: 0.9121
- confident precision: 0.8925 (83/93)
- seconds/image mean: 30.597, max: 56.322

Top confusions:
- 3010 → other: 11
- 3941 → other: 7
- 6141 → other: 7
- 3666 → 3009: 6
- 63864 → other: 6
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
- colour 71 → 15: 14
- colour 15 → 71: 12
- colour 1 → 73: 11
- colour 71 → 72: 10
- colour 0 → 72: 9

Per-image: image, targets, detections, matched targets, total seconds
- 000003: targets 50, detections 66, matches 44, total_s 22.054
- 000007: targets 28, detections 28, matches 25, total_s 24.764
- 000011: targets 19, detections 32, matches 18, total_s 24.358
- 000015: targets 38, detections 45, matches 32, total_s 17.538
- 000019: targets 73, detections 84, matches 67, total_s 25.999
- 000023: targets 105, detections 91, matches 84, total_s 26.238
- 000027: targets 84, detections 71, matches 61, total_s 28.392
- 000031: targets 96, detections 112, matches 86, total_s 52.358
- 000035: targets 14, detections 40, matches 12, total_s 26.858
- 000039: targets 79, detections 89, matches 74, total_s 27.665
- 000043: targets 70, detections 83, matches 66, total_s 24.987
- 000047: targets 79, detections 103, matches 69, total_s 39.898
- 000051: targets 104, detections 86, matches 67, total_s 31.181
- 000055: targets 15, detections 321, matches 14, total_s 56.322
- 000059: targets 22, detections 27, matches 22, total_s 30.344

## test-crowded

- images: 12, GT targets: 1108, mean parts/image: 92.3
- detection recall: 0.7491
- detection precision: 0.7664
- raw counts: matched targets 830, detections 1944, counted false positives 253, unmatched/distractor other 861, unmatched/distractor catalogue 253
- shape top-1 matched: 0.3193
- shape top-3 matched: 0.5988
- colour accuracy matched: 0.8614
- uncertain share: 0.9522
- top-1 among non-uncertain matched: 0.9518
- confident precision: 0.8495 (79/93)
- seconds/image mean: 43.004, max: 62.226

Top confusions:
- 3665 → other: 13
- 50950 → other: 11
- 6141 → other: 10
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
- colour 15 → 71: 11
- colour 71 → 15: 7
- colour 0 → 72: 7
- colour 72 → 0: 7
- colour 320 → 4: 6

Per-image: image, targets, detections, matched targets, total seconds
- 000003: targets 36, detections 70, matches 31, total_s 22.345
- 000007: targets 28, detections 83, matches 18, total_s 24.808
- 000011: targets 118, detections 243, matches 88, total_s 58.144
- 000015: targets 85, detections 201, matches 73, total_s 53.369
- 000019: targets 114, detections 112, matches 71, total_s 62.226
- 000023: targets 113, detections 214, matches 91, total_s 55.785
- 000027: targets 140, detections 224, matches 114, total_s 57.337
- 000031: targets 78, detections 179, matches 52, total_s 52.478
- 000035: targets 181, detections 233, matches 134, total_s 42.529
- 000039: targets 94, detections 201, matches 73, total_s 44.489
- 000043: targets 32, detections 107, matches 25, total_s 20.824
- 000047: targets 89, detections 77, matches 60, total_s 21.709
