import type { EdgeKind, TerrainType } from '../core/graph';

export const TILE_SIZE = 56;
export const GRID_COLS = 60;
export const GRID_ROWS = 38;

export interface MilestoneSpec {
  level: number;
  name: string;
  biomeLabel: string;
  demand: number;
}

export function computeMilestoneDemand(level: number): number {
  let demand = 20;
  for (let i = 2; i <= level; i++) {
    demand = 2 * demand + 10;
  }
  return demand;
}

export const MILESTONES: MilestoneSpec[] = [
  { level: 1, name: 'Hito 1 · Valle', biomeLabel: 'Valle (Senderos y Dijkstra)', demand: computeMilestoneDemand(1) },
  { level: 2, name: 'Hito 2 · Pantano', biomeLabel: 'Pantano (Carreteras y Kruskal)', demand: computeMilestoneDemand(2) },
  { level: 3, name: 'Hito 3 · Río', biomeLabel: 'Río (Puentes y Corte Mínimo)', demand: computeMilestoneDemand(3) },
  { level: 4, name: 'Hito 4 · Cumbre', biomeLabel: 'Cumbre (Drones S* -> T*)', demand: computeMilestoneDemand(4) },
];

export type NodeKind = 'source' | 'dryer' | 'packer' | 'market';

export const TOWN_NODE_ID = 'node_town';
export const POLLITO_NODE_ID = 'node_pollito';

export interface NodeSpec {
  kind: NodeKind;
  name: string;
  shortLabel: string;
  cost: number;
  stage: number;
  accentColor: string;
}

export const NODE_SPECS: Record<NodeKind, NodeSpec> = {
  source: {
    kind: 'source',
    name: 'Proveedor (s)',
    shortLabel: 's',
    cost: 40,
    stage: 0,
    accentColor: '#2D7D5B',
  },
  dryer: {
    kind: 'dryer',
    name: 'Secadero',
    shortLabel: 'SEC',
    cost: 55,
    stage: 1,
    accentColor: '#C27824',
  },
  packer: {
    kind: 'packer',
    name: 'Empaque',
    shortLabel: 'EMP',
    cost: 65,
    stage: 2,
    accentColor: '#2563EB',
  },
  market: {
    kind: 'market',
    name: 'Mercado (t)',
    shortLabel: 't',
    cost: 40,
    stage: 3,
    accentColor: '#C83E3B',
  },
};

export type MushroomVariety =
  | 'caquita'
  | 'enigma'
  | 'picantes'
  | 'brillosos'
  | 'alpinos';

export interface MushroomSpec {
  variety: MushroomVariety;
  name: string;
  terrain: Exclude<TerrainType, 'road'>;
  biomeName: string;
  baseQuality: number;
  priceMultiplier: number;
  transportWeightFactor: number;
  perkLabel: string;
}

export const MUSHROOM_SPECS: Record<MushroomVariety, MushroomSpec> = {
  caquita: {
    variety: 'caquita',
    name: 'Caquita',
    terrain: 'forest',
    biomeName: 'Bosque',
    baseQuality: 30,
    priceMultiplier: 1.0,
    transportWeightFactor: 1.0,
    perkLabel: '+2 capacidad salida',
  },
  enigma: {
    variety: 'enigma',
    name: 'Enigma',
    terrain: 'meadow',
    biomeName: 'Pradera',
    baseQuality: 50,
    priceMultiplier: 1.05,
    transportWeightFactor: 0.85,
    perkLabel: '+5% calidad en empaques',
  },
  picantes: {
    variety: 'picantes',
    name: 'Picantes',
    terrain: 'desert',
    biomeName: 'Desierto',
    baseQuality: 45,
    priceMultiplier: 1.15,
    transportWeightFactor: 1.15,
    perkLabel: 'Secaderos +12% cal. y +4 cap.',
  },
  brillosos: {
    variety: 'brillosos',
    name: 'Brillosos',
    terrain: 'swamp',
    biomeName: 'Pantano',
    baseQuality: 65,
    priceMultiplier: 1.25,
    transportWeightFactor: 1.45,
    perkLabel: 'Alto valor gourmet si se secan bien',
  },
  alpinos: {
    variety: 'alpinos',
    name: 'Alpinos',
    terrain: 'mountain',
    biomeName: 'Montaña',
    baseQuality: 75,
    priceMultiplier: 1.35,
    transportWeightFactor: 1.75,
    perkLabel: 'Máxima pureza natural',
  },
};

