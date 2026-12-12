import {
  Graph,
  runDijkstra,
  runEdmondsKarp,
  runKruskalMST,
  type EdgeId,
  type EdgeKind,
  type NodeId,
  type TerrainType,
} from '../core/graph';
import {
  AUTO_MARKET_BASE_DRAIN,
  BASE_SALE_PRICE,
  CRYPTO_DAG_GATEWAY_NODE_ID,
  CRYPTO_REVENUE_SHARE,
  DRYER_BASE_QUALITY_BONUS,
  EDGE_SPECS,
  KRUSKAL_EFFICIENCY_THRESHOLD,
  KRUSKAL_MARGIN_BONUS_MULTIPLIER,
  LAUNDRY_BASE_CAPACITY,
  LAUNDRY_BASE_FEE,
  LAUNDRY_CAPACITY_STEP,
  LAUNDRY_FEE_STEP,
  MAILBOX_CYCLE_COOLDOWN,
  MAILBOX_HEAT_PER_USE,
  MAILBOX_LOCK_CYCLES,
  MAILBOX_LOCK_THRESHOLD,
  MAILBOX_OTHER_COOLDOWN_ON_ROTATE,
  MAILBOX_REPEAT_PENALTY,
  MANUAL_POLLITO_BATCH_QTY,
  MANUAL_POST_BASE_REWARD,
  MAX_NODE_UPGRADE_LEVEL,
  MAX_PARALLEL_EDGES,
  MAX_REPUTATION,
  MAX_SHIPPING_PENALTY,
  MILESTONES,
  MILESTONE_STREAK_TARGET,
  MIN_LAUNDRY_FEE,
  MIN_MARGIN_PER_UNIT,
  MIN_REPUTATION,
  NODE_CAPACITY_STEP,
  NODE_CAPACITY_UPGRADE_BASE_COST,
  NODE_QUALITY_STEP,
  NODE_QUALITY_UPGRADE_BASE_COST,
  NODE_SPECS,
  PACKER_BASE_QUALITY_BONUS,
  POLICE_PATROL_ROUTES,
  POLLITO_BASE_QUALITY,
  POLLITO_NODE_ID,
  REFUND_RATIO,
  RESTAURANT_UNLOCK_REPUTATION,
  SHIPPING_COST_PER_WEIGHT,
  SUSPICION_FINE_AMOUNT,
  TOWN_AMBIENT_NPCS,
  TOWN_NODE_ID,
  ZONE_PRODUCER_DEFS,
  ROUTE_WEAR_SCALE,
  CYCLES_PER_DAY,
  getDayNumber,
  getHourOfDay,
  isNightHour,
  MUSHROOM_SPECS,
  type NodeKind,
} from './constants';
import {
  computeEdgeMetrics,
  getBiomeBonusForNode,
  getBiomeWearPerCycle,
  getCell,
  getMushroomSpecForTerrain,
} from './map';
import {
  LOGISTICS_DAG_NODES,
  canUnlockLogisticsNode,
} from './logisticsTree';
import {
  createInitialGameState,
  createPoliceOfficerFromTemplate,
  pushNews,
  type CustomerReview,
  type GameState,
  type NetworkAnalysis,
  type NpcDialogueState,
  type SimEdge,
  type SimNode,
} from './state';
import {
  WEB_DAG_NODES,
  canUnlockWebNode,
  computeCombinedProgressionEffects,
  type CombinedProgressionEffects,
} from './webTree';
import { updateCharacterMoodRush } from './characterMood';
import { clearSavedGameState } from './persistence';

export interface ActionValidation {
  ok: boolean;
  reason?: string;
}

export interface EdgeValidation extends ActionValidation {
  weight?: number;
  cost?: number;
  crossedBiomes?: TerrainType[];
  biomeCrossings?: number;
  toll?: number;
}

