import type { NodeId } from '../core/graph';
import {
  INTERIOR_COLS,
  INTERIOR_ROWS,
  MAX_NODE_UPGRADE_LEVEL,
  NODE_CAPACITY_STEP,
  NODE_CAPACITY_UPGRADE_BASE_COST,
  NODE_QUALITY_STEP,
  NODE_QUALITY_UPGRADE_BASE_COST,
  NODE_SPECS,
  POLLITO_BASE_QUALITY,
} from './constants';
import {
  collectFromPollito,
  dispatchAtPostOffice,
  getNodeById,
  registerOrderWithCarlitos,
  upgradeNodeInInterior,
} from './engine';
import type { Direction, GameState, InteriorKind } from './state';

export type InteriorStationAction =
  | 'collect_pollito'
  | 'inspect_mushrooms'
  | 'register_carlitos'
  | 'open_carlitos_pc'
  | 'dispatch_post'
  | 'inspect_desk'
  | 'upgrade_quality'
  | 'upgrade_capacity'
  | 'inspect_node'
  | 'exit';

export interface InteriorStation {
  id: string;
  label: string;
  sublabel: string;
  col: number;
  row: number;
  action: InteriorStationAction;
  accentColor: string;
  spriteId?:
    | 'char_carlitos'
    | 'char_pollito'
    | 'item_mushroom_raw'
    | 'item_mushroom_packed';
}

export interface InteriorRoomDef {
  kind: InteriorKind;
  title: string;
  subtitle: string;
  floorColor: string;
  wallColor: string;
  stations: InteriorStation[];
}

export const INTERIOR_EXIT_TILES: ReadonlyArray<{ col: number; row: number }> = [
  { col: 4, row: 6 },
  { col: 5, row: 6 },
];

export function isInteriorTileWalkable(col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= INTERIOR_COLS || row >= INTERIOR_ROWS) {
    return false;
  }
  if (row === 6 && (col === 4 || col === 5)) {
    return true;
  }
  return col >= 1 && col <= INTERIOR_COLS - 2 && row >= 1 && row <= INTERIOR_ROWS - 2;
}

export function enterInterior(
  state: GameState,
  kind: InteriorKind,
  nodeId: NodeId | null = null,
): void {
  const returnView: 'town' | 'network' =
    state.viewMode === 'network' ? 'network' : 'town';

  if (state.viewMode !== 'interior') {
    state.previousViewMode = returnView;
  }

  state.viewMode = 'interior';
  state.interior = {
    kind,
    nodeId,
    returnView,
    playerX: 4.5,
    playerY: 5.2,
    facing: 'up',
    walkPhase: 0,
    isMoving: false,
  };

  const room = getInteriorRoomDef(kind, state);
  state.statusMessage = `Entraste a ${room.title}. Acércate a una estación y pulsa E, o sal por la alfombra.`;
}

export function exitInterior(state: GameState): void {
  const targetView = state.interior?.returnView ?? state.previousViewMode ?? 'town';
  state.interior = null;
  state.viewMode = targetView;
  state.statusMessage =
    targetView === 'network'
      ? 'Regresaste al mapa de red logística.'
      : 'Saliste al pueblo.';
}

