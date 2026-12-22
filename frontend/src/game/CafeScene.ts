import Phaser from 'phaser';
import {
  CAFE_MANIFEST,
  PLAYER_SPEED,
  SEARCH_DISTANCE,
  SEARCH_DURATION_MS,
} from '@/contracts/cafe';
import {
  ensureCafeBackgroundTexture,
  ensureChaiwalaTexture,
  ensureChibiSpriteSheet,
  PLAYER_COLOR_VARIANTS,
} from '@/game/cafeTextures';
import type {
  GameStateSnapshot,
  PlayerSnapshot,
  SearchPoint,
} from '@/types/contract';
import { distanceBetween, moveWithWallSlide } from '@/utils/collision';

export interface CafeSceneCallbacks {
  onMoveInput: (dx: number, dy: number) => void;
  onSearchPoint: (pointId: string) => void;
  onNpcInteract: () => void;
  onProximityChange: (target: { kind: 'point'; point: SearchPoint } | { kind: 'npc' } | null) => void;
}

interface PlayerVisual {
  userId: string;
  variantIdx: number;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
  lastDir: 'down' | 'left' | 'right' | 'up';
  searchRing: Phaser.GameObjects.Graphics;
}

export class CafeScene extends Phaser.Scene {
  private callbacks: CafeSceneCallbacks;
  private currentUserId = '';
  private snapshot: GameStateSnapshot | null = null;
  private lastServerTimeMs = 0;

  private playerVisuals = new Map<string, PlayerVisual>();
  private localPredPos: { x: number; y: number } | null = null;
  private searchStartLocalMs = 0;
  private activeSearchPointId: string | null = null;

