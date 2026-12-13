import { TERRAIN_WEIGHTS, type EdgeId, type EdgeKind, type NodeId, type TerrainType } from '../core/graph';
import type { HoverState } from '../render/renderer';
import { SpriteRegistry, type SpriteId } from '../render/spriteRegistry';
import {
  EDGE_SPECS,
  INITIAL_BUDGET,
  MAX_NODE_UPGRADE_LEVEL,
  NODE_CAPACITY_UPGRADE_BASE_COST,
  NODE_QUALITY_UPGRADE_BASE_COST,
  NODE_SPECS,
  RESTAURANT_UNLOCK_REPUTATION,
  getDayNumber,
  getHourOfDay,
  formatClock,
} from '../simulation/constants';
import {
  canPlaceNode,
  getEdgeRepairCost,
  getEdgeUpgradeCost,
  getEffectiveEdgeCapacity,
  getNextEdgeUpgradeKind,
  getNodeAtCell,
  getNodeById,
  isValidStageLink,
} from '../simulation/engine';
import { computeLogisticsEffects } from '../simulation/logisticsTree';
import { getBiomeBonusForNode, getCell, getMushroomSpecForTerrain } from '../simulation/map';
import { getActiveMission } from '../simulation/missions';
import { type GameState, type SimEdge, type SimNode, type ToolMode } from '../simulation/state';
import { WEB_DAG_NODES } from '../simulation/webTree';

export type HoverTarget = HoverState;

export interface HudCallbacks {
  onToggleMap: () => void;
  onOpenCharacterMenu: () => void;
  onOpenLogisticsTree: () => void;
  onSelectTool: (tool: ToolMode) => void;
  onTogglePause: () => void;
  onDebugAction: (
    action: 'graph' | 'money' | 'dag' | 'step' | 'rep' | 'alt' | 'tp_town' | 'tp_pollito' | 'reset',
  ) => void;
  onFitView: () => void;
  onUpgradeNode: (nodeId: NodeId, stat: 'quality' | 'capacity') => void;
  onEnterNode: (nodeId: NodeId) => void;
  onUpgradeEdge: (edgeId: EdgeId, nextKind: EdgeKind) => void;
  onRepairEdge: (edgeId: EdgeId) => void;
  onClearSelection: () => void;
}

interface ToolDef {
  id: ToolMode;
  key?: string;
  label: string;
  cost?: string;
  group: 'build' | 'edit';
  iconSvg: string;
}

const PAUSE_ICON_SVG = `<svg class="hud-pause-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor"/></svg>`;
const PLAY_ICON_SVG = `<svg class="hud-pause-icon" viewBox="0 0 16 16" aria-hidden="true"><polygon points="4,2 14,8 4,14" fill="currentColor"/></svg>`;

export interface VisibleHudKpis {
  day: boolean;
  budget: boolean;
  reputation: boolean;
  suspicion: boolean;
}

/** Determina qué KPIs del HUD deben mostrarse según el avance del jugador. */
export function getVisibleHudKpis(state: GameState): VisibleHudKpis {
  return {
    day: true,
    budget:
      state.tutorialStep !== 'talk_carlitos' ||
      state.budget !== INITIAL_BUDGET ||
      state.town.rawMushrooms > 0 ||
      state.totalRevenue > 0 ||
      state.unlockedWebNodes.length > 0 ||
      state.unlockedLogisticsNodes.length > 0,
    reputation:
      state.town.registeredOrders > 0 ||
      state.town.manualDispatches > 0 ||
      state.reviews.length > 0 ||
      state.totalDelivered > 0 ||
      Math.abs(state.reputation - 2.0) > 0.001,
    suspicion:
      state.town.suspicion > 0 ||
      state.town.manualDispatches > 0 ||
      state.town.houseHeat > 0 ||
      state.news.length > 0,
  };
}

const TOOL_ICONS = {
  dryer: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 7h12v7H2V7zm2 2v3h8V9H4zM5 2h2v3H5V2zm4 0h2v3H9V2z"/></svg>`,
  packer: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 4l6-2 6 2v8l-6 2-6-2V4zm2 1.2v5.4l3.5 1.2V6.4L4 5.2zm8 0L8.5 6.4v5.4L12 10.6V5.2z"/></svg>`,
  trail: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 11a2 2 0 110 4 2 2 0 010-4zm12-8a2 2 0 110 4 2 2 0 010-4zM3.5 12.2l6.8-6.8-1.4-1.4L13.5 3 12.5 7.6l-1.2-1.2-6.8 6.8-1-1z"/></svg>`,
  select: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7 1h2v3h1.5L8 6.5 5.5 4H7V1zm0 14h2v-3h1.5L8 9.5 5.5 12H7v3zM1 7v2h3v1.5L6.5 8 4 5.5V7H1zm14 0v2h-3v1.5L9.5 8 12 5.5V7h3z"/></svg>`,
  delete: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 2h6v1h3v2H2V3h3V2zm-1 4h8l-.8 8H4.8L4 6zm2.5 2v4h1.2V8H6.5zm2.8 0v4h1.2V8H9.3z"/></svg>`,
  logistics: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7 2h2v3H7V2zm-5 9h3v3H2v-3zm4.5 0h3v3h-3v-3zm4.5 0h3v3h-3v-3zM7.5 5v2H3v4h1V8h3.5v3h1V8H12v3h1V7H8.5V5h-1z"/></svg>`,
  center: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7 1h2v2.1A5 5 0 0112.9 7H15v2h-2.1A5 5 0 019 12.9V15H7v-2.1A5 5 0 013.1 9H1V7h2.1A5 5 0 017 3.1V1zm1 4a3 3 0 100 6 3 3 0 000-6z"/></svg>`,
  menu: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 3h12v2H2V3zm0 4h12v2H2V7zm0 4h8v2H2v-2z"/></svg>`,
};

