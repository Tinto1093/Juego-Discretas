import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, 'public', 'sprites');
const SCRATCH_DIR =
  'C:\\Users\\trian\\.gemini\\antigravity\\brain\\d2a87ba8-9133-45d9-9d7e-38cf027dca0f\\scratch';

// Paleta maestra GBA / Stardew cálido andino (~32 colores con hue-shifting)
const PAL = {
  // Contornos suaves (nunca #000 puro)
  inkWarm: '#261C1A',
  inkCool: '#1D2736',
  inkGreen: '#1E3324',

  // Pasto (sombras frías -> luces cálidas)
  grassShadow: '#58824B',
  grassBase: '#73A15D',
  grassLight: '#8CB96E',
  grassTip: '#AED082',

  // Camino / Adoquín colonial cálido
  pathMortar: '#9D896E',
  pathShadow: '#B5A184',
  pathBase: '#CCBA9C',
  pathLight: '#DED0B6',
  pathSpec: '#EDE3CF',

  // Bosque / Follaje
  leafDeep: '#244A34',
  leafShadow: '#32633F',
  leafBase: '#45824B',
  leafLight: '#68A357',
  leafTip: '#92C16A',

  // Madera / Troncos / Marcos
  woodDeep: '#4B2B1C',
  woodShadow: '#6B3E26',
  woodBase: '#8F5834',
  woodLight: '#B87B4B',

  // Terracota / Tejas andinas
  tileDeep: '#7B2B1D',
  tileShadow: '#A13A26',
  tileBase: '#C85233',
  tileLight: '#E37449',

  // Fachadas crema / piedra
  wallShadow: '#B8A68E',
  wallCream: '#EDE3CE',
  wallWarm: '#F7EFE0',
  stoneDark: '#5D6673',
  stoneMid: '#7E8794',
  stoneLight: '#A8B1BD',

  // Desierto
  sandDeep: '#B5874E',
  sandBase: '#D9B174',
  sandLight: '#ECCB92',
  sandSpec: '#F6DFB0',

  // Pantano
  swampPool: '#3A5855',
  swampWater: '#4F726C',
  swampBase: '#5D7059',
  swampMoss: '#7C905A',

  // Agua
  waterDeep: '#286091',
  waterBase: '#387FB4',
  waterLight: '#5CA5D6',
  waterFoam: '#BDE5FA',

  // Montaña andina
  mtnDeep: '#4B4B52',
  mtnBase: '#6D6B6E',
  mtnLight: '#96928E',
  snowBase: '#E2DFD7',
  snowLight: '#F7F5EE',

  // Ventanas / Acentos / Neón / Metales
  glassDeep: '#243B55',
  glassMid: '#4A7CA8',
  glassHighlight: '#BCE0FD',
  goldShadow: '#B47B14',
  goldBase: '#EAB308',
  goldLight: '#FDE047',
  navyDeep: '#152542',
  navyBase: '#213B6B',
  navyLight: '#3B63A6',
  purpleDeep: '#4C1D95',
  purpleBase: '#7C3AED',
  purpleLight: '#C084FC',
  magenta: '#EC4899',
  cyanNeon: '#22D3EE',
  crimsonDeep: '#6B1824',
  crimsonBase: '#9F2334',
  crimsonLight: '#C94452',
  tealDeep: '#0F5954',
  tealBase: '#158078',
  tealLight: '#38B2A6',

  // Pieles
  skinPeach: '#E9B789',
  skinPeachShadow: '#C78E5D',
  skinCopper: '#C98754',
  skinCopperShadow: '#9F6136',
  skinWarm: '#F1C586',
  skinWarmShadow: '#CC9A58',
};

// ---------------- PNG Encoder (Node puro + zlib) ----------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgba(hex, alpha = 255) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b, alpha];
}

class PixelCanvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = Buffer.alloc(w * h * 4, 0);
  }

  px(x, y, color, alpha = 255) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const [r, g, b, a] = typeof color === 'string' ? hexToRgba(color, alpha) : color;
    const idx = (iy * this.w + ix) * 4;
    if (a === 255 || this.data[idx + 3] === 0) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = a;
    } else if (a > 0) {
      const sa = a / 255;
      const da = this.data[idx + 3] / 255;
      const outA = sa + da * (1 - sa);
      this.data[idx] = Math.round((r * sa + this.data[idx] * da * (1 - sa)) / outA);
      this.data[idx + 1] = Math.round((g * sa + this.data[idx + 1] * da * (1 - sa)) / outA);
      this.data[idx + 2] = Math.round((b * sa + this.data[idx + 2] * da * (1 - sa)) / outA);
      this.data[idx + 3] = Math.round(outA * 255);
    }
  }

  rect(x, y, w, h, color, alpha = 255) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.px(x + dx, y + dy, color, alpha);
      }
    }
  }

  ditherRect(x, y, w, h, c1, c2, step = 2) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const useC1 = (dx + dy) % step === 0;
        this.px(x + dx, y + dy, useC1 ? c1 : c2);
      }
    }
  }

  strokeRect(x, y, w, h, color) {
    this.rect(x, y, w, 1, color);
    this.rect(x, y + h - 1, w, 1, color);
    this.rect(x, y, 1, h, color);
    this.rect(x + w - 1, y, 1, h, color);
  }

  line(x0, y0, x1, y1, color) {
    let cx = Math.round(x0);
    let cy = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const dx = Math.abs(tx - cx);
    const dy = -Math.abs(ty - cy);
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.px(cx, cy, color);
      if (cx === tx && cy === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        cx += sx;
      }
      if (e2 <= dx) {
        err += dx;
        cy += sy;
      }
    }
  }

  ellipse(cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          this.px(x, y, color);
        }
      }
    }
  }

  outline(color) {
    const copy = Buffer.from(this.data);
    const isOpaque = (x, y) => {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
      return copy[(y * this.w + x) * 4 + 3] > 20;
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (isOpaque(x, y)) continue;
        if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
          this.px(x, y, color);
        }
      }
    }
  }

  blit(src, dstX, dstY, scale = 1) {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const idx = (y * src.w + x) * 4;
        const a = src.data[idx + 3];
        if (a === 0) continue;
        const col = [src.data[idx], src.data[idx + 1], src.data[idx + 2], a];
        if (scale === 1) {
          this.px(dstX + x, dstY + y, col);
        } else {
          this.rect(dstX + x * scale, dstY + y * scale, scale, scale, col);
        }
      }
    }
  }

  save(path) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, encodePNG(this.w, this.h, this.data));
  }
}

function makeCanvas(w, h, draw) {
  const c = new PixelCanvas(w, h);
  draw(c);
  return c;
}

function makeStrip(w, h, count, drawFrame) {
  const sheet = new PixelCanvas(w * count, h);
  for (let f = 0; f < count; f++) {
    const frameCanvas = new PixelCanvas(w, h);
    drawFrame(frameCanvas, f);
    sheet.blit(frameCanvas, f * w, 0);
  }
  return sheet;
}

// =====================================================================
// FASE 1: TILES 16x16 SEAMLESS CON VARIANTES
// =====================================================================

