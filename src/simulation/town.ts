import type { SpriteId } from '../render/spriteRegistry';
import {
  TOWN_COLS,
  TOWN_MAILBOX_DEFS,
  TOWN_ROWS,
} from './constants';
import {
  buildNpcDialogue,
  collectFromPollito,
  discoverPollitoFarm,
  dispatchFromMailbox,
  isRestaurantUnlocked,
  registerOrderWithCarlitos,
} from './engine';
export { buildNpcDialogue };
import { enterInterior } from './interiors';
import type {
  Direction,
  GameState,
  InteriorKind,
} from './state';

export type TownTileKind =
  | 'grass'
  | 'path'
  | 'water'
  | 'fountain'
  | 'tree'
  | 'fence'
  | 'flower'
  | 'building'
  | 'door'
  | 'exit_gate';

export type TownBuildingId =
  | 'player_house'
  | 'carlitos_house'
  | 'post_office'
  | 'restaurant';

export interface TownBuildingDef {
  id: TownBuildingId;
  name: string;
  subtitle: string;
  col: number;
  row: number;
  width: number;
  height: number;
  doorCol: number;
  doorRow: number;
  spriteId: SpriteId;
  interiorKind: InteriorKind | null;
}

export interface TownEmptyBuildingDef {
  id: string;
  name: string;
  col: number;
  row: number;
  width: number;
  height: number;
  spriteId: SpriteId;
}

export interface TownNpcDef {
  id: 'carlitos' | 'police';
  name: string;
  role: string;
  col: number;
  row: number;
  spriteId: SpriteId;
}

export interface TownSignDef {
  id: string;
  label: string;
  col: number;
  row: number;
  description: string;
}

export type TownInspectCategory =
  | 'tree'
  | 'flower'
  | 'water'
  | 'fountain'
  | 'fence'
  | 'sign'
  | 'building'
  | 'restaurant';

export interface TownInteractionTarget {
  kind: 'door' | 'npc' | 'mailbox' | 'inspect';
  id: string;
  label: string;
  col: number;
  row: number;
  buildingId?: TownBuildingId;
  npcId?: TownNpcDef['id'];
  mailboxId?: string;
  inspectCategory?: TownInspectCategory;
  subtitle?: string;
  description?: string;
  spriteId?: SpriteId;
}

export interface TownExitGateDef {
  dir: 'N' | 'S' | 'E' | 'W';
  label: string;
  cols: number[];
  rows: number[];
}

export const TOWN_EXIT_GATES: TownExitGateDef[] = [
  { dir: 'W', label: 'MAPA ◄', cols: [0], rows: [15, 16, 17] },
];

// Overlay-only: nunca modifican TOWN_MAP ni isTownTileWalkable
export const TOWN_SIGNS: ReadonlyArray<TownSignDef> = [
  {
    id: 'sign_plaza',
    label: 'Cartel Plaza',
    col: 17,
    row: 14,
    description:
      'Cartel de Plaza Capicúa: "Se lee igual de ida que de vuelta, igual que tus transferencias cripto".',
  },
  {
    id: 'sign_west_exit',
    label: 'Cartel Salida',
    col: 1,
    row: 14,
    description:
      'Señal Oeste: "Rumbo al Valle de los Hongos [M]. Si ves mulas con cajas selladas, son adaptógenos artesanales".',
  },
  {
    id: 'sign_tech_alley',
    label: 'Cartel Tech',
    col: 20,
    row: 10,
    description:
      'Letrero Callejón Tech: "Wi-Fi abierto cortesía de un dev en pijama morada. Prohibido preguntar por los servidores".',
  },
];

