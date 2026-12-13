import { INTERIOR_TILE_SIZE, getHourOfDay, isNightHour } from '../simulation/constants';
import {
  type FarmTileKind,
  type HouseTileKind,
  type InteriorPropVisual,
  type InteriorStation,
  getInteriorDimensions,
  getInteriorRoomDef,
  getNearbyInteriorStation,
  isInteriorTileWalkable,
} from '../simulation/interiors';
import type { GameState, InteriorKind } from '../simulation/state';
import type { SpriteRegistry } from './spriteRegistry';

interface RoomTheme {
  backdrop: string;
  floorBase: string;
  floorAlt: string;
  floorSeam: string;
  floorMode: 'wood_warm' | 'wood_dark' | 'checker' | 'workshop';
  wallTop: string;
  wallMain: string;
  wallTrim: string;
  wallAccent: string;
  windowCols: number[];
  rug?: { col: number; row: number; w: number; h: number; fill: string; border: string; inner: string };
  ledStrip?: string;
}

const ROOM_THEMES: Record<Exclude<InteriorKind, 'pollito_farm'>, RoomTheme> = {
  player_house: {
    backdrop: '#201813',
    floorBase: '#C89B6E',
    floorAlt: '#BC8E61',
    floorSeam: '#8E6440',
    floorMode: 'wood_warm',
    wallTop: '#5E422F',
    wallMain: '#7E5A42',
    wallTrim: '#3E2A1D',
    wallAccent: '#D4A373',
    windowCols: [2, 7],
    rug: { col: 2.5, row: 2.35, w: 4.5, h: 2.35, fill: '#991B1B', border: '#FDE68A', inner: '#B45309' },
  },
  carlitos_house: {
    backdrop: '#111220',
    floorBase: '#283044',
    floorAlt: '#232A3C',
    floorSeam: '#192030',
    floorMode: 'wood_dark',
    wallTop: '#1E1B36',
    wallMain: '#2A2547',
    wallTrim: '#141226',
    wallAccent: '#C084FC',
    windowCols: [3, 7],
    rug: { col: 2.2, row: 2.25, w: 5.4, h: 2.2, fill: '#3B0764', border: '#C084FC', inner: '#22D3EE' },
    ledStrip: '#A855F7',
  },
  post_office: {
    backdrop: '#141E2B',
    floorBase: '#E2E8F0',
    floorAlt: '#CBD5E1',
    floorSeam: 'rgba(30, 58, 95, 0.16)',
    floorMode: 'checker',
    wallTop: '#1E3A5F',
    wallMain: '#335378',
    wallTrim: '#152A45',
    wallAccent: '#F59E0B',
    windowCols: [2, 6],
    rug: { col: 3.1, row: 2.3, w: 3.4, h: 2.6, fill: '#1E3A5F', border: '#F59E0B', inner: '#2B4E7A' },
  },
  source: {
    backdrop: '#162018',
    floorBase: '#7D9B6E',
    floorAlt: '#718F62',
    floorSeam: 'rgba(20, 40, 20, 0.16)',
    floorMode: 'workshop',
    wallTop: '#3E5238',
    wallMain: '#526B4A',
    wallTrim: '#2A3826',
    wallAccent: '#86EFAC',
    windowCols: [2, 7],
    rug: { col: 2.5, row: 2.3, w: 5.0, h: 2.2, fill: '#4E3929', border: '#A16207', inner: '#6D4C36' },
  },
  dryer: {
    backdrop: '#221A14',
    floorBase: '#8C8175',
    floorAlt: '#807569',
    floorSeam: 'rgba(40, 30, 20, 0.2)',
    floorMode: 'workshop',
    wallTop: '#5C3A21',
    wallMain: '#7C5030',
    wallTrim: '#3B2313',
    wallAccent: '#F59E0B',
    windowCols: [2, 7],
    rug: { col: 2.6, row: 2.3, w: 4.8, h: 2.2, fill: '#44403C', border: '#F59E0B', inner: '#57534E' },
  },
  packer: {
    backdrop: '#141D26',
    floorBase: '#94A3B8',
    floorAlt: '#8596AB',
    floorSeam: 'rgba(15, 23, 42, 0.18)',
    floorMode: 'workshop',
    wallTop: '#1E3A5F',
    wallMain: '#334E68',
    wallTrim: '#102A43',
    wallAccent: '#38BDF8',
    windowCols: [2, 7],
    rug: { col: 2.4, row: 2.3, w: 5.2, h: 2.2, fill: '#1E293B', border: '#38BDF8', inner: '#334155' },
  },
  market: {
    backdrop: '#221616',
    floorBase: '#D6C6B4',
    floorAlt: '#C9B7A3',
    floorSeam: 'rgba(70, 45, 30, 0.14)',
    floorMode: 'checker',
    wallTop: '#6B2B2B',
    wallMain: '#8A3B3B',
    wallTrim: '#451A1A',
    wallAccent: '#FDE68A',
    windowCols: [2, 7],
    rug: { col: 2.5, row: 2.3, w: 5.0, h: 2.3, fill: '#7F1D1D', border: '#FDE68A', inner: '#991B1B' },
  },
};

