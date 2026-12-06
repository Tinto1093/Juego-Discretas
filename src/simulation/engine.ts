import {
  Graph,
  runDijkstra,
  runEdmondsKarp,
  runKruskalMST,
  type EdgeId,
  type EdgeKind,
  type NodeId,
} from '../core/graph';
import {
  BASE_SALE_PRICE,
  DRYER_BASE_QUALITY_BONUS,
  EDGE_SPECS,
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
  MIN_MARGIN_PER_UNIT,
  MIN_REPUTATION,
  NODE_CAPACITY_STEP,
  NODE_CAPACITY_UPGRADE_BASE_COST,
  NODE_QUALITY_STEP,
  NODE_QUALITY_UPGRADE_BASE_COST,
  NODE_SPECS,
  PACKER_BASE_QUALITY_BONUS,
  POLLITO_BASE_QUALITY,
  POLLITO_NODE_ID,
  REFUND_RATIO,
  RESTAURANT_UNLOCK_REPUTATION,
  SHIPPING_COST_PER_WEIGHT,
  SUSPICION_FINE_AMOUNT,
  type NodeKind,
} from './constants';
import {
  computeEdgeMetrics,
  getBiomeBonusForNode,
  getCell,
  getMushroomSpecForTerrain,
} from './map';
import {
  createInitialGameState,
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
  computeWebEffects,
  type WebUpgradeEffects,
} from './webTree';
import { updateCharacterMoodRush } from './characterMood';

export interface ActionValidation {
  ok: boolean;
  reason?: string;
}

export interface EdgeValidation extends ActionValidation {
  weight?: number;
  cost?: number;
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
  const cell = getCell(state.map, col, row);
  if (!cell) {
    return { ok: false, reason: 'Fuera de los límites del mapa.' };
  }
  if (getNodeAtCell(state, col, row)) {
    return { ok: false, reason: 'Esa celda ya tiene una instalación.' };
  }

  const cost = NODE_SPECS[kind].cost;
  if (state.budget < cost) {
    return { ok: false, reason: `Presupuesto insuficiente (requiere ${cost}).` };
  }

  return { ok: true };
}

