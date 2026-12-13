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
  getHourOfDay,
  isNightHour,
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
  | 'open_map'
  | 'open_player_app'
  | 'locked_door'
  | 'sleep'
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
  | 'scale'
  | 'cow'
  | 'well'
  | 'compost'
  | 'mushroom_bed'
  | 'table'
  | 'plant'
  | 'bookshelf'
  | 'sofa'
  | 'lamp'
  | 'wall_map'
  | 'dining_table'
  | 'kitchen_counter'
  | 'locked_door';

export type HouseTileKind =
  | 'wall'
  | 'bedroom_floor'
  | 'living_floor'
  | 'kitchen_floor'
  | 'locked_floor'
  | 'locked_door'
  | 'exit';

export const PLAYER_HOUSE_COLS = 14;
export const PLAYER_HOUSE_ROWS = 10;
export const PLAYER_HOUSE_EXIT_TILES: ReadonlyArray<{ col: number; row: number }> = [
  { col: 6, row: 9 },
  { col: 7, row: 9 },
];

const HOUSE_CHAR_TO_TILE: Record<string, HouseTileKind> = {
  W: 'wall',
  B: 'bedroom_floor',
  f: 'living_floor',
  k: 'kitchen_floor',
  p: 'locked_floor',
  L: 'locked_door',
  E: 'exit',
};

const PLAYER_HOUSE_TEMPLATE: readonly string[] = [
  'WWWWWWWWWWWWWW',
  'WBBBBWfffWpppW',
  'WBBBBWfffWpppW',
  'WBBBBWfffWpppW',
  'WBBBBWfffWWLWW',
  'WWBBWWfffffffW',
  'WffffffffkkkkW',
  'WffffffffkkkkW',
  'WffffffffkkkkW',
  'WWWWWWEEWWWWWW',
];

export const PLAYER_HOUSE_MAP: ReadonlyArray<ReadonlyArray<HouseTileKind>> =
  PLAYER_HOUSE_TEMPLATE.map((rowStr) =>
    Array.from(rowStr, (ch) => HOUSE_CHAR_TO_TILE[ch] ?? 'living_floor'),
  );

export type FarmTileKind =
  | 'grass'
  | 'dirt_path'
  | 'barn_floor'
  | 'barn_wall'
  | 'fence'
  | 'corral_mud'
  | 'shade_cloth'
  | 'water_well'
  | 'exit';

export const POLLITO_FARM_COLS = 14;
export const POLLITO_FARM_ROWS = 9;
export const POLLITO_FARM_EXIT_TILES: ReadonlyArray<{ col: number; row: number }> = [
  { col: 6, row: 8 },
  { col: 7, row: 8 },
];

const FARM_CHAR_TO_TILE: Record<string, FarmTileKind> = {
  F: 'fence',
  B: 'barn_wall',
  b: 'barn_floor',
  s: 'shade_cloth',
  m: 'corral_mud',
  '.': 'dirt_path',
  g: 'grass',
  w: 'water_well',
  E: 'exit',
};

const POLLITO_FARM_TEMPLATE: readonly string[] = [
  'FFFFFFFFFFFFFF',
  'FBBBBBssssFmmF',
  'FBbbbBssssFmmF',
  'FBbbbBssssFmmF',
  'FBBbBB....mmmF',
  'Fg........FFFF',
  'Fggggg....wggF',
  'Fggggg..gggggF',
  'FFFFFFEEFFFFFF',
];

export const POLLITO_FARM_MAP: ReadonlyArray<ReadonlyArray<FarmTileKind>> =
  POLLITO_FARM_TEMPLATE.map((rowStr) =>
    Array.from(rowStr, (ch) => FARM_CHAR_TO_TILE[ch] ?? 'grass'),
  );