  private keys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
  };

  private joystickVec = { dx: 0, dy: 0 };
  private lastSentMoveAt = 0;
  private lastSentNonZero = false;

  private promptContainer!: Phaser.GameObjects.Container;
  private promptBg!: Phaser.GameObjects.Rectangle;
  private promptText!: Phaser.GameObjects.Text;
  private searchProgressGfx!: Phaser.GameObjects.Graphics;
  private pointMarkers = new Map<string, Phaser.GameObjects.Arc>();
  private lastProximityKey = '';
  private isCreated = false;
  private pendingSnapshot: { snapshot: GameStateSnapshot; currentUserId: string } | null = null;
  private cameraMode: 'auto' | 'follow' | 'overview' = 'auto';
  private followingUserId: string | null = null;

  constructor(callbacks: CafeSceneCallbacks) {
    super({ key: 'CafeScene' });
    this.callbacks = callbacks;
  }

  create(): void {
    const bgKey = ensureCafeBackgroundTexture(this);
    this.add.image(480, 320, bgKey).setDepth(0);

    // Pre-generate 6 chibi sprite sheets & animation sets
    for (let i = 0; i < PLAYER_COLOR_VARIANTS.length; i++) {
      const sheetKey = ensureChibiSpriteSheet(this, i);
      const dirs = ['down', 'left', 'right', 'up'] as const;
      dirs.forEach((dir, rowIdx) => {
        const animKey = `${sheetKey}_${dir}`;
        if (!this.anims.exists(animKey)) {
          this.anims.create({
            key: animKey,
            frames: this.anims.generateFrameNumbers(sheetKey, {
              start: rowIdx * 4,
              end: rowIdx * 4 + 3,
            }),
            frameRate: 8,
            repeat: -1,
          });
        }
      });
    }

    // Draw all 20 furniture rectangles matching CAFE_MANIFEST.walls & search_points
    this.drawFurnitureLayer();

    // Draw subtle search point anchor dots (never reveals secret locations)
    for (const sp of CAFE_MANIFEST.search_points) {
      const marker = this.add
        .circle(sp.x, sp.y, 7, 0xf59e0b, 0.22)
        .setStrokeStyle(1.5, 0xb45309, 0.55)
        .setDepth(2);
      this.pointMarkers.set(sp.id, marker);
    }

    // Draw Chaiwala NPC at exact manifest coordinate (736, 170)
    const npcKey = ensureChaiwalaTexture(this);
    this.add
      .image(CAFE_MANIFEST.npc.x, CAFE_MANIFEST.npc.y - 10, npcKey)
      .setDepth(10);

    this.add
      .text(CAFE_MANIFEST.npc.x, CAFE_MANIFEST.npc.y - 46, 'Chaiwala', {
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#FFFDF9',
        backgroundColor: '#8B3A12',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(30);

    // Floating proximity prompt
    this.promptBg = this.add
      .rectangle(0, 0, 150, 24, 0x2b1d14, 0.92)
      .setStrokeStyle(1.5, 0xf59e0b);
    this.promptText = this.add
      .text(0, 0, '', {
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#FFFDF9',
      })
      .setOrigin(0.5);
    this.promptContainer = this.add
      .container(0, 0, [this.promptBg, this.promptText])
      .setDepth(50)
      .setVisible(false);

    this.searchProgressGfx = this.add.graphics().setDepth(45);

    if (this.input.keyboard) {
      this.keys = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        UP: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        DOWN: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        LEFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        RIGHT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
        E: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      };
    }

    this.isCreated = true;
    this.cameras.main.setRoundPixels(true);
    this.scale.on('resize', this.updateCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.updateCamera, this);
    });

    if (this.pendingSnapshot) {
      const { snapshot, currentUserId } = this.pendingSnapshot;
      this.pendingSnapshot = null;
      this.applySnapshot(snapshot, currentUserId);
    }
    this.updateCamera();
  }

  setCameraMode(mode: 'auto' | 'follow' | 'overview'): void {
    this.cameraMode = mode;
    this.updateCamera();
  }

  private updateCamera(): void {
    if (!this.isCreated) return;
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    if (w <= 0 || h <= 0) return;

    const localVisual = this.playerVisuals.get(this.currentUserId);
    const localPlayer = this.snapshot?.players.find((p) => p.user.id === this.currentUserId);
    const localActive = Boolean(
      localVisual && localVisual.sprite.visible && localPlayer?.status === 'ACTIVE'
    );

    const isCompactViewport = w < 960 || h < 580;
    const shouldFollow =
      localActive &&
      (this.cameraMode === 'follow' || (this.cameraMode === 'auto' && isCompactViewport));

    if (shouldFollow && localVisual) {
      const coverZoom = Math.max(w / CAFE_MANIFEST.width, h / CAFE_MANIFEST.height);
      const targetZoom = Math.min(2.2, Math.max(coverZoom, isCompactViewport ? 1.55 : 1.35));
      cam.setBounds(0, 0, CAFE_MANIFEST.width, CAFE_MANIFEST.height);
      cam.setZoom(targetZoom);
      if (this.followingUserId !== this.currentUserId) {
        this.followingUserId = this.currentUserId;
        cam.startFollow(localVisual.sprite, true, 0.16, 0.16);
      }
    } else {
      this.followingUserId = null;
      cam.stopFollow();
      cam.removeBounds();
      const fitZoom = Math.min(w / CAFE_MANIFEST.width, h / CAFE_MANIFEST.height);
      cam.setZoom(fitZoom);
      cam.centerOn(CAFE_MANIFEST.width / 2, CAFE_MANIFEST.height / 2);
    }
  }

  private drawFurnitureLayer(): void {
    const g = this.add.graphics().setDepth(5);
    // Skip first 4 perimeter walls (rendered on background) and render the 20 interior furniture pieces
    const furnitureWalls = CAFE_MANIFEST.walls.slice(4);
    const pointByCoords = CAFE_MANIFEST.search_points;

    furnitureWalls.forEach((wall, idx) => {
      const point = pointByCoords[idx];
      const id = point?.id ?? `wall_${idx}`;

      // Drop shadow
      g.fillStyle(0x2b1d14, 0.22);
      g.fillRoundedRect(wall.x + 2, wall.y + 4, wall.width, wall.height, 4);

      if (id.startsWith('fridge')) {
        g.fillStyle(0xdbe7eb, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
        g.lineStyle(2, 0x627d87, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
        g.lineBetween(wall.x + wall.width / 2, wall.y + 4, wall.x + wall.width / 2, wall.y + wall.height - 4);
      } else if (id.startsWith('oven')) {
        g.fillStyle(0x4a4542, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
        g.fillStyle(0xe86b2c, 0.85);
        g.fillRoundedRect(wall.x + 14, wall.y + 18, wall.width - 28, wall.height - 26, 3);
        g.lineStyle(2, 0x262321, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
      } else if (id.startsWith('sink')) {
        g.fillStyle(0x9fb1b8, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
        g.fillStyle(0x528ea6, 0.8);
        g.fillRoundedRect(wall.x + 10, wall.y + 12, wall.width - 20, wall.height - 22, 4);
        g.lineStyle(2, 0x4b5c63, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
      } else if (id.startsWith('display')) {
        g.fillStyle(0xaad2dd, 0.9);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
        g.fillStyle(0xe29b45, 0.95);
        g.fillCircle(wall.x + 22, wall.y + 24, 7);
        g.fillCircle(wall.x + 42, wall.y + 26, 7);
        g.fillCircle(wall.x + 58, wall.y + 44, 7);
        g.fillStyle(0xd46175, 0.95);
        g.fillCircle(wall.x + 26, wall.y + 46, 7);
        g.lineStyle(2, 0x577c87, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
      } else if (id.startsWith('table')) {
        // Wooden dining table with plates & centerpiece
        g.fillStyle(0x8c522b, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 8);
        g.fillStyle(0xa8683a, 1);
        g.fillRoundedRect(wall.x + 5, wall.y + 5, wall.width - 10, wall.height - 14, 5);
        g.lineStyle(2, 0x4d2a14, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 8);
        // Cups & flower pot
        g.fillStyle(0xf8f3eb, 1);
        g.fillCircle(wall.x + 24, wall.y + 24, 6);
        g.fillCircle(wall.x + wall.width - 24, wall.y + wall.height - 24, 6);
        g.fillStyle(0x3b8c52, 1);
        g.fillCircle(wall.x + wall.width / 2, wall.y + wall.height / 2, 7);
        g.fillStyle(0xf472b6, 1);
        g.fillCircle(wall.x + wall.width / 2 - 2, wall.y + wall.height / 2 - 2, 3);
      } else if (id.startsWith('counter')) {
        // Long mahogany service counter with brass samovar
        g.fillStyle(0x6e3b1e, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
        g.fillStyle(0x8b4f2b, 1);
        g.fillRoundedRect(wall.x + 4, wall.y + 4, wall.width - 8, wall.height - 12, 3);
        g.lineStyle(2, 0x3b1d0d, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 5);
        g.fillStyle(0xd99b26, 1);
        g.fillCircle(wall.x + 44, wall.y + 24, 10);
        g.fillStyle(0x2b1d14, 1);
        g.fillRect(wall.x + 200, wall.y + 12, 36, 22);
      } else if (id.startsWith('crate')) {
        g.fillStyle(0xb87e42, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
        g.lineStyle(2, 0x6b431c, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
        g.lineBetween(wall.x + 4, wall.y + wall.height / 2, wall.x + wall.width - 4, wall.y + wall.height / 2);
      } else {
        // Cupboards, shelves, prep counter, cabinets, drawers
        g.fillStyle(0x8c5933, 1);
        g.fillRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
        g.fillStyle(0xa86f43, 1);
        g.fillRoundedRect(wall.x + 4, wall.y + 4, wall.width - 8, wall.height - 12, 2);
        g.lineStyle(2, 0x4d2d16, 1);
        g.strokeRoundedRect(wall.x, wall.y, wall.width, wall.height, 4);
      }
    });
  }

  setJoystickVector(dx: number, dy: number): void {
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      this.joystickVec = { dx: dx / mag, dy: dy / mag };
    } else {
      this.joystickVec = { dx, dy };
    }
    if (dx === 0 && dy === 0 && this.lastSentNonZero) {
      this.lastSentNonZero = false;
      this.callbacks.onMoveInput(0, 0);
    }
  }

  triggerInteract(): void {
    if (!this.snapshot || !this.localPredPos) return;
    if (this.snapshot.paused) return;
    if (this.snapshot.status !== 'RUNNING' && this.snapshot.status !== 'SUDDEN_DEATH') return;

    const me = this.snapshot.players.find((p) => p.user.id === this.currentUserId);
    if (!me || me.status !== 'ACTIVE') return;

    const target = this.findNearestTarget(this.localPredPos.x, this.localPredPos.y);
    if (!target) return;
    if (target.kind === 'npc') {
      this.callbacks.onNpcInteract();
    } else {
      this.callbacks.onSearchPoint(target.point.id);
    }
  }

  applySnapshot(snapshot: GameStateSnapshot, currentUserId: string): void {
    if (!this.isCreated) {
      this.pendingSnapshot = { snapshot, currentUserId };
      return;
    }
    if (
      this.snapshot &&
      this.snapshot.match_id === snapshot.match_id &&
      snapshot.server_time_ms < this.lastServerTimeMs
    ) {
      return;
    }
    this.lastServerTimeMs = snapshot.server_time_ms;
    this.snapshot = snapshot;
    this.currentUserId = currentUserId;

    const activeIds = new Set<string>();
    snapshot.players.forEach((p, idx) => {
      activeIds.add(p.user.id);
      this.syncPlayerVisual(p, idx, p.user.id === currentUserId);
    });

    for (const [uid, visual] of this.playerVisuals.entries()) {
      if (!activeIds.has(uid)) {
        visual.sprite.destroy();
        visual.label.destroy();
        visual.searchRing.destroy();
        this.playerVisuals.delete(uid);
      }
    }
    this.updateCamera();
  }

  private syncPlayerVisual(
    p: PlayerSnapshot,
    index: number,
    isLocal: boolean
  ): void {
    const visible = p.status === 'ACTIVE' && p.x !== null && p.y !== null;
    let visual = this.playerVisuals.get(p.user.id);

    if (!visual) {
      const variantIdx = index % PLAYER_COLOR_VARIANTS.length;
      const sheetKey = ensureChibiSpriteSheet(this, variantIdx);
      const startX = p.x ?? 468;
      const startY = p.y ?? 344;
      const sprite = this.add.sprite(startX, startY, sheetKey, 0).setDepth(20);
      sprite.setOrigin(0.5, 0.85);

      const label = this.add
        .text(startX, startY - 40, isLocal ? `${p.user.display_name} (You)` : p.user.display_name, {
          fontFamily: '"Plus Jakarta Sans", sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#FFFDF9',
          backgroundColor: isLocal ? '#C15B1D' : '#2B1D14',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(35);

      const searchRing = this.add.graphics().setDepth(25);
      visual = {
        userId: p.user.id,
        variantIdx,
        sprite,
        label,
        targetX: startX,
        targetY: startY,
        lastDir: 'down',
        searchRing,
      };
      this.playerVisuals.set(p.user.id, visual);
      if (isLocal && p.x !== null && p.y !== null) {
        this.localPredPos = { x: p.x, y: p.y };
      }
    }

    visual.sprite.setVisible(visible);
    visual.label.setVisible(visible);
    visual.searchRing.setVisible(visible && Boolean(p.searching_point_id));

    if (!visible || p.x === null || p.y === null) {
      if (isLocal) {
        this.localPredPos = null;
        this.activeSearchPointId = null;
      }
      return;
    }

    visual.sprite.setAlpha(p.connected ? 1 : 0.45);
    visual.targetX = p.x;
    visual.targetY = p.y;

    if (isLocal) {
      if (p.searching_point_id && this.activeSearchPointId !== p.searching_point_id) {
        this.activeSearchPointId = p.searching_point_id;
        this.searchStartLocalMs = performance.now();
      } else if (!p.searching_point_id) {
        this.activeSearchPointId = null;
      }

      if (!this.localPredPos) {
        this.localPredPos = { x: p.x, y: p.y };
      } else {
        const drift = distanceBetween(this.localPredPos.x, this.localPredPos.y, p.x, p.y);
        if (drift > 44) {
          this.localPredPos.x = p.x;
          this.localPredPos.y = p.y;
        } else {
          this.localPredPos.x += (p.x - this.localPredPos.x) * 0.25;
          this.localPredPos.y += (p.y - this.localPredPos.y) * 0.25;
        }
      }
    }
  }

  private findNearestTarget(
    px: number,
    py: number
  ): { kind: 'point'; point: SearchPoint } | { kind: 'npc' } | null {
    const npcDist = distanceBetween(px, py, CAFE_MANIFEST.npc.x, CAFE_MANIFEST.npc.y);
    let bestPoint: SearchPoint | null = null;
    let bestDist = Infinity;

    for (const sp of CAFE_MANIFEST.search_points) {
      const d = distanceBetween(px, py, sp.x, sp.y);
      if (d <= SEARCH_DISTANCE && d < bestDist) {
        bestDist = d;
        bestPoint = sp;
      }
    }

    if (bestPoint && (npcDist > CAFE_MANIFEST.npc.interaction_radius || bestDist <= npcDist)) {
      return { kind: 'point', point: bestPoint };
    }
    if (npcDist <= CAFE_MANIFEST.npc.interaction_radius) {
      return { kind: 'npc' };
    }
    return null;
  }

  update(_time: number, delta: number): void {
    if (!this.snapshot) return;

    const dtSec = Math.min(0.05, delta / 1000);
    const me = this.snapshot.players.find((p) => p.user.id === this.currentUserId);
    const canMove =
      Boolean(me && me.status === 'ACTIVE') &&
      !this.snapshot.paused &&
      (this.snapshot.status === 'RUNNING' || this.snapshot.status === 'SUDDEN_DEATH');

    // Keyboard input + joystick merge
    let dx = this.joystickVec.dx;
    let dy = this.joystickVec.dy;
    if (this.keys) {
      if (this.keys.A.isDown || this.keys.LEFT.isDown) dx -= 1;
      if (this.keys.D.isDown || this.keys.RIGHT.isDown) dx += 1;
      if (this.keys.W.isDown || this.keys.UP.isDown) dy -= 1;
      if (this.keys.S.isDown || this.keys.DOWN.isDown) dy += 1;

      if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
        this.triggerInteract();
      }
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 0.05) {
      dx /= Math.max(1, mag);
      dy /= Math.max(1, mag);
    } else {
      dx = 0;
      dy = 0;
    }

    const now = performance.now();
    if (canMove) {
      if (dx !== 0 || dy !== 0) {
        if (now - this.lastSentMoveAt >= 55) {
          this.lastSentMoveAt = now;
          this.lastSentNonZero = true;
          this.callbacks.onMoveInput(dx, dy);
        }
        if (this.localPredPos) {
          const moved = moveWithWallSlide(
            this.localPredPos.x,
            this.localPredPos.y,
            dx * PLAYER_SPEED * dtSec,
            dy * PLAYER_SPEED * dtSec
          );
          this.localPredPos.x = moved.x;
          this.localPredPos.y = moved.y;
        }
      } else if (this.lastSentNonZero) {
        this.lastSentNonZero = false;
        this.lastSentMoveAt = now;
        this.callbacks.onMoveInput(0, 0);
      }
    } else if (this.lastSentNonZero) {
      this.lastSentNonZero = false;
      this.callbacks.onMoveInput(0, 0);
    }

    // Update all player visuals (local predicted + remote interpolated)
    for (const visual of this.playerVisuals.values()) {
      if (!visual.sprite.visible) continue;
      const isLocal = visual.userId === this.currentUserId;
      const prevX = visual.sprite.x;
      const prevY = visual.sprite.y;

      if (isLocal && this.localPredPos) {
        visual.sprite.x = this.localPredPos.x;
        visual.sprite.y = this.localPredPos.y;
      } else {
        visual.sprite.x += (visual.targetX - visual.sprite.x) * Math.min(1, delta * 0.015);
        visual.sprite.y += (visual.targetY - visual.sprite.y) * Math.min(1, delta * 0.015);
      }

      visual.label.setPosition(visual.sprite.x, visual.sprite.y - 40);

      const moveDx = isLocal && canMove ? dx : visual.sprite.x - prevX;
      const moveDy = isLocal && canMove ? dy : visual.sprite.y - prevY;
      const moving = Math.hypot(moveDx, moveDy) > (isLocal ? 0.05 : 0.25);
      const sheetKey = ensureChibiSpriteSheet(this, visual.variantIdx);

      if (moving) {
        if (Math.abs(moveDx) > Math.abs(moveDy)) {
          visual.lastDir = moveDx < 0 ? 'left' : 'right';
        } else {
          visual.lastDir = moveDy < 0 ? 'up' : 'down';
        }
        visual.sprite.anims.play(`${sheetKey}_${visual.lastDir}`, true);
      } else {
        visual.sprite.anims.stop();
        const idleRow =
          visual.lastDir === 'down'
            ? 0
            : visual.lastDir === 'left'
              ? 1
              : visual.lastDir === 'right'
                ? 2
                : 3;
        visual.sprite.setFrame(idleRow * 4);
      }
    }

    // Proximity prompts & search progress ring
    this.searchProgressGfx.clear();
    if (canMove && this.localPredPos) {
      const target = this.findNearestTarget(this.localPredPos.x, this.localPredPos.y);
      const key =
        target === null
          ? 'none'
          : target.kind === 'npc'
            ? 'npc'
            : `pt:${target.point.id}`;
      if (key !== this.lastProximityKey) {
        this.lastProximityKey = key;
        this.callbacks.onProximityChange(target);
      }

      for (const [id, marker] of this.pointMarkers.entries()) {
        const active = target?.kind === 'point' && target.point.id === id;
        marker.setFillStyle(active ? 0xd96b27 : 0xf59e0b, active ? 0.55 : 0.22);
        marker.setScale(active ? 1.35 : 1);
      }

      if (target) {
        const tx = target.kind === 'npc' ? CAFE_MANIFEST.npc.x : target.point.x;
        const ty = target.kind === 'npc' ? CAFE_MANIFEST.npc.y - 60 : target.point.y - 26;
        const label =
          target.kind === 'npc'
            ? '[E] Ask Chaiwala'
            : `[E] Search ${target.point.label}`;
        this.promptText.setText(label);
        this.promptBg.setSize(Math.max(130, this.promptText.width + 18), 24);
        this.promptContainer.setPosition(
          Phaser.Math.Clamp(tx, 90, 870),
          Phaser.Math.Clamp(ty, 24, 616)
        );
        this.promptContainer.setVisible(true);
      } else {
        this.promptContainer.setVisible(false);
      }

      if (this.activeSearchPointId) {
        const pct = Math.min(1, (now - this.searchStartLocalMs) / SEARCH_DURATION_MS);
        const sx = this.localPredPos.x;
        const sy = this.localPredPos.y - 54;
        this.searchProgressGfx.fillStyle(0x2b1d14, 0.85);
        this.searchProgressGfx.fillRoundedRect(sx - 28, sy, 56, 8, 4);
        this.searchProgressGfx.fillStyle(0xf59e0b, 1);
        this.searchProgressGfx.fillRoundedRect(sx - 26, sy + 2, 52 * pct, 4, 2);
      }
    } else {
      if (this.lastProximityKey !== 'none') {
        this.lastProximityKey = 'none';
        this.callbacks.onProximityChange(null);
      }
      this.promptContainer.setVisible(false);
    }
  }
}