export const TOWN_BUILDINGS: TownBuildingDef[] = [
  {
    id: 'player_house',
    name: 'Tu Casa',
    subtitle: 'Barrio Norte',
    col: 6,
    row: 5,
    width: 3,
    height: 3,
    doorCol: 7,
    doorRow: 8,
    spriteId: 'node_house',
    interiorKind: 'player_house',
  },
  {
    id: 'carlitos_house',
    name: 'Casa de Carlitos',
    subtitle: 'Callejón Tech (DAG)',
    col: 21,
    row: 5,
    width: 3,
    height: 3,
    doorCol: 22,
    doorRow: 8,
    spriteId: 'node_house',
    interiorKind: 'carlitos_house',
  },
  {
    id: 'post_office',
    name: 'Estación de Vigilancia',
    subtitle: 'Comisaría',
    col: 10,
    row: 12,
    width: 3,
    height: 3,
    doorCol: 11,
    doorRow: 15,
    spriteId: 'node_post_market',
    interiorKind: 'post_office',
  },
  {
    id: 'restaurant',
    name: 'Restaurante Gourmet',
    subtitle: 'En obra · Meta: 4.0★ y red activa',
    col: 22,
    row: 25,
    width: 8,
    height: 3,
    doorCol: 26,
    doorRow: 28,
    spriteId: 'node_restaurant_wide',
    interiorKind: null,
  },
];

// Edificios adicionales del pueblo (alineados al asfalto)
export const TOWN_EMPTY_BUILDINGS: TownEmptyBuildingDef[] = [
  // Hilera Norte (frente en row 8)
  { id: 'empty_cafe', name: 'Café El Grano', col: 10, row: 5, width: 3, height: 3, spriteId: 'node_house' },
  { id: 'empty_apts', name: 'Apartamentos Norte', col: 14, row: 5, width: 4, height: 3, spriteId: 'node_house' },
  { id: 'empty_taller', name: 'Taller de Bicis', col: 25, row: 5, width: 3, height: 3, spriteId: 'node_dryer' },
  { id: 'empty_estudio', name: 'Estudio Diseño', col: 29, row: 5, width: 3, height: 3, spriteId: 'node_house' },
  // Hilera Centro-Norte (frente en row 15)
  { id: 'empty_bodega', name: 'Bodega Antigua', col: 6, row: 12, width: 3, height: 3, spriteId: 'node_packer' },
  { id: 'empty_correo_norte', name: 'Oficina de Correo', col: 26, row: 12, width: 4, height: 3, spriteId: 'node_post_market' },
  // Hilera Centro-Sur (frente en row 22)
  { id: 'empty_ferreteria', name: 'Ferretería Valle', col: 6, row: 19, width: 3, height: 3, spriteId: 'node_dryer' },
  { id: 'empty_libreria', name: 'Librería Central', col: 10, row: 19, width: 3, height: 3, spriteId: 'node_house' },
  { id: 'empty_farmacia', name: 'Farmacia del Río', col: 26, row: 19, width: 3, height: 3, spriteId: 'node_post_market' },
  // Hilera Sur (frente en row 28)
  { id: 'empty_abarrotes', name: 'Abarrotes Don Pepe', col: 6, row: 25, width: 3, height: 3, spriteId: 'node_post_market' },
  { id: 'empty_local_sur', name: 'Local Vacío Sur', col: 10, row: 25, width: 3, height: 3, spriteId: 'node_packer' },
  { id: 'empty_optica', name: 'Óptica Sur', col: 14, row: 25, width: 3, height: 3, spriteId: 'node_house' },
];

export const TOWN_NPCS: TownNpcDef[] = [
  {
    id: 'carlitos',
    name: 'Carlitos',
    role: 'Dev de la tienda web',
    col: 21,
    row: 8,
    spriteId: 'char_carlitos',
  },
  {
    id: 'police',
    name: 'Oficial Vargas',
    role: 'Vigilancia local',
    col: 21,
    row: 14,
    spriteId: 'npc_police',
  },
];

