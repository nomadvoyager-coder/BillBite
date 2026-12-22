import Phaser from 'phaser';

export const PLAYER_COLOR_VARIANTS = [
  { shirt: '#7C8594', shirtDark: '#5B6270', pants: '#27272E', badge: '#D96B27' }, // Charcoal/Terracotta
  { shirt: '#4B8B5E', shirtDark: '#356643', pants: '#2A2B36', badge: '#16A34A' }, // Sage Green
  { shirt: '#3B7DD8', shirtDark: '#2659A3', pants: '#232838', badge: '#2563EB' }, // Cobalt Blue
  { shirt: '#D96B27', shirtDark: '#A84B14', pants: '#2B2420', badge: '#EA580C' }, // Saffron
  { shirt: '#9A52C4', shirtDark: '#703494', pants: '#262130', badge: '#9333EA' }, // Plum
  { shirt: '#0F9488', shirtDark: '#0A6960', pants: '#1F2C2D', badge: '#0D9488' }, // Teal
] as const;

const SKIN = '#F2B880';
const SKIN_SHADE = '#D6955E';
const HAIR = '#1C1B20';
const HAIR_HI = '#36343F';
const OUTLINE = '#1B1410';

function drawRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/**
 * Generates a 192x192 (4 cols x 4 rows of 48x48) chibi sprite sheet
 * matching the reference: spiky hair, glasses, tee, pants, sneakers.
 * Rows: 0=down, 1=left, 2=right, 3=up.
 */