const REVIEW_AUTHORS = [
  'Camila R.',
  'Mateo G.',
  'Valentina P.',
  'Sebastián L.',
  'Lucía M.',
  'Andrés V.',
  'Sofía T.',
  'Julián C.',
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getQualityPriceMultiplier(quality: number): number {
  if (quality < 40) return 0.65;
  if (quality < 60) return 0.85;
  if (quality < 75) return 1.0;
  if (quality < 90) return 1.15;
  return 1.35;
}

export function getNodeAtCell(state: GameState, col: number, row: number): SimNode | undefined {
  return state.nodes.find((n) => n.col === col && n.row === row);
}

export function getNodeById(state: GameState, nodeId: NodeId): SimNode | undefined {
  return state.nodes.find((n) => n.id === nodeId);
}

export function canPlaceNode(
  state: GameState,
  kind: NodeKind,
  col: number,
  row: number,
): ActionValidation {
  if (kind === 'market') {
    return { ok: false, reason: 'La mercancía sale únicamente por Pueblo Capicúa.' };
  }
  if (kind === 'source') {
    return {
      ok: false,
      reason: 'Los proveedores son fincas fijas del mapa; descúbrelos avanzando de zona.',
    };
  }
  const cell = getCell(state.map, col, row);
  if (!cell) {
    return { ok: false, reason: 'Fuera de los límites del mapa.' };
  }
  const existing = getNodeAtCell(state, col, row);
  if (existing) {
    if (!existing.discovered) {
      return { ok: false, reason: 'Terreno reservado para una finca aún no descubierta.' };
    }
    return { ok: false, reason: 'Esa celda ya tiene una instalación.' };
  }

  const cost = NODE_SPECS[kind].cost;
  if (state.budget < cost) {
    return { ok: false, reason: `Presupuesto insuficiente (requiere ${cost}).` };
  }

  return { ok: true };
}

export function isValidStageLink(fromKind: NodeKind, toKind: NodeKind): ActionValidation {
  if (fromKind === 'market' && toKind !== 'laundry') {
    return {
      ok: false,
      reason: 'El Mercado (t) solo puede conectar salidas hacia una Fachada.',
    };
  }
  if (toKind === 'source') {
    return { ok: false, reason: 'El Proveedor (s) es fuente: no recibe entradas.' };
  }

  const validPairs: Record<NodeKind, NodeKind[]> = {
    source: ['dryer'],
    dryer: ['dryer', 'packer'],
    packer: ['packer', 'market'],
    market: ['laundry'],
    laundry: ['laundry'],
  };

  if (!validPairs[fromKind].includes(toKind)) {
    if (fromKind === 'source' && toKind !== 'dryer') {
      return { ok: false, reason: 'Los hongos del Proveedor deben pasar primero por un Secadero.' };
    }
    if (fromKind === 'dryer' && toKind === 'market') {
      return {
        ok: false,
        reason: 'El producto seco debe pasar por Empaque antes de llegar a Pueblo Capicúa.',
      };
    }
    if (toKind === 'laundry' && fromKind !== 'market' && fromKind !== 'laundry') {
      return {
        ok: false,
        reason: 'Una Fachada solo recibe fondos desde Pueblo Capicúa (t) u otra Fachada.',
      };
    }
    return { ok: false, reason: 'Conexión logística no válida entre esas etapas.' };
  }

  return { ok: true };
}

export function canPlaceEdge(
  state: GameState,
  fromId: NodeId,
  toId: NodeId,
  kind: EdgeKind = 'trail',
): EdgeValidation {
  if (fromId === toId) {
    return { ok: false, reason: 'No se permiten auto-lazos en un mismo nodo.' };
  }
  const fromNode = getNodeById(state, fromId);
  const toNode = getNodeById(state, toId);
  if (!fromNode || !toNode) {
    return { ok: false, reason: 'Selecciona dos nodos válidos.' };
  }

  const stageCheck = isValidStageLink(fromNode.kind, toNode.kind);
  if (!stageCheck.ok) {
    return stageCheck;
  }

  const existingParallel = state.edges.filter(
    (e) => e.from === fromId && e.to === toId,
  ).length;
  if (existingParallel >= MAX_PARALLEL_EDGES) {
    return {
      ok: false,
      reason: `Máximo ${MAX_PARALLEL_EDGES} senderos paralelos entre el mismo par de nodos.`,
    };
  }

  const originTerrain =
    fromNode.kind === 'source'
      ? getCell(state.map, fromNode.col, fromNode.row)?.terrain
      : undefined;

  const metrics = computeEdgeMetrics(
    state.map,
    { col: fromNode.col, row: fromNode.row },
    { col: toNode.col, row: toNode.row },
    kind,
    originTerrain,
  );

  if (state.budget < metrics.buildCost) {
    return {
      ok: false,
      reason: `Presupuesto insuficiente (sendero cuesta ${metrics.buildCost}).`,
      weight: metrics.weight,
      cost: metrics.buildCost,
      crossedBiomes: metrics.crossedBiomes,
      biomeCrossings: metrics.biomeCrossings,
      toll: metrics.toll,
    };
  }

  return {
    ok: true,
    weight: metrics.weight,
    cost: metrics.buildCost,
    crossedBiomes: metrics.crossedBiomes,
    biomeCrossings: metrics.biomeCrossings,
    toll: metrics.toll,
  };
}

export function computeNetworkQuality(
  state: GameState,
  edgeFlows: Map<EdgeId, number>,
): number {
  const activeNodes = state.nodes.filter((n) => n.discovered);
  const activeIds = new Set(activeNodes.map((n) => n.id));
  const activeEdges = state.edges.filter(
    (e) => activeIds.has(e.from) && activeIds.has(e.to),
  );

  const sources = activeNodes.filter((n) => n.kind === 'source');
  const markets = activeNodes.filter((n) => n.kind === 'market');
  if (sources.length === 0 || markets.length === 0) {
    return 0;
  }

  const nodeById = new Map<NodeId, SimNode>();
  const outgoing = new Map<NodeId, SimEdge[]>();
  const incoming = new Map<NodeId, SimEdge[]>();

  for (const node of activeNodes) {
    nodeById.set(node.id, node);
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }
  for (const edge of activeEdges) {
    outgoing.get(edge.from)?.push(edge);
    incoming.get(edge.to)?.push(edge);
  }

  // BFS shortest hop distance from all sources (cycle-safe)
  const hopDist = new Map<NodeId, number>();
  const queue: NodeId[] = [];
  for (const src of sources) {
    hopDist.set(src.id, 0);
    queue.push(src.id);
  }

  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    const distU = hopDist.get(u)!;
    for (const edge of outgoing.get(u) ?? []) {
      if (!hopDist.has(edge.to)) {
        hopDist.set(edge.to, distU + 1);
        queue.push(edge.to);
      }
    }
  }

  const reachableMarkets = markets.filter((m) => hopDist.has(m.id));
  if (reachableMarkets.length === 0) {
    return 0;
  }

  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const nodeQuality = new Map<NodeId, number>();

  const computeStageNodeQuality = (node: SimNode): number => {
    const cell = getCell(state.map, node.col, node.row);
    const biomeQualityBonus = cell
      ? getBiomeBonusForNode(cell.terrain, node.kind).qualityBonus
      : 0;

    if (node.kind === 'source') {
      const mushroom = cell
        ? getMushroomSpecForTerrain(cell.terrain)
        : getMushroomSpecForTerrain('forest');
      return clamp(
        mushroom.baseQuality + node.qualityLevel * NODE_QUALITY_STEP + biomeQualityBonus,
        0,
        100,
      );
    }

    const validInEdges = (incoming.get(node.id) ?? []).filter((e) => nodeQuality.has(e.from));
    if (validInEdges.length === 0) {
      return 0;
    }

    let flowSum = 0;
    let weightedQSum = 0;
    let arithQSum = 0;

    for (const edge of validInEdges) {
      const uNode = nodeById.get(edge.from)!;
      const uQuality = nodeQuality.get(edge.from)!;
      const effectiveInQuality =
        node.kind === 'dryer'
          ? uQuality + (uNode.kind === 'source' ? DRYER_BASE_QUALITY_BONUS : 0)
          : node.kind === 'packer'
            ? uQuality + (uNode.kind === 'dryer' ? PACKER_BASE_QUALITY_BONUS : 0)
            : uQuality;
      const flow = edgeFlows.get(edge.id) ?? 0;

      if (flow > 0) {
        flowSum += flow;
        weightedQSum += flow * effectiveInQuality;
      }
      arithQSum += effectiveInQuality;
    }

    const avgIn = flowSum > 0 ? weightedQSum / flowSum : arithQSum / validInEdges.length;

    let q = avgIn;
    if (node.kind === 'dryer' || node.kind === 'packer') {
      q = avgIn + node.qualityLevel * NODE_QUALITY_STEP + biomeQualityBonus;
    } else if (node.kind === 'market') {
      q = avgIn + node.qualityLevel * NODE_QUALITY_STEP + effects.qualityRetentionBonus;
    }

    return clamp(q, 0, 100);
  };

  for (const stage of [0, 1, 2, 3]) {
    const stageNodes = activeNodes.filter(
      (n) => NODE_SPECS[n.kind].stage === stage && hopDist.has(n.id),
    );
    if (stageNodes.length === 0) continue;

    if (stage === 0) {
      for (const node of stageNodes) {
        nodeQuality.set(node.id, computeStageNodeQuality(node));
      }
      continue;
    }

    const stageIds = new Set(stageNodes.map((n) => n.id));
    const inDeg = new Map<NodeId, number>();
    for (const node of stageNodes) {
      let deg = 0;
      for (const edge of incoming.get(node.id) ?? []) {
        if (stageIds.has(edge.from)) {
          deg += 1;
        }
      }
      inDeg.set(node.id, deg);
    }

    const pending = new Set(stageNodes.map((n) => n.id));
    const ready: SimNode[] = stageNodes
      .filter((n) => (inDeg.get(n.id) ?? 0) === 0)
      .sort((a, b) => {
        const hopDiff = hopDist.get(a.id)! - hopDist.get(b.id)!;
        return hopDiff !== 0 ? hopDiff : a.id.localeCompare(b.id);
      });

    while (pending.size > 0) {
      let current: SimNode | undefined = ready.shift();
      if (!current) {
        // Desempatar ciclos internos en la misma etapa priorizando nodos con entrada ya resuelta
        const candidates = stageNodes
          .filter((n) => pending.has(n.id))
          .sort((a, b) => {
            const aHasResolved = (incoming.get(a.id) ?? []).some((e) => nodeQuality.has(e.from))
              ? 0
              : 1;
            const bHasResolved = (incoming.get(b.id) ?? []).some((e) => nodeQuality.has(e.from))
              ? 0
              : 1;
            if (aHasResolved !== bHasResolved) return aHasResolved - bHasResolved;
            const hopDiff = hopDist.get(a.id)! - hopDist.get(b.id)!;
            return hopDiff !== 0 ? hopDiff : a.id.localeCompare(b.id);
          });
        current = candidates[0];
      }

      if (!current || !pending.has(current.id)) continue;
      pending.delete(current.id);
      nodeQuality.set(current.id, computeStageNodeQuality(current));

      for (const edge of outgoing.get(current.id) ?? []) {
        if (!pending.has(edge.to)) continue;
        const nextDeg = (inDeg.get(edge.to) ?? 0) - 1;
        inDeg.set(edge.to, nextDeg);
        if (nextDeg <= 0) {
          const targetNode = nodeById.get(edge.to);
          if (targetNode && !ready.includes(targetNode)) {
            ready.push(targetNode);
          }
        }
      }
    }
  }

  let totalMarketFlow = 0;
  let weightedMarketQuality = 0;
  let arithMarketQuality = 0;

  for (const mkt of reachableMarkets) {
    const mktQuality = nodeQuality.get(mkt.id) ?? 0;
    const mktFlow = (incoming.get(mkt.id) ?? []).reduce(
      (sum, e) => sum + (edgeFlows.get(e.id) ?? 0),
      0,
    );
    if (mktFlow > 0) {
      totalMarketFlow += mktFlow;
      weightedMarketQuality += mktFlow * mktQuality;
    }
    arithMarketQuality += mktQuality;
  }

  const aggregated =
    totalMarketFlow > 0
      ? weightedMarketQuality / totalMarketFlow
      : arithMarketQuality / reachableMarkets.length;

  return clamp(Math.round(aggregated), 0, 100);
}

export function computeNetworkPriceMultiplier(
  state: GameState,
  edgeFlows: Map<EdgeId, number>,
): number {
  const activeNodes = state.nodes.filter((n) => n.discovered);
  const activeIds = new Set(activeNodes.map((n) => n.id));
  const activeEdges = state.edges.filter(
    (e) => activeIds.has(e.from) && activeIds.has(e.to),
  );

  const sources = activeNodes.filter((n) => n.kind === 'source');
  const markets = activeNodes.filter((n) => n.kind === 'market');
  if (sources.length === 0 || markets.length === 0) {
    return 1;
  }

  const incoming = new Map<NodeId, SimEdge[]>();
  const outgoing = new Map<NodeId, SimEdge[]>();
  for (const node of activeNodes) {
    incoming.set(node.id, []);
    outgoing.set(node.id, []);
  }
  for (const edge of activeEdges) {
    incoming.get(edge.to)?.push(edge);
    outgoing.get(edge.from)?.push(edge);
  }

  // Reverse BFS from discovered markets to find all nodes that can reach a market
  const canReachMarket = new Set<NodeId>();
  const queue: NodeId[] = [];
  for (const mkt of markets) {
    canReachMarket.add(mkt.id);
    queue.push(mkt.id);
  }

  let head = 0;
  while (head < queue.length) {
    const v = queue[head++];
    for (const edge of incoming.get(v) ?? []) {
      if (!canReachMarket.has(edge.from)) {
        canReachMarket.add(edge.from);
        queue.push(edge.from);
      }
    }
  }

  const reachableSources = sources.filter((s) => canReachMarket.has(s.id));
  if (reachableSources.length === 0) {
    return 1;
  }

  let totalOutFlow = 0;
  let weightedPriceSum = 0;
  let arithPriceSum = 0;

  for (const src of reachableSources) {
    const cell = getCell(state.map, src.col, src.row);
    const spec = cell
      ? getMushroomSpecForTerrain(cell.terrain)
      : getMushroomSpecForTerrain('forest');
    const outFlow = (outgoing.get(src.id) ?? []).reduce(
      (sum, e) => sum + (edgeFlows.get(e.id) ?? 0),
      0,
    );
    if (outFlow > 0) {
      totalOutFlow += outFlow;
      weightedPriceSum += outFlow * spec.priceMultiplier;
    }
    arithPriceSum += spec.priceMultiplier;
  }

  return totalOutFlow > 0
    ? weightedPriceSum / totalOutFlow
    : arithPriceSum / reachableSources.length;
}

