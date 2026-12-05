import {
  MILESTONES,
  MILESTONE_STREAK_TARGET,
  NODE_SPECS,
  RESTAURANT_UNLOCK_REPUTATION,
} from '../simulation/constants';
import { getNodeById } from '../simulation/engine';
import { getNearbyInteriorStation } from '../simulation/interiors';
import { type GameState, type ToolMode } from '../simulation/state';
import { getNearbyTownInteraction } from '../simulation/town';
import { WEB_DAG_NODES, computeWebEffects } from '../simulation/webTree';

export interface HudCallbacks {
  onSwitchView: (view: 'town' | 'network') => void;
  onContextualEnterExit: () => void;
  onSelectTool: (tool: ToolMode) => void;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onToggleGraphModal: () => void;
  onFitView: () => void;
  onReset: () => void;
}

interface ToolDef {
  id: ToolMode;
  key: string;
  label: string;
  cost?: string;
}

const TOOLS: ToolDef[] = [
  { id: 'source', key: '1', label: 'Cultivo', cost: `$${NODE_SPECS.source.cost}` },
  { id: 'dryer', key: '2', label: 'Secadero', cost: `$${NODE_SPECS.dryer.cost}` },
  { id: 'packer', key: '3', label: 'Empaque', cost: `$${NODE_SPECS.packer.cost}` },
  { id: 'market', key: '4', label: 'Mercado', cost: `$${NODE_SPECS.market.cost}` },
  { id: 'trail', key: '5', label: 'Ruta' },
  { id: 'select', key: '0', label: 'Mover' },
  { id: 'delete', key: '6', label: 'Borrar' },
];

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private milestoneLabelEl!: HTMLElement;
  private kpiBudget!: HTMLElement;
  private kpiReputation!: HTMLElement;
  private kpiQuality!: HTMLElement;
  private kpiSuspicion!: HTMLElement;
  private kpiGoal!: HTMLElement;
  private streakDotsEl!: HTMLElement;
  private statusEl!: HTMLElement;

  private townViewBtn!: HTMLButtonElement;
  private networkViewBtn!: HTMLButtonElement;
  private contextActionBtn!: HTMLButtonElement;

  private graphBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private speedBtn!: HTMLButtonElement;
  private fitBtn!: HTMLButtonElement;

  private toolbarEl!: HTMLElement;
  private townBarEl!: HTMLElement;
  private altLegend!: HTMLElement;
  private victoryBanner!: HTMLElement;
  private victorySummary!: HTMLElement;
  private toolButtons = new Map<ToolMode, HTMLButtonElement>();
  private bannerDismissed = false;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    const topBar = document.createElement('div');
    topBar.className = 'hud-bar';

    const brand = document.createElement('div');
    brand.className = 'hud-brand';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'hud-title';
    titleSpan.textContent = 'Mushrooms Online';

    const viewSwitch = document.createElement('div');
    viewSwitch.className = 'view-switcher';

    this.townViewBtn = document.createElement('button');
    this.townViewBtn.className = 'btn view-btn';
    this.townViewBtn.textContent = 'Pueblo';
    this.townViewBtn.onclick = () => this.callbacks.onSwitchView('town');

    this.networkViewBtn = document.createElement('button');
    this.networkViewBtn.className = 'btn view-btn';
    this.networkViewBtn.textContent = 'Red [Tab]';
    this.networkViewBtn.onclick = () => this.callbacks.onSwitchView('network');

    this.contextActionBtn = document.createElement('button');
    this.contextActionBtn.className = 'btn view-btn context-btn';
    this.contextActionBtn.textContent = '[E]';
    this.contextActionBtn.onclick = () => this.callbacks.onContextualEnterExit();

    viewSwitch.append(this.townViewBtn, this.networkViewBtn, this.contextActionBtn);

    const milestoneWrap = document.createElement('span');
    milestoneWrap.className = 'hud-milestone';
    this.milestoneLabelEl = document.createElement('span');
    this.milestoneLabelEl.textContent = MILESTONES[0].name;
    this.streakDotsEl = document.createElement('span');
    this.streakDotsEl.className = 'streak-dots';
    milestoneWrap.append(this.milestoneLabelEl, this.streakDotsEl);

    brand.append(titleSpan, viewSwitch, milestoneWrap);

    // Solo KPIs de gameplay en la vista principal (sin notación matemática)
    const kpis = document.createElement('div');
    kpis.className = 'hud-kpis';
    kpis.innerHTML = `
      <div class="kpi"><span class="kpi-label">Dinero</span><span class="kpi-value" id="kpi-budget">$0</span></div>
      <div class="kpi"><span class="kpi-label">Reputación</span><span class="kpi-value" id="kpi-reputation">2.0★</span></div>
      <div class="kpi"><span class="kpi-label">Calidad</span><span class="kpi-value" id="kpi-quality">—</span></div>
      <div class="kpi"><span class="kpi-label">Sospecha</span><span class="kpi-value" id="kpi-suspicion">0%</span></div>
      <div class="kpi"><span class="kpi-label">Meta</span><span class="kpi-value" id="kpi-goal">0 / 20</span></div>
    `;

    const controls = document.createElement('div');
    controls.className = 'hud-controls';

    this.graphBtn = document.createElement('button');
    this.graphBtn.className = 'btn';
    this.graphBtn.textContent = 'Grafos [G]';
    this.graphBtn.title = 'Abrir panel de Matemáticas Discretas';
    this.graphBtn.onclick = () => this.callbacks.onToggleGraphModal();

    this.speedBtn = document.createElement('button');
    this.speedBtn.className = 'btn';
    this.speedBtn.textContent = '1x';
    this.speedBtn.onclick = () => this.callbacks.onToggleSpeed();

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.className = 'btn';
    this.pauseBtn.textContent = 'Pausa';
    this.pauseBtn.onclick = () => this.callbacks.onTogglePause();

    this.fitBtn = document.createElement('button');
    this.fitBtn.className = 'btn';
    this.fitBtn.textContent = 'Centrar';
    this.fitBtn.onclick = () => this.callbacks.onFitView();

    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn';
    resetBtn.textContent = 'Reiniciar';
    resetBtn.onclick = () => {
      this.bannerDismissed = false;
      this.callbacks.onReset();
    };

    controls.append(this.graphBtn, this.speedBtn, this.pauseBtn, this.fitBtn, resetBtn);
    topBar.append(brand, kpis, controls);

    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    this.statusEl = document.createElement('div');
    this.statusEl.className = 'hud-status';

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'toolbar';
    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.className = `tool-btn${tool.id === 'delete' ? ' delete' : ''}`;
      btn.innerHTML = `
        <span class="tool-key">${tool.key}</span>
        <span>${tool.label}</span>
        ${tool.cost ? `<span class="tool-cost">${tool.cost}</span>` : ''}
      `;
      btn.onclick = () => this.callbacks.onSelectTool(tool.id);
      this.toolButtons.set(tool.id, btn);
      this.toolbarEl.appendChild(btn);
    }

    this.townBarEl = document.createElement('div');
    this.townBarEl.className = 'town-bar';

    bottom.append(this.statusEl, this.toolbarEl, this.townBarEl);

    this.altLegend = document.createElement('div');
    this.altLegend.className = 'alt-legend';
    this.altLegend.innerHTML = `
      <strong>Capa Grafos (Alt)</strong>
      <div class="legend-row"><span class="swatch" style="background:#2563EB"></span><span>Ruta óptima δ(s,t)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#DC2626"></span><span>Corte mínimo (S*, T*)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#2D7D5B"></span><span>Flujo activo</span></div>
    `;

    this.victoryBanner = document.createElement('div');
    this.victoryBanner.className = 'victory-banner';
    this.victorySummary = document.createElement('span');
    const closeBanner = document.createElement('button');
    closeBanner.className = 'btn';
    closeBanner.textContent = 'Continuar';
    closeBanner.onclick = () => {
      this.bannerDismissed = true;
      this.victoryBanner.classList.remove('visible');
    };
    this.victoryBanner.append(this.victorySummary, closeBanner);

    this.root.append(topBar, this.victoryBanner, this.altLegend, bottom);

    this.kpiBudget = topBar.querySelector('#kpi-budget')!;
    this.kpiReputation = topBar.querySelector('#kpi-reputation')!;
    this.kpiQuality = topBar.querySelector('#kpi-quality')!;
    this.kpiSuspicion = topBar.querySelector('#kpi-suspicion')!;
    this.kpiGoal = topBar.querySelector('#kpi-goal')!;
  }

  update(state: GameState): void {
    const milestone = MILESTONES[state.milestoneIndex];
    const webEffects = computeWebEffects(state.unlockedWebNodes);
    const effectiveDemand = milestone.demand + webEffects.demandBonus;
    const { analysis } = state;

    this.milestoneLabelEl.textContent = milestone.name;
    this.kpiBudget.textContent = `$${state.budget}`;

    this.kpiReputation.textContent = `${state.reputation.toFixed(1)}★`;
    this.kpiReputation.className = `kpi-value ${
      state.reputation >= RESTAURANT_UNLOCK_REPUTATION
        ? 'ok'
        : state.reputation >= 2.5
          ? 'warn'
          : 'bad'
    }`;

    if (analysis.connected) {
      this.kpiQuality.textContent = `${analysis.productQuality}%`;
      this.kpiQuality.className = `kpi-value ${
        analysis.productQuality >= 75
          ? 'ok'
          : analysis.productQuality >= 50
            ? 'warn'
            : 'bad'
      }`;
    } else if (state.town.registeredOrders > 0) {
      this.kpiQuality.textContent = `${state.town.registeredQuality}%`;
      this.kpiQuality.className = 'kpi-value warn';
    } else if (state.town.rawMushrooms > 0) {
      this.kpiQuality.textContent = `${state.town.rawQuality}%`;
      this.kpiQuality.className = 'kpi-value bad';
    } else {
      this.kpiQuality.textContent = '—';
      this.kpiQuality.className = 'kpi-value';
    }

    this.kpiSuspicion.textContent = `${state.town.suspicion}%`;
    this.kpiSuspicion.className = `kpi-value ${
      state.town.suspicion >= 75 ? 'bad' : state.town.suspicion >= 40 ? 'warn' : 'ok'
    }`;

    const flowVal = Math.floor(analysis.maxFlow);
    this.kpiGoal.textContent = `${flowVal} / ${effectiveDemand}`;
    this.kpiGoal.className = `kpi-value ${
      flowVal >= effectiveDemand ? 'ok' : flowVal > 0 ? 'warn' : 'bad'
    }`;

    let dotsHtml = '';
    for (let i = 0; i < MILESTONE_STREAK_TARGET; i++) {
      dotsHtml += `<span class="streak-dot${i < state.milestoneStreak ? ' filled' : ''}"></span>`;
    }
    this.streakDotsEl.innerHTML = dotsHtml;

    const isTown = state.viewMode === 'town';
    const isNetwork = state.viewMode === 'network';
    const isInterior = state.viewMode === 'interior';

    this.townViewBtn.classList.toggle(
      'active',
      isTown || (isInterior && state.interior?.returnView === 'town'),
    );
    this.networkViewBtn.classList.toggle(
      'active',
      isNetwork || (isInterior && state.interior?.returnView === 'network'),
    );

    if (isInterior) {
      this.contextActionBtn.style.display = 'inline-flex';
      this.contextActionBtn.textContent = 'Salir [Esc]';
      this.contextActionBtn.classList.add('active');
    } else if (isNetwork && state.selectedNodeId) {
      const selNode = getNodeById(state, state.selectedNodeId);
      this.contextActionBtn.style.display = 'inline-flex';
      this.contextActionBtn.textContent = selNode ? `Entrar ${selNode.label} [E]` : 'Entrar [E]';
      this.contextActionBtn.classList.remove('active');
    } else if (isTown) {
      const nearby = getNearbyTownInteraction(state);
      if (nearby) {
        this.contextActionBtn.style.display = 'inline-flex';
        this.contextActionBtn.textContent = nearby.kind === 'door' ? 'Entrar [E]' : '[E]';
        this.contextActionBtn.classList.remove('active');
      } else {
        this.contextActionBtn.style.display = 'none';
      }
    } else {
      this.contextActionBtn.style.display = 'none';
    }

    this.graphBtn.classList.toggle('alt-active', state.graphModalOpen);
    this.pauseBtn.textContent = state.paused ? 'Reanudar' : 'Pausa';
    this.pauseBtn.classList.toggle('active', state.paused);
    this.speedBtn.textContent = `${state.speedMultiplier}x`;

    const altActive = isNetwork && (state.altHeld || state.altLocked);
    this.fitBtn.style.display = isNetwork ? 'inline-flex' : 'none';
    this.altLegend.classList.toggle('visible', altActive);

    this.toolbarEl.style.display = isNetwork ? 'flex' : 'none';
    this.townBarEl.style.display = isNetwork ? 'none' : 'flex';

    if (isNetwork) {
      for (const [toolId, btn] of this.toolButtons) {
        btn.classList.toggle('active', state.activeTool === toolId);
      }
    } else {
      const webCount = state.unlockedWebNodes.length;
      this.townBarEl.innerHTML = `
        <span class="town-chip"><span class="tool-key">WASD</span> Mover</span>
        <span class="town-chip"><span class="tool-key">E</span> Hablar / Usar</span>
        <span class="town-chip"><span class="tool-key">Tab</span> Red</span>
        <span class="town-divider"></span>
        <span class="town-stat">Hongos: <strong>${state.town.rawMushrooms}</strong></span>
        <span class="town-stat">Paquetes: <strong>${state.town.registeredOrders}</strong></span>
        <span class="town-stat">Web: <strong>${webCount}/${WEB_DAG_NODES.length}</strong></span>
      `;
    }

    const hint = this.computeCompactHint(state);
    this.statusEl.textContent = hint;
    this.statusEl.style.display = hint ? 'block' : 'none';

    if (state.milestoneCompleted && !this.bannerDismissed) {
      this.victorySummary.textContent = `¡${milestone.name} completado! Entregas estables (${effectiveDemand} uds/ciclo).`;
      this.victoryBanner.classList.add('visible');
    } else if (!state.milestoneCompleted) {
      this.victoryBanner.classList.remove('visible');
    }
  }

  private computeCompactHint(state: GameState): string {
    if (state.viewMode === 'town') {
      const nearby = getNearbyTownInteraction(state);
      if (nearby) return `[E] ${nearby.label}`;
      return state.statusMessage;
    }

    if (state.viewMode === 'interior') {
      const station = getNearbyInteriorStation(state);
      if (station) return `[E] ${station.label}`;
      return state.statusMessage;
    }

    if (state.selectedEdgeStartNodeId) {
      return 'Haz clic en el nodo destino (Esc cancela).';
    }
    if (state.selectedNodeId) {
      const sel = getNodeById(state, state.selectedNodeId);
      if (sel) return `${sel.label} seleccionado · [E] o doble clic para entrar.`;
    }
    return state.statusMessage;
  }
}