export function ensureChibiSpriteSheet(
  scene: Phaser.Scene,
  variantIndex: number
): string {
  const key = `chibi_player_${variantIndex}`;
  if (scene.textures.exists(key)) return key;

  const palette = PLAYER_COLOR_VARIANTS[variantIndex % PLAYER_COLOR_VARIANTS.length];
  const frameSize = 48;
  const canvasTex = scene.textures.createCanvas(key, frameSize * 4, frameSize * 4);
  if (!canvasTex) return key;
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const ox = col * frameSize;
      const oy = row * frameSize;
      const stride = col === 1 ? -1 : col === 3 ? 1 : 0;
      const bob = col === 1 || col === 3 ? -1 : 0;

      // Ground shadow
      ctx.fillStyle = 'rgba(27, 20, 16, 0.22)';
      ctx.beginPath();
      ctx.ellipse(ox + 24, oy + 43, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Feet / Sneakers (anchored at y ~ 42)
      const leftFootY = oy + 37 + (stride === -1 ? -2 : 0);
      const rightFootY = oy + 37 + (stride === 1 ? -2 : 0);

      if (row === 0 || row === 3) {
        drawRect(ctx, ox + 17, leftFootY, 6, 5, OUTLINE);
        drawRect(ctx, ox + 18, leftFootY + 1, 4, 2, '#333640');
        drawRect(ctx, ox + 18, leftFootY + 3, 4, 1, '#F5F5F5');

        drawRect(ctx, ox + 25, rightFootY, 6, 5, OUTLINE);
        drawRect(ctx, ox + 26, rightFootY + 1, 4, 2, '#333640');
        drawRect(ctx, ox + 26, rightFootY + 3, 4, 1, '#F5F5F5');
      } else {
        const frontOffset = stride * 3;
        drawRect(ctx, ox + 20 + frontOffset, oy + 36, 7, 5, OUTLINE);
        drawRect(ctx, ox + 21 + frontOffset, oy + 37, 5, 2, '#333640');
        drawRect(ctx, ox + 21 + frontOffset, oy + 39, 5, 1, '#F5F5F5');

        drawRect(ctx, ox + 20 - frontOffset, oy + 37, 7, 5, OUTLINE);
        drawRect(ctx, ox + 21 - frontOffset, oy + 38, 5, 2, '#252730');
        drawRect(ctx, ox + 21 - frontOffset, oy + 40, 5, 1, '#E2E2E2');
      }

      // Legs / Pants
      if (row === 0 || row === 3) {
        drawRect(ctx, ox + 17, oy + 30 + bob, 14, 8, OUTLINE);
        drawRect(ctx, ox + 18, oy + 31 + bob, 5, 7, palette.pants);
        drawRect(ctx, ox + 25, oy + 31 + bob, 5, 7, palette.pants);
      } else {
        drawRect(ctx, ox + 19, oy + 30 + bob, 10, 8, OUTLINE);
        drawRect(ctx, ox + 20, oy + 31 + bob, 8, 7, palette.pants);
      }

      // Torso / Shirt
      if (row === 0 || row === 3) {
        drawRect(ctx, ox + 14, oy + 22 + bob, 20, 10, OUTLINE);
        drawRect(ctx, ox + 15, oy + 23 + bob, 18, 8, palette.shirt);
        drawRect(ctx, ox + 15, oy + 29 + bob, 18, 2, palette.shirtDark);
        // Arms
        drawRect(ctx, ox + 12, oy + 23 + bob + stride, 4, 7, OUTLINE);
        drawRect(ctx, ox + 13, oy + 24 + bob + stride, 2, 4, palette.shirt);
        drawRect(ctx, ox + 13, oy + 28 + bob + stride, 2, 2, SKIN);

        drawRect(ctx, ox + 32, oy + 23 + bob - stride, 4, 7, OUTLINE);
        drawRect(ctx, ox + 33, oy + 24 + bob - stride, 2, 4, palette.shirt);
        drawRect(ctx, ox + 33, oy + 28 + bob - stride, 2, 2, SKIN);
      } else {
        drawRect(ctx, ox + 17, oy + 22 + bob, 14, 10, OUTLINE);
        drawRect(ctx, ox + 18, oy + 23 + bob, 12, 8, palette.shirt);
        drawRect(ctx, ox + 18, oy + 29 + bob, 12, 2, palette.shirtDark);
        // Side swinging arm
        const armSwing = stride * 2;
        drawRect(ctx, ox + 21 + armSwing, oy + 24 + bob, 6, 7, OUTLINE);
        drawRect(ctx, ox + 22 + armSwing, oy + 25 + bob, 4, 3, palette.shirt);
        drawRect(ctx, ox + 22 + armSwing, oy + 28 + bob, 4, 2, SKIN);
      }

      // Head
      drawRect(ctx, ox + 14, oy + 7 + bob, 20, 16, OUTLINE);
      drawRect(ctx, ox + 15, oy + 8 + bob, 18, 14, row === 3 ? HAIR : SKIN);

      if (row !== 3) {
        // Chin shade
        drawRect(ctx, ox + 16, oy + 20 + bob, 16, 2, SKIN_SHADE);
      }

      // Spiky dark hair
      drawRect(ctx, ox + 13, oy + 4 + bob, 22, 8, OUTLINE);
      drawRect(ctx, ox + 15, oy + 3 + bob, 4, 3, HAIR);
      drawRect(ctx, ox + 21, oy + 2 + bob, 5, 4, HAIR);
      drawRect(ctx, ox + 28, oy + 3 + bob, 4, 3, HAIR);
      drawRect(ctx, ox + 14, oy + 5 + bob, 20, 6, HAIR);
      drawRect(ctx, ox + 17, oy + 5 + bob, 14, 2, HAIR_HI);

      if (row === 0) {
        // Front hair bangs
        drawRect(ctx, ox + 15, oy + 10 + bob, 3, 4, HAIR);
        drawRect(ctx, ox + 30, oy + 10 + bob, 3, 4, HAIR);
        // Glasses + eyes
        drawRect(ctx, ox + 17, oy + 14 + bob, 6, 4, OUTLINE);
        drawRect(ctx, ox + 25, oy + 14 + bob, 6, 4, OUTLINE);
        drawRect(ctx, ox + 23, oy + 15 + bob, 2, 1, OUTLINE);
        drawRect(ctx, ox + 18, oy + 15 + bob, 4, 2, '#FFFDF9');
        drawRect(ctx, ox + 26, oy + 15 + bob, 4, 2, '#FFFDF9');
        drawRect(ctx, ox + 19, oy + 15 + bob, 2, 2, '#1A1715');
        drawRect(ctx, ox + 27, oy + 15 + bob, 2, 2, '#1A1715');
        // Smile
        drawRect(ctx, ox + 22, oy + 19 + bob, 4, 1, '#9E583A');
      } else if (row === 1) {
        // Facing left
        drawRect(ctx, ox + 24, oy + 8 + bob, 9, 11, HAIR);
        drawRect(ctx, ox + 15, oy + 14 + bob, 5, 4, OUTLINE);
        drawRect(ctx, ox + 20, oy + 15 + bob, 4, 1, OUTLINE);
        drawRect(ctx, ox + 16, oy + 15 + bob, 3, 2, '#FFFDF9');
        drawRect(ctx, ox + 16, oy + 15 + bob, 2, 2, '#1A1715');
      } else if (row === 2) {
        // Facing right
        drawRect(ctx, ox + 15, oy + 8 + bob, 9, 11, HAIR);
        drawRect(ctx, ox + 28, oy + 14 + bob, 5, 4, OUTLINE);
        drawRect(ctx, ox + 24, oy + 15 + bob, 4, 1, OUTLINE);
        drawRect(ctx, ox + 29, oy + 15 + bob, 3, 2, '#FFFDF9');
        drawRect(ctx, ox + 30, oy + 15 + bob, 2, 2, '#1A1715');
      } else {
        // Back view full hair
        drawRect(ctx, ox + 14, oy + 7 + bob, 20, 14, HAIR);
        drawRect(ctx, ox + 17, oy + 10 + bob, 14, 2, HAIR_HI);
      }
    }
  }

  canvasTex.refresh();
  // Slice the canvas into 16 sprite frames (4x4 of 48x48)
  for (let i = 0; i < 16; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    canvasTex.add(i, 0, col * frameSize, row * frameSize, frameSize, frameSize);
  }
  return key;
}