export function getInteriorRoomDef(kind: InteriorKind, state: GameState): InteriorRoomDef {
  const node = state.interior?.nodeId ? getNodeById(state, state.interior.nodeId) : undefined;
  const nodeLabel = node ? `${NODE_SPECS[node.kind].name} (${node.label})` : NODE_SPECS[kind as keyof typeof NODE_SPECS]?.name ?? 'Instalación';

  switch (kind) {
    case 'player_house':
      return {
        kind,
        title: 'Tu Casa',
        subtitle: 'Centro de notas y reputación del emprendimiento',
        floorColor: '#EADBC8',
        wallColor: '#6B4F3B',
        stations: [
          {
            id: 'desk',
            label: 'Escritorio / Notas',
            sublabel: `Rep ${state.reputation.toFixed(1)}★ · Presupuesto $${state.budget}`,
            col: 4,
            row: 2,
            action: 'inspect_desk',
            accentColor: '#9A3412',
          },
        ],
      };

    case 'carlitos_house':
      return {
        kind,
        title: 'Casa de Carlitos',
        subtitle: 'Desarrollo web, registro de pedidos y árbol DAG',
        floorColor: '#DCE4EE',
        wallColor: '#334155',
        stations: [
          {
            id: 'carlitos_npc',
            label:
              state.town.rawMushrooms > 0
                ? `Registrar ${state.town.rawMushrooms} hongos`
                : 'Hablar con Carlitos',
            sublabel: 'Subir lote al catálogo',
            col: 2,
            row: 2,
            action: 'register_carlitos',
            accentColor: '#2563EB',
            spriteId: 'char_carlitos',
          },
          {
            id: 'carlitos_pc',
            label: 'PC de Carlitos',
            sublabel: 'Abrir plataforma web y mejoras DAG',
            col: 7,
            row: 2,
            action: 'open_carlitos_pc',
            accentColor: '#7C3AED',
          },
        ],
      };

    case 'post_office':
      return {
        kind,
        title: 'Oficina de Correo',
        subtitle: 'Despacho manual de pedidos registrados',
        floorColor: '#E5DDD0',
        wallColor: '#7F1D1D',
        stations: [
          {
            id: 'post_counter',
            label:
              state.town.registeredOrders > 0
                ? `Despachar ${state.town.registeredOrders} pedidos`
                : 'Mostrador de Correo',
            sublabel: 'Envío manual sin cadena logística',
            col: 4,
            row: 2,
            action: 'dispatch_post',
            accentColor: '#B91C1C',
            spriteId: 'item_mushroom_packed',
          },
        ],
      };

    case 'pollito_farm':
      return {
        kind,
        title: 'Granja de Pollito',
        subtitle: `Cosecha silvestre base (${POLLITO_BASE_QUALITY}% calidad)`,
        floorColor: '#DFD8C4',
        wallColor: '#5C4028',
        stations: [
          {
            id: 'pollito_npc',
            label: 'Recoger lote de Pollito',
            sublabel: `+4 hongos frescos (${POLLITO_BASE_QUALITY}%)`,
            col: 2,
            row: 2,
            action: 'collect_pollito',
            accentColor: '#2D7D5B',
            spriteId: 'char_pollito',
          },
          {
            id: 'mushroom_basket',
            label: 'Cesta de Hongos',
            sublabel: `En mochila: ${state.town.rawMushrooms} uds`,
            col: 7,
            row: 2,
            action: 'inspect_mushrooms',
            accentColor: '#CA8A04',
            spriteId: 'item_mushroom_raw',
          },
        ],
      };

    case 'source':
    case 'dryer':
    case 'packer': {
      const qLvl = node?.qualityLevel ?? 0;
      const cLvl = node?.capacityLevel ?? 0;
      const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (qLvl + 1);
      const cCost = NODE_CAPACITY_UPGRADE_BASE_COST * (cLvl + 1);
      const qualitySub =
        qLvl >= MAX_NODE_UPGRADE_LEVEL
          ? `Nivel máximo (${qLvl}/${MAX_NODE_UPGRADE_LEVEL})`
          : `Nv.${qLvl} -> Nv.${qLvl + 1} (+${NODE_QUALITY_STEP}% cal · $${qCost})`;
      const capSub =
        cLvl >= MAX_NODE_UPGRADE_LEVEL
          ? `Nivel máximo (${cLvl}/${MAX_NODE_UPGRADE_LEVEL})`
          : `Nv.${cLvl} -> Nv.${cLvl + 1} (+${NODE_CAPACITY_STEP} cap · $${cCost})`;

      return {
        kind,
        title: nodeLabel,
        subtitle: 'Interior operativo de instalación',
        floorColor: '#E2E4E0',
        wallColor: '#2F3E46',
        stations: [
          {
            id: 'station_quality',
            label: 'Estación Calidad',
            sublabel: qualitySub,
            col: 2,
            row: 2,
            action: 'upgrade_quality',
            accentColor: '#2D7D5B',
            spriteId: kind === 'packer' ? 'item_mushroom_packed' : 'item_mushroom_raw',
          },
          {
            id: 'station_capacity',
            label: 'Estación Capacidad',
            sublabel: capSub,
            col: 5,
            row: 2,
            action: 'upgrade_capacity',
            accentColor: '#2563EB',
          },
          {
            id: 'station_board',
            label: 'Tablero del Nodo',
            sublabel: `Calidad red ${state.analysis.productQuality}% · Flujo ${state.analysis.maxFlow}`,
            col: 7,
            row: 3,
            action: 'inspect_node',
            accentColor: '#C27824',
          },
        ],
      };
    }

    case 'market': {
      const qLvl = node?.qualityLevel ?? 0;
      const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (qLvl + 1);
      const qualitySub =
        qLvl >= MAX_NODE_UPGRADE_LEVEL
          ? `Nivel máximo (${qLvl}/${MAX_NODE_UPGRADE_LEVEL})`
          : `Nv.${qLvl} -> Nv.${qLvl + 1} (+${NODE_QUALITY_STEP}% cal · $${qCost})`;

      return {
        kind,
        title: nodeLabel,
        subtitle: 'Sala de entrega y control de vitrina',
        floorColor: '#EFE6DD',
        wallColor: '#7F1D1D',
        stations: [
          {
            id: 'station_quality',
            label: 'Estación Calidad',
            sublabel: qualitySub,
            col: 2,
            row: 2,
            action: 'upgrade_quality',
            accentColor: '#2D7D5B',
            spriteId: 'item_mushroom_packed',
          },
          {
            id: 'station_board',
            label: 'Tablero del Nodo',
            sublabel: `Precio $${state.analysis.effectiveSalePrice.toFixed(1)} · Cal ${state.analysis.productQuality}%`,
            col: 7,
            row: 2,
            action: 'inspect_node',
            accentColor: '#C83E3B',
          },
        ],
      };
    }
  }
}

