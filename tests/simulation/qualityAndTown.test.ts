import { describe, expect, it } from 'vitest';
import type { TerrainType } from '../../src/core/graph';
import {
  renderCharacterPortrait,
} from '../../src/render/characterPortrait';
import {
  SPRITE_IDS,
  SpriteRegistry,
  type SpriteId,
} from '../../src/render/spriteRegistry';
import {
  FAME_RUSH_STEP,
  MONEY_RUSH_STEP,
  RUSH_DURATION_CYCLES,
  computeCharacterMood,
  updateCharacterMoodRush,
} from '../../src/simulation/characterMood';
import {
  getActiveMission,
} from '../../src/simulation/missions';
import {
  DRYER_BASE_QUALITY_BONUS,
  INITIAL_REPUTATION,
  INTERIOR_COLS,
  INTERIOR_ROWS,
  MANUAL_POLLITO_BATCH_QTY,
  MAX_REPUTATION,
  MIN_REPUTATION,
  MUSHROOM_SPECS,
  NODE_CAPACITY_STEP,
  NODE_QUALITY_STEP,
  PACKER_BASE_QUALITY_BONUS,
  POLLITO_BASE_QUALITY,
  POLLITO_NODE_ID,
  TOWN_COLS,
  TOWN_MAILBOX_DEFS,
  TOWN_NODE_ID,
  TOWN_ROWS,
  TOWN_SPAWN,
} from '../../src/simulation/constants';
import {
  debugBoostReputation,
  debugGrantBudget,
  debugStepCycle,
  debugUnlockAllDag,
  setupDebugGraphScenario,
} from '../../src/simulation/debug';
import {
  advanceSimulation,
  collectFromPollito,
  computeNetworkPriceMultiplier,
  deleteNode,
  discoverPollitoFarm,
  dispatchAtPostOffice,
  dispatchFromMailbox,
  getEffectiveEdgeCapacity,
  getNodeById,
  isRestaurantUnlocked,
  placeEdge,
  placeNode,
  registerOrderWithCarlitos,
  unlockWebUpgrade,
  upgradeNodeInInterior,
} from '../../src/simulation/engine';
import {
  enterInterior,
  enterNodeEnvironment,
  exitInterior,
  getInteriorRoomDef,
  getNearbyInteriorStation,
  interactInInterior,
  isInteriorTileWalkable,
  moveInteriorPlayer,
} from '../../src/simulation/interiors';
import {
  computeEdgeMetrics,
  createValleyMap,
  getBiomeBonusForNode,
  getCell,
  getMushroomSpecForTerrain,
} from '../../src/simulation/map';
import { createInitialGameState, type GameState } from '../../src/simulation/state';
import {
  TOWN_BUILDINGS,
  TOWN_EMPTY_BUILDINGS,
  TOWN_EXIT_GATES,
  TOWN_MAP,
  TOWN_NPCS,
  TOWN_SIGNS,
  applyDialogueOption,
  getNearbyTownInteraction,
  interactInTown,
  isTownTileWalkable,
  moveTownPlayer,
} from '../../src/simulation/town';
import { computeWebEffects, WEB_DAG_NODES } from '../../src/simulation/webTree';

interface MockCanvasCall {
  op: string;
  args: unknown[];
}

function createMockCtx(): {
  ctx: CanvasRenderingContext2D;
  calls: MockCanvasCall[];
  getSaveDepth: () => number;
} {
  const calls: MockCanvasCall[] = [];
  let saveDepth = 0;

  const mock = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    save() {
      saveDepth += 1;
      calls.push({ op: 'save', args: [] });
    },
    restore() {
      saveDepth -= 1;
      calls.push({ op: 'restore', args: [] });
    },
    translate(x: number, y: number) {
      calls.push({ op: 'translate', args: [x, y] });
    },
    scale(x: number, y: number) {
      calls.push({ op: 'scale', args: [x, y] });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ op: 'fillRect', args: [x, y, w, h] });
    },
    drawImage(...args: unknown[]) {
      calls.push({ op: 'drawImage', args });
    },
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    calls,
    getSaveDepth: () => saveDepth,
  };
}

function buildBasicChain(state: GameState): {
  sourceId: string;
  dryerId: string;
  packerId: string;
  marketId: string;
} {
  state.budget = 5000;
  expect(placeNode(state, 'source', 9, 6).ok).toBe(true);
  expect(placeNode(state, 'dryer', 21, 14).ok).toBe(true);
  expect(placeNode(state, 'packer', 28, 17).ok).toBe(true);

  const [source, dryer, packer] = state.nodes.slice(-3);
  const marketId = TOWN_NODE_ID;
  expect(placeEdge(state, source.id, dryer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, dryer.id, packer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, packer.id, marketId, 'trail').ok).toBe(true);

  return {
    sourceId: source.id,
    dryerId: dryer.id,
    packerId: packer.id,
    marketId,
  };
}

function sumMinCutCapacity(state: GameState): number {
  let total = 0;
  for (const edge of state.edges) {
    if (state.analysis.minCutEdgeIds.has(edge.id)) {
      total += getEffectiveEdgeCapacity(state, edge);
    }
  }
  return total;
}

describe('SpriteRegistry (R3)', () => {
  it('expone exactamente los 21 SPRITE_IDS esperados y es seguro en entorno Node', () => {
    const expectedIds: SpriteId[] = [
      'tile_grass',
      'tile_path',
      'tile_forest',
      'tile_desert',
      'tile_swamp',
      'tile_water',
      'tile_mountain',
      'char_player',
      'char_carlitos',
      'char_pollito',
      'npc_police',
      'node_house',
      'node_farm',
      'node_dryer',
      'node_packer',
      'node_post_market',
      'node_restaurant',
      'node_restaurant_wide',
      'item_mushroom_raw',
      'item_mushroom_packed',
      'prop_fountain',
    ];

    expect(SPRITE_IDS).toHaveLength(21);
    expect(new Set(SPRITE_IDS).size).toBe(21);
    expect([...SPRITE_IDS]).toEqual(expectedIds);

    const registry = new SpriteRegistry();
    expect(() => registry.preloadAll()).not.toThrow();

    for (const id of SPRITE_IDS) {
      expect(registry.hasLoadedSprite(id)).toBe(false);
    }
  });

  it('renderiza placeholders deterministas para los 18 IDs con CanvasRenderingContext2D mockeado', () => {
    const registry = new SpriteRegistry();
    const { ctx, calls, getSaveDepth } = createMockCtx();

    for (let i = 0; i < SPRITE_IDS.length; i++) {
      const id = SPRITE_IDS[i];
      const beforeCount = calls.length;

      expect(() =>
        registry.drawSprite(ctx, id, 10, 20, 48, 48, {
          frame: i,
          flipX: i % 2 === 1,
          alpha: 0.85,
        }),
      ).not.toThrow();

      expect(calls.length).toBeGreaterThan(beforeCount);
      expect(getSaveDepth()).toBe(0);

      const placeholderBefore = calls.length;
      expect(() =>
        registry.drawPlaceholder(ctx, id, 0, 0, 32, 32, { frame: i }),
      ).not.toThrow();
      expect(
        calls.slice(placeholderBefore).some((c) => c.op === 'fillRect'),
      ).toBe(true);
      expect(getSaveDepth()).toBe(0);
    }
  });
});

describe('Ciclo manual en el pueblo (R4/R5)', () => {
  it('inicia en viewMode town con reputación 2.0 y ejecuta Pollito -> Carlitos -> Correo con reseña 1★', () => {
    const state = createInitialGameState();

    expect(state.viewMode).toBe('town');
    expect(state.reputation).toBe(INITIAL_REPUTATION);
    expect(state.reputation).toBe(2.0);
    expect(state.town.rawMushrooms).toBe(0);
    expect(state.town.registeredOrders).toBe(0);

    // Registrar sin hongos falla limpiamente
    const emptyRegister = registerOrderWithCarlitos(state);
    expect(emptyRegister.ok).toBe(false);
    expect(state.town.registeredOrders).toBe(0);

    // Despachar sin pedidos falla limpiamente
    const emptyDispatch = dispatchAtPostOffice(state);
    expect(emptyDispatch.ok).toBe(false);

    // 1. Recoger de Pollito (4 hongos al 30%)
    const collectRes = collectFromPollito(state);
    expect(collectRes.ok).toBe(true);
    expect(state.town.rawMushrooms).toBe(MANUAL_POLLITO_BATCH_QTY);
    expect(state.town.rawMushrooms).toBe(4);
    expect(state.town.rawQuality).toBe(POLLITO_BASE_QUALITY);
    expect(state.town.rawQuality).toBe(30);

    // 2. Registrar con Carlitos preservando 30% de calidad
    const regRes = registerOrderWithCarlitos(state);
    expect(regRes.ok).toBe(true);
    expect(state.town.rawMushrooms).toBe(0);
    expect(state.town.registeredOrders).toBe(4);
    expect(state.town.registeredQuality).toBe(30);

    // 3. Despachar en Oficina de Correo
    const budgetBefore = state.budget;
    const revenueBefore = state.totalRevenue;
    const deliveredBefore = state.totalDelivered;
    const repBefore = state.reputation;

    const dispatchRes = dispatchAtPostOffice(state);
    expect(dispatchRes.ok).toBe(true);
    expect(state.budget).toBeGreaterThan(budgetBefore);
    expect(state.totalRevenue).toBeGreaterThan(revenueBefore);
    expect(state.totalDelivered).toBe(deliveredBefore + 4);
    expect(state.town.registeredOrders).toBe(0);
    expect(state.town.manualDispatches).toBe(1);

    expect(state.reviews.length).toBe(1);
    expect(state.reviews[0].stars).toBe(1);
    expect(state.reviews[0].isComplaint).toBe(true);
    expect(state.reviews[0].quality).toBe(30);

    expect(state.reputation).toBeLessThan(repBefore);
    expect(state.reputation).toBeGreaterThanOrEqual(MIN_REPUTATION);
    expect(state.analysis).toBeDefined();
    expect(state.analysis.connected).toBe(false);

    // Despachos repetidos no bajan por debajo de MIN_REPUTATION (1.0)
    for (let i = 0; i < 6; i++) {
      collectFromPollito(state);
      registerOrderWithCarlitos(state);
      dispatchAtPostOffice(state);
    }
    expect(state.reputation).toBeGreaterThanOrEqual(MIN_REPUTATION);
  });
});