/**
 * Generates stationary pixel-art Chaiwala NPC texture (56x64):
 * colorful orange/gold turban, full beard, white kurta, mustard vest, teapot.
 */
export function ensureChaiwalaTexture(scene: Phaser.Scene): string {
  const key = 'npc_chaiwala';
  if (scene.textures.exists(key)) return key;

  const canvasTex = scene.textures.createCanvas(key, 56, 64);
  if (!canvasTex) return key;
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;

  // Shadow
  ctx.fillStyle = 'rgba(27, 20, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(28, 56, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs / Sandals
  drawRect(ctx, 20, 46, 16, 9, OUTLINE);
  drawRect(ctx, 21, 46, 6, 8, '#3D2E25');
  drawRect(ctx, 29, 46, 6, 8, '#3D2E25');

  // White Shirt + Mustard Vest
  drawRect(ctx, 15, 29, 26, 18, OUTLINE);
  drawRect(ctx, 16, 30, 24, 16, '#F7F2E8'); // White sleeves/collar
  drawRect(ctx, 18, 30, 8, 16, '#E29E26'); // Mustard vest left
  drawRect(ctx, 30, 30, 8, 16, '#E29E26'); // Mustard vest right
  drawRect(ctx, 26, 32, 4, 14, '#F7F2E8'); // Shirt placket

  // Hands + Celadon Teapot
  drawRect(ctx, 12, 35, 5, 6, SKIN);
  drawRect(ctx, 39, 35, 5, 6, SKIN);
  drawRect(ctx, 21, 37, 14, 10, OUTLINE);
  drawRect(ctx, 22, 38, 12, 8, '#7EA39C');
  drawRect(ctx, 24, 36, 8, 2, '#99BEB7');
  drawRect(ctx, 35, 39, 4, 3, '#7EA39C'); // Spout

  // Head + Warm Skin
  drawRect(ctx, 17, 15, 22, 16, OUTLINE);
  drawRect(ctx, 18, 16, 20, 14, '#D99B66');

  // Eyes & Brows
  drawRect(ctx, 21, 20, 4, 2, '#1A1715');
  drawRect(ctx, 31, 20, 4, 2, '#1A1715');
  drawRect(ctx, 22, 22, 3, 2, '#1A1715');
  drawRect(ctx, 31, 22, 3, 2, '#1A1715');

  // Smile + Full Beard & Mustache
  drawRect(ctx, 19, 25, 18, 8, '#1E1B1A');
  drawRect(ctx, 22, 27, 12, 7, '#1E1B1A');
  drawRect(ctx, 24, 25, 8, 2, '#FFFFFF'); // Friendly grin

  // Vibrant Orange/Yellow/Crimson Turban
  drawRect(ctx, 14, 5, 28, 13, OUTLINE);
  drawRect(ctx, 15, 6, 26, 11, '#E85D2A');
  drawRect(ctx, 17, 7, 22, 4, '#F5A623');
  drawRect(ctx, 16, 11, 24, 3, '#D94326');
  drawRect(ctx, 20, 2, 10, 5, '#F5A623'); // Turban crest
  drawRect(ctx, 23, 3, 5, 3, '#E85D2A');

  canvasTex.refresh();
  return key;
}