const TOOLS: ToolDef[] = [
  { id: 'dryer', key: '1', label: '+ Secadero', cost: `$${NODE_SPECS.dryer.cost}`, group: 'build', iconSvg: TOOL_ICONS.dryer },
  { id: 'packer', key: '2', label: '+ Empaque', cost: `$${NODE_SPECS.packer.cost}`, group: 'build', iconSvg: TOOL_ICONS.packer },
  { id: 'trail', key: '3', label: '+ Trazar Ruta', group: 'build', iconSvg: TOOL_ICONS.trail },
  { id: 'select', key: 'S', label: 'Mover', group: 'edit', iconSvg: TOOL_ICONS.select },
  { id: 'delete', key: '4', label: 'Borrar', group: 'edit', iconSvg: TOOL_ICONS.delete },
];

const BIOME_LABELS: Record<TerrainType, string> = {
  meadow: 'Pradera',
  forest: 'Bosque',
  desert: 'Desierto',
  swamp: 'Pantano',
  mountain: 'Montaña',
  road: 'Carretera',
};

const EDGE_UPGRADE_LABELS: Record<EdgeKind, string> = {
  trail: 'Sendero',
  road: 'Carretera',
  bridge: 'Puente',
  drone: 'Dron',
};

const GENERIC_STATUS_PREFIXES = [
  'Mapa de Red:',
  'Estás en Pueblo',
  'Entraste a Pueblo',
  'Llegaste a Finca',
  'Habla con Carlitos en Pueblo',
  '¡Finca de Polla Joven descubierta!',
];

