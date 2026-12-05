import type { SpriteId } from '../render/spriteRegistry';
import {
  TOWN_COLS,
  TOWN_ROWS,
} from './constants';
import {
  collectFromPollito,
  dispatchFromMailbox,
  isRestaurantUnlocked,
  registerOrderWithCarlitos,
} from './engine';
import { enterInterior } from './interiors';
import type {
  Direction,
  GameState,
  InteriorKind,
  NpcDialogueState,
} from './state';

export type TownTileKind =
  | 'grass'
  | 'path'
  | 'water'
  | 'tree'
  | 'fence'
  | 'flower'
  | 'building'
  | 'door';

export type TownBuildingId =
  | 'player_house'
  | 'carlitos_house'
  | 'post_office'
  | 'pollito_farm'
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

export interface TownNpcDef {
  id: 'carlitos' | 'pollito' | 'police';
  name: string;
  role: string;
  col: number;
  row: number;
  spriteId: SpriteId;
}

export interface TownInteractionTarget {
  kind: 'door' | 'npc' | 'mailbox';
  id: string;
  label: string;
  col: number;
  row: number;
  buildingId?: TownBuildingId;
  npcId?: TownNpcDef['id'];
  mailboxId?: string;
}

export const TOWN_BUILDINGS: TownBuildingDef[] = [
  {
    id: 'player_house',
    name: 'Tu Casa',
    subtitle: 'Inicio y notas',
    col: 4,
    row: 4,
    width: 3,
    height: 3,
    doorCol: 5,
    doorRow: 7,
    spriteId: 'node_house',
    interiorKind: 'player_house',
  },
  {
    id: 'carlitos_house',
    name: 'Casa de Carlitos',
    subtitle: 'Plataforma web (DAG)',
    col: 16,
    row: 4,
    width: 3,
    height: 3,
    doorCol: 17,
    doorRow: 7,
    spriteId: 'node_house',
    interiorKind: 'carlitos_house',
  },
  {
    id: 'post_office',
    name: 'Estación de Vigilancia',
    subtitle: 'Control de buzones',
    col: 10,
    row: 10,
    width: 3,
    height: 3,
    doorCol: 11,
    doorRow: 13,
    spriteId: 'node_post_market',
    interiorKind: 'post_office',
  },
  {
    id: 'pollito_farm',
    name: 'Granja de Pollito',
    subtitle: 'Hongos frescos (30%)',
    col: 3,
    row: 14,
    width: 3,
    height: 3,
    doorCol: 4,
    doorRow: 17,
    spriteId: 'node_farm',
    interiorKind: 'pollito_farm',
  },
  {
    id: 'restaurant',
    name: 'Restaurante Gourmet',
    subtitle: 'En obra · Meta: 4.0★ y red activa',
    col: 19,
    row: 11,
    width: 4,
    height: 3,
    doorCol: 20,
    doorRow: 14,
    spriteId: 'node_restaurant',
    interiorKind: null,
  },
];

export const TOWN_NPCS: TownNpcDef[] = [
  {
    id: 'carlitos',
    name: 'Carlitos',
    role: 'Dev de la tienda web',
    col: 19,
    row: 7,
    spriteId: 'char_carlitos',
  },
  {
    id: 'pollito',
    name: 'Pollito',
    role: 'Proveedor de hongos',
    col: 7,
    row: 15,
    spriteId: 'char_pollito',
  },
  {
    id: 'police',
    name: 'Oficial Vargas',
    role: 'Vigilancia local',
    col: 13,
    row: 8,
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

  // Perimeter tree border
  for (let r = 0; r < TOWN_ROWS; r++) {
    setTile(0, r, 'tree');
    setTile(TOWN_COLS - 1, r, 'tree');
  }
  for (let c = 0; c < TOWN_COLS; c++) {
    setTile(c, 0, 'tree');
    setTile(c, TOWN_ROWS - 1, 'tree');
  }

  // Decorative groves
  const groveTrees: Array<[number, number]> = [
    [1, 1], [2, 1], [1, 2],
    [10, 1], [11, 1], [12, 1], [11, 2],
    [22, 1], [23, 1], [24, 1], [24, 2], [23, 2],
    [1, 10], [1, 11], [24, 9], [24, 10],
    [23, 17], [24, 17], [24, 18],
  ];
  for (const [c, r] of groveTrees) {
    setTile(c, r, 'tree');
  }

  // Decorative pond (cols 14..17, rows 16..17)
  for (let r = 16; r <= 17; r++) {
    for (let c = 14; c <= 17; c++) {
      setTile(c, r, 'water');
    }
  }

  // Flower patches
  const flowers: Array<[number, number]> = [
    [3, 7], [7, 6], [8, 4], [14, 5], [20, 5],
    [13, 16], [18, 17], [6, 10], [7, 11], [15, 11],
  ];
  for (const [c, r] of flowers) {
    setTile(c, r, 'flower');
  }

  // Connected path network
  // North avenue (connects Tu Casa door (5,7), Police (13,8), Carlitos door (17,7) & NPC (19,7))
  for (let c = 5; c <= 19; c++) {
    setTile(c, 8, 'path');
  }
  // Vertical spine west of Post Office
  for (let r = 8; r <= 16; r++) {
    setTile(9, r, 'path');
  }
  // South-central avenue (connects Pollito east gate, Post Office, and Restaurant approach)
  for (let c = 8; c <= 20; c++) {
    setTile(c, 15, 'path');
  }
  // Link Post Office door (11,13) to avenue
  setTile(11, 14, 'path');

  // Pollito farm fenced potrero (cols 2..8, rows 13..18)
  for (let c = 2; c <= 8; c++) {
    setTile(c, 13, 'fence');
    setTile(c, 18, 'fence');
  }
  for (let r = 13; r <= 18; r++) {
    setTile(2, r, 'fence');
    setTile(8, r, 'fence');
  }
  // Clear walkable east gate and interior path connecting Pollito (7,15) and door (4,17)
  setTile(8, 15, 'path');
  setTile(8, 16, 'path');
  setTile(7, 15, 'path');
  setTile(6, 15, 'path');
  setTile(6, 16, 'path');
  setTile(7, 16, 'path');
  setTile(6, 17, 'path');
  setTile(5, 17, 'path');

  // Restaurant construction fence (around cols 19..22, rows 11..13, leaving door (20,14) open)
  for (let c = 18; c <= 23; c++) {
    setTile(c, 10, 'fence');
    if (c !== 20) {
      setTile(c, 14, 'fence');
    }
  }
  for (let r = 11; r <= 13; r++) {
    setTile(18, r, 'fence');
    setTile(23, r, 'fence');
  }

  // 5 Key buildings & doors
  for (const b of TOWN_BUILDINGS) {
    for (let r = b.row; r < b.row + b.height; r++) {
      for (let c = b.col; c < b.col + b.width; c++) {
        setTile(c, r, 'building');
      }
    }
    setTile(b.doorCol, b.doorRow, 'door');
  }

  return grid;
}

export const TOWN_MAP: TownTileKind[][] = createTownMap();

const MAILBOX_COORDS: ReadonlyArray<{ col: number; row: number }> = [
  { col: 8, row: 7 },
  { col: 12, row: 14 },
  { col: 20, row: 8 },
  { col: 13, row: 16 },
];

export function isTownTileWalkable(col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= TOWN_COLS || row >= TOWN_ROWS) {
    return false;
  }
  if (MAILBOX_COORDS.some((m) => m.col === col && m.row === row)) {
    return false;
  }
  const tile = TOWN_MAP[row][col];
  return tile === 'grass' || tile === 'path' || tile === 'flower' || tile === 'door';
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
): void {
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-4 || dtSeconds <= 0) {
    state.town.isMoving = false;
    return;
  }

  const speedTilesPerSec = 4.6;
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
}

