import type { EdgeKind, TerrainType } from '../core/graph';
import { NODE_SPECS } from './constants';
import { LOGISTICS_DAG_NODES } from './logisticsTree';
import {
  computeEdgeMetrics,
  createValleyMap,
  getCell,
  validateTilePath,
  type TileCoord,
  type WorldMap,
} from './map';
import {
  createEmptyAnalysis,
  createInitialGameState,
  type CustomerReview,
  type Direction,
  type GameState,
  type InteriorKind,
  type InteriorState,
  type MailboxState,
  type NewsItem,
  type NodeEnvironmentKind,
  type PoliceOfficerState,
  type SimEdge,
  type SimNode,
  type ToolMode,
  type TutorialStep,
  type ViewMode,
} from './state';

export const SAVE_STORAGE_KEY = 'htsm_save_v1';
export const SAVE_VERSION = 1;

const VALID_NODE_KINDS = new Set(['source', 'dryer', 'packer', 'market']);
const VALID_EDGE_KINDS = new Set<EdgeKind>(['trail', 'road', 'bridge', 'drone']);
const VALID_TERRAINS = new Set<TerrainType>([
  'road',
  'meadow',
  'forest',
  'desert',
  'swamp',
  'mountain',
]);
const LOGISTICS_NODE_ID_SET = new Set(LOGISTICS_DAG_NODES.map((n) => n.id));
const VALID_ENV_KINDS = new Set<NodeEnvironmentKind>([
  'town',
  'pollito_farm',
  'source',
  'dryer',
  'packer',
  'market',
]);
const VALID_TOOLS = new Set<ToolMode>(['select', 'dryer', 'packer', 'trail', 'delete']);
const VALID_VIEW_MODES = new Set<ViewMode>(['town', 'network', 'interior']);
const VALID_DIRECTIONS = new Set<Direction>(['up', 'down', 'left', 'right']);
const VALID_TUTORIAL_STEPS = new Set<TutorialStep>([
  'talk_carlitos',
  'discover_pollito',
  'visit_pollito',
  'connect_network',
  'completed',
]);
const VALID_INTERIOR_KINDS = new Set<InteriorKind>([
  'player_house',
  'carlitos_house',
  'post_office',
  'pollito_farm',
  'source',
  'dryer',
  'packer',
  'market',
]);
const VALID_ALERT_STATES = new Set<PoliceOfficerState['alertState']>([
  'patrol',
  'investigate',
  'alert',
]);

type PersistedGameState = Omit<GameState, 'map' | 'analysis'>;

