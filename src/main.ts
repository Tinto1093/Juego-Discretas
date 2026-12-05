import './ui/styles.css';
import { Camera2D } from './render/camera';
import { InteriorRenderer } from './render/interiorRenderer';
import { GameRenderer, type HoverState } from './render/renderer';
import { SpriteRegistry } from './render/spriteRegistry';
import { TownRenderer } from './render/townRenderer';
import {
  advanceSimulation,
  deleteEdge,
  deleteNode,
  getNodeAtCell,
  getNodeById,
  placeEdge,
  placeNode,
  resetGameState,
} from './simulation/engine';
import {
  enterInterior,
  exitInterior,
  getNearbyInteriorStation,
  interactInInterior,
  moveInteriorPlayer,
} from './simulation/interiors';
import { getCell, tileCenterPx } from './simulation/map';
import { createInitialGameState, type ToolMode } from './simulation/state';
import {
  applyDialogueOption,
  getNearbyTownInteraction,
  interactInTown,
  moveTownPlayer,
} from './simulation/town';
import { HudController } from './ui/hud';
import { ModalController } from './ui/modals';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const state = createInitialGameState();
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

function updateCanvasCursor(): void {
  if (state.viewMode !== 'network') {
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

function syncUi(): void {
  updateCanvasCursor();
  hud.update(state);
  modals.update(state);
}

function switchView(target: 'town' | 'network'): void {
  if (state.viewMode === 'interior') {
    state.interior = null;
  }
  state.viewMode = target;
  state.previousViewMode = target;
  isPanning = false;
  panInSelectMode = false;
  heldMoveKeys.clear();
  if (target === 'network') {
    state.statusMessage =
      state.analysis.connected
        ? 'Mapa de red logística: optimiza rutas (Alt), mejora nodos (E) o vuelve al pueblo (Tab).'
        : 'Mapa de red logística: coloca Bosque (s), Secadero, Empaque y Mercado (t) y conéctalos.';
  } else {
    state.statusMessage =
      'Vista del pueblo: camina con WASD/Flechas e interactúa con E.';
  }
  syncUi();
}

function isUiOverlayOpen(): boolean {
  return state.carlitosPcOpen || state.graphModalOpen || state.activeDialogue !== null;
}

function triggerPrimaryInteract(): void {
  if (isUiOverlayOpen()) return;

  if (state.viewMode === 'town') {
    const res = interactInTown(state);
    if (res.handled) {
      syncUi();
    }
    return;
  }

  if (state.viewMode === 'interior') {
    const res = interactInInterior(state);
    if (res.handled) {
      syncUi();
    }
    return;
  }

  if (state.viewMode === 'network' && state.selectedNodeId) {
    const node = getNodeById(state, state.selectedNodeId);
    if (node) {
      enterInterior(state, node.kind, node.id);
      syncUi();
    }
  }
}

hud = new HudController(hudRoot, {
  onSwitchView: (view) => {
    if (isUiOverlayOpen()) return;
    switchView(view);
  },
  onContextualEnterExit: () => {
    if (isUiOverlayOpen()) return;
    if (state.viewMode === 'interior') {
      exitInterior(state);
      syncUi();
      return;
    }
    triggerPrimaryInteract();
  },
  onSelectTool: (tool) => setTool(tool),
  onTogglePause: () => {
    state.paused = !state.paused;
    syncUi();
  },
  onToggleSpeed: () => {
    state.speedMultiplier = state.speedMultiplier === 1 ? 2 : 1;
    syncUi();
  },
  onToggleGraphModal: () => {
    if (state.carlitosPcOpen || state.activeDialogue) return;
    state.graphModalOpen = !state.graphModalOpen;
    syncUi();
  },
  onFitView: () => fitCamera(),
  onReset: () => {
    resetGameState(state);
    heldMoveKeys.clear();
    isPanning = false;
    panInSelectMode = false;
    fitCamera();
    syncUi();
  },
});

modals = new ModalController(hudRoot, sprites, {
  onStateChanged: () => syncUi(),
  onShowAltInNetwork: () => {
    state.graphModalOpen = false;
    state.altLocked = true;
    if (state.viewMode !== 'network') {
      switchView('network');
    } else {
      syncUi();
    }
  },
});

function setTool(tool: ToolMode): void {
  state.activeTool = tool;
  state.selectedEdgeStartNodeId = null;
  syncUi();
}

const hover: HoverState = {
  cell: null,
  nodeId: null,
  edgeId: null,
  worldPos: null,
};

let isPanning = false;
let panLastX = 0;
let panLastY = 0;
let panStartX = 0;
let panStartY = 0;
let panInSelectMode = false;
let panDownNodeId: string | null = null;
let spaceHeld = false;
const heldMoveKeys = new Set<string>();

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

  let hitNodeId = null;
  for (const node of state.nodes) {
    const c = tileCenterPx(node.col, node.row, state.map.tileSize);
    if (Math.hypot(world.x - c.x, world.y - c.y) <= 22) {
      hitNodeId = node.id;
      break;
    }
  }
  if (!hitNodeId && hover.cell) {
    hitNodeId = getNodeAtCell(state, hover.cell.col, hover.cell.row)?.id ?? null;
  }

  hover.nodeId = hitNodeId;
  hover.edgeId = hitNodeId ? null : networkRenderer.hitTestEdge(world.x, world.y, 13 / camera.zoom);
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (isUiOverlayOpen() || state.viewMode !== 'network') return;

  updateHoverFromMouse(e.clientX, e.clientY);

  // Pan con botón derecho, rueda presionada, Espacio o modo Mover/Seleccionar
  if (e.button === 1 || e.button === 2 || spaceHeld || state.activeTool === 'select') {
    isPanning = true;
    panLastX = e.clientX;
    panLastY = e.clientY;
    panStartX = e.clientX;
    panStartY = e.clientY;
    panInSelectMode = e.button === 0 && !spaceHeld && state.activeTool === 'select';
    panDownNodeId = hover.nodeId;
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (e.button !== 0) return;

  const tool = state.activeTool;

  if (tool === 'source' || tool === 'dryer' || tool === 'packer' || tool === 'market') {
    if (hover.cell) {
      placeNode(state, tool, hover.cell.col, hover.cell.row);
      syncUi();
    }
    return;
  }

  if (tool === 'trail') {
    if (!hover.nodeId) {
      state.selectedEdgeStartNodeId = null;
      syncUi();
      return;
    }

    if (!state.selectedEdgeStartNodeId) {
      state.selectedEdgeStartNodeId = hover.nodeId;
      syncUi();
    } else if (state.selectedEdgeStartNodeId === hover.nodeId) {
      state.selectedEdgeStartNodeId = null;
      syncUi();
    } else {
      const fromId = state.selectedEdgeStartNodeId;
      const res = placeEdge(state, fromId, hover.nodeId, 'trail');
      state.selectedEdgeStartNodeId = res.ok ? null : fromId;
      syncUi();
    }
    return;
  }

  if (tool === 'delete') {
    if (hover.nodeId) {
      deleteNode(state, hover.nodeId);
      syncUi();
    } else if (hover.edgeId) {
      deleteEdge(state, hover.edgeId);
      syncUi();
    }
  }
});

canvas.addEventListener('dblclick', (e) => {
  if (isUiOverlayOpen() || state.viewMode !== 'network') return;
  updateHoverFromMouse(e.clientX, e.clientY);
  if (hover.nodeId) {
    const node = getNodeById(state, hover.nodeId);
    if (node) {
      state.selectedNodeId = node.id;
      enterInterior(state, node.kind, node.id);
      syncUi();
    }
  }
});

window.addEventListener('mousemove', (e) => {
  if (state.viewMode !== 'network') return;
  if (isPanning) {
    camera.panBy(e.clientX - panLastX, e.clientY - panLastY);
    panLastX = e.clientX;
    panLastY = e.clientY;
    return;
  }
  updateHoverFromMouse(e.clientX, e.clientY);
});

window.addEventListener('mouseup', (e) => {
  if (isPanning) {
    const movedPx = Math.hypot(e.clientX - panStartX, e.clientY - panStartY);
    const shouldSelect = panInSelectMode && movedPx < 5;
    const targetNodeId = panDownNodeId;

    isPanning = false;
    panInSelectMode = false;
    panDownNodeId = null;
    updateCanvasCursor();

    if (shouldSelect && state.viewMode === 'network' && !isUiOverlayOpen()) {
      state.selectedNodeId = targetNodeId;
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
    if (state.graphModalOpen) {
      state.graphModalOpen = false;
      syncUi();
      return;
    }
    if (state.viewMode === 'interior') {
      exitInterior(state);
      syncUi();
      return;
    }
    state.selectedEdgeStartNodeId = null;
    state.selectedNodeId = null;
    state.altLocked = false;
    syncUi();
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
      syncUi();
    }
    return;
  }

  if (state.carlitosPcOpen) {
    return;
  }

  if ((e.key === 'g' || e.key === 'G') && !e.repeat) {
    state.graphModalOpen = !state.graphModalOpen;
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

  if (e.code === 'Space' && state.viewMode === 'network') {
    e.preventDefault();
    spaceHeld = true;
    updateCanvasCursor();
    return;
  }

  if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
    const nextView = state.viewMode === 'network' ? 'town' : 'network';
    switchView(nextView);
    return;
  }

  if ((e.key === 'e' || e.key === 'E') && !e.repeat) {
    triggerPrimaryInteract();
    return;
  }

  if (e.key === 'p' || e.key === 'P') {
    state.paused = !state.paused;
    syncUi();
    return;
  }

  if (state.viewMode !== 'network') {
    return;
  }

  switch (e.key) {
    case '1':
      setTool('source');
      break;
    case '2':
      setTool('dryer');
      break;
    case '3':
      setTool('packer');
      break;
    case '4':
      setTool('market');
      break;
    case '5':
      setTool('trail');
      break;
    case '6':
      setTool('delete');
      break;
    case '0':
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
  spaceHeld = false;
  isPanning = false;
  panInSelectMode = false;
  panDownNodeId = null;
  heldMoveKeys.clear();
  syncUi();
});

window.addEventListener('resize', () => {
  fitCamera();
});

fitCamera();
syncUi();

let lastTime = performance.now();
let elapsedSec = 0;
let lastNearbyKey = '';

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
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (!state.paused) {
    elapsedSec += dt;
  }

  if (!isUiOverlayOpen()) {
    if (state.viewMode === 'town') {
      const { dx, dy } = getMovementVector();
      moveTownPlayer(state, dx, dy, dt);
      const nearbyId = getNearbyTownInteraction(state)?.id ?? '';
      const key = `town:${nearbyId}`;
      if (key !== lastNearbyKey) {
        lastNearbyKey = key;
        hud.update(state);
      }
    } else if (state.viewMode === 'interior') {
      const { dx, dy } = getMovementVector();
      const moveRes = moveInteriorPlayer(state, dx, dy, dt);
      if (moveRes.exited) {
        lastNearbyKey = '';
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
  }

  const cycleFinished = advanceSimulation(state, dt);
  if (cycleFinished) {
    syncUi();
  }

  if (state.viewMode === 'town') {
    townRenderer.render(ctx, canvas, state, sprites, elapsedSec);
  } else if (state.viewMode === 'interior') {
    interiorRenderer.render(ctx, canvas, state, sprites, elapsedSec);
  } else {
    networkRenderer.render(ctx, canvas, camera, state, hover, elapsedSec, sprites);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
