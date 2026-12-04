import {
  MILESTONES,
  MILESTONE_STREAK_TARGET,
  NODE_SPECS,
  RESTAURANT_UNLOCK_REPUTATION,
} from '../simulation/constants';
import { getNodeById, isRestaurantUnlocked } from '../simulation/engine';
import { getNearbyInteriorStation } from '../simulation/interiors';
import { isAltVisionActive, type GameState, type ToolMode } from '../simulation/state';
import { getNearbyTownInteraction } from '../simulation/town';
import { computeWebEffects } from '../simulation/webTree';

export interface HudCallbacks {
  onSwitchView: (view: 'town' | 'network') => void;
  onContextualEnterExit: () => void;
  onSelectTool: (tool: ToolMode) => void;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onToggleAltLock: () => void;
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
  { id: 'source', key: '1', label: 'Bosque (s)', cost: `$${NODE_SPECS.source.cost}` },
  { id: 'dryer', key: '2', label: 'Secadero', cost: `$${NODE_SPECS.dryer.cost}` },
  { id: 'packer', key: '3', label: 'Empaque', cost: `$${NODE_SPECS.packer.cost}` },
  { id: 'market', key: '4', label: 'Mercado (t)', cost: `$${NODE_SPECS.market.cost}` },
  { id: 'trail', key: '5', label: 'Sendero (cap 10)', cost: 'según w' },
  { id: 'select', key: '0', label: 'Mover / Selec.' },
  { id: 'delete', key: '6', label: 'Borrar', cost: '+50%' },
];

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private milestoneLabelEl!: HTMLElement;
  private kpiBudget!: HTMLElement;
  private kpiReputation!: HTMLElement;
  private kpiQuality!: HTMLElement;
  private kpiFlow!: HTMLElement;
  private kpiDijkstra!: HTMLElement;
  private kpiMst!: HTMLElement;
  private kpiMargin!: HTMLElement;
  private streakDotsEl!: HTMLElement;
  private statusEl!: HTMLElement;

  private townViewBtn!: HTMLButtonElement;
  private networkViewBtn!: HTMLButtonElement;
  private contextActionBtn!: HTMLButtonElement;

  private pauseBtn!: HTMLButtonElement;
  private speedBtn!: HTMLButtonElement;
  private altBtn!: HTMLButtonElement;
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
    titleSpan.textContent = 'How to Sell Mushrooms Online';

    const viewSwitch = document.createElement('div');
    viewSwitch.className = 'view-switcher';

    this.townViewBtn = document.createElement('button');
    this.townViewBtn.className = 'btn view-btn';
    this.townViewBtn.textContent = 'Pueblo';
    this.townViewBtn.title = 'Vista del pueblo (Tab para alternar)';
    this.townViewBtn.onclick = () => this.callbacks.onSwitchView('town');

    this.networkViewBtn = document.createElement('button');
    this.networkViewBtn.className = 'btn view-btn';
    this.networkViewBtn.textContent = 'Red [Tab]';
    this.networkViewBtn.title = 'Mapa logístico de grafos (Tab / M)';
    this.networkViewBtn.onclick = () => this.callbacks.onSwitchView('network');

    this.contextActionBtn = document.createElement('button');
    this.contextActionBtn.className = 'btn view-btn context-btn';
    this.contextActionBtn.textContent = 'Entrar [E]';
    this.contextActionBtn.onclick = () => this.callbacks.onContextualEnterExit();

    viewSwitch.append(this.townViewBtn, this.networkViewBtn, this.contextActionBtn);

    const milestoneWrap = document.createElement('span');
    milestoneWrap.className = 'hud-milestone';
    this.milestoneLabelEl = document.createElement('span');
    this.milestoneLabelEl.textContent = `${MILESTONES[0].name} · D₁ = ${MILESTONES[0].demand}`;
    this.streakDotsEl = document.createElement('span');
    this.streakDotsEl.className = 'streak-dots';
    milestoneWrap.append(this.milestoneLabelEl, this.streakDotsEl);

    brand.append(titleSpan, viewSwitch, milestoneWrap);

    const kpis = document.createElement('div');
    kpis.className = 'hud-kpis';
    kpis.innerHTML = `
      <div class="kpi"><span class="kpi-label">Presupuesto</span><span class="kpi-value" id="kpi-budget">$0</span></div>
      <div class="kpi"><span class="kpi-label">Reputación</span><span class="kpi-value" id="kpi-reputation">2.0★</span></div>
      <div class="kpi"><span class="kpi-label">Calidad</span><span class="kpi-value" id="kpi-quality">—</span></div>
      <div class="kpi"><span class="kpi-label">Flujo |f*| / D₁</span><span class="kpi-value" id="kpi-flow">0 / ${MILESTONES[0].demand}</span></div>
      <div class="kpi"><span class="kpi-label">Ruta δ(s,t)</span><span class="kpi-value" id="kpi-dijkstra">—</span></div>
      <div class="kpi"><span class="kpi-label">Margen / u</span><span class="kpi-value" id="kpi-margin">—</span></div>
      <div class="kpi"><span class="kpi-label">Eficiencia MST</span><span class="kpi-value" id="kpi-mst">—</span></div>
    `;

    const controls = document.createElement('div');
    controls.className = 'hud-controls';

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.className = 'btn';
    this.pauseBtn.textContent = 'Pausa';
    this.pauseBtn.onclick = () => this.callbacks.onTogglePause();

    this.speedBtn = document.createElement('button');
    this.speedBtn.className = 'btn';
    this.speedBtn.textContent = '1x';
    this.speedBtn.onclick = () => this.callbacks.onToggleSpeed();

    this.altBtn = document.createElement('button');
    this.altBtn.className = 'btn';
    this.altBtn.textContent = 'Alt · Grafos';
    this.altBtn.title = 'Mantener tecla Alt o pulsar para fijar la Visión de Grafos';
    this.altBtn.onclick = () => this.callbacks.onToggleAltLock();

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

    controls.append(this.pauseBtn, this.speedBtn, this.altBtn, this.fitBtn, resetBtn);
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
      <strong>Visión de Grafos (Alt)</strong>
      <div class="legend-row"><span class="swatch" style="background:#2563EB"></span><span>Ruta óptima Dijkstra δ(s,t)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#DC2626"></span><span>Corte mínimo (S*, T*) — atasco real</span></div>
      <div class="legend-row"><span class="swatch" style="background:#2D7D5B"></span><span>Arista con flujo f(e) &lt; c(e)</span></div>
    `;

    this.victoryBanner = document.createElement('div');
    this.victoryBanner.className = 'victory-banner';
    this.victorySummary = document.createElement('span');
    const closeBanner = document.createElement('button');
    closeBanner.className = 'btn';
    closeBanner.textContent = 'Seguir optimizando';
    closeBanner.onclick = () => {
      this.bannerDismissed = true;
      this.victoryBanner.classList.remove('visible');
    };
    this.victoryBanner.append(this.victorySummary, closeBanner);

    this.root.append(topBar, this.victoryBanner, this.altLegend, bottom);

    this.kpiBudget = topBar.querySelector('#kpi-budget')!;
    this.kpiReputation = topBar.querySelector('#kpi-reputation')!;
    this.kpiQuality = topBar.querySelector('#kpi-quality')!;
    this.kpiFlow = topBar.querySelector('#kpi-flow')!;
    this.kpiDijkstra = topBar.querySelector('#kpi-dijkstra')!;
    this.kpiMst = topBar.querySelector('#kpi-mst')!;
    this.kpiMargin = topBar.querySelector('#kpi-margin')!;
  }

  update(state: GameState): void {
    const milestone = MILESTONES[state.milestoneIndex];
    const webEffects = computeWebEffects(state.unlockedWebNodes);
    const effectiveDemand = milestone.demand + webEffects.demandBonus;
    const { analysis } = state;

    this.milestoneLabelEl.textContent = `${milestone.name} · D₁ = ${effectiveDemand}`;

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

    const flowVal = Math.floor(analysis.maxFlow);
    this.kpiFlow.textContent = `${flowVal} / ${effectiveDemand}`;
    this.kpiFlow.className = `kpi-value ${
      flowVal >= effectiveDemand ? 'ok' : flowVal > 0 ? 'warn' : 'bad'
    }`;

    this.kpiDijkstra.textContent = analysis.connected
      ? analysis.shortestPathDistance.toFixed(1)
      : '—';

    this.kpiMargin.textContent = analysis.connected
      ? `$${analysis.marginPerUnit.toFixed(1)}`
      : '—';

    this.kpiMst.textContent =
      analysis.infraEfficiencyPct !== null ? `${analysis.infraEfficiencyPct}%` : '—';

    // Puntos de racha de ciclos sostenidos
    let dotsHtml = '';
    for (let i = 0; i < MILESTONE_STREAK_TARGET; i++) {
      dotsHtml += `<span class="streak-dot${i < state.milestoneStreak ? ' filled' : ''}"></span>`;
    }
    this.streakDotsEl.innerHTML = dotsHtml;

    // Selector de vista y botón contextual Entrar / Salir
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
      this.contextActionBtn.disabled = false;
      this.contextActionBtn.classList.add('active');
    } else if (isNetwork && state.selectedNodeId) {
      const selNode = getNodeById(state, state.selectedNodeId);
      this.contextActionBtn.style.display = 'inline-flex';
      this.contextActionBtn.textContent = selNode ? `Entrar ${selNode.label} [E]` : 'Entrar [E]';
      this.contextActionBtn.disabled = false;
      this.contextActionBtn.classList.remove('active');
    } else if (isTown) {
      const nearby = getNearbyTownInteraction(state);
      if (nearby) {
        this.contextActionBtn.style.display = 'inline-flex';
        this.contextActionBtn.textContent = nearby.kind === 'door' ? 'Entrar [E]' : 'Interactuar [E]';
        this.contextActionBtn.disabled = false;
        this.contextActionBtn.classList.remove('active');
      } else {
        this.contextActionBtn.style.display = 'none';
      }
    } else {
      this.contextActionBtn.style.display = 'none';
    }

    this.pauseBtn.textContent = state.paused ? 'Reanudar' : 'Pausa';
    this.pauseBtn.classList.toggle('active', state.paused);
    this.speedBtn.textContent = `${state.speedMultiplier}x`;

    const altActive = isNetwork && isAltVisionActive(state);
    this.altBtn.classList.toggle('alt-active', altActive);
    this.altBtn.style.display = isNetwork ? 'inline-flex' : 'none';
    this.fitBtn.style.display = isNetwork ? 'inline-flex' : 'none';
    this.altLegend.classList.toggle('visible', altActive);

    // Bottom bar contextual por viewMode
    this.toolbarEl.style.display = isNetwork ? 'flex' : 'none';
    this.townBarEl.style.display = isNetwork ? 'none' : 'flex';

    if (isNetwork) {
      for (const [toolId, btn] of this.toolButtons) {
        btn.classList.toggle('active', state.activeTool === toolId);
      }
    } else {
      const restaurantOpen = isRestaurantUnlocked(state);
      const webCount = state.unlockedWebNodes.length;
      this.townBarEl.innerHTML = `
        <span class="town-chip"><span class="tool-key">WASD</span> Mover</span>
        <span class="town-chip"><span class="tool-key">E</span> ${isInterior ? 'Usar estación' : 'Interactuar / Entrar'}</span>
        <span class="town-chip"><span class="tool-key">Tab</span> Mapa de Red</span>
        <span class="town-divider"></span>
        <span class="town-stat">Mochila: <strong>${state.town.rawMushrooms}</strong> hongos</span>
        <span class="town-stat">Registrados: <strong>${state.town.registeredOrders}</strong></span>
        <span class="town-stat">Web DAG: <strong>${webCount}/10</strong></span>
        <span class="town-stat ${restaurantOpen ? 'ok' : ''}">Restaurante: <strong>${restaurantOpen ? '¡Abierto!' : 'Meta 4.0★ + Red'}</strong></span>
      `;
    }

    this.statusEl.textContent = this.computeContextualHint(state, effectiveDemand);

    if (state.milestoneCompleted && !this.bannerDismissed) {
      const mstText =
        analysis.infraEfficiencyPct !== null ? `${analysis.infraEfficiencyPct}%` : '—';
      this.victorySummary.textContent = `¡Hito 1 completado! |f*|=${flowVal} · δ(s,t)=${analysis.shortestPathDistance.toFixed(1)} · Calidad=${analysis.productQuality}% · Eficiencia MST=${mstText}`;
      this.victoryBanner.classList.add('visible');
    } else if (!state.milestoneCompleted) {
      this.victoryBanner.classList.remove('visible');
    }
  }

  private computeContextualHint(state: GameState, effectiveDemand: number): string {
    if (state.viewMode === 'town') {
      const nearby = getNearbyTownInteraction(state);
      if (nearby) {
        return `Pulsa [E] para: ${nearby.label}.`;
      }
      if (state.town.rawMushrooms > 0) {
        return `Llevas ${state.town.rawMushrooms} hongos frescos (${state.town.rawQuality}%). Ve donde Carlitos (noreste) o entra a su casa [E].`;
      }
      if (state.town.registeredOrders > 0) {
        return `Tienes ${state.town.registeredOrders} pedidos registrados. Ve a la Oficina de Correo (centro) y pulsa [E] para despachar.`;
      }
      if (state.town.manualDispatches === 0) {
        return 'Explora con WASD/Flechas: recoge hongos con Pollito (suroeste), regístralos con Carlitos (noreste) y despacha en Correo.';
      }
      return state.statusMessage;
    }

    if (state.viewMode === 'interior') {
      const station = getNearbyInteriorStation(state);
      if (station) {
        return `Pulsa [E]: ${station.label} — ${station.sublabel}`;
      }
      return state.statusMessage;
    }

    // viewMode === 'network'
    if (state.selectedEdgeStartNodeId) {
      return 'Haz clic en el nodo destino para trazar el sendero (Esc para cancelar).';
    }
    if (state.selectedNodeId) {
      const sel = getNodeById(state, state.selectedNodeId);
      if (sel) {
        const capPart = sel.kind !== 'market' ? ` · Cap Nv.${sel.capacityLevel}` : '';
        return `Nodo ${sel.label} seleccionado (Calidad Nv.${sel.qualityLevel}${capPart}): pulsa [E] o doble clic para entrar a su interior.`;
      }
    }
    if (!state.analysis.hasSourceAndMarket) {
      return state.statusMessage;
    }
    if (!state.analysis.connected) {
      return 'Red incompleta: conecta Bosque (s) -> Secadero -> Empaque -> Mercado (t).';
    }
    if (state.analysis.maxFlow < effectiveDemand) {
      return `Flujo actual |f*|=${Math.floor(state.analysis.maxFlow)} < ${effectiveDemand}. Pulsa Alt para ver el corte mínimo (S*, T*) y añade senderos paralelos en los tramos saturados.`;
    }
    if (!state.milestoneCompleted) {
      return `¡Capacidad suficiente (|f*|=${Math.floor(state.analysis.maxFlow)})! Sosteniendo entregas: ciclo ${state.milestoneStreak}/${MILESTONE_STREAK_TARGET}.`;
    }
    return state.statusMessage;
  }
}