interface SaveEnvelope {
  version: number;
  savedAt: number;
  state: PersistedGameState;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return window.localStorage;
  }
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  if (desc && 'value' in desc && desc.value) {
    return desc.value as Storage;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeNodes(raw: unknown): SimNode[] | null {
  if (!Array.isArray(raw)) return null;
  const nodes: SimNode[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (
      typeof item.id !== 'string' ||
      typeof item.kind !== 'string' ||
      !VALID_NODE_KINDS.has(item.kind) ||
      !isFiniteNum(item.col) ||
      !isFiniteNum(item.row) ||
      typeof item.label !== 'string' ||
      !isFiniteNum(item.qualityLevel) ||
      !isFiniteNum(item.capacityLevel) ||
      typeof item.environmentKind !== 'string' ||
      !VALID_ENV_KINDS.has(item.environmentKind as NodeEnvironmentKind) ||
      typeof item.discovered !== 'boolean'
    ) {
      return null;
    }
    nodes.push({
      id: item.id,
      kind: item.kind as SimNode['kind'],
      col: item.col,
      row: item.row,
      label: item.label,
      qualityLevel: item.qualityLevel,
      capacityLevel: item.capacityLevel,
      fixed: item.fixed === true ? true : undefined,
      environmentKind: item.environmentKind as NodeEnvironmentKind,
      discovered: item.discovered,
    });
  }
  return nodes;
}

function sanitizeTilePath(raw: unknown): TileCoord[] {
  if (!Array.isArray(raw)) return [];
  const out: TileCoord[] = [];
  for (const step of raw) {
    if (!isRecord(step) || !isFiniteNum(step.col) || !isFiniteNum(step.row)) {
      return [];
    }
    out.push({ col: Math.floor(step.col), row: Math.floor(step.row) });
  }
  return out;
}

function sanitizeEdges(raw: unknown): SimEdge[] | null {
  if (!Array.isArray(raw)) return null;
  const edges: SimEdge[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (
      typeof item.id !== 'string' ||
      typeof item.from !== 'string' ||
      typeof item.to !== 'string' ||
      typeof item.kind !== 'string' ||
      !VALID_EDGE_KINDS.has(item.kind as EdgeKind) ||
      !isFiniteNum(item.weight) ||
      !isFiniteNum(item.capacity) ||
      !isFiniteNum(item.cost)
    ) {
      return null;
    }
    const rawCrossed = Array.isArray(item.crossedBiomes) ? item.crossedBiomes : [];
    const crossedBiomes: TerrainType[] = rawCrossed.filter(
      (b): b is TerrainType => typeof b === 'string' && VALID_TERRAINS.has(b as TerrainType),
    );
    const maxDurability =
      isFiniteNum(item.maxDurability) && item.maxDurability > 0 ? item.maxDurability : 100;
    const durability = isFiniteNum(item.durability)
      ? Math.min(maxDurability, Math.max(0, item.durability))
      : maxDurability;
    const biomeCrossings =
      isFiniteNum(item.biomeCrossings) && item.biomeCrossings >= 0 ? item.biomeCrossings : 0;
    const toll = isFiniteNum(item.toll) && item.toll >= 0 ? item.toll : 0;
    const path = sanitizeTilePath(item.path);

    edges.push({
      id: item.id,
      from: item.from,
      to: item.to,
      kind: item.kind as EdgeKind,
      path,
      weight: item.weight,
      capacity: item.capacity,
      cost: item.cost,
      durability,
      maxDurability,
      crossedBiomes,
      biomeCrossings,
      toll,
    });
  }
  return edges;
}

function normalizeLoadedEdges(edges: SimEdge[], nodes: SimNode[], map: WorldMap): SimEdge[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const validEdges: SimEdge[] = [];
  for (const edge of edges) {
    const fromNode = nodeById.get(edge.from);
    const toNode = nodeById.get(edge.to);
    if (!fromNode || !toNode) continue;
    if (NODE_SPECS[toNode.kind].stage - NODE_SPECS[fromNode.kind].stage !== 1) continue;

    const fromCoord: TileCoord = { col: fromNode.col, row: fromNode.row };
    const toCoord: TileCoord = { col: toNode.col, row: toNode.row };
    const hasValidPath =
      edge.path.length >= 2 && validateTilePath(map, fromCoord, toCoord, edge.path).ok;

    if (hasValidPath) {
      validEdges.push(edge);
      continue;
    }

    const originTerrain =
      fromNode.kind === 'source'
        ? getCell(map, fromNode.col, fromNode.row)?.terrain
        : undefined;
    const rebuilt = computeEdgeMetrics(map, fromCoord, toCoord, edge.kind, originTerrain);
    validEdges.push({
      ...edge,
      path: rebuilt.path,
      weight: rebuilt.weight,
      cost: rebuilt.buildCost,
      crossedBiomes: rebuilt.crossedBiomes,
      biomeCrossings: rebuilt.biomeCrossings,
      toll: rebuilt.toll,
    });
  }
  return validEdges;
}

function sanitizeNews(raw: unknown): NewsItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is NewsItem =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        isFiniteNum(item.day) &&
        typeof item.title === 'string' &&
        typeof item.text === 'string',
    )
    .map(({ id, day, title, text }) => ({ id, day, title, text }));
}

function sanitizeReviews(raw: unknown): CustomerReview[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomerReview[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id === 'string' &&
      typeof item.author === 'string' &&
      isFiniteNum(item.stars) &&
      isFiniteNum(item.quality) &&
      typeof item.comment === 'string' &&
      typeof item.isComplaint === 'boolean' &&
      isFiniteNum(item.step) &&
      typeof item.sourceLabel === 'string'
    ) {
      out.push({
        id: item.id,
        author: item.author,
        stars: item.stars,
        quality: item.quality,
        comment: item.comment,
        isComplaint: item.isComplaint,
        step: item.step,
        sourceLabel: item.sourceLabel,
      });
    }
  }
  return out;
}

