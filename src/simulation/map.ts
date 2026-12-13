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

export interface TileCoord {
  col: number;
  row: number;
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
  path: TileCoord[];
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

export function getTileStepWeight(terrain: TerrainType, kind: EdgeKind = 'trail'): number {
  if (kind === 'road' || kind === 'drone') {
    return TERRAIN_WEIGHTS.road;
  }
  return TERRAIN_WEIGHTS[terrain];
}

export function validateTilePath(
  map: WorldMap,
  from: TileCoord,
  to: TileCoord,
  path: ReadonlyArray<TileCoord>,
): { ok: boolean; reason?: string } {
  if (path.length < 2) {
    return { ok: false, reason: 'La ruta debe recorrer al menos la casilla origen y la destino.' };
  }
  const first = path[0];
  const last = path[path.length - 1];
  if (first.col !== from.col || first.row !== from.row) {
    return { ok: false, reason: 'La ruta debe comenzar en la casilla del nodo origen.' };
  }
  if (last.col !== to.col || last.row !== to.row) {
    return { ok: false, reason: 'La ruta debe terminar en la casilla del nodo destino.' };
  }

  const visited = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    if (
      !Number.isInteger(step.col) ||
      !Number.isInteger(step.row) ||
      step.col < 0 ||
      step.col >= map.cols ||
      step.row < 0 ||
      step.row >= map.rows
    ) {
      return { ok: false, reason: 'La ruta contiene casillas fuera de los límites del mapa.' };
    }
    const key = step.row * map.cols + step.col;
    if (visited.has(key)) {
      return { ok: false, reason: 'La ruta no puede pasar dos veces por la misma casilla.' };
    }
    visited.add(key);

    if (i > 0) {
      const prev = path[i - 1];
      const manhattan = Math.abs(step.col - prev.col) + Math.abs(step.row - prev.row);
      if (manhattan !== 1) {
        return {
          ok: false,
          reason: 'La ruta debe avanzar en pasos discretos ortogonales (sin diagonales ni saltos).',
        };
      }
    }
  }

  return { ok: true };
}

const ORTHO_DIRS: ReadonlyArray< readonly [number, number] > = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Calcula un camino discreto ortogonal de peso mínimo en la cuadrícula de casillas.
 * Canonicaliza el orden de los extremos para garantizar simetría exacta (a -> b vs b -> a).
 */
