import { TOWN_COLS, TOWN_ROWS, TOWN_TILE_SIZE, getHourOfDay, isNightHour } from '../simulation/constants';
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
  type TownTileKind,
  getNearbyTownInteraction,
} from '../simulation/town';
import type { AnySpriteId, SpriteRegistry } from './spriteRegistry';

const BUILDING_SPRITE_BY_ID: Record<string, AnySpriteId> = {
  player_house: 'building_player_house',
  carlitos_house: 'building_carlitos_house',
  post_office: 'building_police_station',
  empty_cafe: 'building_cafe',
  empty_apts: 'building_apartments',
  empty_taller: 'building_workshop',
  empty_ferreteria: 'building_workshop',
  empty_correo_norte: 'building_post_office',
  empty_estudio: 'building_shop_warm',
  empty_libreria: 'building_shop_warm',
  empty_optica: 'building_shop_warm',
  empty_bodega: 'building_shop_cool',
  empty_farmacia: 'building_shop_cool',
  empty_abarrotes: 'building_shop_cool',
  empty_local_sur: 'building_shop_cool',
};

function isRoadSurface(tile: TownTileKind | null): boolean {
  return tile === 'path' || tile === 'fountain' || tile === 'door' || tile === 'exit_gate';
}

function tileVariantHash(col: number, row: number): number {
  return Math.abs((col * 73 + row * 37 + col * row * 11) | 0);
}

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

    // 1. Tiles con variación determinista + autotiling ligero de bordes
    const waterFrame = Math.floor(elapsedSec * 1.8) % 2;
    const tileAt = (c: number, r: number): TownTileKind | null =>
      r >= 0 && r < TOWN_ROWS && c >= 0 && c < TOWN_COLS ? TOWN_MAP[r][c] : null;

    for (let row = 0; row < TOWN_ROWS; row++) {
      for (let col = 0; col < TOWN_COLS; col++) {
        const tile = TOWN_MAP[row][col];
        const x = col * ts;
        const y = row * ts;
        const h = tileVariantHash(col, row);

        const grassSprite: AnySpriteId =
          h % 7 === 0 ? 'tile_grass_v2' : h % 3 === 0 ? 'tile_grass_v1' : 'tile_grass';
        const pathSprite: AnySpriteId = h % 3 === 0 ? 'tile_path_v1' : 'tile_path';

        if (tile === 'path') {
          sprites.drawSprite(ctx, pathSprite, x, y, ts, ts);
          this.drawPathCurbs(ctx, x, y, ts, tileAt, col, row);
        } else if (tile === 'water') {
          const wSprite: AnySpriteId = (h + waterFrame) % 2 === 0 ? 'tile_water' : 'tile_water_v1';
          sprites.drawSprite(ctx, wSprite, x, y, ts, ts);
          this.drawWaterShores(ctx, x, y, ts, tileAt, col, row, elapsedSec);
        } else if (tile === 'fountain') {
          sprites.drawSprite(ctx, 'tile_path', x, y, ts, ts);
        } else if (tile === 'tree') {
          sprites.drawSprite(ctx, grassSprite, x, y, ts, ts);
          sprites.drawSprite(ctx, 'tile_forest', x, y, ts, ts);
        } else {
          sprites.drawSprite(ctx, grassSprite, x, y, ts, ts);
        }

        if (tile === 'flower') {
          this.drawFlowerDecor(ctx, x, y, col, row);
        } else if (tile === 'fence') {
          this.drawFenceTile(ctx, x, y);
        } else if (tile === 'door') {
          sprites.drawSprite(ctx, pathSprite, x, y, ts, ts);
          ctx.fillStyle = '#6B3E26';
          ctx.fillRect(x + 9, y + 3, ts - 18, 9);
          ctx.fillStyle = '#D99B52';
          ctx.fillRect(x + 12, y + 5, ts - 24, 4);
        } else if (tile === 'exit_gate') {
          sprites.drawSprite(ctx, pathSprite, x, y, ts, ts);
          ctx.fillStyle = 'rgba(15, 118, 110, 0.86)';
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
    const mailman = getMailmanPose(elapsedSec, ts);
    if (truck) {
      const truckY = 15 * ts + 36;
      ctx.save();
      // El dibujo base mira a la derecha; al entrar/estacionar hacia la izquierda se voltea.
      if (truck.facingLeft) {
        ctx.translate(truck.x + MAIL_TRUCK_WIDTH, 0);
        ctx.scale(-1, 1);
        this.drawMailTruck(ctx, 0, truckY, truck.loadedPackages, truck.doorsOpen);
      } else {
        this.drawMailTruck(ctx, truck.x, truckY, truck.loadedPackages, truck.doorsOpen);
      }
      ctx.restore();

      if (truck.parked) {
        // Revisión policial del camión (desde que salió la noticia)
        if (state.news.some((n) => n.id === 'truck_inspection')) {
          sprites.drawSprite(ctx, 'npc_police', truck.x - 34, truckY + 14, 34, 34);
          ctx.font = '800 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FEF08A';
          ctx.fillText('REVISIÓN', truck.x + MAIL_TRUCK_WIDTH / 2, truckY - 6);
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

    // 2. Buildings (funcionales + vacíos/decorativos con fachadas diferenciadas)
    for (const eb of TOWN_EMPTY_BUILDINGS) {
      const bx = eb.col * ts;
      const by = eb.row * ts;
      const bw = eb.width * ts;
      const bh = eb.height * ts;
      ctx.fillStyle = 'rgba(29, 39, 54, 0.22)';
      ctx.fillRect(bx + 6, by + 10, bw - 8, bh - 2);
      const spriteId = BUILDING_SPRITE_BY_ID[eb.id] ?? eb.spriteId;
      sprites.drawSprite(ctx, spriteId, bx, by, bw, bh);
    }

    const restaurantOpen = isRestaurantUnlocked(state);
    for (const b of TOWN_BUILDINGS) {
      const bx = b.col * ts;
      const by = b.row * ts;
      const bw = b.width * ts;
      const bh = b.height * ts;

      // Sombra proyectada suave
      ctx.fillStyle = 'rgba(29, 39, 54, 0.24)';
      ctx.fillRect(bx + 6, by + 10, bw - 8, bh - 2);

      if (b.id === 'restaurant' && restaurantOpen) {
        sprites.drawSprite(ctx, 'building_restaurant_open', bx, by, bw, bh);
      } else {
        const spriteId = BUILDING_SPRITE_BY_ID[b.id] ?? b.spriteId;
        sprites.drawSprite(ctx, spriteId, bx, by, bw, bh);
      }
    }

    // 2b. Mailboxes con barra recta simple de calor
    const showHeat = state.town.manualDispatches > 0;
    const mailboxes = state.town.mailboxes;
    mailboxes.forEach((mb, idx) => {
      this.drawMailbox(ctx, mb.col * ts, mb.row * ts, ts, mb.heat, mb.lockedCycles > 0, showHeat);
      this.drawMailboxLetters(ctx, mb.col * ts, mb.row * ts, ts, getMailboxLetters(elapsedSec, idx, mailboxes.length));
    });

    // Paquetes reunidos junto a la Oficina de Correo esperando ser cargados al camión
    if (mailman.groundPackages > 0) {
      this.drawGroundMailPackages(ctx, 26.85 * ts, 14.92 * ts, mailman.groundPackages);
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
        y: mailman.y,
        draw: () => this.drawMailman(ctx, mailman, ts, elapsedSec),
      },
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

    // 4b. Micro-VFX ambientales (agua, chimenea, faroles/luciérnagas de noche)
    this.drawAmbientVfx(ctx, ts, state, elapsedSec);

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

    // 6. Indicador discreto en pantalla hacia Carlitos si está fuera de vista en el Paso 1/7
    if (state.tutorialStep === 'talk_carlitos') {
      const carlitos = TOWN_NPCS.find((n) => n.id === 'carlitos');
      if (carlitos) {
        const screenX = Math.round(this.camX) + (carlitos.col + 0.5) * ts;
        const screenY = Math.round(this.camY) + (carlitos.row + 0.5) * ts;
        const margin = 44;
        if (
          screenX < margin ||
          screenX > viewW - margin ||
          screenY < 96 ||
          screenY > viewH - margin
        ) {
          this.drawOffscreenTargetHint(ctx, viewW, viewH, screenX, screenY, 'Carlitos');
        }
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    ts: number,
    state: GameState,
    sprites: SpriteRegistry,
  ): void {
    const playerSize = ts;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(px - 12, py + 12, 24, 5);

    sprites.drawSprite(
      ctx,
      'char_player',
      px - playerSize / 2,
      py - playerSize * 0.65,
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
    const radiusPx = Math.max(1.5, officer.visionRange) * ts;
    const raySteps = 22;
    const tileStep = 0.2;

    let fillColor = 'rgba(100, 116, 139, 0.14)';
    let strokeColor = 'rgba(148, 163, 184, 0.30)';
    if (officer.alertState === 'alert') {
      fillColor = 'rgba(239, 68, 68, 0.22)';
      strokeColor = 'rgba(239, 68, 68, 0.50)';
    } else if (officer.alertState === 'investigate') {
      fillColor = 'rgba(245, 158, 11, 0.18)';
      strokeColor = 'rgba(245, 158, 11, 0.44)';
    }

    const blocksVision = (col: number, row: number): boolean => {
      if (col < 0 || row < 0 || col >= TOWN_COLS || row >= TOWN_ROWS) return true;
      const tile = TOWN_MAP[row][col];
      return tile === 'building' || tile === 'fountain' || tile === 'tree';
    };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, oy);

    for (let i = 0; i <= raySteps; i++) {
      const angle = baseAngle - halfAngle + (2 * halfAngle * i) / raySteps;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let hitDistPx = radiusPx;

      for (let d = tileStep * ts; d <= radiusPx; d += tileStep * ts) {
        const col = Math.floor((ox + cos * d) / ts);
        const row = Math.floor((oy + sin * d) / ts);
        if (blocksVision(col, row)) {
          hitDistPx = Math.max(0, d - tileStep * 0.5 * ts);
          break;
        }
      }
      ctx.lineTo(ox + cos * hitDistPx, oy + sin * hitDistPx);
    }

    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private drawOffscreenTargetHint(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    targetScreenX: number,
    targetScreenY: number,
    label: string,
  ): void {
    const cx = viewW / 2;
    const cy = viewH / 2;
    const angle = Math.atan2(targetScreenY - cy, targetScreenX - cx);
    const padX = 86;
    const topPad = 148;
    const bottomPad = 48;

    const px = Math.max(padX, Math.min(viewW - padX, targetScreenX));
    const py = Math.max(topPad, Math.min(viewH - bottomPad, targetScreenY));
    const arrow =
      Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle))
        ? Math.cos(angle) > 0
          ? '→'
          : '←'
        : Math.sin(angle) > 0
          ? '↓'
          : '↑';
    const text = `${arrow} ${label}`;

    ctx.save();
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    const w = Math.ceil(ctx.measureText(text).width) + 18;
    const h = 26;
    const x = Math.round(px - w / 2);
    const y = Math.round(py - h / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#FDE047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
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
    const size = ts;
    const isWaiting = officer.waitTimer > 0;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(ox - 12, oy + 12, 24, 5);

    sprites.drawSprite(
      ctx,
      'npc_police',
      ox - size / 2,
      oy - size * 0.65,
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
      Math.round(oy + 18),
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
      const by = Math.round(oy - size * 0.72 + badgePulse);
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
      sprites.drawSprite(ctx, npc.spriteId, nx, ny - 2, ts, ts, {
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

    // Contorno suave unificado estilo GBA
    px(4, 1 + bob, 8, 7, '#261C1A');
    px(2, 8 + bob, 12, 5, '#261C1A');
    px(4, 13, 8, 3, '#261C1A');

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
    const colors = ['#E15B8A', '#FACC15', '#FB923C', '#EDE3CE'];
    const c1 = colors[(col + row) % colors.length];
    const c2 = colors[(col * 3 + row) % colors.length];
    // Hojas base suaves
    ctx.fillStyle = '#32633F';
    ctx.fillRect(x + 9, y + 18, 9, 4);
    ctx.fillRect(x + 27, y + 29, 9, 4);
    ctx.fillStyle = '#68A357';
    ctx.fillRect(x + 10, y + 17, 7, 3);
    ctx.fillRect(x + 28, y + 28, 7, 3);
    // Pétalos en cruz + centro dorado
    ctx.fillStyle = c1;
    ctx.fillRect(x + 11, y + 12, 6, 6);
    ctx.fillStyle = c2;
    ctx.fillRect(x + 29, y + 23, 6, 6);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(x + 13, y + 14, 2, 2);
    ctx.fillRect(x + 31, y + 25, 2, 2);
  }

  private drawFenceTile(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const ts = TOWN_TILE_SIZE;
    // Sombra en pasto
    ctx.fillStyle = 'rgba(38, 28, 26, 0.18)';
    ctx.fillRect(x, y + 38, ts, 4);
    // Travesaños con borde oscuro
    ctx.fillStyle = '#4B2B1C';
    ctx.fillRect(x, y + 15, ts, 8);
    ctx.fillRect(x, y + 29, ts, 8);
    ctx.fillStyle = '#8F5834';
    ctx.fillRect(x, y + 16, ts, 5);
    ctx.fillRect(x, y + 30, ts, 5);
    ctx.fillStyle = '#B87B4B';
    ctx.fillRect(x, y + 16, ts, 2);
    ctx.fillRect(x, y + 30, ts, 2);
    // Postes verticales con remate iluminado
    for (const px of [x + 6, x + ts - 14]) {
      ctx.fillStyle = '#4B2B1C';
      ctx.fillRect(px, y + 9, 8, ts - 14);
      ctx.fillStyle = '#8F5834';
      ctx.fillRect(px + 1, y + 10, 6, ts - 17);
      ctx.fillStyle = '#B87B4B';
      ctx.fillRect(px + 1, y + 10, 6, 3);
    }
  }

  private drawPathCurbs(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    tileAt: (c: number, r: number) => TownTileKind | null,
    col: number,
    row: number,
  ): void {
    const n = !isRoadSurface(tileAt(col, row - 1));
    const s = !isRoadSurface(tileAt(col, row + 1));
    const w = !isRoadSurface(tileAt(col - 1, row));
    const e = !isRoadSurface(tileAt(col + 1, row));
    const edgeColor = '#9D896E';
    const rimColor = '#DED0B6';
    if (n) {
      ctx.fillStyle = edgeColor;
      ctx.fillRect(x, y, ts, 2);
      ctx.fillStyle = rimColor;
      ctx.fillRect(x, y + 2, ts, 2);
    }
    if (s) {
      ctx.fillStyle = rimColor;
      ctx.fillRect(x, y + ts - 4, ts, 2);
      ctx.fillStyle = edgeColor;
      ctx.fillRect(x, y + ts - 2, ts, 2);
    }
    if (w) {
      ctx.fillStyle = edgeColor;
      ctx.fillRect(x, y, 2, ts);
      ctx.fillStyle = rimColor;
      ctx.fillRect(x + 2, y, 2, ts);
    }
    if (e) {
      ctx.fillStyle = rimColor;
      ctx.fillRect(x + ts - 4, y, 2, ts);
      ctx.fillStyle = edgeColor;
      ctx.fillRect(x + ts - 2, y, 2, ts);
    }
  }

  private drawWaterShores(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ts: number,
    tileAt: (c: number, r: number) => TownTileKind | null,
    col: number,
    row: number,
    elapsedSec: number,
  ): void {
    const foamPulse = Math.round(Math.sin(elapsedSec * 2.5 + col + row) * 1);
    const bank = '#A68E6B';
    const foam = 'rgba(218, 242, 255, 0.55)';
    const n = tileAt(col, row - 1);
    const s = tileAt(col, row + 1);
    const w = tileAt(col - 1, row);
    const e = tileAt(col + 1, row);
    if (n && n !== 'water') {
      ctx.fillStyle = bank;
      ctx.fillRect(x, y, ts, 4);
      ctx.fillStyle = foam;
      ctx.fillRect(x + 2, y + 4 + foamPulse, ts - 4, 2);
    }
    if (s && s !== 'water') {
      ctx.fillStyle = bank;
      ctx.fillRect(x, y + ts - 4, ts, 4);
      ctx.fillStyle = foam;
      ctx.fillRect(x + 2, y + ts - 6 - foamPulse, ts - 4, 2);
    }
    if (w && w !== 'water') {
      ctx.fillStyle = bank;
      ctx.fillRect(x, y, 4, ts);
      ctx.fillStyle = foam;
      ctx.fillRect(x + 4 + foamPulse, y + 2, 2, ts - 4);
    }
    if (e && e !== 'water') {
      ctx.fillStyle = bank;
      ctx.fillRect(x + ts - 4, y, 4, ts);
      ctx.fillStyle = foam;
      ctx.fillRect(x + ts - 6 - foamPulse, y + 2, 2, ts - 4);
    }
  }

  private drawAmbientVfx(
    ctx: CanvasRenderingContext2D,
    ts: number,
    state: GameState,
    elapsedSec: number,
  ): void {
    ctx.save();

    // 1. Espuma / gotitas de agua en la Fuente Central (cols 18..20, rows 15..17)
    const fx = 19.5 * ts;
    const fy = 16.05 * ts;
    for (let i = 0; i < 6; i++) {
      const phase = (elapsedSec * 1.4 + i * 0.37) % 1;
      const angle = (i / 6) * Math.PI * 2 + elapsedSec * 0.4;
      const dist = 6 + phase * 14;
      const gx = Math.round(fx + Math.cos(angle) * dist);
      const gy = Math.round(fy - Math.sin(phase * Math.PI) * 10 + Math.sin(angle) * dist * 0.45);
      ctx.fillStyle = `rgba(224, 245, 255, ${(1 - phase) * 0.78})`;
      ctx.fillRect(gx, gy, 3, 3);
    }

    // 2. Humo suave saliendo de la chimenea de Tu Casa (col 6..9, row 5..8)
    const chimX = 6 * ts + 37 * 3;
    const chimY = 5 * ts + 4;
    for (let i = 0; i < 4; i++) {
      const p = (elapsedSec * 0.32 + i * 0.25) % 1;
      const sx = Math.round(chimX + Math.sin(elapsedSec * 1.6 + i) * 5 + p * 8);
      const sy = Math.round(chimY - p * 34);
      const size = Math.round(4 + p * 5);
      ctx.fillStyle = `rgba(241, 236, 228, ${(1 - p) * 0.42})`;
      ctx.fillRect(sx, sy, size, size);
    }

    // 3. Faroles en esquinas de Plaza Central + luciérnagas de noche
    const hour = getHourOfDay(state.cycleCount, state.cycleProgress / state.cycleDuration);
    const night = isNightHour(hour);
    const lanternSpots = [
      { col: 17.5, row: 14.5 },
      { col: 21.5, row: 14.5 },
      { col: 17.5, row: 18.2 },
      { col: 21.5, row: 18.2 },
    ];
    for (const spot of lanternSpots) {
      const lx = Math.round(spot.col * ts);
      const ly = Math.round(spot.row * ts);
      if (night) {
        const pulse = 0.22 + 0.05 * Math.sin(elapsedSec * 3 + spot.col);
        ctx.fillStyle = `rgba(253, 224, 71, ${pulse})`;
        ctx.beginPath();
        ctx.arc(lx, ly - 10, 34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#261C1A';
      ctx.fillRect(lx - 2, ly - 12, 4, 15);
      ctx.fillStyle = night ? '#FDE047' : '#CBD5E1';
      ctx.fillRect(lx - 3, ly - 16, 6, 5);
      ctx.fillStyle = '#4B2B1C';
      ctx.fillRect(lx - 4, ly - 17, 8, 2);
    }

    if (night) {
      for (let i = 0; i < 10; i++) {
        const baseC = 4 + ((i * 7) % 31);
        const baseR = 8 + ((i * 5) % 20);
        const wx = baseC * ts + Math.sin(elapsedSec * 0.9 + i * 1.7) * 18;
        const wy = baseR * ts + Math.cos(elapsedSec * 1.1 + i * 2.3) * 14;
        const blink = 0.35 + 0.65 * Math.max(0, Math.sin(elapsedSec * 2.8 + i * 1.9));
        ctx.fillStyle = `rgba(253, 224, 71, ${blink * 0.85})`;
        ctx.fillRect(Math.round(wx), Math.round(wy), 3, 3);
      }
    }

    ctx.restore();
  }

  private drawMailTruck(
    ctx: CanvasRenderingContext2D,
    truckX: number,
    truckY: number,
    loadedPackages: number,
    doorsOpen: boolean,
  ): void {
    // Sombra amplia debajo del camión
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(truckX + 4, truckY + 58, MAIL_TRUCK_WIDTH - 6, 8);

    // Caja de carga grande (94x54)
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(truckX, truckY, 94, 54);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(truckX + 2, truckY + 2, 90, 7);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(truckX, truckY, 94, 54);

    // Franja postal azul y amarilla
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(truckX + 2, truckY + 22, 90, 9);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(truckX + 2, truckY + 31, 90, 4);

    // Compuerta trasera abierta mostrando los paquetes cargados
    if (doorsOpen) {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(truckX + 2, truckY + 10, 28, 42);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(truckX + 2, truckY + 10, 28, 42);
      // Puerta abierta hacia atrás
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(truckX - 8, truckY + 10, 8, 42);
      ctx.strokeRect(truckX - 8, truckY + 10, 8, 42);

      for (let i = 0; i < Math.min(3, loadedPackages); i++) {
        const px = truckX + 5 + (i % 2) * 12;
        const py = truckY + 38 - Math.floor(i / 2) * 12;
        ctx.fillStyle = '#B45309';
        ctx.fillRect(px, py, 11, 11);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(px + 4, py, 3, 11);
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, 11, 11);
      }
    }

    // Cabina delantera (42x46)
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(truckX + 94, truckY + 8, 42, 46);
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(truckX + 96, truckY + 10, 38, 6);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    ctx.strokeRect(truckX + 94, truckY + 8, 42, 46);

    // Parabrisas, espejo y faro
    ctx.fillStyle = '#93C5FD';
    ctx.fillRect(truckX + 106, truckY + 14, 24, 18);
    ctx.fillStyle = '#BAE6FD';
    ctx.fillRect(truckX + 109, truckY + 16, 8, 12);
    ctx.fillStyle = '#475569';
    ctx.fillRect(truckX + 101, truckY + 17, 3, 8);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(truckX + 132, truckY + 38, 4, 8);
    // Defensa trasera y delantera
    ctx.fillStyle = '#64748B';
    ctx.fillRect(truckX - 2, truckY + 51, 8, 5);
    ctx.fillRect(truckX + 131, truckY + 50, 7, 5);

    // Ruedas grandes con rines
    for (const wx of [13, 56, 108]) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(truckX + wx, truckY + 49, 18, 15);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(truckX + wx + 5, truckY + 53, 8, 7);
    }
  }

  /** Paquetes reunidos en la acera junto a la Oficina de Correo antes de subirse al camión. */
  private drawGroundMailPackages(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    count: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const px = Math.round(x + i * 14);
      const py = Math.round(y + (i % 2) * 3);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.fillRect(px + 1, py + 11, 12, 3);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(px, py, 12, 11);
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(px + 4, py, 4, 11);
      ctx.strokeStyle = '#451A03';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px, py, 12, 11);
    }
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

  /** Cartero que camina por el pueblo vaciando buzones y cargando paquetes en el camión. */
  private drawMailman(
    ctx: CanvasRenderingContext2D,
    pose: MailmanPose,
    ts: number,
    elapsedSec: number,
  ): void {
    const w = ts * 0.44;
    const h = w * 1.55;
    const x = Math.round(pose.x - w / 2);
    const y = Math.round(pose.y - h);
    const bob = pose.walking ? Math.round(Math.sin(elapsedSec * 10) * 1.8) : 0;
    const stride = pose.walking ? Math.round(Math.sin(elapsedSec * 10) * 2.5) : 0;
    const top = y + bob;

    // Sombra
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(x - 1, Math.round(pose.y) - 2, w + 2, 4);
    // Piernas animadas al caminar
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x + w * 0.2, top + w * 1.1 + Math.max(0, stride), w * 0.22, w * 0.45);
    ctx.fillRect(x + w * 0.58, top + w * 1.1 + Math.max(0, -stride), w * 0.22, w * 0.45);
    // Uniforme azul
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(x, top + w * 0.5, w, w * 0.65);
    // Cabeza y gorra
    ctx.fillStyle = '#F5C9A0';
    ctx.fillRect(x + w * 0.2, top + w * 0.12, w * 0.6, w * 0.42);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(x + w * 0.12, top, w * 0.76, w * 0.16);
    // Bolso de cartas
    const bagX = pose.facingLeft ? x + w * 0.72 : x - w * 0.12;
    ctx.fillStyle = '#92400E';
    ctx.fillRect(bagX, top + w * 0.7, w * 0.4, w * 0.35);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bagX + w * 0.05, top + w * 0.64, w * 0.28, w * 0.1);

    // Paquete en manos mientras lo lleva hacia el camión
    if (pose.carryingPackage) {
      const pkgX = pose.facingLeft ? x - 11 : x + w - 1;
      const pkgY = top + w * 0.58;
      ctx.fillStyle = '#B45309';
      ctx.fillRect(pkgX, pkgY, 12, 10);
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(pkgX + 4, pkgY, 4, 10);
      ctx.strokeStyle = '#451A03';
      ctx.lineWidth = 1;
      ctx.strokeRect(pkgX, pkgY, 12, 10);
    }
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

/** Duración de pausa del cartero en cada buzón (s). */
export const MAILMAN_VISIT_SEC = 2.5;
/** Duración de la ronda de recolección caminando por los 6 buzones (s). */
export const MAILMAN_COLLECT_END_SEC = 64;
/** Fin de la entrada del camión desde el puente hasta la Oficina de Correo (s). */
export const MAIL_TRUCK_ARRIVE_END_SEC = 74;
/** Cantidad de paquetes que el cartero carga en el camión en cada visita. */
export const MAIL_TRUCK_PACKAGES = 3;
/** Duración de cada viaje ida+vuelta cargando 1 paquete (s). */
export const MAIL_PACKAGE_LOAD_SEC = 6;
/** Fin de la carga de los 3 paquetes (s). */
export const MAIL_TRUCK_LOAD_END_SEC =
  MAIL_TRUCK_ARRIVE_END_SEC + MAIL_TRUCK_PACKAGES * MAIL_PACKAGE_LOAD_SEC;
/** Pausa tras cerrar compuerta antes de arrancar (s). */
export const MAIL_TRUCK_DOOR_CLOSE_END_SEC = MAIL_TRUCK_LOAD_END_SEC + 2;
/** Fin de la salida del camión por el puente derecho (s). */
export const MAIL_TRUCK_DEPART_END_SEC = MAIL_TRUCK_DOOR_CLOSE_END_SEC + 10;
/** Ciclo completo del cartero y camión de correo (s): ~2 minutos entre llegadas. */
export const MAIL_TRUCK_PERIOD_SEC = 110;
export const MAIL_TRUCK_WIDTH = 136;
export const MAIL_TRUCK_HEIGHT = 68;

export interface MailTruckPose {
  x: number;
  parked: boolean;
  facingLeft: boolean;
  loadedPackages: number;
  doorsOpen: boolean;
}

export interface MailmanPose {
  x: number;
  y: number;
  carryingPackage: boolean;
  walking: boolean;
  facingLeft: boolean;
  phase: 'collecting' | 'waiting' | 'loading' | 'idle';
  loadedPackages: number;
  groundPackages: number;
}

interface MailmanWaypoint {
  col: number;
  row: number;
  mailboxIdx?: number;
}

interface MailmanSegment {
  t0: number;
  t1: number;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  walking: boolean;
}

// Ruta continua exclusivamente sobre tiles caminables de calles y plaza (0 teletransporte).
const MAILMAN_WAYPOINTS: ReadonlyArray<MailmanWaypoint> = [
  { col: 27.8, row: 15.1 }, // Oficina de Correo
  { col: 31.5, row: 15.1 },
  { col: 32.2, row: 12.5, mailboxIdx: 5 }, // mb_parque (Buzón Río)
  { col: 31.5, row: 8.8 },
  { col: 24.5, row: 8.5, mailboxIdx: 2 }, // mb_este (Buzón Tech)
  { col: 9.5, row: 8.5, mailboxIdx: 0 }, // mb_norte (Buzón Norte)
  { col: 4.5, row: 8.8 },
  { col: 4.5, row: 15.2, mailboxIdx: 4 }, // mb_oeste (Buzón Oeste)
  { col: 14.2, row: 15.5 },
  { col: 14.2, row: 18.2, mailboxIdx: 1 }, // mb_plaza (Buzón Fuente)
  { col: 14.2, row: 22.5 },
  { col: 18.2, row: 22.5 },
  { col: 18.2, row: 28.2, mailboxIdx: 3 }, // mb_sur (Buzón Sur)
  { col: 31.5, row: 28.5 },
  { col: 31.5, row: 15.1 },
  { col: 27.8, row: 15.1 }, // De regreso a la Oficina de Correo
];

function buildMailmanTimeline(): { segments: MailmanSegment[]; visitTimes: number[] } {
  const distances: number[] = [];
  let totalDist = 0;
  let pauseCount = 0;
  for (let i = 0; i < MAILMAN_WAYPOINTS.length - 1; i++) {
    const a = MAILMAN_WAYPOINTS[i];
    const b = MAILMAN_WAYPOINTS[i + 1];
    const d = Math.hypot(b.col - a.col, b.row - a.row);
    distances.push(d);
    totalDist += d;
    if (b.mailboxIdx !== undefined) pauseCount++;
  }

  const totalWalkSec = Math.max(1, MAILMAN_COLLECT_END_SEC - pauseCount * MAILMAN_VISIT_SEC);
  const segments: MailmanSegment[] = [];
  const visitTimes: number[] = Array(6).fill(0);
  let cursor = 0;

  for (let i = 0; i < MAILMAN_WAYPOINTS.length - 1; i++) {
    const a = MAILMAN_WAYPOINTS[i];
    const b = MAILMAN_WAYPOINTS[i + 1];
    const walkSec = totalDist > 0 ? totalWalkSec * (distances[i] / totalDist) : 0;
    segments.push({
      t0: cursor,
      t1: cursor + walkSec,
      fromCol: a.col,
      fromRow: a.row,
      toCol: b.col,
      toRow: b.row,
      walking: true,
    });
    cursor += walkSec;

    if (b.mailboxIdx !== undefined) {
      visitTimes[b.mailboxIdx] = cursor + MAILMAN_VISIT_SEC * 0.5;
      segments.push({
        t0: cursor,
        t1: cursor + MAILMAN_VISIT_SEC,
        fromCol: b.col,
        fromRow: b.row,
        toCol: b.col,
        toRow: b.row,
        walking: false,
      });
      cursor += MAILMAN_VISIT_SEC;
    }
  }
  return { segments, visitTimes };
}

const { segments: MAILMAN_SEGMENTS, visitTimes: MAILBOX_VISIT_TIMES } = buildMailmanTimeline();

function normalizeMailCyclePhase(t: number): number {
  return ((t % MAIL_TRUCK_PERIOD_SEC) + MAIL_TRUCK_PERIOD_SEC) % MAIL_TRUCK_PERIOD_SEC;
}

function getPackageLoadingCounts(phase: number): {
  loadedPackages: number;
  groundPackages: number;
  carryingPackage: boolean;
} {
  if (phase < MAILMAN_COLLECT_END_SEC) {
    // Va juntando paquetes conforme vacía buzones (0..3).
    const collected = Math.min(
      MAIL_TRUCK_PACKAGES,
      Math.floor((phase / MAILMAN_COLLECT_END_SEC) * MAIL_TRUCK_PACKAGES),
    );
    return { loadedPackages: 0, groundPackages: collected, carryingPackage: false };
  }
  if (phase < MAIL_TRUCK_ARRIVE_END_SEC) {
    return { loadedPackages: 0, groundPackages: MAIL_TRUCK_PACKAGES, carryingPackage: false };
  }
  if (phase < MAIL_TRUCK_LOAD_END_SEC) {
    const elapsedLoad = phase - MAIL_TRUCK_ARRIVE_END_SEC;
    const trip = Math.min(
      MAIL_TRUCK_PACKAGES - 1,
      Math.floor(elapsedLoad / MAIL_PACKAGE_LOAD_SEC),
    );
    const local = elapsedLoad - trip * MAIL_PACKAGE_LOAD_SEC;
    if (local < 3.0) {
      return {
        loadedPackages: trip,
        groundPackages: MAIL_TRUCK_PACKAGES - trip - 1,
        carryingPackage: true,
      };
    }
    return {
      loadedPackages: trip + 1,
      groundPackages: MAIL_TRUCK_PACKAGES - trip - 1,
      carryingPackage: false,
    };
  }
  if (phase < MAIL_TRUCK_DEPART_END_SEC) {
    return { loadedPackages: MAIL_TRUCK_PACKAGES, groundPackages: 0, carryingPackage: false };
  }
  return { loadedPackages: 0, groundPackages: 0, carryingPackage: false };
}

/**
 * Posición y carga del camión de correo en px, o null si está fuera del pueblo.
 * Solo arranca y se marcha cuando el cartero termina de cargarle los 3 paquetes.
 */
export function getMailTruckPose(t: number, ts: number): MailTruckPose | null {
  const phase = normalizeMailCyclePhase(t);
  if (phase < MAILMAN_COLLECT_END_SEC || phase >= MAIL_TRUCK_DEPART_END_SEC) {
    return null;
  }

  const outside = 40 * ts;
  const stop = 25.5 * ts;
  const { loadedPackages } = getPackageLoadingCounts(phase);

  if (phase < MAIL_TRUCK_ARRIVE_END_SEC) {
    const p = (phase - MAILMAN_COLLECT_END_SEC) / (MAIL_TRUCK_ARRIVE_END_SEC - MAILMAN_COLLECT_END_SEC);
    return {
      x: outside + (stop - outside) * p,
      parked: false,
      facingLeft: true,
      loadedPackages: 0,
      doorsOpen: false,
    };
  }
  if (phase < MAIL_TRUCK_DOOR_CLOSE_END_SEC) {
    return {
      x: stop,
      parked: true,
      facingLeft: true,
      loadedPackages,
      doorsOpen: phase < MAIL_TRUCK_LOAD_END_SEC + 1,
    };
  }
  const departSpan = MAIL_TRUCK_DEPART_END_SEC - MAIL_TRUCK_DOOR_CLOSE_END_SEC;
  const p = (phase - MAIL_TRUCK_DOOR_CLOSE_END_SEC) / departSpan;
  return {
    x: stop + (outside - stop) * p,
    parked: false,
    facingLeft: false,
    loadedPackages: MAIL_TRUCK_PACKAGES,
    doorsOpen: false,
  };
}

/** Posición y estado animado continuo del cartero (sin teletransportación). */
export function getMailmanPose(t: number, ts: number): MailmanPose {
  const phase = normalizeMailCyclePhase(t);
  const { loadedPackages, groundPackages, carryingPackage } = getPackageLoadingCounts(phase);

  if (phase < MAILMAN_COLLECT_END_SEC) {
    for (const seg of MAILMAN_SEGMENTS) {
      if (phase <= seg.t1 || seg === MAILMAN_SEGMENTS[MAILMAN_SEGMENTS.length - 1]) {
        const span = Math.max(0.0001, seg.t1 - seg.t0);
        const alpha = seg.walking ? Math.max(0, Math.min(1, (phase - seg.t0) / span)) : 0;
        const col = seg.fromCol + (seg.toCol - seg.fromCol) * alpha;
        const row = seg.fromRow + (seg.toRow - seg.fromRow) * alpha;
        return {
          x: col * ts,
          y: row * ts,
          carryingPackage: false,
          walking: seg.walking,
          facingLeft: seg.toCol < seg.fromCol - 0.05,
          phase: 'collecting',
          loadedPackages,
          groundPackages,
        };
      }
    }
  }

  const officeCol = 27.8;
  const officeRow = 15.1;
  const truckRearCol = 28.55;
  const truckRearRow = 16.05;

  if (phase >= MAIL_TRUCK_ARRIVE_END_SEC && phase < MAIL_TRUCK_LOAD_END_SEC) {
    const elapsedLoad = phase - MAIL_TRUCK_ARRIVE_END_SEC;
    const trip = Math.min(
      MAIL_TRUCK_PACKAGES - 1,
      Math.floor(elapsedLoad / MAIL_PACKAGE_LOAD_SEC),
    );
    const local = elapsedLoad - trip * MAIL_PACKAGE_LOAD_SEC;

    if (local < 2.5) {
      const p = local / 2.5;
      return {
        x: (officeCol + (truckRearCol - officeCol) * p) * ts,
        y: (officeRow + (truckRearRow - officeRow) * p) * ts,
        carryingPackage: true,
        walking: true,
        facingLeft: false,
        phase: 'loading',
        loadedPackages,
        groundPackages,
      };
    }
    if (local < 3.5) {
      return {
        x: truckRearCol * ts,
        y: truckRearRow * ts,
        carryingPackage,
        walking: false,
        facingLeft: true,
        phase: 'loading',
        loadedPackages,
        groundPackages,
      };
    }
    const p = (local - 3.5) / 2.5;
    return {
      x: (truckRearCol + (officeCol - truckRearCol) * p) * ts,
      y: (truckRearRow + (officeRow - truckRearRow) * p) * ts,
      carryingPackage: false,
      walking: true,
      facingLeft: true,
      phase: 'loading',
      loadedPackages,
      groundPackages,
    };
  }

  return {
    x: officeCol * ts,
    y: officeRow * ts,
    carryingPackage: false,
    walking: false,
    facingLeft: false,
    phase: phase < MAIL_TRUCK_DEPART_END_SEC ? 'waiting' : 'idle',
    loadedPackages,
    groundPackages,
  };
}

/** Cartas en el buzón idx: se vacían justo cuando pasa el cartero y suben hasta 3 antes de la siguiente ronda. */
export function getMailboxLetters(t: number, idx: number, count: number): number {
  const visitAt =
    MAILBOX_VISIT_TIMES[idx] ??
    ((idx + 0.5) / Math.max(1, count)) * MAILMAN_COLLECT_END_SEC;
  const sinceVisit = normalizeMailCyclePhase(t - visitAt);
  return Math.min(3, Math.floor((sinceVisit / MAIL_TRUCK_PERIOD_SEC) * 4));
}