function createTownMap(): TownTileKind[][] {
  const grid: TownTileKind[][] = Array.from({ length: TOWN_ROWS }, () =>
    Array.from({ length: TOWN_COLS }, (): TownTileKind => 'grass'),
  );

  const setTile = (col: number, row: number, kind: TownTileKind): void => {
    if (row >= 0 && row < TOWN_ROWS && col >= 0 && col < TOWN_COLS) {
      grid[row][col] = kind;
    }
  };

  // Borde perimetral de árboles (exclusivamente en los bordes del mapa)
  for (let r = 0; r < TOWN_ROWS; r++) {
    setTile(0, r, 'tree');
    setTile(TOWN_COLS - 1, r, 'tree');
  }
  for (let c = 0; c < TOWN_COLS; c++) {
    setTile(c, 0, 'tree');
    setTile(c, TOWN_ROWS - 1, 'tree');
  }

  // Red vial ortogonal recta (bandas de 2 tiles de ancho)
  // 1. Avenida Oeste (vertical): cols 4..5, rows 8..29
  for (let r = 8; r <= 29; r++) {
    setTile(4, r, 'path');
    setTile(5, r, 'path');
  }
  // 2. Bulevar Central (vertical, 3 tiles de ancho hacia la plaza): cols 18..20, rows 8..29
  for (let r = 8; r <= 29; r++) {
    setTile(18, r, 'path');
    setTile(19, r, 'path');
    setTile(20, r, 'path');
  }
  // 3. Avenida Este (vertical): cols 31..32, rows 8..29
  for (let r = 8; r <= 29; r++) {
    setTile(31, r, 'path');
    setTile(32, r, 'path');
  }
  // 4. Avenida Norte (horizontal): cols 4..32, rows 8..9
  for (let c = 4; c <= 32; c++) {
    setTile(c, 8, 'path');
    setTile(c, 9, 'path');
  }
  // 5. Avenida Central (horizontal, 3 tiles de ancho hacia la plaza, salida oeste y puente de camiones este): cols 1..38, rows 15..17
  for (let c = 1; c <= 38; c++) {
    setTile(c, 15, 'path');
    setTile(c, 16, 'path');
    setTile(c, 17, 'path');
  }
  // 6. Avenida Media-Sur (horizontal): cols 4..32, rows 22..23
  for (let c = 4; c <= 32; c++) {
    setTile(c, 22, 'path');
    setTile(c, 23, 'path');
  }
  // 7. Avenida Sur (horizontal): cols 4..32, rows 28..29
  for (let c = 4; c <= 32; c++) {
    setTile(c, 28, 'path');
    setTile(c, 29, 'path');
  }

  // Río vertical en el borde este (cols 35..38) dividido por el puente de salida de camiones (rows 15..17)
  for (let r = 1; r < TOWN_ROWS - 1; r++) {
    if (r >= 15 && r <= 17) continue;
    for (let c = 35; c <= 38; c++) {
      setTile(c, r, 'water');
    }
  }

  // Plaza Central simétrica (11x11): cols 14..24, rows 11..21 (4 tiles izq + 3 centro + 4 der)
  for (let r = 11; r <= 21; r++) {
    for (let c = 14; c <= 24; c++) {
      setTile(c, r, 'path');
    }
  }
  // Fuente 3x3 centrada y alineada con el Bulevar Central (cols 18..20) y la Avenida Central (rows 15..17)
  for (let r = 15; r <= 17; r++) {
    for (let c = 18; c <= 20; c++) {
      setTile(c, r, 'fountain');
    }
  }

  // Flores exclusivamente en césped exterior (0 flores en calles, plaza ni río)
  const flowers: Array<[number, number]> = [
    // Orilla oeste del río
    [30, 2], [30, 4], [33, 6], [33, 9],
    // Jardines norte (row 3)
    [7, 3], [11, 3], [16, 3], [23, 3], [27, 3],
    // Franja oeste (col 2)
    [2, 9], [2, 13], [2, 19], [2, 25], [2, 27],
    // Parques medios y sur (césped exterior)
    [12, 18], [15, 24], [17, 24],
    // Parques sur (row 26 y row 30)
    [17, 26], [8, 30], [16, 30], [26, 30],
    // Orilla del río (col 33)
    [33, 19], [33, 21], [33, 25], [33, 27],
  ];
  for (const [c, r] of flowers) {
    setTile(c, r, 'flower');
  }

  // Cerca de obra del Restaurante Gourmet (arriba + lados izquierdo y derecho)
  for (let c = 21; c <= 30; c++) {
    setTile(c, 24, 'fence');
  }
  for (let r = 25; r <= 27; r++) {
    setTile(21, r, 'fence');
    setTile(30, r, 'fence');
  }

  // Edificios vacíos/decorativos
  for (const b of TOWN_EMPTY_BUILDINGS) {
    for (let r = b.row; r < b.row + b.height; r++) {
      for (let c = b.col; c < b.col + b.width; c++) {
        setTile(c, r, 'building');
      }
    }
  }

  // 4 Edificios funcionales y sus puertas
  for (const b of TOWN_BUILDINGS) {
    for (let r = b.row; r < b.row + b.height; r++) {
      for (let c = b.col; c < b.col + b.width; c++) {
        setTile(c, r, 'building');
      }
    }
    setTile(b.doorCol, b.doorRow, 'door');
  }

  // Salida única hacia el Mapa de Red (Sur, parte inferior derecha)
  for (const gate of TOWN_EXIT_GATES) {
    for (const r of gate.rows) {
      for (const c of gate.cols) {
        setTile(c, r, 'exit_gate');
      }
    }
  }

  return grid;
}