export interface InteriorStation {
  id: string;
  label: string;
  sublabel: string;
  col: number;
  row: number;
  width?: number;
  height?: number;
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
  cols: number;
  rows: number;
  exitTiles: ReadonlyArray<{ col: number; row: number }>;
  tileMap?: ReadonlyArray<ReadonlyArray<FarmTileKind>>;
  houseTileMap?: ReadonlyArray<ReadonlyArray<HouseTileKind>>;
  stations: InteriorStation[];
}

export const INTERIOR_EXIT_TILES: ReadonlyArray<{ col: number; row: number }> = [
  { col: 4, row: 6 },
  { col: 5, row: 6 },
];

export function getInteriorDimensions(kind: InteriorKind): {
  cols: number;
  rows: number;
  exitTiles: ReadonlyArray<{ col: number; row: number }>;
} {
  if (kind === 'pollito_farm') {
    return {
      cols: POLLITO_FARM_COLS,
      rows: POLLITO_FARM_ROWS,
      exitTiles: POLLITO_FARM_EXIT_TILES,
    };
  }
  if (kind === 'player_house') {
    return {
      cols: PLAYER_HOUSE_COLS,
      rows: PLAYER_HOUSE_ROWS,
      exitTiles: PLAYER_HOUSE_EXIT_TILES,
    };
  }
  return {
    cols: INTERIOR_COLS,
    rows: INTERIOR_ROWS,
    exitTiles: INTERIOR_EXIT_TILES,
  };
}