function drawGrassBase(c, variant = 0) {
  c.rect(0, 0, 16, 16, PAL.grassBase);
  // Textura orgánica de 1-2px sin bloques rectangulares repetitivos
  const subtleLight = [
    [1, 3], [2, 3], [6, 1], [12, 5], [13, 5], [4, 10], [10, 13], [14, 14],
  ];
  for (const [x, y] of subtleLight) c.px(x, y, PAL.grassLight);

  const tufts =
    variant === 0
      ? [[3, 6], [11, 3], [8, 12]]
      : variant === 1
        ? [[2, 11], [9, 5], [13, 10], [6, 8]]
        : [[4, 4], [11, 8], [7, 13]];
  for (const [tx, ty] of tufts) {
    c.px(tx, ty, PAL.grassShadow);
    c.px(tx + 1, ty, PAL.grassShadow);
    c.px(tx, ty - 1, PAL.grassLight);
    c.px(tx + 1, ty - 1, PAL.grassTip);
  }

  if (variant === 2) {
    // Florecita silvestre delicada
    c.px(12, 11, PAL.wallWarm);
    c.px(13, 11, PAL.goldLight);
    c.px(12, 12, PAL.grassShadow);
  } else if (variant === 1) {
    c.px(4, 3, PAL.grassTip);
    c.px(13, 2, PAL.grassShadow);
  }
}

function drawPathTile(c, variant = 0) {
  c.rect(0, 0, 16, 16, PAL.pathBase);
  // Juntas de adoquín sutiles (seamless horizontal/vertical)
  for (let x = 0; x < 16; x++) {
    c.px(x, 0, PAL.pathShadow);
    c.px(x, 8, PAL.pathShadow);
  }
  for (const [x, y0, h] of [
    [0, 0, 8],
    [7, 0, 8],
    [3, 8, 8],
    [11, 8, 8],
  ]) {
    c.rect(x, y0, 1, h, PAL.pathShadow);
  }
  // Highlights suaves en las losas
  c.rect(1, 1, 5, 2, PAL.pathLight);
  c.rect(8, 1, 6, 2, PAL.pathLight);
  c.rect(4, 9, 6, 2, PAL.pathLight);
  c.rect(12, 9, 3, 2, PAL.pathLight);
  c.rect(0, 9, 2, 2, PAL.pathLight);
  c.px(2, 2, PAL.pathSpec);
  c.px(10, 2, PAL.pathSpec);
  c.px(6, 10, PAL.pathSpec);

  if (variant === 1) {
    // Pequeños guijarros / variación natural
    c.px(4, 5, PAL.pathMortar);
    c.px(5, 5, PAL.pathSpec);
    c.px(13, 13, PAL.pathMortar);
    c.px(14, 13, PAL.pathLight);
    c.px(1, 13, PAL.pathMortar);
  } else {
    c.px(11, 5, PAL.pathMortar);
    c.px(7, 13, PAL.pathMortar);
  }
}

function drawForestTile(c) {
  // Fondo transparente para superponerse limpio sobre pasto en pueblo y mapa
  // Sombra elíptica en la base
  c.ellipse(8, 13.5, 5, 2, PAL.grassShadow);
  c.ellipse(8, 13, 3.5, 1.4, PAL.leafDeep);
  // Tronco con volumen
  c.rect(6, 9, 4, 5, PAL.woodShadow);
  c.rect(7, 9, 2, 5, PAL.woodBase);
  c.px(7, 13, PAL.woodDeep);
  // Copa orgánica escalonada con hue-shifting
  c.ellipse(8, 7, 6.2, 5.2, PAL.inkGreen);
  c.ellipse(8, 6.8, 5.6, 4.6, PAL.leafShadow);
  c.ellipse(7.5, 6, 5.0, 4.1, PAL.leafBase);
  c.ellipse(6.5, 4.6, 3.8, 3.0, PAL.leafLight);
  c.rect(5, 2, 4, 2, PAL.leafTip);
  c.px(4, 4, PAL.leafTip);
  c.px(11, 8, PAL.leafDeep);
  c.px(10, 9, PAL.leafDeep);
  c.px(4, 9, PAL.leafDeep);
}

function drawDesertTile(c) {
  c.rect(0, 0, 16, 16, PAL.sandBase);
  // Ondas suaves de arena sin rayas rectas rígidas
  for (let x = 0; x < 16; x++) {
    const y1 = 3 + Math.round(Math.sin((x / 16) * Math.PI * 2));
    const y2 = 11 + Math.round(Math.cos((x / 16) * Math.PI * 2));
    c.px(x, y1, PAL.sandLight);
    c.px(x, y1 + 1, PAL.sandDeep);
    c.px(x, y2, PAL.sandLight);
    c.px(x, y2 + 1, PAL.sandDeep);
  }
  c.px(3, 2, PAL.sandSpec);
  c.px(11, 10, PAL.sandSpec);
  // Cactus pixelado con sombra
  c.rect(11, 6, 2, 6, PAL.leafBase);
  c.px(11, 6, PAL.leafLight);
  c.rect(10, 8, 1, 2, PAL.leafBase);
  c.rect(13, 7, 1, 2, PAL.leafShadow);
  c.rect(11, 12, 3, 1, PAL.sandDeep);
  c.px(4, 8, PAL.sandDeep);
}

function drawSwampTile(c) {
  c.rect(0, 0, 16, 16, PAL.swampBase);
  c.px(2, 2, PAL.swampMoss);
  c.px(13, 13, PAL.swampMoss);
  // Charco orgánico
  c.ellipse(7, 8, 5.0, 3.3, PAL.swampPool);
  c.ellipse(6.5, 7.5, 3.8, 2.0, PAL.swampWater);
  c.rect(4, 7, 3, 1, PAL.waterLight);
  c.px(9, 8, PAL.waterFoam);
  // Juncos
  c.rect(12, 2, 1, 5, PAL.leafBase);
  c.px(12, 2, PAL.woodBase);
  c.rect(14, 3, 1, 4, PAL.leafLight);
  c.rect(2, 11, 1, 3, PAL.leafBase);
  c.px(3, 12, PAL.swampMoss);
}

function drawWaterTile(c, variant = 0) {
  c.rect(0, 0, 16, 16, PAL.waterBase);
  const shift = variant === 1 ? 4 : 0;
  const wx = (x) => ((x % 16) + 16) % 16;
  // Ondas cortas escalonadas (sin franjas continuas rígidas)
  const ripples = [
    [1, 3, 4], [9, 2, 3], [5, 7, 5], [12, 9, 3], [2, 12, 4], [10, 14, 4],
  ];
  for (const [rx, ry, len] of ripples) {
    for (let i = 0; i < len; i++) {
      c.px(wx(rx + i + shift), ry + 1, PAL.waterDeep);
      c.px(wx(rx + i + shift), ry, i === 1 ? PAL.waterFoam : PAL.waterLight);
    }
  }
}

