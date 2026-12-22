import cafeJson from '@contracts/cafe.v1.json';
import type { CafeManifest } from '@/types/contract';

export const CAFE_MANIFEST: CafeManifest = cafeJson as CafeManifest;

export const PLAYER_RADIUS = 12;
export const PLAYER_SPEED = 160;
export const SEARCH_DISTANCE = 48;
export const SEARCH_DURATION_MS = 750;
