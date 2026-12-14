import './ui/styles.css';
import type { EdgeId } from './core/graph';
import { TitleAudioController } from './audio/titleAudio';
import { Camera2D } from './render/camera';
import { InteriorRenderer } from './render/interiorRenderer';
import { GameRenderer, type HoverState } from './render/renderer';
import { SpriteRegistry } from './render/spriteRegistry';
import { renderTitleScene } from './render/titleScene';
import { TownRenderer } from './render/townRenderer';
import {
  POLLITO_NODE_ID,
  TOWN_NODE_ID,
  getHourOfDay,
  getNightDarkness,
} from './simulation/constants';
import {
  debugBoostReputation,
  debugGrantBudget,
  debugStepCycle,
  debugUnlockAllDag,
  setupDebugGraphScenario,
} from './simulation/debug';
import {
  advanceSimulation,
  deleteEdge,
  deleteNode,
  discoverPollitoFarm,
  evaluateNetwork,
  getNodeAtCell,
  getNodeById,
  placeEdge,
  placeNode,
  repairEdge,
  resetGameState,
  upgradeEdge,
  upgradeNodeDirect,
} from './simulation/engine';
import {
  enterNodeEnvironment,
  getNearbyInteriorStation,
  interactInInterior,
  moveInteriorPlayer,
} from './simulation/interiors';
import { extendOrthogonalPath, getCell, tileCenterPx } from './simulation/map';
import { hasSavedGame, loadGameState, saveGameState } from './simulation/persistence';
import { createInitialGameState, type ToolMode } from './simulation/state';
import {
  applyDialogueOption,
  getNearbyTownInteraction,
  interactInTown,
  moveTownPlayer,
  updateTownPolice,
} from './simulation/town';
import { HudController } from './ui/hud';
import { ModalController } from './ui/modals';
import { TitleMenuController } from './ui/titleMenu';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const state =
  loadGameState((loaded) => {
    loaded.analysis = evaluateNetwork(loaded);
  }) ?? createInitialGameState();
state.titleMenuOpen = true;
const titleAudio = new TitleAudioController();
const camera = new Camera2D();
const sprites = new SpriteRegistry();
sprites.preloadAll();

const networkRenderer = new GameRenderer();
const townRenderer = new TownRenderer();
const interiorRenderer = new InteriorRenderer();

function fitCamera(): void {
  const worldW = state.map.cols * state.map.tileSize;
  const worldH = state.map.rows * state.map.tileSize;
  camera.fitWorld(worldW, worldH, window.innerWidth, window.innerHeight);
}

let hud: HudController;
let modals: ModalController;
let titleMenu: TitleMenuController;

let isPanning = false;
let panLastX = 0;
let panLastY = 0;
let panStartX = 0;
let panStartY = 0;
let panInSelectMode = false;
let panDownNodeId: string | null = null;
let panDownEdgeId: EdgeId | null = null;
let selectedEdgeId: EdgeId | null = null;
let isPaintingTrail = false;
let spaceHeld = false;
const heldMoveKeys = new Set<string>();

function cancelDraftEdge(): void {
  isPaintingTrail = false;
  state.selectedEdgeStartNodeId = null;
  state.draftEdgePath = [];
}

function updateCanvasCursor(): void {
  if (state.viewMode !== 'network' || isUiOverlayOpen()) {
    canvas.style.cursor = 'default';
    return;
  }
  if (isPanning) {
    canvas.style.cursor = 'grabbing';
  } else if (spaceHeld || state.activeTool === 'select') {
    canvas.style.cursor = 'grab';
  } else {
    canvas.style.cursor = 'crosshair';
  }
}

function clearHeldInputs(): void {
  isPanning = false;
  isPaintingTrail = false;
  panInSelectMode = false;
  panDownNodeId = null;
  panDownEdgeId = null;
  spaceHeld = false;
  heldMoveKeys.clear();
  updateCanvasCursor();
}