describe('Mapa de la ciudad 40x32, colisiones, salidas e interacciones', () => {
  it('tiene dimensiones exactas 32x40, bloquea sólidos, habilita salida Sur y permite caminar por avenidas', () => {
    expect(TOWN_MAP).toHaveLength(TOWN_ROWS);
    expect(TOWN_ROWS).toBe(32);
    for (const row of TOWN_MAP) {
      expect(row).toHaveLength(TOWN_COLS);
      expect(TOWN_COLS).toBe(40);
    }

    // Sólidos: tree (0,0), water río (36,5), fountain 3x3 (18..20, 15..17), fence (26,24), building (6,5)
    expect(TOWN_MAP[0][0]).toBe('tree');
    expect(isTownTileWalkable(0, 0)).toBe(false);

    expect(TOWN_MAP[5][36]).toBe('water');
    expect(isTownTileWalkable(36, 5)).toBe(false);

    expect(TOWN_MAP[16][19]).toBe('fountain');
    expect(isTownTileWalkable(19, 16)).toBe(false);
    expect(TOWN_MAP[15][18]).toBe('fountain');
    expect(TOWN_MAP[17][20]).toBe('fountain');

    expect(TOWN_MAP[24][26]).toBe('fence');
    expect(isTownTileWalkable(26, 24)).toBe(false);

    expect(TOWN_MAP[5][6]).toBe('building');
    expect(isTownTileWalkable(6, 5)).toBe(false);

    // Edificio vacío decorativo también bloquea (Café El Grano en 10,5)
    expect(TOWN_MAP[5][10]).toBe('building');
    expect(isTownTileWalkable(10, 5)).toBe(false);

    // Transitables: avenida central 3-wide (13,15..17 y 18..20,10), puente río (36,16), plaza (16,16), puerta Tu Casa (7,8), salida oeste (0,15..17)
    expect(TOWN_MAP[15][13]).toBe('path');
    expect(TOWN_MAP[16][13]).toBe('path');
    expect(TOWN_MAP[17][13]).toBe('path');
    expect(isTownTileWalkable(13, 17)).toBe(true);

    expect(TOWN_MAP[16][36]).toBe('path');
    expect(isTownTileWalkable(36, 16)).toBe(true);

    expect(TOWN_MAP[10][18]).toBe('path');
    expect(TOWN_MAP[10][19]).toBe('path');
    expect(TOWN_MAP[10][20]).toBe('path');

    expect(TOWN_MAP[16][16]).toBe('path');
    expect(isTownTileWalkable(16, 16)).toBe(true);

    expect(TOWN_MAP[8][7]).toBe('door');
    expect(isTownTileWalkable(7, 8)).toBe(true);

    expect(TOWN_MAP[15][0]).toBe('exit_gate');
    expect(TOWN_MAP[16][0]).toBe('exit_gate');
    expect(TOWN_MAP[17][0]).toBe('exit_gate');
    expect(isTownTileWalkable(0, 16)).toBe(true);

    // Colisión con edificio Tu Casa (cols 6..8, rows 5..7) al caminar hacia arriba desde (7.5, 8.35)
    const state = createInitialGameState();
    state.town.playerX = 7.5;
    state.town.playerY = 8.35;
    for (let i = 0; i < 10; i++) {
      moveTownPlayer(state, 0, -1, 0.1);
    }
    expect(state.town.playerY).toBeGreaterThanOrEqual(8.0);

    // Movimiento libre sobre avenida horizontal
    state.town.playerX = 10.5;
    state.town.playerY = 15.5;
    moveTownPlayer(state, 1, 0, 0.25);
    expect(state.town.playerX).toBeGreaterThan(10.5);
    expect(state.town.isMoving).toBe(true);
  });

  it('salir por la salida izquierda (0, 15..17) abre el mapa de red y reubica al jugador', () => {
    const state = createInitialGameState();
    state.town.playerX = 1.2;
    state.town.playerY = 16.5;
    let exited = false;
    for (let i = 0; i < 10; i++) {
      if (moveTownPlayer(state, -1, 0, 0.1).exitedToMap) {
        exited = true;
        break;
      }
    }
    expect(exited).toBe(true);
    expect(state.town.playerX).toBeGreaterThan(1.2);
    expect(state.town.playerY).toBeGreaterThanOrEqual(15.35);
    expect(state.town.playerY).toBeLessThanOrEqual(17.65);
    expect(state.town.isMoving).toBe(false);
  });

  it('prioriza entrar a carlitos_house en su puerta (22,8) y bloquea restaurante en (26,28) hasta 4.0★ y red activa', () => {
    const state = createInitialGameState();
    state.town.playerX = 22.5;
    state.town.playerY = 8.5;

    const target = getNearbyTownInteraction(state);
    expect(target?.kind).toBe('door');
    expect(target?.buildingId).toBe('carlitos_house');

    const enterRes = interactInTown(state);
    expect(enterRes.handled).toBe(true);
    expect(enterRes.enteredInterior).toBe('carlitos_house');
    expect(state.viewMode).toBe('interior');
    expect(state.interior?.kind).toBe('carlitos_house');

    // Regresar al pueblo y probar restaurante bloqueado en (26, 28)
    exitInterior(state);
    expect(state.viewMode).toBe('town');
    state.town.playerX = 26.5;
    state.town.playerY = 28.5;

    expect(isRestaurantUnlocked(state)).toBe(false);
    const lockedRes = interactInTown(state);
    expect(lockedRes.handled).toBe(true);
    expect(state.viewMode).toBe('town');
    expect(state.statusMessage).toContain('4.0★');

    // Solo reputación >= 4.0 sin red activa sigue bloqueado
    state.reputation = 4.2;
    expect(isRestaurantUnlocked(state)).toBe(false);

    // Con red activa y reputación >= 4.0 se desbloquea
    buildBasicChain(state);
    expect(state.analysis.connected).toBe(true);
    expect(isRestaurantUnlocked(state)).toBe(true);

    const unlockedRes = interactInTown(state);
    expect(unlockedRes.handled).toBe(true);
    expect(state.statusMessage).toContain('inaugurado');
  });

  it('verifica invariantes topológicos de caminos, alineación de edificios, zonas clave, flores, árboles y alcanzabilidad', () => {
    // 1. Dimensiones exactas 40x32
    expect(TOWN_COLS).toBe(40);
    expect(TOWN_ROWS).toBe(32);
    expect(TOWN_MAP).toHaveLength(32);
    for (const row of TOWN_MAP) {
      expect(row).toHaveLength(40);
    }

    const dirs: ReadonlyArray<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const inBounds = (c: number, r: number): boolean =>
      c >= 0 && c < TOWN_COLS && r >= 0 && r < TOWN_ROWS;
    const keyOf = (c: number, r: number): string => `${c},${r}`;

    // 2. Única componente ortogonal conectada de todos los tiles 'path', y conectividad de 'door' y 'exit_gate'
    const pathTiles: Array<[number, number]> = [];
    const doorTiles: Array<[number, number]> = [];
    const exitTiles: Array<[number, number]> = [];
    const waterTiles: Array<[number, number]> = [];
    const flowerTiles: Array<[number, number]> = [];
    const treeTiles: Array<[number, number]> = [];
    const fenceTiles: Array<[number, number]> = [];

    for (let r = 0; r < TOWN_ROWS; r++) {
      for (let c = 0; c < TOWN_COLS; c++) {
        const tile = TOWN_MAP[r][c];
        if (tile === 'path') pathTiles.push([c, r]);
        else if (tile === 'door') doorTiles.push([c, r]);
        else if (tile === 'exit_gate') exitTiles.push([c, r]);
        else if (tile === 'water') waterTiles.push([c, r]);
        else if (tile === 'flower') flowerTiles.push([c, r]);
        else if (tile === 'tree') treeTiles.push([c, r]);
        else if (tile === 'fence') fenceTiles.push([c, r]);
      }
    }

    expect(pathTiles.length).toBeGreaterThan(0);
    const pathSet = new Set(pathTiles.map(([c, r]) => keyOf(c, r)));
    const visitedPath = new Set<string>([keyOf(pathTiles[0][0], pathTiles[0][1])]);
    const pathQueue: Array<[number, number]> = [pathTiles[0]];

    while (pathQueue.length > 0) {
      const [c, r] = pathQueue.shift()!;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        const k = keyOf(nc, nr);
        if (pathSet.has(k) && !visitedPath.has(k)) {
          visitedPath.add(k);
          pathQueue.push([nc, nr]);
        }
      }
    }
    expect(visitedPath.size).toBe(pathSet.size);

    for (const [dc, dr] of doorTiles) {
      const touchesPath = dirs.some(
        ([ox, oy]) => inBounds(dc + ox, dr + oy) && TOWN_MAP[dr + oy][dc + ox] === 'path',
      );
      expect(touchesPath).toBe(true);
    }
    for (const [ec, er] of exitTiles) {
      const touchesPath = dirs.some(
        ([ox, oy]) => inBounds(ec + ox, er + oy) && TOWN_MAP[er + oy][ec + ox] === 'path',
      );
      expect(touchesPath).toBe(true);
    }

    // 3. Edificios funcionales (4) y decorativos (12 alineados, restaurante ancho 8): sin solapes, tocando 'path', puertas válidas
    expect(TOWN_BUILDINGS).toHaveLength(4);
    expect(TOWN_EMPTY_BUILDINGS).toHaveLength(12);
    const allBuildings = [
      ...TOWN_BUILDINGS.map((b) => ({ ...b, isFunctional: true as const })),
      ...TOWN_EMPTY_BUILDINGS.map((b) => ({ ...b, isFunctional: false as const })),
    ];
    expect(allBuildings.length).toBeGreaterThanOrEqual(4);

    const occupiedBuildingCells = new Set<string>();
    const rowGroups = new Map<number, typeof allBuildings>();

    for (const b of allBuildings) {
      // Sin solapamiento y celdas marcadas como 'building'
      for (let r = b.row; r < b.row + b.height; r++) {
        for (let c = b.col; c < b.col + b.width; c++) {
          const k = keyOf(c, r);
          expect(occupiedBuildingCells.has(k)).toBe(false);
          occupiedBuildingCells.add(k);
          expect(TOWN_MAP[r][c]).toBe('building');
        }
      }

      // Agrupación por hilera horizontal para verificar alineación
      const group = rowGroups.get(b.row) ?? [];
      group.push(b);
      rowGroups.set(b.row, group);

      // Tocar 'path' por al menos un lado (y frente alineado sobre camino)
      let touchesPathSide = false;
      for (let c = b.col; c < b.col + b.width; c++) {
        if (inBounds(c, b.row - 1) && TOWN_MAP[b.row - 1][c] === 'path') touchesPathSide = true;
        if (inBounds(c, b.row + b.height) && TOWN_MAP[b.row + b.height][c] === 'path') {
          touchesPathSide = true;
        }
      }
      for (let r = b.row; r < b.row + b.height; r++) {
        if (inBounds(b.col - 1, r) && TOWN_MAP[r][b.col - 1] === 'path') touchesPathSide = true;
        if (inBounds(b.col + b.width, r) && TOWN_MAP[r][b.col + b.width] === 'path') {
          touchesPathSide = true;
        }
      }
      expect(touchesPathSide).toBe(true);
    }

    // Cada hilera horizontal comparte altura uniforme y su borde sur da directo al camino/puerta
    for (const [, group] of rowGroups) {
      const expectedHeight = group[0].height;
      for (const b of group) {
        expect(b.height).toBe(expectedHeight);
        for (let c = b.col; c < b.col + b.width; c++) {
          const frontTile = TOWN_MAP[b.row + b.height][c];
          expect(frontTile === 'path' || frontTile === 'door').toBe(true);
        }
      }
    }

    // Puertas funcionales en (b.doorCol, b.row + b.height) sobre tile 'door' transitable
    for (const b of TOWN_BUILDINGS) {
      expect(b.doorRow).toBe(b.row + b.height);
      expect(b.doorCol).toBeGreaterThanOrEqual(b.col);
      expect(b.doorCol).toBeLessThan(b.col + b.width);
      expect(TOWN_MAP[b.doorRow][b.doorCol]).toBe('door');
      expect(isTownTileWalkable(b.doorCol, b.doorRow)).toBe(true);
    }

    // 4. Plaza Central simétrica (cols 14..24, rows 11..21), Casa de la Plaza en centro (18,11) y Comisaría en (10,12)
    const plazaMinCol = 14;
    const plazaMaxCol = 24;
    const plazaMinRow = 11;
    const plazaMaxRow = 21;

    const postOffice = TOWN_BUILDINGS.find((b) => b.id === 'post_office')!;
    expect(postOffice).toBeDefined();
    expect(postOffice.col).toBe(10);
    expect(postOffice.row).toBe(12);

    const correoOffice = TOWN_EMPTY_BUILDINGS.find((b) => b.id === 'empty_correo_norte')!;
    expect(correoOffice).toBeDefined();
    expect(correoOffice.width).toBe(4);
    expect(correoOffice.col).toBe(26);

    const policeNpc = TOWN_NPCS.find((n) => n.id === 'police')!;
    expect(policeNpc).toBeDefined();
    expect(policeNpc.col).toBeGreaterThanOrEqual(plazaMinCol);
    expect(policeNpc.col).toBeLessThanOrEqual(plazaMaxCol);
    expect(policeNpc.row).toBeGreaterThanOrEqual(plazaMinRow);
    expect(policeNpc.row).toBeLessThanOrEqual(plazaMaxRow);
    expect(TOWN_MAP[policeNpc.row][policeNpc.col]).toBe('path');

    // 5. Río vertical limpio en el borde este (cols 35..38) con puente de salida de camiones (rows 15..17) y fuente 3x3 alineada (18..20, 15..17)
    expect(waterTiles.length).toBe(4 * (TOWN_ROWS - 2 - 3));
    for (const [wc, wr] of waterTiles) {
      expect(wc).toBeGreaterThanOrEqual(35);
      expect(wc).toBeLessThanOrEqual(38);
      expect(wr < 15 || wr > 17).toBe(true);
      expect(isTownTileWalkable(wc, wr)).toBe(false);
    }
    for (let r = 15; r <= 17; r++) {
      for (let c = 18; c <= 20; c++) {
        expect(TOWN_MAP[r][c]).toBe('fountain');
        expect(isTownTileWalkable(c, r)).toBe(false);
      }
    }

    // 6. Salida ('exit_gate') en borde izquierdo/Oeste (col === 0, rows 15..17)
    expect(exitTiles.length).toBe(3);
    expect(TOWN_EXIT_GATES).toHaveLength(1);
    expect(TOWN_EXIT_GATES[0].dir).toBe('W');
    for (const [ec, er] of exitTiles) {
      expect(ec).toBe(0);
      expect(TOWN_EXIT_GATES[0].cols).toContain(ec);
      expect(TOWN_EXIT_GATES[0].rows).toContain(er);
    }

    // 7. Cero flores dentro de la plaza o interrumpiendo/bloqueando calles de 'path'
    for (const [fc, fr] of flowerTiles) {
      const inPlaza =
        fc >= plazaMinCol && fc <= plazaMaxCol && fr >= plazaMinRow && fr <= plazaMaxRow;
      expect(inPlaza).toBe(false);

      const pathNorthSouth =
        inBounds(fc, fr - 1) &&
        inBounds(fc, fr + 1) &&
        TOWN_MAP[fr - 1][fc] === 'path' &&
        TOWN_MAP[fr + 1][fc] === 'path';
      const pathEastWest =
        inBounds(fc - 1, fr) &&
        inBounds(fc + 1, fr) &&
        TOWN_MAP[fr][fc - 1] === 'path' &&
        TOWN_MAP[fr][fc + 1] === 'path';
      expect(pathNorthSouth).toBe(false);
      expect(pathEastWest).toBe(false);
    }

    // 8. Cero árboles en el interior (1 <= col <= 38, 1 <= row <= 30); todos en el perímetro
    expect(treeTiles.length).toBeGreaterThan(0);
    for (const [tc, tr] of treeTiles) {
      const onPerimeter =
        tc === 0 || tc === TOWN_COLS - 1 || tr === 0 || tr === TOWN_ROWS - 1;
      expect(onPerimeter).toBe(true);
    }

    // 9. Cero cercas ('fence') solapando o bloqueando 'path', 'door' o 'exit_gate'
    for (const [fc, fr] of fenceTiles) {
      expect(isTownTileWalkable(fc, fr)).toBe(false);
      const splitsPathNS =
        inBounds(fc, fr - 1) &&
        inBounds(fc, fr + 1) &&
        TOWN_MAP[fr - 1][fc] === 'path' &&
        TOWN_MAP[fr + 1][fc] === 'path';
      const splitsPathEW =
        inBounds(fc - 1, fr) &&
        inBounds(fc + 1, fr) &&
        TOWN_MAP[fr][fc - 1] === 'path' &&
        TOWN_MAP[fr][fc + 1] === 'path';
      expect(splitsPathNS).toBe(false);
      expect(splitsPathEW).toBe(false);

      for (const [ox, oy] of dirs) {
        if (inBounds(fc + ox, fr + oy)) {
          const adj = TOWN_MAP[fr + oy][fc + ox];
          expect(adj).not.toBe('door');
          expect(adj).not.toBe('exit_gate');
        }
      }
    }

    // 10. Coherencia de state.town.mailboxes, MAILBOX_COORDS (vía walkability), TOWN_SPAWN y alcanzabilidad completa
    const state = createInitialGameState();
    expect(state.town.playerX).toBe(TOWN_SPAWN.x);
    expect(state.town.playerY).toBe(TOWN_SPAWN.y);
    expect(state.town.facing).toBe(TOWN_SPAWN.facing);

    const spawnCol = Math.floor(TOWN_SPAWN.x);
    const spawnRow = Math.floor(TOWN_SPAWN.y);
    expect(isTownTileWalkable(spawnCol, spawnRow)).toBe(true);
    expect(TOWN_MAP[spawnRow][spawnCol]).toBe('path');

    expect(state.town.mailboxes.map((m) => m.id)).toEqual([
      'mb_norte',
      'mb_plaza',
      'mb_este',
      'mb_sur',
      'mb_oeste',
      'mb_parque',
    ]);
    expect(state.town.mailboxes).toHaveLength(TOWN_MAILBOX_DEFS.length);
    for (let i = 0; i < TOWN_MAILBOX_DEFS.length; i++) {
      expect(state.town.mailboxes[i].id).toBe(TOWN_MAILBOX_DEFS[i].id);
      expect(state.town.mailboxes[i].name).toBe(TOWN_MAILBOX_DEFS[i].name);
      expect(state.town.mailboxes[i].col).toBe(TOWN_MAILBOX_DEFS[i].col);
      expect(state.town.mailboxes[i].row).toBe(TOWN_MAILBOX_DEFS[i].row);
      expect(isTownTileWalkable(TOWN_MAILBOX_DEFS[i].col, TOWN_MAILBOX_DEFS[i].row)).toBe(false);
    }

    // BFS sobre tiles transitables desde TOWN_SPAWN
    const walkableVisited = new Set<string>([keyOf(spawnCol, spawnRow)]);
    const walkQueue: Array<[number, number]> = [[spawnCol, spawnRow]];
    while (walkQueue.length > 0) {
      const [c, r] = walkQueue.shift()!;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        const k = keyOf(nc, nr);
        if (inBounds(nc, nr) && isTownTileWalkable(nc, nr) && !walkableVisited.has(k)) {
          walkableVisited.add(k);
          walkQueue.push([nc, nr]);
        }
      }
    }

    for (const b of TOWN_BUILDINGS) {
      expect(walkableVisited.has(keyOf(b.doorCol, b.doorRow))).toBe(true);
    }
    for (const npc of TOWN_NPCS) {
      expect(isTownTileWalkable(npc.col, npc.row)).toBe(true);
      expect(walkableVisited.has(keyOf(npc.col, npc.row))).toBe(true);
    }
    for (const [ec, er] of exitTiles) {
      expect(walkableVisited.has(keyOf(ec, er))).toBe(true);
    }
    for (const mb of state.town.mailboxes) {
      const hasReachablePathNeighbor = dirs.some(
        ([ox, oy]) =>
          inBounds(mb.col + ox, mb.row + oy) &&
          TOWN_MAP[mb.row + oy][mb.col + ox] === 'path' &&
          walkableVisited.has(keyOf(mb.col + ox, mb.row + oy)),
      );
      expect(hasReachablePathNeighbor).toBe(true);
    }
  });
});

