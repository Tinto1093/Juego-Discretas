import { describe, expect, it } from 'vitest';
import {
  SPRITE_IDS,
  SpriteRegistry,
  type SpriteId,
} from '../../src/render/spriteRegistry';
import {
  DRYER_BASE_QUALITY_BONUS,
  INITIAL_REPUTATION,
  INTERIOR_COLS,
  INTERIOR_ROWS,
  MANUAL_POLLITO_BATCH_QTY,
  MAX_REPUTATION,
  MIN_REPUTATION,
  NODE_CAPACITY_STEP,
  NODE_QUALITY_STEP,
  PACKER_BASE_QUALITY_BONUS,
  POLLITO_BASE_QUALITY,
  TOWN_COLS,
  TOWN_ROWS,
} from '../../src/simulation/constants';
import {
  advanceSimulation,
  collectFromPollito,
  computeNetworkQuality,
  deleteNode,
  dispatchAtPostOffice,
  dispatchFromMailbox,
  isRestaurantUnlocked,
  placeEdge,
  placeNode,
  registerOrderWithCarlitos,
  unlockWebUpgrade,
  upgradeNodeInInterior,
} from '../../src/simulation/engine';
import {
  enterInterior,
  exitInterior,
  getInteriorRoomDef,
  getNearbyInteriorStation,
  interactInInterior,
  isInteriorTileWalkable,
  moveInteriorPlayer,
} from '../../src/simulation/interiors';
import { createInitialGameState, type GameState } from '../../src/simulation/state';
import {
  TOWN_MAP,
  applyDialogueOption,
  getNearbyTownInteraction,
  interactInTown,
  isTownTileWalkable,
  moveTownPlayer,
} from '../../src/simulation/town';
import { computeWebEffects } from '../../src/simulation/webTree';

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
  expect(placeNode(state, 'source', 2, 5).ok).toBe(true);
  expect(placeNode(state, 'dryer', 7, 5).ok).toBe(true);
  expect(placeNode(state, 'packer', 13, 5).ok).toBe(true);
  expect(placeNode(state, 'market', 20, 5).ok).toBe(true);

  const [source, dryer, packer, market] = state.nodes;
  expect(placeEdge(state, source.id, dryer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, dryer.id, packer.id, 'trail').ok).toBe(true);
  expect(placeEdge(state, packer.id, market.id, 'trail').ok).toBe(true);

  return {
    sourceId: source.id,
    dryerId: dryer.id,
    packerId: packer.id,
    marketId: market.id,
  };
}

function sumMinCutCapacity(state: GameState): number {
  let total = 0;
  for (const edge of state.edges) {
    if (state.analysis.minCutEdgeIds.has(edge.id)) {
      total += edge.capacity;
    }
  }
  return total;
}