function syncUi(): void {
  if (state.viewMode !== 'network') {
    cancelDraftEdge();
    selectedEdgeId = null;
    hover.cell = null;
    hover.nodeId = null;
    hover.edgeId = null;
    hover.worldPos = null;
  }
  if (selectedEdgeId && !state.edges.some((e) => e.id === selectedEdgeId)) {
    selectedEdgeId = null;
  }
  if (state.selectedNodeId && !state.nodes.some((n) => n.id === state.selectedNodeId)) {
    state.selectedNodeId = null;
  }
  updateCanvasCursor();
  hud.update(state, selectedEdgeId, modals.isLogisticsTreeOpen());
  hud.updateTileTooltip(state, hover);
  modals.update(state);
  titleMenu.update(state);
}

function isUiOverlayOpen(): boolean {
  return (
    state.titleMenuOpen ||
    state.introOpen ||
    state.welcomeOpen ||
    state.playerAppOpen ||
    state.carlitosPcOpen ||
    modals.isLogisticsTreeOpen() ||
    state.graphModalOpen ||
    state.characterMenuOpen ||
    state.paused ||
    state.activeDialogue !== null
  );
}

function switchView(target: 'town' | 'network'): void {
  clearHeldInputs();
  if (target === 'network') {
    if (state.viewMode === 'interior') {
      state.interior = null;
    }
    state.viewMode = 'network';
    state.previousViewMode = 'network';
    state.statusMessage =
      state.tutorialStep === 'visit_pollito'
        ? 'Mapa de Red: haz doble clic en Finca de Polla Joven para entrar a su entorno.'
        : state.analysis.connected
          ? 'Mapa de Red: entra a cualquier nodo (doble clic / E) o analiza grafos (Alt).'
          : 'Mapa de Red: conecta un Proveedor (s) -> Secadero -> Empaque -> Pueblo Capicúa (t).';
  } else {
    selectedEdgeId = null;
    if (!enterNodeEnvironment(state, state.currentNodeId)) {
      state.viewMode = 'town';
      state.previousViewMode = 'town';
    }
  }
  syncUi();
}

