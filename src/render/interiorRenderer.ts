import {
  INTERIOR_COLS,
  INTERIOR_ROWS,
  INTERIOR_TILE_SIZE,
} from '../simulation/constants';
import {
  INTERIOR_EXIT_TILES,
  type InteriorPropVisual,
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

    // Room header title above frame (limpio, sin subtítulo extenso)
    ctx.textAlign = 'center';
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(room.title, viewW / 2, Math.max(76, offsetY - 16));

    ctx.translate(offsetX, offsetY);

    // Outer shadow recto
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-8, -8, roomW + 16, roomH + 16);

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

    // 2. Stations & inspectable furniture props
    for (const station of room.stations) {
      const sx = station.col * ts;
      const sy = station.row * ts;
      const isHighlighted = nearbyStation?.id === station.id;

      ctx.save();
      if (station.action === 'inspect_prop' && station.propVisual) {
        // Subtle floor shadow + pixel-art prop
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(sx + 8, sy + ts - 10, ts - 16, 6);

        this.drawPropVisual(ctx, station.propVisual, sx, sy, ts);

        if (isHighlighted) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
          ctx.fillRect(sx + 4, sy + 4, ts - 8, ts - 8);
          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(sx + 4, sy + 4, ts - 8, ts - 8);
        }
      } else {
        // Station base card/bench (recto)
        ctx.fillStyle = isHighlighted ? '#FFFFFF' : '#F8FAFC';
        ctx.strokeStyle = isHighlighted ? '#10B981' : station.accentColor;
        ctx.lineWidth = isHighlighted ? 3 : 2;
        ctx.fillRect(sx + 5, sy + 5, ts - 10, ts - 10);
        ctx.strokeRect(sx + 5, sy + 5, ts - 10, ts - 10);

        // Accent top bar
        ctx.fillStyle = station.accentColor;
        ctx.fillRect(sx + 5, sy + 5, ts - 10, 8);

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
      }

      // Solo etiqueta corta
      const cx = sx + ts / 2;
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(station.label, cx, sy + ts + 11);
      ctx.restore();
    }

    // 3. Player
    const px = interior.playerX * ts;
    const py = interior.playerY * ts;
    const playerSize = ts - 10;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(px - playerSize * 0.25, py + playerSize * 0.28, playerSize * 0.5, 5);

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

  private drawPropVisual(
    ctx: CanvasRenderingContext2D,
    visual: InteriorPropVisual,
    x: number,
    y: number,
    ts: number,
  ): void {
    const ux = ts / 16;
    const uy = ts / 16;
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
        // Wooden frame + headboard
        px(2, 2, 12, 12, '#78350F');
        px(2, 2, 12, 2, '#57321A');
        // Sheet & pillow
        px(3, 4, 10, 9, '#F8FAFC');
        px(4, 4, 8, 3, '#E2E8F0');
        // Blanket
        px(3, 7, 10, 6, '#B91C1C');
        px(3, 7, 10, 1, '#FDE68A');
        break;

      case 'fridge':
        // Tall metal body
        px(4, 1, 8, 13, '#CBD5E1');
        px(4, 1, 7, 12, '#E2E8F0');
        // Freezer seam & handles
        px(4, 5, 8, 1, '#94A3B8');
        px(10, 2, 1, 2, '#475569');
        px(10, 7, 1, 3, '#475569');
        // Magnets
        px(6, 3, 1, 1, '#EF4444');
        px(7, 8, 1, 1, '#10B981');
        break;

      case 'poster':
        // Wooden frame & map/poster sheet
        px(2, 2, 12, 11, '#78350F');
        px(3, 3, 10, 9, '#FEF3C7');
        // Stylized pins & route lines
        px(4, 5, 8, 1, '#CBD5E1');
        px(5, 7, 6, 1, '#CBD5E1');
        px(5, 5, 2, 2, '#7C3AED');
        px(9, 7, 2, 2, '#EF4444');
        px(6, 6, 3, 1, '#DC2626');
        break;

      case 'server':
        // Steel rack
        px(3, 1, 10, 13, '#1E293B');
        px(4, 2, 8, 3, '#334155');
        px(4, 6, 8, 3, '#334155');
        px(4, 10, 8, 3, '#334155');
        // Blinking LEDs
        px(5, 3, 1, 1, '#00FF66');
        px(7, 3, 1, 1, '#22D3EE');
        px(5, 7, 1, 1, '#00FF66');
        px(9, 7, 2, 1, '#F59E0B');
        px(5, 11, 1, 1, '#22D3EE');
        px(7, 11, 1, 1, '#00FF66');
        break;

      case 'coffee':
        // Counter & brewer
        px(3, 8, 10, 6, '#78350F');
        px(4, 3, 8, 6, '#334155');
        px(5, 4, 6, 4, '#1E293B');
        // Carafe & hot coffee
        px(6, 5, 4, 3, '#451A03');
        px(6, 5, 2, 1, '#92400E');
        // Steam
        px(7, 1, 1, 1, '#E2E8F0');
        px(9, 2, 1, 1, '#CBD5E1');
        break;

      case 'locker':
        px(4, 1, 8, 13, '#475569');
        px(5, 2, 6, 11, '#64748B');
        // Vents
        px(6, 3, 4, 1, '#1E293B');
        px(6, 5, 4, 1, '#1E293B');
        // Handle & keyhole
        px(9, 8, 1, 2, '#CBD5E1');
        px(6, 11, 4, 1, '#334155');
        break;

      case 'board':
        // Corkboard frame
        px(2, 2, 12, 11, '#78350F');
        px(3, 3, 10, 9, '#D97706');
        // Pinned notes + red threads
        px(4, 4, 3, 3, '#F8FAFC');
        px(9, 4, 3, 3, '#FEF08A');
        px(6, 8, 4, 3, '#F8FAFC');
        px(6, 5, 4, 1, '#DC2626');
        px(8, 6, 1, 3, '#DC2626');
        break;

      case 'crate':
        // Wooden box
        px(2, 3, 12, 11, '#B45309');
        px(3, 4, 10, 9, '#D97706');
        px(2, 3, 12, 1, '#78350F');
        px(2, 13, 12, 1, '#78350F');
        px(2, 3, 1, 11, '#78350F');
        px(13, 3, 1, 11, '#78350F');
        // Slats & label
        px(3, 8, 10, 1, '#78350F');
        px(5, 5, 5, 2, '#FEF3C7');
        break;

      case 'bucket':
        // Handle & galvanized rim
        px(5, 3, 6, 1, '#94A3B8');
        px(4, 4, 8, 2, '#64748B');
        // Compost inside
        px(5, 4, 6, 2, '#4D7C0F');
        px(6, 4, 3, 1, '#65A30D');
        // Bucket body
        px(4, 6, 8, 7, '#475569');
        px(5, 6, 6, 6, '#64748B');
        px(5, 12, 6, 1, '#334155');
        break;

      case 'scale':
        // Weighing platform & body
        px(3, 7, 10, 6, '#475569');
        px(4, 4, 8, 3, '#CBD5E1');
        px(5, 4, 6, 1, '#E2E8F0');
        // Digital readout
        px(5, 9, 6, 3, '#064E3B');
        px(6, 10, 4, 1, '#10B981');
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