export function isValidStageLink(fromKind: NodeKind, toKind: NodeKind): ActionValidation {
  if (fromKind === 'market') {
    return { ok: false, reason: 'El Mercado (t) es sumidero: no puede tener salidas.' };
  }
  if (toKind === 'source') {
    return { ok: false, reason: 'El Proveedor (s) es fuente: no recibe entradas.' };
  }

  const validPairs: Record<NodeKind, NodeKind[]> = {
    source: ['dryer'],
    dryer: ['dryer', 'packer'],
    packer: ['packer', 'market'],
    market: [],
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
    };
  }

  return {
    ok: true,
    weight: metrics.weight,
    cost: metrics.buildCost,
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

  const reachableNodes = activeNodes
    .filter((n) => hopDist.has(n.id))
    .sort((a, b) => {
      const stageDiff = NODE_SPECS[a.kind].stage - NODE_SPECS[b.kind].stage;
      if (stageDiff !== 0) return stageDiff;
      const hopDiff = hopDist.get(a.id)! - hopDist.get(b.id)!;
      if (hopDiff !== 0) return hopDiff;
      return a.id.localeCompare(b.id);
    });

  const webEffects = computeWebEffects(state.unlockedWebNodes);
  const nodeQuality = new Map<NodeId, number>();

  for (const node of reachableNodes) {
    const cell = getCell(state.map, node.col, node.row);
    const biomeQualityBonus = cell
      ? getBiomeBonusForNode(cell.terrain, node.kind).qualityBonus
      : 0;

    if (node.kind === 'source') {
      const mushroom = cell
        ? getMushroomSpecForTerrain(cell.terrain)
        : getMushroomSpecForTerrain('forest');
      nodeQuality.set(
        node.id,
        clamp(
          mushroom.baseQuality + node.qualityLevel * NODE_QUALITY_STEP + biomeQualityBonus,
          0,
          100,
        ),
      );
      continue;
    }

    const myHop = hopDist.get(node.id)!;
    const validInEdges = (incoming.get(node.id) ?? []).filter((e) => {
      const uHop = hopDist.get(e.from);
      return uHop !== undefined && uHop < myHop && nodeQuality.has(e.from);
    });

    if (validInEdges.length === 0) {
      nodeQuality.set(node.id, 0);
      continue;
    }

    let flowSum = 0;
    let weightedQSum = 0;
    let arithQSum = 0;
    let hasIncomingFromSource = false;
    let hasIncomingFromDryer = false;

    for (const edge of validInEdges) {
      const uNode = nodeById.get(edge.from)!;
      const uQuality = nodeQuality.get(edge.from)!;
      const flow = edgeFlows.get(edge.id) ?? 0;

      if (flow > 0) {
        flowSum += flow;
        weightedQSum += flow * uQuality;
      }
      arithQSum += uQuality;

      if (uNode.kind === 'source') hasIncomingFromSource = true;
      if (uNode.kind === 'dryer') hasIncomingFromDryer = true;
    }

    const avgIn = flowSum > 0 ? weightedQSum / flowSum : arithQSum / validInEdges.length;

    let q = avgIn;
    if (node.kind === 'dryer') {
      q =
        avgIn +
        (hasIncomingFromSource ? DRYER_BASE_QUALITY_BONUS : 0) +
        node.qualityLevel * NODE_QUALITY_STEP +
        biomeQualityBonus;
    } else if (node.kind === 'packer') {
      q =
        avgIn +
        (hasIncomingFromDryer ? PACKER_BASE_QUALITY_BONUS : 0) +
        node.qualityLevel * NODE_QUALITY_STEP +
        biomeQualityBonus;
    } else if (node.kind === 'market') {
      q =
        avgIn +
        node.qualityLevel * NODE_QUALITY_STEP +
        webEffects.qualityRetentionBonus;
    }

    nodeQuality.set(node.id, clamp(q, 0, 100));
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
  webEffects: Required<WebUpgradeEffects>,
): number {
  let delta =
    (review.stars - currentRep) * 0.35 +
    (review.stars >= 4 ? webEffects.reputationGainBonus : 0);

  if (review.isComplaint) {
    delta -= 0.25 * (1 - webEffects.complaintDampening);
  }

  return round2(clamp(currentRep + delta, MIN_REPUTATION, MAX_REPUTATION));
}

export function getEffectiveEdgeCapacity(state: GameState, edge: SimEdge): number {
  const fromNode = getNodeById(state, edge.from);
  if (!fromNode) return edge.capacity;
  const cell = getCell(state.map, fromNode.col, fromNode.row);
  const biomeCap = cell ? getBiomeBonusForNode(cell.terrain, fromNode.kind).capacityBonus : 0;
  return edge.capacity + biomeCap;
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

  const webEffects = computeWebEffects(state.unlockedWebNodes);
  const productQuality = connected ? computeNetworkQuality(state, edgeFlows) : 0;
  const qualityMultiplier = getQualityPriceMultiplier(productQuality);
  const varietyPriceMultiplier = connected
    ? computeNetworkPriceMultiplier(state, edgeFlows)
    : 1;
  const rawSalePrice =
    (BASE_SALE_PRICE + webEffects.priceBonus + (state.reputation - 3.0) * 0.8) *
    qualityMultiplier *
    varietyPriceMultiplier;
  const effectiveSalePrice = connected ? round1(rawSalePrice) : 0;

  const baseShippingPenalty = connected
    ? Math.min(MAX_SHIPPING_PENALTY, shortestPathDistance * SHIPPING_COST_PER_WEIGHT)
    : 0;
  const shippingPenalty = baseShippingPenalty * (1 - webEffects.shippingDiscountPct);
  const marginPerUnit = connected
    ? Math.max(MIN_MARGIN_PER_UNIT, round1(effectiveSalePrice - shippingPenalty))
    : 0;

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
  if (kind === 'source' && cell) {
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
  const webEffects = computeWebEffects(state.unlockedWebNodes);
  const capacity =
    spec.capacity +
    webEffects.flowCapacityBonus +
    fromNode.capacityLevel * NODE_CAPACITY_STEP;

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
  };

  state.edges.push(edge);
  state.budget -= cost;
  state.analysis = evaluateNetwork(state);

  const fromLabel = fromNode.label ?? fromId;
  const toLabel = getNodeById(state, toId)?.label ?? toId;
  state.statusMessage = `Sendero ${fromLabel} -> ${toLabel} (w=${weight}, cap=${capacity}, -${cost}).`;
  return check;
}

export function deleteNode(state: GameState, nodeId: NodeId): boolean {
  const idx = state.nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return false;

  const node = state.nodes[idx];
  if (node.fixed) {
    state.statusMessage = `No puedes borrar ${node.label}: es un entorno principal.`;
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

export function discoverPollitoFarm(state: GameState): ActionValidation {
  const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
  if (!pollitoNode) {
    return { ok: false, reason: 'Nodo Finca de Pollito no encontrado.' };
  }

  pollitoNode.discovered = true;
  if (!state.unlockedWebNodes.includes('prov_pollito')) {
    state.unlockedWebNodes.push('prov_pollito');
  }
  if (state.tutorialStep === 'talk_carlitos' || state.tutorialStep === 'discover_pollito') {
    state.tutorialStep = 'visit_pollito';
  }
  state.analysis = evaluateNetwork(state);
  state.statusMessage =
    '¡Finca de Pollito descubierta! Pulsa [Tab] para verla en el Mapa de Red y entrar a su nodo.';
  return { ok: true };
}

export function unlockWebUpgrade(state: GameState, nodeId: string): ActionValidation {
  const check = canUnlockWebNode(state.unlockedWebNodes, nodeId, state.budget);
  if (!check.ok) {
    state.statusMessage = check.reason ?? 'No se pudo desbloquear la mejora web.';
    return { ok: false, reason: check.reason };
  }

  const node = WEB_DAG_NODES.find((n) => n.id === nodeId);
  if (!node) {
    return { ok: false, reason: 'Mejora no encontrada.' };
  }

  state.budget -= node.cost;
  state.unlockedWebNodes.push(nodeId);

  if (nodeId === 'prov_pollito') {
    const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
    if (pollitoNode && !pollitoNode.discovered) {
      pollitoNode.discovered = true;
      if (state.tutorialStep === 'talk_carlitos' || state.tutorialStep === 'discover_pollito') {
        state.tutorialStep = 'visit_pollito';
      }
    }
  }

  const flowDelta = node.effects.flowCapacityBonus ?? 0;
  if (flowDelta > 0) {
    for (const edge of state.edges) {
      edge.capacity += flowDelta;
    }
  }

  state.analysis = evaluateNetwork(state);
  state.statusMessage = `Mejora web "${node.label}" desbloqueada (-$${node.cost}).`;
  return { ok: true };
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
  if (upgradeType === 'quality') {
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

export function buildNpcDialogue(
  state: GameState,
  npcId: 'carlitos' | 'pollito' | 'police',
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
    const pollitoNode = getNodeById(state, POLLITO_NODE_ID);
    const pollitoDiscovered = pollitoNode?.discovered ?? false;
    const hasRaw = state.town.rawMushrooms > 0;
    const options: NpcDialogueState['options'] = [];

    if (!pollitoDiscovered) {
      options.push({
        id: 'discover_pollito',
        label: 'Conseguir contacto de Pollito (Revelar Finca)',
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
        ? '¡Habla brothers! Ya tenemos Pueblo Capicúa listo, pero nos falta un proveedor barato. Conozco una finca en el bosque oeste con hongos Caquita: la de Pollito. También hay variedades Enigma, Picantes, Brillosos y Alpinos en otros biomas.'
        : hasRaw
          ? '¡Habla brothers! Qué buen lote trajiste, brothers. Sube esos pedidos a la tienda y repártelos por distintos buzones de Pueblo Capicúa para no levantar sospecha.'
          : '¡Qué pasa brothers! Ya tienes marcada la Finca de Pollito en el Mapa [Tab]. Conecta Proveedores (Caquita, Enigma, Picantes, Brillosos o Alpinos) -> Secadero -> Empaque -> Pueblo Capicúa.',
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

export function collectFromPollito(state: GameState): ActionValidation {
  state.town.rawMushrooms += MANUAL_POLLITO_BATCH_QTY;
  state.town.rawQuality = POLLITO_BASE_QUALITY;
  state.statusMessage = `+${MANUAL_POLLITO_BATCH_QTY} hongos de Pollito (${POLLITO_BASE_QUALITY}% cal). Llévalos a Carlitos.`;
  return { ok: true };
}

export function registerOrderWithCarlitos(state: GameState): ActionValidation {
  if (state.town.rawMushrooms <= 0) {
    const reason = 'Sin hongos frescos. Ve con Pollito.';
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const added = state.town.rawMushrooms;
  state.town.registeredOrders += added;
  state.town.registeredQuality = state.town.rawQuality || POLLITO_BASE_QUALITY;
  state.town.rawMushrooms = 0;
  state.town.rawQuality = 0;
  state.statusMessage = `¡Listo brothers! Carlitos subió ${state.town.registeredOrders} paquetes (${state.town.registeredQuality}%). Úsalos en algún buzón.`;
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

  const webEffects = computeWebEffects(state.unlockedWebNodes);
  const wasRepeated = state.town.lastMailboxId === mb.id;
  if (mb.heat >= 50 || wasRepeated) {
    const rawGain = wasRepeated ? 30 : 20;
    const reducedGain = Math.max(4, Math.round(rawGain * (1 - webEffects.suspicionReduction)));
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
    const reason = `Decomiso en ${mb.name} (-$${fine}). Rota entre buzones.`;
    state.statusMessage = reason;
    return { ok: false, reason };
  }

  const qty = state.town.registeredOrders;
  const baseQuality = state.town.registeredQuality || POLLITO_BASE_QUALITY;
  const effectiveQuality = clamp(Math.round(baseQuality + webEffects.qualityRetentionBonus), 0, 100);
  const multiplier = getQualityPriceMultiplier(effectiveQuality);
  const batchFactor = qty / MANUAL_POLLITO_BATCH_QTY;
  const payout = Math.max(
    1,
    Math.round((MANUAL_POST_BASE_REWARD + webEffects.priceBonus * 2) * multiplier * batchFactor),
  );

  state.budget += payout;
  state.totalRevenue += payout;
  state.totalDelivered += qty;
  state.town.manualDispatches += 1;
  state.town.registeredOrders = 0;
  state.town.registeredQuality = 0;

  const review = evaluateQualityReview(
    effectiveQuality,
    state.cycleCount + state.town.manualDispatches,
    mb.name,
  );
  state.reputation = applyReviewToReputation(state.reputation, review, webEffects);
  state.reviews = [review, ...state.reviews].slice(0, 12);
  updateCharacterMoodRush(state, false);
  state.analysis = evaluateNetwork(state);

  state.statusMessage = `${mb.name}: +$${payout} (${review.stars}★, ${effectiveQuality}% cal). Sospecha ${state.town.suspicion}%.`;
  return { ok: true };
}

export function dispatchAtPostOffice(state: GameState): ActionValidation {
  return dispatchFromMailbox(state);
}

export function isRestaurantUnlocked(state: GameState): boolean {
  return state.reputation >= RESTAURANT_UNLOCK_REPUTATION && state.analysis.connected;
}

export function resetGameState(state: GameState): void {
  const preservedSettings = { ...state.settings };
  const fresh = createInitialGameState();
  Object.assign(state, fresh);
  state.settings = preservedSettings;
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
  const webEffects = computeWebEffects(state.unlockedWebNodes);
  const extraCool = Math.round(webEffects.suspicionReduction * 10);

  for (const mb of state.town.mailboxes) {
    mb.heat = Math.max(0, mb.heat - MAILBOX_CYCLE_COOLDOWN - extraCool);
    if (mb.lockedCycles > 0) {
      mb.lockedCycles -= 1;
      if (mb.lockedCycles === 0) {
        mb.heat = Math.min(mb.heat, 60);
      }
    }
  }
  state.town.suspicion = Math.max(0, state.town.suspicion - 4 - extraCool);
  const effectiveDemand = milestone.demand + webEffects.demandBonus;
  const flowCap = Math.floor(state.analysis.maxFlow);
  const delivered = state.analysis.connected ? Math.min(effectiveDemand, flowCap) : 0;
  const revenue = Math.round(delivered * state.analysis.marginPerUnit);

  state.totalDelivered += delivered;
  state.totalRevenue += revenue;
  state.budget += revenue;

  if (delivered >= effectiveDemand) {
    state.milestoneStreak += 1;
    if (state.milestoneStreak >= MILESTONE_STREAK_TARGET) {
      state.milestoneCompleted = true;
    }
  } else {
    state.milestoneStreak = 0;
  }

  if (delivered > 0) {
    const review = evaluateQualityReview(
      state.analysis.productQuality,
      state.cycleCount,
      'Red Logística',
    );
    state.reputation = applyReviewToReputation(state.reputation, review, webEffects);
    state.reviews = [review, ...state.reviews].slice(0, 12);
    state.analysis = evaluateNetwork(state);
  }
  updateCharacterMoodRush(state, true);

  state.lastCycleReport = {
    cycleNumber: state.cycleCount,
    delivered,
    demand: effectiveDemand,
    revenue,
    marginPerUnit: state.analysis.marginPerUnit,
    bottleneckCount: state.analysis.minCutEdgeIds.size,
  };

  return true;
}
