// Escena atmosférica del Menú de Inicio (Canvas 2D puro, 0 dependencias).
// Inspirada en el atardecer dorado lateral (Arcane Blast) y el ciclo de luz
// contemplativo (Xenoblade Chronicles / Halo / Final Fantasy / Kingdom Hearts).

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface SkyKeyframe {
  t: number; // 0..1
  top: Rgb;
  mid: Rgb;
  horizon: Rgb;
  sunColor: Rgb;
  starAlpha: number;
  rayAlpha: number;
  mountainFar: Rgb;
  mountainMid: Rgb;
  hillNear: Rgb;
  grassTip: Rgb;
  windowGlow: number;
}

const SKY_KEYS: ReadonlyArray<SkyKeyframe> = [
  // 0.0: Atardecer dorado icónico (estado inicial al abrir el juego)
  {
    t: 0.0,
    top: { r: 255, g: 122, b: 69 },
    mid: { r: 255, g: 184, b: 77 },
    horizon: { r: 255, g: 241, b: 194 },
    sunColor: { r: 255, g: 250, b: 224 },
    starAlpha: 0.05,
    rayAlpha: 0.24,
    mountainFar: { r: 196, g: 145, b: 112 },
    mountainMid: { r: 122, g: 92, b: 76 },
    hillNear: { r: 58, g: 64, b: 26 },
    grassTip: { r: 148, g: 162, b: 36 },
    windowGlow: 0.45,
  },
  // 0.28: Crepúsculo violeta
  {
    t: 0.28,
    top: { r: 34, g: 24, b: 68 },
    mid: { r: 118, g: 58, b: 124 },
    horizon: { r: 238, g: 132, b: 102 },
    sunColor: { r: 255, g: 166, b: 112 },
    starAlpha: 0.55,
    rayAlpha: 0.08,
    mountainFar: { r: 78, g: 58, b: 98 },
    mountainMid: { r: 46, g: 38, b: 66 },
    hillNear: { r: 28, g: 34, b: 28 },
    grassTip: { r: 72, g: 82, b: 56 },
    windowGlow: 0.85,
  },
  // 0.52: Noche estrellada serena
  {
    t: 0.52,
    top: { r: 8, g: 12, b: 30 },
    mid: { r: 20, g: 26, b: 58 },
    horizon: { r: 52, g: 48, b: 94 },
    sunColor: { r: 226, g: 234, b: 255 },
    starAlpha: 1.0,
    rayAlpha: 0.0,
    mountainFar: { r: 30, g: 34, b: 64 },
    mountainMid: { r: 18, g: 22, b: 42 },
    hillNear: { r: 12, g: 18, b: 20 },
    grassTip: { r: 42, g: 58, b: 62 },
    windowGlow: 1.0,
  },
  // 0.76: Amanecer cálido sobre el valle
  {
    t: 0.76,
    top: { r: 62, g: 104, b: 164 },
    mid: { r: 192, g: 146, b: 168 },
    horizon: { r: 255, g: 224, b: 176 },
    sunColor: { r: 255, g: 244, b: 208 },
    starAlpha: 0.15,
    rayAlpha: 0.18,
    mountainFar: { r: 132, g: 126, b: 148 },
    mountainMid: { r: 78, g: 82, b: 90 },
    hillNear: { r: 38, g: 58, b: 28 },
    grassTip: { r: 118, g: 152, b: 52 },
    windowGlow: 0.25,
  },
  // 1.0: Vuelta al atardecer dorado
  {
    t: 1.0,
    top: { r: 255, g: 122, b: 69 },
    mid: { r: 255, g: 184, b: 77 },
    horizon: { r: 255, g: 241, b: 194 },
    sunColor: { r: 255, g: 250, b: 224 },
    starAlpha: 0.05,
    rayAlpha: 0.24,
    mountainFar: { r: 196, g: 145, b: 112 },
    mountainMid: { r: 122, g: 92, b: 76 },
    hillNear: { r: 58, g: 64, b: 26 },
    grassTip: { r: 148, g: 162, b: 36 },
    windowGlow: 0.45,
  },
];

const CYCLE_DURATION_SEC = 75;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: Math.round(lerp(a.r, b.r, t)),
    g: Math.round(lerp(a.g, b.g, t)),
    b: Math.round(lerp(a.b, b.b, t)),
  };
}