export interface EdgeSpec {
  kind: EdgeKind;
  name: string;
  capacity: number;
  costPerWeight: number;
  minCost: number;
}

export const EDGE_SPECS: Record<EdgeKind, EdgeSpec> = {
  trail: {
    kind: 'trail',
    name: 'Sendero de mulas',
    capacity: 10,
    costPerWeight: 10,
    minCost: 10,
  },
  road: {
    kind: 'road',
    name: 'Carretera',
    capacity: 25,
    costPerWeight: 16,
    minCost: 20,
  },
  bridge: {
    kind: 'bridge',
    name: 'Puente',
    capacity: 15,
    costPerWeight: 22,
    minCost: 30,
  },
  drone: {
    kind: 'drone',
    name: 'Ruta aérea (dron)',
    capacity: 20,
    costPerWeight: 28,
    minCost: 45,
  },
};

export const INITIAL_BUDGET = 480;
export const REFUND_RATIO = 0.5;
export const BASE_SALE_PRICE = 14;
export const SHIPPING_COST_PER_WEIGHT = 0.45;
export const MAX_SHIPPING_PENALTY = 12;
export const MIN_MARGIN_PER_UNIT = 2;
export const CYCLE_DURATION_SEC = 2.5;
export const MILESTONE_STREAK_TARGET = 3;
export const MAX_PARALLEL_EDGES = 4;

export const POLLITO_BASE_QUALITY = 30;
export const DRYER_BASE_QUALITY_BONUS = 25;
export const PACKER_BASE_QUALITY_BONUS = 20;
export const NODE_QUALITY_STEP = 10;
export const NODE_CAPACITY_STEP = 5;
export const MAX_NODE_UPGRADE_LEVEL = 3;
export const NODE_QUALITY_UPGRADE_BASE_COST = 60;
export const NODE_CAPACITY_UPGRADE_BASE_COST = 50;

export const MANUAL_POLLITO_BATCH_QTY = 4;
export const MANUAL_POST_BASE_REWARD = 18;

export const MAILBOX_HEAT_PER_USE = 40;
export const MAILBOX_REPEAT_PENALTY = 20;
export const MAILBOX_OTHER_COOLDOWN_ON_ROTATE = 15;
export const MAILBOX_CYCLE_COOLDOWN = 6;
export const MAILBOX_LOCK_THRESHOLD = 100;
export const MAILBOX_LOCK_CYCLES = 3;
export const SUSPICION_FINE_AMOUNT = 35;

export const MIN_REPUTATION = 1.0;
export const MAX_REPUTATION = 5.0;
export const INITIAL_REPUTATION = 2.0;
export const RESTAURANT_UNLOCK_REPUTATION = 4.0;

export const TOWN_COLS = 40;
export const TOWN_ROWS = 32;
export const TOWN_TILE_SIZE = 48;

export const TOWN_SPAWN = {
  x: 16.5,
  y: 16.5,
  facing: 'down' as const,
};

export interface TownMailboxDef {
  id: string;
  name: string;
  col: number;
  row: number;
}

export const TOWN_MAILBOX_DEFS: ReadonlyArray<TownMailboxDef> = [
  { id: 'mb_norte', name: 'Buzón Norte', col: 9, row: 7 },
  { id: 'mb_plaza', name: 'Buzón Fuente', col: 13, row: 18 },
  { id: 'mb_este', name: 'Buzón Tech', col: 24, row: 7 },
  { id: 'mb_sur', name: 'Buzón Sur', col: 17, row: 27 },
  { id: 'mb_oeste', name: 'Buzón Oeste', col: 3, row: 14 },
  { id: 'mb_parque', name: 'Buzón Río', col: 33, row: 12 },
];

export const INTERIOR_COLS = 10;
export const INTERIOR_ROWS = 7;
export const INTERIOR_TILE_SIZE = 56;