function canOccupyInteriorPos(x: number, y: number): boolean {
  const halfW = 0.28;
  const halfH = 0.28;
  const minCol = Math.floor(x - halfW);
  const maxCol = Math.floor(x + halfW);
  const minRow = Math.floor(y - halfH);
  const maxRow = Math.floor(y + halfH);

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (!isInteriorTileWalkable(c, r)) {
        return false;
      }
    }
  }
  return true;
}

function directionFromVector(dx: number, dy: number, fallback: Direction): Direction {
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'up' : 'down';
}

export function moveInteriorPlayer(
  state: GameState,
  dx: number,
  dy: number,
  dtSeconds: number,
): { exited: boolean } {
  const interior = state.interior;
  if (!interior || state.viewMode !== 'interior') {
    return { exited: false };
  }

  const mag = Math.hypot(dx, dy);
  if (mag < 1e-4 || dtSeconds <= 0) {
    interior.isMoving = false;
    return { exited: false };
  }

  const speedTilesPerSec = 4.2;
  const nx = dx / mag;
  const ny = dy / mag;
  const stepX = nx * speedTilesPerSec * dtSeconds;
  const stepY = ny * speedTilesPerSec * dtSeconds;

  interior.facing = directionFromVector(nx, ny, interior.facing);

  let moved = false;
  const nextX = interior.playerX + stepX;
  if (canOccupyInteriorPos(nextX, interior.playerY)) {
    interior.playerX = nextX;
    moved = true;
  }

  const nextY = interior.playerY + stepY;
  if (canOccupyInteriorPos(interior.playerX, nextY)) {
    interior.playerY = nextY;
    moved = true;
  }

  interior.isMoving = moved;
  if (moved) {
    interior.walkPhase = (interior.walkPhase + dtSeconds * 8) % 4;
  }

  if (interior.playerY >= 5.78 && interior.playerX >= 3.9 && interior.playerX <= 6.1) {
    exitInterior(state);
    return { exited: true };
  }

  return { exited: false };
}

