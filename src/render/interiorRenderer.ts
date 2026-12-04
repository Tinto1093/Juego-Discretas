import {
  INTERIOR_COLS,
  INTERIOR_ROWS,
  INTERIOR_TILE_SIZE,
} from '../simulation/constants';
import {
  INTERIOR_EXIT_TILES,
  getInteriorRoomDef,
  getNearbyInteriorStation,
  isInteriorTileWalkable,
} from '../simulation/interiors';
import type { GameState } from '../simulation/state';
import type { SpriteRegistry } from './spriteRegistry';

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

    const ts = INTERIOR_TILE_SIZE;
    const roomW = INTERIOR_COLS * ts;
    const roomH = INTERIOR_ROWS * ts;
    const offsetX = Math.round((viewW - roomW) / 2);
    const offsetY = Math.round((viewH - roomH) / 2) + 12;

    const room = getInteriorRoomDef(interior.kind, state);
    const nearbyStation = getNearbyInteriorStation(state);

    ctx.save();
    ctx.scale(dpr, dpr);

    // Cozy dark slate backdrop
    ctx.fillStyle = '#182028';
    ctx.fillRect(0, 0, viewW, viewH);

    // Room header title above frame
    ctx.textAlign = 'center';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(room.title, viewW / 2, Math.max(76, offsetY - 28));

    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(room.subtitle, viewW / 2, Math.max(94, offsetY - 10));

    ctx.translate(offsetX, offsetY);

    // Outer shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    drawRoundedRectPath(ctx, -8, -8, roomW + 16, roomH + 16, 12);
    ctx.fill();

    // 1. Tiles (walls, floor, exit mat)
    for (let row = 0; row < INTERIOR_ROWS; row++) {
      for (let col = 0; col < INTERIOR_COLS; col++) {
        const x = col * ts;
        const y = row * ts;
        const isExit = INTERIOR_EXIT_TILES.some((t) => t.col === col && t.row === row);

        if (isExit) {
          ctx.fillStyle = room.floorColor;
          ctx.fillRect(x, y, ts, ts);
          ctx.fillStyle = '#B45309';
          ctx.fillRect(x + 4, y + 8, ts - 8, ts - 14);
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(x + 8, y + 12, ts - 16, ts - 22);
        } else if (isInteriorTileWalkable(col, row)) {
          ctx.fillStyle = room.floorColor;
          ctx.fillRect(x, y, ts, ts);
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, ts, ts);
        } else {
          ctx.fillStyle = room.wallColor;
          ctx.fillRect(x, y, ts, ts);
          // Wall trim at bottom of top wall
          if (row === 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
            ctx.fillRect(x, y + ts - 8, ts, 8);
          }
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, ts, ts);
        }
      }
    }

    // Exit label across the two exit tiles (4..5, 6)
    ctx.save();
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FEF3C7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SALIDA [Esc]', 5 * ts, 6 * ts + ts / 2 + 1);
    ctx.restore();

    // 2. Stations
    for (const station of room.stations) {
      const sx = station.col * ts;
      const sy = station.row * ts;
      const isHighlighted = nearbyStation?.id === station.id;

      // Station base card/bench
      ctx.save();
      ctx.fillStyle = isHighlighted ? '#FFFFFF' : '#F8FAFC';
      ctx.strokeStyle = isHighlighted ? '#10B981' : station.accentColor;
      ctx.lineWidth = isHighlighted ? 3 : 2;
      ctx.beginPath();
      drawRoundedRectPath(ctx, sx + 5, sy + 5, ts - 10, ts - 10, 8);
      ctx.fill();
      ctx.stroke();

      // Accent top bar
      ctx.fillStyle = station.accentColor;
      ctx.beginPath();
      drawRoundedRectPath(ctx, sx + 5, sy + 5, ts - 10, 10, [8, 8, 0, 0]);
      ctx.fill();

      if (station.spriteId) {
        sprites.drawSprite(ctx, station.spriteId, sx + 12, sy + 14, ts - 24, ts - 24, {
          frame:
            station.spriteId === 'char_carlitos' || station.spriteId === 'char_pollito'
              ? Math.floor(elapsedSec * 2) % 2
              : 0,
        });
      } else {
        // Clean workstation icon
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(sx + 16, sy + 22, ts - 32, ts - 34);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(sx + 19, sy + 25, ts - 38, ts - 42);
      }

      // Station label & sublabel
      const cx = sx + ts / 2;
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(station.label, cx, sy + ts + 12);

      ctx.font = '600 9px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.fillText(station.sublabel, cx, sy + ts + 24);
      ctx.restore();
    }

    // 3. Player
    const px = interior.playerX * ts;
    const py = interior.playerY * ts;
    const playerSize = ts - 10;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(px, py + playerSize * 0.34, ts * 0.25, ts * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    sprites.drawSprite(
      ctx,
      'char_player',
      px - playerSize / 2,
      py - playerSize * 0.6,
      playerSize,
      playerSize,
      {
        frame: interior.isMoving ? Math.floor(interior.walkPhase) : 0,
        flipX: interior.facing === 'left',
      },
    );

    // 4. Floating [E] interaction prompt
    if (nearbyStation) {
      const ix = (nearbyStation.col + 0.5) * ts;
      const iy = nearbyStation.row * ts - 10 + Math.sin(elapsedSec * 4) * 2;
      this.drawInteractionPrompt(ctx, ix, iy, nearbyStation.label);
    }

    ctx.restore();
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
    const h = 26;
    const x = Math.round(cx - totalW / 2);
    const y = Math.round(cy - h);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.beginPath();
    drawRoundedRectPath(ctx, x, y, totalW, h, 8);
    ctx.fill();

    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    drawRoundedRectPath(ctx, x + padX, y + 4, keyW, h - 8, 4);
    ctx.fill();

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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}