function drawMountainTile(c) {
  // Base rocosa continua de cordillera (sin franjas de cielo/pasto que corten el 3x3)
  c.rect(0, 0, 16, 16, PAL.mtnBase);
  c.rect(0, 12, 16, 4, PAL.mtnDeep);
  c.px(2, 13, PAL.mtnLight);
  c.px(13, 14, PAL.mtnLight);

  const drawPeak = (cx, topY, height) => {
    for (let row = 0; row < height; row++) {
      const y = topY + row;
      const halfW = Math.floor(1 + row * 0.56);
      const leftX = cx - halfW;
      const rightX = cx + halfW;
      for (let x = leftX; x <= rightX; x++) {
        const isSnow = row < 3 || (row === 3 && x % 2 === 0);
        const isLit = x <= cx;
        if (isSnow) c.px(x, y, isLit ? PAL.snowLight : PAL.snowBase);
        else c.px(x, y, isLit ? PAL.mtnLight : PAL.mtnDeep);
      }
      c.px(leftX - 1, y, PAL.inkCool);
      c.px(rightX + 1, y, PAL.inkCool);
    }
    c.rect(cx - 1, topY - 1, 2, 1, PAL.inkCool);
  };

  // Pico secundario detrás + pico principal andino (sin cruzar borde x=0..15)
  drawPeak(11, 5, 7);
  drawPeak(5, 2, 10);
}

// =====================================================================
// FASE 2: EDIFICIOS ESCALA 3X REAL (48x48, 64x48, 128x48)
// =====================================================================

function drawRoofShingles(c, x, y, w, h, base, light, shadow, deep) {
  c.rect(x, y, w, h, base);
  for (let ry = 0; ry < h; ry++) {
    const py = y + ry;
    if (ry === 0) {
      c.rect(x, py, w, 1, light);
      continue;
    }
    if (ry === h - 1) {
      c.rect(x, py, w, 1, deep);
      continue;
    }
    if (ry % 3 === 0) {
      c.rect(x, py, w, 1, shadow);
    } else {
      for (let rx = (ry % 6 < 3 ? 0 : 2); rx < w; rx += 4) {
        c.px(x + rx, py, ry < 4 ? light : shadow);
      }
    }
  }
}

function drawWindow(c, x, y, w = 8, h = 9, litColor = null) {
  c.rect(x - 1, y - 1, w + 2, h + 2, PAL.woodDeep);
  c.rect(x, y, w, h, PAL.woodBase);
  c.rect(x + 1, y + 1, w - 2, h - 2, litColor ?? PAL.glassDeep);
  if (!litColor) {
    c.rect(x + 1, y + 1, w - 3, 2, PAL.glassMid);
    c.line(x + 2, y + 2, x + w - 3, y + h - 3, PAL.glassHighlight);
  } else {
    c.rect(x + 2, y + 2, w - 4, h - 4, litColor);
  }
  // Cruz de madera + alféizar
  c.rect(x + Math.floor(w / 2), y + 1, 1, h - 2, PAL.woodShadow);
  c.rect(x + 1, y + Math.floor(h / 2), w - 2, 1, PAL.woodShadow);
  c.rect(x - 1, y + h, w + 2, 2, PAL.woodLight);
  c.rect(x - 1, y + h + 2, w + 2, 1, PAL.woodDeep);
}

function drawDoor(c, x, y, w = 10, h = 15, frameCol = PAL.stoneDark, doorCol = PAL.woodBase) {
  c.rect(x - 1, y - 1, w + 2, h + 1, frameCol);
  c.rect(x, y, w, h, PAL.woodDeep);
  c.rect(x + 1, y + 1, w - 2, h - 1, doorCol);
  c.rect(x + 2, y + 2, w - 4, 5, PAL.woodLight);
  c.rect(x + 2, y + 8, w - 4, 5, PAL.woodShadow);
  // Picaporte dorado
  c.px(x + w - 3, y + 8, PAL.goldLight);
  // Escalón de piedra
  c.rect(x - 2, y + h, w + 4, 2, PAL.stoneLight);
}

function drawFlowerBox(c, x, y, w = 10, flowerCol = PAL.crimsonLight) {
  c.rect(x, y + 2, w, 3, PAL.woodShadow);
  c.rect(x, y + 1, w, 1, PAL.leafBase);
  for (let i = 1; i < w - 1; i += 3) {
    c.px(x + i, y, flowerCol);
    c.px(x + i + 1, y + 1, PAL.leafTip);
  }
}

function drawPlayerHouseBuilding(c) {
  // Chimenea de ladrillo a la derecha
  c.rect(34, 3, 7, 13, PAL.inkWarm);
  c.rect(35, 4, 5, 11, PAL.tileShadow);
  c.rect(34, 2, 7, 2, PAL.stoneLight);
  c.rect(35, 4, 2, 9, PAL.tileBase);

  // Techo de teja terracota a dos aguas (48x48)
  for (let row = 0; row < 15; row++) {
    const inset = Math.max(0, 8 - Math.floor(row * 0.7));
    const rw = 48 - inset * 2 - 2;
    const rx = 1 + inset;
    const ry = 5 + row;
    c.px(rx - 1, ry, PAL.inkWarm);
    c.px(rx + rw, ry, PAL.inkWarm);
    const tone =
      row < 3
        ? PAL.tileLight
        : row % 3 === 0
          ? PAL.tileShadow
          : row === 14
            ? PAL.tileDeep
            : PAL.tileBase;
    c.rect(rx, ry, rw, 1, tone);
    if (row > 2 && row < 14) {
      for (let sx = rx + (row % 2) * 2; sx < rx + rw; sx += 4) {
        c.px(sx, ry, PAL.tileShadow);
      }
    }
  }
  c.rect(9, 4, 30, 1, PAL.inkWarm);

  // Fachada crema cálido + zócalo piedra
  c.rect(4, 20, 40, 26, PAL.inkWarm);
  c.rect(5, 20, 38, 25, PAL.wallCream);
  c.rect(5, 20, 38, 3, PAL.wallShadow); // sombra del alero
  c.rect(5, 23, 38, 2, PAL.wallWarm);
  // Vigas de madera laterales
  c.rect(5, 20, 2, 25, PAL.woodBase);
  c.rect(41, 20, 2, 25, PAL.woodBase);
  // Zócalo inferior de piedra
  c.rect(5, 40, 38, 5, PAL.stoneMid);
  for (let sx = 6; sx < 42; sx += 5) {
    c.rect(sx, 41, 4, 3, PAL.stoneLight);
  }

  // Puerta centrada + 2 ventanas con macetas
  drawDoor(c, 19, 30, 10, 15, PAL.woodDeep, PAL.woodBase);
  drawWindow(c, 8, 25, 8, 9);
  drawWindow(c, 32, 25, 8, 9);
  drawFlowerBox(c, 7, 35, 10, PAL.crimsonLight);
  drawFlowerBox(c, 31, 35, 10, PAL.goldLight);
  // Farolillo junto a la puerta
  c.rect(16, 31, 2, 3, PAL.goldBase);
  c.px(16, 32, PAL.goldLight);
}

