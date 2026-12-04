import { TERRAIN_WEIGHTS, type EdgeKind, type TerrainType } from '../core/graph';
import { EDGE_SPECS, GRID_COLS, GRID_ROWS, TILE_SIZE } from './constants';

export interface TileCell {
  col: number;
  row: number;
  terrain: TerrainType;
  isSourceZone: boolean;
  isMarketZone: boolean;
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
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function createValleyMap(): WorldMap {
  const cells: TileCell[][] = [];

  for (let row = 0; row < GRID_ROWS; row++) {
    const rowCells: TileCell[] = [];
    for (let col = 0; col < GRID_COLS; col++) {
      let terrain: TerrainType = 'meadow';
      let isSourceZone = false;
      let isMarketZone = false;

      // Franja oeste: Bosque fuente (s)
      if (col >= 1 && col <= 4 && row >= 2 && row <= 12) {
        terrain = 'forest';
        isSourceZone = true;
      }

      // Franja este: Mercado sumidero (t)
      if (col >= 19 && col <= 22 && row >= 2 && row <= 12) {
        terrain = 'meadow';
        isMarketZone = true;
      }

      // Parches orgánicos de pantano (w = 4) en el corredor central para incentivar desvíos Dijkstra
      const dSwampNorth = Math.hypot((col - 10) / 2.2, (row - 4.5) / 1.8);
      const dSwampSouth = Math.hypot((col - 14) / 2.3, (row - 9.8) / 2.0);
      if (dSwampNorth <= 1.05 || dSwampSouth <= 1.05) {
        terrain = 'swamp';
      }

      // Arboleda intermedia (w = 2)
      const dMidForest = Math.hypot((col - 11.5) / 1.8, (row - 7.5) / 1.4);
      if (terrain === 'meadow' && dMidForest <= 1.0) {
        terrain = 'forest';
      }

      rowCells.push({
        col,
        row,
        terrain,
        isSourceZone,
        isMarketZone,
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

export function computeEdgeMetrics(
  map: WorldMap,
  from: { col: number; row: number },
  to: { col: number; row: number },
  kind: EdgeKind = 'trail',
): EdgeMetrics {
  const dx = to.col - from.col;
  const dy = to.row - from.row;
  const dist = Math.hypot(dx, dy);

  if (dist <= 1e-6) {
    return { weight: 0.5, buildCost: EDGE_SPECS[kind].minCost };
  }

  let totalWeight = 0;
  if (kind === 'drone') {
    totalWeight = dist * 0.5;
  } else {
    const steps = Math.max(8, Math.ceil(dist * 4));
    const stepDist = dist / steps;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sampleCol = Math.min(map.cols - 1, Math.max(0, Math.floor(from.col + dx * t + 0.5)));
      const sampleRow = Math.min(map.rows - 1, Math.max(0, Math.floor(from.row + dy * t + 0.5)));
      const cell = map.cells[sampleRow][sampleCol];
      const baseWeight = kind === 'road' ? TERRAIN_WEIGHTS.road : TERRAIN_WEIGHTS[cell.terrain];
      totalWeight += stepDist * baseWeight;
    }
  }

  const weight = round1(Math.max(0.5, totalWeight));
  const spec = EDGE_SPECS[kind];
  const buildCost = Math.max(spec.minCost, Math.round(weight * spec.costPerWeight));

  return { weight, buildCost };
}