export function getNearbyInteriorStation(state: GameState): InteriorStation | null {
  const interior = state.interior;
  if (!interior) return null;

  const room = getInteriorRoomDef(interior.kind, state);
  const px = interior.playerX;
  const py = interior.playerY;
  const maxDist = 1.45;

  let best: { station: InteriorStation; dist: number } | null = null;
  for (const station of room.stations) {
    const cx = station.col + 0.5;
    const cy = station.row + 0.5;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { station, dist };
    }
  }

  if (best) return best.station;

  // Exit mat prompt if standing right by the exit
  const exitDist = Math.hypot(px - 5.0, py - 6.0);
  if (exitDist <= 1.25) {
    return {
      id: 'exit_mat',
      label: 'Salir',
      sublabel: 'Volver afuera [Esc]',
      col: 4,
      row: 6,
      action: 'exit',
      accentColor: '#475569',
    };
  }

  return null;
}

export function interactInInterior(state: GameState): {
  handled: boolean;
  openCarlitosPc?: boolean;
  exited?: boolean;
} {
  const interior = state.interior;
  if (!interior) return { handled: false };

  const station = getNearbyInteriorStation(state);
  if (!station) return { handled: false };

  switch (station.action) {
    case 'collect_pollito':
      collectFromPollito(state);
      return { handled: true };

    case 'inspect_mushrooms':
      state.statusMessage =
        state.town.rawMushrooms > 0
          ? `Llevas ${state.town.rawMushrooms} hongos frescos (${state.town.rawQuality}% calidad). Regístralos con Carlitos.`
          : 'La cesta está lista. Habla con Pollito para recoger un lote fresco.';
      return { handled: true };

    case 'register_carlitos':
      registerOrderWithCarlitos(state);
      return { handled: true };

    case 'open_carlitos_pc':
      state.carlitosPcOpen = true;
      state.statusMessage = 'PC de Carlitos abierta: desbloquea mejoras del árbol web (DAG) y revisa reseñas.';
      return { handled: true, openCarlitosPc: true };

    case 'dispatch_post':
      dispatchAtPostOffice(state);
      return { handled: true };

    case 'inspect_desk':
      state.statusMessage = `Notas: Reputación ${state.reputation.toFixed(1)}★ (meta restaurante: 4.0★) · Lotes despachados: ${state.town.manualDispatches}.`;
      return { handled: true };

    case 'upgrade_quality':
      if (!interior.nodeId) {
        state.statusMessage = 'No hay un nodo de red vinculado a esta sala.';
        return { handled: true };
      }
      upgradeNodeInInterior(state, interior.nodeId, 'quality');
      return { handled: true };

    case 'upgrade_capacity':
      if (!interior.nodeId) {
        state.statusMessage = 'No hay un nodo de red vinculado a esta sala.';
        return { handled: true };
      }
      upgradeNodeInInterior(state, interior.nodeId, 'capacity');
      return { handled: true };

    case 'inspect_node': {
      const node = interior.nodeId ? getNodeById(state, interior.nodeId) : undefined;
      if (!node) {
        state.statusMessage = 'Tablero sin nodo asignado.';
        return { handled: true };
      }
      state.statusMessage =
        node.kind === 'market'
          ? `${node.label}: Calidad Nv.${node.qualityLevel} · Calidad de red ${state.analysis.productQuality}% · Venta $${state.analysis.effectiveSalePrice.toFixed(1)}/u.`
          : `${node.label}: Calidad Nv.${node.qualityLevel} · Capacidad Nv.${node.capacityLevel} · Flujo máx ${state.analysis.maxFlow}.`;
      return { handled: true };
    }

    case 'exit':
      exitInterior(state);
      return { handled: true, exited: true };
  }
}