export const TOWN_MAP: TownTileKind[][] = createTownMap();

const MAILBOX_COORDS: ReadonlyArray<{ col: number; row: number }> = TOWN_MAILBOX_DEFS.map(
  ({ col, row }) => ({ col, row }),
);

export function isTownTileWalkable(col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= TOWN_COLS || row >= TOWN_ROWS) {
    return false;
  }
  if (MAILBOX_COORDS.some((m) => m.col === col && m.row === row)) {
    return false;
  }
  const tile = TOWN_MAP[row][col];
  return (
    tile === 'grass' ||
    tile === 'path' ||
    tile === 'flower' ||
    tile === 'door' ||
    tile === 'exit_gate'
  );
}

function canOccupyTownPos(x: number, y: number): boolean {
  const halfW = 0.28;
  const halfH = 0.28;
  const minCol = Math.floor(x - halfW);
  const maxCol = Math.floor(x + halfW);
  const minRow = Math.floor(y - halfH);
  const maxRow = Math.floor(y + halfH);

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (!isTownTileWalkable(c, r)) {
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

export function moveTownPlayer(
  state: GameState,
  dx: number,
  dy: number,
  dtSeconds: number,
): { exitedToMap: boolean } {
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-4 || dtSeconds <= 0) {
    state.town.isMoving = false;
    return { exitedToMap: false };
  }

  const speedTilesPerSec = 5.2;
  const nx = dx / mag;
  const ny = dy / mag;
  const stepX = nx * speedTilesPerSec * dtSeconds;
  const stepY = ny * speedTilesPerSec * dtSeconds;

  state.town.facing = directionFromVector(nx, ny, state.town.facing);

  let moved = false;
  const nextX = state.town.playerX + stepX;
  if (canOccupyTownPos(nextX, state.town.playerY)) {
    state.town.playerX = nextX;
    moved = true;
  }

  const nextY = state.town.playerY + stepY;
  if (canOccupyTownPos(state.town.playerX, nextY)) {
    state.town.playerY = nextY;
    moved = true;
  }

  state.town.isMoving = moved;
  if (moved) {
    state.town.walkPhase = (state.town.walkPhase + dtSeconds * 8) % 4;
  }

  const col = Math.floor(state.town.playerX);
  const row = Math.floor(state.town.playerY);
  if (
    col >= 0 &&
    col < TOWN_COLS &&
    row >= 0 &&
    row < TOWN_ROWS &&
    TOWN_MAP[row][col] === 'exit_gate'
  ) {
    state.town.playerX = 1.65;
    state.town.playerY = Math.min(17.65, Math.max(15.35, state.town.playerY));
    state.town.isMoving = false;
    return { exitedToMap: true };
  }

  return { exitedToMap: false };
}

export function applyDialogueOption(
  state: GameState,
  optionId: string,
): { openCarlitosPc?: boolean } {
  const dlg = state.activeDialogue;
  if (!dlg) return {};
  const opt = dlg.options.find((o) => o.id === optionId);
  if (!opt) return {};

  state.activeDialogue = null;

  switch (opt.action) {
    case 'collect_pollito':
      collectFromPollito(state);
      return {};
    case 'register_carlitos':
      registerOrderWithCarlitos(state);
      return {};
    case 'discover_pollito':
      discoverPollitoFarm(state);
      return {};
    case 'open_pc':
      state.carlitosPcOpen = true;
      state.statusMessage = 'PC de Carlitos abierta.';
      return { openCarlitosPc: true };
    case 'close':
      return {};
  }
}

const EMPTY_BUILDING_DESCRIPTIONS: Record<string, string> = {
  empty_cafe:
    'Café El Grano: venden espresso doble y nadie pregunta por qué Carlitos pide cuatro termos a las 3 a.m.',
  empty_apts:
    'Apartamentos Norte: vecinos discretos, cortinas corridas y cero chismes cuando pasan paquetes sospechosos.',
  empty_taller:
    'Taller de Bicis: inflan llantas con fe. Algún día reemplazarás las mulas del valle por bicis eléctricas.',
  empty_estudio:
    'Estudio Diseño: hicieron el logo de MyShrooms creyendo que era una startup vegana de champiñones.',
  empty_bodega:
    'Bodega Antigua: huele a madera húmeda. Demasiado pegada a la comisaría como para guardar mercancía ahí.',
  empty_correo_norte:
    'Oficina de Correo: cerrada por inventario eterno; por suerte los buzones callejeros siguen tragando sobres 24/7.',
  empty_ferreteria:
    'Ferretería Valle: cinta canela, bolsas herméticas y candados. El dueño jura que todo es para mudanzas.',
  empty_libreria:
    'Librería Central: en el escaparate exhiben "Matemáticas Discretas para Emprendedores Impacientes".',
  empty_farmacia:
    'Farmacia del Río: venden gomitas relajantes a precio de oro; tu competencia legal más cara.',
  empty_abarrotes:
    'Abarrotes Don Pepe: vende empanadas crujientes y siempre tiene menudo para cuadrar cualquier caja.',
  empty_local_sur:
    'Local Vacío Sur: en arriendo. Candidato perfecto para una futura fachada de té matcha artesanal.',
  empty_optica:
    'Óptica Sur: examen visual gratis. Ni con gafas nuevas el Oficial Vargas distingue un hongo de un té verde.',
};

const FACING_VECTORS: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -0.7 },
  down: { dx: 0, dy: 0.7 },
  left: { dx: -0.7, dy: 0 },
  right: { dx: 0.7, dy: 0 },
};