function drawCarlitosHouseBuilding(c) {
  // Antena Wi-Fi / router en el techo
  c.rect(36, 2, 2, 10, PAL.stoneLight);
  c.px(35, 2, PAL.cyanNeon);
  c.px(38, 2, PAL.cyanNeon);
  c.px(36, 1, PAL.purpleLight);

  // Techo pizarra oscuro moderno
  for (let row = 0; row < 14; row++) {
    const inset = Math.max(0, 7 - Math.floor(row * 0.65));
    const rw = 48 - inset * 2 - 2;
    const rx = 1 + inset;
    const ry = 6 + row;
    c.px(rx - 1, ry, PAL.inkCool);
    c.px(rx + rw, ry, PAL.inkCool);
    c.rect(rx, ry, rw, 1, row < 3 ? PAL.stoneMid : row === 13 ? PAL.navyDeep : PAL.stoneDark);
  }
  c.rect(8, 5, 32, 1, PAL.inkCool);
  // Tira LED morada bajo alero
  c.rect(4, 20, 40, 1, PAL.purpleBase);
  c.rect(6, 20, 36, 1, PAL.purpleLight);

  // Fachada gris-azulada cool
  c.rect(4, 21, 40, 25, PAL.inkCool);
  c.rect(5, 21, 38, 24, '#363C54');
  c.rect(5, 21, 38, 2, '#282C40');
  c.rect(5, 40, 38, 5, PAL.stoneDark);

  // Ventana con brillo neón cian/morado de los monitores
  drawWindow(c, 8, 25, 11, 10, PAL.purpleBase);
  c.rect(10, 27, 4, 5, PAL.cyanNeon);
  c.rect(14, 28, 3, 4, PAL.magenta);

  // Puerta + sticker de poni / estrella
  drawDoor(c, 25, 30, 10, 15, PAL.navyDeep, PAL.navyBase);
  c.rect(28, 34, 4, 3, PAL.purpleLight);
  c.px(29, 35, PAL.magenta);
  // Cableado exterior + servidor/rack lateral con LEDs
  c.line(21, 21, 21, 38, PAL.inkCool);
  c.rect(37, 25, 4, 10, PAL.navyDeep);
  c.px(38, 27, PAL.cyanNeon);
  c.px(39, 29, PAL.purpleLight);
  c.px(38, 31, PAL.magenta);
}

function drawPoliceStationBuilding(c) {
  // Baliza azul policial en el techo
  c.rect(21, 3, 6, 4, PAL.inkCool);
  c.rect(22, 4, 4, 2, PAL.cyanNeon);
  c.px(23, 4, '#FFFFFF');

  // Techo plano institucional con cornisa
  c.rect(3, 7, 42, 12, PAL.inkCool);
  c.rect(4, 8, 40, 10, PAL.navyBase);
  c.rect(4, 8, 40, 2, PAL.navyLight);
  c.rect(3, 17, 42, 2, PAL.stoneLight);

  // Fachada de piedra clara + franja azul marino
  c.rect(4, 19, 40, 27, PAL.inkCool);
  c.rect(5, 19, 38, 26, '#CFD8E3');
  c.rect(5, 19, 38, 2, PAL.stoneMid);
  c.rect(5, 29, 38, 3, PAL.navyBase);
  c.rect(5, 41, 38, 4, PAL.stoneDark);

  // Escudo dorado centrado sobre entrada
  c.rect(20, 21, 8, 7, PAL.navyDeep);
  c.rect(21, 22, 6, 5, PAL.goldBase);
  c.rect(22, 23, 4, 3, PAL.goldLight);

  drawDoor(c, 19, 31, 10, 14, PAL.navyDeep, PAL.navyBase);
  drawWindow(c, 8, 22, 8, 6);
  drawWindow(c, 32, 22, 8, 6);
  drawWindow(c, 8, 34, 7, 6);
  drawWindow(c, 33, 34, 7, 6);
}

function drawPostOfficeBuilding(c) {
  // Edificio 4x3 (64x48)
  drawRoofShingles(c, 2, 5, 60, 14, PAL.crimsonBase, PAL.crimsonLight, PAL.crimsonDeep, PAL.inkWarm);
  c.strokeRect(2, 5, 60, 14, PAL.inkWarm);

  // Fachada piedra crema amplia
  c.rect(3, 19, 58, 27, PAL.inkWarm);
  c.rect(4, 19, 56, 26, PAL.wallCream);
  c.rect(4, 19, 56, 2, PAL.wallShadow);
  c.rect(4, 41, 56, 4, PAL.stoneMid);

  // Cartel postal azul + sobre dorado centrado
  c.rect(18, 21, 28, 6, PAL.navyBase);
  c.strokeRect(18, 21, 28, 6, PAL.navyDeep);
  c.rect(29, 22, 6, 4, PAL.goldLight);
  c.px(30, 23, PAL.goldShadow);
  c.px(33, 23, PAL.goldShadow);
  c.px(31, 24, PAL.goldShadow);
  c.px(32, 24, PAL.goldShadow);

  // Toldo azul/amarillo sobre entrada
  for (let x = 22; x < 42; x++) {
    c.rect(x, 28, 1, 4, ((x - 22) % 4 < 2) ? PAL.navyLight : PAL.goldBase);
  }
  c.rect(22, 32, 20, 1, PAL.navyDeep);

  drawDoor(c, 26, 33, 12, 12, PAL.navyDeep, PAL.navyBase);
  drawWindow(c, 7, 26, 9, 10);
  drawWindow(c, 48, 26, 9, 10);
  // Buzón de correo rojo/azul exterior
  c.rect(43, 36, 4, 8, PAL.navyBase);
  c.rect(43, 36, 4, 2, PAL.goldBase);
}

function drawRestaurantConstructionBuilding(c) {
  // 8x3 = 128x48 en obra
  c.rect(3, 6, 122, 40, PAL.inkCool);
  c.rect(4, 7, 120, 10, PAL.stoneDark);
  c.rect(4, 17, 120, 28, PAL.stoneLight);
  c.rect(6, 19, 116, 24, PAL.stoneMid);

  // Ladrillo visto parcial
  for (let y = 20; y < 40; y += 3) {
    for (let x = 8 + (y % 2) * 3; x < 42; x += 6) {
      c.rect(x, y, 4, 2, PAL.tileBase);
    }
  }
  // Ventanales oscuros sin vidrio
  drawWindow(c, 16, 21, 18, 11, '#1E293B');
  drawWindow(c, 50, 21, 28, 11, '#1E293B');
  drawWindow(c, 94, 21, 18, 11, '#1E293B');
  // Puerta doble en obra
  drawDoor(c, 57, 33, 14, 12, PAL.woodDeep, PAL.woodShadow);

  // Andamios de madera y acero
  for (const sx of [6, 40, 86, 119]) {
    c.rect(sx, 4, 3, 42, PAL.woodShadow);
    c.rect(sx + 1, 4, 1, 42, PAL.woodLight);
  }
  c.rect(5, 16, 118, 2, PAL.woodBase);
  c.rect(5, 31, 118, 2, PAL.woodBase);

  // Cinta continua amarilla y negra de precaución
  for (let x = 4; x < 124; x += 4) {
    c.rect(x, 34, 2, 2, PAL.goldLight);
    c.rect(x + 2, 34, 2, 2, PAL.inkCool);
  }
}

