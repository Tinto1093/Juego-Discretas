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
  POLLITO_NODE_ID,
} from './constants';
import {
  buildNpcDialogue,
  getNodeById,
  upgradeNodeInInterior,
} from './engine';
import { getBiomeBonusForNode, getCell, getMushroomSpecForTerrain } from './map';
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
  | 'inspect_prop'
  | 'exit';

export type InteriorPropVisual =
  | 'bed'
  | 'fridge'
  | 'poster'
  | 'server'
  | 'coffee'
  | 'locker'
  | 'board'
  | 'crate'
  | 'bucket'
  | 'scale';

export interface InteriorStation {
  id: string;
  label: string;
  sublabel: string;
  col: number;
  row: number;
  action: InteriorStationAction;
  accentColor: string;
  subtitle?: string;
  description?: string;
  propVisual?: InteriorPropVisual;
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

export function enterNodeEnvironment(state: GameState, nodeId: NodeId): boolean {
  const node = getNodeById(state, nodeId);
  if (!node || !node.discovered) {
    return false;
  }

  state.currentNodeId = node.id;
  state.selectedNodeId = node.id;

  if (node.environmentKind === 'town') {
    state.interior = null;
    state.viewMode = 'town';
    state.previousViewMode = 'town';
    state.statusMessage =
      state.tutorialStep === 'talk_carlitos'
        ? 'Estás en Pueblo Capicúa. Habla con Carlitos (E) para descubrir a tu primer proveedor.'
        : 'Entraste a Pueblo Capicúa. Habla con Carlitos o usa los buzones.';
    return true;
  }

  enterInterior(state, node.environmentKind, node.id);
  if (node.id === POLLITO_NODE_ID && state.tutorialStep === 'visit_pollito') {
    state.tutorialStep = 'connect_network';
    state.statusMessage =
      'Llegaste a Finca de Pollito. Habla con Pollito o regresa al Mapa [Tab] para conectar la red.';
  }
  return true;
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
  if (nodeId) {
    state.currentNodeId = nodeId;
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
          {
            id: 'prop_bed',
            label: 'Cama',
            sublabel: 'Descanso pendiente',
            col: 1,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#7C2D12',
            propVisual: 'bed',
            subtitle: 'Tu Casa',
            description:
              'Cama sin tender: dormir ocho horas es un lujo incompatible con optimizar rutas de flujo máximo.',
          },
          {
            id: 'prop_poster',
            label: 'Mapa Pared',
            sublabel: 'Notas del valle',
            col: 6,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#B45309',
            propVisual: 'poster',
            subtitle: 'Tu Casa',
            description:
              'Un póster del Valle lleno de chinchetas rojas. Si viene visita, dices que es tu ruta de ciclomontañismo.',
          },
          {
            id: 'prop_fridge',
            label: 'Nevera',
            sublabel: 'Provisiones',
            col: 8,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#0F766E',
            propVisual: 'fridge',
            subtitle: 'Tu Casa',
            description:
              'Solo queda café recalentado, agua con gas y un frasco de Caquita etiquetado como "champiñón laminado".',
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
          {
            id: 'prop_poster_pony',
            label: 'Póster Pony',
            sublabel: 'Decoración dev',
            col: 1,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#7C3AED',
            propVisual: 'poster',
            subtitle: 'Cuarto Tech',
            description:
              'Póster holográfico de poni morada con firma de Carlitos: "La amistad es mágica, el cifrado PGP más".',
          },
          {
            id: 'prop_server',
            label: 'Rack Casero',
            sublabel: 'Nodos .onion',
            col: 4,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#0EA5E9',
            propVisual: 'server',
            subtitle: 'Cuarto Tech',
            description:
              'Tres routers amarrados con cinta negra y refrigerados por un ventilador de escritorio al máximo.',
          },
          {
            id: 'prop_coffee_dev',
            label: 'Termo Café',
            sublabel: 'Combustible nocturno',
            col: 8,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#92400E',
            propVisual: 'coffee',
            subtitle: 'Cuarto Tech',
            description:
              'Café tan espeso que podría levantar un servidor caído sin reiniciar el sistema.',
          },
        ],
      };

    case 'post_office':
      return {
        kind,
        title: 'Estación de Vigilancia',
        subtitle: `Sospecha en buzones: ${state.town.suspicion}%`,
        floorColor: '#E5DDD0',
        wallColor: '#1E3A5F',
        stations: [
          {
            id: 'post_counter',
            label: 'Oficial Vargas',
            sublabel: 'Los envíos ahora van por buzones',
            col: 4,
            row: 2,
            action: 'dispatch_post',
            accentColor: '#1E3A5F',
          },
          {
            id: 'prop_board_police',
            label: 'Tablón Pistas',
            sublabel: 'Mapa de buzones',
            col: 1,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#B91C1C',
            propVisual: 'board',
            subtitle: 'Comisaría',
            description:
              'Un corcho lleno de hilos rojos entre los buzones del pueblo. Por suerte todavía no tienen tu foto en el centro.',
          },
          {
            id: 'prop_locker',
            label: 'Casillero',
            sublabel: 'Archivos locales',
            col: 8,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#334155',
            propVisual: 'locker',
            subtitle: 'Comisaría',
            description:
              'Expedientes empolvados, donas de ayer y un folleto que dice "Cómo distinguir un portobello".',
          },
          {
            id: 'prop_coffee_police',
            label: 'Cafetera',
            sublabel: 'Turno nocturno',
            col: 7,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#78350F',
            propVisual: 'coffee',
            subtitle: 'Comisaría',
            description:
              'Mientras Vargas hace fila en la cafetera, tus envíos rotan tranquilos por los buzones del río.',
          },
        ],
      };

    case 'pollito_farm': {
      const qLvl = node?.qualityLevel ?? 0;
      const cLvl = node?.capacityLevel ?? 0;
      const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (qLvl + 1);
      const cCost = NODE_CAPACITY_UPGRADE_BASE_COST * (cLvl + 1);
      const qualitySub =
        qLvl >= MAX_NODE_UPGRADE_LEVEL
          ? `Nivel máx. (${qLvl}/${MAX_NODE_UPGRADE_LEVEL})`
          : `Nv.${qLvl} -> Nv.${qLvl + 1} (+${NODE_QUALITY_STEP}% cal · $${qCost})`;
      const capSub =
        cLvl >= MAX_NODE_UPGRADE_LEVEL
          ? `Nivel máx. (${cLvl}/${MAX_NODE_UPGRADE_LEVEL})`
          : `Nv.${cLvl} -> Nv.${cLvl + 1} (+${NODE_CAPACITY_STEP} cap · $${cCost})`;

      return {
        kind,
        title: 'Finca de Pollito (Proveedor)',
        subtitle: 'Bosque Oeste · Hongo Caquita (30% cal. · +2 cap. salida)',
        floorColor: '#DFD8C4',
        wallColor: '#5C4028',
        stations: [
          {
            id: 'pollito_npc',
            label: 'Pollito (Cosechar)',
            sublabel: `+4 hongos frescos (${POLLITO_BASE_QUALITY}%)`,
            col: 2,
            row: 2,
            action: 'collect_pollito',
            accentColor: '#2D7D5B',
            spriteId: 'char_pollito',
          },
          {
            id: 'station_quality',
            label: 'Potrero / Sustrato',
            sublabel: qualitySub,
            col: 5,
            row: 2,
            action: 'upgrade_quality',
            accentColor: '#CA8A04',
            spriteId: 'item_mushroom_raw',
          },
          {
            id: 'station_capacity',
            label: 'Bodega de Despacho',
            sublabel: capSub,
            col: 7,
            row: 2,
            action: 'upgrade_capacity',
            accentColor: '#2563EB',
          },
          {
            id: 'prop_bucket',
            label: 'Balde Abono',
            sublabel: 'Fórmula secreta',
            col: 1,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#4D7C0F',
            propVisual: 'bucket',
            subtitle: 'Finca de Pollito',
            description:
              'La mezcla orgánica de Pollito. Huele a establo concentrado, pero los hongos brotan en tiempo récord.',
          },
          {
            id: 'prop_crate_farm',
            label: 'Cajas Tomate',
            sublabel: 'Camuflaje rural',
            col: 8,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#92400E',
            propVisual: 'crate',
            subtitle: 'Finca de Pollito',
            description:
              'Guacales estampados con "Tomates Orgánicos del Valle" para pasar cualquier retén sin preguntas.',
          },
        ],
      };
    }

    case 'source':
    case 'dryer':
    case 'packer': {
      const qLvl = node?.qualityLevel ?? 0;
      const cLvl = node?.capacityLevel ?? 0;
      const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (qLvl + 1);
      const cCost = NODE_CAPACITY_UPGRADE_BASE_COST * (cLvl + 1);
      const cell = node ? getCell(state.map, node.col, node.row) : undefined;
      const biome = node && cell ? getBiomeBonusForNode(cell.terrain, node.kind) : null;
      const mushroom =
        kind === 'source' && cell ? getMushroomSpecForTerrain(cell.terrain) : null;
      const subtitle = mushroom
        ? `${mushroom.biomeName} · Hongo ${mushroom.name} (${mushroom.baseQuality}% cal., ×${mushroom.priceMultiplier} precio, peso ×${mushroom.transportWeightFactor})`
        : biome?.label ?? 'Interior operativo de instalación';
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
        subtitle,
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
          {
            id: 'prop_scale_node',
            label: 'Báscula',
            sublabel: 'Control de peso',
            col: 1,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#475569',
            propVisual: 'scale',
            subtitle: nodeLabel,
            description:
              'Báscula digital calibrada al miligramo. Según la factura de compra, es para pesar "té de manzanilla".',
          },
          {
            id: 'prop_crate_node',
            label: 'Estiba',
            sublabel: 'Lote en espera',
            col: 8,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#A16207',
            propVisual: 'crate',
            subtitle: nodeLabel,
            description:
              'Cajas apiladas con código de barras falso. Listas para salir por la siguiente arista de la red.',
          },
          {
            id: 'prop_board_node',
            label: 'Hoja Turno',
            sublabel: 'Bitácora local',
            col: 1,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#0F766E',
            propVisual: 'board',
            subtitle: nodeLabel,
            description:
              'Bitácora de turno: "Si el secadero huele a bosque después de llover, nadie pregunte; es aromaterapia".',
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
          {
            id: 'prop_scale_market',
            label: 'Balanza',
            sublabel: 'Control vitrina',
            col: 4,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#0F766E',
            propVisual: 'scale',
            subtitle: nodeLabel,
            description:
              'Balanza de mostrador impecable: aquí cada gramo cuenta para sostener el precio gourmet.',
          },
          {
            id: 'prop_crate_market',
            label: 'Cajas Sello',
            sublabel: 'Listo despacho',
            col: 8,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#B45309',
            propVisual: 'crate',
            subtitle: nodeLabel,
            description:
              'Pedidos sellados con etiqueta ecológica y remitente corporativo de fachada impecable.',
          },
          {
            id: 'prop_coffee_market',
            label: 'Mostrador Café',
            sublabel: 'Cortesía local',
            col: 1,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#78350F',
            propVisual: 'coffee',
            subtitle: nodeLabel,
            description:
              'Café de cortesía para distraer a cualquier inspector curioso mientras salen las entregas.',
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

  let bestFunctional: { station: InteriorStation; dist: number } | null = null;
  let bestProp: { station: InteriorStation; dist: number } | null = null;

  for (const station of room.stations) {
    const cx = station.col + 0.5;
    const cy = station.row + 0.5;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist > maxDist) continue;

    if (station.action === 'inspect_prop') {
      if (!bestProp || dist < bestProp.dist) {
        bestProp = { station, dist };
      }
    } else if (!bestFunctional || dist < bestFunctional.dist) {
      bestFunctional = { station, dist };
    }
  }

  if (bestFunctional) return bestFunctional.station;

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

  if (bestProp) return bestProp.station;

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
      state.activeDialogue = buildNpcDialogue(state, 'pollito');
      return { handled: true };

    case 'inspect_mushrooms':
      state.statusMessage =
        state.town.rawMushrooms > 0
          ? `Llevas ${state.town.rawMushrooms} hongos frescos (${state.town.rawQuality}% calidad). Regístralos con Carlitos.`
          : 'La cesta está lista. Habla con Pollito para recoger un lote fresco.';
      return { handled: true };

    case 'register_carlitos':
      state.activeDialogue = buildNpcDialogue(state, 'carlitos');
      return { handled: true };

    case 'open_carlitos_pc':
      state.carlitosPcOpen = true;
      state.statusMessage = 'PC de Carlitos abierta.';
      return { handled: true, openCarlitosPc: true };

    case 'dispatch_post':
      state.activeDialogue = buildNpcDialogue(state, 'police');
      return { handled: true };

    case 'inspect_desk': {
      const text = `Notas: Reputación ${state.reputation.toFixed(1)}★ (meta restaurante: 4.0★) · Lotes despachados: ${state.town.manualDispatches}.`;
      state.statusMessage = text;
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: 'Escritorio / Notas',
        subtitle: 'Tu Casa',
        spriteId: 'node_house',
        text,
        options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
      };
      return { handled: true };
    }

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
      const text =
        node.kind === 'market'
          ? `${node.label}: Calidad Nv.${node.qualityLevel} · Calidad de red ${state.analysis.productQuality}% · Venta $${state.analysis.effectiveSalePrice.toFixed(1)}/u.`
          : `${node.label}: Calidad Nv.${node.qualityLevel} · Capacidad Nv.${node.capacityLevel} · Flujo máx ${state.analysis.maxFlow}.`;
      const spriteId =
        node.kind === 'market'
          ? 'node_post_market'
          : node.kind === 'dryer'
            ? 'node_dryer'
            : node.kind === 'packer'
              ? 'node_packer'
              : 'node_farm';
      state.statusMessage = text;
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: `Tablero · ${node.label}`,
        subtitle: 'Métricas del nodo',
        spriteId,
        text,
        options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
      };
      return { handled: true };
    }

    case 'inspect_prop': {
      const text = station.description ?? station.sublabel;
      state.statusMessage = text;
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: station.label,
        subtitle: station.subtitle ?? 'Inspección interior',
        spriteId: station.spriteId ?? 'node_house',
        text,
        options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
      };
      return { handled: true };
    }

    case 'exit':
      exitInterior(state);
      return { handled: true, exited: true };
  }
}