function findBuildingAtTile(
  col: number,
  row: number,
):
  | { kind: 'functional'; def: TownBuildingDef }
  | { kind: 'empty'; def: TownEmptyBuildingDef }
  | null {
  for (const b of TOWN_BUILDINGS) {
    if (col >= b.col && col < b.col + b.width && row >= b.row && row < b.row + b.height) {
      return { kind: 'functional', def: b };
    }
  }
  for (const eb of TOWN_EMPTY_BUILDINGS) {
    if (col >= eb.col && col < eb.col + eb.width && row >= eb.row && row < eb.row + eb.height) {
      return { kind: 'empty', def: eb };
    }
  }
  return null;
}

function buildTileInspectTarget(
  state: GameState,
  tile: TownTileKind,
  col: number,
  row: number,
): TownInteractionTarget | null {
  if (tile === 'building') {
    const found = findBuildingAtTile(col, row);
    if (!found) return null;
    if (found.kind === 'empty') {
      const eb = found.def;
      return {
        kind: 'inspect',
        id: `inspect_${eb.id}`,
        label: eb.name,
        col,
        row,
        inspectCategory: 'building',
        subtitle: 'Comercio local',
        description:
          EMPTY_BUILDING_DESCRIPTIONS[eb.id] ??
          `${eb.name}: persianas abajo y mucho silencio comercial.`,
        spriteId: eb.spriteId,
      };
    }

    const b = found.def;
    if (b.id === 'restaurant') {
      const unlocked = isRestaurantUnlocked(state);
      return {
        kind: 'inspect',
        id: `inspect_${b.id}`,
        label: b.name,
        col,
        row,
        inspectCategory: 'restaurant',
        subtitle: unlocked ? 'Listo para inaugurar' : 'Obra en construcción',
        description: unlocked
          ? 'Fachada lista para el estreno. Acércate a la puerta principal al sur para cortar la cinta.'
          : `Obra cercada con cinta amarilla: alcanza 4.0★ (${state.reputation.toFixed(1)}★) y conecta la red para abrir.`,
        spriteId: unlocked ? 'node_post_market' : 'node_restaurant_wide',
      };
    }

    const wallDescriptions: Record<Exclude<TownBuildingId, 'restaurant'>, string> = {
      player_house:
        'Tu casa por fuera: fachada humilde, libre de sospechas y sin olor a sustrato húmedo.',
      carlitos_house:
        'Casa de Carlitos: desde la ventana se escucha un teclado mecánico compilando nodos .onion.',
      post_office:
        'Muros de la Comisaría: mejor no apoyarse demasiado tiempo junto al despacho del Oficial Vargas.',
    };
    return {
      kind: 'inspect',
      id: `inspect_${b.id}`,
      label: b.name,
      col,
      row,
      inspectCategory: 'building',
      subtitle: b.subtitle,
      description: wallDescriptions[b.id],
      spriteId: b.spriteId,
    };
  }

  switch (tile) {
    case 'fountain':
      return {
        kind: 'inspect',
        id: 'inspect_fountain',
        label: 'Fuente de la Plaza',
        col,
        row,
        inspectCategory: 'fountain',
        subtitle: 'Monumento Capicúa',
        description:
          'Fuente central: los turistas tiran monedas pidiendo deseos; tú solo pides que el Corte Mínimo no te sature.',
        spriteId: 'prop_fountain',
      };
    case 'water':
      return {
        kind: 'inspect',
        id: `inspect_water_${col}_${row}`,
        label: 'Río del Valle',
        col,
        row,
        inspectCategory: 'water',
        subtitle: 'Ribera Este',
        description:
          'Aguas tranquilas bajo el puente postal. Dicen que los camiones de correo cruzan más rápido cuando no miran abajo.',
        spriteId: 'tile_water',
      };
    case 'fence':
      return {
        kind: 'inspect',
        id: `inspect_fence_${col}_${row}`,
        label: 'Cerca de Obra',
        col,
        row,
        inspectCategory: 'fence',
        subtitle: 'Permiso en trámite',
        description:
          'Valla amarilla de seguridad: "Obra gourmet patrocinada por ventas de adaptógenos totalmente legales".',
        spriteId: 'node_restaurant_wide',
      };
    case 'tree':
      return {
        kind: 'inspect',
        id: `inspect_tree_${col}_${row}`,
        label: 'Pino Perimetral',
        col,
        row,
        inspectCategory: 'tree',
        subtitle: 'Linde del pueblo',
        description:
          'Bosque tupido alrededor del pueblo. Buena sombra, cero cobertura celular y demasiadas piñas.',
        spriteId: 'tile_forest',
      };
    case 'flower':
      return {
        kind: 'inspect',
        id: `inspect_flower_${col}_${row}`,
        label: 'Flores Silvestres',
        col,
        row,
        inspectCategory: 'flower',
        subtitle: 'Jardín urbano',
        description:
          'Florecieron sospechosamente rápido desde que Pollito regaló compost sobrante al jardinero municipal.',
        spriteId: 'tile_grass',
      };
    case 'exit_gate':
      return {
        kind: 'inspect',
        id: 'inspect_exit_gate',
        label: 'Salida al Mapa',
        col,
        row,
        inspectCategory: 'sign',
        subtitle: 'Ruta Oeste [M]',
        description:
          'Camino directo al Valle Logístico. Cruza el umbral o pulsa [M] para gestionar proveedores y secaderos.',
        spriteId: 'tile_path',
      };
    default:
      return null;
  }
}