export function buildNpcDialogue(
  state: GameState,
  npcId: TownNpcDef['id'],
): NpcDialogueState {
  if (npcId === 'pollito') {
    const hasRaw = state.town.rawMushrooms > 0;
    return {
      npcId: 'pollito',
      speaker: 'Pollito',
      subtitle: 'Proveedor · Granja familiar',
      spriteId: 'char_pollito',
      text: hasRaw
        ? `Ya llevas ${state.town.rawMushrooms} hongos en la mochila. Llévaselos a Carlitos antes que cojan olor a vaca.`
        : 'Tengo hongos frescos recién sacados del potrero de las vacas. Son baratísimos, aunque no pidas milagros de calidad.',
      options: hasRaw
        ? [{ id: 'close', label: 'Seguir camino', action: 'close' }]
        : [
            { id: 'collect', label: 'Recoger 4 hongos (30% cal)', action: 'collect_pollito' },
            { id: 'close', label: 'Luego paso', action: 'close' },
          ],
    };
  }

  if (npcId === 'carlitos') {
    const hasRaw = state.town.rawMushrooms > 0;
    const options: NpcDialogueState['options'] = [];
    if (hasRaw) {
      options.push({
        id: 'register',
        label: `Subir ${state.town.rawMushrooms} hongos a la web`,
        action: 'register_carlitos',
      });
    }
    options.push({ id: 'open_pc', label: 'Abrir PC (Árbol Web)', action: 'open_pc' });
    options.push({ id: 'close', label: 'Hablar luego', action: 'close' });

    return {
      npcId: 'carlitos',
      speaker: 'Carlitos',
      subtitle: 'Dev peruano · Pijama Pony',
      spriteId: 'char_carlitos',
      text: hasRaw
        ? '¡Habla causa! Qué buen lote trajiste. Sube esos pedidos a la tienda y repártelos por distintos buzones para no levantar sospecha.'
        : '¡Asu mare! Con esta pijama de pony morada programo el doble de rápido. Entra a mi casa o abre la PC para mejorar la web.',
      options,
    };
  }

  const susp = state.town.suspicion;
  const text =
    susp >= 75
      ? 'Oficial Vargas: "Tenemos reportes de envíos raros en los buzones del pueblo. Un paso en falso y decomisamos el lote."'
      : susp >= 35
        ? 'Oficial Vargas: "Andan usando demasiado el mismo buzón últimamente. Estamos vigilando las esquinas."'
        : 'Oficial Vargas: "Todo tranquilo por el pueblo. Si ves paquetes raros en los buzones avísame."';

  return {
    npcId: 'police',
    speaker: 'Oficial Vargas',
    subtitle: `Sospecha actual: ${susp}%`,
    spriteId: 'npc_police',
    text,
    options: [{ id: 'close', label: 'Todo bien, oficial', action: 'close' }],
  };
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
    case 'open_pc':
      state.carlitosPcOpen = true;
      state.statusMessage = 'PC de Carlitos abierta.';
      return { openCarlitosPc: true };
    case 'close':
      return {};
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

  const candidates = [bestDoor, bestNpc, bestMailbox].filter(
    (c): c is { target: TownInteractionTarget; dist: number } => c !== null,
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0].target;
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
      if (!isRestaurantUnlocked(state)) {
        state.statusMessage =
          'Restaurante en obra: alcanza 4.0★ y conecta una red activa para inaugurarlo.';
      } else {
        state.statusMessage =
          '¡Restaurante Gourmet inaugurado! Tus hongos de calidad certificada ya se sirven en sala.';
      }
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

  return { handled: false };
}