function rgbStr(c: Rgb, alpha = 1): string {
  return alpha >= 1
    ? `rgb(${c.r}, ${c.g}, ${c.b})`
    : `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha.toFixed(3)})`;
}

function sampleSky(phase: number): SkyKeyframe {
  const t = ((phase % 1) + 1) % 1;
  let a = SKY_KEYS[0];
  let b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (t >= SKY_KEYS[i].t && t <= SKY_KEYS[i + 1].t) {
      a = SKY_KEYS[i];
      b = SKY_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(1e-5, b.t - a.t);
  const k = (t - a.t) / span;
  const smooth = k * k * (3 - 2 * k);
  return {
    t,
    top: lerpRgb(a.top, b.top, smooth),
    mid: lerpRgb(a.mid, b.mid, smooth),
    horizon: lerpRgb(a.horizon, b.horizon, smooth),
    sunColor: lerpRgb(a.sunColor, b.sunColor, smooth),
    starAlpha: lerp(a.starAlpha, b.starAlpha, smooth),
    rayAlpha: lerp(a.rayAlpha, b.rayAlpha, smooth),
    mountainFar: lerpRgb(a.mountainFar, b.mountainFar, smooth),
    mountainMid: lerpRgb(a.mountainMid, b.mountainMid, smooth),
    hillNear: lerpRgb(a.hillNear, b.hillNear, smooth),
    grassTip: lerpRgb(a.grassTip, b.grassTip, smooth),
    windowGlow: lerp(a.windowGlow, b.windowGlow, smooth),
  };
}

// Datos deterministas (estrellas, nubes, esporas, hierba)
const STARS = Array.from({ length: 68 }, (_, i) => {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 71.1) * 43758.5453;
  return {
    x: s1 - Math.floor(s1),
    y: (s2 - Math.floor(s2)) * 0.62,
    size: 1 + (s3 - Math.floor(s3)) * 1.8,
    twinkleOffset: i * 1.37,
  };
});

const SPORES = Array.from({ length: 28 }, (_, i) => {
  const s1 = Math.sin(i * 91.7 + 12.4) * 19481.23;
  const s2 = Math.sin(i * 173.3 + 47.9) * 19481.23;
  const s3 = Math.sin(i * 251.1 + 88.2) * 19481.23;
  return {
    baseX: 0.25 + (s1 - Math.floor(s1)) * 0.72,
    offsetY: s2 - Math.floor(s2),
    speed: 0.018 + (s3 - Math.floor(s3)) * 0.024,
    radius: 1.8 + (i % 4) * 0.9,
    purple: i % 3 !== 0,
    phase: i * 0.93,
  };
});

const GRASS_BLADES = Array.from({ length: 85 }, (_, i) => {
  const s1 = Math.sin(i * 53.3 + 7.1) * 10293.1;
  const s2 = Math.sin(i * 119.7 + 19.3) * 10293.1;
  return {
    x: i / 84,
    height: 36 + (s1 - Math.floor(s1)) * 58,
    lean: ((s2 - Math.floor(s2)) - 0.5) * 18,
    width: 3 + (i % 3) * 1.8,
    phase: i * 0.41,
  };
});

function drawMountainRange(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseY: number,
  amp: number,
  seed: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, h);
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const nx = i / steps;
    const ridge =
      Math.sin(nx * Math.PI * 3.1 + seed) * 0.55 +
      Math.sin(nx * Math.PI * 7.4 + seed * 1.7) * 0.28 +
      Math.cos(nx * Math.PI * 13.0 + seed * 0.6) * 0.17;
    const y = baseY - (ridge * 0.5 + 0.5) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