export class InteriorRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    state: GameState,
    sprites: SpriteRegistry,
    elapsedSec: number,
  ): void {
    const interior = state.interior;
    if (!interior) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewW = canvas.clientWidth || canvas.width || 1000;
    const viewH = canvas.clientHeight || canvas.height || 700;

    if (
      canvas.width !== Math.round(viewW * dpr) ||
      canvas.height !== Math.round(viewH * dpr)
    ) {
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
    }

    const dims = getInteriorDimensions(interior.kind);
    const ts = INTERIOR_TILE_SIZE;
    const rawRoomW = dims.cols * ts;
    const rawRoomH = dims.rows * ts;
    const reserveLeftPanel = viewW >= 1120 ? 418 : 24;
    const availW = Math.max(320, viewW - reserveLeftPanel - 24);
    const availH = Math.max(220, viewH - (viewW >= 1120 ? 136 : 196));
    const maxScale = interior.kind === 'player_house' ? 1.0 : 1.16;
    const fitScale = Math.min(maxScale, availW / rawRoomW, availH / rawRoomH);
    const roomW = rawRoomW * fitScale;
    const roomH = rawRoomH * fitScale;
    const offsetX =
      viewW >= 1120
        ? Math.round(reserveLeftPanel + Math.max(0, (availW - roomW) / 2))
        : Math.round((viewW - roomW) / 2);
    const offsetY = Math.max(
      viewW >= 1120 ? 92 : 186,
      Math.round((viewH - roomH) / 2) + 16,
    );

    const room = getInteriorRoomDef(interior.kind, state);
    const nearbyStation = getNearbyInteriorStation(state);
    const hour = getHourOfDay(state.cycleCount, state.cycleProgress / state.cycleDuration);
    const night = isNightHour(hour);
    const theme =
      interior.kind === 'pollito_farm' || interior.kind === 'player_house'
        ? null
        : ROOM_THEMES[interior.kind];

    ctx.save();
    ctx.scale(dpr, dpr);

    // Ambient backdrop tailored to each building
    ctx.fillStyle =
      interior.kind === 'player_house'
        ? '#1C1510'
        : theme?.backdrop ?? '#182018';
    ctx.fillRect(0, 0, viewW, viewH);

    // Room title badge above frame
    ctx.textAlign = 'center';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(room.title, viewW / 2, Math.max(74, offsetY - 14));

    ctx.translate(offsetX, offsetY);
    ctx.scale(fitScale, fitScale);

    // Outer frame shadow & crisp wood/slate trim
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fillRect(-10, -10, rawRoomW + 20, rawRoomH + 22);
    ctx.fillStyle = theme?.wallTrim ?? '#2D2014';
    ctx.fillRect(-4, -4, rawRoomW + 8, rawRoomH + 8);

    // 1. Tiles
    for (let row = 0; row < dims.rows; row++) {
      for (let col = 0; col < dims.cols; col++) {
        const x = col * ts;
        const y = row * ts;
        const farmTile = room.tileMap?.[row]?.[col];
        const houseTile = room.houseTileMap?.[row]?.[col];

        if (farmTile && room.tileMap) {
          this.drawFarmTile(ctx, farmTile, col, row, x, y, ts, room.tileMap);
          continue;
        }

        if (houseTile && room.houseTileMap) {
          this.drawHouseTile(ctx, houseTile, col, row, x, y, ts, room.houseTileMap);
          continue;
        }

        const isExit = room.exitTiles.some((t) => t.col === col && t.row === row);
        if (isExit && theme) {
          this.drawFloorTile(ctx, theme, col, row, x, y, ts);
          this.drawWelcomeMat(ctx, x, y, ts, theme.wallAccent);
        } else if (isInteriorTileWalkable(col, row, interior.kind) && theme) {
          this.drawFloorTile(ctx, theme, col, row, x, y, ts);
        } else if (theme) {
          this.drawWallTile(ctx, theme, col, row, dims.cols, dims.rows, x, y, ts);
        }
      }
    }

    // 1b. House rugs, windows & room tags for player_house
    if (interior.kind === 'player_house') {
      // Bedroom rug
      this.drawRug(
        ctx,
        { col: 2.1, row: 3.1, w: 2.3, h: 1.4, fill: '#581C87', border: '#D8B4FE', inner: '#7E22CE' },
        ts,
      );
      // Big living room rug
      this.drawRug(
        ctx,
        { col: 1.8, row: 6.4, w: 4.1, h: 2.1, fill: '#991B1B', border: '#FDE68A', inner: '#B45309' },
        ts,
      );
      // Windows in living room hallway wall
      this.drawWindowAndBeam(ctx, 6 * ts, 0, ts, night, '#F59E0B');
      this.drawWindowAndBeam(ctx, 7 * ts, 0, ts, night, '#F59E0B');
      // Subtle translucent shade over inaccessible parents' room
      ctx.save();
      ctx.fillStyle = 'rgba(10, 8, 16, 0.42)';
      ctx.fillRect(10 * ts, 1 * ts, 3 * ts, 3 * ts);
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PADRES (CERRADO)', 11.5 * ts, 2.5 * ts);
      ctx.restore();
    }

    // 1b. Decorative rug + sunlit window beams + LED trim for non-farm rooms
    if (theme) {
      if (theme.rug) {
        this.drawRug(ctx, theme.rug, ts);
      }
      if (theme.ledStrip) {
        const pulse = 0.72 + Math.sin(elapsedSec * 2.4) * 0.28;
        ctx.save();
        ctx.fillStyle = theme.ledStrip;
        ctx.globalAlpha = pulse;
        ctx.fillRect(ts, ts - 4, rawRoomW - ts * 2, 4);
        ctx.globalAlpha = pulse * 0.18;
        ctx.fillRect(ts, ts, rawRoomW - ts * 2, 18);
        ctx.restore();
      }
      for (const wc of theme.windowCols) {
        this.drawWindowAndBeam(ctx, wc * ts, 0, ts, night, theme.wallAccent);
      }
    }

    // Exit label dynamically centered across room.exitTiles
    if (room.exitTiles.length > 0) {
      const avgCol =
        room.exitTiles.reduce((sum, t) => sum + t.col + 0.5, 0) / room.exitTiles.length;
      const avgRow =
        room.exitTiles.reduce((sum, t) => sum + t.row + 0.5, 0) / room.exitTiles.length;
      ctx.save();
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#FEF3C7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SALIDA [Esc]', avgCol * ts, avgRow * ts + 1);
      ctx.restore();
    }

    // 2. Stations & inspectable furniture props (supports multi-tile width/height)
    for (const station of room.stations) {
      const sx = station.col * ts;
      const sy = station.row * ts;
      const sw = (station.width ?? 1) * ts;
      const sh = (station.height ?? 1) * ts;
      const isHighlighted = nearbyStation?.id === station.id;

      ctx.save();
      if (station.propVisual === 'lamp') {
        const glow = ctx.createRadialGradient(
          sx + sw / 2,
          sy + sh * 0.42,
          4,
          sx + sw / 2,
          sy + sh * 0.42,
          ts * 1.65,
        );
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sx - ts, sy - ts * 0.6, sw + ts * 2, sh + ts * 1.5);
      }

      if (
        (station.action === 'inspect_prop' ||
          station.action === 'sleep' ||
          station.action === 'open_map' ||
          station.action === 'locked_door') &&
        station.propVisual
      ) {
        if (station.propVisual !== 'wall_map' && station.propVisual !== 'locked_door') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
          ctx.fillRect(sx + 6, sy + sh - 9, sw - 12, 6);
        }
        this.drawPropVisual(ctx, station.propVisual, sx, sy, sw, sh, elapsedSec);

        if (isHighlighted) {
          ctx.strokeStyle = station.action === 'open_map' ? '#60A5FA' : '#10B981';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(sx + 3, sy + 3, sw - 6, sh - 6);
        }
      } else if (station.spriteId === 'char_carlitos' || station.spriteId === 'char_pollito') {
        ctx.fillStyle = isHighlighted ? 'rgba(16, 185, 129, 0.28)' : 'rgba(15, 23, 42, 0.3)';
        ctx.beginPath();
        ctx.ellipse(sx + sw / 2, sy + sh - 10, 16, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        if (isHighlighted) {
          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(sx + sw / 2, sy + sh - 10, 20, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        sprites.drawSprite(ctx, station.spriteId, sx + (sw - 48) / 2, sy + (sh - 48) / 2 - 4, 48, 48, {
          frame: Math.floor(elapsedSec * 2) % 2,
        });
      } else {
        this.drawStationFurniture(ctx, station, sx, sy, sw, sh, isHighlighted, sprites, elapsedSec);
      }

      // Label capsule centered on furniture footprint
      const cx = sx + sw / 2;
      ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelW = Math.ceil(ctx.measureText(station.label).width) + 8;
      const labelX = Math.round(cx - labelW / 2);
      const labelY = sy + sh + 1;
      ctx.fillStyle = 'rgba(12, 16, 26, 0.88)';
      ctx.fillRect(labelX, labelY, labelW, 13);
      ctx.fillStyle = isHighlighted ? '#6EE7B7' : '#F8FAFC';
      ctx.fillText(station.label, cx, labelY + 7);
      ctx.restore();
    }

    // 3. Player (múltiplo entero 48 = 3x de 16x16)
    const px = interior.playerX * ts;
    const py = interior.playerY * ts;
    const playerSize = 48;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.beginPath();
    ctx.ellipse(px, py + 14, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    sprites.drawSprite(
      ctx,
      'char_player',
      px - playerSize / 2,
      py - playerSize * 0.62,
      playerSize,
      playerSize,
      {
        frame: interior.isMoving ? Math.floor(interior.walkPhase) : 0,
        flipX: interior.facing === 'left',
      },
    );

    // 4. Floating [E] interaction prompt
    if (nearbyStation) {
      const nsw = nearbyStation.width ?? 1;
      const ix = (nearbyStation.col + nsw / 2) * ts;
      const iy = nearbyStation.row * ts - 10 + Math.sin(elapsedSec * 4) * 2;
      this.drawInteractionPrompt(ctx, ix, Math.max(28, iy), nearbyStation.label);
    }

    ctx.restore();
  }

  private drawFloorTile(
    ctx: CanvasRenderingContext2D,
    theme: RoomTheme,
    col: number,
    row: number,
    x: number,
    y: number,
    ts: number,
  ): void {
    const hash = (col * 31 + row * 17) % 5;

    if (theme.floorMode === 'checker') {
      ctx.fillStyle = (col + row) % 2 === 0 ? theme.floorBase : theme.floorAlt;
      ctx.fillRect(x, y, ts, ts);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(x + 1, y + 1, ts - 2, 2);
      ctx.strokeStyle = theme.floorSeam;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, ts, ts);
      return;
    }

    if (theme.floorMode === 'wood_warm' || theme.floorMode === 'wood_dark') {
      ctx.fillStyle = (row + (col % 2)) % 2 === 0 ? theme.floorBase : theme.floorAlt;
      ctx.fillRect(x, y, ts, ts);
      // Tablones horizontales escalonados
      ctx.fillStyle = theme.floorSeam;
      ctx.fillRect(x, y + 14, ts, 1);
      ctx.fillRect(x, y + 28, ts, 1);
      ctx.fillRect(x, y + 42, ts, 1);
      ctx.fillRect(x + ((col + row) % 2 === 0 ? 18 : 34), y, 1, 14);
      ctx.fillRect(x + ((col + row) % 2 === 0 ? 40 : 12), y + 14, 1, 14);
      ctx.fillRect(x + ((col + row) % 2 === 0 ? 22 : 38), y + 28, 1, 14);
      // Brillo sutil de veta
      ctx.fillStyle =
        theme.floorMode === 'wood_warm'
          ? 'rgba(255, 240, 210, 0.14)'
          : 'rgba(148, 163, 184, 0.08)';
      ctx.fillRect(x + 4 + hash * 4, y + 4, 18, 2);
      ctx.fillRect(x + 20, y + 33, 16, 2);
      return;
    }

    // Workshop concrete/stone tiles
    ctx.fillStyle = (col + row) % 2 === 0 ? theme.floorBase : theme.floorAlt;
    ctx.fillRect(x, y, ts, ts);
    ctx.strokeStyle = theme.floorSeam;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, ts, ts);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x + 4, y + 4, ts - 8, 2);
    if (hash === 2) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.07)';
      ctx.fillRect(x + 14, y + 26, 6, 4);
    }
  }

  private drawWallTile(
    ctx: CanvasRenderingContext2D,
    theme: RoomTheme,
    col: number,
    row: number,
    cols: number,
    rows: number,
    x: number,
    y: number,
    ts: number,
  ): void {
    ctx.fillStyle = row === 0 ? theme.wallMain : theme.wallTrim;
    ctx.fillRect(x, y, ts, ts);

    if (row === 0) {
      // Moldura superior
      ctx.fillStyle = theme.wallTop;
      ctx.fillRect(x, y, ts, 10);
      // Panelado vertical sutil
      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(x + 14, y + 10, 2, ts - 22);
      ctx.fillRect(x + 40, y + 10, 2, ts - 22);
      // Zócalo inferior + sombra proyectada sobre el suelo
      ctx.fillStyle = theme.wallTrim;
      ctx.fillRect(x, y + ts - 11, ts, 11);
      ctx.fillStyle = theme.wallAccent;
      ctx.fillRect(x, y + ts - 12, ts, 2);
      ctx.fillStyle = 'rgba(38, 28, 26, 0.2)';
      ctx.fillRect(x, y + ts, ts, 5);
    } else if (col === 0 || col === cols - 1) {
      ctx.fillStyle = theme.wallTop;
      ctx.fillRect(col === 0 ? x + ts - 8 : x, y, 8, ts);
    } else if (row === rows - 1) {
      ctx.fillStyle = theme.wallTop;
      ctx.fillRect(x, y, ts, 6);
    }
  }

  private drawWindowAndBeam(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    night: boolean,
    accent: string,
  ): void {
    // Marco de ventana
    ctx.fillStyle = '#3E2723';
    ctx.fillRect(x + 8, y + 10, ts - 16, 30);
    // Cristal (cielo dorado de día / azul noche estrellado)
    ctx.fillStyle = night ? '#1E293B' : '#BAE6FD';
    ctx.fillRect(x + 11, y + 13, ts - 22, 24);
    if (night) {
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(x + 18, y + 18, 2, 2);
      ctx.fillRect(x + 34, y + 22, 2, 2);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.fillRect(x + 12, y + 14, 10, 22);
    }
    // Cruz de madera
    ctx.fillStyle = '#5D4037';
    ctx.fillRect(x + ts / 2 - 1, y + 12, 2, 26);
    ctx.fillRect(x + 10, y + 24, ts - 20, 2);
    // Cortinas sutiles a los lados
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(x + 6, y + 9, 6, 32);
    ctx.fillRect(x + ts - 12, y + 9, 6, 32);
    ctx.globalAlpha = 1;

    // Haz de luz suave proyectado en el suelo
    ctx.save();
    ctx.fillStyle = night ? 'rgba(147, 197, 253, 0.08)' : 'rgba(254, 243, 199, 0.16)';
    ctx.beginPath();
    ctx.moveTo(x + 10, y + ts);
    ctx.lineTo(x + ts - 10, y + ts);
    ctx.lineTo(x + ts + 14, y + ts * 2.5);
    ctx.lineTo(x - 10, y + ts * 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawRug(
    ctx: CanvasRenderingContext2D,
    rug: NonNullable<RoomTheme['rug']>,
    ts: number,
  ): void {
    const x = Math.round(rug.col * ts);
    const y = Math.round(rug.row * ts);
    const w = Math.round(rug.w * ts);
    const h = Math.round(rug.h * ts);

    ctx.fillStyle = rug.fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rug.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    ctx.strokeStyle = rug.inner;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
    // Flecos de alfombra a los lados
    ctx.fillStyle = rug.border;
    for (let fy = y + 6; fy < y + h - 4; fy += 10) {
      ctx.fillRect(x - 3, fy, 3, 4);
      ctx.fillRect(x + w, fy, 3, 4);
    }
  }

  private drawWelcomeMat(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    accent: string,
  ): void {
    ctx.fillStyle = '#5C3A21';
    ctx.fillRect(x + 2, y + 8, ts - 4, ts - 14);
    ctx.fillStyle = '#8C5A32';
    ctx.fillRect(x + 6, y + 12, ts - 12, ts - 22);
    ctx.fillStyle = accent;
    ctx.fillRect(x + 6, y + 12, ts - 12, 3);
    ctx.fillRect(x + 6, y + ts - 13, ts - 12, 3);
  }

  private drawStationFurniture(
    ctx: CanvasRenderingContext2D,
    station: InteriorStation,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    isHighlighted: boolean,
    sprites: SpriteRegistry,
    elapsedSec: number,
  ): void {
    const ux = sw / 16;
    const uy = sh / 16;
    const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(sx + gx * ux),
        Math.round(sy + gy * uy),
        Math.max(1, Math.round(gw * ux)),
        Math.max(1, Math.round(gh * uy)),
      );
    };

    // Sombra suave bajo mueble/equipo
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(sx + 6, sy + sh - 9, sw - 12, 6);

    if (station.id === 'desk') {
      // Escritorio amplio de madera con laptop/app y lámpara cálida
      const glow = ctx.createRadialGradient(sx + sw * 0.22, sy + 14, 2, sx + sw * 0.22, sy + 14, 42);
      glow.addColorStop(0, 'rgba(253, 224, 71, 0.36)');
      glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 12, sy - 12, sw + 24, sh + 24);

      px(0.5, 5, 15, 6, '#8B5A2B');
      px(0.5, 5, 15, 1.5, '#C18B54');
      px(1.5, 11, 1.8, 4, '#5C3A21');
      px(12.7, 11, 1.8, 4, '#5C3A21');
      // Laptop / App
      px(6.5, 2.5, 5.5, 4.5, '#1E293B');
      px(7.1, 3.1, 4.3, 3.2, Math.sin(elapsedSec * 2.5) > 0 ? '#A855F7' : '#38BDF8');
      px(6.5, 7, 5.5, 1.2, '#475569');
      // Cuaderno
      px(12.5, 6, 2.3, 3, '#FEF3C7');
      // Lámpara de escritorio
      px(2.1, 4, 1.4, 2.5, '#92400E');
      px(1.3, 2, 3, 2.2, '#FDE047');
    } else if (station.id === 'carlitos_pc') {
      const glow = ctx.createRadialGradient(sx + sw / 2, sy + 18, 4, sx + sw / 2, sy + 18, 44);
      glow.addColorStop(0, 'rgba(192, 132, 252, 0.35)');
      glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 16, sy - 14, sw + 32, sh + 30);

      px(1, 6, 14, 4, '#1E293B');
      px(2, 10, 2, 5, '#0F172A');
      px(12, 10, 2, 5, '#0F172A');
      px(2, 2, 5, 4, '#0F172A');
      px(3, 3, 3, 2, Math.sin(elapsedSec * 3) > 0 ? '#C084FC' : '#22D3EE');
      px(9, 2, 5, 4, '#0F172A');
      px(10, 3, 3, 2, '#22D3EE');
      px(5, 7, 6, 2, '#334155');
      px(6, 7, 4, 1, '#A855F7');
    } else if (station.id === 'post_counter') {
      px(1, 5, 14, 6, '#1E3A5F');
      px(1, 4, 14, 2, '#B45309');
      px(2, 11, 12, 4, '#152A45');
      px(6, 7, 4, 3, '#F59E0B');
      px(7, 8, 2, 1, '#FEF3C7');
      px(11, 3, 3, 2, '#F8FAFC');
    } else {
      ctx.fillStyle = isHighlighted ? '#FFFFFF' : '#F1F5F9';
      ctx.strokeStyle = isHighlighted ? '#10B981' : station.accentColor;
      ctx.lineWidth = isHighlighted ? 3 : 2;
      ctx.fillRect(sx + 5, sy + 5, sw - 10, sh - 10);
      ctx.strokeRect(sx + 5, sy + 5, sw - 10, sh - 10);
      ctx.fillStyle = station.accentColor;
      ctx.fillRect(sx + 5, sy + 5, sw - 10, 9);
      if (station.spriteId) {
        sprites.drawSprite(ctx, station.spriteId, sx + 12, sy + 15, sw - 24, sh - 24);
      } else {
        px(4, 6, 8, 6, '#1E293B');
        px(5, 7, 6, 4, station.accentColor);
      }
    }

    if (isHighlighted) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(sx + 3, sy + 3, sw - 6, sh - 6);
    }
  }

  private drawHouseTile(
    ctx: CanvasRenderingContext2D,
    tile: HouseTileKind,
    col: number,
    row: number,
    x: number,
    y: number,
    ts: number,
    houseMap: ReadonlyArray<ReadonlyArray<HouseTileKind>>,
  ): void {
    const hash = (col * 29 + row * 13) % 5;

    switch (tile) {
      case 'bedroom_floor':
        ctx.fillStyle = (row + (col % 2)) % 2 === 0 ? '#C9A27E' : '#BE9671';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#926A48';
        ctx.fillRect(x, y + 14, ts, 1);
        ctx.fillRect(x, y + 28, ts, 1);
        ctx.fillRect(x, y + 42, ts, 1);
        ctx.fillStyle = 'rgba(255, 240, 215, 0.14)';
        ctx.fillRect(x + 4 + hash * 4, y + 5, 16, 2);
        break;

      case 'living_floor':
        ctx.fillStyle = (row + (col % 2)) % 2 === 0 ? '#D8B48B' : '#CCA57B';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#9C734B';
        ctx.fillRect(x, y + 14, ts, 1);
        ctx.fillRect(x, y + 28, ts, 1);
        ctx.fillRect(x, y + 42, ts, 1);
        ctx.fillRect(x + ((col + row) % 2 === 0 ? 18 : 34), y, 1, 14);
        ctx.fillRect(x + ((col + row) % 2 === 0 ? 38 : 12), y + 28, 1, 14);
        break;

      case 'kitchen_floor':
        ctx.fillStyle = (col + row) % 2 === 0 ? '#EFE5D5' : '#D4B499';
        ctx.fillRect(x, y, ts, ts);
        ctx.strokeStyle = 'rgba(120, 80, 50, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, ts, ts);
        break;

      case 'locked_floor':
        ctx.fillStyle = '#6B584A';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#534337';
        ctx.fillRect(x, y + 18, ts, 2);
        ctx.fillRect(x, y + 36, ts, 2);
        break;

      case 'locked_door':
        ctx.fillStyle = '#5E422F';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#4A2511';
        ctx.fillRect(x + 6, y + 4, ts - 12, ts - 6);
        ctx.fillStyle = '#78350F';
        ctx.fillRect(x + 10, y + 8, ts - 20, ts - 14);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(x + ts - 16, y + ts / 2, 5, 5);
        break;

      case 'exit':
        ctx.fillStyle = '#D8B48B';
        ctx.fillRect(x, y, ts, ts);
        this.drawWelcomeMat(ctx, x, y, ts, '#F59E0B');
        break;

      case 'wall': {
        const belowWalkable =
          row + 1 < houseMap.length && houseMap[row + 1][col] !== 'wall';
        ctx.fillStyle = belowWalkable ? '#7C5840' : '#4E3626';
        ctx.fillRect(x, y, ts, ts);
        if (belowWalkable) {
          ctx.fillStyle = '#5A3E2C';
          ctx.fillRect(x, y, ts, 10);
          ctx.fillStyle = '#3B2619';
          ctx.fillRect(x, y + ts - 10, ts, 10);
          ctx.fillStyle = '#D4A373';
          ctx.fillRect(x, y + ts - 12, ts, 2);
        } else {
          ctx.fillStyle = '#3A261A';
          ctx.fillRect(x, y + ts - 6, ts, 6);
        }
        break;
      }
    }
  }

  private drawFarmTile(
    ctx: CanvasRenderingContext2D,
    tile: FarmTileKind,
    col: number,
    row: number,
    x: number,
    y: number,
    ts: number,
    tileMap: ReadonlyArray<ReadonlyArray<FarmTileKind>>,
  ): void {
    const hash = (col * 37 + row * 17) % 7;

    switch (tile) {
      case 'grass': {
        ctx.fillStyle = '#73A15D';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#58824B';
        ctx.fillRect(x + 8 + hash * 4, y + 12, 4, 2);
        ctx.fillRect(x + 30 - hash * 2, y + 38, 4, 2);
        ctx.fillStyle = '#8CB96E';
        ctx.fillRect(x + 14, y + 26 + (hash % 3) * 3, 4, 2);
        if (hash === 0) {
          ctx.fillStyle = '#AED082';
          ctx.fillRect(x + 26, y + 14, 3, 2);
        }
        break;
      }

      case 'dirt_path': {
        ctx.fillStyle = '#CCBA9C';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#B5A184';
        ctx.fillRect(x + 6 + hash * 4, y + 12, 7, 4);
        ctx.fillRect(x + 32 - hash * 3, y + 38, 6, 4);
        ctx.fillStyle = '#DED0B6';
        ctx.fillRect(x + 20, y + 22 + (hash % 4) * 3, 5, 3);
        break;
      }

      case 'barn_floor': {
        ctx.fillStyle = '#A47148';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#8B5A36';
        for (let py = 0; py < ts; py += 14) {
          ctx.fillRect(x, y + py, ts, 2);
        }
        ctx.fillStyle = '#B8865B';
        ctx.fillRect(x + 6, y + 4, 18, 2);
        ctx.fillRect(x + 28, y + 32, 20, 2);
        ctx.fillStyle = '#6E4528';
        ctx.fillRect(x + ((col + row) % 2 === 0 ? 28 : 14), y, 2, 14);
        ctx.fillRect(x + ((col + row) % 2 === 0 ? 12 : 36), y + 28, 2, 14);
        break;
      }

      case 'barn_wall': {
        ctx.fillStyle = '#7B2B1D';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#C85233';
        ctx.fillRect(x, y + 4, ts, ts - 14);
        ctx.fillStyle = '#4B2B1C';
        ctx.fillRect(x, y + ts - 10, ts, 10);
        ctx.fillStyle = '#8F5834';
        ctx.fillRect(x + 2, y + 10, ts - 4, 3);
        ctx.fillRect(x + 2, y + 24, ts - 4, 3);
        break;
      }

      case 'fence': {
        ctx.fillStyle = '#7BAE57';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#6A9C48';
        ctx.fillRect(x + 10, y + 36, 5, 3);
        const hasLeft = tileMap[row]?.[col - 1] === 'fence';
        const hasRight = tileMap[row]?.[col + 1] === 'fence';
        const hasUp = tileMap[row - 1]?.[col] === 'fence';
        const hasDown = tileMap[row + 1]?.[col] === 'fence';

        ctx.fillStyle = '#92400E';
        const railLeft = hasLeft ? x : x + 16;
        const railRight = hasRight ? x + ts : x + ts - 16;
        ctx.fillRect(railLeft, y + 18, railRight - railLeft, 6);
        ctx.fillRect(railLeft, y + 32, railRight - railLeft, 6);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(railLeft, y + 19, railRight - railLeft, 2);
        ctx.fillRect(railLeft, y + 33, railRight - railLeft, 2);

        if (hasUp) {
          ctx.fillStyle = '#78350F';
          ctx.fillRect(x + 23, y, 10, 26);
        }
        if (hasDown) {
          ctx.fillStyle = '#78350F';
          ctx.fillRect(x + 23, y + 24, 10, ts - 24);
        }

        ctx.fillStyle = '#57321A';
        ctx.fillRect(x + 21, y + 10, 14, ts - 16);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(x + 23, y + 10, 10, 5);
        break;
      }

      case 'corral_mud': {
        ctx.fillStyle = '#7A5438';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#5C3D26';
        ctx.fillRect(x + 8 + hash * 3, y + 10, 12, 8);
        ctx.fillRect(x + 28, y + 32, 14, 9);
        ctx.fillStyle = '#D97706';
        ctx.fillRect(x + 12, y + 36, 7, 2);
        ctx.fillRect(x + 34, y + 16, 6, 2);
        break;
      }

      case 'shade_cloth': {
        ctx.fillStyle = '#4A3728';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
        ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 1;
        for (let i = 8; i < ts; i += 8) {
          ctx.beginPath();
          ctx.moveTo(x + i, y + 2);
          ctx.lineTo(x + i, y + ts - 2);
          ctx.moveTo(x + 2, y + i);
          ctx.lineTo(x + ts - 2, y + i);
          ctx.stroke();
        }
        ctx.fillStyle = '#64748B';
        ctx.fillRect(x + 2, y + 2, 4, 4);
        ctx.fillRect(x + ts - 6, y + 2, 4, 4);
        break;
      }

      case 'water_well': {
        ctx.fillStyle = '#7BAE57';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(x + 6, y + 6, ts - 12, ts - 12);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(x + 10, y + 10, ts - 20, ts - 20);
        break;
      }

      case 'exit': {
        ctx.fillStyle = '#C79E74';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#92400E';
        ctx.fillRect(x + 4, y + 8, ts - 8, ts - 14);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(x + 8, y + 12, ts - 16, ts - 22);
        break;
      }
    }
  }

  private drawPropVisual(
    ctx: CanvasRenderingContext2D,
    visual: InteriorPropVisual,
    x: number,
    y: number,
    sw: number,
    sh: number,
    elapsedSec: number,
  ): void {
    const ux = sw / 16;
    const uy = sh / 16;
    const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x + gx * ux),
        Math.round(y + gy * uy),
        Math.max(1, Math.round(gw * ux)),
        Math.max(1, Math.round(gh * uy)),
      );
    };

    switch (visual) {
      case 'bed':
        px(2, 2, 12, 12, '#78350F');
        px(2, 2, 12, 2, '#4A2511');
        px(3, 4, 10, 9, '#F8FAFC');
        px(4, 4, 8, 3, '#E2E8F0');
        px(3, 7, 10, 6, '#B91C1C');
        px(3, 7, 10, 1, '#FDE68A');
        px(3, 10, 10, 1, '#991B1B');
        break;

      case 'fridge':
        px(4, 1, 8, 13, '#CBD5E1');
        px(4, 1, 7, 12, '#F1F5F9');
        px(4, 5, 8, 1, '#94A3B8');
        px(10, 2, 1, 2, '#475569');
        px(10, 7, 1, 3, '#475569');
        px(6, 3, 1, 1, '#EF4444');
        px(7, 8, 1, 1, '#10B981');
        break;

      case 'poster':
        px(2, 2, 12, 11, '#78350F');
        px(3, 3, 10, 9, '#FEF3C7');
        px(4, 5, 8, 1, '#CBD5E1');
        px(5, 7, 6, 1, '#CBD5E1');
        px(5, 5, 2, 2, '#7C3AED');
        px(9, 7, 2, 2, '#EF4444');
        px(6, 6, 3, 1, '#DC2626');
        break;

      case 'server': {
        const blink = Math.floor(elapsedSec * 3) % 2 === 0;
        px(3, 1, 10, 13, '#1E293B');
        px(4, 2, 8, 3, '#334155');
        px(4, 6, 8, 3, '#334155');
        px(4, 10, 8, 3, '#334155');
        px(5, 3, 1, 1, blink ? '#00FF66' : '#065F46');
        px(7, 3, 1, 1, '#22D3EE');
        px(5, 7, 1, 1, '#00FF66');
        px(9, 7, 2, 1, blink ? '#F59E0B' : '#78350F');
        px(5, 11, 1, 1, blink ? '#22D3EE' : '#0E7490');
        px(7, 11, 1, 1, '#00FF66');
        break;
      }

      case 'coffee': {
        const steam = Math.sin(elapsedSec * 3) > 0 ? 0 : 1;
        px(3, 8, 10, 6, '#78350F');
        px(4, 3, 8, 6, '#334155');
        px(5, 4, 6, 4, '#1E293B');
        px(6, 5, 4, 3, '#451A03');
        px(6, 5, 2, 1, '#92400E');
        px(7, 1 + steam, 1, 1, 'rgba(241, 245, 249, 0.85)');
        px(9, 2 - steam, 1, 1, 'rgba(226, 232, 240, 0.75)');
        break;
      }

      case 'locker':
        px(4, 1, 8, 13, '#475569');
        px(5, 2, 6, 11, '#64748B');
        px(6, 3, 4, 1, '#1E293B');
        px(6, 5, 4, 1, '#1E293B');
        px(9, 8, 1, 2, '#CBD5E1');
        px(6, 11, 4, 1, '#334155');
        break;

      case 'board':
        px(2, 2, 12, 11, '#78350F');
        px(3, 3, 10, 9, '#D97706');
        px(4, 4, 3, 3, '#F8FAFC');
        px(9, 4, 3, 3, '#FEF08A');
        px(6, 8, 4, 3, '#F8FAFC');
        px(6, 5, 4, 1, '#DC2626');
        px(8, 6, 1, 3, '#DC2626');
        break;

      case 'crate':
        px(2, 3, 12, 11, '#B45309');
        px(3, 4, 10, 9, '#D97706');
        px(2, 3, 12, 1, '#78350F');
        px(2, 13, 12, 1, '#78350F');
        px(2, 3, 1, 11, '#78350F');
        px(13, 3, 1, 11, '#78350F');
        px(3, 8, 10, 1, '#78350F');
        px(5, 5, 5, 2, '#FEF3C7');
        break;

      case 'bucket':
        px(5, 3, 6, 1, '#94A3B8');
        px(4, 4, 8, 2, '#64748B');
        px(5, 4, 6, 2, '#4D7C0F');
        px(6, 4, 3, 1, '#65A30D');
        px(4, 6, 8, 7, '#475569');
        px(5, 6, 6, 6, '#64748B');
        px(5, 12, 6, 1, '#334155');
        break;

      case 'scale':
        px(3, 7, 10, 6, '#475569');
        px(4, 4, 8, 3, '#CBD5E1');
        px(5, 4, 6, 1, '#E2E8F0');
        px(5, 9, 6, 3, '#064E3B');
        px(6, 10, 4, 1, '#10B981');
        break;

      case 'cow':
        px(11, 9, 4, 5, '#D97706');
        px(12, 8, 2, 4, '#F59E0B');
        px(2, 6, 9, 6, '#F8FAFC');
        px(4, 7, 3, 3, '#1E293B');
        px(8, 8, 2, 3, '#334155');
        px(1, 4, 4, 4, '#F8FAFC');
        px(1, 3, 1, 1, '#FDE68A');
        px(4, 3, 1, 1, '#FDE68A');
        px(1, 7, 4, 2, '#FDA4AF');
        px(2, 5, 1, 1, '#0F172A');
        px(3, 12, 2, 3, '#E2E8F0');
        px(8, 12, 2, 3, '#E2E8F0');
        px(11, 7, 1, 3, '#475569');
        break;

      case 'well':
        px(3, 8, 10, 6, '#64748B');
        px(4, 7, 8, 2, '#94A3B8');
        px(5, 8, 6, 2, '#0284C7');
        px(6, 8, 3, 1, '#38BDF8');
        px(4, 3, 1, 5, '#78350F');
        px(11, 3, 1, 5, '#78350F');
        px(2, 2, 12, 2, '#92400E');
        px(4, 1, 8, 1, '#B45309');
        px(7, 4, 1, 3, '#CBD5E1');
        px(6, 6, 3, 2, '#A16207');
        break;

      case 'compost':
        px(2, 5, 12, 9, '#78350F');
        px(3, 6, 10, 7, '#57321A');
        px(2, 8, 12, 1, '#92400E');
        px(2, 11, 12, 1, '#92400E');
        px(3, 4, 10, 3, '#3F2E21');
        px(4, 3, 4, 2, '#4D7C0F');
        px(9, 4, 3, 1, '#65A30D');
        px(6, 5, 2, 1, '#D97706');
        break;

      case 'mushroom_bed':
        px(1, 5, 14, 9, '#78350F');
        px(2, 6, 12, 7, '#3F2E21');
        px(3, 7, 2, 2, '#F8FAFC');
        px(7, 7, 2, 2, '#FDE68A');
        px(11, 7, 2, 2, '#F8FAFC');
        px(4, 10, 2, 2, '#CA8A04');
        px(8, 10, 2, 2, '#F8FAFC');
        px(11, 10, 2, 2, '#FDE68A');
        break;

      case 'table':
        px(2, 5, 12, 4, '#B45309');
        px(2, 5, 12, 1, '#D97706');
        px(3, 9, 2, 5, '#78350F');
        px(11, 9, 2, 5, '#78350F');
        px(4, 3, 4, 3, '#F59E0B');
        px(9, 4, 2, 2, '#F8FAFC');
        px(11, 4, 2, 2, '#CA8A04');
        break;

      case 'plant':
        // Maceta terracota + hojas frondosas
        px(5, 10, 6, 4, '#B45309');
        px(4, 9, 8, 2, '#D97706');
        px(6, 6, 4, 3, '#15803D');
        px(3, 5, 4, 3, '#16A34A');
        px(9, 4, 4, 3, '#22C55E');
        px(6, 3, 4, 3, '#4ADE80');
        px(5, 6, 2, 2, '#166534');
        break;

      case 'bookshelf':
        // Mueble de madera + libros coloridos
        px(2, 1, 12, 13, '#5C3A21');
        px(3, 2, 10, 3, '#3E2723');
        px(3, 6, 10, 3, '#3E2723');
        px(3, 10, 10, 3, '#3E2723');
        px(4, 2, 2, 3, '#DC2626');
        px(6, 2, 2, 3, '#2563EB');
        px(9, 2, 3, 3, '#F59E0B');
        px(4, 6, 3, 3, '#7C3AED');
        px(8, 6, 2, 3, '#10B981');
        px(10, 6, 2, 3, '#E11D48');
        px(5, 10, 2, 3, '#38BDF8');
        px(8, 10, 3, 3, '#FDE047');
        break;

      case 'sofa':
        // Sofá acolchado con cojines
        px(1, 5, 14, 8, '#7C2D12');
        px(2, 4, 12, 4, '#B45309');
        px(2, 8, 12, 4, '#D97706');
        px(1, 6, 2, 7, '#5C220D');
        px(13, 6, 2, 7, '#5C220D');
        px(4, 7, 3, 2, '#FDE68A');
        px(9, 7, 3, 2, '#FDE68A');
        break;

      case 'lamp':
        // Lámpara de pie cálida
        px(6, 13, 4, 2, '#475569');
        px(7, 6, 2, 7, '#94A3B8');
        px(4, 2, 8, 4, '#FDE68A');
        px(5, 1, 6, 1, '#F59E0B');
        px(5, 5, 6, 1, '#FBBF24');
        break;

      case 'wall_map':
        // Gran mapa del valle colgado en la pared (2×1)
        px(0.5, 1, 15, 13, '#4A2511');
        px(1.2, 2.2, 13.6, 10.6, '#FEF3C7');
        // Zonas de biomas
        px(1.6, 2.6, 3.8, 9.8, '#4D7C0F'); // Bosque
        px(5.4, 2.6, 4.4, 9.8, '#86EFAC'); // Pradera
        px(9.8, 2.6, 2.6, 5.2, '#FDE68A'); // Desierto
        px(9.8, 7.8, 2.6, 4.6, '#0F766E'); // Pantano
        px(12.4, 2.6, 2.0, 9.8, '#64748B'); // Montaña
        // Río azul y ruta roja punteada
        px(4.8, 2.6, 0.7, 9.8, '#38BDF8');
        px(3.2, 7, 1.8, 0.9, '#DC2626');
        px(5.8, 7, 2.2, 0.9, '#DC2626');
        px(8.4, 6.2, 2.0, 0.9, '#DC2626');
        // Chinchetas
        px(2.8, 6.6, 1.1, 1.6, '#EF4444');
        px(7.4, 6.6, 1.1, 1.6, '#2563EB');
        px(11.0, 5.8, 1.1, 1.6, '#F59E0B');
        break;

      case 'dining_table':
        // Mesa familiar amplia (2×1)
        px(1, 3, 14, 9, '#8B5A2B');
        px(1, 3, 14, 1.5, '#C18B54');
        px(2, 12, 1.6, 3, '#5C3A21');
        px(12.4, 12, 1.6, 3, '#5C3A21');
        // Camino de mesa y platos
        px(2, 6, 12, 3, '#B91C1C');
        px(3.5, 4.5, 2.2, 2.6, '#F8FAFC');
        px(10.3, 4.5, 2.2, 2.6, '#F8FAFC');
        px(7.2, 6.2, 1.6, 2.6, '#FDE047');
        break;

      case 'kitchen_counter':
        // Mesón de cocina (2×1) con cafetera y tabla
        px(0.5, 4, 15, 11, '#57534E');
        px(0.5, 3, 15, 3.5, '#E7E5E4');
        px(0.5, 6.5, 15, 1, '#A8A29E');
        // Cafetera + vapor
        px(2.5, 1.2, 2.5, 3, '#1E293B');
        px(3.1, 0.2, 0.6, 1, 'rgba(241, 245, 249, 0.85)');
        // Tabla de picar
        px(7, 3.6, 4.5, 2.2, '#D97706');
        // Tarros
        px(12.5, 2, 1.5, 2.5, '#10B981');
        px(14.1, 2.4, 1.1, 2.1, '#F59E0B');
        break;

      case 'locked_door':
        // Puerta cerrada con candado dorado
        px(2, 1, 12, 14, '#3E2723');
        px(3.2, 2.2, 9.6, 12.2, '#5D4037');
        px(4.5, 3.5, 7, 4, '#4E342E');
        px(4.5, 8.5, 7, 4, '#4E342E');
        px(10.2, 7.5, 1.8, 2.2, '#F59E0B');
        px(10.6, 6.5, 1, 1, '#FEF08A');
        break;
    }
  }

  private drawInteractionPrompt(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    label: string,
  ): void {
    ctx.save();
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    const textW = Math.ceil(ctx.measureText(label).width);
    const keyW = 20;
    const gap = 7;
    const padX = 8;
    const totalW = padX * 2 + keyW + gap + textW;
    const h = 24;
    const x = Math.round(cx - totalW / 2);
    const y = Math.round(cy - h);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fillRect(x, y, totalW, h);

    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, totalW, h);

    ctx.fillStyle = '#10B981';
    ctx.fillRect(x + padX, y + 4, keyW, h - 8);

    ctx.fillStyle = '#052E16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', x + padX + keyW / 2, y + h / 2 + 0.5);

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + padX + keyW + gap, y + h / 2 + 0.5);
    ctx.restore();
  }
}
