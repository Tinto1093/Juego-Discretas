import type { EdgeKind, TerrainType } from '../core/graph';
import type { SpriteId } from '../render/spriteRegistry';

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

export type NodeKind = 'source' | 'dryer' | 'packer' | 'market' | 'laundry';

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
  laundry: {
    kind: 'laundry',
    name: 'Fachada',
    shortLabel: 'LAV',
    cost: 85,
    stage: 4,
    accentColor: '#7C3AED',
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

export interface ZoneProducerDef {
  id: string;
  label: string;
  col: number;
  row: number;
  terrain: Exclude<TerrainType, 'road'>;
  variety: MushroomVariety;
  unlockMilestone: 0 | 1 | 2 | 3;
  baseQuality: number;
  priceMultiplier: number;
  environmentKind: 'pollito_farm' | 'source';
}

export const ZONE_PRODUCER_DEFS: ReadonlyArray<ZoneProducerDef> = [
  {
    id: POLLITO_NODE_ID,
    label: 'Finca de Polla Joven',
    col: 7,
    row: 19,
    terrain: 'forest',
    variety: 'caquita',
    unlockMilestone: 0,
    baseQuality: MUSHROOM_SPECS.caquita.baseQuality,
    priceMultiplier: MUSHROOM_SPECS.caquita.priceMultiplier,
    environmentKind: 'pollito_farm',
  },
  {
    id: 'node_zone_meadow',
    label: 'Finca Pradera Este',
    col: 41,
    row: 25,
    terrain: 'meadow',
    variety: 'enigma',
    unlockMilestone: 1,
    baseQuality: MUSHROOM_SPECS.enigma.baseQuality,
    priceMultiplier: MUSHROOM_SPECS.enigma.priceMultiplier,
    environmentKind: 'source',
  },
  {
    id: 'node_zone_desert',
    label: 'Invernadero Desierto Sur',
    col: 12,
    row: 32,
    terrain: 'desert',
    variety: 'picantes',
    unlockMilestone: 1,
    baseQuality: MUSHROOM_SPECS.picantes.baseQuality,
    priceMultiplier: MUSHROOM_SPECS.picantes.priceMultiplier,
    environmentKind: 'source',
  },
  {
    id: 'node_zone_swamp',
    label: 'Cultivo Pantano Este',
    col: 45,
    row: 15,
    terrain: 'swamp',
    variety: 'brillosos',
    unlockMilestone: 2,
    baseQuality: MUSHROOM_SPECS.brillosos.baseQuality,
    priceMultiplier: MUSHROOM_SPECS.brillosos.priceMultiplier,
    environmentKind: 'source',
  },
  {
    id: 'node_zone_mountain',
    label: 'Estación Cumbre Noroeste',
    col: 19,
    row: 4,
    terrain: 'mountain',
    variety: 'alpinos',
    unlockMilestone: 3,
    baseQuality: MUSHROOM_SPECS.alpinos.baseQuality,
    priceMultiplier: MUSHROOM_SPECS.alpinos.priceMultiplier,
    environmentKind: 'source',
  },
];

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
/** Un día de juego dura 10 minutos reales: 240 ciclos de 2.5 s. */
export const CYCLES_PER_DAY = 240;
/** El Día empieza a las 6:00; de noche (20:00–6:00) se puede dormir. */
export const DAY_START_HOUR = 6;

export function getDayNumber(cycleCount: number): number {
  return Math.floor(Math.max(0, cycleCount) / CYCLES_PER_DAY) + 1;
}

/** Hora del día en [0, 24), con `cycleFraction` = avance del ciclo actual (0..1). */
export function getHourOfDay(cycleCount: number, cycleFraction = 0): number {
  const inDay = (Math.max(0, cycleCount) % CYCLES_PER_DAY) + cycleFraction;
  return (DAY_START_HOUR + (inDay / CYCLES_PER_DAY) * 24) % 24;
}

export function isNightHour(hour: number): boolean {
  return hour >= 20 || hour < DAY_START_HOUR;
}

/** Opacidad del velo nocturno: 0 de 7:00 a 18:00, sube al atardecer, máximo de 20:00 a 5:00. */
export function getNightDarkness(hour: number): number {
  const MAX = 0.55;
  if (hour >= 7 && hour < 18) return 0;
  if (hour >= 18 && hour < 20) return ((hour - 18) / 2) * MAX;
  if (hour >= 5 && hour < 7) return (1 - (hour - 5) / 2) * MAX;
  return MAX;
}

export function formatClock(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 6) * 10;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Las vías duran un 200 % más (3×): el desgaste por ciclo se divide entre 3. */
export const ROUTE_WEAR_SCALE = 1 / 3;

export const MILESTONE_STREAK_TARGET = 3;
export const MAX_PARALLEL_EDGES = 4;

export const TOLL_PER_BIOME_CROSSING = 2;
export const TOLL_ROAD_FEE = 2;
export const TOLL_BRIDGE_FEE = 3;
export const AUTO_MARKET_BASE_DRAIN = 2;

export const CRYPTO_DAG_GATEWAY_NODE_ID = 'ml_wallets';
export const CRYPTO_REVENUE_SHARE = 0.7;
export const LAUNDRY_BASE_CAPACITY = 60;
export const LAUNDRY_CAPACITY_STEP = 25;
export const LAUNDRY_BASE_FEE = 0.12;
export const LAUNDRY_FEE_STEP = 0.03;
export const MIN_LAUNDRY_FEE = 0.02;
export const KRUSKAL_EFFICIENCY_THRESHOLD = 75;
export const KRUSKAL_MARGIN_BONUS_MULTIPLIER = 1.1;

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

export interface TownAmbientNpcDef {
  id: string;
  name: string;
  role: string;
  col: number;
  row: number;
  spriteId: SpriteId;
  shirtColor: string;
  hairColor: string;
  accentColor: string;
  ambientLines: string[];
}

export const TOWN_AMBIENT_NPCS: ReadonlyArray<TownAmbientNpcDef> = [
  {
    id: 'dona_marta',
    name: 'Doña Marta',
    role: 'Vecina vigilante',
    col: 15,
    row: 8,
    spriteId: 'char_player',
    shirtColor: '#EC4899',
    hairColor: '#94A3B8',
    accentColor: '#DB2777',
    ambientLines: [
      '¡Ave María pues! Desde que Carlitos no sale de ese cuarto, el Wi-Fi del barrio vuela.',
      'Este pueblo es tan tranquilo que la noticia de la semana fue la gallina que se escapó de la plaza.',
      'El Oficial Vargas pasa por esta esquina cada tarde y siempre dice lo mismo: aquí nunca pasa nada.',
    ],
  },
  {
    id: 'memo',
    name: 'Memo',
    role: 'Domiciliario en bici',
    col: 26,
    row: 8,
    spriteId: 'char_player',
    shirtColor: '#F59E0B',
    hairColor: '#1E293B',
    accentColor: '#D97706',
    ambientLines: [
      'Parce, me tocó subir loma sin frenos con cuatro cajas de la ferretería hasta el Barrio Norte.',
      'Un consejo de mensajero: si siempre usas el mismo buzón, hasta las palomas se aprenden tu cara.',
      'Cuando armes carreteras en el mapa, avísame para cambiar la bici por una moto con parrilla.',
    ],
  },
  {
    id: 'don_fabio',
    name: 'Don Fabio',
    role: 'Pensionado de la plaza',
    col: 15,
    row: 19,
    spriteId: 'char_player',
    shirtColor: '#14B8A6',
    hairColor: '#CBD5E1',
    accentColor: '#0D9488',
    ambientLines: [
      'Aquí sentado en la fuente veo quién mete sobres rápido y quién mira pa’ todos lados antes de cruzar.',
      'En mis tiempos todo se resolvía a pie; ahora hasta el panadero tiene ruta óptima de Dijkstra.',
      'Mucho movimiento por el Barrio Norte últimamente, ¿no? Cuida el calor de tu casa antes de que llegue la ronda.',
    ],
  },
  {
    id: 'sofia',
    name: 'Sofía',
    role: 'Crítica gastronómica',
    col: 20,
    row: 23,
    spriteId: 'char_player',
    shirtColor: '#8B5CF6',
    hairColor: '#451A03',
    accentColor: '#7C3AED',
    ambientLines: [
      'Llevo semanas reseñando cafés aguados esperando que inauguren ese Restaurante Gourmet de la esquina.',
      'Si la comida llega fría o mal empacada, le clavo 1★ sin piedad. La presentación es todo, chef.',
      'Dicen que en la capital los paladares finos pagan lo que sea por ingredientes exóticos. Aquí solo hay arepa y tinto.',
    ],
  },
  {
    id: 'flaco',
    name: 'El Flaco',
    role: 'Cliente frecuente',
    col: 11,
    row: 22,
    spriteId: 'char_player',
    shirtColor: '#22C55E',
    hairColor: '#0F172A',
    accentColor: '#16A34A',
    ambientLines: [
      'Bro, la página de Carlitos carga más rápido que la del banco. No sé qué vende, pero el diseño está brutal.',
      'En este pueblo no pasa nada desde el festival del maíz. Ojalá alguien abra algo nuevo.',
      'Mi último paquete llegó envuelto como regalo de cumpleaños. 10/10 en embalaje.',
    ],
  },
];

export interface PolicePatrolTemplate {
  id: string;
  name: string;
  zoneLabel: string;
  speed: number;
  visionRange: number;
  waypoints: Array<{ col: number; row: number }>;
}

export const POLICE_PATROL_ROUTES: ReadonlyArray<PolicePatrolTemplate> = [
  {
    id: 'vargas',
    name: 'Oficial Vargas',
    zoneLabel: 'Plaza / Norte',
    speed: 1.8,
    visionRange: 4.5,
    waypoints: [
      { col: 21, row: 14 },
      { col: 21, row: 18 },
      { col: 17, row: 18 },
      { col: 17, row: 16 },
      { col: 11, row: 16 },
      { col: 17, row: 16 },
      { col: 17, row: 12 },
      { col: 21, row: 12 },
    ],
  },
  {
    id: 'patrol_north',
    name: 'Oficial Méndez',
    zoneLabel: 'Barrio Norte / Casa',
    speed: 2.0,
    visionRange: 4.5,
    waypoints: [
      { col: 5, row: 9 },
      { col: 24, row: 9 },
      { col: 19, row: 9 },
      { col: 19, row: 13 },
      { col: 15, row: 13 },
      { col: 15, row: 16 },
      { col: 5, row: 16 },
    ],
  },
  {
    id: 'patrol_west',
    name: 'Oficial Ríos',
    zoneLabel: 'Zona Oeste / Salida',
    speed: 2.0,
    visionRange: 4.5,
    waypoints: [
      { col: 2, row: 16 },
      { col: 5, row: 16 },
      { col: 5, row: 28 },
      { col: 19, row: 28 },
      { col: 19, row: 22 },
      { col: 5, row: 22 },
      { col: 5, row: 16 },
    ],
  },
  {
    id: 'patrol_east',
    name: 'Oficial Castillo',
    zoneLabel: 'Ruta Este / Buzones',
    speed: 2.1,
    visionRange: 5.0,
    waypoints: [
      { col: 32, row: 16 },
      { col: 37, row: 16 },
      { col: 32, row: 16 },
      { col: 32, row: 9 },
      { col: 24, row: 9 },
      { col: 32, row: 9 },
      { col: 32, row: 28 },
      { col: 24, row: 28 },
      { col: 32, row: 28 },
    ],
  },
];