function drawDistantVillage(
  ctx: CanvasRenderingContext2D,
  w: number,
  horizonY: number,
  sky: SkyKeyframe,
  elapsedSec: number,
): void {
  const vx = w * 0.56;
  const vy = horizonY + 8;

  // Río brillante serpenteando hacia el puente
  ctx.save();
  const riverGrad = ctx.createLinearGradient(vx - 120, vy, vx + 160, vy + 95);
  riverGrad.addColorStop(0, rgbStr(sky.horizon, 0.55));
  riverGrad.addColorStop(0.5, rgbStr(sky.sunColor, 0.45));
  riverGrad.addColorStop(1, rgbStr(sky.mountainFar, 0.3));
  ctx.fillStyle = riverGrad;
  ctx.beginPath();
  ctx.moveTo(vx - 60, vy + 2);
  ctx.bezierCurveTo(vx - 20, vy + 28, vx + 80, vy + 36, vx + 18, vy + 95);
  ctx.lineTo(vx + 72, vy + 95);
  ctx.bezierCurveTo(vx + 118, vy + 38, vx + 18, vy + 26, vx - 36, vy + 2);
  ctx.closePath();
  ctx.fill();

  // Siluetas de casitas de Pueblo Capicúa
  const houses = [
    { dx: -95, dy: -4, w: 20, h: 12 },
    { dx: -68, dy: -8, w: 26, h: 16 },
    { dx: -32, dy: -6, w: 18, h: 12 },
    { dx: 18, dy: -10, w: 30, h: 18 },
    { dx: 56, dy: -5, w: 22, h: 14 },
  ];
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    const hx = vx + h.dx;
    const hy = vy + h.dy;
    ctx.fillStyle = rgbStr(sky.mountainMid, 0.92);
    ctx.fillRect(hx, hy - h.h, h.w, h.h);
    // Techo a dos aguas
    ctx.beginPath();
    ctx.moveTo(hx - 3, hy - h.h);
    ctx.lineTo(hx + h.w / 2, hy - h.h - 8);
    ctx.lineTo(hx + h.w + 3, hy - h.h);
    ctx.closePath();
    ctx.fill();

    // Ventanita cálida encendida al atardecer / noche
    if (sky.windowGlow > 0.15) {
      const flicker = 0.85 + Math.sin(elapsedSec * 2.2 + i * 1.9) * 0.15;
      ctx.fillStyle = `rgba(255, 214, 102, ${(sky.windowGlow * flicker).toFixed(3)})`;
      ctx.fillRect(hx + 5, hy - h.h + 4, 4, 4);
      if (h.w > 22) {
        ctx.fillRect(hx + h.w - 9, hy - h.h + 4, 4, 4);
      }
    }
  }
  ctx.restore();
}

function drawProtagonistSilhouette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sky: SkyKeyframe,
  elapsedSec: number,
): void {
  const scale = Math.max(0.75, Math.min(1.28, h / 720));
  const breathe = Math.sin(elapsedSec * 1.6) * 2.2 * scale;
  const px = w * 0.79;
  const py = h * 0.88;

  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);

  // Hongo luminoso pequeño cerca del borde del claro (doble fachada icónica)
  const mushX = -148;
  const mushY = -58;
  const pulse = 0.75 + Math.sin(elapsedSec * 2.1) * 0.25;
  const mushGlow = ctx.createRadialGradient(mushX, mushY - 12, 4, mushX, mushY - 12, 58);
  mushGlow.addColorStop(0, `rgba(192, 132, 252, ${(0.55 * pulse).toFixed(3)})`);
  mushGlow.addColorStop(0.5, `rgba(147, 51, 234, ${(0.18 * pulse).toFixed(3)})`);
  mushGlow.addColorStop(1, 'rgba(147, 51, 234, 0)');
  ctx.fillStyle = mushGlow;
  ctx.beginPath();
  ctx.arc(mushX, mushY - 12, 58, 0, Math.PI * 2);
  ctx.fill();

  // Tallo y sombrero del hongo
  ctx.fillStyle = '#E9D5FF';
  ctx.fillRect(mushX - 5, mushY - 16, 10, 22);
  ctx.fillStyle = '#7E22CE';
  ctx.beginPath();
  ctx.arc(mushX, mushY - 16, 20, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#D8B4FE';
  ctx.fillRect(mushX - 10, mushY - 28, 5, 4);
  ctx.fillRect(mushX + 4, mushY - 24, 4, 3);
  ctx.fillRect(mushX - 2, mushY - 32, 4, 3);

  // Halo de luz cálida en el borde izquierdo de la silueta del protagonista
  const rimAlpha = sky.t < 0.35 || sky.t > 0.7 ? 0.85 : 0.45;
  const rimColor = `rgba(192, 132, 252, ${rimAlpha})`;

  // Torso / abrigo con mochila
  ctx.fillStyle = '#14111E';
  ctx.beginPath();
  ctx.moveTo(-62, 120);
  ctx.lineTo(-48, -92 + breathe);
  ctx.quadraticCurveTo(-40, -142 + breathe, -6, -148 + breathe);
  ctx.lineTo(42, -142 + breathe);
  ctx.quadraticCurveTo(86, -124 + breathe, 98, -68 + breathe);
  ctx.lineTo(118, 120);
  ctx.closePath();
  ctx.fill();

  // Mochila lateral oscura
  ctx.fillStyle = '#1E162B';
  ctx.beginPath();
  ctx.moveTo(28, -110 + breathe);
  ctx.quadraticCurveTo(96, -108 + breathe, 106, -48 + breathe);
  ctx.lineTo(100, 32 + breathe);
  ctx.lineTo(38, 28 + breathe);
  ctx.closePath();
  ctx.fill();

  // Cabeza / capucha en 3/4 de espaldas mirando al valle
  ctx.fillStyle = '#14111E';
  ctx.beginPath();
  ctx.ellipse(-6, -196 + breathe, 56, 62, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Borde de capucha iluminado con violeta arcano (homenaje a la referencia)
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-8, -194 + breathe, 54, Math.PI * 0.82, Math.PI * 1.48);
  ctx.stroke();

  // Pequeños detalles runa/pixel en el borde de la capucha
  ctx.fillStyle = '#D8B4FE';
  ctx.fillRect(-52, -206 + breathe, 6, 4);
  ctx.fillRect(-46, -192 + breathe, 5, 3);
  ctx.fillRect(-40, -220 + breathe, 4, 4);
  ctx.fillRect(-50, -178 + breathe, 4, 4);

  // Borde iluminado suave en hombro
  ctx.strokeStyle = 'rgba(216, 180, 254, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-48, -86 + breathe);
  ctx.quadraticCurveTo(-40, -138 + breathe, -14, -146 + breathe);
  ctx.stroke();

  ctx.restore();
}