function drawRestaurantOpenBuilding(c) {
  // 8x3 = 128x48 gourmet abierto
  drawRoofShingles(c, 3, 4, 122, 13, PAL.crimsonBase, PAL.crimsonLight, PAL.crimsonDeep, PAL.inkWarm);
  c.strokeRect(3, 4, 122, 13, PAL.inkWarm);

  // Fachada crema elegante + pilares
  c.rect(4, 17, 120, 29, PAL.inkWarm);
  c.rect(5, 17, 118, 28, PAL.wallCream);
  c.rect(5, 17, 118, 3, PAL.wallShadow);
  c.rect(5, 41, 118, 4, PAL.stoneDark);

  // Letrero dorado central
  c.rect(42, 18, 44, 7, PAL.crimsonDeep);
  c.strokeRect(42, 18, 44, 7, PAL.goldBase);
  c.rect(48, 20, 32, 3, PAL.goldLight);

  // Ventanales iluminados cálidos (por encima/al lado del toldo limpio)
  drawWindow(c, 12, 27, 22, 11, PAL.goldLight);
  drawWindow(c, 94, 27, 22, 11, PAL.goldLight);
  // Toldos a rayas burdeos y crema arriba de los ventanales
  for (let x = 10; x < 36; x++) {
    c.rect(x, 22, 1, 4, ((x % 6) < 3) ? PAL.crimsonBase : PAL.wallWarm);
  }
  for (let x = 92; x < 118; x++) {
    c.rect(x, 22, 1, 4, ((x % 6) < 3) ? PAL.crimsonBase : PAL.wallWarm);
  }
  c.rect(10, 26, 26, 1, PAL.crimsonDeep);
  c.rect(92, 26, 26, 1, PAL.crimsonDeep);
  drawDoor(c, 56, 31, 16, 14, PAL.goldShadow, PAL.woodBase);

  // Macetas elegantes flanqueando la puerta
  drawFlowerBox(c, 45, 39, 9, PAL.goldLight);
  drawFlowerBox(c, 74, 39, 9, PAL.crimsonLight);
}

function drawCafeBuilding(c) {
  drawRoofShingles(c, 3, 6, 42, 12, PAL.tealDeep, PAL.tealBase, PAL.inkGreen, PAL.inkCool);
  c.strokeRect(3, 6, 42, 12, PAL.inkCool);
  c.rect(4, 18, 40, 28, PAL.inkWarm);
  c.rect(5, 18, 38, 27, PAL.wallWarm);
  c.rect(5, 18, 38, 2, PAL.wallShadow);
  c.rect(5, 41, 38, 4, PAL.woodShadow);
  // Toldo verde/crema
  for (let x = 7; x < 41; x++) {
    c.rect(x, 26, 1, 4, (x % 4 < 2) ? PAL.tealBase : PAL.wallCream);
  }
  drawWindow(c, 8, 20, 12, 6, PAL.goldLight);
  // Letrero taza de café
  c.rect(25, 20, 13, 6, PAL.woodDeep);
  c.rect(29, 21, 5, 4, PAL.wallWarm);
  drawDoor(c, 27, 31, 10, 14, PAL.woodDeep, PAL.woodBase);
  drawWindow(c, 9, 32, 12, 8, PAL.goldLight);
}

function drawApartmentsBuilding(c) {
  // 4x3 = 64x48
  c.rect(3, 4, 58, 42, PAL.inkWarm);
  c.rect(4, 5, 56, 8, PAL.tileShadow);
  c.rect(4, 5, 56, 2, PAL.tileBase);
  c.rect(4, 13, 56, 32, '#DFC4A4');
  c.rect(4, 13, 56, 2, PAL.wallShadow);
  c.rect(4, 41, 56, 4, PAL.stoneDark);
  // Dos pisos de ventanas + balcones
  for (const wx of [9, 26, 43]) {
    drawWindow(c, wx, 17, 10, 8);
    // Balcón piso 2
    c.rect(wx - 1, 25, 12, 2, PAL.inkCool);
    c.px(wx + 2, 24, PAL.leafBase);
    c.px(wx + 3, 24, PAL.crimsonLight);
  }
  drawWindow(c, 9, 31, 10, 8);
  drawWindow(c, 43, 31, 10, 8);
  drawDoor(c, 26, 31, 12, 14, PAL.stoneDark, PAL.woodShadow);
}

function drawWorkshopBuilding(c) {
  // Techo metálico gris + letrero
  c.rect(3, 7, 42, 11, PAL.inkCool);
  c.rect(4, 8, 40, 9, PAL.stoneMid);
  for (let x = 6; x < 42; x += 4) c.rect(x, 8, 1, 9, PAL.stoneLight);
  c.rect(4, 18, 40, 28, PAL.inkCool);
  c.rect(5, 18, 38, 27, '#D4C5AE');
  c.rect(5, 41, 38, 4, PAL.stoneDark);
  // Portón metálico enrollable
  c.rect(9, 27, 18, 18, PAL.stoneDark);
  for (let y = 29; y < 44; y += 3) c.rect(10, y, 16, 1, PAL.stoneLight);
  drawDoor(c, 31, 31, 9, 14, PAL.stoneDark, PAL.woodBase);
  drawWindow(c, 31, 21, 9, 6);
  // Rueda / engranaje decorativo
  c.ellipse(18, 22, 3, 3, PAL.tileBase);
  c.px(18, 22, PAL.goldLight);
}

function drawShopWarmBuilding(c) {
  drawRoofShingles(c, 3, 6, 42, 12, PAL.tileBase, PAL.tileLight, PAL.tileShadow, PAL.tileDeep);
  c.strokeRect(3, 6, 42, 12, PAL.inkWarm);
  c.rect(4, 18, 40, 28, PAL.inkWarm);
  c.rect(5, 18, 38, 27, '#F0D5B8');
  c.rect(5, 18, 38, 2, PAL.wallShadow);
  c.rect(5, 41, 38, 4, PAL.stoneMid);
  // Toldo ocre/rojo
  for (let x = 7; x < 41; x++) {
    c.rect(x, 26, 1, 4, (x % 4 < 2) ? PAL.goldBase : PAL.tileBase);
  }
  drawDoor(c, 10, 31, 10, 14, PAL.woodDeep, PAL.woodBase);
  drawWindow(c, 25, 31, 14, 9, PAL.wallWarm);
  drawFlowerBox(c, 24, 40, 16, PAL.crimsonLight);
}

function drawShopCoolBuilding(c) {
  drawRoofShingles(c, 3, 6, 42, 12, PAL.stoneDark, PAL.stoneLight, PAL.inkCool, PAL.inkCool);
  c.strokeRect(3, 6, 42, 12, PAL.inkCool);
  c.rect(4, 18, 40, 28, PAL.inkCool);
  c.rect(5, 18, 38, 27, '#D4E4DC');
  c.rect(5, 18, 38, 2, PAL.stoneMid);
  c.rect(5, 41, 38, 4, PAL.stoneDark);
  for (let x = 7; x < 41; x++) {
    c.rect(x, 26, 1, 4, (x % 4 < 2) ? PAL.tealBase : PAL.wallWarm);
  }
  drawDoor(c, 27, 31, 10, 14, PAL.stoneDark, PAL.tealDeep);
  drawWindow(c, 8, 31, 14, 9);
  drawWindow(c, 16, 19, 16, 5, PAL.wallWarm);
}