export function findShortestTilePath(
  map: WorldMap,
  from: TileCoord,
  to: TileCoord,
  kind: EdgeKind = 'trail',
): TileCoord[] {
  const clampCol = (c: number): number => Math.min(map.cols - 1, Math.max(0, Math.floor(c)));
  const clampRow = (r: number): number => Math.min(map.rows - 1, Math.max(0, Math.floor(r)));
  const startCoord: TileCoord = { col: clampCol(from.col), row: clampRow(from.row) };
  const endCoord: TileCoord = { col: clampCol(to.col), row: clampRow(to.row) };

  if (startCoord.col === endCoord.col && startCoord.row === endCoord.row) {
    return [startCoord];
  }

  const swap =
    startCoord.col > endCoord.col ||
    (startCoord.col === endCoord.col && startCoord.row > endCoord.row);
  const p0 = swap ? endCoord : startCoord;
  const p1 = swap ? startCoord : endCoord;

  const cols = map.cols;
  const rows = map.rows;
  const total = cols * rows;
  const startIdx = p0.row * cols + p0.col;
  const goalIdx = p1.row * cols + p1.col;

  const gScore = new Float64Array(total);
  gScore.fill(Infinity);
  const parent = new Int32Array(total);
  parent.fill(-1);
  const closed = new Uint8Array(total);

  const p0Cell = map.cells[p0.row][p0.col];
  gScore[startIdx] = getTileStepWeight(p0Cell.terrain, kind);

  // Min-heap compacto de índices con prioridad f = g + 0.5 * distManhattan
  const heapIdx: number[] = [startIdx];
  const heapF: number[] = [
    gScore[startIdx] + 0.5 * (Math.abs(p1.col - p0.col) + Math.abs(p1.row - p0.row)),
  ];

  const pushHeap = (idx: number, f: number): void => {
    heapIdx.push(idx);
    heapF.push(f);
    let i = heapIdx.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] < heapF[i] || (heapF[p] === heapF[i] && heapIdx[p] <= heapIdx[i])) break;
      [heapIdx[p], heapIdx[i]] = [heapIdx[i], heapIdx[p]];
      [heapF[p], heapF[i]] = [heapF[i], heapF[p]];
      i = p;
    }
  };

  const popHeap = (): number => {
    const top = heapIdx[0];
    const lastIdx = heapIdx.pop()!;
    const lastF = heapF.pop()!;
    if (heapIdx.length > 0) {
      heapIdx[0] = lastIdx;
      heapF[0] = lastF;
      let i = 0;
      const len = heapIdx.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (
          l < len &&
          (heapF[l] < heapF[s] || (heapF[l] === heapF[s] && heapIdx[l] < heapIdx[s]))
        ) {
          s = l;
        }
        if (
          r < len &&
          (heapF[r] < heapF[s] || (heapF[r] === heapF[s] && heapIdx[r] < heapIdx[s]))
        ) {
          s = r;
        }
        if (s === i) break;
        [heapIdx[i], heapIdx[s]] = [heapIdx[s], heapIdx[i]];
        [heapF[i], heapF[s]] = [heapF[s], heapF[i]];
        i = s;
      }
    }
    return top;
  };

  while (heapIdx.length > 0) {
    const curr = popHeap();
    if (closed[curr]) continue;
    closed[curr] = 1;
    if (curr === goalIdx) break;

    const cCol = curr % cols;
    const cRow = (curr - cCol) / cols;
    const baseG = gScore[curr];

    for (const [dc, dr] of ORTHO_DIRS) {
      const nCol = cCol + dc;
      const nRow = cRow + dr;
      if (nCol < 0 || nCol >= cols || nRow < 0 || nRow >= rows) continue;
      const nIdx = nRow * cols + nCol;
      if (closed[nIdx]) continue;

      const stepW = getTileStepWeight(map.cells[nRow][nCol].terrain, kind);
      const candG = baseG + stepW;
      if (candG < gScore[nIdx] - 1e-12) {
        gScore[nIdx] = candG;
        parent[nIdx] = curr;
        const h = 0.5 * (Math.abs(p1.col - nCol) + Math.abs(p1.row - nRow));
        pushHeap(nIdx, candG + h);
      }
    }
  }

  const built: TileCoord[] = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    const col = cursor % cols;
    const row = (cursor - col) / cols;
    built.push({ col, row });
    if (cursor === startIdx) break;
    cursor = parent[cursor];
  }
  built.reverse();

  if (swap) {
    built.reverse();
  }
  return built;
}

function buildLSegment(tip: TileCoord, target: TileCoord, horizontalFirst: boolean): TileCoord[] {
  const seg: TileCoord[] = [];
  let c = tip.col;
  let r = tip.row;
  const stepC = target.col >= c ? 1 : -1;
  const stepR = target.row >= r ? 1 : -1;

  if (horizontalFirst) {
    while (c !== target.col) {
      c += stepC;
      seg.push({ col: c, row: r });
    }
    while (r !== target.row) {
      r += stepR;
      seg.push({ col: c, row: r });
    }
  } else {
    while (r !== target.row) {
      r += stepR;
      seg.push({ col: c, row: r });
    }
    while (c !== target.col) {
      c += stepC;
      seg.push({ col: c, row: r });
    }
  }
  return seg;
}

/**
 * Extiende (o rebobina si `target` ya fue visitado) un trazo discreto ortogonal sin auto-cruces.
 */