function drawTopBranchFrame(ctx: CanvasRenderingContext2D, w: number, h: number, elapsedSec: number): void {
  const sway = Math.sin(elapsedSec * 0.85) * 4;
  ctx.save();
  // Follaje superior derecho
  ctx.fillStyle = '#242914';
  const clusters = [
    { x: w * 0.62, y: 8, rx: 48, ry: 22 },
    { x: w * 0.72, y: 4, rx: 64, ry: 28 },
    { x: w * 0.84, y: 14, rx: 72, ry: 30 },
    { x: w * 0.94, y: 8, rx: 68, ry: 32 },
  ];
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    ctx.beginPath();
    ctx.ellipse(c.x + sway * (0.4 + i * 0.2), c.y, c.rx, c.ry, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#4A5D1F';
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    ctx.beginPath();
    ctx.ellipse(c.x - 10 + sway * (0.5 + i * 0.2), c.y + 12, c.rx * 0.55, c.ry * 0.45, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tronco / silueta de bosque sutil en el borde izquierdo (visible junto al sidebar)
  ctx.fillStyle = 'rgba(20, 16, 12, 0.82)';
  ctx.fillRect(0, 0, Math.max(18, w * 0.018), h);
  ctx.restore();
}

export function renderTitleScene(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  elapsedSec: number,
): void {
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;

  const phase = (elapsedSec / CYCLE_DURATION_SEC) % 1;
  const sky = sampleSky(phase);
  const horizonY = h * 0.66;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Cielo degradado
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY + h * 0.14);
  grad.addColorStop(0, rgbStr(sky.top));
  grad.addColorStop(0.55, rgbStr(sky.mid));
  grad.addColorStop(1, rgbStr(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Estrellas (crepúsculo y noche)
  if (sky.starAlpha > 0.02) {
    for (const s of STARS) {
      const tw = 0.55 + Math.sin(elapsedSec * 2.4 + s.twinkleOffset) * 0.45;
      ctx.fillStyle = `rgba(255, 250, 235, ${(sky.starAlpha * tw).toFixed(3)})`;
      ctx.fillRect(Math.round(s.x * w), Math.round(s.y * h), s.size, s.size);
    }
  }

  // 3. Sol / Luna sobre el horizonte
  const sunX = w * 0.64;
  const sunArcY = horizonY - h * 0.06 - Math.sin(phase * Math.PI * 2) * h * 0.12;
  const haloR = Math.max(w, h) * 0.24;
  const halo = ctx.createRadialGradient(sunX, sunArcY, 8, sunX, sunArcY, haloR);
  halo.addColorStop(0, rgbStr(sky.sunColor, 0.92));
  halo.addColorStop(0.18, rgbStr(sky.sunColor, 0.45));
  halo.addColorStop(0.55, rgbStr(sky.horizon, 0.16));
  halo.addColorStop(1, rgbStr(sky.horizon, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunArcY, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Disco solar/lunar discreto
  ctx.fillStyle = rgbStr(sky.sunColor, 0.95);
  ctx.beginPath();
  ctx.arc(sunX, sunArcY, Math.max(20, h * 0.055), 0, Math.PI * 2);
  ctx.fill();

  // 4. Rayos crepusculares diagonales suaves
  if (sky.rayAlpha > 0.01) {
    ctx.save();
    ctx.translate(sunX, sunArcY);
    for (let i = 0; i < 4; i++) {
      const ang = -0.35 + i * 0.22 + Math.sin(elapsedSec * 0.2 + i) * 0.03;
      ctx.save();
      ctx.rotate(ang);
      const rg = ctx.createLinearGradient(0, 0, 0, h * 0.95);
      rg.addColorStop(0, rgbStr(sky.sunColor, sky.rayAlpha));
      rg.addColorStop(1, rgbStr(sky.sunColor, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.lineTo(95, h * 0.95);
      ctx.lineTo(-95, h * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 5. Nubes sutiles a la deriva
  ctx.fillStyle = rgbStr(sky.horizon, 0.34);
  for (let i = 0; i < 3; i++) {
    const cx = ((w * (0.28 + i * 0.28) + elapsedSec * (6 + i * 2.5)) % (w + 260)) - 130;
    const cy = h * (0.2 + i * 0.11);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 88 + i * 18, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 42, cy - 10, 56, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Capas de montañas + Pueblo Capicúa lejano
  drawMountainRange(ctx, w, h, horizonY - 22, h * 0.18, 0.6, rgbStr(sky.mountainFar, 0.78));
  drawMountainRange(ctx, w, h, horizonY + 14, h * 0.11, 2.3, rgbStr(sky.mountainMid, 0.9));
  drawDistantVillage(ctx, w, horizonY, sky, elapsedSec);

  // 7. Ladera cercana
  ctx.fillStyle = rgbStr(sky.hillNear);
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.8);
  ctx.quadraticCurveTo(w * 0.45, h * 0.71, w, h * 0.82);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // 8. Protagonista + hongo luminoso en la derecha
  drawProtagonistSilhouette(ctx, w, h, sky, elapsedSec);

  // 9. Hierba en primer plano meciéndose suavemente
  for (const g of GRASS_BLADES) {
    const gx = g.x * w;
    const gy = h + 6;
    const sway = Math.sin(elapsedSec * 1.5 + g.phase) * 7;
    ctx.fillStyle = g.width > 4.2 ? rgbStr(sky.hillNear) : rgbStr(sky.grassTip, 0.9);
    ctx.beginPath();
    ctx.moveTo(gx - g.width, gy);
    ctx.quadraticCurveTo(gx + g.lean * 0.4, gy - g.height * 0.55, gx + g.lean + sway, gy - g.height);
    ctx.quadraticCurveTo(gx + g.lean * 0.4 + g.width, gy - g.height * 0.5, gx + g.width, gy);
    ctx.closePath();
    ctx.fill();
  }

  // 10. Esporas luminosas flotando lentamente
  for (const sp of SPORES) {
    const yNorm = 1 - ((sp.offsetY + elapsedSec * sp.speed) % 1);
    const sx = sp.baseX * w + Math.sin(elapsedSec * 0.9 + sp.phase) * 24;
    const sy = h * 0.1 + yNorm * h * 0.82;
    const edgeFade = Math.sin(yNorm * Math.PI);
    const alpha = Math.max(0, edgeFade * 0.85);
    ctx.fillStyle = sp.purple
      ? `rgba(192, 132, 252, ${alpha.toFixed(3)})`
      : `rgba(254, 240, 138, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sp.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 11. Marco de follaje superior y borde izquierdo
  drawTopBranchFrame(ctx, w, h, elapsedSec);

  // 12. Viñeta suave para enmarcar la escena
  const vig = ctx.createRadialGradient(w * 0.62, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(6, 5, 12, 0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}