// =====================================================================
// FASE 2B: NODOS DEL MAPA DE RED (32x32 NÍTIDOS)
// =====================================================================

function drawNodeHouse(c) {
  drawRoofShingles(c, 3, 3, 26, 9, PAL.tileBase, PAL.tileLight, PAL.tileShadow, PAL.tileDeep);
  c.strokeRect(3, 3, 26, 9, PAL.inkWarm);
  c.rect(5, 12, 22, 16, PAL.inkWarm);
  c.rect(6, 12, 20, 15, PAL.wallCream);
  c.rect(6, 12, 20, 2, PAL.wallShadow);
  drawDoor(c, 13, 19, 6, 7, PAL.woodDeep, PAL.woodBase);
  drawWindow(c, 8, 15, 4, 5);
  drawWindow(c, 20, 15, 4, 5);
}

function drawNodeFarm(c) {
  drawRoofShingles(c, 3, 4, 26, 8, PAL.woodBase, PAL.woodLight, PAL.woodShadow, PAL.woodDeep);
  c.strokeRect(3, 4, 26, 8, PAL.inkWarm);
  c.rect(5, 12, 22, 15, PAL.inkWarm);
  c.rect(6, 12, 20, 14, PAL.wallCream);
  drawDoor(c, 12, 17, 8, 9, PAL.woodDeep, PAL.woodShadow);
  c.rect(4, 26, 24, 4, PAL.grassBase);
  c.rect(6, 25, 4, 2, PAL.goldBase);
  c.rect(22, 25, 4, 2, PAL.goldLight);
}

function drawNodeDryer(c) {
  c.rect(21, 2, 4, 8, PAL.stoneDark);
  c.rect(22, 1, 3, 2, PAL.wallWarm);
  c.rect(4, 8, 24, 6, PAL.inkCool);
  c.rect(5, 9, 22, 4, PAL.stoneMid);
  c.rect(4, 14, 24, 15, PAL.inkWarm);
  c.rect(5, 14, 22, 14, PAL.tileBase);
  c.rect(8, 17, 9, 8, PAL.wallWarm);
  c.rect(8, 19, 9, 1, PAL.woodShadow);
  c.rect(8, 22, 9, 1, PAL.woodShadow);
  c.rect(20, 17, 4, 9, PAL.stoneDark);
  c.px(21, 16, PAL.crimsonLight);
}

function drawNodePacker(c) {
  c.rect(4, 6, 24, 6, PAL.inkCool);
  c.rect(5, 7, 22, 4, PAL.navyLight);
  c.rect(4, 12, 24, 16, PAL.inkCool);
  c.rect(5, 12, 22, 15, '#DCE4EE');
  c.rect(7, 16, 10, 11, PAL.stoneDark);
  c.rect(9, 20, 6, 7, PAL.woodLight);
  c.rect(11, 20, 2, 7, PAL.goldLight);
  c.rect(19, 15, 6, 4, PAL.glassMid);
  c.rect(19, 21, 6, 6, PAL.woodBase);
}

function drawNodePostMarket(c) {
  drawRoofShingles(c, 3, 4, 26, 8, PAL.crimsonBase, PAL.crimsonLight, PAL.crimsonDeep, PAL.inkWarm);
  c.strokeRect(3, 4, 26, 8, PAL.inkWarm);
  c.rect(5, 12, 22, 16, PAL.inkWarm);
  c.rect(6, 12, 20, 15, PAL.wallWarm);
  c.rect(9, 13, 14, 4, PAL.navyBase);
  c.rect(14, 14, 4, 2, PAL.goldLight);
  drawDoor(c, 12, 20, 8, 6, PAL.navyDeep, PAL.glassMid);
}

function drawNodeRestaurant(c) {
  c.rect(4, 6, 24, 22, PAL.inkCool);
  c.rect(5, 7, 22, 20, PAL.stoneLight);
  c.rect(4, 6, 2, 22, PAL.woodShadow);
  c.rect(26, 6, 2, 22, PAL.woodShadow);
  for (let x = 4; x < 28; x += 4) {
    c.rect(x, 17, 2, 2, PAL.goldLight);
    c.rect(x + 2, 17, 2, 2, PAL.inkCool);
  }
}

// =====================================================================
// FASE 3: PERSONAJES 16x16, ÍTEMS 16x16 Y FUENTE 48x48
// =====================================================================

function drawPlayerChar(c, frame = 0) {
  const f = ((frame % 4) + 4) % 4;
  const bob = f === 1 || f === 3 ? -1 : 0;
  const leftLegY = f === 1 ? 11 : 12;
  const rightLegY = f === 3 ? 11 : 12;
  const leftArmY = 8 + bob + (f === 3 ? -1 : 0);
  const rightArmY = 8 + bob + (f === 1 ? -1 : 0);

  // Gorra roja con visera
  c.rect(5, 2 + bob, 6, 2, PAL.crimsonLight);
  c.rect(4, 3 + bob, 8, 1, PAL.crimsonDeep);
  // Cabeza y ojos
  c.rect(5, 4 + bob, 6, 4, PAL.skinPeach);
  c.rect(5, 7 + bob, 6, 1, PAL.skinPeachShadow);
  c.px(6, 5 + bob, PAL.inkCool);
  c.px(9, 5 + bob, PAL.inkCool);
  // Chaqueta teal + correa dorada
  c.rect(4, 8 + bob, 8, 4, PAL.tealBase);
  c.rect(7, 8 + bob, 2, 4, PAL.tealLight);
  c.rect(5, 8 + bob, 1, 4, PAL.goldBase);
  // Brazos alternados
  c.rect(3, leftArmY, 1, 3, PAL.tealDeep);
  c.rect(12, rightArmY, 1, 3, PAL.tealDeep);
  c.px(3, leftArmY + 3, PAL.skinPeach);
  c.px(12, rightArmY + 3, PAL.skinPeach);
  // Pantalón y botas
  c.rect(5, leftLegY, 2, 2, PAL.navyDeep);
  c.rect(9, rightLegY, 2, 2, PAL.navyDeep);
  c.rect(5, leftLegY + 2, 2, 1, PAL.woodDeep);
  c.rect(9, rightLegY + 2, 2, 1, PAL.woodDeep);
  c.outline(PAL.inkWarm);
}

