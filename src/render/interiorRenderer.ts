import { INTERIOR_TILE_SIZE } from '../simulation/constants';
import {
  type FarmTileKind,
  type InteriorPropVisual,
  getInteriorDimensions,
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

    const dims = getInteriorDimensions(interior.kind);
    const ts = INTERIOR_TILE_SIZE;
    const rawRoomW = dims.cols * ts;
    const rawRoomH = dims.rows * ts;
    const availW = Math.max(320, viewW - 48);
    const availH = Math.max(240, viewH - 136);
    const fitScale = Math.min(1, availW / rawRoomW, availH / rawRoomH);
    const roomW = rawRoomW * fitScale;
    const roomH = rawRoomH * fitScale;
    const offsetX = Math.round((viewW - roomW) / 2);
    const offsetY = Math.max(92, Math.round((viewH - roomH) / 2) + 16);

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
    ctx.fillText(room.title, viewW / 2, Math.max(76, offsetY - 14));

    ctx.translate(offsetX, offsetY);
    ctx.scale(fitScale, fitScale);

    // Outer shadow recto
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-8, -8, rawRoomW + 16, rawRoomH + 16);

    // 1. Tiles (tileMap rural para pollito_farm, o paredes/pisos/salida dinámicos)
    for (let row = 0; row < dims.rows; row++) {
      for (let col = 0; col < dims.cols; col++) {
        const x = col * ts;
        const y = row * ts;
        const farmTile = room.tileMap?.[row]?.[col];

        if (farmTile && room.tileMap) {
          this.drawFarmTile(ctx, farmTile, col, row, x, y, ts, room.tileMap);
          continue;
        }

        const isExit = room.exitTiles.some((t) => t.col === col && t.row === row);
        if (isExit) {
          ctx.fillStyle = room.floorColor;
          ctx.fillRect(x, y, ts, ts);
          ctx.fillStyle = '#B45309';
          ctx.fillRect(x + 4, y + 8, ts - 8, ts - 14);
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(x + 8, y + 12, ts - 16, ts - 22);
        } else if (isInteriorTileWalkable(col, row, interior.kind)) {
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

      // Solo etiqueta corta con cápsula legible sobre cualquier suelo o terreno rural
      const cx = sx + ts / 2;
      ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelW = Math.ceil(ctx.measureText(station.label).width) + 8;
      const labelX = Math.round(cx - labelW / 2);
      const labelY = sy + ts + 2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fillRect(labelX, labelY, labelW, 13);
      ctx.fillStyle = isHighlighted ? '#6EE7B7' : '#F8FAFC';
      ctx.fillText(station.label, cx, labelY + 7);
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
        ctx.fillStyle = '#7BAE57';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#6A9C48';
        ctx.fillRect(x + 8 + hash * 4, y + 10, 4, 3);
        ctx.fillRect(x + 30 - hash * 2, y + 36, 4, 3);
        ctx.fillStyle = '#92C36D';
        ctx.fillRect(x + 14, y + 26 + (hash % 3) * 3, 3, 4);
        break;
      }

      case 'dirt_path': {
        ctx.fillStyle = '#C79E74';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#B58B62';
        ctx.fillRect(x + 6 + hash * 4, y + 12, 6, 4);
        ctx.fillRect(x + 32 - hash * 3, y + 38, 5, 4);
        ctx.fillStyle = '#D9B68E';
        ctx.fillRect(x + 20, y + 22 + (hash % 4) * 3, 4, 3);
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
        ctx.fillStyle = '#7C2D12';
        ctx.fillRect(x, y, ts, ts);
        // Tejado / listones de madera del galpón
        ctx.fillStyle = '#991B1B';
        ctx.fillRect(x, y + 4, ts, ts - 14);
        ctx.fillStyle = '#57321A';
        ctx.fillRect(x, y + ts - 10, ts, 10);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(x + 2, y + 10, ts - 4, 3);
        ctx.fillRect(x + 2, y + 24, ts - 4, 3);
        break;
      }

      case 'fence': {
        // Pasto de base bajo la cerca de madera
        ctx.fillStyle = '#7BAE57';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = '#6A9C48';
        ctx.fillRect(x + 10, y + 36, 5, 3);
        const hasLeft = tileMap[row]?.[col - 1] === 'fence';
        const hasRight = tileMap[row]?.[col + 1] === 'fence';
        const hasUp = tileMap[row - 1]?.[col] === 'fence';
        const hasDown = tileMap[row + 1]?.[col] === 'fence';

        // Travesaños horizontales
        ctx.fillStyle = '#92400E';
        const railLeft = hasLeft ? x : x + 16;
        const railRight = hasRight ? x + ts : x + ts - 16;
        ctx.fillRect(railLeft, y + 18, railRight - railLeft, 6);
        ctx.fillRect(railLeft, y + 32, railRight - railLeft, 6);
        ctx.fillStyle = '#B45309';
        ctx.fillRect(railLeft, y + 19, railRight - railLeft, 2);
        ctx.fillRect(railLeft, y + 33, railRight - railLeft, 2);

        // Conexiones verticales si la cerca sube/baja
        if (hasUp) {
          ctx.fillStyle = '#78350F';
          ctx.fillRect(x + 23, y, 10, 26);
        }
        if (hasDown) {
          ctx.fillStyle = '#78350F';
          ctx.fillRect(x + 23, y + 24, 10, ts - 24);
        }

        // Poste central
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
        // Paja suelta de corral
        ctx.fillStyle = '#D97706';
        ctx.fillRect(x + 12, y + 36, 7, 2);
        ctx.fillRect(x + 34, y + 16, 6, 2);
        break;
      }

      case 'shade_cloth': {
        // Sustrato oscuro debajo de polisombra agrícola negra
        ctx.fillStyle = '#4A3728';
        ctx.fillRect(x, y, ts, ts);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
        ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);
        // Trama cruzada de polisombra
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
        // Postes metálicos en esquinas del invernadero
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

      case 'cow':
        // Montón de heno dorado a la derecha
        px(11, 9, 4, 5, '#D97706');
        px(12, 8, 2, 4, '#F59E0B');
        // Cuerpo blanco manchado de la vaca
        px(2, 6, 9, 6, '#F8FAFC');
        px(4, 7, 3, 3, '#1E293B');
        px(8, 8, 2, 3, '#334155');
        // Cabeza, cuernos y hocico rosado
        px(1, 4, 4, 4, '#F8FAFC');
        px(1, 3, 1, 1, '#FDE68A');
        px(4, 3, 1, 1, '#FDE68A');
        px(1, 7, 4, 2, '#FDA4AF');
        px(2, 5, 1, 1, '#0F172A');
        // Patas y cola
        px(3, 12, 2, 3, '#E2E8F0');
        px(8, 12, 2, 3, '#E2E8F0');
        px(11, 7, 1, 3, '#475569');
        break;

      case 'well':
        // Base circular/octogonal de piedra
        px(3, 8, 10, 6, '#64748B');
        px(4, 7, 8, 2, '#94A3B8');
        // Agua profunda
        px(5, 8, 6, 2, '#0284C7');
        px(6, 8, 3, 1, '#38BDF8');
        // Postes y techo rústico
        px(4, 3, 1, 5, '#78350F');
        px(11, 3, 1, 5, '#78350F');
        px(2, 2, 12, 2, '#92400E');
        px(4, 1, 8, 1, '#B45309');
        // Balde colgante
        px(7, 4, 1, 3, '#CBD5E1');
        px(6, 6, 3, 2, '#A16207');
        break;

      case 'compost':
        // Cajón de madera ventilado
        px(2, 5, 12, 9, '#78350F');
        px(3, 6, 10, 7, '#57321A');
        px(2, 8, 12, 1, '#92400E');
        px(2, 11, 12, 1, '#92400E');
        // Sustrato orgánico y brotes verdes
        px(3, 4, 10, 3, '#3F2E21');
        px(4, 3, 4, 2, '#4D7C0F');
        px(9, 4, 3, 1, '#65A30D');
        px(6, 5, 2, 1, '#D97706');
        break;

      case 'mushroom_bed':
        // Cama elevada de madera con sustrato húmedo
        px(1, 5, 14, 9, '#78350F');
        px(2, 6, 12, 7, '#3F2E21');
        // Filas de hongos cultivados
        px(3, 7, 2, 2, '#F8FAFC');
        px(7, 7, 2, 2, '#FDE68A');
        px(11, 7, 2, 2, '#F8FAFC');
        px(4, 10, 2, 2, '#CA8A04');
        px(8, 10, 2, 2, '#F8FAFC');
        px(11, 10, 2, 2, '#FDE68A');
        break;

      case 'table':
        // Mesa de madera para selección
        px(2, 5, 12, 4, '#B45309');
        px(2, 5, 12, 1, '#D97706');
        px(3, 9, 2, 5, '#78350F');
        px(11, 9, 2, 5, '#78350F');
        // Canasta y hongos clasificados encima
        px(4, 3, 4, 3, '#F59E0B');
        px(9, 4, 2, 2, '#F8FAFC');
        px(11, 4, 2, 2, '#CA8A04');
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