function sanitizeMailboxes(raw: unknown, fallback: MailboxState[]): MailboxState[] {
  if (!Array.isArray(raw)) return fallback;
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of raw) {
    if (isRecord(item) && typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }
  return fallback.map((def) => {
    const saved = byId.get(def.id);
    if (!saved) return def;
    return {
      ...def,
      heat: isFiniteNum(saved.heat) ? saved.heat : def.heat,
      lockedCycles: isFiniteNum(saved.lockedCycles) ? saved.lockedCycles : def.lockedCycles,
    };
  });
}

function sanitizeOfficers(
  raw: unknown,
  fallback: PoliceOfficerState[],
): PoliceOfficerState[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const officers: PoliceOfficerState[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return fallback;
    if (
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      !isFiniteNum(item.x) ||
      !isFiniteNum(item.y) ||
      !Array.isArray(item.waypoints) ||
      item.waypoints.length === 0
    ) {
      return fallback;
    }

    const waypoints: Array<{ col: number; row: number }> = [];
    for (const wp of item.waypoints) {
      if (!isRecord(wp) || !isFiniteNum(wp.col) || !isFiniteNum(wp.row)) {
        return fallback;
      }
      waypoints.push({ col: wp.col, row: wp.row });
    }

    const rawIdx = isFiniteNum(item.waypointIdx) ? Math.floor(item.waypointIdx) : 0;
    const waypointIdx = rawIdx >= 0 && rawIdx < waypoints.length ? rawIdx : 0;

    officers.push({
      id: item.id,
      name: item.name,
      x: item.x,
      y: item.y,
      facing:
        typeof item.facing === 'string' && VALID_DIRECTIONS.has(item.facing as Direction)
          ? (item.facing as Direction)
          : 'down',
      walkPhase: isFiniteNum(item.walkPhase) ? item.walkPhase : 0,
      speed: isFiniteNum(item.speed) && item.speed > 0 ? item.speed : 1.8,
      waypoints,
      waypointIdx,
      waitTimer: isFiniteNum(item.waitTimer) && item.waitTimer >= 0 ? item.waitTimer : 0,
      alertState:
        typeof item.alertState === 'string' &&
        VALID_ALERT_STATES.has(item.alertState as PoliceOfficerState['alertState'])
          ? (item.alertState as PoliceOfficerState['alertState'])
          : 'patrol',
      visionRange: isFiniteNum(item.visionRange) && item.visionRange > 0 ? item.visionRange : 4.5,
      targetMailboxId: typeof item.targetMailboxId === 'string' ? item.targetMailboxId : null,
    });
  }
  return officers.length > 0 ? officers : fallback;
}

function sanitizeInterior(raw: unknown): InteriorState | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.kind !== 'string' ||
    !VALID_INTERIOR_KINDS.has(raw.kind as InteriorKind) ||
    (raw.nodeId !== null && typeof raw.nodeId !== 'string') ||
    (raw.returnView !== 'town' && raw.returnView !== 'network') ||
    !isFiniteNum(raw.playerX) ||
    !isFiniteNum(raw.playerY) ||
    typeof raw.facing !== 'string' ||
    !VALID_DIRECTIONS.has(raw.facing as Direction)
  ) {
    return null;
  }
  return {
    kind: raw.kind as InteriorKind,
    nodeId: raw.nodeId,
    returnView: raw.returnView,
    playerX: raw.playerX,
    playerY: raw.playerY,
    facing: raw.facing as Direction,
    walkPhase: isFiniteNum(raw.walkPhase) ? raw.walkPhase : 0,
    isMoving: false,
  };
}

/**
 * Serializes the current GameState into Storage, omitting reconstructed runtime
 * fields (`map`, `analysis`) and clearing transient modal/input flags.
 */