describe('SpriteRegistry (R3)', () => {
  it('expone exactamente los 18 SPRITE_IDS esperados y es seguro en entorno Node', () => {
    const expectedIds: SpriteId[] = [
      'tile_grass',
      'tile_path',
      'tile_forest',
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
      'item_mushroom_raw',
      'item_mushroom_packed',
    ];

    expect(SPRITE_IDS).toHaveLength(18);
    expect(new Set(SPRITE_IDS).size).toBe(18);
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

describe('Mapa del pueblo 26x20, colisiones e interacciones', () => {
  it('tiene dimensiones exactas 20x26 y bloquea tiles sólidos mientras permite transitables', () => {
    expect(TOWN_MAP).toHaveLength(TOWN_ROWS);
    expect(TOWN_ROWS).toBe(20);
    for (const row of TOWN_MAP) {
      expect(row).toHaveLength(TOWN_COLS);
      expect(TOWN_COLS).toBe(26);
    }

    // Sólidos: tree (0,0), water (15,16), fence (2,13), building (4,4)
    expect(TOWN_MAP[0][0]).toBe('tree');
    expect(isTownTileWalkable(0, 0)).toBe(false);

    expect(TOWN_MAP[16][15]).toBe('water');
    expect(isTownTileWalkable(15, 16)).toBe(false);

    expect(TOWN_MAP[13][2]).toBe('fence');
    expect(isTownTileWalkable(2, 13)).toBe(false);

    expect(TOWN_MAP[4][4]).toBe('building');
    expect(isTownTileWalkable(4, 4)).toBe(false);

    // Transitables: path (10,8), grass (10,4), door (5,7), flower (3,7)
    expect(TOWN_MAP[8][10]).toBe('path');
    expect(isTownTileWalkable(10, 8)).toBe(true);

    expect(TOWN_MAP[4][10]).toBe('grass');
    expect(isTownTileWalkable(10, 4)).toBe(true);

    expect(TOWN_MAP[7][5]).toBe('door');
    expect(isTownTileWalkable(5, 7)).toBe(true);

    expect(TOWN_MAP[7][3]).toBe('flower');
    expect(isTownTileWalkable(3, 7)).toBe(true);

    // Colisión con edificio Tu Casa (rows 4..6) al caminar hacia arriba desde (5.5, 7.3)
    const state = createInitialGameState();
    state.town.playerX = 5.5;
    state.town.playerY = 7.35;
    for (let i = 0; i < 10; i++) {
      moveTownPlayer(state, 0, -1, 0.1);
    }
    expect(state.town.playerY).toBeGreaterThanOrEqual(7.0);

    // Colisión con agua (cols 14..17, rows 16..17) desde (15.5, 15.5) hacia abajo
    state.town.playerX = 15.5;
    state.town.playerY = 15.5;
    for (let i = 0; i < 10; i++) {
      moveTownPlayer(state, 0, 1, 0.1);
    }
    expect(state.town.playerY).toBeLessThan(16.0);

    // Movimiento libre sobre path
    state.town.playerX = 10.5;
    state.town.playerY = 8.5;
    moveTownPlayer(state, 1, 0, 0.25);
    expect(state.town.playerX).toBeGreaterThan(10.5);
    expect(state.town.isMoving).toBe(true);
  });

  it('permite cruzar el portón de pollito_farm entre el camino del pueblo, Pollito (7,15) y la puerta (4,17)', () => {
    const state = createInitialGameState();
    // Desde el camino del pueblo (9.5, 15.5) cruzar portón (8,15) hasta Pollito (7,15)
    state.town.playerX = 9.5;
    state.town.playerY = 15.5;
    for (let i = 0; i < 12; i++) {
      moveTownPlayer(state, -1, 0, 0.05);
    }
    expect(state.town.playerX).toBeLessThan(8.0);
    expect(state.town.playerX).toBeGreaterThan(6.5);

    const nearbyPollito = getNearbyTownInteraction(state);
    expect(nearbyPollito?.kind).toBe('npc');
    expect(nearbyPollito?.npcId).toBe('pollito');

    // Continuar hacia (6.5, 17.5) y luego hacia la puerta (4.5, 17.5)
    for (let i = 0; i < 12; i++) {
      moveTownPlayer(state, 0, 1, 0.05);
    }
    expect(state.town.playerY).toBeGreaterThan(16.8);

    for (let i = 0; i < 15; i++) {
      moveTownPlayer(state, -1, 0, 0.05);
    }
    expect(state.town.playerX).toBeLessThan(5.0);

    const nearbyDoor = getNearbyTownInteraction(state);
    expect(nearbyDoor?.kind).toBe('door');
    expect(nearbyDoor?.buildingId).toBe('pollito_farm');
  });

  it('prioriza entrar a carlitos_house en su puerta y bloquea restaurante hasta 4.0★ y red activa', () => {
    const state = createInitialGameState();
    state.town.playerX = 17.5;
    state.town.playerY = 7.5;

    const target = getNearbyTownInteraction(state);
    expect(target?.kind).toBe('door');
    expect(target?.buildingId).toBe('carlitos_house');

    const enterRes = interactInTown(state);
    expect(enterRes.handled).toBe(true);
    expect(enterRes.enteredInterior).toBe('carlitos_house');
    expect(state.viewMode).toBe('interior');
    expect(state.interior?.kind).toBe('carlitos_house');

    // Regresar al pueblo y probar restaurante bloqueado
    exitInterior(state);
    expect(state.viewMode).toBe('town');
    state.town.playerX = 20.5;
    state.town.playerY = 14.5;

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

    // Verificar calidad base y mejora de calidad en source
    const qualityBefore = state.analysis.productQuality;
    expect(qualityBefore).toBe(
      POLLITO_BASE_QUALITY + DRYER_BASE_QUALITY_BONUS + PACKER_BASE_QUALITY_BONUS,
    );
    expect(qualityBefore).toBe(75);

    const qUp = upgradeNodeInInterior(state, sourceId, 'quality');
    expect(qUp.ok).toBe(true);
    expect(state.analysis.productQuality).toBe(75 + NODE_QUALITY_STEP);

    // Verificar mejora de capacidad en source y teorema Max-Flow = Min-Cut
    const sourceRoom = getInteriorRoomDef('source', state);
    expect(sourceRoom.stations.some((s) => s.action === 'upgrade_capacity')).toBe(true);

    const outEdgeBefore = state.edges.find((e) => e.from === sourceId)!;
    const capBefore = outEdgeBefore.capacity;
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // Construir camino paralelo alternativo para que la salida del source sea cuello real o parte del corte
    const cUp = upgradeNodeInInterior(state, sourceId, 'capacity');
    expect(cUp.ok).toBe(true);
    expect(outEdgeBefore.capacity).toBe(capBefore + NODE_CAPACITY_STEP);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // Mejorar capacidad también en dryer y packer y verificar conservación de Max-Flow = Min-Cut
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
  it('propaga 30% -> 55% -> 75% y evita bucles infinitos o inflación por ciclos en dryer/packer', () => {
    const state = createInitialGameState();
    const { dryerId, packerId } = buildBasicChain(state);
    expect(state.analysis.productQuality).toBe(75);

    // Agregar dryer2 y packer2 formando ciclos bidireccionales dryer1 <-> dryer2 y packer1 <-> packer2
    expect(placeNode(state, 'dryer', 8, 7).ok).toBe(true);
    expect(placeNode(state, 'packer', 14, 7).ok).toBe(true);
    const dryer2 = state.nodes.find((n) => n.col === 8 && n.row === 7)!;
    const packer2 = state.nodes.find((n) => n.col === 14 && n.row === 7)!;

    expect(placeEdge(state, dryerId, dryer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, dryer2.id, dryerId, 'trail').ok).toBe(true);
    expect(placeEdge(state, packerId, packer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, packer2.id, packerId, 'trail').ok).toBe(true);

    // Conectar además dryer2 -> packer2 -> market para que participen en el flujo
    const market = state.nodes.find((n) => n.kind === 'market')!;
    expect(placeEdge(state, dryer2.id, packer2.id, 'trail').ok).toBe(true);
    expect(placeEdge(state, packer2.id, market.id, 'trail').ok).toBe(true);

    // Debe terminar sin bucle infinito y no inflar calidad por encima del bono de una sola etapa (75%)
    expect(state.analysis.connected).toBe(true);
    expect(state.analysis.productQuality).toBe(75);
  });

  it('promedia calidad entre múltiples mercados (ponderado por flujo y respaldo aritmético)', () => {
    const state = createInitialGameState();
    state.budget = 6000;

    // Dos cadenas: fuente -> secadero -> empaque -> mercado1 (base 75%, cap 25) y -> mercado2 (+30% = 100%, cap 10)
    expect(placeNode(state, 'source', 2, 5).ok).toBe(true);
    expect(placeNode(state, 'dryer', 7, 5).ok).toBe(true);
    expect(placeNode(state, 'packer', 13, 5).ok).toBe(true);
    expect(placeNode(state, 'market', 20, 4).ok).toBe(true);
    expect(placeNode(state, 'market', 20, 9).ok).toBe(true);

    const [src, dry, pck, mkt1, mkt2] = state.nodes;
    expect(placeEdge(state, src.id, dry.id, 'road').ok).toBe(true);
    expect(placeEdge(state, dry.id, pck.id, 'road').ok).toBe(true);
    expect(placeEdge(state, pck.id, mkt1.id, 'road').ok).toBe(true); // cap 25, flow 25? Wait: src->dry->pck cap 25 total!
    expect(placeEdge(state, pck.id, mkt2.id, 'trail').ok).toBe(true); // cap 10

    // Dar capacidad suficiente aguas arriba para saturar ambos mercados (25 + 10 = 35)
    expect(placeEdge(state, src.id, dry.id, 'trail').ok).toBe(true); // +10 => 35
    expect(placeEdge(state, dry.id, pck.id, 'trail').ok).toBe(true); // +10 => 35

    // Subir mkt2 a calidad Nv.3 (+30% => min(100, 75+30)=100)
    expect(upgradeNodeInInterior(state, mkt2.id, 'quality').ok).toBe(true);
    expect(upgradeNodeInInterior(state, mkt2.id, 'quality').ok).toBe(true);
    expect(upgradeNodeInInterior(state, mkt2.id, 'quality').ok).toBe(true);

    // Flujo: 25 a mkt1 (75%) + 10 a mkt2 (100%) => (25*75 + 10*100)/35 = 2875/35 = 82.14 => 82
    expect(state.analysis.maxFlow).toBe(35);
    expect(state.analysis.productQuality).toBe(Math.round((25 * 75 + 10 * 100) / 35));

    // Respaldo aritmético cuando edgeFlows es vacío: (75 + 100) / 2 = 87.5 => 88
    const arithQuality = computeNetworkQuality(state, new Map());
    expect(arithQuality).toBe(Math.round((75 + 100) / 2));
  });

  it('unlockWebUpgrade descuenta presupuesto, aplica efectos DAG en aristas existentes/nuevas y advanceSimulation actualiza reseñas, reputación y análisis', () => {
    const state = createInitialGameState();
    const { sourceId, dryerId, packerId, marketId } = buildBasicChain(state);

    // No se puede desbloquear tier 2 sin prerrequisito
    const blocked = unlockWebUpgrade(state, 'log_packaging');
    expect(blocked.ok).toBe(false);

    // Desbloquear log_routing ($55): +5 qualityRetentionBonus, +15% shippingDiscountPct
    const budgetBeforeRouting = state.budget;
    const r1 = unlockWebUpgrade(state, 'log_routing');
    expect(r1.ok).toBe(true);
    expect(state.budget).toBe(budgetBeforeRouting - 55);
    expect(state.unlockedWebNodes).toContain('log_routing');
    expect(state.analysis.productQuality).toBe(80); // 75 + 5

    // Desbloquear log_packaging ($95): +10 qualityRetentionBonus, +2 flowCapacityBonus
    const flowBeforePkg = state.analysis.maxFlow;
    const capBeforePkg = state.edges[0].capacity;
    const r2 = unlockWebUpgrade(state, 'log_packaging');
    expect(r2.ok).toBe(true);
    expect(state.edges[0].capacity).toBe(capBeforePkg + 2);
    expect(state.analysis.maxFlow).toBe(flowBeforePkg + 2);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));
    expect(state.analysis.productQuality).toBe(90); // 75 + 5 + 10

    // Nueva arista hereda el bono de computeWebEffects
    const effects = computeWebEffects(state.unlockedWebNodes);
    expect(effects.flowCapacityBonus).toBe(2);
    expect(placeEdge(state, packerId, marketId, 'trail').ok).toBe(true);
    const newestEdge = state.edges[state.edges.length - 1];
    expect(newestEdge.capacity).toBe(10 + effects.flowCapacityBonus);
    expect(state.analysis.maxFlow).toBe(sumMinCutCapacity(state));

    // advanceSimulation con calidad 90% (5★) sube reputación, genera reseña y actualiza effectiveSalePrice/analysis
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
    expect(state.analysis.effectiveSalePrice).toBeGreaterThan(priceBeforeSim);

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
    expect(state.town.mailboxes.length).toBe(4);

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

  it('permite hablar con Pollito, Carlitos y Oficial Vargas abriendo state.activeDialogue', () => {
    const state = createInitialGameState();

    // Hablar con Carlitos en (19, 7)
    state.town.playerX = 19.5;
    state.town.playerY = 8.2;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('carlitos');
    expect(state.activeDialogue?.spriteId).toBe('char_carlitos');

    // Elegir abrir PC desde diálogo
    const pcRes = applyDialogueOption(state, 'open_pc');
    expect(pcRes.openCarlitosPc).toBe(true);
    expect(state.carlitosPcOpen).toBe(true);
    expect(state.activeDialogue).toBeNull();
    state.carlitosPcOpen = false;

    // Hablar con Pollito en (7, 15) y recoger hongos desde su diálogo
    state.town.playerX = 7.5;
    state.town.playerY = 15.8;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('pollito');
    applyDialogueOption(state, 'collect');
    expect(state.town.rawMushrooms).toBe(MANUAL_POLLITO_BATCH_QTY);

    // Hablar con Oficial Vargas en (13, 8)
    state.town.playerX = 13.5;
    state.town.playerY = 8.8;
    expect(interactInTown(state).handled).toBe(true);
    expect(state.activeDialogue?.npcId).toBe('police');
  });
});