export function isInteriorTileWalkable(
  col: number,
  row: number,
  kind?: InteriorKind,
): boolean {
  if (kind === 'pollito_farm') {
    if (col < 0 || row < 0 || col >= POLLITO_FARM_COLS || row >= POLLITO_FARM_ROWS) {
      return false;
    }
    const tile = POLLITO_FARM_MAP[row][col];
    return (
      tile === 'grass' ||
      tile === 'dirt_path' ||
      tile === 'barn_floor' ||
      tile === 'corral_mud' ||
      tile === 'shade_cloth' ||
      tile === 'exit'
    );
  }

  if (kind === 'player_house') {
    if (col < 0 || row < 0 || col >= PLAYER_HOUSE_COLS || row >= PLAYER_HOUSE_ROWS) {
      return false;
    }
    const tile = PLAYER_HOUSE_MAP[row][col];
    return (
      tile === 'bedroom_floor' ||
      tile === 'living_floor' ||
      tile === 'kitchen_floor' ||
      tile === 'exit'
    );
  }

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
      'Llegaste a Finca de Polla Joven. Habla con Polla Joven o pulsa [M] para volver al Mapa y conectar la red.';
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

  const spawn =
    kind === 'pollito_farm'
      ? { playerX: 7.0, playerY: 7.2 }
      : kind === 'player_house'
        ? { playerX: 6.5, playerY: 8.1 }
        : { playerX: 4.5, playerY: 5.2 };

  state.viewMode = 'interior';
  state.interior = {
    kind,
    nodeId,
    returnView,
    playerX: spawn.playerX,
    playerY: spawn.playerY,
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
    case 'player_house': {
      const hasCargo = state.town.rawMushrooms > 0 || state.town.registeredOrders > 0;
      const appUnlocked = Boolean(getNodeById(state, POLLITO_NODE_ID)?.discovered);
      return {
        kind,
        title: 'Tu Casa',
        subtitle: 'Tu cuarto, sala, cocina y cuarto cerrado de tus padres',
        floorColor: '#EADBC8',
        wallColor: '#6B4F3B',
        cols: PLAYER_HOUSE_COLS,
        rows: PLAYER_HOUSE_ROWS,
        exitTiles: PLAYER_HOUSE_EXIT_TILES,
        houseTileMap: PLAYER_HOUSE_MAP,
        stations: [
          // --- TU CUARTO (arriba izquierda, 4×4 + umbral) ---
          {
            id: 'wall_map',
            label: 'Mapa del Valle [M]',
            sublabel: 'Abrir mapa de red',
            col: 2,
            row: 0,
            width: 2,
            height: 1,
            action: 'open_map',
            accentColor: '#2563EB',
            propVisual: 'wall_map',
          },
          {
            id: 'prop_bed',
            label: 'Cama',
            sublabel: 'Dormir (de noche)',
            col: 1,
            row: 1,
            width: 1,
            height: 2,
            action: 'sleep',
            accentColor: '#7C2D12',
            propVisual: 'bed',
            subtitle: 'Tu Cuarto',
            description:
              'Cama de una plaza con cobija térmica: dormir ocho horas es un lujo incompatible con optimizar rutas de flujo máximo.',
          },
          {
            id: 'desk',
            label: appUnlocked ? 'Escritorio · Mi App' : 'Escritorio / Notas',
            sublabel: appUnlocked
              ? hasCargo
                ? `Publicar/vender (${state.town.rawMushrooms} crudos · ${state.town.registeredOrders} web)`
                : `Tienda activa · Rep ${state.reputation.toFixed(1)}★`
              : 'Habla con Carlitos primero',
            col: 3,
            row: 2,
            width: 2,
            height: 1,
            action: 'open_player_app',
            accentColor: appUnlocked ? '#7C3AED' : '#9A3412',
          },
          {
            id: 'prop_lamp_home',
            label: 'Lámpara',
            sublabel: 'Luz cálida',
            col: 4,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#D97706',
            propVisual: 'lamp',
            subtitle: 'Tu Cuarto',
            description:
              'Una lámpara de pie con pantalla de tela que mantiene tu cuarto acogedor hasta a las 3 a.m.',
          },
          // --- CUARTO DE TUS PADRES (arriba derecha, inaccesible) ---
          {
            id: 'parents_door',
            label: 'Cuarto de tus padres',
            sublabel: 'Cerrado con llave',
            col: 11,
            row: 4,
            width: 1,
            height: 1,
            action: 'locked_door',
            accentColor: '#7F1D1D',
            propVisual: 'locked_door',
            subtitle: 'Cerrado con seguro',
            description:
              'Cuarto de tus padres: cerrado con doble pasador. Mejor no molestar ni dejar olor a sustrato cerca de esa puerta.',
          },
          // --- SALA, COMEDOR Y COCINA (más del doble que tu cuarto) ---
          {
            id: 'prop_bookshelf_home',
            label: 'Estantería',
            sublabel: 'Libros y apuntes',
            col: 6,
            row: 1,
            width: 2,
            height: 1,
            action: 'inspect_prop',
            accentColor: '#92400E',
            propVisual: 'bookshelf',
            subtitle: 'Sala Principal',
            description:
              'Libros de grafos, cuadernos con fórmulas de Dijkstra y una novela vieja de emprendimiento.',
          },
          {
            id: 'prop_sofa_home',
            label: 'Sofá',
            sublabel: 'Sala',
            col: 2,
            row: 7,
            width: 3,
            height: 1,
            action: 'inspect_prop',
            accentColor: '#B45309',
            propVisual: 'sofa',
            subtitle: 'Sala Principal',
            description:
              'Sofá grande de tres puestos junto a la alfombra. Ideal para pensar cómo evitar el corte mínimo.',
          },
          {
            id: 'prop_dining_table',
            label: 'Comedor',
            sublabel: 'Mesa familiar',
            col: 6,
            row: 6,
            width: 2,
            height: 1,
            action: 'inspect_prop',
            accentColor: '#8B5A2B',
            propVisual: 'dining_table',
            subtitle: 'Comedor',
            description:
              'La mesa de la familia. Aquí prometes que tu negocio online es "solo una página de tés artesanales".',
          },
          {
            id: 'prop_kitchen_counter',
            label: 'Cocina / Café',
            sublabel: 'Barra principal',
            col: 10,
            row: 6,
            width: 2,
            height: 1,
            action: 'inspect_prop',
            accentColor: '#78350F',
            propVisual: 'kitchen_counter',
            subtitle: 'Cocina',
            description:
              'Mesón de cocina con cafetera encendida y frascos de especias totalmente inocentes.',
          },
          {
            id: 'prop_fridge',
            label: 'Nevera',
            sublabel: 'Provisiones',
            col: 12,
            row: 6,
            width: 1,
            height: 2,
            action: 'inspect_prop',
            accentColor: '#0F766E',
            propVisual: 'fridge',
            subtitle: 'Cocina',
            description:
              'Solo queda café recalentado, agua con gas y un frasco de Caquita etiquetado como "champiñón laminado".',
          },
          {
            id: 'prop_plant_home',
            label: 'Planta',
            sublabel: 'Decoración',
            col: 1,
            row: 8,
            action: 'inspect_prop',
            accentColor: '#15803D',
            propVisual: 'plant',
            subtitle: 'Sala Principal',
            description:
              'Una monstera bien cuidada. El único cultivo legal y oficialmente aceptado de esta casa.',
          },
          {
            id: 'prop_plant_hall',
            label: 'Maceta',
            sublabel: 'Pasillo',
            col: 8,
            row: 5,
            action: 'inspect_prop',
            accentColor: '#15803D',
            propVisual: 'plant',
            subtitle: 'Sala Principal',
            description:
              'Un helecho cerca del pasillo que tapa el cable Ethernet que corre hacia tu cuarto.',
          },
        ],
      };
    }

    case 'carlitos_house':
      return {
        kind,
        title: 'Casa de Carlitos',
        subtitle: 'Desarrollo web, registro de pedidos y árbol DAG',
        floorColor: '#DCE4EE',
        wallColor: '#334155',
        cols: INTERIOR_COLS,
        rows: INTERIOR_ROWS,
        exitTiles: INTERIOR_EXIT_TILES,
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
          {
            id: 'prop_bookshelf_dev',
            label: 'Estantería',
            sublabel: 'Manga y código',
            col: 6,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#6366F1',
            propVisual: 'bookshelf',
            subtitle: 'Cuarto Tech',
            description:
              'Tomos de algoritmos, stickers de Linux y dos figuras coleccionables de ponis moradas.',
          },
          {
            id: 'prop_sofa_dev',
            label: 'Sofá Gamer',
            sublabel: 'Zona chill',
            col: 1,
            row: 4,
            action: 'inspect_prop',
            accentColor: '#7C3AED',
            propVisual: 'sofa',
            subtitle: 'Cuarto Tech',
            description:
              'Cojines morados hundidos después de 48 horas seguidas depurando el carrito de la tienda.',
          },
          {
            id: 'prop_plant_dev',
            label: 'Planta LED',
            sublabel: 'Decoración',
            col: 8,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#22D3EE',
            propVisual: 'plant',
            subtitle: 'Cuarto Tech',
            description:
              'Una suculenta iluminada solo por la luz RGB de los servidores de Carlitos.',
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
        cols: INTERIOR_COLS,
        rows: INTERIOR_ROWS,
        exitTiles: INTERIOR_EXIT_TILES,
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
          {
            id: 'prop_bookshelf_police',
            label: 'Archivos',
            sublabel: 'Normativa',
            col: 3,
            row: 1,
            action: 'inspect_prop',
            accentColor: '#1E3A5F',
            propVisual: 'bookshelf',
            subtitle: 'Comisaría',
            description:
              'Carpetas amarillas con el código municipal y un diccionario de hongos silvestres sin abrir.',
          },
          {
            id: 'prop_plant_police',
            label: 'Maceta',
            sublabel: 'Recepción',
            col: 1,
            row: 4,
            action: 'inspect_prop',
            accentColor: '#15803D',
            propVisual: 'plant',
            subtitle: 'Comisaría',
            description:
              'Un helecho de plástico que lleva diez años en la comisaría recibiendo más cariño que los expedientes.',
          },
          {
            id: 'prop_lamp_police',
            label: 'Lámpara',
            sublabel: 'Oficina',
            col: 8,
            row: 4,
            action: 'inspect_prop',
            accentColor: '#D97706',
            propVisual: 'lamp',
            subtitle: 'Comisaría',
            description:
              'Ilumina la esquina de los archivos y le da aire de serie policiaca al turno de noche.',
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
        title: 'Finca de Polla Joven (Proveedor)',
        subtitle: 'Bosque Oeste · Hongo Caquita (30% cal. · +2 cap. salida)',
        floorColor: '#86B668',
        wallColor: '#5C4028',
        cols: POLLITO_FARM_COLS,
        rows: POLLITO_FARM_ROWS,
        exitTiles: POLLITO_FARM_EXIT_TILES,
        tileMap: POLLITO_FARM_MAP,
        stations: [
          {
            id: 'pollito_npc',
            label: 'Polla Joven (Cosechar)',
            sublabel: `+4 hongos frescos (${POLLITO_BASE_QUALITY}%)`,
            col: 7,
            row: 2,
            action: 'collect_pollito',
            accentColor: '#2D7D5B',
            spriteId: 'char_pollito',
          },
          {
            id: 'station_quality',
            label: 'Sustrato / Calidad',
            sublabel: qualitySub,
            col: 6,
            row: 2,
            action: 'upgrade_quality',
            accentColor: '#CA8A04',
            spriteId: 'item_mushroom_raw',
          },
          {
            id: 'station_capacity',
            label: 'Granero / Despacho',
            sublabel: capSub,
            col: 4,
            row: 2,
            action: 'upgrade_capacity',
            accentColor: '#2563EB',
          },
          {
            id: 'prop_selection_table',
            label: 'Mesa Selección',
            sublabel: 'Clasificación de lote',
            col: 2,
            row: 2,
            action: 'inspect_prop',
            accentColor: '#92400E',
            propVisual: 'table',
            subtitle: 'Galpón de Madera · Finca de Polla Joven',
            description:
              'Mesa de madera cepillada bajo techo: aquí separan los sombreros frescos de Caquita antes de pasar a secado.',
          },
          {
            id: 'prop_mushroom_beds',
            label: 'Camas Polisombra',
            sublabel: 'Cultivo húmedo',
            col: 9,
            row: 2,
            action: 'inspect_prop',
            accentColor: '#15803D',
            propVisual: 'mushroom_bed',
            subtitle: 'Polisombra · Finca de Polla Joven',
            description:
              'Camas elevadas bajo polisombra negra para mantener humedad constante. Polla Joven jura que es "vivero de helechos".',
          },
          {
            id: 'prop_cows',
            label: 'Vacas del Corral',
            sublabel: 'Estiércol orgánico',
            col: 11,
            row: 2,
            action: 'inspect_prop',
            accentColor: '#78350F',
            propVisual: 'cow',
            subtitle: 'Corral Cercado · Finca de Polla Joven',
            description:
              'Dos vacas tranquilas rumiando pasto. Gracias a su "aporte orgánico diario", la variedad Caquita nunca falla.',
          },
          {
            id: 'prop_bucket',
            label: 'Balde Abono',
            sublabel: 'Fórmula secreta',
            col: 12,
            row: 3,
            action: 'inspect_prop',
            accentColor: '#4D7C0F',
            propVisual: 'bucket',
            subtitle: 'Corral Cercado · Finca de Polla Joven',
            description:
              'Estiércol orgánico curado al sol. Huele a potrero concentrado, pero los hongos brotan en tiempo récord.',
          },
          {
            id: 'prop_compost',
            label: 'Compostera',
            sublabel: 'Fermentación sustrato',
            col: 2,
            row: 6,
            action: 'inspect_prop',
            accentColor: '#3F6212',
            propVisual: 'compost',
            subtitle: 'Patio Oeste · Finca de Polla Joven',
            description:
              'Cajón de madera con cascarilla de arroz y sustrato húmedo en reposo para las camas nuevas.',
          },
          {
            id: 'prop_crate_farm',
            label: 'Cajas Tomate',
            sublabel: 'Camuflaje rural',
            col: 4,
            row: 6,
            action: 'inspect_prop',
            accentColor: '#92400E',
            propVisual: 'crate',
            subtitle: 'Finca de Polla Joven',
            description:
              'Guacales estampados con "Tomates Orgánicos del Valle" para pasar cualquier retén sin preguntas.',
          },
          {
            id: 'prop_well',
            label: 'Pozo de Agua',
            sublabel: 'Riego del cultivo',
            col: 10,
            row: 6,
            action: 'inspect_prop',
            accentColor: '#0284C7',
            propVisual: 'well',
            subtitle: 'Patio Este · Finca de Polla Joven',
            description:
              'Pozo de piedra con agua fría de manantial para rociar las camas bajo polisombra sin cloro.',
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
        cols: INTERIOR_COLS,
        rows: INTERIOR_ROWS,
        exitTiles: INTERIOR_EXIT_TILES,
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
        cols: INTERIOR_COLS,
        rows: INTERIOR_ROWS,
        exitTiles: INTERIOR_EXIT_TILES,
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

function canOccupyInteriorPos(x: number, y: number, kind?: InteriorKind): boolean {
  const halfW = 0.28;
  const halfH = 0.28;
  const minCol = Math.floor(x - halfW);
  const maxCol = Math.floor(x + halfW);
  const minRow = Math.floor(y - halfH);
  const maxRow = Math.floor(y + halfH);

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (!isInteriorTileWalkable(c, r, kind)) {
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
  if (canOccupyInteriorPos(nextX, interior.playerY, interior.kind)) {
    interior.playerX = nextX;
    moved = true;
  }

  const nextY = interior.playerY + stepY;
  if (canOccupyInteriorPos(interior.playerX, nextY, interior.kind)) {
    interior.playerY = nextY;
    moved = true;
  }

  interior.isMoving = moved;
  if (moved) {
    interior.walkPhase = (interior.walkPhase + dtSeconds * 8) % 4;
  }

  const dims = getInteriorDimensions(interior.kind);
  const exitThresholdY = dims.rows - 1.22;
  const minExitCol = Math.min(...dims.exitTiles.map((t) => t.col));
  const maxExitCol = Math.max(...dims.exitTiles.map((t) => t.col));
  if (
    interior.playerY >= exitThresholdY &&
    interior.playerX >= minExitCol - 0.1 &&
    interior.playerX <= maxExitCol + 1.1
  ) {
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
    const sw = station.width ?? 1;
    const sh = station.height ?? 1;
    const nearX = Math.max(station.col, Math.min(px, station.col + sw));
    const nearY = Math.max(station.row, Math.min(py, station.row + sh));
    const dist = Math.hypot(px - nearX, py - nearY);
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
  const firstExit = room.exitTiles[0] ?? { col: 4, row: 6 };
  const lastExit = room.exitTiles[room.exitTiles.length - 1] ?? firstExit;
  const exitCenterX = (firstExit.col + lastExit.col + 1) / 2;
  const exitCenterY = firstExit.row;
  const exitDist = Math.hypot(px - exitCenterX, py - exitCenterY);
  if (exitDist <= 1.25) {
    return {
      id: 'exit_mat',
      label: 'Salir',
      sublabel: 'Volver afuera [Esc]',
      col: firstExit.col,
      row: firstExit.row,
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
  openMap?: boolean;
  openPlayerApp?: boolean;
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
          : 'La cesta está lista. Habla con Polla Joven para recoger un lote fresco.';
      return { handled: true };

    case 'register_carlitos':
      state.activeDialogue = buildNpcDialogue(state, 'carlitos');
      return { handled: true };

    case 'open_carlitos_pc':
      state.carlitosPcOpen = true;
      state.statusMessage = 'PC de Carlitos abierta.';
      return { handled: true, openCarlitosPc: true };

    case 'open_map':
      state.interior = null;
      state.viewMode = 'network';
      state.previousViewMode = 'network';
      state.statusMessage = 'Mapa de Red abierto desde el mapa de tu cuarto.';
      return { handled: true, openMap: true };

    case 'open_player_app': {
      const appUnlocked = Boolean(getNodeById(state, POLLITO_NODE_ID)?.discovered);
      if (!appUnlocked) {
        state.activeDialogue = {
          npcId: 'inspect',
          speaker: 'Tu Escritorio',
          subtitle: 'App todavía sin montar',
          spriteId: 'item_mushroom_raw',
          text: 'Todavía no tienes acceso a la tienda. Primero visita a Carlitos en su casa para que te dé acceso y te cuente sobre Polla Joven.',
          options: [{ id: 'close', label: 'Entendido [Esc]', action: 'close' }],
        };
        return { handled: true };
      }
      state.playerAppOpen = true;
      state.statusMessage = 'Menú operativo de la app abierto desde tu escritorio.';
      return { handled: true, openPlayerApp: true };
    }

    case 'locked_door':
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: station.label,
        subtitle: station.subtitle ?? 'Cerrado con llave',
        spriteId: 'item_mushroom_packed',
        text:
          station.description ??
          'Está cerrado con llave. Mejor dejarlo así y concentrarse en tu cuarto.',
        options: [{ id: 'close', label: 'Cerrar [Esc]', action: 'close' }],
      };
      return { handled: true };

    case 'dispatch_post':
      state.activeDialogue = buildNpcDialogue(state, 'police');
      return { handled: true };

    case 'inspect_desk': {
      const hasRaw = state.town.rawMushrooms > 0;
      const hasReg = state.town.registeredOrders > 0;
      if (hasRaw || hasReg) {
        const options: NonNullable<GameState['activeDialogue']>['options'] = [];
        if (hasRaw) {
          options.push({
            id: 'pack_publish',
            label: `Empacar y publicar (${state.town.rawMushrooms} crudos)`,
            action: 'register_carlitos',
          });
        }
        options.push({
          id: 'direct_sale',
          label: `Venta directa desde casa (${state.town.rawMushrooms + state.town.registeredOrders} uds, +calor)`,
          action: 'register_carlitos',
        });
        options.push({ id: 'close', label: 'Cerrar', action: 'close' });

        const text = `Escritorio operativo: llevas ${state.town.rawMushrooms} hongos crudos y ${state.town.registeredOrders} pedidos web. Calor de casa: ${state.town.houseHeat}%.`;
        state.statusMessage = text;
        state.activeDialogue = {
          npcId: 'inspect',
          speaker: 'Escritorio / Operaciones',
          subtitle: 'Tu Casa',
          spriteId: 'node_house',
          text,
          options,
        };
        return { handled: true };
      }

      const text = `Notas: Reputación ${state.reputation.toFixed(1)}★ (meta restaurante: 4.0★) · Lotes despachados: ${state.town.manualDispatches} · Calor casa: ${state.town.houseHeat}%.`;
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

    case 'sleep': {
      const night = isNightHour(getHourOfDay(state.cycleCount));
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: 'Cama',
        subtitle: 'Tu Casa',
        spriteId: 'node_house',
        text: night
          ? 'Ya es de noche. ¿Dormir hasta las 6:00? La red sigue trabajando mientras duermes.'
          : 'Todavía es de día. Solo puedes dormir de 20:00 a 6:00.',
        options: night
          ? [
              { id: 'sleep', label: 'Dormir hasta las 6:00', action: 'sleep' },
              { id: 'close', label: 'Todavía no', action: 'close' },
            ]
          : [{ id: 'close', label: 'Cerrar', action: 'close' }],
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