function drawCarlitosChar(c, frame = 0) {
  const bob = frame % 2 === 1 ? -1 : 0;
  // Cuerno dorado y orejas de poni
  c.rect(7, 1 + bob, 2, 1, PAL.goldLight);
  c.rect(4, 1 + bob, 2, 2, PAL.purpleDeep);
  c.rect(10, 1 + bob, 2, 2, PAL.purpleDeep);
  // Capucha morada + crin fucsia
  c.rect(4, 2 + bob, 8, 2, PAL.purpleBase);
  c.rect(9, 2 + bob, 2, 2, PAL.magenta);
  c.rect(3, 3 + bob, 1, 5, PAL.purpleDeep);
  c.rect(12, 3 + bob, 1, 5, PAL.purpleDeep);
  // Cabello negro y rasgos peruanos
  c.rect(4, 3 + bob, 5, 1, PAL.inkCool);
  c.rect(5, 4 + bob, 6, 4, PAL.skinCopper);
  c.rect(5, 7 + bob, 6, 1, PAL.skinCopperShadow);
  c.px(6, 5 + bob, PAL.inkCool);
  c.px(9, 5 + bob, PAL.inkCool);
  // Pijama morada My Little Pony
  c.rect(4, 8 + bob, 8, 4, PAL.purpleBase);
  c.rect(6, 9 + bob, 4, 3, PAL.purpleLight);
  c.rect(7, 10 + bob, 2, 2, PAL.magenta);
  c.rect(3, 8 + bob, 1, 3, PAL.purpleBase);
  c.rect(12, 8 + bob, 1, 3, PAL.purpleBase);
  c.px(3, 11 + bob, PAL.skinCopper);
  c.px(12, 11 + bob, PAL.skinCopper);
  c.rect(5, 12, 2, 3, PAL.purpleDeep);
  c.rect(9, 12, 2, 3, PAL.purpleDeep);
  c.outline(PAL.inkCool);
}

function drawPollitoChar(c, frame = 0) {
  const bob = frame % 2 === 1 ? -1 : 0;
  // Sombrero campesino
  c.rect(5, 1 + bob, 6, 2, PAL.goldShadow);
  c.rect(2, 3 + bob, 12, 1, PAL.goldBase);
  c.rect(5, 2 + bob, 6, 1, PAL.woodBase);
  // Rostro y cabello oscuro
  c.rect(4, 4 + bob, 8, 2, PAL.inkWarm);
  c.rect(5, 4 + bob, 6, 4, PAL.skinWarm);
  c.rect(5, 7 + bob, 6, 1, PAL.skinWarmShadow);
  c.px(6, 5 + bob, PAL.inkWarm);
  c.px(9, 5 + bob, PAL.inkWarm);
  // Camisa crema y delantal verde
  c.rect(4, 8 + bob, 8, 4, PAL.wallWarm);
  c.rect(5, 8 + bob, 6, 4, PAL.leafBase);
  c.rect(6, 10 + bob, 4, 2, PAL.leafShadow);
  c.rect(3, 8 + bob, 1, 3, PAL.wallCream);
  c.rect(12, 8 + bob, 1, 3, PAL.wallCream);
  c.px(3, 11 + bob, PAL.skinWarm);
  c.px(12, 11 + bob, PAL.skinWarm);
  c.rect(5, 12, 2, 2, PAL.stoneDark);
  c.rect(9, 12, 2, 2, PAL.stoneDark);
  c.rect(5, 14, 2, 1, PAL.woodDeep);
  c.rect(9, 14, 2, 1, PAL.woodDeep);
  c.outline(PAL.inkWarm);
}

function drawPoliceNpc(c, frame = 0) {
  const f = ((frame % 4) + 4) % 4;
  const bob = f === 1 || f === 3 ? -1 : 0;
  const leftLegY = f === 1 ? 11 : 12;
  const rightLegY = f === 3 ? 11 : 12;

  c.rect(5, 1 + bob, 6, 2, PAL.navyBase);
  c.rect(4, 3 + bob, 8, 1, PAL.navyDeep);
  c.rect(7, 2 + bob, 2, 1, PAL.goldLight);
  c.rect(5, 4 + bob, 6, 4, PAL.skinPeach);
  c.px(6, 5 + bob, PAL.inkCool);
  c.px(9, 5 + bob, PAL.inkCool);
  c.rect(4, 8 + bob, 8, 4, PAL.navyBase);
  c.rect(5, 9 + bob, 2, 2, PAL.goldLight);
  c.rect(4, 11 + bob, 8, 1, PAL.inkCool);
  c.rect(7, 11 + bob, 2, 1, PAL.stoneLight);
  c.rect(3, 8 + bob + (f === 3 ? -1 : 0), 1, 3, PAL.navyDeep);
  c.rect(12, 8 + bob + (f === 1 ? -1 : 0), 1, 3, PAL.navyDeep);
  c.rect(5, leftLegY, 2, 3, PAL.navyDeep);
  c.rect(9, rightLegY, 2, 3, PAL.navyDeep);
  c.outline(PAL.inkCool);
}

function drawRawMushroom(c) {
  c.ellipse(8, 6, 5, 3, PAL.tileBase);
  c.rect(4, 5, 8, 2, PAL.tileLight);
  c.px(5, 4, PAL.wallWarm);
  c.px(10, 5, PAL.wallWarm);
  c.px(7, 6, PAL.goldLight);
  c.rect(6, 8, 4, 5, PAL.wallCream);
  c.rect(9, 8, 1, 5, PAL.wallShadow);
  c.rect(5, 13, 6, 1, PAL.leafBase);
  c.outline(PAL.inkWarm);
}

function drawPackedMushroom(c) {
  c.rect(3, 4, 10, 3, PAL.woodLight);
  c.rect(3, 7, 10, 7, PAL.woodBase);
  c.rect(11, 7, 2, 7, PAL.woodShadow);
  c.rect(7, 4, 2, 10, PAL.goldLight);
  c.rect(4, 9, 4, 3, PAL.wallWarm);
  c.rect(4, 10, 3, 1, PAL.inkCool);
  c.rect(10, 8, 2, 2, PAL.tealBase);
  c.outline(PAL.inkWarm);
}

function drawFountainProp(c, frame = 0) {
  const f = frame % 2;
  // 48x48 fuente de piedra andina octogonal/redonda
  c.ellipse(24, 26, 21, 19, PAL.inkCool);
  c.ellipse(24, 24, 20, 18, PAL.stoneMid);
  c.ellipse(24, 23, 19, 17, PAL.stoneLight);
  // Espejo de agua
  c.ellipse(24, 24, 16, 14, PAL.waterDeep);
  c.ellipse(24, 24, 14, 12, PAL.waterBase);
  c.ellipse(23, 23, 10, 8, PAL.waterLight);
  // Ondas animadas
  c.rect(f === 0 ? 13 : 15, 20, 6, 1, PAL.waterFoam);
  c.rect(f === 0 ? 28 : 26, 28, 6, 1, PAL.waterFoam);
  c.rect(16, f === 0 ? 30 : 31, 4, 1, PAL.waterFoam);
  // Pedestal central y plato superior
  c.ellipse(24, 26, 6, 5, PAL.stoneDark);
  c.ellipse(24, 22, 7, 6, PAL.stoneLight);
  c.ellipse(24, 21, 5, 4, PAL.waterLight);
  // Chorro de agua central animado
  c.rect(22, f === 0 ? 12 : 11, 4, 10, PAL.waterFoam);
  c.rect(23, f === 0 ? 10 : 9, 2, 4, '#FFFFFF');
  c.px(f === 0 ? 20 : 19, 13, PAL.waterFoam);
  c.px(f === 0 ? 27 : 28, 13, PAL.waterFoam);
  c.px(f === 0 ? 19 : 18, 15, '#FFFFFF');
  c.px(f === 0 ? 28 : 29, 15, '#FFFFFF');
}