const NETWORK_ERROR_PREFIXES = [
  'Presupuesto insuficiente',
  'Fuera de los límites',
  'Esa celda ya tiene',
  'La mercancía sale',
  'El Mercado (t)',
  'El Proveedor (s)',
  'Los hongos del Proveedor',
  'El producto seco',
  'Conexión logística no válida',
  'No se puede conectar ',
  'La ruta ',
  'No se permiten auto-lazos',
  'Selecciona dos nodos',
  'Máximo ',
  'No puedes borrar',
  'No puedes eliminar',
  'No se pudo',
  'Requiere ',
  'Ya está ',
  'Ruta ya ',
  'Ruta no encontrada',
  'Esa ruta ya',
  'Desbloquea "',
];

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly sprites?: SpriteRegistry;

  private kpiCardBudget!: HTMLElement;
  private kpiCardReputation!: HTMLElement;
  private kpiCardSuspicion!: HTMLElement;
  private kpiBudget!: HTMLElement;
  private kpiReputation!: HTMLElement;
  private kpiSuspicion!: HTMLElement;
  private kpiDay!: HTMLElement;
  private kpiVisibilityInitialized = false;
  private revealedKpis = new Set<'budget' | 'reputation' | 'suspicion'>();
  private lastPausedState: boolean | null = null;

  private missionTitleEl!: HTMLElement;
  private missionDescEl!: HTMLElement;
  private missionsBoxEl!: HTMLElement;
  private tileTooltipEl!: HTMLElement;
  private lastTooltipSig = '';

  private pauseBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  private debugBarEl!: HTMLElement;
  private newsEl!: HTMLElement;
  private bellBtn!: HTMLButtonElement;
  private paperEl!: HTMLElement;
  private lastNewsSig: string | null = null;
  private seenNewsCount = 0;
  private lastPaperDay: number | null = null;
  private lastState: GameState | null = null;

  private networkFeedbackEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private hotbarEl!: HTMLElement;
  private hotbarLabelEl!: HTMLElement;
  private hotbarSlotsEl!: HTMLElement;
  private selectedHotbarSlot = 0;
  private lastHotbarSig = '';
  private buildPanelEl!: HTMLElement;
  private altLegend!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private logisticsBtn!: HTMLButtonElement;
  private toolButtons = new Map<ToolMode, HTMLButtonElement>();
  private lastInspectorSig = '';

  constructor(root: HTMLElement, callbacks: HudCallbacks, sprites?: SpriteRegistry) {
    this.root = root;
    this.callbacks = callbacks;
    this.sprites = sprites;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = '';
    this.root.dataset.view = 'town';

    const topRow = document.createElement('div');
    topRow.className = 'hud-top-row';

    // Arriba izquierda: 4 KPIs + Caja de Misiones grande debajo (sin minimapa)
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-top-left';

    const topLeftRow = document.createElement('div');
    topLeftRow.className = 'hud-top-left-row';

    const kpis = document.createElement('div');
    kpis.className = 'hud-kpis';
    kpis.innerHTML = `
      <div class="kpi" id="kpi-card-day"><span class="kpi-label">Jornada</span><span class="kpi-value" id="kpi-day">Día 1</span></div>
      <div class="kpi kpi-hidden" id="kpi-card-budget"><span class="kpi-label">Dinero</span><span class="kpi-value" id="kpi-budget">$0</span></div>
      <div class="kpi kpi-hidden" id="kpi-card-reputation"><span class="kpi-label">Reputación</span><span class="kpi-value" id="kpi-reputation">2.0★</span></div>
      <div class="kpi kpi-hidden" id="kpi-card-suspicion"><span class="kpi-label">Sospecha</span><span class="kpi-value" id="kpi-suspicion">0%</span></div>
    `;

    topLeftRow.append(kpis);

    this.missionsBoxEl = document.createElement('div');
    this.missionsBoxEl.className = 'hud-missions-box';
    const missionsHeader = document.createElement('div');
    missionsHeader.className = 'hud-missions-header';
    missionsHeader.textContent = 'Misiones';
    this.missionTitleEl = document.createElement('div');
    this.missionTitleEl.className = 'hud-mission-title';
    this.missionDescEl = document.createElement('div');
    this.missionDescEl.className = 'hud-mission-desc';
    this.missionsBoxEl.append(missionsHeader, this.missionTitleEl, this.missionDescEl);

    this.tileTooltipEl = document.createElement('div');
    this.tileTooltipEl.className = 'hud-tile-tooltip';

    topLeft.append(topLeftRow, this.missionsBoxEl);

    // Arriba derecha: Pausa + [F] Menú + Debug bar opcional (solo con F9)
    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';

    const topControls = document.createElement('div');
    topControls.className = 'hud-top-controls';

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'btn hud-top-btn hud-pause-btn';
    this.pauseBtn.innerHTML = PAUSE_ICON_SVG;
    this.pauseBtn.title = 'Pausa [Esc / P]';
    this.pauseBtn.setAttribute('aria-label', 'Pausa');
    this.pauseBtn.onclick = () => {
      this.pauseBtn.blur();
      this.callbacks.onTogglePause();
    };

    this.menuBtn = document.createElement('button');
    this.menuBtn.type = 'button';
    this.menuBtn.className = 'btn hud-top-btn';
    this.menuBtn.textContent = '[F] Menú';
    this.menuBtn.title = 'Abrir menú de personaje [F]';
    this.menuBtn.onclick = () => {
      this.menuBtn.blur();
      this.callbacks.onOpenCharacterMenu();
    };

    this.bellBtn = document.createElement('button');
    this.bellBtn.type = 'button';
    this.bellBtn.className = 'btn hud-top-btn hud-bell-btn';
    this.bellBtn.textContent = '🔔';
    this.bellBtn.setAttribute('aria-label', 'Noticias del imperio');
    this.bellBtn.onclick = () => {
      this.bellBtn.blur();
      if (this.lastState) this.toggleNewsDropdown(this.lastState);
    };

    topControls.append(this.bellBtn, this.menuBtn, this.pauseBtn);

    this.debugBarEl = document.createElement('div');
    this.debugBarEl.className = 'debug-bar';
    const debugButtons: Array<{ label: string; action: Parameters<HudCallbacks['onDebugAction']>[0] }> = [
      { label: 'Red de Prueba', action: 'graph' },
      { label: '+$5000', action: 'money' },
      { label: `DAG ${WEB_DAG_NODES.length}/${WEB_DAG_NODES.length}`, action: 'dag' },
      { label: '+1 Ciclo', action: 'step' },
      { label: 'Rep 4.5★', action: 'rep' },
      { label: 'Capa Alt', action: 'alt' },
      { label: 'Ir: Pueblo Capicúa', action: 'tp_town' },
      { label: 'Ir: Polla Joven', action: 'tp_pollito' },
      { label: 'Reiniciar partida', action: 'reset' },
    ];
    for (const d of debugButtons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn debug-action-btn';
      b.textContent = d.label;
      b.onclick = () => {
        b.blur();
        this.callbacks.onDebugAction(d.action);
      };
      this.debugBarEl.appendChild(b);
    }

    // Panel de noticias del imperio (lo más reciente arriba)
    this.newsEl = document.createElement('div');
    this.newsEl.className = 'hud-news';
    this.newsEl.setAttribute('aria-live', 'polite');

    this.paperEl = document.createElement('div');
    this.paperEl.className = 'newspaper';
    this.paperEl.setAttribute('role', 'dialog');

    topRight.append(topControls, this.newsEl, this.debugBarEl);
    topRow.append(topLeft, topRight);

    // Parte inferior (solo vista Red)
    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    this.networkFeedbackEl = document.createElement('div');
    this.networkFeedbackEl.className = 'hud-network-feedback';

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'toolbar';

    const buildGroup = document.createElement('div');
    buildGroup.className = 'toolbar-group toolbar-group-build';
    const buildTag = document.createElement('span');
    buildTag.className = 'toolbar-group-tag';
    buildTag.textContent = 'Construcción';
    buildGroup.appendChild(buildTag);

    const editGroup = document.createElement('div');
    editGroup.className = 'toolbar-group toolbar-group-edit';

    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tool-btn${tool.group === 'build' ? ' tool-btn-build' : ''}${tool.id === 'delete' ? ' delete' : ''}`;
      btn.innerHTML = `
        ${tool.iconSvg}
        ${tool.key ? `<span class="tool-key">${tool.key}</span>` : ''}
        <span>${tool.label}</span>
        ${tool.cost ? `<span class="tool-cost">${tool.cost}</span>` : ''}
      `;
      btn.onclick = () => {
        btn.blur();
        this.callbacks.onSelectTool(tool.id);
      };
      this.toolButtons.set(tool.id, btn);
      if (tool.group === 'build') {
        buildGroup.appendChild(btn);
      } else {
        editGroup.appendChild(btn);
      }
    }

    const utilGroup = document.createElement('div');
    utilGroup.className = 'toolbar-group toolbar-group-util';
    const utilTag = document.createElement('span');
    utilTag.className = 'toolbar-group-tag util';
    utilTag.textContent = 'Mapa';
    utilGroup.appendChild(utilTag);

    this.logisticsBtn = document.createElement('button');
    this.logisticsBtn.type = 'button';
    this.logisticsBtn.className = 'tool-btn tool-btn-compact tool-btn-logistics';
    this.logisticsBtn.title = 'Abrir Árbol de Progresión [L]';
    this.logisticsBtn.innerHTML = `${TOOL_ICONS.logistics}<span>Progresión [L]</span>`;
    this.logisticsBtn.onclick = () => {
      this.logisticsBtn.blur();
      this.callbacks.onOpenLogisticsTree();
    };

    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'tool-btn tool-btn-compact';
    fitBtn.title = 'Centrar cámara en el mapa';
    fitBtn.innerHTML = `${TOOL_ICONS.center}<span>Centrar</span>`;
    fitBtn.onclick = () => {
      fitBtn.blur();
      this.callbacks.onFitView();
    };

    utilGroup.append(this.logisticsBtn, fitBtn);
    // Construcción y edición: panel vertical a la derecha; abajo solo quedan las utilidades del mapa.
    this.buildPanelEl = document.createElement('div');
    this.buildPanelEl.className = 'hud-build-panel';
    this.buildPanelEl.append(buildGroup, editGroup);
    this.toolbarEl.append(utilGroup);

    this.hotbarEl = document.createElement('div');
    this.hotbarEl.className = 'hud-hotbar';
    this.hotbarEl.setAttribute('role', 'toolbar');
    this.hotbarEl.setAttribute('aria-label', 'Barra de inventario');
    this.hotbarLabelEl = document.createElement('div');
    this.hotbarLabelEl.className = 'hud-hotbar-label';
    this.hotbarSlotsEl = document.createElement('div');
    this.hotbarSlotsEl.className = 'hud-hotbar-slots';
    this.hotbarEl.append(this.hotbarLabelEl, this.hotbarSlotsEl);

    // La ficha de la casilla va abajo al centro, encima de la barra.
    bottom.append(this.tileTooltipEl, this.networkFeedbackEl, this.toolbarEl, this.hotbarEl);

    this.altLegend = document.createElement('div');
    this.altLegend.className = 'alt-legend';
    this.altLegend.innerHTML = `
      <strong>Capa Grafos (Alt)</strong>
      <div class="legend-row"><span class="swatch" style="background:#2563EB"></span><span>Ruta óptima δ(s,t)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#DC2626"></span><span>Corte mínimo (S*, T*)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#2D7D5B"></span><span>Flujo activo</span></div>
    `;

    this.inspectorEl = document.createElement('div');
    this.inspectorEl.className = 'network-inspector';

    this.root.append(topRow, this.altLegend, this.inspectorEl, this.buildPanelEl, bottom, this.paperEl);

    this.kpiCardBudget = kpis.querySelector('#kpi-card-budget')!;
    this.kpiCardReputation = kpis.querySelector('#kpi-card-reputation')!;
    this.kpiCardSuspicion = kpis.querySelector('#kpi-card-suspicion')!;
    this.kpiBudget = kpis.querySelector('#kpi-budget')!;
    this.kpiReputation = kpis.querySelector('#kpi-reputation')!;
    this.kpiSuspicion = kpis.querySelector('#kpi-suspicion')!;
    this.kpiDay = kpis.querySelector('#kpi-day')!;
  }

  selectHotbarSlot(index: number): void {
    const clamped = Math.max(0, Math.min(5, index));
    if (this.selectedHotbarSlot !== clamped) {
      this.selectedHotbarSlot = clamped;
      this.lastHotbarSig = '';
    }
  }

  update(
    state: GameState,
    selectedEdgeId: EdgeId | null = null,
    logisticsOpen = false,
  ): void {
    this.root.dataset.view = state.viewMode;
    this.kpiBudget.textContent = `$${state.budget}`;

    this.kpiReputation.textContent = `${state.reputation.toFixed(1)}★`;
    this.kpiReputation.className = `kpi-value ${
      state.reputation >= RESTAURANT_UNLOCK_REPUTATION
        ? 'ok'
        : state.reputation >= 2.5
          ? 'warn'
          : 'bad'
    }`;

    this.kpiSuspicion.textContent = `${state.town.suspicion}%`;
    this.kpiSuspicion.className = `kpi-value ${
      state.town.suspicion >= 75 ? 'bad' : state.town.suspicion >= 40 ? 'warn' : 'ok'
    }`;

    this.lastState = state;
    this.renderNews(state);

    const dayText = `Día ${getDayNumber(state.cycleCount)} · ${formatClock(getHourOfDay(state.cycleCount))}`;
    if (this.kpiDay.textContent !== dayText) {
      this.kpiDay.textContent = dayText;
    }

    const mission = getActiveMission(state);
    this.missionTitleEl.textContent = mission.title;
    this.missionDescEl.textContent = mission.description;
    this.missionsBoxEl.classList.toggle('completed', mission.completed);

    const vis = getVisibleHudKpis(state);
    this.syncKpiVisibility('budget', this.kpiCardBudget, vis.budget);
    this.syncKpiVisibility('reputation', this.kpiCardReputation, vis.reputation);
    this.syncKpiVisibility('suspicion', this.kpiCardSuspicion, vis.suspicion);
    this.kpiVisibilityInitialized = true;

    const isNetwork = state.viewMode === 'network';

    if (this.lastPausedState !== state.paused) {
      this.lastPausedState = state.paused;
      this.pauseBtn.innerHTML = state.paused ? PLAY_ICON_SVG : PAUSE_ICON_SVG;
      const label = state.paused ? 'Reanudar [Esc / P]' : 'Pausa [Esc / P]';
      this.pauseBtn.title = label;
      this.pauseBtn.setAttribute('aria-label', state.paused ? 'Reanudar' : 'Pausa');
    }
    this.pauseBtn.classList.toggle('active', state.paused);
    this.menuBtn.classList.toggle('active', state.characterMenuOpen);
    this.debugBarEl.classList.toggle('visible', state.debugMode);

    this.renderHotbar(state);

    const altActive = isNetwork && (state.altHeld || state.altLocked);
    this.altLegend.classList.toggle('visible', altActive);

    this.toolbarEl.style.display = isNetwork ? 'flex' : 'none';
    this.buildPanelEl.style.display = isNetwork ? 'flex' : 'none';
    this.logisticsBtn.classList.toggle('active', logisticsOpen);
    if (isNetwork) {
      // Tutorial: foco en la herramienta que pide la misión (hasta que la elija).
      const hasDryer = state.nodes.some((n) => n.kind === 'dryer' && n.discovered);
      const focusTool: ToolMode | null =
        mission.id === 'build_first_network'
          ? hasDryer
            ? 'packer'
            : 'dryer'
          : mission.id === 'connect_network'
            ? 'trail'
            : null;
      for (const [toolId, btn] of this.toolButtons) {
        btn.classList.toggle('active', state.activeTool === toolId);
        btn.classList.toggle(
          'tutorial-focus',
          toolId === focusTool && state.activeTool !== toolId && !state.paused,
        );
      }
      const feedback = this.getNetworkFeedback(state);
      if (feedback) {
        this.networkFeedbackEl.textContent = feedback.text;
        this.networkFeedbackEl.classList.toggle('error', feedback.isError);
        this.networkFeedbackEl.style.display = 'block';
      } else {
        this.networkFeedbackEl.style.display = 'none';
      }
    } else {
      for (const btn of this.toolButtons.values()) {
        btn.classList.remove('tutorial-focus');
      }
      this.networkFeedbackEl.style.display = 'none';
    }

    this.updateInspector(state, selectedEdgeId);
  }

  updateTileTooltip(state: GameState, hover: HoverTarget | null): void {
    if (state.viewMode !== 'network' || !hover?.cell) {
      if (this.lastTooltipSig !== 'hidden') {
        this.tileTooltipEl.classList.remove('visible');
        this.lastTooltipSig = 'hidden';
      }
      return;
    }

    const { col, row } = hover.cell;
    const cell = getCell(state.map, col, row);
    if (!cell) {
      if (this.lastTooltipSig !== 'hidden') {
        this.tileTooltipEl.classList.remove('visible');
        this.lastTooltipSig = 'hidden';
      }
      return;
    }

    const cellNode = getNodeAtCell(state, col, row);
    const sig = [
      col,
      row,
      state.activeTool,
      state.viewMode,
      state.budget,
      state.selectedEdgeStartNodeId ?? '',
      state.draftEdgePath?.length ?? 0,
      cellNode ? `${cellNode.id}:${cellNode.discovered ? 1 : 0}` : 'none',
    ].join('|');

    if (sig === this.lastTooltipSig) return;
    this.lastTooltipSig = sig;

    const biomeName = BIOME_LABELS[cell.terrain];
    const weight = TERRAIN_WEIGHTS[cell.terrain];
    const mushroom = getMushroomSpecForTerrain(cell.terrain);

    let toolRowHtml = '';
    if (state.activeTool === 'dryer' || state.activeTool === 'packer') {
      const bonus = getBiomeBonusForNode(cell.terrain, state.activeTool);
      const check = canPlaceNode(state, state.activeTool, col, row);
      const toolLabel = state.activeTool === 'dryer' ? 'Secadero' : 'Empaque';
      const bonusText = bonus.label ?? `Sin bono extra para ${toolLabel}`;
      const statusText = check.ok
        ? `✓ Construible ($${NODE_SPECS[state.activeTool].cost})`
        : (check.reason ?? 'No disponible');

      toolRowHtml = `
        <div class="tile-tt-bonus${bonus.label ? ' active' : ''}">${bonusText}</div>
        <div class="tile-tt-status ${check.ok ? 'ok' : 'bad'}">${statusText}</div>
      `;
    } else if (state.activeTool === 'trail') {
      if (cellNode && cellNode.discovered) {
        const bonus = getBiomeBonusForNode(cell.terrain, cellNode.kind);
        const startNode = state.selectedEdgeStartNodeId
          ? getNodeById(state, state.selectedEdgeStartNodeId)
          : undefined;
        const linkCheck =
          startNode && startNode.id !== cellNode.id
            ? isValidStageLink(startNode.kind, cellNode.kind)
            : null;
        const statusOk = linkCheck ? linkCheck.ok : cellNode.kind !== 'market' || Boolean(startNode);
        const statusMsg =
          state.selectedEdgeStartNodeId === cellNode.id
            ? 'Origen seleccionado (clic o Esc para cancelar)'
            : startNode
              ? linkCheck && !linkCheck.ok
                ? (linkCheck.reason ?? 'Etapa inválida')
                : `Clic o suelta aquí para conectar hacia ${cellNode.label}`
              : cellNode.kind === 'market'
                ? 'El Mercado (t) es sumidero: inicia en Proveedor, Secadero o Empaque'
                : `Clic o arrastra desde ${cellNode.label} para trazar ruta`;
        toolRowHtml = `
          ${bonus.label ? `<div class="tile-tt-bonus active">${bonus.label}</div>` : ''}
          <div class="tile-tt-status ${statusOk ? 'ok' : 'bad'}">${statusMsg}</div>
        `;
      } else {
        toolRowHtml = `
          <div class="tile-tt-bonus">Casilla de ${biomeName}: suma +${weight} al peso w(e)</div>
          <div class="tile-tt-status">${
            state.selectedEdgeStartNodeId
              ? 'Arrastra o haz clic para fijar giro (Clic der. deshace)'
              : 'Selecciona un nodo origen para trazar ruta casilla a casilla'
          }</div>
        `;
      }
    } else {
      const nodeBonus =
        cellNode && cellNode.discovered
          ? getBiomeBonusForNode(cell.terrain, cellNode.kind).label
          : getBiomeBonusForNode(cell.terrain, 'dryer').label ??
            getBiomeBonusForNode(cell.terrain, 'packer').label ??
            getBiomeBonusForNode(cell.terrain, 'source').label;

      if (cellNode && cellNode.discovered) {
        toolRowHtml = `
          ${nodeBonus ? `<div class="tile-tt-bonus active">${nodeBonus}</div>` : ''}
          <div class="tile-tt-status ${state.activeTool === 'delete' && cellNode.fixed ? 'bad' : 'ok'}">${
            state.activeTool === 'delete'
              ? cellNode.fixed
                ? `${cellNode.label} · Fijo (no borrable)`
                : `${cellNode.label} · Clic para borrar (50% reembolso)`
              : `${cellNode.label} · Doble clic o [E] para entrar`
          }</div>
        `;
      } else if (nodeBonus) {
        toolRowHtml = `<div class="tile-tt-bonus active">Bono del bioma: ${nodeBonus}</div>`;
      }
    }

    this.tileTooltipEl.innerHTML = `
      <div class="tile-tt-head">
        <strong>${biomeName} <span class="tile-tt-coords">(${col},${row})</span></strong>
        <span class="tile-tt-weight">w(e) = ${weight}</span>
      </div>
      <div class="tile-tt-mushroom">
        <span>Hongo <strong>${mushroom.name}</strong> (${mushroom.baseQuality}% cal.)</span>
        <span class="tile-tt-perk">${mushroom.perkLabel}</span>
      </div>
      ${toolRowHtml}
    `;
    this.tileTooltipEl.classList.add('visible');
  }

  private updateInspector(state: GameState, selectedEdgeId: EdgeId | null): void {
    if (state.viewMode !== 'network') {
      this.inspectorEl.classList.remove('visible');
      this.lastInspectorSig = 'hidden';
      return;
    }

    const node = state.selectedNodeId ? getNodeById(state, state.selectedNodeId) : undefined;
    const edge = !node && selectedEdgeId ? state.edges.find((e) => e.id === selectedEdgeId) : undefined;

    if (!node && !edge) {
      this.inspectorEl.classList.remove('visible');
      this.lastInspectorSig = 'empty';
      return;
    }

    this.inspectorEl.classList.add('visible');

    if (node) {
      const sig = [
        'node',
        node.id,
        node.qualityLevel,
        node.capacityLevel,
        state.budget,
        state.currentNodeId === node.id,
      ].join('|');
      if (sig === this.lastInspectorSig) return;
      this.lastInspectorSig = sig;
      this.renderNodeInspector(state, node);
      return;
    }

    if (edge) {
      const flow = state.analysis.edgeFlows.get(edge.id) ?? 0;
      const cap = getEffectiveEdgeCapacity(state, edge);
      const sig = [
        'edge',
        edge.id,
        edge.kind,
        edge.toll,
        edge.biomeCrossings,
        Math.round(edge.durability),
        flow,
        cap,
        state.budget,
        state.unlockedLogisticsNodes.join(','),
      ].join('|');
      if (sig === this.lastInspectorSig) return;
      this.lastInspectorSig = sig;
      this.renderEdgeInspector(state, edge, flow, cap);
    }
  }

  private createInspectorHeader(title: string, subtitle: string): HTMLElement {
    const head = document.createElement('div');
    head.className = 'inspector-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'inspector-title-wrap';
    titleWrap.innerHTML = `
      <strong class="inspector-title">${title}</strong>
      <span class="inspector-subtitle">${subtitle}</span>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'inspector-close-btn';
    closeBtn.textContent = '×';
    closeBtn.title = 'Deseleccionar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.callbacks.onClearSelection();
    };

    head.append(titleWrap, closeBtn);
    return head;
  }

  private renderNodeInspector(state: GameState, node: SimNode): void {
    this.inspectorEl.innerHTML = '';
    const spec = NODE_SPECS[node.kind];
    let subtitle = spec.name;
    if (node.kind === 'source') {
      const cell = getCell(state.map, node.col, node.row);
      if (cell) {
        const mushroom = getMushroomSpecForTerrain(cell.terrain);
        subtitle = `${spec.name} · ${mushroom.name} (${BIOME_LABELS[cell.terrain]})`;
      }
    }

    this.inspectorEl.appendChild(this.createInspectorHeader(node.label, subtitle));

    const stats = document.createElement('div');
    stats.className = 'inspector-stats';
    stats.innerHTML = `
      <div class="inspector-row"><span>Calidad</span><strong>Nv.${node.qualityLevel}/${MAX_NODE_UPGRADE_LEVEL}</strong></div>
      <div class="inspector-row"><span>Capacidad</span><strong>${
        node.kind === 'market' ? 'Sumidero (t)' : `Nv.${node.capacityLevel}/${MAX_NODE_UPGRADE_LEVEL}`
      }</strong></div>
    `;
    this.inspectorEl.appendChild(stats);

    const actions = document.createElement('div');
    actions.className = 'inspector-actions';

    const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (node.qualityLevel + 1);
    const qMaxed = node.qualityLevel >= MAX_NODE_UPGRADE_LEVEL;
    const qBtn = document.createElement('button');
    qBtn.type = 'button';
    qBtn.className = 'btn inspector-btn';
    qBtn.disabled = qMaxed || state.budget < qCost;
    qBtn.textContent = qMaxed ? 'Calidad Máx.' : `+ Calidad ($${qCost})`;
    qBtn.onclick = () => {
      qBtn.blur();
      this.callbacks.onUpgradeNode(node.id, 'quality');
    };
    actions.appendChild(qBtn);

    if (node.kind !== 'market') {
      const cCost = NODE_CAPACITY_UPGRADE_BASE_COST * (node.capacityLevel + 1);
      const cMaxed = node.capacityLevel >= MAX_NODE_UPGRADE_LEVEL;
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      cBtn.className = 'btn inspector-btn';
      cBtn.disabled = cMaxed || state.budget < cCost;
      cBtn.textContent = cMaxed ? 'Cap. Máx.' : `+ Capacidad ($${cCost})`;
      cBtn.onclick = () => {
        cBtn.blur();
        this.callbacks.onUpgradeNode(node.id, 'capacity');
      };
      actions.appendChild(cBtn);
    }

    const enterBtn = document.createElement('button');
    enterBtn.type = 'button';
    enterBtn.className = 'btn pc-upload-btn inspector-btn inspector-btn-full';
    enterBtn.textContent = 'Entrar [E]';
    enterBtn.onclick = () => {
      enterBtn.blur();
      this.callbacks.onEnterNode(node.id);
    };
    actions.appendChild(enterBtn);

    this.inspectorEl.appendChild(actions);
  }

  private renderEdgeInspector(
    state: GameState,
    edge: SimEdge,
    flow: number,
    cap: number,
  ): void {
    this.inspectorEl.innerHTML = '';
    const fromLabel = getNodeById(state, edge.from)?.label ?? edge.from;
    const toLabel = getNodeById(state, edge.to)?.label ?? edge.to;
    const spec = EDGE_SPECS[edge.kind];

    this.inspectorEl.appendChild(
      this.createInspectorHeader(`${fromLabel} → ${toLabel}`, `${spec.name} · w=${edge.weight.toFixed(1)}`),
    );

    const durPct = Math.max(0, Math.round(edge.durability));
    const durClass = durPct < 30 ? 'bad' : durPct < 60 ? 'warn' : 'ok';
    const biomesText =
      edge.crossedBiomes.length > 0
        ? edge.crossedBiomes.map((b) => BIOME_LABELS[b]).join(', ')
        : '—';
    const flowStr = Number.isInteger(flow) ? String(flow) : flow.toFixed(1);
    const tollText = edge.toll > 0 ? `$${edge.toll}/ciclo` : 'Sin peaje';

    const stats = document.createElement('div');
    stats.className = 'inspector-stats';
    stats.innerHTML = `
      <div class="inspector-row"><span>Tipo</span><strong>${EDGE_UPGRADE_LABELS[edge.kind]}</strong></div>
      <div class="inspector-row"><span>Casillas</span><strong>${edge.path?.length ?? 0} tiles</strong></div>
      <div class="inspector-row"><span>Biomas</span><strong>${biomesText}</strong></div>
      <div class="inspector-row"><span>Cruces de bioma</span><strong>${edge.biomeCrossings}</strong></div>
      <div class="inspector-row"><span>Peaje</span><strong>${tollText}</strong></div>
      <div class="inspector-row"><span>Flujo / Cap.</span><strong>${flowStr} / ${cap}</strong></div>
      <div class="inspector-row"><span>Durabilidad</span><strong class="inspector-dur-${durClass}">${durPct}%</strong></div>
      <div class="inspector-dur-track"><div class="inspector-dur-fill ${durClass}" style="width:${Math.min(100, durPct)}%"></div></div>
    `;
    this.inspectorEl.appendChild(stats);

    const actions = document.createElement('div');
    actions.className = 'inspector-actions';

    const nextKind = getNextEdgeUpgradeKind(edge.kind);
    const logEffects = computeLogisticsEffects(state.unlockedLogisticsNodes);

    if (nextKind) {
      const upgCost = getEdgeUpgradeCost(state, edge, nextKind);
      const nextLabel = EDGE_UPGRADE_LABELS[nextKind];
      const unlocked =
        (nextKind === 'road' && logEffects.unlockRoad) ||
        (nextKind === 'bridge' && logEffects.unlockBridge) ||
        (nextKind === 'drone' && logEffects.unlockDrone);

      const upgBtn = document.createElement('button');
      upgBtn.type = 'button';
      upgBtn.className = 'btn inspector-btn inspector-btn-full';
      upgBtn.disabled = !unlocked || state.budget < upgCost;
      upgBtn.textContent = unlocked
        ? `Mejorar a ${nextLabel} ($${upgCost})`
        : `🔒 ${nextLabel} (Progresión [L])`;
      upgBtn.onclick = () => {
        upgBtn.blur();
        this.callbacks.onUpgradeEdge(edge.id, nextKind);
      };
      actions.appendChild(upgBtn);
    } else {
      const maxBtn = document.createElement('button');
      maxBtn.type = 'button';
      maxBtn.className = 'btn inspector-btn inspector-btn-full';
      maxBtn.disabled = true;
      maxBtn.textContent = `Nivel máximo (${EDGE_UPGRADE_LABELS[edge.kind]})`;
      actions.appendChild(maxBtn);
    }

    const repCost = getEdgeRepairCost(state, edge);
    const needsRepair = edge.durability < edge.maxDurability;
    const repBtn = document.createElement('button');
    repBtn.type = 'button';
    repBtn.className = `btn inspector-btn inspector-btn-full${needsRepair && durPct < 30 ? ' inspector-btn-warn' : ''}`;
    repBtn.disabled = !needsRepair || state.budget < repCost;
    repBtn.textContent = needsRepair ? `Reparar ($${repCost})` : 'Estado óptimo (100%)';
    repBtn.onclick = () => {
      repBtn.blur();
      this.callbacks.onRepairEdge(edge.id);
    };
    actions.appendChild(repBtn);

    this.inspectorEl.appendChild(actions);
  }

  private renderNews(state: GameState): void {
    // Periódico: al empezar un día nuevo sale la portada con las noticias del día anterior.
    const today = getDayNumber(state.cycleCount);
    // Partida reiniciada: el día y las noticias vuelven a empezar.
    if (this.lastPaperDay !== null && today < this.lastPaperDay) {
      this.paperEl.classList.remove('visible');
      this.newsEl.classList.remove('open');
    }
    if (this.seenNewsCount > state.news.length) this.seenNewsCount = state.news.length;
    if (this.lastPaperDay === null || today < this.lastPaperDay) {
      this.lastPaperDay = today;
    } else if (today > this.lastPaperDay) {
      this.lastPaperDay = today;
      this.showNewspaper(state, today);
    }

    const sig = state.news.map((n) => n.id).join('|');
    if (sig === this.lastNewsSig) return;
    if (this.lastNewsSig === null) this.seenNewsCount = state.news.length;
    this.lastNewsSig = sig;

    const unread = Math.max(0, state.news.length - this.seenNewsCount);
    this.bellBtn.textContent = unread > 0 ? `🔔 ${unread}` : '🔔';
    this.bellBtn.classList.toggle('unread', unread > 0);
    this.bellBtn.title = 'Noticias del imperio';

    this.newsEl.innerHTML = '';
    const header = document.createElement('div');
    header.className = 'hud-news-header';
    header.textContent = 'Noticias del imperio';
    this.newsEl.appendChild(header);
    if (state.news.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'hud-news-empty';
      empty.textContent = 'Todavía no hay noticias. Haz tu primera venta.';
      this.newsEl.appendChild(empty);
    }
    for (const item of state.news) {
      const row = document.createElement('div');
      row.className = 'hud-news-item';
      const title = document.createElement('strong');
      title.textContent = `Día ${item.day} · ${item.title}`;
      const text = document.createElement('span');
      text.textContent = item.text;
      row.append(title, text);
      this.newsEl.appendChild(row);
    }
  }

  private toggleNewsDropdown(state: GameState): void {
    const open = !this.newsEl.classList.contains('open');
    this.newsEl.classList.toggle('open', open);
    if (open) {
      this.seenNewsCount = state.news.length;
      this.bellBtn.textContent = '🔔';
      this.bellBtn.classList.remove('unread');
    }
  }

  private showNewspaper(state: GameState, today: number): void {
    const yesterday = state.news.filter((n) => n.day === today - 1);
    this.paperEl.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'newspaper-head';
    head.innerHTML = `<span>El Diario del Valle</span><small>Día ${today} · Edición de la mañana</small>`;
    this.paperEl.appendChild(head);

    const stories = yesterday.length > 0
      ? yesterday
      : [{ id: 'calm', day: today - 1, title: 'Un día tranquilo en el valle', text: 'Sin novedades: las mulas descansan y los mercados abren como siempre.' }];
    stories.forEach((story, idx) => {
      const art = document.createElement('article');
      art.className = idx === 0 ? 'newspaper-story lead' : 'newspaper-story';
      const h = document.createElement('h3');
      h.textContent = story.title;
      const p = document.createElement('p');
      p.textContent = story.text;
      art.append(h, p);
      this.paperEl.appendChild(art);
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn newspaper-close';
    close.textContent = 'Cerrar periódico';
    close.onclick = () => {
      close.blur();
      this.paperEl.classList.remove('visible');
    };
    this.paperEl.appendChild(close);
    this.paperEl.classList.add('visible');
  }

  private getNetworkFeedback(state: GameState): { text: string; isError: boolean } | null {
    if (state.selectedEdgeStartNodeId !== null) {
      const msg = state.statusMessage.trim();
      if (msg && NETWORK_ERROR_PREFIXES.some((prefix) => msg.startsWith(prefix))) {
        return { text: msg, isError: true };
      }
      const steps = state.draftEdgePath?.length ?? 0;
      return {
        text:
          steps > 1
            ? `Trazando ruta (${steps} casillas fijadas) · Clic en nodo destino, Clic der. deshace, Esc cancela.`
            : 'Traza la ruta por las casillas hacia el nodo destino (arrastra o haz clic · Esc cancela).',
        isError: false,
      };
    }
    const msg = state.statusMessage.trim();
    const tollsPaid = state.lastCycleReport?.tollsPaid ?? 0;
    const tollSuffix =
      tollsPaid > 0 && !msg.toLowerCase().includes('peaje')
        ? ` · Peajes ciclo: -$${tollsPaid}`
        : '';
    if (!msg || GENERIC_STATUS_PREFIXES.some((prefix) => msg.startsWith(prefix))) {
      return tollsPaid > 0 ? { text: `Peajes último ciclo: -$${tollsPaid}`, isError: false } : null;
    }
    const isError = NETWORK_ERROR_PREFIXES.some((prefix) => msg.startsWith(prefix));
    return { text: isError ? msg : `${msg}${tollSuffix}`, isError };
  }

  private syncKpiVisibility(
    key: 'budget' | 'reputation' | 'suspicion',
    card: HTMLElement,
    visible: boolean,
  ): void {
    card.classList.toggle('kpi-hidden', !visible);
    if (!visible) {
      this.revealedKpis.delete(key);
      card.classList.remove('kpi-reveal');
      return;
    }
    if (this.kpiVisibilityInitialized && !this.revealedKpis.has(key)) {
      this.revealedKpis.add(key);
      card.classList.remove('kpi-reveal');
      // Reiniciar animación en transición de oculto a visible.
      void card.offsetWidth;
      card.classList.add('kpi-reveal');
    } else if (!this.kpiVisibilityInitialized) {
      this.revealedKpis.add(key);
    }
  }

  private renderHotbar(state: GameState): void {
    const showHotbar = state.viewMode === 'town' || state.viewMode === 'interior';
    this.hotbarEl.style.display = showHotbar ? 'flex' : 'none';
    if (!showHotbar) return;

    const dryers = state.nodes.filter((n) => n.kind === 'dryer').length;
    const packers = state.nodes.filter((n) => n.kind === 'packer').length;
    const sig = [
      this.selectedHotbarSlot,
      state.town.rawMushrooms,
      state.town.rawQuality,
      state.town.registeredOrders,
      state.town.registeredQuality,
      dryers,
      packers,
    ].join('|');

    if (sig === this.lastHotbarSig) return;
    this.lastHotbarSig = sig;

    const slots: Array<{ sprite: SpriteId; name: string; qty: number; note: string } | null> = [
      {
        sprite: 'item_mushroom_raw',
        name: 'Hongos crudos',
        qty: state.town.rawMushrooms,
        note: state.town.rawMushrooms > 0 ? `${state.town.rawQuality}% cal.` : 'Recoge en Polla Joven',
      },
      {
        sprite: 'item_mushroom_packed',
        name: 'Paquetes',
        qty: state.town.registeredOrders,
        note: state.town.registeredOrders > 0 ? `${state.town.registeredQuality}% cal.` : 'Empaca en tu escritorio',
      },
      {
        sprite: 'node_dryer',
        name: 'Secaderos',
        qty: dryers,
        note: 'Instalados en red',
      },
      {
        sprite: 'node_packer',
        name: 'Empaques',
        qty: packers,
        note: 'Instalados en red',
      },
      null,
      null,
    ];

    const selectedItem = slots[this.selectedHotbarSlot];
    this.hotbarLabelEl.textContent = selectedItem
      ? `${selectedItem.name} (${selectedItem.qty}) · ${selectedItem.note}`
      : 'Ranura vacía · Pulsa [F] para Inventario';

    this.hotbarSlotsEl.innerHTML = '';
    slots.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hud-hotbar-slot${idx === this.selectedHotbarSlot ? ' selected' : ''}${
        !item || item.qty <= 0 ? ' empty' : ''
      }`;
      btn.title = item
        ? `[${idx + 1}] ${item.name}: ${item.qty} · ${item.note} (doble clic abre [F] Inventario)`
        : `[${idx + 1}] Ranura vacía`;

      const keyTag = document.createElement('span');
      keyTag.className = 'hud-hotbar-key';
      keyTag.textContent = String(idx + 1);
      btn.appendChild(keyTag);

      if (item) {
        const cv = document.createElement('canvas');
        cv.width = 28;
        cv.height = 28;
        cv.className = 'hud-hotbar-icon';
        const cctx = cv.getContext('2d');
        if (cctx) {
          cctx.imageSmoothingEnabled = false;
          this.sprites?.drawSprite(cctx, item.sprite, 0, 0, 28, 28);
        }
        const qty = document.createElement('span');
        qty.className = 'hud-hotbar-qty';
        qty.textContent = String(item.qty);
        btn.append(cv, qty);
      }

      btn.onclick = () => {
        btn.blur();
        this.selectHotbarSlot(idx);
        this.renderHotbar(state);
      };
      btn.ondblclick = () => {
        btn.blur();
        this.callbacks.onOpenCharacterMenu();
      };

      this.hotbarSlotsEl.appendChild(btn);
    });
  }
}
