import { CAFE_MANIFEST, PLAYER_RADIUS } from '@/contracts/cafe';
import type { WallRect } from '@/types/contract';

export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: WallRect
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

export function canStandAt(x: number, y: number, radius = PLAYER_RADIUS): boolean {
  if (
    x < radius ||
    y < radius ||
    x > CAFE_MANIFEST.width - radius ||
    y > CAFE_MANIFEST.height - radius
  ) {
    return false;
  }
  for (const wall of CAFE_MANIFEST.walls) {
    if (circleIntersectsRect(x, y, radius, wall)) {
      return false;
    }
  }
  return true;
}

/**
 * Slides circle position cleanly along axis-aligned café walls.
 */
export function moveWithWallSlide(
  startX: number,
  startY: number,
  deltaX: number,
  deltaY: number,
  radius = PLAYER_RADIUS
): { x: number; y: number } {
  let nextX = startX;
  let nextY = startY;

  const tryX = startX + deltaX;
  if (canStandAt(tryX, nextY, radius)) {
    nextX = tryX;
  }

  const tryY = startY + deltaY;
  if (canStandAt(nextX, tryY, radius)) {
    nextY = tryY;
  }

  return { x: nextX, y: nextY };
}

export function distanceBetween(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}