/**
 * Draws the entire 960x640 café floor and decorative top wall trim onto a static texture
 * strictly respecting contracts/cafe.v1.json coordinates.
 */
export function ensureCafeBackgroundTexture(scene: Phaser.Scene): string {
  const key = 'cafe_floor_bg';
  if (scene.textures.exists(key)) return key;

  const canvasTex = scene.textures.createCanvas(key, 960, 640);
  if (!canvasTex) return key;
  const ctx = canvasTex.getContext();

  // Dining room warm timber tiles (left half x: 0..560)
  for (let y = 0; y < 640; y += 32) {
    for (let x = 0; x < 560; x += 32) {
      const alt = ((x / 32) + (y / 32)) % 2 === 0;
      drawRect(ctx, x, y, 32, 32, alt ? '#D29B62' : '#C68C52');
      ctx.strokeStyle = 'rgba(116, 69, 32, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, 31, 31);
    }
  }

  // Kitchen upper checker floor (x: 560..960, y: 0..340)
  for (let y = 0; y < 340; y += 32) {
    for (let x = 560; x < 960; x += 32) {
      const alt = ((x / 32) + (y / 32)) % 2 === 0;
      drawRect(ctx, x, y, 32, 32, alt ? '#E8D9C0' : '#D5B893');
      ctx.strokeStyle = 'rgba(130, 95, 62, 0.2)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, 31, 31);
    }
  }

  // Pantry lower stone/terracotta tile floor (x: 560..960, y: 340..640)
  for (let y = 340; y < 640; y += 32) {
    for (let x = 560; x < 960; x += 32) {
      const alt = ((x / 32) + (y / 32)) % 2 === 0;
      drawRect(ctx, x, y, 32, 32, alt ? '#9C6D54' : '#8E6149');
      ctx.strokeStyle = 'rgba(54, 32, 22, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, 31, 31);
    }
  }

  // Welcome entrance rug (top-left dining corridor, decorative non-blocking)
  drawRect(ctx, 200, 140, 140, 62, '#E9B98A');
  ctx.strokeStyle = '#B8713C';
  ctx.lineWidth = 3;
  ctx.strokeRect(204, 144, 132, 54);

  // Chaiwala service runner rug behind counter (x: 576, y: 290..350)
  drawRect(ctx, 594, 286, 280, 60, '#B83A3A');
  ctx.strokeStyle = '#E5B86B';
  ctx.lineWidth = 2;
  ctx.strokeRect(600, 292, 268, 48);

  // Outer perimeter timber walls (matching cafe.v1.json 24px border)
  drawRect(ctx, 0, 0, 960, 24, '#5B3922');
  drawRect(ctx, 0, 616, 960, 24, '#5B3922');
  drawRect(ctx, 0, 0, 24, 640, '#5B3922');
  drawRect(ctx, 936, 0, 24, 640, '#5B3922');

  // Cream top wainscoting band behind upper wall fixtures (y: 24..48)
  drawRect(ctx, 24, 24, 912, 24, '#F5E7CE');
  drawRect(ctx, 24, 44, 912, 4, '#C8A377');

  // Decorative wall menu chalkboard & coffee frame along top wall (within y: 4..24)
  drawRect(ctx, 250, 4, 92, 18, '#26382E');
  ctx.strokeStyle = '#C8A377';
  ctx.lineWidth = 2;
  ctx.strokeRect(250, 4, 92, 18);

  drawRect(ctx, 640, 4, 112, 18, '#26382E');
  ctx.strokeRect(640, 4, 112, 18);

  // Entrance glass door motif on top perimeter wall
  drawRect(ctx, 250, 616, 68, 22, '#9EC5CE');
  ctx.strokeStyle = '#3B2314';
  ctx.lineWidth = 3;
  ctx.strokeRect(250, 616, 68, 22);

  canvasTex.refresh();
  return key;
}