export function saveGameState(state: GameState, storage?: Storage): boolean {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return false;

  try {
    const { map: _map, analysis: _analysis, ...rest } = state;
    const cleanState: PersistedGameState = {
      ...rest,
      paused: false,
      altHeld: false,
      selectedEdgeStartNodeId: null,
      draftEdgePath: [],
      carlitosPcOpen: false,
      graphModalOpen: false,
      characterMenuOpen: false,
      playerAppOpen: false,
      welcomeOpen: false,
      titleMenuOpen: false,
      introOpen: false,
      activeDialogue: null,
      town: {
        ...state.town,
        isMoving: false,
      },
      interior: state.interior ? { ...state.interior, isMoving: false } : null,
    };

    const envelope: SaveEnvelope = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      state: cleanState,
    };

    targetStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads and validates a saved GameState from Storage, merging onto a fresh
 * initial state and reconstructing `map` and `analysis`. Returns null on missing,
 * incompatible, or corrupted data.
 */
export function loadGameState(
  onHydrate?: (state: GameState) => void,
  storage?: Storage,
): GameState | null {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return null;

  try {
    const raw = targetStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== SAVE_VERSION || !isRecord(parsed.state)) {
      return null;
    }

    const saved = parsed.state;
    const nodes = sanitizeNodes(saved.nodes);
    const edges = sanitizeEdges(saved.edges);
    if (!nodes || nodes.length === 0 || !edges || !isRecord(saved.town)) {
      return null;
    }

    if (
      !isFiniteNum(saved.budget) ||
      !isFiniteNum(saved.totalDelivered) ||
      !isFiniteNum(saved.totalRevenue) ||
      !isFiniteNum(saved.cycleCount) ||
      !isFiniteNum(saved.cycleProgress) ||
      !isFiniteNum(saved.cycleDuration) ||
      !isFiniteNum(saved.milestoneIndex) ||
      !isFiniteNum(saved.milestoneStreak) ||
      !isFiniteNum(saved.reputation) ||
      !isFiniteNum(saved.nextNodeSeq) ||
      !isFiniteNum(saved.nextEdgeSeq) ||
      !Array.isArray(saved.unlockedWebNodes)
    ) {
      return null;
    }

    const t = saved.town;
    if (
      !isFiniteNum(t.playerX) ||
      !isFiniteNum(t.playerY) ||
      !isFiniteNum(t.rawMushrooms) ||
      !isFiniteNum(t.rawQuality) ||
      !isFiniteNum(t.registeredOrders) ||
      !isFiniteNum(t.registeredQuality) ||
      !isFiniteNum(t.manualDispatches) ||
      !isFiniteNum(t.suspicion) ||
      !Array.isArray(t.mailboxes)
    ) {
      return null;
    }

    const base = createInitialGameState();
    const existingNodeIds = new Set(nodes.map((n) => n.id));
    for (const baseNode of base.nodes) {
      if (!existingNodeIds.has(baseNode.id)) {
        nodes.push({ ...baseNode });
        existingNodeIds.add(baseNode.id);
      }
    }

    const rawWebIds = saved.unlockedWebNodes.filter((id): id is string => typeof id === 'string');
    const rawLogisticsIds = Array.isArray(saved.unlockedLogisticsNodes)
      ? saved.unlockedLogisticsNodes.filter((id): id is string => typeof id === 'string')
      : [];
    const unlockedLogisticsSet = new Set(rawLogisticsIds);
    const unlockedWebNodes: string[] = [];
    for (const id of rawWebIds) {
      if (LOGISTICS_NODE_ID_SET.has(id)) {
        unlockedLogisticsSet.add(id);
      } else {
        unlockedWebNodes.push(id);
      }
    }
    const unlockedLogisticsNodes = Array.from(unlockedLogisticsSet);

    const interior = sanitizeInterior(saved.interior);
    let viewMode: ViewMode =
      typeof saved.viewMode === 'string' && VALID_VIEW_MODES.has(saved.viewMode as ViewMode)
        ? (saved.viewMode as ViewMode)
        : base.viewMode;
    const previousViewMode: 'town' | 'network' =
      saved.previousViewMode === 'network' ? 'network' : 'town';

    if (viewMode === 'interior' && !interior) {
      viewMode = previousViewMode;
    }

    const currentNodeId =
      typeof saved.currentNodeId === 'string' && nodes.some((n) => n.id === saved.currentNodeId)
        ? saved.currentNodeId
        : base.currentNodeId;

    const lastCycleReport =
      isRecord(saved.lastCycleReport) &&
      isFiniteNum(saved.lastCycleReport.cycleNumber) &&
      isFiniteNum(saved.lastCycleReport.delivered) &&
      isFiniteNum(saved.lastCycleReport.demand) &&
      isFiniteNum(saved.lastCycleReport.revenue) &&
      isFiniteNum(saved.lastCycleReport.marginPerUnit) &&
      isFiniteNum(saved.lastCycleReport.bottleneckCount)
        ? {
            cycleNumber: saved.lastCycleReport.cycleNumber,
            delivered: saved.lastCycleReport.delivered,
            demand: saved.lastCycleReport.demand,
            revenue: saved.lastCycleReport.revenue,
            marginPerUnit: saved.lastCycleReport.marginPerUnit,
            bottleneckCount: saved.lastCycleReport.bottleneckCount,
            tollsPaid: isFiniteNum(saved.lastCycleReport.tollsPaid)
              ? saved.lastCycleReport.tollsPaid
              : 0,
            ...(isFiniteNum(saved.lastCycleReport.autoSoldOrders)
              ? { autoSoldOrders: saved.lastCycleReport.autoSoldOrders }
              : {}),
          }
        : null;

    const moodRaw = isRecord(saved.moodTracker) ? saved.moodTracker : null;
    const settingsRaw = isRecord(saved.settings) ? saved.settings : null;
    const hasLegacyProgress =
      saved.cycleCount > 0 ||
      saved.totalDelivered > 0 ||
      edges.length > 0 ||
      saved.unlockedWebNodes.length > 0 ||
      nodes.some((n) => !n.fixed || n.discovered) ||
      t.manualDispatches > 0 ||
      t.rawMushrooms > 0 ||
      t.registeredOrders > 0;
    const introSeen =
      typeof saved.introSeen === 'boolean' ? saved.introSeen : hasLegacyProgress;

    const map = createValleyMap();
    const normalizedEdges = normalizeLoadedEdges(edges, nodes, map);

    const state: GameState = {
      ...base,
      map,
      analysis: createEmptyAnalysis(),
      nodes,
      edges: normalizedEdges,
      nextNodeSeq: saved.nextNodeSeq,
      nextEdgeSeq: saved.nextEdgeSeq,
      budget: saved.budget,
      totalDelivered: saved.totalDelivered,
      totalRevenue: saved.totalRevenue,
      cycleCount: saved.cycleCount,
      cycleProgress: saved.cycleProgress,
      cycleDuration: saved.cycleDuration,
      paused: false,
      speedMultiplier: saved.speedMultiplier === 2 ? 2 : 1,
      milestoneIndex: saved.milestoneIndex,
      milestoneStreak: saved.milestoneStreak,
      milestoneCompleted:
        typeof saved.milestoneCompleted === 'boolean'
          ? saved.milestoneCompleted
          : base.milestoneCompleted,
      activeTool:
        typeof saved.activeTool === 'string' && VALID_TOOLS.has(saved.activeTool as ToolMode)
          ? (saved.activeTool as ToolMode)
          : base.activeTool,
      selectedEdgeStartNodeId: null,
      draftEdgePath: [],
      selectedNodeId:
        typeof saved.selectedNodeId === 'string' && nodes.some((n) => n.id === saved.selectedNodeId)
          ? saved.selectedNodeId
          : null,
      altHeld: false,
      altLocked: typeof saved.altLocked === 'boolean' ? saved.altLocked : base.altLocked,
      lastCycleReport,
      statusMessage:
        typeof saved.statusMessage === 'string' ? saved.statusMessage : base.statusMessage,
      viewMode,
      previousViewMode,
      currentNodeId,
      tutorialStep:
        typeof saved.tutorialStep === 'string' &&
        VALID_TUTORIAL_STEPS.has(saved.tutorialStep as TutorialStep)
          ? (saved.tutorialStep as TutorialStep)
          : base.tutorialStep,
      reputation: saved.reputation,
      unlockedWebNodes,
      unlockedLogisticsNodes,
      reviews: sanitizeReviews(saved.reviews),
      news: sanitizeNews(saved.news),
      carlitosPcOpen: false,
      graphModalOpen: false,
      characterMenuOpen: false,
      playerAppOpen: false,
      welcomeOpen: false,
      welcomeSeen:
        typeof saved.welcomeSeen === 'boolean'
          ? saved.welcomeSeen
          : saved.cycleCount > 0 || unlockedWebNodes.length > 0 || saved.totalDelivered > 0,
      titleMenuOpen: false,
      introOpen: !introSeen,
      introSeen,
      debugMode: typeof saved.debugMode === 'boolean' ? saved.debugMode : base.debugMode,
      settings: {
        typewriterEnabled:
          settingsRaw && typeof settingsRaw.typewriterEnabled === 'boolean'
            ? settingsRaw.typewriterEnabled
            : base.settings.typewriterEnabled,
      },
      activeDialogue: null,
      moodTracker: moodRaw
        ? {
            peakBudgetBaseline: isFiniteNum(moodRaw.peakBudgetBaseline)
              ? moodRaw.peakBudgetBaseline
              : base.moodTracker.peakBudgetBaseline,
            peakReputationBaseline: isFiniteNum(moodRaw.peakReputationBaseline)
              ? moodRaw.peakReputationBaseline
              : base.moodTracker.peakReputationBaseline,
            moneyRushCycles: isFiniteNum(moodRaw.moneyRushCycles) ? moodRaw.moneyRushCycles : 0,
            fameRushCycles: isFiniteNum(moodRaw.fameRushCycles) ? moodRaw.fameRushCycles : 0,
            lastRushSource:
              moodRaw.lastRushSource === 'money' || moodRaw.lastRushSource === 'fame'
                ? moodRaw.lastRushSource
                : null,
          }
        : base.moodTracker,
      town: {
        ...base.town,
        playerX: t.playerX,
        playerY: t.playerY,
        facing:
          typeof t.facing === 'string' && VALID_DIRECTIONS.has(t.facing as Direction)
            ? (t.facing as Direction)
            : base.town.facing,
        walkPhase: isFiniteNum(t.walkPhase) ? t.walkPhase : 0,
        isMoving: false,
        rawMushrooms: t.rawMushrooms,
        rawQuality: t.rawQuality,
        registeredOrders: t.registeredOrders,
        registeredQuality: t.registeredQuality,
        manualDispatches: t.manualDispatches,
        mailboxes: sanitizeMailboxes(t.mailboxes, base.town.mailboxes),
        lastMailboxId: typeof t.lastMailboxId === 'string' ? t.lastMailboxId : null,
        suspicion: t.suspicion,
        houseHeat: isFiniteNum(t.houseHeat) && t.houseHeat >= 0 ? t.houseHeat : base.town.houseHeat,
        houseVisitStreak:
          isFiniteNum(t.houseVisitStreak) && t.houseVisitStreak >= 0
            ? t.houseVisitStreak
            : base.town.houseVisitStreak,
        houseLastVisitCycle:
          isFiniteNum(t.houseLastVisitCycle) && t.houseLastVisitCycle >= 0
            ? t.houseLastVisitCycle
            : base.town.houseLastVisitCycle,
        officers: sanitizeOfficers(t.officers, base.town.officers),
        restaurantInaugurated:
          typeof t.restaurantInaugurated === 'boolean'
            ? t.restaurantInaugurated
            : base.town.restaurantInaugurated,
      },
      interior,
    };

    onHydrate?.(state);
    return state;
  } catch {
    return null;
  }
}

/**
 * Returns true if a valid save envelope with matching SAVE_VERSION exists in Storage.
 */
export function hasSavedGame(storage?: Storage): boolean {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return false;

  try {
    const raw = targetStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) && parsed.version === SAVE_VERSION && isRecord(parsed.state);
  } catch {
    return false;
  }
}

/**
 * Removes any persisted save entry from Storage without throwing.
 */
export function clearSavedGameState(storage?: Storage): void {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return;

  try {
    targetStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore storage quota/security errors on clear.
  }
}
