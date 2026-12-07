import { TOWN_COLS, TOWN_ROWS, TOWN_TILE_SIZE } from '../simulation/constants';
import { isRestaurantUnlocked } from '../simulation/engine';
import type { GameState, PoliceOfficerState } from '../simulation/state';
import {
  TOWN_BUILDINGS,
  TOWN_EMPTY_BUILDINGS,
  TOWN_EXIT_GATES,
  TOWN_MAP,
  TOWN_NPCS,
  TOWN_SIGNS,
  type TownNpcDef,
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
        } else if (tile === 'fountain') {
          sprites.drawSprite(ctx, 'tile_path', x, y, ts, ts);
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
        } else if (tile === 'exit_gate') {
          sprites.drawSprite(ctx, 'tile_path', x, y, ts, ts);
          ctx.fillStyle = 'rgba(15, 118, 110, 0.85)';
          ctx.fillRect(x + 3, y + 3, ts - 6, ts - 6);
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, ts - 6, ts - 6);
        }
      }
    }

    // Puente de salida de camiones de correo sobre el río (cols 35..38, rows 15..17)
    ctx.save();
    ctx.fillStyle = '#92400E';
    ctx.fillRect(35 * ts, 15 * ts, 4 * ts, 5);
    ctx.fillRect(35 * ts, 18 * ts - 5, 4 * ts, 5);

    // Camión de correo: entra por el puente de la derecha, para frente a la Oficina de Correo
    // (cols 26..29) a descargar y vuelve a salir. Clip a la calzada (rows 15..17) para no tapar árboles.
    ctx.beginPath();
    ctx.rect(22 * ts, 15 * ts, 17 * ts, 3 * ts);
    ctx.clip();

    const truck = getMailTruckPose(elapsedSec, ts);
    if (truck) {
      const truckY = 16 * ts + 4;
      ctx.save();
      // El dibujo mira a la derecha; de ida (hacia la izquierda) se voltea.
      if (truck.facingLeft) {
        ctx.translate(truck.x + 72, 0);
        ctx.scale(-1, 1);
        this.drawMailTruck(ctx, 0, truckY);
      } else {
        this.drawMailTruck(ctx, truck.x, truckY);
      }
      ctx.restore();

      if (truck.parked) {
        // Sacos de correo descargados junto al camión
        ctx.fillStyle = '#D6B98C';
        ctx.fillRect(truck.x + 76, truckY + 20, 10, 12);
        ctx.fillRect(truck.x + 88, truckY + 22, 9, 10);
        ctx.strokeStyle = '#6B4F2C';
        ctx.lineWidth = 1;
        ctx.strokeRect(truck.x + 76, truckY + 20, 10, 12);
        ctx.strokeRect(truck.x + 88, truckY + 22, 9, 10);

        // Revisión policial del camión (desde que salió la noticia)
        if (state.news.some((n) => n.id === 'truck_inspection')) {
          sprites.drawSprite(ctx, 'npc_police', truck.x - 30, truckY - 4, 30, 30);
          ctx.font = '800 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FEF08A';
          ctx.fillText('REVISIÓN', truck.x + 36, truckY - 4);
        }
      }
    }
    ctx.restore();

    // Fuente 3x3 alineada en Plaza Central (cols 18..20, rows 15..17)
    sprites.drawSprite(ctx, 'prop_fountain', 18 * ts, 15 * ts, 3 * ts, 3 * ts, {
      frame: Math.floor(elapsedSec * 4) % 2,
    });

    // Etiqueta direccional sobre la salida Sur al Mapa de Red
    ctx.save();
    ctx.font = '800 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const gate of TOWN_EXIT_GATES) {
      const avgCol = gate.cols.reduce((a, b) => a + b, 0) / gate.cols.length;
      const avgRow = gate.rows.reduce((a, b) => a + b, 0) / gate.rows.length;
      const gx = (avgCol + 0.5) * ts;
      const gy = (avgRow + 0.5) * ts;
      ctx.fillStyle = '#FEF08A';
      ctx.fillText(gate.label, gx, gy);
    }
    ctx.restore();

    // 2. Buildings (funcionales + vacíos/decorativos)
    for (const eb of TOWN_EMPTY_BUILDINGS) {
      const bx = eb.col * ts;
      const by = eb.row * ts;
      const bw = eb.width * ts;
      const bh = eb.height * ts;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(bx + 6, by + 10, bw - 8, bh - 4);
      sprites.drawSprite(ctx, eb.spriteId, bx, by, bw, bh, { alpha: 0.92 });
    }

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
    const showHeat = state.town.manualDispatches > 0;
    const mailboxes = state.town.mailboxes;
    mailboxes.forEach((mb, idx) => {
      this.drawMailbox(ctx, mb.col * ts, mb.row * ts, ts, mb.heat, mb.lockedCycles > 0, showHeat);
      this.drawMailboxLetters(ctx, mb.col * ts, mb.row * ts, ts, getMailboxLetters(elapsedSec, idx, mailboxes.length));
    });
    if (mailboxes.length > 0) {
      const visit = Math.floor(Math.max(0, elapsedSec) / MAILMAN_VISIT_SEC) % mailboxes.length;
      const mb = mailboxes[visit];
      this.drawMailman(ctx, mb.col * ts + ts * 0.7, mb.row * ts + ts * 0.35, ts, elapsedSec);
    }

    // 2c. Wooden signposts (overlay-only)
    for (const sign of TOWN_SIGNS) {
      this.drawSignpost(ctx, sign.col * ts, sign.row * ts, ts);
    }

    // 3. Conos de visión policial (en el suelo, debajo de personajes)
    for (const officer of state.town.officers) {
      this.drawPoliceVisionCone(ctx, officer.x * ts, officer.y * ts, ts, officer);
    }

    // 4. NPCs (Carlitos + vecinos ambientales), jugador y oficiales ordenados por Y
    const px = state.town.playerX * ts;
    const py = state.town.playerY * ts;
    const actors: Array<{ y: number; draw: () => void }> = [
      ...TOWN_NPCS.filter((npc) => npc.id !== 'police').map((npc) => ({
        y: (npc.row + 0.5) * ts,
        draw: () => this.drawTownNpc(ctx, npc, ts, state, sprites, elapsedSec),
      })),
      {
        y: py,
        draw: () => this.drawPlayer(ctx, px, py, ts, state, sprites),
      },
      ...state.town.officers.map((officer) => ({
        y: officer.y * ts,
        draw: () => this.drawPoliceOfficer(ctx, officer, ts, sprites, elapsedSec),
      })),
    ];
    actors.sort((a, b) => a.y - b.y);
    for (const actor of actors) {
      actor.draw();
    }

    // 5. Floating [E] interaction prompt
    const nearby = getNearbyTownInteraction(state);
    if (nearby) {
      const rawIx = (nearby.col + 0.5) * ts;
      const rawIy = nearby.row * ts - 16 + Math.sin(elapsedSec * 4) * 2;
      const ix = Math.max(88, Math.min(worldW - 88, rawIx));
      const iy = nearby.row <= 0 ? ts + 30 : Math.max(30, rawIy);
      this.drawInteractionPrompt(ctx, ix, iy, nearby.label);
    }

    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    ts: number,
    state: GameState,
    sprites: SpriteRegistry,
  ): void {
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
  }

  private drawPoliceVisionCone(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    ts: number,
    officer: PoliceOfficerState,
  ): void {
    let baseAngle = Math.PI / 2;
    if (officer.facing === 'right') baseAngle = 0;
    else if (officer.facing === 'left') baseAngle = Math.PI;
    else if (officer.facing === 'up') baseAngle = -Math.PI / 2;

    const halfAngle = Math.PI / 5;
    const radius = Math.max(1.5, officer.visionRange) * ts;

    let fillColor = 'rgba(100, 116, 139, 0.14)';
    let strokeColor = 'rgba(148, 163, 184, 0.30)';
    if (officer.alertState === 'alert') {
      fillColor = 'rgba(239, 68, 68, 0.22)';
      strokeColor = 'rgba(239, 68, 68, 0.50)';
    } else if (officer.alertState === 'investigate') {
      fillColor = 'rgba(245, 158, 11, 0.18)';
      strokeColor = 'rgba(245, 158, 11, 0.44)';
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, radius, baseAngle - halfAngle, baseAngle + halfAngle);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private drawPoliceOfficer(
    ctx: CanvasRenderingContext2D,
    officer: PoliceOfficerState,
    ts: number,
    sprites: SpriteRegistry,
    elapsedSec: number,
  ): void {
    const ox = officer.x * ts;
    const oy = officer.y * ts;
    const size = ts - 6;
    const isWaiting = officer.waitTimer > 0;
    const bobOffset = isWaiting ? 0 : -Math.abs(Math.sin(officer.walkPhase * Math.PI * 0.5)) * 2.5;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(ox - size * 0.28, oy + size * 0.28, size * 0.56, 5);

    sprites.drawSprite(
      ctx,
      'npc_police',
      ox - size / 2,
      oy - size * 0.62 + bobOffset,
      size,
      size,
      {
        frame: isWaiting ? 0 : Math.floor(officer.walkPhase),
        flipX: officer.facing === 'left',
      },
    );

    // Etiqueta del oficial bajo los pies para no tapar el badge de alerta
    this.drawNameplate(
      ctx,
      ox,
      Math.round(oy + size * 0.42),
      officer.name,
      officer.alertState === 'alert'
        ? '#EF4444'
        : officer.alertState === 'investigate'
          ? '#F59E0B'
          : '#475569',
    );

    if (officer.alertState !== 'patrol') {
      const isAlert = officer.alertState === 'alert';
      const badgePulse = Math.sin(elapsedSec * (isAlert ? 9 : 5)) * 1.5;
      const bx = Math.round(ox);
      const by = Math.round(oy - size * 0.72 + bobOffset + badgePulse);
      const bw = 14;
      const bh = 15;
      ctx.save();
      ctx.fillStyle = isAlert ? '#DC2626' : '#D97706';
      ctx.fillRect(bx - bw / 2, by - bh, bw, bh);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx - bw / 2, by - bh, bw, bh);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isAlert ? '!' : '?', bx, by - bh / 2 + 0.5);
      ctx.restore();
    }
  }

  private drawTownNpc(
    ctx: CanvasRenderingContext2D,
    npc: TownNpcDef,
    ts: number,
    state: GameState,
    sprites: SpriteRegistry,
    elapsedSec: number,
  ): void {
    const nx = npc.col * ts;
    const ny = npc.row * ts;
    const cx = nx + ts * 0.5;
    const bobFrame = Math.floor(elapsedSec * 2 + npc.col + npc.row) % 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(nx + 12, ny + ts - 10, ts - 24, 5);

    if (npc.shirtColor || npc.hairColor) {
      this.drawAmbientNpcSprite(ctx, nx + 4, ny + 2, ts - 8, npc, bobFrame);
    } else {
      sprites.drawSprite(ctx, npc.spriteId, nx + 4, ny + 2, ts - 8, ts - 8, {
        frame: bobFrame,
      });
    }

    if (npc.id === 'carlitos' && state.town.rawMushrooms > 0) {
      this.drawAlertDot(ctx, nx + ts - 10, ny + 6, '#F59E0B');
    }

    this.drawNameplate(
      ctx,
      cx,
      Math.round(ny + ts - 6),
      npc.name,
      npc.accentColor ?? '#475569',
    );
  }

  private drawAmbientNpcSprite(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    npc: TownNpcDef,
    frame: number,
  ): void {
    const u = size / 16;
    const bob = frame === 1 ? -1 : 0;
    const shirt = npc.shirtColor ?? '#3B82F6';
    const hair = npc.hairColor ?? '#1E293B';
    const accent = npc.accentColor ?? '#1D4ED8';
    const skin = npc.id === 'dona_marta' || npc.id === 'sofia' ? '#E8B88A' : '#D99B66';

    const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x + gx * u),
        Math.round(y + gy * u),
        Math.max(1, Math.round(gw * u)),
        Math.max(1, Math.round(gh * u)),
      );
    };

    // Cabello / sombrero según personaje
    if (npc.id === 'memo') {
      // Gorra de domiciliario
      px(4, 1 + bob, 8, 2, accent);
      px(4, 3 + bob, 9, 1, shirt);
    } else if (npc.id === 'dona_marta') {
      // Moño arriba + cabello plateado
      px(6, 1 + bob, 4, 2, hair);
      px(4, 2 + bob, 8, 2, hair);
    } else if (npc.id === 'don_fabio') {
      // Sombrero clásico + canas laterales
      px(5, 1 + bob, 6, 2, '#78350F');
      px(3, 3 + bob, 10, 1, '#92400E');
      px(4, 4 + bob, 1, 2, hair);
      px(11, 4 + bob, 1, 2, hair);
    } else if (npc.id === 'sofia') {
      // Melena larga
      px(4, 2 + bob, 8, 2, hair);
      px(3, 4 + bob, 2, 5, hair);
      px(11, 4 + bob, 2, 5, hair);
    } else {
      // Gorro / cabello estándar (El Flaco)
      px(4, 2 + bob, 8, 2, accent);
      px(4, 3 + bob, 8, 1, hair);
    }

    // Cabeza y ojos
    px(5, 4 + bob, 6, 4, skin);
    px(6, 5 + bob, 1, 1, '#0F172A');
    px(9, 5 + bob, 1, 1, '#0F172A');
    if (npc.id === 'don_fabio') {
      px(6, 7 + bob, 4, 1, hair); // bigote
    }

    // Torso con shirtColor y detalle accentColor
    px(4, 8 + bob, 8, 5, shirt);
    px(6, 8 + bob, 4, 2, accent);
    px(4, 12 + bob, 8, 1, accent);

    // Brazos y manos
    px(3, 8 + bob, 1, 3, shirt);
    px(12, 8 + bob, 1, 3, shirt);
    px(3, 11 + bob, 1, 1, skin);
    px(12, 11 + bob, 1, 1, skin);

    // Pantalón y zapatos
    px(5, 13, 2, 2, '#334155');
    px(9, 13, 2, 2, '#334155');
    px(5, 15, 2, 1, '#0F172A');
    px(9, 15, 2, 1, '#0F172A');
  }

  private drawNameplate(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    label: string,
    borderColor: string,
  ): void {
    ctx.save();
    ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelW = Math.ceil(ctx.measureText(label).width) + 8;
    const labelX = Math.round(cx - labelW / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(labelX, y, labelW, 13);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(labelX, y, labelW, 13);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(label, cx, y + 7);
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

  private drawMailTruck(ctx: CanvasRenderingContext2D, truckX: number, truckY: number): void {
    // Sombra
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(truckX + 2, truckY + 34, 72, 6);
    // Caja de carga grande
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(truckX, truckY, 50, 32);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(truckX, truckY, 50, 32);
    // Franja postal azul y amarilla
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(truckX + 2, truckY + 13, 46, 6);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(truckX + 2, truckY + 19, 46, 3);
    // Cabina delantera
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(truckX + 50, truckY + 6, 22, 26);
    ctx.strokeRect(truckX + 50, truckY + 6, 22, 26);
    // Parabrisas y faro
    ctx.fillStyle = '#93C5FD';
    ctx.fillRect(truckX + 56, truckY + 9, 13, 12);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(truckX + 70, truckY + 24, 3, 5);
    // Ruedas grandes
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(truckX + 7, truckY + 30, 11, 7);
    ctx.fillRect(truckX + 31, truckY + 30, 11, 7);
    ctx.fillRect(truckX + 55, truckY + 30, 11, 7);
  }

  /** Cartas de otros vecinos que asoman del buzón (0..3). */
  private drawMailboxLetters(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, letters: number): void {
    const cx = x + ts / 2;
    for (let i = 0; i < letters; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#FDE68A';
      ctx.fillRect(cx - 7 + i * 5, y + 13 - i, 6, 5);
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 7 + i * 5, y + 13 - i, 6, 5);
    }
  }

  /** Cartero que recorre los buzones vaciándolos. */
  private drawMailman(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, elapsedSec: number): void {
    const bob = Math.round(Math.sin(elapsedSec * 6) * 1.5);
    const w = ts * 0.42;
    const top = y + bob;
    // Sombra
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(x - 1, y + w * 1.55, w + 2, 3);
    // Piernas
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x + w * 0.2, top + w * 1.1, w * 0.22, w * 0.45);
    ctx.fillRect(x + w * 0.58, top + w * 1.1, w * 0.22, w * 0.45);
    // Uniforme azul
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(x, top + w * 0.5, w, w * 0.65);
    // Cabeza y gorra
    ctx.fillStyle = '#F5C9A0';
    ctx.fillRect(x + w * 0.2, top + w * 0.12, w * 0.6, w * 0.42);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(x + w * 0.12, top, w * 0.76, w * 0.16);
    // Bolso de cartas
    ctx.fillStyle = '#92400E';
    ctx.fillRect(x + w * 0.75, top + w * 0.7, w * 0.4, w * 0.35);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x + w * 0.8, top + w * 0.64, w * 0.28, w * 0.1);
  }

  private drawMailbox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    heat: number,
    locked: boolean,
    showHeat = true,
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

    // Barra simple de calor encima (sin texto): solo desde tu primer depósito
    if (!showHeat) return;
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

  private drawSignpost(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
  ): void {
    const cx = Math.round(x + ts / 2);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.fillRect(cx - 7, y + ts - 11, 14, 4);
    // Wooden post
    ctx.fillStyle = '#57321A';
    ctx.fillRect(cx - 2, y + 24, 4, ts - 34);
    ctx.fillStyle = '#78350F';
    ctx.fillRect(cx - 1, y + 24, 2, ts - 35);
    // Wooden board
    ctx.fillStyle = '#78350F';
    ctx.fillRect(cx - 12, y + 10, 24, 15);
    ctx.fillStyle = '#D97706';
    ctx.fillRect(cx - 10, y + 12, 20, 11);
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(cx - 9, y + 13, 18, 9);
    // Text lines & nails
    ctx.fillStyle = '#57321A';
    ctx.fillRect(cx - 7, y + 15, 11, 2);
    ctx.fillRect(cx - 7, y + 19, 14, 2);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(cx - 9, y + 13, 1, 1);
    ctx.fillRect(cx + 8, y + 13, 1, 1);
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

/** Duración de una visita del cartero a cada buzón (s). */
export const MAILMAN_VISIT_SEC = 8;
/** Ciclo completo del camión de correo (s): llega, descarga y se va. */
export const MAIL_TRUCK_PERIOD_SEC = 40;

/**
 * Posición del camión en x (px) en el instante t, o null si está fuera del pueblo.
 * 0–8 s entra desde el puente, 8–15 s descarga frente a la Oficina de Correo, 15–23 s sale.
 */
export function getMailTruckPose(
  t: number,
  ts: number,
): { x: number; parked: boolean; facingLeft: boolean } | null {
  const phase = ((t % MAIL_TRUCK_PERIOD_SEC) + MAIL_TRUCK_PERIOD_SEC) % MAIL_TRUCK_PERIOD_SEC;
  const outside = 40 * ts;
  const stop = 26 * ts;
  if (phase < 8) return { x: outside + (stop - outside) * (phase / 8), parked: false, facingLeft: true };
  if (phase < 15) return { x: stop, parked: true, facingLeft: true };
  if (phase < 23) return { x: stop + (outside - stop) * ((phase - 15) / 8), parked: false, facingLeft: false };
  return null;
}

/** Cartas en el buzón idx: se llenan hasta 3 y el cartero las vacía al pasar. */
export function getMailboxLetters(t: number, idx: number, count: number): number {
  const round = MAILMAN_VISIT_SEC * count;
  const sinceVisit = (((t - idx * MAILMAN_VISIT_SEC) % round) + round) % round;
  return Math.min(3, Math.floor((sinceVisit / round) * 4));
}