export function evaluateQualityReview(
  quality: number,
  step: number,
  sourceLabel: string,
): CustomerReview {
  const q = clamp(Math.round(quality), 0, 100);
  const author = REVIEW_AUTHORS[Math.abs(step) % REVIEW_AUTHORS.length];

  let stars = 3;
  let isComplaint = false;
  let comment = 'Llegaron bien, aunque podrían conservar mejor su aroma.';

  if (q < 40) {
    stars = 1;
    isComplaint = true;
    comment = 'Llegaron húmedos y maltratados. Necesitan secado y empaque urgente.';
  } else if (q < 60) {
    stars = 2;
    isComplaint = true;
    comment = 'Falta empaque adecuado; varias piezas llegaron golpeadas.';
  } else if (q < 75) {
    stars = 3;
    isComplaint = false;
    comment = 'Calidad aceptable para cocina diaria, buen envío.';
  } else if (q < 90) {
    stars = 4;
    isComplaint = false;
    comment = 'Excelente secado y presentación. ¡Volveremos a pedir!';
  } else {
    stars = 5;
    isComplaint = false;
    comment = 'Calidad gourmet impecable: aroma, textura y empaque de primera.';
  }

  return {
    id: `rev_${step}_${q}_${sourceLabel.replace(/\s+/g, '_')}`,
    author,
    stars,
    quality: q,
    comment,
    isComplaint,
    step,
    sourceLabel,
  };
}

export function applyReviewToReputation(
  currentRep: number,
  review: CustomerReview,
  effects: Pick<CombinedProgressionEffects, 'reputationGainBonus' | 'complaintDampening'>,
): number {
  let delta =
    (review.stars - currentRep) * 0.35 +
    (review.stars >= 4 ? effects.reputationGainBonus : 0);

  if (review.isComplaint) {
    delta -= 0.25 * (1 - effects.complaintDampening);
  }

  return round2(clamp(currentRep + delta, MIN_REPUTATION, MAX_REPUTATION));
}

export function getNodeLaundryCapacity(node: SimNode): number {
  if (node.kind !== 'laundry') return 0;
  return LAUNDRY_BASE_CAPACITY + node.capacityLevel * LAUNDRY_CAPACITY_STEP;
}

export function getNodeLaundryFee(node: SimNode): number {
  if (node.kind !== 'laundry') return 0;
  return round2(Math.max(MIN_LAUNDRY_FEE, LAUNDRY_BASE_FEE - node.qualityLevel * LAUNDRY_FEE_STEP));
}