export function extendOrthogonalPath(
  map: WorldMap,
  currentPath: ReadonlyArray<TileCoord>,
  target: TileCoord,
): TileCoord[] {
  if (
    target.col < 0 ||
    target.col >= map.cols ||
    target.row < 0 ||
    target.row >= map.rows
  ) {
    return currentPath.map((p) => ({ col: p.col, row: p.row }));
  }
  if (currentPath.length === 0) {
    return [{ col: target.col, row: target.row }];
  }

  const existingIdx = currentPath.findIndex(
    (p) => p.col === target.col && p.row === target.row,
  );
  if (existingIdx !== -1) {
    return currentPath.slice(0, existingIdx + 1).map((p) => ({ col: p.col, row: p.row }));
  }

  const base = currentPath.map((p) => ({ col: p.col, row: p.row }));
  const tip = base[base.length - 1];
  if (Math.abs(target.col - tip.col) + Math.abs(target.row - tip.row) === 1) {
    base.push({ col: target.col, row: target.row });
    return base;
  }

  const cols = map.cols;
  const occupied = new Set<number>(base.map((p) => p.row * cols + p.col));
  const isClean = (seg: TileCoord[]): boolean =>
    seg.every((p) => !occupied.has(p.row * cols + p.col));

  const prev = base.length >= 2 ? base[base.length - 2] : null;
  const preferHorizontal = prev
    ? prev.row === tip.row
    : Math.abs(target.col - tip.col) >= Math.abs(target.row - tip.row);

  const l1 = buildLSegment(tip, target, preferHorizontal);
  if (isClean(l1)) {
    return [...base, ...l1];
  }
  const l2 = buildLSegment(tip, target, !preferHorizontal);
  if (isClean(l2)) {
    return [...base, ...l2];
  }

  // Fallback BFS evitando las casillas ya trazadas
  const total = cols * map.rows;
  const startIdx = tip.row * cols + tip.col;
  const goalIdx = target.row * cols + target.col;
  const parent = new Int32Array(total);
  parent.fill(-1);
  const seen = new Uint8Array(total);
  for (const key of occupied) {
    if (key !== startIdx) seen[key] = 1;
  }
  seen[startIdx] = 1;

  const queue: number[] = [startIdx];
  let head = 0;
  let found = false;
  while (head < queue.length && !found) {
    const curr = queue[head++];
    const cc = curr % cols;
    const cr = (curr - cc) / cols;
    for (const [dc, dr] of ORTHO_DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= map.rows) continue;
      const nIdx = nr * cols + nc;
      if (seen[nIdx]) continue;
      seen[nIdx] = 1;
      parent[nIdx] = curr;
      if (nIdx === goalIdx) {
        found = true;
        break;
      }
      queue.push(nIdx);
    }
  }

  if (!found) {
    return base;
  }

  const tail: TileCoord[] = [];
  let cur = goalIdx;
  while (cur !== startIdx && cur !== -1) {
    const col = cur % cols;
    const row = (cur - col) / cols;
    tail.push({ col, row });
    cur = parent[cur];
  }
  tail.reverse();
  return [...base, ...tail];
}

export function computeEdgeMetrics(
  map: WorldMap,
  from: TileCoord,
  to: TileCoord,
  kind: EdgeKind = 'trail',
  originTerrain?: TerrainType,
  customPath?: ReadonlyArray<TileCoord>,
): EdgeMetrics {
  const resolvedPath: TileCoord[] =
    customPath && customPath.length > 0
      ? customPath.map((p) => ({ col: p.col, row: p.row }))
      : findShortestTilePath(map, from, to, kind);

  if (resolvedPath.length <= 1) {
    const only = resolvedPath[0] ?? { col: from.col, row: from.row };
    const cell = getCell(map, only.col, only.row);
    const kindFee = kind === 'road' ? TOLL_ROAD_FEE : kind === 'bridge' ? TOLL_BRIDGE_FEE : 0;
    const baseTileW = cell ? getTileStepWeight(cell.terrain, kind) : 0.5;
    const weightFactor = originTerrain
      ? getMushroomSpecForTerrain(originTerrain).transportWeightFactor
      : 1.0;
    const weight = round1(Math.max(0.5, baseTileW * weightFactor));
    return {
      weight,
      buildCost: Math.max(EDGE_SPECS[kind].minCost, Math.round(weight * EDGE_SPECS[kind].costPerWeight)),
      crossedBiomes: cell ? [cell.terrain] : [],
      biomeCrossings: 0,
      toll: kind === 'drone' ? 0 : kindFee,
      path: [only],
    };
  }

  const biomeSet = new Set<TerrainType>();
  let totalWeight = 0;
  let prevTerrain: TerrainType | null = null;
  let biomeCrossings = 0;

  for (const step of resolvedPath) {
    const cell = getCell(map, step.col, step.row);
    if (!cell) continue;
    if (prevTerrain !== null && prevTerrain !== cell.terrain) {
      biomeCrossings += 1;
    }
    prevTerrain = cell.terrain;
    biomeSet.add(cell.terrain);
    totalWeight += getTileStepWeight(cell.terrain, kind);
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

  return {
    weight,
    buildCost,
    crossedBiomes: Array.from(biomeSet),
    biomeCrossings,
    toll,
    path: resolvedPath,
  };
}
