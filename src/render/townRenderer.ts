import { TOWN_COLS, TOWN_ROWS, TOWN_TILE_SIZE } from '../simulation/constants';
import { isRestaurantUnlocked } from '../simulation/engine';
import type { GameState } from '../simulation/state';
import {
  TOWN_BUILDINGS,
  TOWN_MAP,
  TOWN_NPCS,
  getNearbyTownInteraction,
} from '../simulation/town';
import type { SpriteRegistry } from './spriteRegistry';

export class TownRenderer {
  private camX: number | null = null;
  private camY: number | null = null;

  render(
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    state: GameState,
    sprites: SpriteRegistry,
    elapsedSec: number,
  ): void {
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

    const ts = TOWN_TILE_SIZE;
    const worldW = TOWN_COLS * ts;
    const worldH = TOWN_ROWS * ts;

    const targetCenterX = state.town.playerX * ts;
    const targetCenterY = state.town.playerY * ts;

    const desiredCamX =
      worldW <= viewW
        ? (viewW - worldW) / 2
        : Math.min(0, Math.max(viewW - worldW, viewW / 2 - targetCenterX));
    const desiredCamY =
      worldH <= viewH
        ? (viewH - worldH) / 2
        : Math.min(0, Math.max(viewH - worldH, viewH / 2 - targetCenterY));

    if (this.camX === null || this.camY === null) {
      this.camX = desiredCamX;
      this.camY = desiredCamY;
    } else {
      this.camX += (desiredCamX - this.camX) * 0.22;
      this.camY += (desiredCamY - this.camY) * 0.22;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Backdrop
    ctx.fillStyle = '#1E2B22';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(Math.round(this.camX), Math.round(this.camY));

    // 1. Tiles
    for (let row = 0; row < TOWN_ROWS; row++) {
      for (let col = 0; col < TOWN_COLS; col++) {
        const tile = TOWN_MAP[row][col];
        const x = col * ts;
        const y = row * ts;

        if (tile === 'path') {
          sprites.drawSprite(ctx, 'tile_path', x, y, ts, ts);
        } else if (tile === 'water') {
          sprites.drawSprite(ctx, 'tile_water', x, y, ts, ts);
          const waveOffset = Math.sin(elapsedSec * 2.5 + col + row) * 2;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.fillRect(x + 10 + waveOffset, y + 16, 14, 2);
        } else if (tile === 'tree') {
          sprites.drawSprite(ctx, 'tile_grass', x, y, ts, ts);
          sprites.drawSprite(ctx, 'tile_forest', x, y, ts, ts);
        } else {
          sprites.drawSprite(ctx, 'tile_grass', x, y, ts, ts);
        }

        if (tile === 'flower') {
          this.drawFlowerDecor(ctx, x, y, col, row);
        } else if (tile === 'fence') {
          this.drawFenceTile(ctx, x, y);
        } else if (tile === 'door') {
          sprites.drawSprite(ctx, 'tile_path', x, y, ts, ts);
          ctx.fillStyle = '#B45309';
          ctx.fillRect(x + 10, y + 4, ts - 20, 10);
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(x + 14, y + 6, ts - 28, 4);
        }
      }
    }

    // 2. Buildings (sin letreros permanentes para mantener mapa limpio)
    const restaurantOpen = isRestaurantUnlocked(state);
    for (const b of TOWN_BUILDINGS) {
      const bx = b.col * ts;
      const by = b.row * ts;
      const bw = b.width * ts;
      const bh = b.height * ts;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.fillRect(bx + 6, by + 10, bw - 8, bh - 4);

      if (b.id === 'restaurant' && restaurantOpen) {
        sprites.drawSprite(ctx, 'node_post_market', bx, by, bw, bh);
      } else {
        sprites.drawSprite(ctx, b.spriteId, bx, by, bw, bh);
      }
    }

    // 2b. Mailboxes con barra recta simple de calor
    for (const mb of state.town.mailboxes) {
      this.drawMailbox(ctx, mb.col * ts, mb.row * ts, ts, mb.heat, mb.lockedCycles > 0);
    }

    // 3. NPCs (sin carteles permanentes)
    for (const npc of TOWN_NPCS) {
      const nx = npc.col * ts;
      const ny = npc.row * ts;
      const bobFrame = Math.floor(elapsedSec * 2 + npc.col) % 2;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.fillRect(nx + 12, ny + ts - 10, ts - 24, 5);

      sprites.drawSprite(ctx, npc.spriteId, nx + 4, ny + 2, ts - 8, ts - 8, {
        frame: bobFrame,
      });

      // Punto contextual discreto
      if (npc.id === 'pollito' && state.town.rawMushrooms === 0) {
        this.drawAlertDot(ctx, nx + ts - 10, ny + 6, '#10B981');
      } else if (npc.id === 'carlitos' && state.town.rawMushrooms > 0) {
        this.drawAlertDot(ctx, nx + ts - 10, ny + 6, '#F59E0B');
      }
    }

    // 4. Player
    const px = state.town.playerX * ts;
    const py = state.town.playerY * ts;
    const playerSize = ts - 6;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(px - playerSize * 0.28, py + playerSize * 0.28, playerSize * 0.56, 5);

    sprites.drawSprite(
      ctx,
      'char_player',
      px - playerSize / 2,
      py - playerSize * 0.62,
      playerSize,
      playerSize,
      {
        frame: state.town.isMoving ? Math.floor(state.town.walkPhase) : 0,
        flipX: state.town.facing === 'left',
      },
    );

    // 5. Floating [E] interaction prompt
    const nearby = getNearbyTownInteraction(state);
    if (nearby) {
      const ix = (nearby.col + 0.5) * ts;
      const iy = nearby.row * ts - 16 + Math.sin(elapsedSec * 4) * 2;
      this.drawInteractionPrompt(ctx, ix, iy, nearby.label);
    }

    ctx.restore();
  }

  private drawFlowerDecor(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
  ): void {
    const colors = ['#F472B6', '#FACC15', '#FB923C', '#E879F9'];
    const c1 = colors[(col + row) % colors.length];
    const c2 = colors[(col * 3 + row) % colors.length];
    ctx.fillStyle = '#3F6212';
    ctx.fillRect(x + 12, y + 18, 4, 4);
    ctx.fillRect(x + 30, y + 30, 4, 4);
    ctx.fillStyle = c1;
    ctx.fillRect(x + 10, y + 14, 7, 7);
    ctx.fillStyle = c2;
    ctx.fillRect(x + 28, y + 26, 7, 7);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(x + 12, y + 16, 3, 3);
    ctx.fillRect(x + 30, y + 28, 3, 3);
  }

  private drawFenceTile(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const ts = TOWN_TILE_SIZE;
    // Horizontal rails
    ctx.fillStyle = '#78350F';
    ctx.fillRect(x, y + 16, ts, 6);
    ctx.fillRect(x, y + 30, ts, 6);
    ctx.fillStyle = '#92400E';
    ctx.fillRect(x, y + 17, ts, 2);
    ctx.fillRect(x, y + 31, ts, 2);
    // Vertical posts
    ctx.fillStyle = '#57321A';
    ctx.fillRect(x + 6, y + 10, 8, ts - 16);
    ctx.fillRect(x + ts - 14, y + 10, 8, ts - 16);
    ctx.fillStyle = '#B45309';
    ctx.fillRect(x + 7, y + 10, 6, 4);
    ctx.fillRect(x + ts - 13, y + 10, 6, 4);
  }

  private drawMailbox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    heat: number,
    locked: boolean,
  ): void {
    const cx = x + ts / 2;
    const bodyColor = locked || heat >= 80 ? '#DC2626' : heat >= 45 ? '#D97706' : '#2563EB';
    const topColor = locked || heat >= 80 ? '#991B1B' : heat >= 45 ? '#B45309' : '#1D4ED8';

    // Sombra y poste
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.fillRect(cx - 8, y + ts - 10, 16, 4);
    ctx.fillStyle = '#57321A';
    ctx.fillRect(cx - 3, y + 26, 6, ts - 34);

    // Caja postal recta
    ctx.fillStyle = bodyColor;
    ctx.fillRect(cx - 10, y + 12, 20, 16);
    ctx.fillStyle = topColor;
    ctx.fillRect(cx - 11, y + 10, 22, 4);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 10, y + 12, 20, 16);

    // Ranura blanca
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cx - 6, y + 17, 12, 3);

    // Barra simple de calor encima (sin texto)
    const barW = 34;
    const barH = 5;
    const bx = Math.round(cx - barW / 2);
    const by = y + 2;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(bx, by, barW, barH);
    const fillW = Math.round(((barW - 2) * Math.min(100, Math.max(0, heat))) / 100);
    if (fillW > 0) {
      ctx.fillStyle = locked || heat >= 80 ? '#EF4444' : heat >= 45 ? '#F59E0B' : '#10B981';
      ctx.fillRect(bx + 1, by + 1, fillW, barH - 2);
    }

    if (locked) {
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(cx + 9, y + 7, 7, 7);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx + 12, y + 8, 1, 3);
      ctx.fillRect(cx + 12, y + 12, 1, 1);
    }
  }

  private drawAlertDot(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
  ): void {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = color;
    ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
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

    // [E] badge recto
    ctx.fillStyle = '#10B981';
    ctx.fillRect(x + padX, y + 4, keyW, h - 8);

    ctx.fillStyle = '#052E16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', x + padX + keyW / 2, y + h / 2 + 0.5);

    // Label
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + padX + keyW + gap, y + h / 2 + 0.5);
    ctx.restore();
  }
}