describe('Interiores 10x7 y mejoras por nodo', () => {
  it('enterInterior/exitInterior preservan returnView, ubican en (4.5, 5.2) y salir por (4,6) funciona', () => {
    expect(INTERIOR_COLS).toBe(10);
    expect(INTERIOR_ROWS).toBe(7);
    expect(isInteriorTileWalkable(0, 0)).toBe(false);
    expect(isInteriorTileWalkable(4, 6)).toBe(true);
    expect(isInteriorTileWalkable(5, 6)).toBe(true);
    expect(isInteriorTileWalkable(3, 6)).toBe(false);

    const state = createInitialGameState();
    state.viewMode = 'network';
    enterInterior(state, 'carlitos_house');

    expect(state.viewMode).toBe('interior');
    expect(state.interior).not.toBeNull();
    expect(state.interior?.returnView).toBe('network');
    expect(state.interior?.playerX).toBe(4.5);
    expect(state.interior?.playerY).toBe(5.2);

    // Caminar hacia la alfombra de salida (4, 6)
    let exited = false;
    for (let i = 0; i < 10; i++) {
      const step = moveInteriorPlayer(state, 0, 1, 0.1);
      if (step.exited) {
        exited = true;
        break;
      }
    }
    expect(exited).toBe(true);
    expect(state.viewMode).toBe('network');
    expect(state.interior).toBeNull();

    // Desde town también preserva returnView === 'town' y exitInterior funciona
    state.viewMode = 'town';
    enterInterior(state, 'post_office');
    expect(state.interior?.returnView).toBe('town');

    // Probar interactInInterior en estación exit_mat
    state.interior!.playerX = 4.6;
    state.interior!.playerY = 5.6;
    const nearby = getNearbyInteriorStation(state);
    expect(nearby?.action).toBe('exit');
    const interactExit = interactInInterior(state);
    expect(interactExit.exited).toBe(true);
    expect(state.viewMode).toBe('town');
  });

  it('market omite Estación Capacidad y rechaza upgradeNodeInInterior(capacity); source mejora calidad y capacidad preservando Max-Flow = Min-Cut', () => {
    const state = createInitialGameState();
    const { sourceId, marketId } = buildBasicChain(state);

    enterInterior(state, 'market', marketId);
    const marketRoom = getInteriorRoomDef('market', state);
    expect(marketRoom.stations.some((s) => s.action === 'upgrade_capacity')).toBe(false);
    expect(marketRoom.stations.some((s) => s.action === 'upgrade_quality')).toBe(true);

    const marketCapRes = upgradeNodeInInterior(state, marketId, 'capacity');
    expect(marketCapRes.ok).toBe(false);
    exitInterior(state);

    // Verificar calidad base (30 Caquita bosque + 25 secadero pradera + 20 empaque + 5 pradera = 80%) y mejora de calidad en source
    const qualityBefore = state.analysis.productQuality;
    expect(qualityBefore).toBe(
      POLLITO_BASE_QUALITY + DRYER_BASE_QUALITY_BONUS + PACKER_BASE_QUALITY_BONUS + 5,
    );
    expect(qualityBefore).toBe(80);

    const qUp = upgradeNodeInInterior(state, sourceId, 'quality');
    expect(qUp.ok).toBe(true);
    expect(state.analysis.productQuality).toBe(80 + NODE_QUALITY_STEP);

    // Verificar mejora de capacidad en source y teorema Max-Flow = Min-Cut
    const sourceRoom = getInteriorRoomDef('source', state);
    expect(sourceRoom.stations.some((s) => s.action === 'upgrade_capacity')).toBe(true);

    const outEdgeBefore = state.edges.find((e) => e.from === sourceId)!;
    const capBefore = outEdgeBefore.capacity;
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // Mejorar capacidad en source y luego en dryer y packer preservando Max-Flow = Min-Cut
    const cUp = upgradeNodeInInterior(state, sourceId, 'capacity');
    expect(cUp.ok).toBe(true);
    expect(outEdgeBefore.capacity).toBe(capBefore + NODE_CAPACITY_STEP);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    const dryerId = state.nodes.find((n) => n.kind === 'dryer')!.id;
    const packerId = state.nodes.find((n) => n.kind === 'packer')!.id;
    expect(upgradeNodeInInterior(state, dryerId, 'capacity').ok).toBe(true);
    expect(upgradeNodeInInterior(state, packerId, 'capacity').ok).toBe(true);
    expect(state.analysis.maxFlow).toBe(10 + NODE_CAPACITY_STEP);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // deleteNode limpia selectedNodeId cuando coincide
    state.selectedNodeId = dryerId;
    expect(deleteNode(state, dryerId)).toBe(true);
    expect(state.selectedNodeId).toBeNull();
  });
});