function triggerPrimaryInteract(): void {
  if (isUiOverlayOpen()) return;

  if (state.viewMode === 'town') {
    const res = interactInTown(state);
    if (res.handled) {
      if (isUiOverlayOpen()) clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
    return;
  }

  if (state.viewMode === 'interior') {
    const res = interactInInterior(state);
    if (res.handled) {
      if (res.openMap) fitCamera();
      if (isUiOverlayOpen()) clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
    return;
  }

  if (state.viewMode === 'network' && state.selectedNodeId) {
    if (enterNodeEnvironment(state, state.selectedNodeId)) {
      clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
  }
}

hud = new HudController(hudRoot, {
  onToggleMap: () => {
    if (isUiOverlayOpen()) return;
    const nextView = state.viewMode === 'network' ? 'town' : 'network';
    switchView(nextView);
  },
  onOpenCharacterMenu: () => {
    if (isUiOverlayOpen()) return;
    state.characterMenuOpen = true;
    clearHeldInputs();
    syncUi();
  },
  onOpenLogisticsTree: () => {
    if (
      state.introOpen ||
      state.activeDialogue !== null ||
      state.carlitosPcOpen ||
      state.graphModalOpen ||
      state.characterMenuOpen
    ) {
      return;
    }
    modals.toggleLogisticsTree(state);
    if (isUiOverlayOpen()) clearHeldInputs();
    syncUi();
  },
  onSelectTool: (tool) => setTool(tool),
  onTogglePause: () => {
    state.paused = !state.paused;
    syncUi();
  },
  onUpgradeNode: (nodeId, stat) => {
    if (upgradeNodeDirect(state, nodeId, stat)) {
      saveGameState(state);
    }
    syncUi();
  },
  onEnterNode: (nodeId) => {
    if (enterNodeEnvironment(state, nodeId)) {
      clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
  },
  onUpgradeEdge: (edgeId, nextKind) => {
    if (upgradeEdge(state, edgeId, nextKind)) {
      saveGameState(state);
    }
    syncUi();
  },
  onRepairEdge: (edgeId) => {
    if (repairEdge(state, edgeId)) {
      saveGameState(state);
    }
    syncUi();
  },
  onClearSelection: () => {
    state.selectedNodeId = null;
    selectedEdgeId = null;
    syncUi();
  },
  onDebugAction: (action) => {
    switch (action) {
      case 'graph':
        setupDebugGraphScenario(state);
        switchView('network');
        fitCamera();
        break;
      case 'money':
        debugGrantBudget(state, 5000);
        break;
      case 'dag':
        debugUnlockAllDag(state);
        break;
      case 'step':
        debugStepCycle(state);
        break;
      case 'rep':
        debugBoostReputation(state);
        break;
      case 'alt':
        state.altLocked = !state.altLocked;
        if (state.viewMode !== 'network') {
          switchView('network');
          fitCamera();
        }
        break;
      case 'tp_town':
        enterNodeEnvironment(state, TOWN_NODE_ID);
        break;
      case 'tp_pollito':
        discoverPollitoFarm(state);
        enterNodeEnvironment(state, POLLITO_NODE_ID);
        break;
      case 'reset':
        selectedEdgeId = null;
        resetGameState(state);
        state.debugMode = true;
        clearHeldInputs();
        fitCamera();
        break;
    }
    saveGameState(state);
    syncUi();
  },
  onFitView: () => fitCamera(),
}, sprites);

modals = new ModalController(hudRoot, sprites, {
  onStateChanged: () => {
    if (isUiOverlayOpen()) {
      clearHeldInputs();
    }
    saveGameState(state);
    syncUi();
  },
  onShowAltInNetwork: () => {
    state.graphModalOpen = false;
    state.altLocked = true;
    if (state.viewMode !== 'network') {
      switchView('network');
    } else {
      syncUi();
    }
  },
  onFitView: () => fitCamera(),
  onReset: () => {
    selectedEdgeId = null;
    resetGameState(state);
    state.titleMenuOpen = false;
    clearHeldInputs();
    fitCamera();
    syncUi();
  },
  onOpenTitleMenu: () => {
    saveGameState(state);
    state.paused = false;
    state.characterMenuOpen = false;
    state.playerAppOpen = false;
    state.welcomeOpen = false;
    state.graphModalOpen = false;
    state.carlitosPcOpen = false;
    state.activeDialogue = null;
    state.titleMenuOpen = true;
    clearHeldInputs();
    if (!titleAudio.isMuted()) {
      titleAudio.start();
    }
    syncUi();
  },
  onOpenMap: () => {
    switchView('network');
  },
});

titleMenu = new TitleMenuController(hudRoot, titleAudio, {
  hasSavedGame: () => hasSavedGame(),
  onContinue: () => {
    titleAudio.fadeOutAndStop();
    state.titleMenuOpen = false;
    fitCamera();
    syncUi();
  },
  onNewGame: () => {
    titleAudio.fadeOutAndStop();
    selectedEdgeId = null;
    resetGameState(state);
    state.titleMenuOpen = false;
    state.introOpen = true;
    state.introSeen = false;
    state.welcomeOpen = true;
    state.welcomeSeen = false;
    clearHeldInputs();
    fitCamera();
    syncUi();
  },
  onReplayIntro: () => {
    titleAudio.fadeOutAndStop();
    state.titleMenuOpen = false;
    state.introOpen = true;
    clearHeldInputs();
    fitCamera();
    syncUi();
  },
  onToggleSpeed: () => {
    state.speedMultiplier = state.speedMultiplier === 1 ? 2 : 1;
    saveGameState(state);
    syncUi();
  },
  onToggleTypewriter: () => {
    state.settings.typewriterEnabled = !state.settings.typewriterEnabled;
    saveGameState(state);
    syncUi();
  },
});

function setTool(tool: ToolMode): void {
  state.activeTool = tool;
  cancelDraftEdge();
  syncUi();
}

const hover: HoverState = {
  cell: null,
  nodeId: null,
  edgeId: null,
  worldPos: null,
};

function updateHoverFromMouse(clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const world = camera.screenToWorld(sx, sy);
  hover.worldPos = world;

  const col = Math.floor(world.x / state.map.tileSize);
  const row = Math.floor(world.y / state.map.tileSize);
  const cell = getCell(state.map, col, row);
  hover.cell = cell ? { col, row } : null;

  const nodeHitRadius = Math.max(28, 22 / camera.zoom);
  let hitNodeId = null;
  for (const node of state.nodes) {
    if (!node.discovered) continue;
    const c = tileCenterPx(node.col, node.row, state.map.tileSize);
    if (Math.hypot(world.x - c.x, world.y - c.y) <= nodeHitRadius) {
      hitNodeId = node.id;
      break;
    }
  }
  if (!hitNodeId && hover.cell) {
    const cellNode = getNodeAtCell(state, hover.cell.col, hover.cell.row);
    hitNodeId = cellNode && cellNode.discovered ? cellNode.id : null;
  }

  hover.nodeId = hitNodeId;
  hover.edgeId = hitNodeId ? null : networkRenderer.hitTestEdge(world.x, world.y, 13 / camera.zoom);
  hud.updateTileTooltip(state, hover);
}

canvas.addEventListener('mouseleave', () => {
  hover.cell = null;
  hover.nodeId = null;
  hover.edgeId = null;
  hover.worldPos = null;
  hud.updateTileTooltip(state, hover);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (isUiOverlayOpen() || state.viewMode !== 'network') return;

  updateHoverFromMouse(e.clientX, e.clientY);

  // Clic derecho mientras se traza una ruta deshace el último paso (o cancela si solo está el origen)
  if (e.button === 2 && !spaceHeld && state.activeTool === 'trail' && state.selectedEdgeStartNodeId) {
    isPaintingTrail = false;
    if (state.draftEdgePath.length > 1) {
      state.draftEdgePath.pop();
    } else {
      cancelDraftEdge();
    }
    syncUi();
    return;
  }

  // Pan con botón derecho, rueda presionada, Espacio o modo Mover/Seleccionar
  if (e.button === 1 || e.button === 2 || spaceHeld || state.activeTool === 'select') {
    isPanning = true;
    panLastX = e.clientX;
    panLastY = e.clientY;
    panStartX = e.clientX;
    panStartY = e.clientY;
    panInSelectMode = e.button === 0 && !spaceHeld && state.activeTool === 'select';
    panDownNodeId = hover.nodeId;
    panDownEdgeId = hover.edgeId;
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (e.button !== 0) return;

  const tool = state.activeTool;

  if (tool === 'dryer' || tool === 'packer') {
    if (hover.cell) {
      const res = placeNode(state, tool, hover.cell.col, hover.cell.row);
      if (res.ok) saveGameState(state);
      syncUi();
    }
    return;
  }

  if (tool === 'trail') {
    if (!state.selectedEdgeStartNodeId) {
      if (!hover.nodeId) {
        return;
      }
      const startNode = getNodeById(state, hover.nodeId);
      if (!startNode) return;
      if (startNode.kind === 'market') {
        state.statusMessage = 'El Mercado (t) es sumidero: no puede tener salidas.';
        syncUi();
        return;
      }
      state.selectedEdgeStartNodeId = startNode.id;
      state.draftEdgePath = [{ col: startNode.col, row: startNode.row }];
      state.statusMessage = '';
      isPaintingTrail = true;
      syncUi();
      return;
    }

    // Ya hay un nodo origen seleccionado
    if (hover.nodeId === state.selectedEdgeStartNodeId && state.draftEdgePath.length <= 1) {
      cancelDraftEdge();
      syncUi();
      return;
    }

    if (hover.nodeId && hover.nodeId !== state.selectedEdgeStartNodeId) {
      const fromId = state.selectedEdgeStartNodeId;
      const targetNode = getNodeById(state, hover.nodeId);
      if (!targetNode) return;
      const basePath =
        state.draftEdgePath.length > 0
          ? state.draftEdgePath
          : [{ col: getNodeById(state, fromId)!.col, row: getNodeById(state, fromId)!.row }];
      const fullPath = extendOrthogonalPath(state.map, basePath, {
        col: targetNode.col,
        row: targetNode.row,
      });
      const res = placeEdge(state, fromId, targetNode.id, 'trail', fullPath);
      if (res.ok) {
        cancelDraftEdge();
        saveGameState(state);
      }
      syncUi();
      return;
    }

    if (hover.cell) {
      const fromNode = getNodeById(state, state.selectedEdgeStartNodeId);
      if (!fromNode) {
        cancelDraftEdge();
        syncUi();
        return;
      }
      const basePath =
        state.draftEdgePath.length > 0
          ? state.draftEdgePath
          : [{ col: fromNode.col, row: fromNode.row }];
      state.draftEdgePath = extendOrthogonalPath(state.map, basePath, hover.cell);
      state.statusMessage = '';
      isPaintingTrail = true;
      syncUi();
    }
    return;
  }

  if (tool === 'delete') {
    if (hover.nodeId) {
      if (deleteNode(state, hover.nodeId)) {
        hover.nodeId = null;
        saveGameState(state);
      }
      syncUi();
    } else if (hover.edgeId) {
      const deletedId = hover.edgeId;
      if (deleteEdge(state, deletedId)) {
        if (selectedEdgeId === deletedId) selectedEdgeId = null;
        hover.edgeId = null;
        saveGameState(state);
      }
      syncUi();
    }
  }
});

canvas.addEventListener('dblclick', (e) => {
  if (isUiOverlayOpen() || state.viewMode !== 'network') return;
  updateHoverFromMouse(e.clientX, e.clientY);
  if (hover.nodeId) {
    if (enterNodeEnvironment(state, hover.nodeId)) {
      clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
  }
});

window.addEventListener('mousemove', (e) => {
  if (state.viewMode !== 'network' || isUiOverlayOpen()) return;
  if (isPanning) {
    camera.panBy(e.clientX - panLastX, e.clientY - panLastY);
    panLastX = e.clientX;
    panLastY = e.clientY;
    return;
  }
  updateHoverFromMouse(e.clientX, e.clientY);

  if (isPaintingTrail && state.activeTool === 'trail' && state.selectedEdgeStartNodeId && hover.cell) {
    const prevTip = state.draftEdgePath[state.draftEdgePath.length - 1];
    if (!prevTip || prevTip.col !== hover.cell.col || prevTip.row !== hover.cell.row) {
      state.draftEdgePath = extendOrthogonalPath(state.map, state.draftEdgePath, hover.cell);
      hud.update(state, selectedEdgeId, modals.isLogisticsTreeOpen());
      hud.updateTileTooltip(state, hover);
    }
  }
});

window.addEventListener('mouseup', (e) => {
  if (isPaintingTrail && e.button === 0) {
    isPaintingTrail = false;
    if (
      state.viewMode === 'network' &&
      !isUiOverlayOpen() &&
      state.activeTool === 'trail' &&
      state.selectedEdgeStartNodeId
    ) {
      updateHoverFromMouse(e.clientX, e.clientY);
      if (hover.nodeId && hover.nodeId !== state.selectedEdgeStartNodeId && state.draftEdgePath.length >= 2) {
        const fromId = state.selectedEdgeStartNodeId;
        const targetNode = getNodeById(state, hover.nodeId);
        if (targetNode) {
          const fullPath = extendOrthogonalPath(state.map, state.draftEdgePath, {
            col: targetNode.col,
            row: targetNode.row,
          });
          const res = placeEdge(state, fromId, targetNode.id, 'trail', fullPath);
          if (res.ok) {
            cancelDraftEdge();
            saveGameState(state);
          }
          syncUi();
        }
      }
    }
  }

  if (isPanning) {
    const movedPx = Math.hypot(e.clientX - panStartX, e.clientY - panStartY);
    const shouldSelect = panInSelectMode && movedPx < 5;
    const targetNodeId = panDownNodeId;
    const targetEdgeId = panDownEdgeId;

    isPanning = false;
    panInSelectMode = false;
    panDownNodeId = null;
    panDownEdgeId = null;
    updateCanvasCursor();

    if (shouldSelect && state.viewMode === 'network' && !isUiOverlayOpen()) {
      if (targetNodeId) {
        state.selectedNodeId = targetNodeId;
        selectedEdgeId = null;
      } else if (targetEdgeId) {
        state.selectedNodeId = null;
        selectedEdgeId = targetEdgeId;
      } else {
        state.selectedNodeId = null;
        selectedEdgeId = null;
      }
      syncUi();
    }
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (isUiOverlayOpen() || state.viewMode !== 'network') return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    camera.zoomAtScreenPoint(factor, sx, sy);
  },
  { passive: false },
);

function isMovementKey(key: string): string | null {
  switch (key) {
    case 'w':
    case 'W':
    case 'ArrowUp':
      return 'up';
    case 's':
    case 'S':
    case 'ArrowDown':
      return 'down';
    case 'a':
    case 'A':
    case 'ArrowLeft':
      return 'left';
    case 'd':
    case 'D':
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Alt') {
    e.preventDefault();
    if (!state.altHeld) {
      state.altHeld = true;
      syncUi();
    }
    return;
  }

  if (e.key === 'Tab') {
    e.preventDefault();
    if (!isUiOverlayOpen() && !e.repeat) {
      const nextView = state.viewMode === 'network' ? 'town' : 'network';
      switchView(nextView);
    }
    return;
  }

  if (state.titleMenuOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      titleMenu.closeSubpanel(state);
    }
    return;
  }

  if (state.introOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      modals.skipIntro(state);
      return;
    }
    if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      modals.advanceIntro(state);
    }
    return;
  }

  if (state.welcomeOpen) {
    if ((e.key === 'Escape' || e.key === 'Enter' || e.code === 'Space') && !e.repeat) {
      e.preventDefault();
      modals.closeWelcome(state);
    }
    return;
  }

  if (state.playerAppOpen) {
    if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault();
      modals.closePlayerApp(state);
    }
    return;
  }

  // En pausa el menú de pausa tiene el foco: solo P o Esc reanudan.
  if (state.paused) {
    if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && !e.repeat) {
      state.paused = false;
      syncUi();
    }
    return;
  }

  if (e.key === 'Escape') {
    if (state.activeDialogue) {
      state.activeDialogue = null;
      syncUi();
      return;
    }
    if (state.carlitosPcOpen) {
      state.carlitosPcOpen = false;
      syncUi();
      return;
    }
    if (modals.isLogisticsTreeOpen()) {
      modals.closeLogisticsTree(state);
      syncUi();
      return;
    }
    if (state.graphModalOpen) {
      state.graphModalOpen = false;
      syncUi();
      return;
    }
    if (state.characterMenuOpen) {
      state.characterMenuOpen = false;
      syncUi();
      return;
    }
    if (
      state.viewMode === 'network' &&
      (state.selectedEdgeStartNodeId || state.selectedNodeId || selectedEdgeId || state.altLocked)
    ) {
      cancelDraftEdge();
      state.selectedNodeId = null;
      selectedEdgeId = null;
      state.altLocked = false;
      syncUi();
      return;
    }
    if (!e.repeat) {
      e.preventDefault();
      state.paused = true;
      clearHeldInputs();
      syncUi();
    }
    return;
  }

  if (state.activeDialogue && !e.repeat) {
    const dlg = state.activeDialogue;
    let optIdx = -1;
    if (e.key === '1') optIdx = 0;
    else if (e.key === '2') optIdx = 1;
    else if (e.key === '3') optIdx = 2;
    else if (e.key === 'Enter' || e.key === 'e' || e.key === 'E') optIdx = 0;

    if (optIdx >= 0 && dlg.options[optIdx]) {
      applyDialogueOption(state, dlg.options[optIdx].id);
      if (isUiOverlayOpen()) clearHeldInputs();
      saveGameState(state);
      syncUi();
    }
    return;
  }

  if (state.carlitosPcOpen || modals.isLogisticsTreeOpen()) {
    if ((e.key === 'l' || e.key === 'L') && !e.repeat && modals.isLogisticsTreeOpen()) {
      modals.closeLogisticsTree(state);
      syncUi();
    }
    return;
  }

  if (e.key === 'F9' && !e.repeat) {
    e.preventDefault();
    state.debugMode = !state.debugMode;
    syncUi();
    return;
  }

  if ((e.key === 'f' || e.key === 'F') && !e.repeat) {
    if (!state.graphModalOpen) {
      state.characterMenuOpen = !state.characterMenuOpen;
      if (state.characterMenuOpen) {
        clearHeldInputs();
      }
      syncUi();
    }
    return;
  }

  if (state.characterMenuOpen) {
    return;
  }

  if ((e.key === 'g' || e.key === 'G') && !e.repeat) {
    state.graphModalOpen = !state.graphModalOpen;
    if (state.graphModalOpen) {
      clearHeldInputs();
    }
    syncUi();
    return;
  }

  if (state.graphModalOpen) {
    return;
  }

  const moveDir = isMovementKey(e.key);
  if (moveDir && (state.viewMode === 'town' || state.viewMode === 'interior')) {
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
    }
    heldMoveKeys.add(moveDir);
    return;
  }

  if (e.code === 'Space' && state.viewMode === 'network' && !isUiOverlayOpen()) {
    e.preventDefault();
    spaceHeld = true;
    updateCanvasCursor();
    return;
  }

  if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
    if (!isUiOverlayOpen()) {
      const nextView = state.viewMode === 'network' ? 'town' : 'network';
      switchView(nextView);
    }
    return;
  }

  if ((e.key === 'e' || e.key === 'E') && !e.repeat) {
    triggerPrimaryInteract();
    return;
  }

  if ((e.key === 'p' || e.key === 'P') && !e.repeat) {
    state.paused = !state.paused;
    syncUi();
    return;
  }

  if ((e.key === 'l' || e.key === 'L') && !e.repeat) {
    if (!isUiOverlayOpen()) {
      modals.openLogisticsTree(state);
      clearHeldInputs();
      syncUi();
    }
    return;
  }

  if (state.viewMode !== 'network') {
    if (!e.repeat && e.key >= '1' && e.key <= '6') {
      hud.selectHotbarSlot(Number(e.key) - 1);
      syncUi();
    }
    return;
  }

  if (e.key === 'Backspace' && state.selectedEdgeStartNodeId) {
    e.preventDefault();
    if (state.draftEdgePath.length > 1) {
      state.draftEdgePath.pop();
    } else {
      cancelDraftEdge();
    }
    syncUi();
    return;
  }

  switch (e.key) {
    case '1':
      setTool('dryer');
      break;
    case '2':
      setTool('packer');
      break;
    case '3':
      setTool('trail');
      break;
    case '4':
      setTool('delete');
      break;
    case '0':
    case 's':
    case 'S':
      setTool('select');
      break;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Alt') {
    state.altHeld = false;
    syncUi();
  }
  const moveDir = isMovementKey(e.key);
  if (moveDir) {
    heldMoveKeys.delete(moveDir);
  }
  if (e.code === 'Space') {
    spaceHeld = false;
    updateCanvasCursor();
  }
});

