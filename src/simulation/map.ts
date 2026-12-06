import { TERRAIN_WEIGHTS, type EdgeKind, type TerrainType } from '../core/graph';
import {
  EDGE_SPECS,
  GRID_COLS,
  GRID_ROWS,
  MUSHROOM_SPECS,
  TILE_SIZE,
  TOLL_BRIDGE_FEE,
  TOLL_PER_BIOME_CROSSING,
  TOLL_ROAD_FEE,
  ZONE_PRODUCER_DEFS,
  type MushroomSpec,
  type NodeKind,
} from './constants';

export interface BiomeBonus {
  qualityBonus: number;
  capacityBonus: number;
  label: string | null;
}

export interface TileCell {
  col: number;
  row: number;
  terrain: TerrainType;
}

export interface WorldMap {
  cols: number;
  rows: number;
  tileSize: number;
  cells: TileCell[][];
}

export interface EdgeMetrics {
  weight: number;
  buildCost: number;
  crossedBiomes: TerrainType[];
  biomeCrossings: number;
  toll: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

interface BiomeSeed {
  col: number;
  row: number;
  terrain: TerrainType;
  weight?: number;
}

const BIOME_SEEDS: ReadonlyArray<BiomeSeed> = [
  // Pradera central alrededor de Pueblo Capicúa (30, 19) y corredores naturales
  { col: 30, row: 19, terrain: 'meadow', weight: 0.9 },
  { col: 21, row: 14, terrain: 'meadow', weight: 1.05 },
  { col: 41, row: 25, terrain: 'meadow', weight: 1.05 },
  // Bosques (Oeste para Finca de Pollito, Norte-Oeste y Sureste)
  { col: 7, row: 19, terrain: 'forest', weight: 0.9 },
  { col: 9, row: 6, terrain: 'forest', weight: 1.0 },
  { col: 51, row: 31, terrain: 'forest', weight: 0.95 },
  // Desiertos (Norte, Suroeste y Noreste)
  { col: 30, row: 5, terrain: 'desert', weight: 0.95 },
  { col: 12, row: 32, terrain: 'desert', weight: 0.95 },
  { col: 52, row: 8, terrain: 'desert', weight: 0.95 },
  // Pantanos (Este-Centro, Oeste-Sur y Sur)
  { col: 45, row: 15, terrain: 'swamp', weight: 0.95 },
  { col: 18, row: 25, terrain: 'swamp', weight: 1.0 },
  { col: 33, row: 33, terrain: 'swamp', weight: 1.0 },
  // Montañas (Cordilleras Noroeste, Noreste-Centro, Sur-Oeste y Este)
  { col: 19, row: 4, terrain: 'mountain', weight: 1.0 },
  { col: 41, row: 7, terrain: 'mountain', weight: 1.0 },
  { col: 24, row: 34, terrain: 'mountain', weight: 1.0 },
  { col: 53, row: 21, terrain: 'mountain', weight: 0.95 },
];

export function createValleyMap(): WorldMap {
  const cells: TileCell[][] = [];

  for (let row = 0; row < GRID_ROWS; row++) {
    const rowCells: TileCell[] = [];
    for (let col = 0; col < GRID_COLS; col++) {
      // Domain warping orgánico para fronteras de biomas naturales (Voronoi deformado)
      const wx = col + Math.sin(row * 0.24) * 2.5 + Math.cos(col * 0.19) * 1.4;
      const wy = row + Math.cos(col * 0.21) * 2.2 - Math.sin(row * 0.27) * 1.3;

      let bestTerrain: TerrainType = 'meadow';
      let bestDist = Infinity;

      for (const seed of BIOME_SEEDS) {
        const d = Math.hypot(wx - seed.col, wy - seed.row) * (seed.weight ?? 1);
        if (d < bestDist) {
          bestDist = d;
          bestTerrain = seed.terrain;
        }
      }

      // Garantizar bioma exacto en Pueblo Capicúa y productores fijos de zona
      if (col === 30 && row === 19) bestTerrain = 'meadow';
      const zoneDef = ZONE_PRODUCER_DEFS.find((z) => z.col === col && z.row === row);
      if (zoneDef) {
        bestTerrain = zoneDef.terrain;
      }

      rowCells.push({
        col,
        row,
        terrain: bestTerrain,
      });
    }
    cells.push(rowCells);
  }

  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    tileSize: TILE_SIZE,
    cells,
  };
}

export function getMushroomSpecForTerrain(terrain: TerrainType): MushroomSpec {
  switch (terrain) {
    case 'forest':
      return MUSHROOM_SPECS.caquita;
    case 'desert':
      return MUSHROOM_SPECS.picantes;
    case 'swamp':
      return MUSHROOM_SPECS.brillosos;
    case 'mountain':
      return MUSHROOM_SPECS.alpinos;
    case 'meadow':
    case 'road':
      return MUSHROOM_SPECS.enigma;
  }
}

export function getBiomeBonusForNode(terrain: TerrainType, kind: NodeKind): BiomeBonus {
  if (terrain === 'desert' && kind === 'dryer') {
    return {
      qualityBonus: 12,
      capacityBonus: 4,
      label: 'Desierto: secado rápido (+12% cal., +4 cap.)',
    };
  }
  if (terrain === 'forest' && kind === 'source') {
    return {
      qualityBonus: 0,
      capacityBonus: 2,
      label: 'Bosque: Caquita (+2 cap. salida)',
    };
  }
  if (terrain === 'meadow' && kind === 'packer') {
    return {
      qualityBonus: 5,
      capacityBonus: 2,
      label: 'Pradera: empaque ágil (+5% cal., +2 cap.)',
    };
  }
  return {
    qualityBonus: 0,
    capacityBonus: 0,
    label: null,
  };
}