export function getNearbyTownInteraction(state: GameState): TownInteractionTarget | null {
  const px = state.town.playerX;
  const py = state.town.playerY;
  const maxDoorDist = 1.35;
  const maxNpcDist = 1.65;
  const maxMailboxDist = 1.6;

  let bestDoor: { target: TownInteractionTarget; dist: number } | null = null;
  for (const b of TOWN_BUILDINGS) {
    const cx = b.doorCol + 0.5;
    const cy = b.doorRow + 0.5;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist <= maxDoorDist && (!bestDoor || dist < bestDoor.dist)) {
      const label =
        b.id === 'restaurant'
          ? isRestaurantUnlocked(state)
            ? `Inaugurar ${b.name}`
            : `${b.name} (En obra)`
          : `Entrar: ${b.name}`;
      bestDoor = {
        dist,
        target: {
          kind: 'door',
          id: `door_${b.id}`,
          label,
          col: b.doorCol,
          row: b.doorRow,
          buildingId: b.id,
        },
      };
    }
  }

  let bestNpc: { target: TownInteractionTarget; dist: number } | null = null;
  for (const npc of TOWN_NPCS) {
    const cx = npc.col + 0.5;
    const cy = npc.row + 0.5;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist <= maxNpcDist && (!bestNpc || dist < bestNpc.dist)) {
      bestNpc = {
        dist,
        target: {
          kind: 'npc',
          id: `npc_${npc.id}`,
          label: `Hablar: ${npc.name}`,
          col: npc.col,
          row: npc.row,
          npcId: npc.id,
        },
      };
    }
  }

  let bestMailbox: { target: TownInteractionTarget; dist: number } | null = null;
  for (const mb of state.town.mailboxes) {
    const cx = mb.col + 0.5;
    const cy = mb.row + 0.5;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist <= maxMailboxDist && (!bestMailbox || dist < bestMailbox.dist)) {
      const label =
        mb.lockedCycles > 0
          ? `${mb.name} (Vigilado)`
          : state.town.registeredOrders > 0
            ? `Enviar en ${mb.name}`
            : `${mb.name} (Calor ${mb.heat}%)`;
      bestMailbox = {
        dist,
        target: {
          kind: 'mailbox',
          id: `mailbox_${mb.id}`,
          label,
          col: mb.col,
          row: mb.row,
          mailboxId: mb.id,
        },
      };
    }
  }

  if (bestDoor && bestNpc) {
    if (bestDoor.dist <= bestNpc.dist + 0.25) {
      return bestDoor.target;
    }
    return bestNpc.target;
  }

  const functionalCandidates = [bestDoor, bestNpc, bestMailbox].filter(
    (c): c is { target: TownInteractionTarget; dist: number } => c !== null,
  );
  if (functionalCandidates.length > 0) {
    functionalCandidates.sort((a, b) => a.dist - b.dist);
    return functionalCandidates[0].target;
  }

  // Solo cuando no hay objetivos funcionales en rango, detectar props inspeccionables
  const facingVec = FACING_VECTORS[state.town.facing];
  const fx = px + facingVec.dx;
  const fy = py + facingVec.dy;
  let bestInspect: { target: TownInteractionTarget; score: number } | null = null;

  const considerInspect = (target: TownInteractionTarget, dist: number): void => {
    const cx = target.col + 0.5;
    const cy = target.row + 0.5;
    const facingDist = Math.hypot(fx - cx, fy - cy);
    const score = dist + 0.25 * facingDist;
    if (!bestInspect || score < bestInspect.score) {
      bestInspect = { target, score };
    }
  };

  for (const sign of TOWN_SIGNS) {
    const dist = Math.hypot(px - (sign.col + 0.5), py - (sign.row + 0.5));
    if (dist <= 1.25) {
      considerInspect(
        {
          kind: 'inspect',
          id: sign.id,
          label: sign.label,
          col: sign.col,
          row: sign.row,
          inspectCategory: 'sign',
          subtitle: 'Señalización local',
          description: sign.description,
          spriteId: 'tile_path',
        },
        dist,
      );
    }
  }

  const minCol = Math.max(0, Math.floor(px) - 2);
  const maxCol = Math.min(TOWN_COLS - 1, Math.floor(px) + 2);
  const minRow = Math.max(0, Math.floor(py) - 2);
  const maxRow = Math.min(TOWN_ROWS - 1, Math.floor(py) + 2);

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const tile = TOWN_MAP[r][c];
      const maxInspectDist = tile === 'building' ? 1.4 : 1.25;
      const dist = Math.hypot(px - (c + 0.5), py - (r + 0.5));
      if (dist > maxInspectDist) continue;
      const target = buildTileInspectTarget(state, tile, c, r);
      if (target) {
        considerInspect(target, dist);
      }
    }
  }

  return bestInspect ? (bestInspect as { target: TownInteractionTarget; score: number }).target : null;
}

