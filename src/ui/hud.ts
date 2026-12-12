import { TERRAIN_WEIGHTS, type EdgeId, type EdgeKind, type NodeId, type TerrainType } from '../core/graph';
import type { HoverState } from '../render/renderer';
import {
  EDGE_SPECS,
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
  getNodeLaundryCapacity,
  getNodeLaundryFee,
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

const TOOL_ICONS = {
  dryer: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 7h12v7H2V7zm2 2v3h8V9H4zM5 2h2v3H5V2zm4 0h2v3H9V2z"/></svg>`,
  packer: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 4l6-2 6 2v8l-6 2-6-2V4zm2 1.2v5.4l3.5 1.2V6.4L4 5.2zm8 0L8.5 6.4v5.4L12 10.6V5.2z"/></svg>`,
  laundry: `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5L14 5v6L8 14.5 2 11V5l6-3.5zM8 5a3 3 0 100 6 3 3 0 000-6z"/></svg>`,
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
  { id: 'laundry', key: '3', label: '+ Fachada', cost: `$${NODE_SPECS.laundry.cost}`, group: 'build', iconSvg: TOOL_ICONS.laundry },
  { id: 'trail', key: '4', label: '+ Trazar Ruta', group: 'build', iconSvg: TOOL_ICONS.trail },
  { id: 'select', label: 'Mover [S]', group: 'edit', iconSvg: TOOL_ICONS.select },
  { id: 'delete', key: '5', label: 'Borrar', group: 'edit', iconSvg: TOOL_ICONS.delete },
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

const MINIMAP_W = 252; // 50 % más grande (antes 168×108)
const MINIMAP_H = 162;

const MINIMAP_TERRAIN_COLORS: Record<TerrainType, string> = {
  meadow: '#A8CC8C',
  forest: '#4A7C59',
  desert: '#E2C482',
  swamp: '#64857A',
  mountain: '#7B808C',
  road: '#CBB79B',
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
  'Una Fachada solo',
  'Conexión logística no válida',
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

  private minimapBtn!: HTMLButtonElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapTerrainCache: HTMLCanvasElement | null = null;

  private kpiBudget!: HTMLElement;
  private kpiCryptoWrap!: HTMLElement;
  private kpiCrypto!: HTMLElement;
  private kpiKruskalWrap!: HTMLElement;
  private kpiKruskal!: HTMLElement;
  private kpiReputation!: HTMLElement;
  private kpiSuspicion!: HTMLElement;
  private kpiDay!: HTMLElement;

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
  private buildPanelEl!: HTMLElement;
  private altLegend!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private logisticsBtn!: HTMLButtonElement;
  private toolButtons = new Map<ToolMode, HTMLButtonElement>();
  private lastInspectorSig = '';

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    const topRow = document.createElement('div');
    topRow.className = 'hud-top-row';

    // Arriba izquierda: Minimapa [M] + 4 KPIs al lado + Caja de Misiones y Tooltip debajo
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-top-left';

    const topLeftRow = document.createElement('div');
    topLeftRow.className = 'hud-top-left-row';

    this.minimapBtn = document.createElement('button');
    this.minimapBtn.type = 'button';
    this.minimapBtn.className = 'hud-minimap-btn';
    this.minimapBtn.title = 'Abrir / alternar Mapa de Red [M]';
    this.minimapBtn.onclick = () => {
      this.minimapBtn.blur();
      this.callbacks.onToggleMap();
    };

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = MINIMAP_W;
    this.minimapCanvas.height = MINIMAP_H;
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    const minimapBadge = document.createElement('span');
    minimapBadge.className = 'minimap-key';
    minimapBadge.textContent = '[M]';

    this.minimapBtn.append(this.minimapCanvas, minimapBadge);

    const kpis = document.createElement('div');
    kpis.className = 'hud-kpis';
    kpis.innerHTML = `
      <div class="kpi"><span class="kpi-label">Dinero</span><span class="kpi-value" id="kpi-budget">$0</span></div>
      <div class="kpi" id="kpi-crypto-wrap" style="display:none"><span class="kpi-label">Cripto ₿</span><span class="kpi-value warn" id="kpi-crypto">₿0</span></div>
      <div class="kpi" id="kpi-kruskal-wrap" style="display:none"><span class="kpi-label">Bono Red</span><span class="kpi-value" id="kpi-kruskal">—</span></div>
      <div class="kpi"><span class="kpi-label">Reputación</span><span class="kpi-value" id="kpi-reputation">2.0★</span></div>
      <div class="kpi"><span class="kpi-label">Sospecha</span><span class="kpi-value" id="kpi-suspicion">0%</span></div>
      <div class="kpi"><span class="kpi-label">Jornada</span><span class="kpi-value" id="kpi-day">Día 1</span></div>
    `;

    topLeftRow.append(this.minimapBtn, kpis);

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
    this.pauseBtn.className = 'btn hud-top-btn';
    this.pauseBtn.textContent = 'Pausa';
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

    topControls.append(this.bellBtn, this.pauseBtn, this.menuBtn);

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
    this.logisticsBtn.title = 'Abrir Árbol de Logística [L]';
    this.logisticsBtn.innerHTML = `${TOOL_ICONS.logistics}<span>Logística [L]</span>`;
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

    const toolbarMenuBtn = document.createElement('button');
    toolbarMenuBtn.type = 'button';
    toolbarMenuBtn.className = 'tool-btn tool-btn-compact';
    toolbarMenuBtn.title = 'Abrir menú de personaje [F]';
    toolbarMenuBtn.innerHTML = `${TOOL_ICONS.menu}<span class="tool-key">F</span><span>Menú</span>`;
    toolbarMenuBtn.onclick = () => {
      toolbarMenuBtn.blur();
      this.callbacks.onOpenCharacterMenu();
    };

    utilGroup.append(this.logisticsBtn, fitBtn, toolbarMenuBtn);
    // Construcción y edición: panel vertical a la derecha; abajo solo quedan las utilidades del mapa.
    this.buildPanelEl = document.createElement('div');
    this.buildPanelEl.className = 'hud-build-panel';
    this.buildPanelEl.append(buildGroup, editGroup);
    this.toolbarEl.append(utilGroup);

    // La ficha de la casilla va abajo al centro, encima de la barra.
    bottom.append(this.tileTooltipEl, this.networkFeedbackEl, this.toolbarEl);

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

    this.kpiBudget = kpis.querySelector('#kpi-budget')!;
    this.kpiCryptoWrap = kpis.querySelector('#kpi-crypto-wrap')!;
    this.kpiCrypto = kpis.querySelector('#kpi-crypto')!;
    this.kpiKruskalWrap = kpis.querySelector('#kpi-kruskal-wrap')!;
    this.kpiKruskal = kpis.querySelector('#kpi-kruskal')!;
    this.kpiReputation = kpis.querySelector('#kpi-reputation')!;
    this.kpiSuspicion = kpis.querySelector('#kpi-suspicion')!;
    this.kpiDay = kpis.querySelector('#kpi-day')!;
  }

  update(
    state: GameState,
    selectedEdgeId: EdgeId | null = null,
    logisticsOpen = false,
  ): void {
    this.kpiBudget.textContent = `$${state.budget}`;

    const showCrypto = state.cryptoEnabled || state.hotCrypto > 0;
    this.kpiCryptoWrap.style.display = showCrypto ? 'flex' : 'none';
    if (showCrypto) {
      this.kpiCrypto.textContent = `₿${state.hotCrypto}`;
      this.kpiCrypto.className = `kpi-value ${state.hotCrypto > 0 ? 'warn' : 'ok'}`;
    }

    const showKruskal = state.milestoneIndex >= 1;
    this.kpiKruskalWrap.style.display = showKruskal ? 'flex' : 'none';
    if (showKruskal) {
      const eff = state.analysis.infraEfficiencyPct;
      if (state.analysis.kruskalBonusActive) {
        this.kpiKruskal.textContent = '+10% MST';
        this.kpiKruskal.className = 'kpi-value ok';
      } else if (eff !== null) {
        this.kpiKruskal.textContent = `${eff}%/75%`;
        this.kpiKruskal.className = 'kpi-value warn';
      } else {
        this.kpiKruskal.textContent = 'Sin MST';
        this.kpiKruskal.className = 'kpi-value';
      }
    }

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

    const isNetwork = state.viewMode === 'network';
    this.minimapBtn.classList.toggle('active', isNetwork);
    this.renderMinimap(state);

    const nextPauseText = state.paused ? 'Reanudar' : 'Pausa';
    if (this.pauseBtn.textContent !== nextPauseText) {
      this.pauseBtn.textContent = nextPauseText;
    }
    this.pauseBtn.classList.toggle('active', state.paused);
    this.menuBtn.classList.toggle('active', state.characterMenuOpen);
    this.debugBarEl.classList.toggle('visible', state.debugMode);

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
      cellNode ? `${cellNode.id}:${cellNode.discovered ? 1 : 0}` : 'none',
    ].join('|');

    if (sig === this.lastTooltipSig) return;
    this.lastTooltipSig = sig;

    const biomeName = BIOME_LABELS[cell.terrain];
    const weight = TERRAIN_WEIGHTS[cell.terrain];
    const mushroom = getMushroomSpecForTerrain(cell.terrain);

    let toolRowHtml = '';
    if (state.activeTool === 'dryer' || state.activeTool === 'packer' || state.activeTool === 'laundry') {
      const check = canPlaceNode(state, state.activeTool, col, row);
      const bonus = state.activeTool === 'laundry'
        ? { label: 'Lava hasta ₿60/ciclo (12% comisión) conectando desde (t)' }
        : getBiomeBonusForNode(cell.terrain, state.activeTool);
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
        toolRowHtml = `
          ${bonus.label ? `<div class="tile-tt-bonus active">${bonus.label}</div>` : ''}
          <div class="tile-tt-status ok">${
            state.selectedEdgeStartNodeId === cellNode.id
              ? 'Origen seleccionado (clic para cancelar)'
              : state.selectedEdgeStartNodeId
                ? `Clic para conectar hacia ${cellNode.label}`
                : `Clic para iniciar ruta desde ${cellNode.label}`
          }</div>
        `;
      } else {
        toolRowHtml = `
          <div class="tile-tt-bonus">Tramo por ${biomeName}: factor w(e)=${weight}</div>
          <div class="tile-tt-status">${
            state.selectedEdgeStartNodeId
              ? 'Haz clic en un nodo destino'
              : 'Selecciona un nodo origen para trazar ruta'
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
        state.hotCrypto,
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
    if (node.kind === 'laundry') {
      stats.innerHTML = `
        <div class="inspector-row"><span>Comisión</span><strong>${Math.round(getNodeLaundryFee(node) * 100)}% (Nv.${node.qualityLevel}/${MAX_NODE_UPGRADE_LEVEL})</strong></div>
        <div class="inspector-row"><span>Tope lavado</span><strong>₿${getNodeLaundryCapacity(node)}/ciclo (Nv.${node.capacityLevel}/${MAX_NODE_UPGRADE_LEVEL})</strong></div>
      `;
    } else {
      stats.innerHTML = `
        <div class="inspector-row"><span>Calidad</span><strong>Nv.${node.qualityLevel}/${MAX_NODE_UPGRADE_LEVEL}</strong></div>
        <div class="inspector-row"><span>Capacidad</span><strong>${
          node.kind === 'market' ? 'Sumidero (t)' : `Nv.${node.capacityLevel}/${MAX_NODE_UPGRADE_LEVEL}`
        }</strong></div>
      `;
    }
    this.inspectorEl.appendChild(stats);

    const actions = document.createElement('div');
    actions.className = 'inspector-actions';

    const qCost = NODE_QUALITY_UPGRADE_BASE_COST * (node.qualityLevel + 1);
    const qMaxed = node.qualityLevel >= MAX_NODE_UPGRADE_LEVEL;
    const qBtn = document.createElement('button');
    qBtn.type = 'button';
    qBtn.className = 'btn inspector-btn';
    qBtn.disabled = qMaxed || state.budget < qCost;
    qBtn.textContent =
      node.kind === 'laundry'
        ? qMaxed
          ? 'Comisión Mín.'
          : `- Comisión ($${qCost})`
        : qMaxed
          ? 'Calidad Máx.'
          : `+ Calidad ($${qCost})`;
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
      cBtn.textContent =
        node.kind === 'laundry'
          ? cMaxed
            ? 'Lavado Máx.'
            : `+ Lavado ($${cCost})`
          : cMaxed
            ? 'Cap. Máx.'
            : `+ Capacidad ($${cCost})`;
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
        : `🔒 ${nextLabel} (Árbol Logística [L])`;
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
      return { text: 'Haz clic en el nodo destino (Esc cancela).', isError: false };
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

  private ensureMinimapTerrainCache(state: GameState): HTMLCanvasElement {
    if (this.minimapTerrainCache) return this.minimapTerrainCache;
    const offscreen = document.createElement('canvas');
    offscreen.width = MINIMAP_W;
    offscreen.height = MINIMAP_H;
    const octx = offscreen.getContext('2d');
    if (octx) {
      const { cols, rows, cells } = state.map;
      for (let r = 0; r < rows; r++) {
        const y0 = Math.floor((r * MINIMAP_H) / rows);
        const y1 = Math.ceil(((r + 1) * MINIMAP_H) / rows);
        for (let c = 0; c < cols; c++) {
          const x0 = Math.floor((c * MINIMAP_W) / cols);
          const x1 = Math.ceil(((c + 1) * MINIMAP_W) / cols);
          octx.fillStyle = MINIMAP_TERRAIN_COLORS[cells[r][c].terrain];
          octx.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
    }
    this.minimapTerrainCache = offscreen;
    return offscreen;
  }

  private renderMinimap(state: GameState): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;

    const { cols, rows } = state.map;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.ensureMinimapTerrainCache(state), 0, 0);

    const toMiniX = (col: number): number => ((col + 0.5) / cols) * MINIMAP_W;
    const toMiniY = (row: number): number => ((row + 0.5) / rows) * MINIMAP_H;

    // Aristas entre nodos descubiertos
    for (const edge of state.edges) {
      const from = getNodeById(state, edge.from);
      const to = getNodeById(state, edge.to);
      if (!from?.discovered || !to?.discovered) continue;
      ctx.strokeStyle = state.analysis.shortestPathEdgeIds.has(edge.id) ? '#22D3EE' : '#1E293B';
      ctx.lineWidth = state.analysis.shortestPathEdgeIds.has(edge.id) ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(toMiniX(from.col), toMiniY(from.row));
      ctx.lineTo(toMiniX(to.col), toMiniY(to.row));
      ctx.stroke();
    }

    // Nodos descubiertos
    for (const node of state.nodes) {
      if (!node.discovered) continue;
      const x = Math.round(toMiniX(node.col));
      const y = Math.round(toMiniY(node.row));
      const color =
        node.kind === 'source'
          ? '#22C55E'
          : node.kind === 'dryer'
            ? '#F59E0B'
            : node.kind === 'packer'
              ? '#3B82F6'
              : node.kind === 'laundry'
                ? '#A855F7'
                : '#EF4444';

      ctx.fillStyle = '#140B06';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = color;
      ctx.fillRect(x - 3, y - 3, 6, 6);

      if (node.id === state.currentNodeId) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 6, y - 6, 12, 12);
      }
    }
  }
}