export function getBiomeSummary(terrain: TerrainType): string {
  switch (terrain) {
    case 'desert':
      return 'Desierto (w=1.5) · Hongo Picantes (45% cal., Secaderos +12%)';
    case 'forest':
      return 'Bosque (w=2) · Hongo Caquita (30% cal., +2 cap.)';
    case 'meadow':
      return 'Pradera (w=1) · Hongo Enigma (50% cal., Empaques +5%)';
    case 'swamp':
      return 'Pantano (w=4) · Hongo Brillosos (65% cal., Gourmet)';
    case 'mountain':
      return 'Montaña (w=6) · Hongo Alpinos (75% cal., Pureza máx.)';
    case 'road':
      return 'Carretera (w=0.5) · Tránsito rápido';
  }
}

export function getCell(map: WorldMap, col: number, row: number): TileCell | undefined {
  if (col < 0 || col >= map.cols || row < 0 || row >= map.rows) {
    return undefined;
  }
  return map.cells[row][col];
}

export function tileCenterPx(col: number, row: number, tileSize = TILE_SIZE): { x: number; y: number } {
  return {
    x: (col + 0.5) * tileSize,
    y: (row + 0.5) * tileSize,
  };
}

const TERRAIN_WEAR_RATES: Record<TerrainType, number> = {
  road: 0.5,
  meadow: 1.0,
  forest: 2.0,
  desert: 3.5,
  swamp: 5.5,
  mountain: 7.0,
};

const EDGE_WEAR_FACTOR: Record<EdgeKind, number> = {
  trail: 1.0,
  bridge: 0.45,
  road: 0.25,
  drone: 0,
};

export function getBiomeWearPerCycle(crossedBiomes: TerrainType[], kind: EdgeKind): number {
  const kindFactor = EDGE_WEAR_FACTOR[kind];
  if (kindFactor <= 0 || crossedBiomes.length === 0) {
    return 0;
  }

  let maxWear = 0;
  let sumWear = 0;
  for (const terrain of crossedBiomes) {
    const w = TERRAIN_WEAR_RATES[terrain];
    if (w > maxWear) maxWear = w;
    sumWear += w;
  }

  const rawWear = (maxWear + 0.3 * (sumWear - maxWear)) * kindFactor;
  return round1(rawWear);
}

export function computeEdgeMetrics(
  map: WorldMap,
  from: { col: number; row: number },
  to: { col: number; row: number },
  kind: EdgeKind = 'trail',
  originTerrain?: TerrainType,
): EdgeMetrics {
  const dx = to.col - from.col;
  const dy = to.row - from.row;
  const dist = Math.hypot(dx, dy);

  if (dist <= 1e-6) {
    const cell = getCell(map, from.col, from.row);
    const kindFee = kind === 'road' ? TOLL_ROAD_FEE : kind === 'bridge' ? TOLL_BRIDGE_FEE : 0;
    return {
      weight: 0.5,
      buildCost: EDGE_SPECS[kind].minCost,
      crossedBiomes: cell ? [cell.terrain] : [],
      biomeCrossings: 0,
      toll: kind === 'drone' ? 0 : kindFee,
    };
  }

  const biomeSet = new Set<TerrainType>();
  let totalWeight = 0;
  let prevTerrain: TerrainType | null = null;
  let biomeCrossings = 0;
  const swap = from.col > to.col || (from.col === to.col && from.row > to.row);
  const p0 = swap ? to : from;
  const p1 = swap ? from : to;
  const sdx = p1.col - p0.col;
  const sdy = p1.row - p0.row;

  const steps = Math.max(8, Math.ceil(dist * 4));
  const stepDist = dist / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sampleCol = Math.min(map.cols - 1, Math.max(0, Math.floor(p0.col + sdx * t + 0.5)));
    const sampleRow = Math.min(map.rows - 1, Math.max(0, Math.floor(p0.row + sdy * t + 0.5)));
    const cell = map.cells[sampleRow][sampleCol];
    if (prevTerrain !== null && prevTerrain !== cell.terrain) {
      biomeCrossings += 1;
    }
    prevTerrain = cell.terrain;
    biomeSet.add(cell.terrain);
    if (kind !== 'drone') {
      const baseWeight = kind === 'road' ? TERRAIN_WEIGHTS.road : TERRAIN_WEIGHTS[cell.terrain];
      totalWeight += stepDist * baseWeight;
    }
  }

  if (kind === 'drone') {
    totalWeight = dist * 0.5;
  }

  const weightFactor = originTerrain
    ? getMushroomSpecForTerrain(originTerrain).transportWeightFactor
    : 1.0;
  const weight = round1(Math.max(0.5, totalWeight * weightFactor));
  const spec = EDGE_SPECS[kind];
  const buildCost = Math.max(spec.minCost, Math.round(weight * spec.costPerWeight));
  const toll =
    kind === 'drone'
      ? 0
      : biomeCrossings * TOLL_PER_BIOME_CROSSING +
        (kind === 'road' ? TOLL_ROAD_FEE : kind === 'bridge' ? TOLL_BRIDGE_FEE : 0);

  return { weight, buildCost, crossedBiomes: Array.from(biomeSet), biomeCrossings, toll };
}
