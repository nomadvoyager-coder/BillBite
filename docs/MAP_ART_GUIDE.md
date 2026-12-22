# Café visual implementation
Use contracts/cafe.v1.json unchanged. Coordinate origin upper left, y down, walls rectangles, points are interaction anchors NOT furniture centers. Player positions are feet/collision centers. Draw floor and furniture at the rectangles below; decorative additions cannot block corridors or imply searchable objects. Use pixel-art original or licensed assets, warm timber floors, muted cream walls, plants and Indian café character. NPC at (736,170), six central spawns. Keep HUD outside world collision space. Render at 960×640 and scale camera to viewport; mobile joystick and interact button. Do not embed the supplied café screenshot as a collision map.

| Object | Furniture rectangle x,y,w,h | Interaction anchor x,y |
|---|---|---|
| fridge_01 | (48, 48, 64, 72) | (80, 138) |
| cupboard_01 | (136, 48, 88, 56) | (180, 122) |
| shelf_01 | (248, 48, 88, 56) | (292, 122) |
| crate_01 | (360, 48, 64, 56) | (392, 122) |
| prep_01 | (448, 48, 120, 56) | (508, 122) |
| oven_01 | (592, 48, 88, 56) | (636, 122) |
| shelf_02 | (704, 48, 88, 56) | (748, 122) |
| cabinet_01 | (816, 48, 88, 56) | (860, 122) |
| table_01 | (64, 216, 100, 72) | (114, 198) |
| table_02 | (264, 216, 100, 72) | (314, 198) |
| table_03 | (64, 392, 100, 72) | (114, 374) |
| table_04 | (264, 392, 100, 72) | (314, 374) |
| counter_01 | (592, 216, 288, 56) | (736, 290) |
| display_01 | (464, 216, 80, 72) | (504, 306) |
| drawer_01 | (816, 392, 88, 64) | (860, 374) |
| crate_02 | (704, 392, 64, 64) | (736, 374) |
| sink_01 | (592, 392, 64, 64) | (624, 374) |
| cabinet_02 | (816, 536, 88, 56) | (860, 518) |
| shelf_03 | (704, 536, 64, 56) | (736, 518) |
| crate_03 | (592, 536, 64, 56) | (624, 518) |

## Characters
Reference: chibi glasses character, four rows (down, left, right, up), four animation frames per row. Use uniform transparent 48×48 or 64×64 frames, consistent foot anchor, nearest-neighbor scaling. Six color variants of clothing, name labels, no customization system. NPC: friendly Indian chaiwala with orange turban and mustard vest, stationary pixel sprite; optional illustrated portrait in clue panel. User-provided imagery is reference only until permission and production asset quality verified. Use procedural placeholders first; replace art without changing collision geometry.

## Verification
Manifest checked for unique IDs and all six spawns, twenty anchors and NPC reachable on a conservative 2px grid with 12px clearance. Runtime collision and actual gameplay still require testing.
