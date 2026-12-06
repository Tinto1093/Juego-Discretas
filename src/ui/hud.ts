import type { TerrainType } from '../core/graph';
import { NODE_SPECS, RESTAURANT_UNLOCK_REPUTATION } from '../simulation/constants';
import { getNodeById } from '../simulation/engine';
import { getActiveMission } from '../simulation/missions';
import { type GameState, type ToolMode } from '../simulation/state';
import { WEB_DAG_NODES } from '../simulation/webTree';

export interface HudCallbacks {
  onToggleMap: () => void;
  onOpenCharacterMenu: () => void;
  onSelectTool: (tool: ToolMode) => void;
  onTogglePause: () => void;
  onDebugAction: (
    action: 'graph' | 'money' | 'dag' | 'step' | 'rep' | 'alt' | 'tp_town' | 'tp_pollito',
  ) => void;
  onFitView: () => void;
}

interface ToolDef {
  id: ToolMode;
  key: string;
  label: string;
  cost?: string;
}

const TOOLS: ToolDef[] = [
  { id: 'source', key: '1', label: 'Proveedor', cost: `$${NODE_SPECS.source.cost}` },
  { id: 'dryer', key: '2', label: 'Secadero', cost: `$${NODE_SPECS.dryer.cost}` },
  { id: 'packer', key: '3', label: 'Empaque', cost: `$${NODE_SPECS.packer.cost}` },
  { id: 'trail', key: '4', label: 'Ruta' },
  { id: 'select', key: '0', label: 'Mover' },
  { id: 'delete', key: '5', label: 'Borrar' },
];

const MINIMAP_W = 96;
const MINIMAP_H = 68;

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
  '¡Finca de Pollito descubierta!',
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
  'No se permiten auto-lazos',
  'Selecciona dos nodos',
  'Máximo ',
  'No puedes borrar',
  'No se pudo',
];

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private minimapBtn!: HTMLButtonElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapTerrainCache: HTMLCanvasElement | null = null;

  private kpiBudget!: HTMLElement;
  private kpiReputation!: HTMLElement;
  private kpiSuspicion!: HTMLElement;

  private missionTitleEl!: HTMLElement;
  private missionDescEl!: HTMLElement;
  private missionsBoxEl!: HTMLElement;

  private pauseBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  private debugBarEl!: HTMLElement;

  private networkFeedbackEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private altLegend!: HTMLElement;
  private toolButtons = new Map<ToolMode, HTMLButtonElement>();

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    const topRow = document.createElement('div');
    topRow.className = 'hud-top-row';

    // Arriba izquierda: Minimapa [M] + 3 KPIs al lado + Caja de Misiones debajo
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
      <div class="kpi"><span class="kpi-label">Reputación</span><span class="kpi-value" id="kpi-reputation">2.0★</span></div>
      <div class="kpi"><span class="kpi-label">Sospecha</span><span class="kpi-value" id="kpi-suspicion">0%</span></div>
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

    topControls.append(this.pauseBtn, this.menuBtn);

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
      { label: 'Ir: Pollito', action: 'tp_pollito' },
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

    topRight.append(topControls, this.debugBarEl);
    topRow.append(topLeft, topRight);

    // Parte inferior (solo vista Red)
    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    this.networkFeedbackEl = document.createElement('div');
    this.networkFeedbackEl.className = 'hud-network-feedback';

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'toolbar';
    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tool-btn${tool.id === 'delete' ? ' delete' : ''}`;
      btn.innerHTML = `
        <span class="tool-key">${tool.key}</span>
        <span>${tool.label}</span>
        ${tool.cost ? `<span class="tool-cost">${tool.cost}</span>` : ''}
      `;
      btn.onclick = () => {
        btn.blur();
        this.callbacks.onSelectTool(tool.id);
      };
      this.toolButtons.set(tool.id, btn);
      this.toolbarEl.appendChild(btn);
    }

    const toolDivider = document.createElement('span');
    toolDivider.className = 'tool-divider';

    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'tool-btn tool-btn-compact';
    fitBtn.textContent = 'Centrar';
    fitBtn.onclick = () => {
      fitBtn.blur();
      this.callbacks.onFitView();
    };

    const toolbarMenuBtn = document.createElement('button');
    toolbarMenuBtn.type = 'button';
    toolbarMenuBtn.className = 'tool-btn tool-btn-compact';
    toolbarMenuBtn.innerHTML = `<span class="tool-key">F</span><span>Menú</span>`;
    toolbarMenuBtn.onclick = () => {
      toolbarMenuBtn.blur();
      this.callbacks.onOpenCharacterMenu();
    };

    this.toolbarEl.append(toolDivider, fitBtn, toolbarMenuBtn);

    bottom.append(this.networkFeedbackEl, this.toolbarEl);

    this.altLegend = document.createElement('div');
    this.altLegend.className = 'alt-legend';
    this.altLegend.innerHTML = `
      <strong>Capa Grafos (Alt)</strong>
      <div class="legend-row"><span class="swatch" style="background:#2563EB"></span><span>Ruta óptima δ(s,t)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#DC2626"></span><span>Corte mínimo (S*, T*)</span></div>
      <div class="legend-row"><span class="swatch" style="background:#2D7D5B"></span><span>Flujo activo</span></div>
    `;

    this.root.append(topRow, this.altLegend, bottom);

    this.kpiBudget = kpis.querySelector('#kpi-budget')!;
    this.kpiReputation = kpis.querySelector('#kpi-reputation')!;
    this.kpiSuspicion = kpis.querySelector('#kpi-suspicion')!;
  }

  update(state: GameState): void {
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

    const mission = getActiveMission(state);
    this.missionTitleEl.textContent = mission.title;
    this.missionDescEl.textContent = mission.description;
    this.missionsBoxEl.classList.toggle('completed', mission.completed);

    const isNetwork = state.viewMode === 'network';
    this.minimapBtn.classList.toggle('active', isNetwork);
    this.renderMinimap(state);

    this.pauseBtn.textContent = state.paused ? 'Reanudar' : 'Pausa';
    this.pauseBtn.classList.toggle('active', state.paused);
    this.menuBtn.classList.toggle('active', state.characterMenuOpen);
    this.debugBarEl.classList.toggle('visible', state.debugMode);

    const altActive = isNetwork && (state.altHeld || state.altLocked);
    this.altLegend.classList.toggle('visible', altActive);

    this.toolbarEl.style.display = isNetwork ? 'flex' : 'none';
    if (isNetwork) {
      for (const [toolId, btn] of this.toolButtons) {
        btn.classList.toggle('active', state.activeTool === toolId);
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
  }

  private getNetworkFeedback(state: GameState): { text: string; isError: boolean } | null {
    if (state.selectedEdgeStartNodeId !== null) {
      return { text: 'Haz clic en el nodo destino (Esc cancela).', isError: false };
    }
    const msg = state.statusMessage.trim();
    if (!msg) return null;
    if (GENERIC_STATUS_PREFIXES.some((prefix) => msg.startsWith(prefix))) {
      return null;
    }
    const isError = NETWORK_ERROR_PREFIXES.some((prefix) => msg.startsWith(prefix));
    return { text: msg, isError };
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
              : '#EF4444';

      ctx.fillStyle = '#140B06';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = color;
      ctx.fillRect(x - 2, y - 2, 4, 4);

      if (node.id === state.currentNodeId) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 5, y - 5, 10, 10);
      }
    }
  }
}