describe('Propagación de calidad, seguridad ante ciclos, DAG web y reputación', () => {
  it('propaga calidad con bonos de bioma y evita bucles infinitos o inflación por ciclos en dryer/packer', () => {
    const state = createInitialGameState();
    const { dryerId, packerId } = buildBasicChain(state);
    expect(state.analysis.productQuality).toBe(80);

    // Agregar dryer2 y packer2 formando ciclos bidireccionales dryer1 <-> dryer2 y packer1 <-> packer2
    expect(placeNode(state, 'dryer', 22, 15).ok).toBe(true);
    expect(placeNode(state, 'packer', 29, 18).ok).toBe(true);
    const dryer2 = state.nodes.find((n) => n.col === 22 && n.row === 15)!;
    const packer2 = state.nodes.find((n) => n.col === 29 && n.row === 18)!;

    expect(placeEdge(state, dryerId, dryer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, dryer2.id, dryerId, 'trail').ok).toBe(true);
    expect(placeEdge(state, packerId, packer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, packer2.id, packerId, 'trail').ok).toBe(true);

    // Conectar además dryer2 -> packer2 -> Pueblo Capicúa para que participen en el flujo
    expect(placeEdge(state, dryer2.id, packer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, packer2.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

    // Debe terminar sin bucle infinito y no inflar calidad por encima del bono de una sola etapa (80%)
    expect(state.analysis.connected).toBe(true);
    expect(state.analysis.productQuality).toBe(80);
  });

  it('promedia calidad entre múltiples ramas que convergen en Pueblo Capicúa (ponderado por flujo)', () => {
    const state = createInitialGameState();
    state.budget = 6000;

    // Dos ramas hacia Pueblo Capicúa: src -> dry -> pck1 (80%, cap 27) y -> pck2 (90%, cap 12)
    expect(placeNode(state, 'source', 9, 6).ok).toBe(true);
    expect(placeNode(state, 'dryer', 21, 14).ok).toBe(true);
    expect(placeNode(state, 'packer', 28, 17).ok).toBe(true);
    expect(placeNode(state, 'packer', 29, 18).ok).toBe(true);

    const [src, dry, pck1, pck2] = state.nodes.slice(-4);
    expect(placeEdge(state, src.id, dry.id, 'road').ok).toBe(true);
    expect(placeEdge(state, src.id, dry.id, 'road').ok).toBe(true); // cap > 50 aguas arriba
    expect(placeEdge(state, dry.id, pck1.id, 'road').ok).toBe(true);
    expect(placeEdge(state, dry.id, pck1.id, 'trail').ok).toBe(true); // cap = 35 para saturar 27
    expect(placeEdge(state, dry.id, pck2.id, 'road').ok).toBe(true);
    expect(placeEdge(state, pck1.id, TOWN_NODE_ID, 'road').ok).toBe(true); // cap = 25 + 2 pradera = 27
    expect(placeEdge(state, pck2.id, TOWN_NODE_ID, 'trail').ok).toBe(true); // cap = 10 + 2 pradera = 12

    // Subir pck2 a calidad Nv.1 (+10% => 90%)
    expect(upgradeNodeInInterior(state, pck2.id, 'quality').ok).toBe(true);

    // Flujo: 27 por pck1 (80%) + 12 por pck2 (90%) => (27*80 + 12*90)/39 = 83
    expect(state.analysis.maxFlow).toBe(39);
    expect(state.analysis.productQuality).toBe(Math.round((27 * 80 + 12 * 90) / 39));
  });

  it('unlockWebUpgrade descuenta presupuesto, aplica efectos DAG en aristas existentes/nuevas y advanceSimulation actualiza reseñas, reputación y análisis', () => {
    const state = createInitialGameState();
    const { sourceId, dryerId, packerId, marketId } = buildBasicChain(state);

    // No se puede desbloquear tier 2 sin prerrequisito
    const blocked = unlockWebUpgrade(state, 'log_vacio');
    expect(blocked.ok).toBe(false);

    // Desbloquear log_ruteo ($55): +5 qualityRetentionBonus, +12% shippingDiscountPct
    const budgetBeforeRouting = state.budget;
    const r1 = unlockWebUpgrade(state, 'log_ruteo');
    expect(r1.ok).toBe(true);
    expect(state.budget).toBe(budgetBeforeRouting - 55);
    expect(state.unlockedWebNodes).toContain('log_ruteo');
    expect(state.analysis.productQuality).toBe(85); // 80 + 5

    // Desbloquear log_vacio ($95): +10 qualityRetentionBonus, +2 flowCapacityBonus
    const flowBeforePkg = state.analysis.maxFlow;
    const sourceEdge = state.edges.find((e) => e.from === sourceId)!;
    const capBeforePkg = sourceEdge.capacity;
    const r2 = unlockWebUpgrade(state, 'log_vacio');
    expect(r2.ok).toBe(true);
    expect(sourceEdge.capacity).toBe(capBeforePkg + 2);
    expect(state.analysis.maxFlow).toBe(flowBeforePkg + 2);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));
    expect(state.analysis.productQuality).toBe(95); // min(100, 80 + 5 + 10)

    // Nueva arista hereda el bono de computeWebEffects
    const effects = computeWebEffects(state.unlockedWebNodes);
    expect(effects.flowCapacityBonus).toBe(2);
    expect(placeEdge(state, packerId, marketId, 'trail').ok).toBe(true);
    const newestEdge = state.edges[state.edges.length - 1];
    expect(newestEdge.capacity).toBe(10 + effects.flowCapacityBonus);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // advanceSimulation con calidad 100% (5★) sube reputación, genera reseña y actualiza effectiveSalePrice/analysis
    const repBeforeSim = state.reputation;
    const priceBeforeSim = state.analysis.effectiveSalePrice;
    const cyclesToAdvance = 5;
    for (let i = 0; i < cyclesToAdvance; i++) {
      const completed = advanceSimulation(state, state.cycleDuration);
      expect(completed).toBe(true);
    }

    expect(state.reviews.length).toBe(cyclesToAdvance);
    expect(state.reviews[0].stars).toBe(5);
    expect(state.reviews[0].isComplaint).toBe(false);
    expect(state.reputation).toBeGreaterThan(repBeforeSim);
    expect(state.reputation).toBeLessThanOrEqual(MAX_REPUTATION);
    expect(state.reputation).toBeGreaterThanOrEqual(MIN_REPUTATION);
    expect(state.analysis.effectiveSalePrice).toBeGreaterThanOrEqual(priceBeforeSim);

    // Verificar también que el clamp superior [1.0, 5.0] nunca se excede tras muchos ciclos
    for (let i = 0; i < 20; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    expect(state.reputation).toBeLessThanOrEqual(MAX_REPUTATION);
    expect(state.reputation).toBeGreaterThanOrEqual(MIN_REPUTATION);
    expect(state.reviews.length).toBeLessThanOrEqual(12);
    expect(sourceId).toBeTruthy();
    expect(dryerId).toBeTruthy();
  });
});

describe('Buzones con sospecha y diálogos con NPCs', () => {
  it('sube calor y sospecha al repetir el mismo buzón y lo bloquea, mientras rotar enfría los demás', () => {
    const state = createInitialGameState();
    expect(state.town.mailboxes.length).toBe(6);

    // Rotar entre mb_norte y mb_plaza mantiene calor controlado y baja sospecha
    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    expect(dispatchFromMailbox(state, 'mb_norte').ok).toBe(true);
    expect(state.town.mailboxes[0].heat).toBe(40);

    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    expect(dispatchFromMailbox(state, 'mb_plaza').ok).toBe(true);
    expect(state.town.mailboxes[0].heat).toBe(25); // enfrió 15 al rotar
    expect(state.town.suspicion).toBe(0);

    // Repetir mb_este dos veces seguidas sube calor rápidamente y lo bloquea
    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    expect(dispatchFromMailbox(state, 'mb_este').ok).toBe(true);
    expect(state.town.mailboxes[2].heat).toBe(40);

    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    expect(dispatchFromMailbox(state, 'mb_este').ok).toBe(true); // 40 + 40 + 20 = 100 -> bloqueado
    expect(state.town.mailboxes[2].heat).toBe(100);
    expect(state.town.mailboxes[2].lockedCycles).toBeGreaterThan(0);
    expect(state.town.suspicion).toBeGreaterThan(0);

    // Intentar usar mb_este bloqueado falla limpiamente
    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    const blocked = dispatchFromMailbox(state, 'mb_este');
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain('vigilado');
  });

  it('permite hablar con Carlitos (para descubrir la Finca de Pollito) y Oficial Vargas en el pueblo, y entrar a Finca de Pollito para hablar con Pollito', () => {
    const state = createInitialGameState();

    // Hablar con Carlitos en (21, 8) -> ofrece descubrir Finca de Pollito
    state.town.playerX = 21.5;
    state.town.playerY = 8.8;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('carlitos');
    expect(state.activeDialogue?.spriteId).toBe('char_carlitos');
    expect(state.activeDialogue?.options.some((o) => o.action === 'discover_pollito')).toBe(true);

    // Descubrir Finca de Pollito desde el diálogo
    applyDialogueOption(state, 'discover_pollito');
    expect(getNodeById(state, POLLITO_NODE_ID)?.discovered).toBe(true);
    expect(state.unlockedWebNodes).toContain('prov_pollito');

    // Abrir PC desde diálogo de Carlitos
    expect(interactInTown(state).handled).toBe(true);
    const pcRes = applyDialogueOption(state, 'open_pc');
    expect(pcRes.openCarlitosPc).toBe(true);
    expect(state.carlitosPcOpen).toBe(true);
    expect(state.activeDialogue).toBeNull();
    state.carlitosPcOpen = false;

    // Entrar al nodo Finca de Pollito y hablar con Pollito en su estación
    expect(enterNodeEnvironment(state, POLLITO_NODE_ID)).toBe(true);
    expect(state.viewMode).toBe('interior');
    expect(state.interior?.kind).toBe('pollito_farm');
    state.interior!.playerX = 2.5;
    state.interior!.playerY = 2.8;
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('pollito');
    applyDialogueOption(state, 'collect');
    expect(state.town.rawMushrooms).toBe(MANUAL_POLLITO_BATCH_QTY);

    // Volver a Pueblo Capicúa y hablar con Oficial Vargas en (21, 14)
    expect(enterNodeEnvironment(state, TOWN_NODE_ID)).toBe(true);
    expect(state.viewMode).toBe('town');
    state.town.playerX = 21.5;
    state.town.playerY = 14.8;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('police');
  });
});

describe('Nodos-Entorno, Biomas 44x28 y Modo Debug', () => {
  it('ubica Pueblo Capicúa en el centro (22,14) como mercado fijo sin MyShrooms ni restricciones de zona', () => {
    const state = createInitialGameState();
    expect(state.map.cols).toBe(60);
    expect(state.map.rows).toBe(38);
    expect(state.edges).toEqual([]);

    const townNode = getNodeById(state, TOWN_NODE_ID)!;
    const pollitoNode = getNodeById(state, POLLITO_NODE_ID)!;

    expect(townNode).toBeDefined();
    expect(townNode.col).toBe(30);
    expect(townNode.row).toBe(19);
    expect(townNode.kind).toBe('market');
    expect(townNode.label).toBe('Pueblo Capicúa');
    expect(townNode.fixed).toBe(true);
    expect(townNode.environmentKind).toBe('town');
    expect(townNode.discovered).toBe(true);

    expect(getNodeById(state, 'node_myshrooms')).toBeUndefined();
    expect(enterNodeEnvironment(state, 'node_myshrooms')).toBe(false);

    expect(pollitoNode.fixed).toBe(true);
    expect(pollitoNode.kind).toBe('source');
    expect(pollitoNode.discovered).toBe(false);

    expect(deleteNode(state, TOWN_NODE_ID)).toBe(false);
    expect(deleteNode(state, POLLITO_NODE_ID)).toBe(false);

    // Ninguna celda del mapa tiene isMarketZone ni isSourceZone
    const valley = createValleyMap();
    for (const row of valley.cells) {
      for (const cell of row) {
        expect('isMarketZone' in cell).toBe(false);
        expect('isSourceZone' in cell).toBe(false);
      }
    }

    // Entrar a Pueblo Capicúa regresa a la vista town
    state.viewMode = 'network';
    expect(enterNodeEnvironment(state, TOWN_NODE_ID)).toBe(true);
    expect(state.viewMode).toBe('town');
    expect(state.currentNodeId).toBe(TOWN_NODE_ID);
  });

  it('permite colocar Proveedores (s) en los 5 biomas y bloquea colocar Mercados adicionales', () => {
    const state = createInitialGameState();
    state.budget = 5000;

    const biomeCoords: Array<{ terrain: Exclude<TerrainType, 'road'>; col: number; row: number }> = [
      { terrain: 'forest', col: 9, row: 6 },
      { terrain: 'meadow', col: 21, row: 14 },
      { terrain: 'desert', col: 30, row: 5 },
      { terrain: 'swamp', col: 45, row: 15 },
      { terrain: 'mountain', col: 19, row: 4 },
    ];

    for (const { terrain, col, row } of biomeCoords) {
      expect(getCell(state.map, col, row)?.terrain).toBe(terrain);
      expect(placeNode(state, 'source', col, row).ok).toBe(true);
    }

    // No se pueden colocar Mercados adicionales: la mercancía sale únicamente por Pueblo Capicúa
    expect(placeNode(state, 'market', 3, 3).ok).toBe(false);
    expect(placeNode(state, 'market', 50, 10).ok).toBe(false);
  });

  it('getMushroomSpecForTerrain y getBiomeBonusForNode devuelven exactamente las 5 variedades y perks por bioma', () => {
    expect(Object.keys(MUSHROOM_SPECS)).toHaveLength(5);

    const expected: Array<{
      terrain: Exclude<TerrainType, 'road'>;
      variety: string;
      name: string;
      baseQuality: number;
      priceMultiplier: number;
      transportWeightFactor: number;
    }> = [
      {
        terrain: 'forest',
        variety: 'caquita',
        name: 'Caquita',
        baseQuality: 30,
        priceMultiplier: 1.0,
        transportWeightFactor: 1.0,
      },
      {
        terrain: 'meadow',
        variety: 'enigma',
        name: 'Enigma',
        baseQuality: 50,
        priceMultiplier: 1.05,
        transportWeightFactor: 0.85,
      },
      {
        terrain: 'desert',
        variety: 'picantes',
        name: 'Picantes',
        baseQuality: 45,
        priceMultiplier: 1.15,
        transportWeightFactor: 1.15,
      },
      {
        terrain: 'swamp',
        variety: 'brillosos',
        name: 'Brillosos',
        baseQuality: 65,
        priceMultiplier: 1.25,
        transportWeightFactor: 1.45,
      },
      {
        terrain: 'mountain',
        variety: 'alpinos',
        name: 'Alpinos',
        baseQuality: 75,
        priceMultiplier: 1.35,
        transportWeightFactor: 1.75,
      },
    ];

    for (const item of expected) {
      const spec = getMushroomSpecForTerrain(item.terrain);
      expect(spec.variety).toBe(item.variety);
      expect(spec.name).toBe(item.name);
      expect(spec.terrain).toBe(item.terrain);
      expect(spec.baseQuality).toBe(item.baseQuality);
      expect(spec.priceMultiplier).toBe(item.priceMultiplier);
      expect(spec.transportWeightFactor).toBe(item.transportWeightFactor);
    }

    // Perks de zona exactos
    expect(getBiomeBonusForNode('forest', 'source').capacityBonus).toBe(2);
    expect(getBiomeBonusForNode('forest', 'source').qualityBonus).toBe(0);

    expect(getBiomeBonusForNode('meadow', 'packer').qualityBonus).toBe(5);
    expect(getBiomeBonusForNode('meadow', 'packer').capacityBonus).toBe(2);

    expect(getBiomeBonusForNode('desert', 'dryer').qualityBonus).toBe(12);
    expect(getBiomeBonusForNode('desert', 'dryer').capacityBonus).toBe(4);
  });

  it('a igual distancia desde un source, edge.weight cumple w(Enigma) < w(Caquita) < w(Picantes) < w(Brillosos) < w(Alpinos) y effectiveSalePrice escala por variedad', () => {
    const valley = createValleyMap();
    const from = { col: 20, row: 14 };
    const to = { col: 24, row: 14 };

    const wEnigma = computeEdgeMetrics(valley, from, to, 'trail', 'meadow').weight;
    const wCaquita = computeEdgeMetrics(valley, from, to, 'trail', 'forest').weight;
    const wPicantes = computeEdgeMetrics(valley, from, to, 'trail', 'desert').weight;
    const wBrillosos = computeEdgeMetrics(valley, from, to, 'trail', 'swamp').weight;
    const wAlpinos = computeEdgeMetrics(valley, from, to, 'trail', 'mountain').weight;

    expect(wEnigma).toBeLessThan(wCaquita);
    expect(wCaquita).toBeLessThan(wPicantes);
    expect(wPicantes).toBeLessThan(wBrillosos);
    expect(wBrillosos).toBeLessThan(wAlpinos);

    // Probar también con placeNode + placeEdge reales sobre ruta idéntica y medir effectiveSalePrice / priceMultiplier
    const orderedTerrains: Array<Exclude<TerrainType, 'road'>> = [
      'meadow', // Enigma (w=0.85, p=1.05)
      'forest', // Caquita (w=1.0, p=1.0)
      'desert', // Picantes (w=1.15, p=1.15)
      'swamp', // Brillosos (w=1.45, p=1.25)
      'mountain', // Alpinos (w=1.75, p=1.35)
    ];

    const weightsByTerrain: Record<string, number> = {};
    const pricesByTerrain: Record<string, number> = {};
    const multByTerrain: Record<string, number> = {};

    for (const terrain of orderedTerrains) {
      const state = createInitialGameState();
      state.budget = 5000;
      // Normalizar la franja de prueba para que distancia e intermedio sean idénticos, conservando el bioma del source y dryer en desierto / packer en pradera
      for (let c = 10; c <= 21; c++) {
        state.map.cells[14][c].terrain = 'meadow';
      }
      state.map.cells[14][10].terrain = terrain; // source
      state.map.cells[14][15].terrain = 'desert'; // dryer (+25 + 12)
      state.map.cells[14][19].terrain = 'meadow'; // packer (+20 + 5)

      expect(placeNode(state, 'source', 10, 14).ok).toBe(true);
      expect(placeNode(state, 'dryer', 15, 14).ok).toBe(true);
      expect(placeNode(state, 'packer', 19, 14).ok).toBe(true);

      const [src, dry, pck] = state.nodes.slice(-3);
      expect(placeEdge(state, src.id, dry.id, 'trail').ok).toBe(true);
      expect(placeEdge(state, dry.id, pck.id, 'trail').ok).toBe(true);
      expect(placeEdge(state, pck.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

      const srcEdge = state.edges.find((e) => e.from === src.id)!;
      weightsByTerrain[terrain] = srcEdge.weight;
      multByTerrain[terrain] = computeNetworkPriceMultiplier(state, state.analysis.edgeFlows);
      pricesByTerrain[terrain] = state.analysis.effectiveSalePrice;
    }

    expect(weightsByTerrain.meadow).toBeLessThan(weightsByTerrain.forest);
    expect(weightsByTerrain.forest).toBeLessThan(weightsByTerrain.desert);
    expect(weightsByTerrain.desert).toBeLessThan(weightsByTerrain.swamp);
    expect(weightsByTerrain.swamp).toBeLessThan(weightsByTerrain.mountain);

    expect(multByTerrain.forest).toBeCloseTo(1.0, 5);
    expect(multByTerrain.meadow).toBeCloseTo(1.05, 5);
    expect(multByTerrain.desert).toBeCloseTo(1.15, 5);
    expect(multByTerrain.swamp).toBeCloseTo(1.25, 5);
    expect(multByTerrain.mountain).toBeCloseTo(1.35, 5);

    expect(pricesByTerrain.forest).toBeLessThan(pricesByTerrain.meadow);
    expect(pricesByTerrain.meadow).toBeLessThan(pricesByTerrain.desert);
    expect(pricesByTerrain.desert).toBeLessThan(pricesByTerrain.swamp);
    expect(pricesByTerrain.swamp).toBeLessThan(pricesByTerrain.mountain);
  });

  it('el bioma Desierto potencia los Secaderos en calidad (+12%, 92% vs 80%) y capacidad de salida (+4) frente a Pradera hacia Pueblo Capicúa', () => {
    const desertState = createInitialGameState();
    desertState.budget = 5000;
    discoverPollitoFarm(desertState);
    expect(desertState.map.cells[5][30].terrain).toBe('desert');

    expect(placeNode(desertState, 'dryer', 30, 5).ok).toBe(true);
    expect(placeNode(desertState, 'packer', 28, 17).ok).toBe(true);
    const dDesert = desertState.nodes.find((n) => n.col === 30 && n.row === 5)!;
    const pDesert = desertState.nodes.find((n) => n.col === 28 && n.row === 17)!;

    expect(placeEdge(desertState, POLLITO_NODE_ID, dDesert.id, 'trail').ok).toBe(true);
    expect(placeEdge(desertState, dDesert.id, pDesert.id, 'trail').ok).toBe(true);
    expect(placeEdge(desertState, pDesert.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

    const meadowState = createInitialGameState();
    meadowState.budget = 5000;
    discoverPollitoFarm(meadowState);
    expect(meadowState.map.cells[14][21].terrain).toBe('meadow');

    expect(placeNode(meadowState, 'dryer', 21, 14).ok).toBe(true);
    expect(placeNode(meadowState, 'packer', 28, 17).ok).toBe(true);
    const dMeadow = meadowState.nodes.find((n) => n.col === 21 && n.row === 14)!;
    const pMeadow = meadowState.nodes.find((n) => n.col === 28 && n.row === 17)!;

    expect(placeEdge(meadowState, POLLITO_NODE_ID, dMeadow.id, 'trail').ok).toBe(true);
    expect(placeEdge(meadowState, dMeadow.id, pMeadow.id, 'trail').ok).toBe(true);
    expect(placeEdge(meadowState, pMeadow.id, TOWN_NODE_ID, 'trail').ok).toBe(true);

    expect(desertState.analysis.productQuality).toBe(92);
    expect(meadowState.analysis.productQuality).toBe(80);
    expect(desertState.analysis.productQuality).toBeGreaterThan(meadowState.analysis.productQuality);

    const desertOutEdge = desertState.edges.find((e) => e.from === dDesert.id)!;
    const meadowOutEdge = meadowState.edges.find((e) => e.from === dMeadow.id)!;
    expect(getEffectiveEdgeCapacity(desertState, desertOutEdge)).toBe(
      getEffectiveEdgeCapacity(meadowState, meadowOutEdge) + 4,
    );
  });

  it('el Modo Debug construye una red multi-bioma conectada a Pueblo Capicúa, desbloquea el DAG y ejecuta ciclos paso a paso', () => {
    const state = createInitialGameState();
    setupDebugGraphScenario(state);

    expect(state.analysis.connected).toBe(true);
    expect(state.analysis.maxFlow).toBeGreaterThan(0);
    expect(state.analysis.minCutEdgeIds.size).toBeGreaterThan(0);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));
    expect(state.analysis.shortestPathDistance).toBeLessThan(Infinity);

    // Verificar múltiples biomas de origen y conexión directa hacia TOWN_NODE_ID (Pueblo Capicúa)
    const activeSources = state.nodes.filter((n) => n.kind === 'source' && n.discovered);
    const sourceTerrains = new Set(
      activeSources.map((s) => getCell(state.map, s.col, s.row)?.terrain),
    );
    expect(sourceTerrains.size).toBeGreaterThanOrEqual(3);
    expect(state.edges.some((e) => e.to === TOWN_NODE_ID)).toBe(true);
    expect(getNodeById(state, TOWN_NODE_ID)?.label).toBe('Pueblo Capicúa');

    const beforeBudget = state.budget;
    debugGrantBudget(state, 5000);
    expect(state.budget).toBe(beforeBudget + 5000);

    debugUnlockAllDag(state);
    expect(state.unlockedWebNodes).toHaveLength(WEB_DAG_NODES.length);

    debugBoostReputation(state);
    expect(state.reputation).toBe(4.5);
    expect(isRestaurantUnlocked(state)).toBe(true);

    state.paused = true;
    const ran = debugStepCycle(state);
    expect(ran).toBe(true);
    expect(state.paused).toBe(true);
    expect(state.cycleCount).toBe(1);
    expect(state.lastCycleReport?.delivered).toBeGreaterThan(0);
  });
});

describe('Interacciones ampliadas [E] en pueblo e interiores (R1)', () => {
  it('permite inspeccionar árboles, flores, agua, fuente, cercas, carteles, edificios vacíos, muros funcionales y restaurante abriendo activeDialogue', () => {
    const state = createInitialGameState();

    const inspectCases: Array<{
      name: string;
      x: number;
      y: number;
      facing: 'up' | 'down' | 'left' | 'right';
      expectedCategory: string;
      expectedId?: string;
    }> = [
      { name: 'tree', x: 1.1, y: 1.1, facing: 'left', expectedCategory: 'tree' },
      { name: 'flower', x: 7.5, y: 3.2, facing: 'down', expectedCategory: 'flower' },
      { name: 'water', x: 34.6, y: 5.5, facing: 'right', expectedCategory: 'water' },
      { name: 'fountain', x: 17.5, y: 16.5, facing: 'right', expectedCategory: 'fountain', expectedId: 'inspect_fountain' },
      { name: 'fence', x: 25.5, y: 23.6, facing: 'down', expectedCategory: 'fence' },
      { name: 'sign_plaza', x: 17.5, y: 14.5, facing: 'up', expectedCategory: 'sign', expectedId: 'sign_plaza' },
      { name: 'exit_gate', x: 0.8, y: 16.5, facing: 'left', expectedCategory: 'sign', expectedId: 'inspect_exit_gate' },
      { name: 'empty_cafe', x: 11.5, y: 8.5, facing: 'up', expectedCategory: 'building', expectedId: 'inspect_empty_cafe' },
      { name: 'player_house_wall', x: 6.5, y: 4.4, facing: 'down', expectedCategory: 'building', expectedId: 'inspect_player_house' },
      { name: 'restaurant_wall', x: 22.5, y: 28.5, facing: 'up', expectedCategory: 'restaurant', expectedId: 'inspect_restaurant' },
    ];

    for (const tc of inspectCases) {
      state.activeDialogue = null;
      state.town.playerX = tc.x;
      state.town.playerY = tc.y;
      state.town.facing = tc.facing;

      const target = getNearbyTownInteraction(state);
      expect(target, `expected target for ${tc.name}`).not.toBeNull();
      expect(target?.kind).toBe('inspect');
      expect(target?.inspectCategory).toBe(tc.expectedCategory);
      if (tc.expectedId) {
        expect(target?.id).toBe(tc.expectedId);
      }

      const res = interactInTown(state);
      expect(res.handled).toBe(true);
      const dialogue = (state as GameState).activeDialogue;
      expect(dialogue).not.toBeNull();
      expect(dialogue?.npcId).toBe('inspect');
      expect(dialogue?.text.length).toBeGreaterThan(10);
      expect(dialogue?.options[0]?.action).toBe('close');

      applyDialogueOption(state, 'close');
      expect(state.activeDialogue).toBeNull();
    }

    // TOWN_SIGNS conserva invariante overlay-only (no bloquea tiles transitables)
    for (const sign of TOWN_SIGNS) {
      expect(isTownTileWalkable(sign.col, sign.row)).toBe(true);
    }

    // Puerta de restaurante abre activeDialogue tanto bloqueado como desbloqueado y marca restaurantInaugurated
    state.town.playerX = 26.5;
    state.town.playerY = 28.5;
    state.town.facing = 'up';
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
    expect(state.town.restaurantInaugurated).toBe(false);
    applyDialogueOption(state, 'close');

    buildBasicChain(state);
    state.reputation = 4.2;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
    expect(state.town.restaurantInaugurated).toBe(true);
  });

  it('prioriza objetivos funcionales (carlitos, police, door, mailbox) sobre props inspeccionables en rango', () => {
    const state = createInitialGameState();

    // Carlitos frente a Casa de Carlitos y muro del edificio
    state.town.playerX = 21.5;
    state.town.playerY = 8.5;
    state.town.facing = 'up';
    const carlitosTarget = getNearbyTownInteraction(state);
    expect(carlitosTarget?.kind).toBe('npc');
    expect(carlitosTarget?.npcId).toBe('carlitos');

    // Oficial Vargas en la plaza
    state.town.playerX = 21.5;
    state.town.playerY = 14.5;
    state.town.facing = 'left';
    const policeTarget = getNearbyTownInteraction(state);
    expect(policeTarget?.kind).toBe('npc');
    expect(policeTarget?.npcId).toBe('police');

    // Puerta de Tu Casa frente al muro del mismo edificio
    state.town.playerX = 7.5;
    state.town.playerY = 8.5;
    state.town.facing = 'up';
    const doorTarget = getNearbyTownInteraction(state);
    expect(doorTarget?.kind).toBe('door');
    expect(doorTarget?.buildingId).toBe('player_house');

    // Buzón Norte frente a muros de Tu Casa y Café El Grano
    state.town.playerX = 9.5;
    state.town.playerY = 7.8;
    state.town.facing = 'up';
    const mailboxTarget = getNearbyTownInteraction(state);
    expect(mailboxTarget?.kind).toBe('mailbox');
    expect(mailboxTarget?.mailboxId).toBe('mb_norte');
  });

  it('en interiores abre activeDialogue para inspect_prop, inspect_desk e inspect_node manteniendo exit_mat en (4.6, 5.6)', () => {
    const state = createInitialGameState();
    const { sourceId } = buildBasicChain(state);

    // 1. Tu Casa: inspect_desk e inspect_prop + exit_mat
    enterInterior(state, 'player_house');
    state.interior!.playerX = 4.5;
    state.interior!.playerY = 2.5;
    expect(getNearbyInteriorStation(state)?.action).toBe('inspect_desk');
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
    applyDialogueOption(state, 'close');

    state.interior!.playerX = 8.5;
    state.interior!.playerY = 1.5;
    expect(getNearbyInteriorStation(state)?.action).toBe('inspect_prop');
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
    applyDialogueOption(state, 'close');

    state.interior!.playerX = 4.6;
    state.interior!.playerY = 5.6;
    const exitStation = getNearbyInteriorStation(state);
    expect(exitStation?.id).toBe('exit_mat');
    expect(exitStation?.action).toBe('exit');
    expect(interactInInterior(state).exited).toBe(true);
    expect(state.viewMode).toBe('town');

    // 2. Nodo Source: inspect_node e inspect_prop
    enterInterior(state, 'source', sourceId);
    state.interior!.playerX = 7.5;
    state.interior!.playerY = 3.5;
    expect(getNearbyInteriorStation(state)?.action).toBe('inspect_node');
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
    applyDialogueOption(state, 'close');

    state.interior!.playerX = 8.5;
    state.interior!.playerY = 1.5;
    expect(getNearbyInteriorStation(state)?.action).toBe('inspect_prop');
    expect(interactInInterior(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('inspect');
  });
});

describe('Caja de misiones paso a paso (R2)', () => {
  it('avanza determinísticamente desde talk_carlitos hasta restaurant_ready completado', () => {
    const state = createInitialGameState();

    // Paso 1: Hablar con Carlitos
    const m1 = getActiveMission(state);
    expect(m1.id).toBe('talk_carlitos');
    expect(m1.step).toBe(1);
    expect(m1.totalSteps).toBe(6);
    expect(m1.completed).toBe(false);

    // Paso 2: Visitar y cosechar en Pollito
    discoverPollitoFarm(state);
    const m2 = getActiveMission(state);
    expect(m2.id).toBe('visit_pollito');
    expect(m2.step).toBe(2);
    expect(m2.completed).toBe(false);

    // Paso 3: Registrar lote con Carlitos
    collectFromPollito(state);
    const m3 = getActiveMission(state);
    expect(m3.id).toBe('register_carlitos');
    expect(m3.step).toBe(3);
    expect(m3.completed).toBe(false);

    // Paso 4: Despachar por buzón
    registerOrderWithCarlitos(state);
    const m4 = getActiveMission(state);
    expect(m4.id).toBe('dispatch_mailbox');
    expect(m4.step).toBe(4);
    expect(m4.completed).toBe(false);

    // Paso 5: Conectar la red
    dispatchFromMailbox(state, 'mb_norte');
    const m5 = getActiveMission(state);
    expect(m5.id).toBe('connect_network');
    expect(m5.step).toBe(5);
    expect(m5.completed).toBe(false);

    // Paso 6: Subir a 4.0★
    buildBasicChain(state);
    const m6 = getActiveMission(state);
    expect(m6.id).toBe('grow_empire');
    expect(m6.step).toBe(6);
    expect(m6.completed).toBe(false);
    expect(m6.description).toContain('4.0★');

    // Objetivo Final: Restaurante listo y luego inaugurado
    state.reputation = 4.0;
    const mReady = getActiveMission(state);
    expect(mReady.id).toBe('restaurant_ready');
    expect(mReady.completed).toBe(false);

    state.town.playerX = 26.5;
    state.town.playerY = 28.5;
    interactInTown(state);
    const mDone = getActiveMission(state);
    expect(mDone.id).toBe('restaurant_ready');
    expect(mDone.completed).toBe(true);
  });
});

describe('Estado emocional del personaje y retrato pixel-art (R3)', () => {
  it('computeCharacterMood inicia en normal y transiciona a tired, rich, poor, sad y happy', () => {
    const initial = createInitialGameState();
    const normalMood = computeCharacterMood(initial);
    expect(normalMood.primaryMood).toBe('normal');
    expect(normalMood.activeTraits).toEqual(['normal']);
    expect(normalMood.headline).toBe('Normal');
    expect(normalMood.fatigueScore).toBe(0);

    // Tired (fatigueScore >= 6)
    const tiredState = createInitialGameState();
    tiredState.cycleCount = 6;
    const tiredMood = computeCharacterMood(tiredState);
    expect(tiredMood.primaryMood).toBe('tired');
    expect(tiredMood.isTired).toBe(true);
    expect(tiredMood.fatigueScore).toBeGreaterThanOrEqual(6);

    // Rich (budget >= 1200)
    const richState = createInitialGameState();
    richState.budget = 1200;
    const richMood = computeCharacterMood(richState);
    expect(richMood.primaryMood).toBe('rich');
    expect(richMood.isRich).toBe(true);

    // Poor (budget < 120)
    const poorState = createInitialGameState();
    poorState.budget = 119;
    const poorMood = computeCharacterMood(poorState);
    expect(poorMood.primaryMood).toBe('poor');
    expect(poorMood.isPoor).toBe(true);

    // Happy (reputation >= 3.5 y !isSad)
    const happyState = createInitialGameState();
    happyState.reputation = 3.5;
    const happyMood = computeCharacterMood(happyState);
    expect(happyMood.primaryMood).toBe('happy');
    expect(happyMood.isHappy).toBe(true);

    // Sad por reputación < 1.8 o sospecha >= 75 (y desactiva happy)
    const sadRepState = createInitialGameState();
    sadRepState.reputation = 1.7;
    expect(computeCharacterMood(sadRepState).primaryMood).toBe('sad');

    const sadSuspicionState = createInitialGameState();
    sadSuspicionState.reputation = 4.5;
    sadSuspicionState.town.suspicion = 75;
    const sadSuspMood = computeCharacterMood(sadSuspicionState);
    expect(sadSuspMood.primaryMood).toBe('sad');
    expect(sadSuspMood.isSad).toBe(true);
    expect(sadSuspMood.isHappy).toBe(false);

    // Combinación múltiple: rich + tired conserva ambos en activeTraits
    const comboState = createInitialGameState();
    comboState.budget = 1500;
    comboState.town.manualDispatches = 3;
    const comboMood = computeCharacterMood(comboState);
    expect(comboMood.isRich).toBe(true);
    expect(comboMood.isTired).toBe(true);
    expect(comboMood.primaryMood).toBe('rich');
    expect(comboMood.activeTraits).toEqual(expect.arrayContaining(['rich', 'tired']));
  });

  it('el dinero y la fama provocan felicidad temporal que decae tras varios ciclos sin nuevos saltos', () => {
    const state = createInitialGameState();
    expect(computeCharacterMood(state).primaryMood).toBe('normal');

    // Salto de dinero -> feliz temporalmente
    state.budget += MONEY_RUSH_STEP;
    updateCharacterMoodRush(state, false);
    const moneyRushMood = computeCharacterMood(state);
    expect(moneyRushMood.isHappy).toBe(true);
    expect(moneyRushMood.primaryMood).toBe('happy');
    expect(state.moodTracker.moneyRushCycles).toBe(RUSH_DURATION_CYCLES);

    // Pasan RUSH_DURATION_CYCLES ciclos sin nuevo salto -> vuelve a normal
    for (let i = 0; i < RUSH_DURATION_CYCLES; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    const postMoneyMood = computeCharacterMood(state);
    expect(state.moodTracker.moneyRushCycles).toBe(0);
    expect(postMoneyMood.isHappy).toBe(false);
    expect(postMoneyMood.primaryMood).toBe('normal');

    // Salto de fama -> vuelve a ponerse feliz temporalmente y luego se le pasa
    state.reputation += FAME_RUSH_STEP;
    updateCharacterMoodRush(state, false);
    expect(computeCharacterMood(state).isHappy).toBe(true);
    expect(state.moodTracker.fameRushCycles).toBe(RUSH_DURATION_CYCLES);

    for (let i = 0; i < RUSH_DURATION_CYCLES; i++) {
      advanceSimulation(state, state.cycleDuration);
    }
    expect(state.moodTracker.fameRushCycles).toBe(0);
    expect(computeCharacterMood(state).isHappy).toBe(false);
  });

  it('renderCharacterPortrait dibuja todos los estados de ánimo con save/restore balanceado (depth 0)', () => {
    const states: GameState[] = [];

    const sNormal = createInitialGameState();
    states.push(sNormal);

    const sTired = createInitialGameState();
    sTired.cycleCount = 6;
    states.push(sTired);

    const sRich = createInitialGameState();
    sRich.budget = 1600;
    states.push(sRich);

    const sPoor = createInitialGameState();
    sPoor.budget = 50;
    states.push(sPoor);

    const sSad = createInitialGameState();
    sSad.town.suspicion = 85;
    states.push(sSad);

    const sHappy = createInitialGameState();
    sHappy.reputation = 4.2;
    states.push(sHappy);

    const sCombo = createInitialGameState();
    sCombo.budget = 2000;
    sCombo.cycleCount = 8;
    states.push(sCombo);

    for (const s of states) {
      const mood = computeCharacterMood(s);
      const { ctx, calls, getSaveDepth } = createMockCtx();

      expect(() => renderCharacterPortrait(ctx, 240, 270, mood)).not.toThrow();
      expect(calls.some((c) => c.op === 'fillRect')).toBe(true);
      expect(getSaveDepth()).toBe(0);
    }
  });
});