window.addEventListener('blur', () => {
  state.altHeld = false;
  clearHeldInputs();
  syncUi();
});

window.addEventListener('resize', () => {
  fitCamera();
});

window.addEventListener('beforeunload', () => saveGameState(state));

fitCamera();
syncUi();

let lastTime = performance.now();
let elapsedSec = 0;
let lastNearbyKey = '';
let moveSaveAccum = 0;
let wasMovingPrevFrame = false;

function getMovementVector(): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  if (heldMoveKeys.has('left')) dx -= 1;
  if (heldMoveKeys.has('right')) dx += 1;
  if (heldMoveKeys.has('up')) dy -= 1;
  if (heldMoveKeys.has('down')) dy += 1;
  return { dx, dy };
}

function frame(now: number): void {
  try {
    const dt = Math.max(0, Math.min(0.1, (now - lastTime) / 1000));
    lastTime = now;

    if (!state.paused) {
      elapsedSec += dt;
    }

    if (!isUiOverlayOpen()) {
      if (state.viewMode === 'town') {
        const { dx, dy } = getMovementVector();
        const townMove = moveTownPlayer(state, dx, dy, dt);
        if (townMove.exitedToMap) {
          lastNearbyKey = '';
          switchView('network');
          fitCamera();
          saveGameState(state);
        } else {
          let policeUpdatedHud = false;
          if (!state.paused) {
            const prevSuspicion = state.town.suspicion;
            updateTownPolice(state, dt);
            policeUpdatedHud = state.town.suspicion !== prevSuspicion;
          }
          const nearbyId = getNearbyTownInteraction(state)?.id ?? '';
          const key = `town:${nearbyId}`;
          if (key !== lastNearbyKey || policeUpdatedHud) {
            lastNearbyKey = key;
            hud.update(state);
          }
        }
      } else if (state.viewMode === 'interior') {
        const { dx, dy } = getMovementVector();
        const moveRes = moveInteriorPlayer(state, dx, dy, dt);
        if (moveRes.exited) {
          lastNearbyKey = '';
          saveGameState(state);
          syncUi();
        } else {
          const stationId = getNearbyInteriorStation(state)?.id ?? '';
          const key = `interior:${stationId}`;
          if (key !== lastNearbyKey) {
            lastNearbyKey = key;
            hud.update(state);
          }
        }
      } else if (lastNearbyKey !== 'network') {
        lastNearbyKey = 'network';
      }

      const movingNow =
        (state.viewMode === 'town' && state.town.isMoving) ||
        (state.viewMode === 'interior' && Boolean(state.interior?.isMoving));
      if (movingNow) {
        moveSaveAccum += dt;
        if (moveSaveAccum >= 1.5) {
          moveSaveAccum = 0;
          saveGameState(state);
        }
      } else if (wasMovingPrevFrame) {
        moveSaveAccum = 0;
        saveGameState(state);
      }
      wasMovingPrevFrame = movingNow;
    }

    if (state.titleMenuOpen) {
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
      renderTitleScene(ctx, canvas, elapsedSec);
      return;
    }

    const cycleFinished = advanceSimulation(state, dt);
    if (cycleFinished) {
      saveGameState(state);
      syncUi();
    }

    if (state.viewMode === 'town') {
      townRenderer.render(ctx, canvas, state, sprites, elapsedSec);
    } else if (state.viewMode === 'interior') {
      interiorRenderer.render(ctx, canvas, state, sprites, elapsedSec);
    } else {
      networkRenderer.render(ctx, canvas, camera, state, hover, elapsedSec, sprites, selectedEdgeId);
    }

    // Velo nocturno (en interiores a la mitad; el mapa de red mantiene iluminación estable).
    if (state.viewMode !== 'network') {
      const hour = getHourOfDay(state.cycleCount, state.cycleProgress / state.cycleDuration);
      const darkness = getNightDarkness(hour) * (state.viewMode === 'interior' ? 0.5 : 1);
      if (darkness > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `rgba(8, 12, 40, ${darkness})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
    }
  } finally {
    requestAnimationFrame(frame);
  }
}

requestAnimationFrame(frame);