export function interactInTown(state: GameState): {
  handled: boolean;
  openCarlitosPc?: boolean;
  enteredInterior?: InteriorKind;
} {
  const target = getNearbyTownInteraction(state);
  if (!target) {
    return { handled: false };
  }

  if (target.kind === 'door' && target.buildingId) {
    const building = TOWN_BUILDINGS.find((b) => b.id === target.buildingId);
    if (!building) return { handled: false };

    if (building.id === 'restaurant') {
      const unlocked = isRestaurantUnlocked(state);
      if (!unlocked) {
        state.statusMessage =
          'Restaurante en obra: alcanza 4.0★ y conecta una red activa para inaugurarlo.';
      } else {
        state.town.restaurantInaugurated = true;
        state.statusMessage =
          '¡Restaurante Gourmet inaugurado! Tus hongos de calidad certificada ya se sirven en sala.';
      }
      state.activeDialogue = {
        npcId: 'inspect',
        speaker: building.name,
        subtitle: unlocked ? 'Inauguración Gourmet' : 'Obra en construcción',
        spriteId: unlocked ? 'node_post_market' : 'node_restaurant_wide',
        text: unlocked
          ? '¡Cinta cortada! El Restaurante Gourmet abre sus puertas con risotto de hongos certificados y cero preguntas sobre el origen del capital.'
          : `Todavía huele a cemento fresco. Alcanza 4.0★ de reputación (actual: ${state.reputation.toFixed(1)}★) y conecta una red activa para inaugurarlo.`,
        options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
      };
      return { handled: true };
    }

    if (building.interiorKind) {
      enterInterior(state, building.interiorKind, null);
      return { handled: true, enteredInterior: building.interiorKind };
    }
    return { handled: false };
  }

  if (target.kind === 'npc' && target.npcId) {
    state.activeDialogue = buildNpcDialogue(state, target.npcId);
    return { handled: true };
  }

  if (target.kind === 'mailbox' && target.mailboxId) {
    dispatchFromMailbox(state, target.mailboxId);
    return { handled: true };
  }

  if (target.kind === 'inspect') {
    const text = target.description ?? target.label;
    state.statusMessage = text;
    state.activeDialogue = {
      npcId: 'inspect',
      speaker: target.label,
      subtitle: target.subtitle ?? 'Inspección del pueblo',
      spriteId: target.spriteId ?? 'tile_grass',
      text,
      options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
    };
    return { handled: true };
  }

  return { handled: false };
}