// =====================================================================
// GENERAR TODOS LOS SPRITES + HOJAS DE CONTACTO DE INSPECCIÓN
// =====================================================================

const sprites = {
  // Tiles 16x16
  tile_grass: makeCanvas(16, 16, (c) => drawGrassBase(c, 0)),
  tile_grass_v1: makeCanvas(16, 16, (c) => drawGrassBase(c, 1)),
  tile_grass_v2: makeCanvas(16, 16, (c) => drawGrassBase(c, 2)),
  tile_path: makeCanvas(16, 16, (c) => drawPathTile(c, 0)),
  tile_path_v1: makeCanvas(16, 16, (c) => drawPathTile(c, 1)),
  tile_forest: makeCanvas(16, 16, drawForestTile),
  tile_desert: makeCanvas(16, 16, drawDesertTile),
  tile_swamp: makeCanvas(16, 16, drawSwampTile),
  tile_water: makeCanvas(16, 16, (c) => drawWaterTile(c, 0)),
  tile_water_v1: makeCanvas(16, 16, (c) => drawWaterTile(c, 1)),
  tile_mountain: makeCanvas(16, 16, drawMountainTile),

  // Personajes (sprite sheets horizontales), ítems 16x16 y Fuente 96x48 (2 frames)
  char_player: makeStrip(16, 16, 4, drawPlayerChar),
  char_carlitos: makeStrip(16, 16, 2, drawCarlitosChar),
  char_pollito: makeStrip(16, 16, 2, drawPollitoChar),
  npc_police: makeStrip(16, 16, 4, drawPoliceNpc),
  item_mushroom_raw: makeCanvas(16, 16, drawRawMushroom),
  item_mushroom_packed: makeCanvas(16, 16, drawPackedMushroom),
  prop_fountain: makeStrip(48, 48, 2, drawFountainProp),

  // Nodos mapa de red 32x32
  node_house: makeCanvas(32, 32, drawNodeHouse),
  node_farm: makeCanvas(32, 32, drawNodeFarm),
  node_dryer: makeCanvas(32, 32, drawNodeDryer),
  node_packer: makeCanvas(32, 32, drawNodePacker),
  node_post_market: makeCanvas(32, 32, drawNodePostMarket),
  node_restaurant: makeCanvas(32, 32, drawNodeRestaurant),

  // Edificios pueblo escala 3x real
  building_player_house: makeCanvas(48, 48, drawPlayerHouseBuilding),
  building_carlitos_house: makeCanvas(48, 48, drawCarlitosHouseBuilding),
  building_police_station: makeCanvas(48, 48, drawPoliceStationBuilding),
  building_post_office: makeCanvas(64, 48, drawPostOfficeBuilding),
  node_restaurant_wide: makeCanvas(128, 48, drawRestaurantConstructionBuilding),
  building_restaurant_open: makeCanvas(128, 48, drawRestaurantOpenBuilding),
  building_cafe: makeCanvas(48, 48, drawCafeBuilding),
  building_apartments: makeCanvas(64, 48, drawApartmentsBuilding),
  building_workshop: makeCanvas(48, 48, drawWorkshopBuilding),
  building_shop_warm: makeCanvas(48, 48, drawShopWarmBuilding),
  building_shop_cool: makeCanvas(48, 48, drawShopCoolBuilding),
};

mkdirSync(OUT_DIR, { recursive: true });
for (const [id, canvas] of Object.entries(sprites)) {
  canvas.save(join(OUT_DIR, `${id}.png`));
}

// Hoja de contacto 1: Mosaicos 3x3 de todos los tiles (scale 3x) para detectar costuras
const tileIds = [
  'tile_grass',
  'tile_grass_v1',
  'tile_grass_v2',
  'tile_path',
  'tile_path_v1',
  'tile_forest',
  'tile_desert',
  'tile_swamp',
  'tile_water',
  'tile_water_v1',
  'tile_mountain',
];
const tileSheet = new PixelCanvas(700, 520);
tileSheet.rect(0, 0, tileSheet.w, tileSheet.h, '#1E242B');
tileIds.forEach((id, idx) => {
  const col = idx % 4;
  const row = Math.floor(idx / 4);
  const bx = 16 + col * 168;
  const by = 16 + row * 168;
  for (let ty = 0; ty < 3; ty++) {
    for (let tx = 0; tx < 3; tx++) {
      tileSheet.blit(sprites[id], bx + tx * 48, by + ty * 48, 3);
    }
  }
});
tileSheet.save(join(SCRATCH_DIR, 'contact_tiles.png'));

// Hoja de contacto 2: Edificios, personajes y fuente ampliados
const bSheet = new PixelCanvas(760, 620);
bSheet.rect(0, 0, bSheet.w, bSheet.h, '#6A9758');
const placements = [
  ['building_player_house', 16, 16, 2],
  ['building_carlitos_house', 124, 16, 2],
  ['building_police_station', 232, 16, 2],
  ['building_post_office', 340, 16, 2],
  ['building_cafe', 480, 16, 2],
  ['building_apartments', 588, 16, 2],
  ['building_workshop', 16, 128, 2],
  ['building_shop_warm', 124, 128, 2],
  ['building_shop_cool', 232, 128, 2],
  ['prop_fountain', 340, 128, 2],
  ['node_restaurant_wide', 16, 240, 2],
  ['building_restaurant_open', 290, 240, 2],
  ['char_player', 16, 360, 4],
  ['char_carlitos', 96, 360, 4],
  ['char_pollito', 176, 360, 4],
  ['npc_police', 256, 360, 4],
  ['item_mushroom_raw', 336, 360, 4],
  ['item_mushroom_packed', 416, 360, 4],
  ['node_house', 16, 444, 3],
  ['node_farm', 124, 444, 3],
  ['node_dryer', 232, 444, 3],
  ['node_packer', 340, 444, 3],
  ['node_post_market', 448, 444, 3],
  ['node_restaurant', 556, 444, 3],
];
for (const [id, x, y, sc] of placements) {
  bSheet.blit(sprites[id], x, y, sc);
}
bSheet.save(join(SCRATCH_DIR, 'contact_buildings.png'));

// Hoja de contacto 3: Tiras de animación (walk cycles y fuente)
const animSheet = new PixelCanvas(320, 320);
animSheet.rect(0, 0, animSheet.w, animSheet.h, '#6A9758');
animSheet.blit(sprites.char_player, 16, 16, 4);
animSheet.blit(sprites.npc_police, 16, 92, 4);
animSheet.blit(sprites.char_carlitos, 16, 168, 4);
animSheet.blit(sprites.char_pollito, 160, 168, 4);
animSheet.blit(sprites.prop_fountain, 16, 240, 1);
animSheet.save(join(SCRATCH_DIR, 'contact_anims.png'));

console.log(`Generated ${Object.keys(sprites).length} sprites in ${OUT_DIR}`);