// shortcut: lavado modela capacidad por nodo fachada conectada (BFS desde t) en vez de segundo flujo financiero, escalar si hay peajes bancarios por arista
export function getActiveLaundryNodes(state: GameState): SimNode[] {
  const discoveredById = new Map<NodeId, SimNode>();
  for (const n of state.nodes) {
    if (n.discovered) {
      discoveredById.set(n.id, n);
    }
  }

  const outgoing = new Map<NodeId, NodeId[]>();
  for (const edge of state.edges) {
    if (!discoveredById.has(edge.from) || !discoveredById.has(edge.to)) continue;
    if (getEffectiveEdgeCapacity(state, edge) <= 0) continue;
    let list = outgoing.get(edge.from);
    if (!list) {
      list = [];
      outgoing.set(edge.from, list);
    }
    list.push(edge.to);
  }

  const visited = new Set<NodeId>();
  const queue: NodeId[] = [];
  for (const n of discoveredById.values()) {
    if (n.kind === 'market') {
      visited.add(n.id);
      queue.push(n.id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of outgoing.get(u) ?? []) {
      if (!visited.has(v)) {
        visited.add(v);
        queue.push(v);
      }
    }
  }

  const active: SimNode[] = [];
  for (const id of visited) {
    const node = discoveredById.get(id);
    if (node && node.kind === 'laundry') {
      active.push(node);
    }
  }

  active.sort((a, b) => {
    const feeDiff = getNodeLaundryFee(a) - getNodeLaundryFee(b);
    return feeDiff !== 0 ? feeDiff : a.id.localeCompare(b.id);
  });

  return active;
}

export function canPayWithCryptoForWebNode(nodeId: string): boolean {
  const node = WEB_DAG_NODES.find((n) => n.id === nodeId);
  return Boolean(node && (node.branch === 'cripto_lavado' || node.branch === 'opsec_anon'));
}

export function getEffectiveEdgeCapacity(state: GameState, edge: SimEdge): number {
  if (edge.durability <= 0) {
    return 0;
  }
  const fromNode = getNodeById(state, edge.from);
  const cell = fromNode ? getCell(state.map, fromNode.col, fromNode.row) : undefined;
  const biomeCap =
    fromNode && cell ? getBiomeBonusForNode(cell.terrain, fromNode.kind).capacityBonus : 0;
  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const cap = edge.capacity + biomeCap + effects.flowCapacityBonus;
  if (edge.durability < 30) {
    return Math.max(1, Math.floor(cap * (edge.durability / 50)));
  }
  return cap;
}

export function evaluateNetwork(state: GameState): NetworkAnalysis {
  const activeNodes = state.nodes.filter((n) => n.discovered);
  const activeNodeIds = new Set(activeNodes.map((n) => n.id));
  const activeEdges = state.edges.filter(
    (e) => activeNodeIds.has(e.from) && activeNodeIds.has(e.to),
  );

  const playerGraph = new Graph();
  for (const node of activeNodes) {
    playerGraph.addNode({
      id: node.id,
      label: node.label,
      x: node.col,
      y: node.row,
    });
  }
  for (const edge of activeEdges) {
    playerGraph.addEdge({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      weight: edge.weight,
      capacity: getEffectiveEdgeCapacity(state, edge),
      kind: edge.kind,
    });
  }

  const sources = activeNodes.filter((n) => n.kind === 'source');
  const markets = activeNodes.filter((n) => n.kind === 'market');
  const hasSourceAndMarket = sources.length > 0 && markets.length > 0;

  // 1. Dijkstra: mejor ruta dirigida desde cualquier fuente (s) hacia cualquier mercado (t)
  let shortestPathDistance = Infinity;
  let shortestPathEdgeIds = new Set<EdgeId>();
  let shortestPathNodeIds: NodeId[] = [];

  if (hasSourceAndMarket) {
    for (const src of sources) {
      const dijkstra = runDijkstra(playerGraph, src.id);
      for (const mkt of markets) {
        const path = dijkstra.getPath(mkt.id);
        if (path.reachable && path.distance < shortestPathDistance) {
          shortestPathDistance = path.distance;
          shortestPathEdgeIds = new Set(path.edgeIds);
          shortestPathNodeIds = path.nodeIds;
        }
      }
    }
  }

  const connected = Number.isFinite(shortestPathDistance);

  // 2. Edmonds-Karp sobre red dirigida capacitada (con super-fuente y super-sumidero virtuales)
  let maxFlow = 0;
  const edgeFlows = new Map<EdgeId, number>();
  const saturatedEdgeIds = new Set<EdgeId>();
  const minCutS = new Set<NodeId>();
  const minCutT = new Set<NodeId>();
  const minCutEdgeIds = new Set<EdgeId>();

  if (hasSourceAndMarket) {
    const flowGraph = playerGraph.clone();
    const SUPER_SOURCE = '__super_source__';
    const SUPER_SINK = '__super_sink__';
    flowGraph.addNode({ id: SUPER_SOURCE });
    flowGraph.addNode({ id: SUPER_SINK });

    const INF_CAP = 1_000_000;
    for (const src of sources) {
      flowGraph.addEdge({
        id: `__ss_${src.id}`,
        from: SUPER_SOURCE,
        to: src.id,
        weight: 1,
        capacity: INF_CAP,
      });
    }
    for (const mkt of markets) {
      flowGraph.addEdge({
        id: `__st_${mkt.id}`,
        from: mkt.id,
        to: SUPER_SINK,
        weight: 1,
        capacity: INF_CAP,
      });
    }

    const ek = runEdmondsKarp(flowGraph, SUPER_SOURCE, SUPER_SINK);
    maxFlow = ek.maxFlow;

    for (const edge of activeEdges) {
      edgeFlows.set(edge.id, ek.edgeFlows.get(edge.id) ?? 0);
      if (ek.saturatedEdgeIds.has(edge.id)) {
        saturatedEdgeIds.add(edge.id);
      }
      if (ek.minCutEdgeIds.has(edge.id)) {
        minCutEdgeIds.add(edge.id);
      }
    }

    for (const node of activeNodes) {
      if (ek.minCutS.has(node.id)) {
        minCutS.add(node.id);
      } else {
        minCutT.add(node.id);
      }
    }
  } else {
    for (const edge of state.edges) {
      edgeFlows.set(edge.id, 0);
    }
  }

  // 3. Kruskal MST sobre proyección no dirigida para evaluar eficiencia de infraestructura
  const builtMst = runKruskalMST(playerGraph);
  const totalBuiltWeight = activeEdges.reduce((acc, e) => acc + e.weight, 0);

  let theoreticalMstWeight = 0;
  if (activeNodes.length >= 2) {
    const completeGraph = new Graph();
    for (const node of activeNodes) {
      completeGraph.addNode({ id: node.id });
    }
    for (let i = 0; i < activeNodes.length; i++) {
      for (let j = i + 1; j < activeNodes.length; j++) {
        const a = activeNodes[i];
        const b = activeNodes[j];
        const m = computeEdgeMetrics(
          state.map,
          { col: a.col, row: a.row },
          { col: b.col, row: b.row },
          'trail',
        );
        completeGraph.addEdge({
          id: `mst_${a.id}_${b.id}`,
          from: a.id,
          to: b.id,
          weight: m.weight,
          capacity: 1,
        });
      }
    }
    theoreticalMstWeight = runKruskalMST(completeGraph).totalWeight;
  }

  let infraEfficiencyPct: number | null = null;
  if (activeNodes.length >= 2 && builtMst.isSpanning && totalBuiltWeight > 0) {
    infraEfficiencyPct = Math.min(
      100,
      Math.round((theoreticalMstWeight / totalBuiltWeight) * 100),
    );
  }

  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const productQuality = connected ? computeNetworkQuality(state, edgeFlows) : 0;
  const qualityMultiplier = getQualityPriceMultiplier(productQuality);
  const varietyPriceMultiplier = connected
    ? computeNetworkPriceMultiplier(state, edgeFlows)
    : 1;
  const rawSalePrice =
    (BASE_SALE_PRICE + effects.priceBonus + (state.reputation - 3.0) * 0.8) *
    qualityMultiplier *
    varietyPriceMultiplier *
    (1 + effects.zoneValueBonusPct);
  const effectiveSalePrice = connected ? round1(rawSalePrice) : 0;

  const baseShippingPenalty = connected
    ? Math.min(MAX_SHIPPING_PENALTY, shortestPathDistance * SHIPPING_COST_PER_WEIGHT)
    : 0;
  const shippingPenalty = baseShippingPenalty * (1 - effects.shippingDiscountPct);
  const kruskalBonusActive =
    state.milestoneIndex >= 1 &&
    connected &&
    infraEfficiencyPct !== null &&
    infraEfficiencyPct >= KRUSKAL_EFFICIENCY_THRESHOLD;
  const rawMargin = connected
    ? Math.max(MIN_MARGIN_PER_UNIT, round1(effectiveSalePrice - shippingPenalty))
    : 0;
  const marginPerUnit =
    connected && kruskalBonusActive
      ? round1(rawMargin * KRUSKAL_MARGIN_BONUS_MULTIPLIER)
      : rawMargin;

  if (connected && state.tutorialStep === 'connect_network') {
    state.tutorialStep = 'completed';
  }

  return {
    hasSourceAndMarket,
    connected,
    shortestPathDistance,
    shortestPathEdgeIds,
    shortestPathNodeIds,
    maxFlow,
    edgeFlows,
    saturatedEdgeIds,
    minCutS,
    minCutT,
    minCutEdgeIds,
    builtMstWeight: builtMst.totalWeight,
    totalBuiltWeight,
    theoreticalMstWeight,
    infraEfficiencyPct,
    kruskalBonusActive,
    marginPerUnit,
    productQuality,
    effectiveSalePrice,
  };
}

export function placeNode(
  state: GameState,
  kind: NodeKind,
  col: number,
  row: number,
): ActionValidation {
  const check = canPlaceNode(state, kind, col, row);
  if (!check.ok) {
    state.statusMessage = check.reason ?? 'No se pudo colocar el nodo.';
    return check;
  }

  const spec = NODE_SPECS[kind];
  const id = `n${state.nextNodeSeq++}`;
  const sameCount = state.nodes.filter((n) => n.kind === kind).length + 1;
  const label =
    kind === 'source'
      ? `s${sameCount}`
      : kind === 'market'
        ? `t${sameCount}`
        : `${spec.shortLabel}${sameCount}`;

  state.nodes.push({
    id,
    kind,
    col,
    row,
    label,
    qualityLevel: 0,
    capacityLevel: 0,
    environmentKind: kind,
    discovered: true,
  });
  state.budget -= spec.cost;
  state.analysis = evaluateNetwork(state);
  if (kind === 'market') {
    return { ok: false, reason: 'La mercancía sale únicamente por Pueblo Capicúa.' };
  }
  const cell = getCell(state.map, col, row);
  if (kind === 'laundry') {
    state.statusMessage = `${spec.name} (${label}) abierta (-$${spec.cost}) · Conéctala desde Pueblo Capicúa (t) para lavar ₿${LAUNDRY_BASE_CAPACITY}/ciclo (${Math.round(LAUNDRY_BASE_FEE * 100)}% comisión).`;
  } else if (kind === 'source' && cell) {
    const mushroom = getMushroomSpecForTerrain(cell.terrain);
    state.statusMessage = `${spec.name} (${label}) construido (-$${spec.cost}) · Hongo ${mushroom.name} (${mushroom.baseQuality}% cal., peso ×${mushroom.transportWeightFactor})`;
  } else {
    const biome = cell ? getBiomeBonusForNode(cell.terrain, kind) : null;
    state.statusMessage = biome?.label
      ? `${spec.name} (${label}) construido (-$${spec.cost}) · ${biome.label}`
      : `${spec.name} (${label}) construido (-$${spec.cost}).`;
  }
  return { ok: true };
}

export function placeEdge(
  state: GameState,
  fromId: NodeId,
  toId: NodeId,
  kind: EdgeKind = 'trail',
): EdgeValidation {
  const check = canPlaceEdge(state, fromId, toId, kind);
  if (!check.ok) {
    state.statusMessage = check.reason ?? 'No se pudo trazar el sendero.';
    return check;
  }

  const spec = EDGE_SPECS[kind];
  const fromNode = getNodeById(state, fromId)!;
  const capacity = spec.capacity + fromNode.capacityLevel * NODE_CAPACITY_STEP;

  const id = `e${state.nextEdgeSeq++}`;
  const weight = check.weight!;
  const cost = check.cost!;

  const edge: SimEdge = {
    id,
    from: fromId,
    to: toId,
    kind,
    weight,
    capacity,
    cost,
    durability: 100,
    maxDurability: 100,
    crossedBiomes: check.crossedBiomes ?? [],
    biomeCrossings: check.biomeCrossings ?? 0,
    toll: check.toll ?? 0,
  };

  state.edges.push(edge);
  state.budget -= cost;
  state.analysis = evaluateNetwork(state);

  const fromLabel = fromNode.label ?? fromId;
  const toNode = getNodeById(state, toId);
  const toLabel = toNode?.label ?? toId;
  const newFlow = state.analysis.edgeFlows.get(edge.id) ?? 0;
  if (toNode?.kind === 'laundry' || fromNode.kind === 'laundry') {
    state.statusMessage = `Canal financiero ${fromLabel} -> ${toLabel} activo (-$${cost}).`;
  } else if (state.analysis.connected && newFlow === 0) {
    state.statusMessage = `Ruta ${fromLabel} -> ${toLabel} conectada, pero con 0 flujo: amplía o duplica la salida aguas abajo.`;
  } else {
    state.statusMessage = `Sendero ${fromLabel} -> ${toLabel} (w=${weight}, cap=${getEffectiveEdgeCapacity(state, edge)}, -$${cost}).`;
  }
  return check;
}

export function deleteNode(state: GameState, nodeId: NodeId): boolean {
  const idx = state.nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return false;

  const node = state.nodes[idx];
  if (node.fixed) {
    state.statusMessage = `No puedes eliminar ${node.label}: es una instalación fija y no se puede borrar.`;
    return false;
  }
  const incidentEdges = state.edges.filter((e) => e.from === nodeId || e.to === nodeId);
  let refund = Math.round(NODE_SPECS[node.kind].cost * REFUND_RATIO);
  for (const edge of incidentEdges) {
    refund += Math.round(edge.cost * REFUND_RATIO);
  }

  state.nodes.splice(idx, 1);
  state.edges = state.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
  if (state.selectedEdgeStartNodeId === nodeId) {
    state.selectedEdgeStartNodeId = null;
  }
  if (state.selectedNodeId === nodeId) {
    state.selectedNodeId = null;
  }
  if (state.currentNodeId === nodeId) {
    state.currentNodeId = TOWN_NODE_ID;
  }
  if (state.interior?.nodeId === nodeId) {
    state.interior = null;
    if (state.viewMode === 'interior') {
      state.viewMode = 'network';
    }
  }
  state.budget += refund;
  state.analysis = evaluateNetwork(state);
  state.statusMessage = `${node.label} demolido (+${refund} reembolso).`;
  return true;
}

export function deleteEdge(state: GameState, edgeId: EdgeId): boolean {
  const idx = state.edges.findIndex((e) => e.id === edgeId);
  if (idx === -1) return false;

  const edge = state.edges[idx];
  const refund = Math.round(edge.cost * REFUND_RATIO);
  state.edges.splice(idx, 1);
  state.budget += refund;
  state.analysis = evaluateNetwork(state);
  state.statusMessage = `Sendero eliminado (+${refund} reembolso).`;
  return true;
}

function pushLaunchNews(state: GameState): void {
  pushNews(
    state,
    'launch',
    'Nace MyShrooms.net',
    'Una misteriosa tienda en línea empezó a vender hongos Caquita. Nadie sabe desde dónde opera; la policía ya abrió un expediente.',
  );
}

function pushPoliceNews(state: GameState): void {
  pushNews(
    state,
    'police_alert',
    '¡La policía va tras la pista!',
    'El Oficial Vargas relaciona los paquetes de los buzones con los hongos. Rota envíos y baja el ritmo.',
  );
}

/** Noticia la primera vez que la red vende una variedad nueva (Caquita la cubre el lanzamiento). */
function pushVarietyNews(state: GameState): void {
  for (const def of ZONE_PRODUCER_DEFS) {
    if (def.variety === 'caquita') continue;
    const flowing = state.edges.some(
      (e) => e.from === def.id && (state.analysis.edgeFlows.get(e.id) ?? 0) > 0,
    );
    if (!flowing) continue;
    const spec = MUSHROOM_SPECS[def.variety];
    pushNews(
      state,
      `variety_${def.variety}`,
      `Nuevo producto: hongos ${spec.name}`,
      `El imperio ya vende hongos ${spec.name} traídos de ${def.label}.`,
    );
  }
}

export function discoverPollitoFarm(state: GameState): ActionValidation {
  const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
  if (!pollitoNode) {
    return { ok: false, reason: 'Nodo Finca de Polla Joven no encontrado.' };
  }

  pollitoNode.discovered = true;
  if (!state.unlockedLogisticsNodes.includes('prov_pollito')) {
    state.unlockedLogisticsNodes.push('prov_pollito');
  }
  if (state.tutorialStep === 'talk_carlitos' || state.tutorialStep === 'discover_pollito') {
    state.tutorialStep = 'visit_pollito';
  }
  state.analysis = evaluateNetwork(state);
  state.statusMessage =
    '¡Finca de Polla Joven descubierta! Pulsa [M] para verla en el Mapa de Red y entrar a su nodo.';
  return { ok: true };
}

export function unlockWebUpgrade(state: GameState, nodeId: string): ActionValidation {
  const allowCrypto = canPayWithCryptoForWebNode(nodeId);
  const availableFunds = allowCrypto ? state.budget + state.hotCrypto : state.budget;
  const check = canUnlockWebNode(state.unlockedWebNodes, nodeId, availableFunds);
  if (!check.ok) {
    state.statusMessage = check.reason ?? 'No se pudo desbloquear la mejora web.';
    return { ok: false, reason: check.reason };
  }

  const node = WEB_DAG_NODES.find((n) => n.id === nodeId);
  if (!node) {
    return { ok: false, reason: 'Mejora no encontrada.' };
  }

  let cryptoSpent = 0;
  if (allowCrypto && state.hotCrypto > 0) {
    cryptoSpent = Math.min(state.hotCrypto, node.cost);
    state.hotCrypto -= cryptoSpent;
  }
  const cashSpent = node.cost - cryptoSpent;
  state.budget -= cashSpent;
  state.unlockedWebNodes.push(nodeId);

  if (nodeId === CRYPTO_DAG_GATEWAY_NODE_ID) {
    state.cryptoEnabled = true;
    pushNews(
      state,
      'crypto_gateway',
      'Pagos en cripto activados',
      'MyShrooms.net ya cobra 70% de sus ventas de red en cripto caliente (₿). Conecta Fachadas desde Pueblo Capicúa para bancarizarlo.',
    );
  }

  state.analysis = evaluateNetwork(state);
  const costLabel =
    cryptoSpent > 0 && cashSpent > 0
      ? `-₿${cryptoSpent} y -$${cashSpent}`
      : cryptoSpent > 0
        ? `-₿${cryptoSpent}`
        : `-$${cashSpent}`;
  state.statusMessage =
    nodeId === CRYPTO_DAG_GATEWAY_NODE_ID
      ? `¡${node.label} activado (${costLabel})! Las ventas de red ahora cobran ${Math.round(CRYPTO_REVENUE_SHARE * 100)}% en Cripto caliente (₿).`
      : `Mejora web "${node.label}" desbloqueada (${costLabel}).`;
  return { ok: true };
}

export function unlockLogisticsUpgrade(state: GameState, nodeId: string): boolean {
  const check = canUnlockLogisticsNode(
    state.unlockedLogisticsNodes,
    nodeId,
    state.budget,
    state.milestoneIndex,
  );
  if (!check.ok) {
    state.statusMessage = check.reason ?? 'No se pudo desbloquear la mejora logística.';
    return false;
  }

  const node = LOGISTICS_DAG_NODES.find((n) => n.id === nodeId);
  if (!node) {
    state.statusMessage = 'Mejora logística no encontrada.';
    return false;
  }

  state.budget -= node.cost;
  state.unlockedLogisticsNodes.push(nodeId);

  const newlyDiscovered: string[] = [];
  if (nodeId === 'prov_pollito') {
    const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
    if (pollitoNode && !pollitoNode.discovered) {
      pollitoNode.discovered = true;
      newlyDiscovered.push(pollitoNode.label);
      if (state.tutorialStep === 'talk_carlitos' || state.tutorialStep === 'discover_pollito') {
        state.tutorialStep = 'visit_pollito';
      }
    }
  }

  if (node.revealsProducerId) {
    const producer = getNodeById(state, node.revealsProducerId);
    if (producer && !producer.discovered) {
      producer.discovered = true;
      newlyDiscovered.push(producer.label);
    }
  }

  state.analysis = evaluateNetwork(state);
  state.statusMessage =
    newlyDiscovered.length > 0
      ? `Logística "${node.label}" desbloqueada (-$${node.cost}). Proveedor nuevo en el mapa: ${newlyDiscovered.join(', ')}.`
      : `Logística "${node.label}" desbloqueada (-$${node.cost}).`;
  return true;
}

export function upgradeNodeInInterior(
  state: GameState,
  nodeId: NodeId,
  upgradeType: 'quality' | 'capacity',
): ActionValidation {
  const node = getNodeById(state, nodeId);
  if (!node) {
    const reason = 'Instalación no encontrada.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  if (upgradeType === 'capacity' && node.kind === 'market') {
    const reason = 'El Mercado (t) es sumidero y no tiene salidas para mejorar capacidad.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const currentLevel = upgradeType === 'quality' ? node.qualityLevel : node.capacityLevel;
  if (currentLevel >= MAX_NODE_UPGRADE_LEVEL) {
    const reason = `${node.label} ya está en el nivel máximo (${MAX_NODE_UPGRADE_LEVEL}).`;
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const baseCost =
    upgradeType === 'quality' ? NODE_QUALITY_UPGRADE_BASE_COST : NODE_CAPACITY_UPGRADE_BASE_COST;
  const cost = baseCost * (currentLevel + 1);

  if (state.budget < cost) {
    const reason = `Presupuesto insuficiente (requiere $${cost}).`;
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  state.budget -= cost;
  if (node.kind === 'laundry') {
    if (upgradeType === 'quality') {
      node.qualityLevel += 1;
      state.statusMessage = `Comisión de ${node.label} reducida a ${Math.round(getNodeLaundryFee(node) * 100)}% (Nv.${node.qualityLevel}, -$${cost}).`;
    } else {
      node.capacityLevel += 1;
      state.statusMessage = `Tope de lavado de ${node.label} ampliado a ₿${getNodeLaundryCapacity(node)}/ciclo (Nv.${node.capacityLevel}, -$${cost}).`;
    }
  } else if (upgradeType === 'quality') {
    node.qualityLevel += 1;
    state.statusMessage = `Calidad de ${node.label} mejorada a Nv.${node.qualityLevel} (-$${cost}).`;
  } else {
    node.capacityLevel += 1;
    for (const edge of state.edges) {
      if (edge.from === nodeId) {
        edge.capacity += NODE_CAPACITY_STEP;
      }
    }
    state.statusMessage = `Capacidad de salida de ${node.label} mejorada a Nv.${node.capacityLevel} (-$${cost}).`;
  }

  state.analysis = evaluateNetwork(state);
  return { ok: true };
}

export function upgradeNodeDirect(
  state: GameState,
  nodeId: NodeId,
  stat: 'quality' | 'capacity',
): boolean {
  return upgradeNodeInInterior(state, nodeId, stat).ok;
}

export function getNextEdgeUpgradeKind(kind: EdgeKind): EdgeKind | null {
  if (kind === 'trail') return 'road';
  if (kind === 'road') return 'drone';
  return null;
}

export function getEdgeUpgradeCost(
  state: GameState,
  edge: SimEdge,
  nextKind: EdgeKind,
): number {
  const fromNode = getNodeById(state, edge.from);
  const toNode = getNodeById(state, edge.to);
  if (!fromNode || !toNode) {
    return EDGE_SPECS[nextKind].minCost;
  }
  const originTerrain =
    fromNode.kind === 'source'
      ? getCell(state.map, fromNode.col, fromNode.row)?.terrain
      : undefined;
  const nextMetrics = computeEdgeMetrics(
    state.map,
    { col: fromNode.col, row: fromNode.row },
    { col: toNode.col, row: toNode.row },
    nextKind,
    originTerrain,
  );
  return Math.max(15, nextMetrics.buildCost - edge.cost);
}

export function getEdgeRepairCost(state: GameState, edge: SimEdge): number {
  const missing = Math.max(0, edge.maxDurability - edge.durability);
  if (missing <= 0) return 0;

  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const rawCost = Math.max(5, missing * 0.6);
  return Math.max(1, Math.round(rawCost * (1 - effects.repairDiscountPct)));
}

export function upgradeEdge(
  state: GameState,
  edgeId: EdgeId,
  nextKind: EdgeKind,
): boolean {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge) {
    state.statusMessage = 'Ruta no encontrada.';
    return false;
  }

  if (
    edge.kind === nextKind ||
    nextKind === 'trail' ||
    edge.kind === 'drone' ||
    (edge.kind === 'road' && nextKind !== 'drone')
  ) {
    state.statusMessage = 'Esa ruta ya está en ese nivel o no puede degradarse.';
    return false;
  }

  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  if (nextKind === 'road' && !effects.unlockRoad) {
    state.statusMessage =
      'Desbloquea "Carreteras Asfaltadas" en el Árbol de Logística [L] para mejorar a Carretera.';
    return false;
  }
  if (nextKind === 'bridge' && !effects.unlockBridge) {
    state.statusMessage =
      'Desbloquea "Ingeniería de Puentes" en el Árbol de Logística [L] para mejorar a Puente.';
    return false;
  }
  if (nextKind === 'drone' && !effects.unlockDrone) {
    state.statusMessage =
      'Desbloquea "Corredores Aéreos" en el Árbol de Logística [L] para mejorar a Dron.';
    return false;
  }

  const fromNode = getNodeById(state, edge.from);
  const toNode = getNodeById(state, edge.to);
  if (!fromNode || !toNode) {
    state.statusMessage = 'Nodos de la ruta no encontrados.';
    return false;
  }

  const cost = getEdgeUpgradeCost(state, edge, nextKind);
  if (state.budget < cost) {
    state.statusMessage = `Presupuesto insuficiente para mejorar ruta (requiere $${cost}).`;
    return false;
  }

  const originTerrain =
    fromNode.kind === 'source'
      ? getCell(state.map, fromNode.col, fromNode.row)?.terrain
      : undefined;
  const nextMetrics = computeEdgeMetrics(
    state.map,
    { col: fromNode.col, row: fromNode.row },
    { col: toNode.col, row: toNode.row },
    nextKind,
    originTerrain,
  );

  state.budget -= cost;
  edge.kind = nextKind;
  edge.weight = nextMetrics.weight;
  edge.capacity = EDGE_SPECS[nextKind].capacity + fromNode.capacityLevel * NODE_CAPACITY_STEP;
  edge.cost = nextMetrics.buildCost;
  edge.crossedBiomes = nextMetrics.crossedBiomes;
  edge.biomeCrossings = nextMetrics.biomeCrossings;
  edge.toll = nextMetrics.toll;
  edge.durability = edge.maxDurability;

  state.analysis = evaluateNetwork(state);
  state.statusMessage = `Ruta mejorada a ${EDGE_SPECS[nextKind].name} (cap=${getEffectiveEdgeCapacity(state, edge)}, -$${cost}).`;
  return true;
}

export function repairEdge(state: GameState, edgeId: EdgeId): boolean {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge) {
    state.statusMessage = 'Ruta no encontrada.';
    return false;
  }

  if (edge.durability >= edge.maxDurability) {
    state.statusMessage = 'La ruta ya está en perfecto estado (100%).';
    return false;
  }

  const cost = getEdgeRepairCost(state, edge);
  if (state.budget < cost) {
    state.statusMessage = `Presupuesto insuficiente para reparar ruta (requiere $${cost}).`;
    return false;
  }

  state.budget -= cost;
  edge.durability = edge.maxDurability;
  state.analysis = evaluateNetwork(state);
  state.statusMessage = `Ruta reparada al 100% (-$${cost}).`;
  return true;
}

export function buildNpcDialogue(
  state: GameState,
  npcId: string,
): NpcDialogueState {
  if (npcId === 'pollito') {
    const hasRaw = state.town.rawMushrooms > 0;
    return {
      npcId: 'pollito',
      speaker: 'Polla Joven',
      subtitle: 'Proveedor · Finca rural',
      spriteId: 'char_pollito',
      text: hasRaw
        ? `Ya llevas ${state.town.rawMushrooms} hongos en la mochila. Llévaselos a Carlitos antes que cojan olor a establo.`
        : 'Tengo hongos frescos recién cosechados bajo la polisombra junto al corral. Son baratísimos, aunque no pidas milagros de calidad.',
      options: hasRaw
        ? [{ id: 'close', label: 'Seguir camino', action: 'close' }]
        : [
            { id: 'collect', label: 'Recoger 4 hongos (30% cal)', action: 'collect_pollito' },
            { id: 'close', label: 'Luego paso', action: 'close' },
          ],
    };
  }

  if (npcId === 'carlitos') {
    const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
    const pollitoDiscovered = pollitoNode?.discovered ?? false;
    const hasRaw = state.town.rawMushrooms > 0;
    const options: NpcDialogueState['options'] = [];

    if (!pollitoDiscovered) {
      options.push({
        id: 'discover_pollito',
        label: 'Conseguir contacto de Polla Joven (Revelar Finca)',
        action: 'discover_pollito',
      });
    }
    if (hasRaw) {
      options.push({
        id: 'register',
        label: `Subir ${state.town.rawMushrooms} hongos a la web`,
        action: 'register_carlitos',
      });
    }
    options.push({ id: 'open_pc', label: 'Abrir PC (Árbol de Progresión)', action: 'open_pc' });
    options.push({ id: 'close', label: 'Hablar luego', action: 'close' });

    return {
      npcId: 'carlitos',
      speaker: 'Carlitos',
      subtitle: 'Dev peruano · Pijama Pony',
      spriteId: 'char_carlitos',
      text: !pollitoDiscovered
        ? 'Brothers, la tienda ya está montada, pero nos falta un proveedor barato. Conozco una finca en el bosque oeste con hongos Caquita: la de Polla Joven. También hay variedades Enigma, Picantes, Brillosos y Alpinos en otros biomas.'
        : hasRaw
          ? 'Qué buen lote trajiste, brothers. Sube esos pedidos a la tienda y repártelos por distintos buzones de Pueblo Capicúa para no levantar sospecha.'
          : 'Ya tienes marcada la Finca de Polla Joven en el Mapa [M], brothers. Conecta Proveedores (Caquita, Enigma, Picantes, Brillosos o Alpinos) -> Secadero -> Empaque -> Pueblo Capicúa.',
      options,
    };
  }

  const ambient = TOWN_AMBIENT_NPCS.find((npc) => npc.id === npcId);
  if (ambient) {
    let text: string;
    if (ambient.id === 'sofia' && state.town.restaurantInaugurated) {
      text =
        '¡Por fin abrió el Restaurante Gourmet! El menú merece 5 estrellas y columna en el periódico.';
    } else if (ambient.id === 'don_fabio' && state.reputation >= 3.5) {
      text = `Todo el pueblo habla de tu marca (${state.reputation.toFixed(1)}★). Hasta el alcalde preguntó qué es lo que vendes.`;
    } else if (ambient.id === 'dona_marta' && state.town.suspicion >= 60) {
      text =
        '¡Ojo mijo! El Oficial Vargas anda mirando hasta debajo de los buzones. Baja el ritmo o rota de esquina.';
    } else {
      const idx = (state.cycleCount + state.town.manualDispatches) % ambient.ambientLines.length;
      text = ambient.ambientLines[idx] ?? '¡Quiubo pues! Lindo día en Pueblo Capicúa.';
    }

    return {
      npcId: ambient.id,
      speaker: ambient.name,
      subtitle: ambient.role,
      spriteId: ambient.spriteId,
      text,
      options: [{ id: 'close', label: 'Cerrar', action: 'close' }],
    };
  }

  const susp = state.town.suspicion;
  const highHouseHeat = state.town.houseHeat >= 50;
  const anyAlert = state.town.officers.some((o) => o.alertState === 'alert');
  const knowsAboutMushrooms = state.news.length > 0;
  const text = !knowsAboutMushrooms
    ? 'Oficial Vargas: "Todo tranquilo por el pueblo. Aquí nunca pasa nada."'
    : anyAlert || susp >= 75
      ? 'Oficial Vargas: "Tenemos reportes de entregas clandestinas de hongos. Un paso en falso y decomisamos el lote."'
      : highHouseHeat
        ? 'Oficial Vargas: "Mucho entra y sale por esa casa del Barrio Norte últimamente. Andamos haciendo ronda por la cuadra."'
        : susp >= 35
          ? 'Oficial Vargas: "Andan usando demasiado el mismo buzón últimamente. Estamos vigilando las esquinas."'
          : 'Oficial Vargas: "Salió en las noticias eso de los hongos por internet. Si ves paquetes raros en los buzones, avísame."';

  return {
    npcId: 'police',
    speaker: 'Oficial Vargas',
    subtitle: `Sospecha actual: ${susp}%`,
    spriteId: 'npc_police',
    text,
    options: [{ id: 'close', label: 'Todo bien, oficial', action: 'close' }],
  };
}

export function collectFromPollito(state: GameState): ActionValidation {
  state.town.rawMushrooms += MANUAL_POLLITO_BATCH_QTY;
  state.town.rawQuality = POLLITO_BASE_QUALITY;
  state.statusMessage = `+${MANUAL_POLLITO_BATCH_QTY} hongos de Polla Joven (${POLLITO_BASE_QUALITY}% cal). Llévalos a Carlitos.`;
  return { ok: true };
}

export function registerOrderWithCarlitos(state: GameState): ActionValidation {
  if (state.town.rawMushrooms <= 0) {
    const reason = 'Sin hongos frescos. Ve con Polla Joven.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const added = state.town.rawMushrooms;
  state.town.registeredOrders += added;
  state.town.registeredQuality = state.town.rawQuality || POLLITO_BASE_QUALITY;
  state.town.rawMushrooms = 0;
  state.town.rawQuality = 0;
  state.statusMessage = `Carlitos: "Listo, brothers: ya hay ${state.town.registeredOrders} paquetes en la tienda (${state.town.registeredQuality}%)." Úsalos en algún buzón.`;
  return { ok: true };
}

export function dispatchFromMailbox(
  state: GameState,
  mailboxId?: string,
): ActionValidation {
  if (state.town.registeredOrders <= 0) {
    const reason = 'Sin paquetes registrados. Pasa donde Carlitos.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const mb = mailboxId
    ? state.town.mailboxes.find((m) => m.id === mailboxId)
    : state.town.mailboxes.find((m) => m.lockedCycles === 0) ?? state.town.mailboxes[0];

  if (!mb) {
    const reason = 'Buzón no encontrado.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  if (mb.lockedCycles > 0) {
    const reason = `${mb.name} vigilado (${mb.lockedCycles} ciclos). Usa otro buzón.`;
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const wasRepeated = state.town.lastMailboxId === mb.id;
  if (mb.heat >= 50 || wasRepeated) {
    const rawGain = wasRepeated ? 30 : 20;
    const reducedGain = Math.max(4, Math.round(rawGain * (1 - effects.suspicionReduction)));
    state.town.suspicion = clamp(state.town.suspicion + reducedGain, 0, 100);
  } else {
    state.town.suspicion = clamp(state.town.suspicion - 8, 0, 100);
  }

  mb.heat = clamp(
    mb.heat + MAILBOX_HEAT_PER_USE + (wasRepeated ? MAILBOX_REPEAT_PENALTY : 0),
    0,
    100,
  );
  if (mb.heat >= MAILBOX_LOCK_THRESHOLD) {
    mb.lockedCycles = MAILBOX_LOCK_CYCLES;
  }

  for (const other of state.town.mailboxes) {
    if (other.id !== mb.id) {
      other.heat = clamp(other.heat - MAILBOX_OTHER_COOLDOWN_ON_ROTATE, 0, 100);
    }
  }
  state.town.lastMailboxId = mb.id;
  // shortcut: la revisión del camión solo suma sospecha fija; si se quiere, que dependa de la hora del camión.
  if (state.news.some((n) => n.id === 'truck_inspection')) {
    state.town.suspicion = clamp(state.town.suspicion + 3, 0, 100);
  }

  if (state.town.suspicion >= 100) {
    const fine = Math.min(state.budget, SUSPICION_FINE_AMOUNT);
    state.budget -= fine;
    state.town.registeredOrders = 0;
    state.town.registeredQuality = 0;
    state.town.suspicion = 45;
    state.activeDialogue = {
      npcId: 'police',
      speaker: 'Oficial Vargas',
      subtitle: 'Decomiso en buzón',
      spriteId: 'npc_police',
      text: `¡Decomisamos ese paquete en ${mb.name}! Si repites tanto el mismo buzón nos das papaya. Multa: -$${fine}.`,
      options: [{ id: 'close', label: 'Entendido', action: 'close' }],
    };
    pushPoliceNews(state);
    const reason = `Decomiso en ${mb.name} (-$${fine}). Rota entre buzones.`;
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const qty = state.town.registeredOrders;
  const baseQuality = state.town.registeredQuality || POLLITO_BASE_QUALITY;
  const effectiveQuality = clamp(Math.round(baseQuality + effects.qualityRetentionBonus), 0, 100);
  const multiplier = getQualityPriceMultiplier(effectiveQuality);
  const batchFactor = qty / MANUAL_POLLITO_BATCH_QTY;
  const manualBonus = Math.max(2, Math.round(qty));
  const payout = Math.max(
    1,
    Math.round((MANUAL_POST_BASE_REWARD + effects.priceBonus * 2) * multiplier * batchFactor) +
      manualBonus,
  );

  state.budget += payout;
  state.totalRevenue += payout;
  state.totalDelivered += qty;
  state.town.manualDispatches += 1;
  state.town.registeredOrders = 0;
  state.town.registeredQuality = 0;
  pushLaunchNews(state);

  const review = evaluateQualityReview(
    effectiveQuality,
    state.cycleCount + state.town.manualDispatches,
    mb.name,
  );
  const nextRep = applyReviewToReputation(state.reputation, review, effects);
  state.reputation = review.isComplaint
    ? nextRep
    : round2(clamp(nextRep + 0.04, MIN_REPUTATION, MAX_REPUTATION));
  state.reviews = [review, ...state.reviews].slice(0, 12);
  updateCharacterMoodRush(state, false);
  state.analysis = evaluateNetwork(state);

  state.statusMessage = `${mb.name}: +$${payout} (${review.stars}★, ${effectiveQuality}% cal). Sospecha ${state.town.suspicion}%.`;
  return { ok: true };
}

export function dispatchAtPostOffice(state: GameState): ActionValidation {
  return dispatchFromMailbox(state);
}

/**
 * Registra una visita a Tu Casa y aumenta el calor residencial por tráfico repetido o carga.
 */
export function registerHouseVisit(state: GameState): void {
  const hasCargo = state.town.rawMushrooms > 0 || state.town.registeredOrders > 0;
  const isFirstVisit = state.town.houseVisitStreak === 0;
  const withinWindow = !isFirstVisit && state.cycleCount - state.town.houseLastVisitCycle <= 3;

  state.town.houseVisitStreak = withinWindow ? state.town.houseVisitStreak + 1 : 1;
  state.town.houseLastVisitCycle = state.cycleCount;

  let heatGain = 0;
  if (hasCargo) {
    heatGain += 12;
  }
  if (state.town.houseVisitStreak >= 2) {
    heatGain += 8 * Math.min(3, state.town.houseVisitStreak - 1);
  }
  if (heatGain === 0) {
    heatGain = 3;
  }

  state.town.houseHeat = clamp(state.town.houseHeat + heatGain, 0, 100);
  if (state.town.houseHeat >= 35) {
    const effects = computeCombinedProgressionEffects(
      state.unlockedWebNodes,
      state.unlockedLogisticsNodes,
    );
    const rawSusp = Math.round((state.town.houseHeat - 25) * 0.25);
    const suspGain = Math.max(2, Math.round(rawSusp * (1 - effects.suspicionReduction)));
    state.town.suspicion = clamp(state.town.suspicion + suspGain, 0, 100);
  }
}

/**
 * Opera pedidos desde el escritorio de Tu Casa: empacar para la web o venta directa rápida.
 */
export function sellOrPackFromHouse(
  state: GameState,
  mode: 'pack_publish' | 'direct_sale',
): boolean {
  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );

  if (mode === 'pack_publish') {
    if (state.town.rawMushrooms <= 0) {
      state.statusMessage = 'No llevas hongos frescos para empacar desde casa.';
      return false;
    }
    const added = state.town.rawMushrooms;
    const addedQuality = state.town.rawQuality || POLLITO_BASE_QUALITY;
    if (state.town.registeredOrders > 0) {
      const prevQuality = state.town.registeredQuality || POLLITO_BASE_QUALITY;
      state.town.registeredQuality = Math.round(
        (prevQuality * state.town.registeredOrders + addedQuality * added) /
          (state.town.registeredOrders + added),
      );
    } else {
      state.town.registeredQuality = addedQuality;
    }
    state.town.registeredOrders += added;
    state.town.rawMushrooms = 0;
    state.town.rawQuality = 0;
    state.town.houseHeat = clamp(state.town.houseHeat + 6, 0, 100);
    state.statusMessage = `Empacaste y publicaste ${added} pedidos desde casa (${state.town.registeredQuality}% cal). Calor casa: ${state.town.houseHeat}%.`;
    return true;
  }

  const rawQty = state.town.rawMushrooms;
  const regQty = state.town.registeredOrders;
  const totalQty = rawQty + regQty;
  if (totalQty <= 0) {
    state.statusMessage = 'No tienes hongos ni pedidos para vender desde casa.';
    return false;
  }

  const weightedQuality =
    ((rawQty * (state.town.rawQuality || POLLITO_BASE_QUALITY)) +
      (regQty * (state.town.registeredQuality || POLLITO_BASE_QUALITY))) /
    totalQty;
  const effectiveQuality = clamp(Math.round(weightedQuality + effects.qualityRetentionBonus), 0, 100);
  const multiplier = getQualityPriceMultiplier(effectiveQuality);
  const perUnitBase = (MANUAL_POST_BASE_REWARD / MANUAL_POLLITO_BATCH_QTY) * 0.85;
  const payout = Math.max(
    1,
    Math.round((perUnitBase + effects.priceBonus * 0.35) * multiplier * totalQty),
  );

  state.budget += payout;
  state.totalRevenue += payout;
  state.totalDelivered += totalQty;
  state.town.rawMushrooms = 0;
  state.town.rawQuality = 0;
  state.town.registeredOrders = 0;
  state.town.registeredQuality = 0;
  state.town.houseHeat = clamp(state.town.houseHeat + 22, 0, 100);

  const suspGain = Math.max(3, Math.round(12 * (1 - effects.suspicionReduction)));
  state.town.suspicion = clamp(state.town.suspicion + suspGain, 0, 100);
  updateCharacterMoodRush(state, false);
  state.statusMessage = `Venta directa en casa (${totalQty} uds): +$${payout}. ¡Ojo, subió el calor (+22) y la sospecha (+${suspGain}%)!`;
  return true;
}

/**
 * Escala el número de oficiales patrullando según sospecha e hitos, preservando posiciones previas.
 */
export function syncPoliceRoster(state: GameState): void {
  const susp = state.town.suspicion;
  let targetCount = 1;
  if (susp >= 35) targetCount = 2;
  if (state.milestoneIndex >= 1 || susp >= 60) targetCount = 3;
  if (state.milestoneIndex >= 2 || susp >= 80) targetCount = 4;

  const desiredCount = Math.min(targetCount, POLICE_PATROL_ROUTES.length);
  if (state.town.officers.length < desiredCount) {
    for (let i = state.town.officers.length; i < desiredCount; i++) {
      const template = POLICE_PATROL_ROUTES[i];
      if (!state.town.officers.some((o) => o.id === template.id)) {
        state.town.officers.push(createPoliceOfficerFromTemplate(template));
      }
    }
  } else if (state.town.officers.length > desiredCount) {
    state.town.officers.length = desiredCount;
  }
}

export function isRestaurantUnlocked(state: GameState): boolean {
  return state.reputation >= RESTAURANT_UNLOCK_REPUTATION && state.analysis.connected;
}

export function resetGameState(state: GameState): void {
  const preservedSettings = { ...state.settings };
  const fresh = createInitialGameState();
  Object.assign(state, fresh);
  state.settings = preservedSettings;
  state.introOpen = false;
  state.introSeen = true;
  clearSavedGameState();
}

/** Dormir solo de noche: simula los ciclos que faltan hasta las 6:00 del día siguiente. */
export function sleepUntilMorning(state: GameState): boolean {
  if (!isNightHour(getHourOfDay(state.cycleCount))) {
    state.statusMessage = 'Todavía es de día. Solo puedes dormir de 20:00 a 6:00.';
    return false;
  }
  const remaining = CYCLES_PER_DAY - (state.cycleCount % CYCLES_PER_DAY);
  const budgetBefore = state.budget;
  const cryptoBefore = state.hotCrypto;
  const wasPaused = state.paused;
  state.paused = false;
  for (let i = 0; i < remaining; i++) {
    state.cycleProgress = state.cycleDuration;
    advanceSimulation(state, 1e-6);
  }
  state.paused = wasPaused;
  const diff = state.budget - budgetBefore;
  const cryptoDiff = state.hotCrypto - cryptoBefore;
  const cryptoSuffix =
    cryptoDiff !== 0 ? ` · ${cryptoDiff >= 0 ? '+' : '-'}₿${Math.abs(cryptoDiff)}` : '';
  state.statusMessage = `Dormiste hasta las 06:00 del Día ${getDayNumber(state.cycleCount)}. La red siguió trabajando: ${diff >= 0 ? '+' : '-'}$${Math.abs(diff)}${cryptoSuffix}.`;
  return true;
}

export function advanceSimulation(state: GameState, dtSeconds: number): boolean {
  if (state.paused || dtSeconds <= 0) return false;

  state.cycleProgress += dtSeconds * state.speedMultiplier;
  if (state.cycleProgress < state.cycleDuration) {
    return false;
  }

  state.cycleProgress -= state.cycleDuration;
  state.cycleCount += 1;

  const milestone = MILESTONES[state.milestoneIndex];
  const effects = computeCombinedProgressionEffects(
    state.unlockedWebNodes,
    state.unlockedLogisticsNodes,
  );
  const extraCool = Math.round(effects.suspicionReduction * 10);

  for (const mb of state.town.mailboxes) {
    mb.heat = Math.max(0, mb.heat - MAILBOX_CYCLE_COOLDOWN - extraCool);
    if (mb.lockedCycles > 0) {
      mb.lockedCycles -= 1;
      if (mb.lockedCycles === 0) {
        mb.heat = Math.min(mb.heat, 60);
      }
    }
  }
  state.town.houseHeat = Math.max(0, state.town.houseHeat - 4);
  const effectiveDemand = milestone.demand + effects.demandBonus;
  const flowCap = Math.floor(state.analysis.maxFlow);
  const delivered = state.analysis.connected ? Math.min(effectiveDemand, flowCap) : 0;

  let autoSoldOrders = 0;
  let autoRevenue = 0;
  if (state.town.registeredOrders > 0) {
    const drainCap = Math.max(
      AUTO_MARKET_BASE_DRAIN,
      Math.floor(state.reputation) + Math.floor((effects.demandBonus ?? 0) / 4),
    );
    autoSoldOrders = Math.min(state.town.registeredOrders, drainCap);
    const baseQuality = state.town.registeredQuality || POLLITO_BASE_QUALITY;
    const effectiveQuality = clamp(Math.round(baseQuality + effects.qualityRetentionBonus), 0, 100);
    const multiplier = getQualityPriceMultiplier(effectiveQuality);
    const perUnitBase = MANUAL_POST_BASE_REWARD / MANUAL_POLLITO_BATCH_QTY;
    autoRevenue = Math.max(
      1,
      Math.round((perUnitBase + effects.priceBonus * 0.4) * multiplier * autoSoldOrders),
    );
    state.town.registeredOrders -= autoSoldOrders;
    if (state.town.registeredOrders === 0) {
      state.town.registeredQuality = 0;
    }
  }

  let tollsPaid = 0;
  for (const edge of state.edges) {
    const flow = state.analysis.edgeFlows.get(edge.id) ?? 0;
    if (flow > 0) {
      tollsPaid += edge.toll ?? 0;
    }
  }

  if (delivered > 0 || autoSoldOrders > 0) pushLaunchNews(state);
  if (delivered > 0) pushVarietyNews(state);
  if (state.town.suspicion >= 75) pushPoliceNews(state);
  if (state.milestoneIndex >= 2 && state.news.some((n) => n.id === 'police_alert')) {
    pushNews(
      state,
      'truck_inspection',
      'La policía revisa el camión del correo',
      'Desde hoy cada camión que llega al pueblo pasa por revisión. Los envíos por buzón levantan un poco más de sospecha.',
    );
  }

  const networkGrossRevenue = Math.round(delivered * state.analysis.marginPerUnit);
  const revenue = networkGrossRevenue + autoRevenue - tollsPaid;

  let cryptoEarned = 0;
  let cashEarned = revenue;
  let launderedCrypto = 0;
  let launderedCashAdded = 0;

  if (state.cryptoEnabled && revenue > 0) {
    cryptoEarned = Math.round(revenue * CRYPTO_REVENUE_SHARE);
    cashEarned = revenue - cryptoEarned;
    state.hotCrypto += cryptoEarned;
    state.budget = Math.max(0, state.budget + cashEarned);
  } else {
    state.budget = Math.max(0, state.budget + revenue);
  }

  if (state.hotCrypto > 0) {
    const activeFronts = getActiveLaundryNodes(state);
    for (const front of activeFronts) {
      if (state.hotCrypto <= 0) break;
      const cap = getNodeLaundryCapacity(front);
      if (cap <= 0) continue;
      const amount = Math.min(state.hotCrypto, cap);
      const fee = getNodeLaundryFee(front);
      const cleanAdded = Math.max(0, Math.round(amount * (1 - fee)));
      state.hotCrypto -= amount;
      state.budget += cleanAdded;
      launderedCrypto += amount;
      launderedCashAdded += cleanAdded;
    }
    if (launderedCrypto > 0) {
      pushNews(
        state,
        'first_laundry',
        'Fachadas facturando en blanco',
        'Los contadores del valle reportan un auge repentino de negocios locales impecables.',
      );
    }
  }

  state.totalDelivered += delivered + autoSoldOrders;
  state.totalRevenue += Math.max(0, cashEarned + launderedCashAdded);

  const rawVolumeSusp =
    delivered > 0
      ? Math.round(delivered * 0.28 + state.analysis.minCutEdgeIds.size * 0.9)
      : 0;
  const mitigatedVolumeSusp = Math.round(rawVolumeSusp * (1 - effects.suspicionReduction));
  state.town.suspicion = clamp(
    state.town.suspicion + mitigatedVolumeSusp - 4 - extraCool,
    0,
    100,
  );

  // Desgaste por bioma en rutas que transportaron flujo durante este ciclo
  let anyWearApplied = false;
  let droppedBelowThreshold = false;
  const wearMultiplier = 1 - effects.biomeWearReductionPct;
  for (const edge of state.edges) {
    const flow = state.analysis.edgeFlows.get(edge.id) ?? 0;
    if (flow <= 0) continue;
    const rawWear = getBiomeWearPerCycle(edge.crossedBiomes, edge.kind);
    if (rawWear <= 0) continue;
    const actualWear = round1(rawWear * wearMultiplier * ROUTE_WEAR_SCALE);
    if (actualWear <= 0) continue;

    const prevDurability = edge.durability;
    edge.durability = round1(Math.max(0, edge.durability - actualWear));
    anyWearApplied = true;
    if (prevDurability >= 30 && edge.durability < 30) {
      droppedBelowThreshold = true;
    }
  }

  let milestoneAdvanced = false;
  if (delivered >= effectiveDemand) {
    state.milestoneStreak += 1;
    if (state.milestoneStreak >= MILESTONE_STREAK_TARGET) {
      if (state.milestoneIndex < MILESTONES.length - 1) {
        state.milestoneIndex += 1;
        state.milestoneStreak = 0;
        milestoneAdvanced = true;
        const nextMilestone = MILESTONES[state.milestoneIndex];
        const newProviders = ZONE_PRODUCER_DEFS.some((d) => d.unlockMilestone === state.milestoneIndex);
        pushNews(
          state,
          `milestone_${state.milestoneIndex}`,
          `El imperio crece: ${nextMilestone.name}`,
          `La demanda sube a ${nextMilestone.demand} uds/ciclo.${newProviders ? ' Hay proveedores nuevos en Logística [L].' : ''}`,
        );
        state.statusMessage = newProviders
          ? `¡${nextMilestone.name} desbloqueado! Hay proveedores nuevos para contratar en Logística [L] › Proveedores.`
          : `¡${nextMilestone.name} desbloqueado! Nueva meta: ${nextMilestone.demand} uds/ciclo.`;
      } else {
        state.milestoneCompleted = true;
      }
    }
  } else {
    state.milestoneStreak = 0;
  }

  if (droppedBelowThreshold && !milestoneAdvanced) {
    state.statusMessage =
      '¡Alerta de bioma! Una o más rutas activas bajaron de 30% de durabilidad y perdieron capacidad.';
  }

  if (delivered > 0) {
    const review = evaluateQualityReview(
      state.analysis.productQuality,
      state.cycleCount,
      'Red Logística',
    );
    state.reputation = applyReviewToReputation(state.reputation, review, effects);
    state.reviews = [review, ...state.reviews].slice(0, 12);
  }
  if (delivered > 0 || anyWearApplied || milestoneAdvanced) {
    state.analysis = evaluateNetwork(state);
  }
  updateCharacterMoodRush(state, true);
  syncPoliceRoster(state);

  state.lastCycleReport = {
    cycleNumber: state.cycleCount,
    delivered,
    demand: effectiveDemand,
    revenue,
    marginPerUnit: state.analysis.marginPerUnit,
    bottleneckCount: state.analysis.minCutEdgeIds.size,
    tollsPaid,
    autoSoldOrders,
    cryptoEarned,
    cashEarned,
    launderedCrypto,
    launderedCashAdded,
  };

  return true;
}
