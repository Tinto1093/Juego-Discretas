import { validateDag } from '../core/graph';
import type { SpriteRegistry } from '../render/spriteRegistry';
import { MILESTONES } from '../simulation/constants';
import {
  getNodeById,
  registerOrderWithCarlitos,
  unlockWebUpgrade,
} from '../simulation/engine';
import type { CustomerReview, GameState } from '../simulation/state';
import { applyDialogueOption } from '../simulation/town';
import {
  WEB_BRANCH_META,
  WEB_DAG_NODES,
  canUnlockWebNode,
  computeWebEffects,
  type WebBranchId,
  type WebUpgradeEffects,
  type WebUpgradeNode,
} from '../simulation/webTree';

export interface ModalCallbacks {
  onStateChanged: () => void;
  onShowAltInNetwork: () => void;
}

function formatEffects(effects: WebUpgradeEffects): string[] {
  const tags: string[] = [];
  if (effects.priceBonus) tags.push(`+$${effects.priceBonus.toFixed(1)} precio`);
  if (effects.shippingDiscountPct) {
    tags.push(`-${Math.round(effects.shippingDiscountPct * 100)}% envío`);
  }
  if (effects.qualityRetentionBonus) {
    tags.push(`+${effects.qualityRetentionBonus}% calidad`);
  }
  if (effects.reputationGainBonus) {
    tags.push(`+${effects.reputationGainBonus.toFixed(2)}★ rep.`);
  }
  if (effects.complaintDampening) {
    tags.push(`-${Math.round(effects.complaintDampening * 100)}% quejas`);
  }
  if (effects.flowCapacityBonus) {
    tags.push(`+${effects.flowCapacityBonus} cap. flujo`);
  }
  if (effects.demandBonus) {
    tags.push(`+${effects.demandBonus} demanda`);
  }
  if (effects.suspicionReduction) {
    tags.push(`-${Math.round(effects.suspicionReduction * 100)}% sospecha`);
  }
  return tags;
}

function renderStars(stars: number): string {
  const clamped = Math.max(1, Math.min(5, Math.round(stars)));
  return '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
}

export class ModalController {
  private readonly sprites: SpriteRegistry;
  private readonly callbacks: ModalCallbacks;

  private readonly pcBackdrop: HTMLElement;
  private readonly pcDialog: HTMLElement;
  private selectedWebNodeId: string = 'ux_catalog';
  private lastPcSig = '';

  private readonly graphBackdrop: HTMLElement;
  private readonly graphDialog: HTMLElement;
  private lastGraphSig = '';

  private readonly dialogueBox: HTMLElement;
  private lastDialogueSig = '';

  private currentState: GameState | null = null;

  constructor(root: HTMLElement, sprites: SpriteRegistry, callbacks: ModalCallbacks) {
    this.sprites = sprites;
    this.callbacks = callbacks;

    // 1. Modal PC de Carlitos
    this.pcBackdrop = document.createElement('div');
    this.pcBackdrop.className = 'modal-backdrop';
    this.pcBackdrop.addEventListener('click', (e) => {
      if (e.target === this.pcBackdrop && this.currentState) {
        this.closeCarlitosPc(this.currentState);
      }
    });

    this.pcDialog = document.createElement('div');
    this.pcDialog.className = 'pc-modal';
    this.pcDialog.setAttribute('role', 'dialog');
    this.pcDialog.setAttribute('aria-modal', 'true');
    this.pcBackdrop.appendChild(this.pcDialog);

    // 2. Modal dedicado de Matemáticas Discretas (Grafos [G])
    this.graphBackdrop = document.createElement('div');
    this.graphBackdrop.className = 'modal-backdrop';
    this.graphBackdrop.addEventListener('click', (e) => {
      if (e.target === this.graphBackdrop && this.currentState) {
        this.closeGraphModal(this.currentState);
      }
    });

    this.graphDialog = document.createElement('div');
    this.graphDialog.className = 'graph-modal';
    this.graphDialog.setAttribute('role', 'dialog');
    this.graphDialog.setAttribute('aria-modal', 'true');
    this.graphBackdrop.appendChild(this.graphDialog);

    // 3. Caja de diálogo con NPCs
    this.dialogueBox = document.createElement('div');
    this.dialogueBox.className = 'npc-dialogue';

    root.append(this.pcBackdrop, this.graphBackdrop, this.dialogueBox);
  }

  closeCarlitosPc(state: GameState): void {
    if (!state.carlitosPcOpen) return;
    state.carlitosPcOpen = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeGraphModal(state: GameState): void {
    if (!state.graphModalOpen) return;
    state.graphModalOpen = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeDialogue(state: GameState): void {
    if (!state.activeDialogue) return;
    state.activeDialogue = null;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  update(state: GameState): void {
    this.currentState = state;
    this.updateCarlitosPc(state);
    this.updateGraphModal(state);
    this.updateDialogue(state);
  }

  private updateCarlitosPc(state: GameState): void {
    this.pcBackdrop.classList.toggle('visible', state.carlitosPcOpen);
    if (!state.carlitosPcOpen) {
      this.lastPcSig = 'closed';
      return;
    }

    const sig = [
      'open',
      state.budget,
      state.reputation.toFixed(2),
      state.town.rawMushrooms,
      state.town.rawQuality,
      state.town.registeredOrders,
      state.unlockedWebNodes.join(','),
      state.reviews.length,
      state.reviews[0]?.id ?? '',
      this.selectedWebNodeId,
    ].join('|');

    if (sig === this.lastPcSig) return;
    this.lastPcSig = sig;
    this.renderCarlitosPc(state);
  }

  private updateGraphModal(state: GameState): void {
    this.graphBackdrop.classList.toggle('visible', state.graphModalOpen);
    if (!state.graphModalOpen) {
      this.lastGraphSig = 'closed';
      return;
    }

    const { analysis } = state;
    const sig = [
      'open',
      state.nodes.length,
      state.edges.length,
      analysis.maxFlow,
      analysis.shortestPathDistance,
      analysis.infraEfficiencyPct ?? 'null',
      state.unlockedWebNodes.join(','),
      state.altLocked,
    ].join('|');

    if (sig === this.lastGraphSig) return;
    this.lastGraphSig = sig;
    this.renderGraphModal(state);
  }

  private updateDialogue(state: GameState): void {
    const dlg = state.activeDialogue;
    this.dialogueBox.classList.toggle('visible', dlg !== null);
    if (!dlg) {
      this.lastDialogueSig = 'closed';
      return;
    }

    const sig = [
      dlg.npcId,
      dlg.text,
      dlg.options.map((o) => `${o.id}:${o.label}`).join(','),
    ].join('|');

    if (sig === this.lastDialogueSig) return;
    this.lastDialogueSig = sig;
    this.renderDialogue(state);
  }

  private renderDialogue(state: GameState): void {
    const dlg = state.activeDialogue;
    if (!dlg) return;

    this.dialogueBox.innerHTML = '';

    const portraitWrap = document.createElement('div');
    portraitWrap.className = 'npc-portrait-wrap';
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      this.sprites.drawSprite(ctx, dlg.spriteId, 4, 4, 56, 56);
    }
    portraitWrap.appendChild(canvas);

    const content = document.createElement('div');
    content.className = 'npc-dialogue-content';

    const header = document.createElement('div');
    header.className = 'npc-dialogue-header';
    header.innerHTML = `
      <div>
        <strong>${dlg.speaker}</strong>
        <span class="npc-dialogue-sub">${dlg.subtitle}</span>
      </div>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => this.closeDialogue(state);
    header.appendChild(closeBtn);

    const textEl = document.createElement('p');
    textEl.className = 'npc-dialogue-text';
    textEl.textContent = dlg.text;

    const actions = document.createElement('div');
    actions.className = 'npc-dialogue-actions';
    dlg.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.className = `btn${idx === 0 && opt.action !== 'close' ? ' pc-upload-btn' : ''}`;
      const keyLabel = opt.action === 'close' ? 'Esc' : String(idx + 1);
      btn.textContent = `[${keyLabel}] ${opt.label}`;
      btn.onclick = () => {
        applyDialogueOption(state, opt.id);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      actions.appendChild(btn);
    });

    content.append(header, textEl, actions);
    this.dialogueBox.append(portraitWrap, content);
  }

  private renderGraphModal(state: GameState): void {
    this.graphDialog.innerHTML = '';
    const { analysis } = state;
    const milestone = MILESTONES[state.milestoneIndex];
    const webEffects = computeWebEffects(state.unlockedWebNodes);
    const effectiveDemand = milestone.demand + webEffects.demandBonus;
    const dagCheck = validateDag(WEB_DAG_NODES);

    const header = document.createElement('div');
    header.className = 'pc-modal-header';
    header.innerHTML = `
      <div>
        <h2 style="margin:0;font-size:15px;">Panel de Matemáticas Discretas · Teoría de Grafos</h2>
        <p class="pc-subtitle">Análisis en tiempo real de flujo, ruta mínima, árbol de expansión y DAG web.</p>
      </div>
    `;
    const headerActions = document.createElement('div');
    headerActions.className = 'hud-controls';

    const showAltBtn = document.createElement('button');
    showAltBtn.className = 'btn alt-active';
    showAltBtn.textContent = 'Ver capa Alt en Red';
    showAltBtn.onclick = () => this.callbacks.onShowAltInNetwork();

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => this.closeGraphModal(state);

    headerActions.append(showAltBtn, closeBtn);
    header.appendChild(headerActions);
    this.graphDialog.appendChild(header);

    const body = document.createElement('div');
    body.className = 'graph-modal-body';

    // Tarjetas de resumen matemático con barras simples
    const flowPct = effectiveDemand > 0 ? Math.min(100, Math.round((analysis.maxFlow / effectiveDemand) * 100)) : 0;
    const mstPct = analysis.infraEfficiencyPct ?? 0;

    const cards = document.createElement('div');
    cards.className = 'graph-cards-grid';

    const routeLabels = analysis.shortestPathNodeIds
      .map((id) => getNodeById(state, id)?.label ?? id)
      .join(' → ');

    cards.innerHTML = `
      <div class="graph-stat-card">
        <div class="graph-stat-head">
          <span>Flujo Máximo (Edmonds-Karp)</span>
          <strong>|f*| = ${Math.floor(analysis.maxFlow)} / ${effectiveDemand}</strong>
        </div>
        <div class="graph-bar-track"><div class="graph-bar-fill ok" style="width:${flowPct}%"></div></div>
        <div class="graph-stat-meta">Corte mínimo (S*, T*): |S*|=${analysis.minCutS.size}, |T*|=${analysis.minCutT.size} · Aristas en corte: ${analysis.minCutEdgeIds.size}</div>
      </div>

      <div class="graph-stat-card">
        <div class="graph-stat-head">
          <span>Ruta Mínima (Dijkstra)</span>
          <strong>δ(s,t) = ${analysis.connected ? analysis.shortestPathDistance.toFixed(1) : '∞'}</strong>
        </div>
        <div class="graph-route-chain">${analysis.connected ? routeLabels : 'Sin ruta dirigida completa s → t'}</div>
        <div class="graph-stat-meta">Margen/u: ${analysis.connected ? `$${analysis.marginPerUnit.toFixed(1)}` : '—'} · Calidad red: ${analysis.connected ? `${analysis.productQuality}%` : '—'}</div>
      </div>

      <div class="graph-stat-card">
        <div class="graph-stat-head">
          <span>Infraestructura (Kruskal MST)</span>
          <strong>${analysis.infraEfficiencyPct !== null ? `${analysis.infraEfficiencyPct}%` : '—'}</strong>
        </div>
        <div class="graph-bar-track"><div class="graph-bar-fill blue" style="width:${mstPct}%"></div></div>
        <div class="graph-stat-meta">Peso construido: ${analysis.totalBuiltWeight.toFixed(1)} · MST teórico: ${analysis.theoreticalMstWeight.toFixed(1)}</div>
      </div>

      <div class="graph-stat-card">
        <div class="graph-stat-head">
          <span>Árbol Web (DAG · Kahn)</span>
          <strong>${state.unlockedWebNodes.length} / ${WEB_DAG_NODES.length}</strong>
        </div>
        <div class="graph-bar-track"><div class="graph-bar-fill violet" style="width:${Math.round((state.unlockedWebNodes.length / WEB_DAG_NODES.length) * 100)}%"></div></div>
        <div class="graph-stat-meta">Orden topológico: ${dagCheck.isDag ? 'Acíclico válido' : 'Error'} · ${dagCheck.topoOrder.length} nodos</div>
      </div>
    `;
    body.appendChild(cards);

    // Tabla de aristas del grafo
    const tableTitle = document.createElement('div');
    tableTitle.className = 'pc-section-title';
    tableTitle.style.marginTop = '14px';
    tableTitle.textContent = `Aristas dirigidas de la red (${state.edges.length})`;
    body.appendChild(tableTitle);

    if (state.edges.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pc-reviews-empty';
      empty.textContent = 'No hay aristas trazadas todavía. Cambia a la vista Red [Tab] para construir nodos y rutas.';
      body.appendChild(empty);
    } else {
      const table = document.createElement('table');
      table.className = 'graph-table';
      table.innerHTML = `
        <thead>
          <tr>
            <th>Tramo</th>
            <th>Peso w(e)</th>
            <th>Flujo f(e) / Cap c(e)</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;
      const tbody = table.querySelector('tbody')!;
      for (const edge of state.edges) {
        const fromLabel = getNodeById(state, edge.from)?.label ?? edge.from;
        const toLabel = getNodeById(state, edge.to)?.label ?? edge.to;
        const flow = analysis.edgeFlows.get(edge.id) ?? 0;
        const isCut = analysis.minCutEdgeIds.has(edge.id);
        const isDijkstra = analysis.shortestPathEdgeIds.has(edge.id);
        const isSat = analysis.saturatedEdgeIds.has(edge.id);

        const badges: string[] = [];
        if (isCut) badges.push('<span class="g-badge cut">CORTE (S*,T*)</span>');
        else if (isSat) badges.push('<span class="g-badge sat">Saturada</span>');
        if (isDijkstra) badges.push('<span class="g-badge dij">δ(s,t)</span>');
        if (badges.length === 0) badges.push('<span class="g-badge ok">OK</span>');

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${fromLabel} → ${toLabel}</strong></td>
          <td>${edge.weight.toFixed(1)}</td>
          <td>${flow} / ${edge.capacity}</td>
          <td>${badges.join(' ')}</td>
        `;
        tbody.appendChild(tr);
      }
      body.appendChild(table);
    }

    this.graphDialog.appendChild(body);
  }

  private renderCarlitosPc(state: GameState): void {
    this.pcDialog.innerHTML = '';
    const effects = computeWebEffects(state.unlockedWebNodes);
    const unlockedSet = new Set(state.unlockedWebNodes);

    if (!WEB_DAG_NODES.some((n) => n.id === this.selectedWebNodeId)) {
      const firstAvail = WEB_DAG_NODES.find(
        (n) => !unlockedSet.has(n.id) && canUnlockWebNode(state.unlockedWebNodes, n.id, state.budget).ok,
      );
      this.selectedWebNodeId = firstAvail?.id ?? WEB_DAG_NODES[0].id;
    }

    const header = document.createElement('div');
    header.className = 'pc-modal-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'pc-modal-title-wrap';
    titleWrap.innerHTML = `
      <div class="pc-avatar">C</div>
      <div>
        <h2>PC de Carlitos · Árbol Web</h2>
        <p class="pc-subtitle">
          Dinero: <strong>$${state.budget}</strong> ·
          Reputación: <strong>${state.reputation.toFixed(1)}★</strong> ·
          Web: <strong>${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}</strong> ·
          Bonos: +$${effects.priceBonus.toFixed(1)}, -${Math.round(effects.shippingDiscountPct * 100)}% envío, +${effects.qualityRetentionBonus}% cal
        </p>
      </div>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => this.closeCarlitosPc(state);

    header.append(titleWrap, closeBtn);
    this.pcDialog.appendChild(header);

    const orderBar = document.createElement('div');
    orderBar.className = 'pc-order-bar';

    const orderInfo = document.createElement('div');
    orderInfo.className = 'pc-order-info';
    if (state.town.rawMushrooms > 0) {
      orderInfo.innerHTML = `<strong>Lote pendiente:</strong> ${state.town.rawMushrooms} hongos de Pollito (${state.town.rawQuality}% calidad).`;
    } else if (state.town.registeredOrders > 0) {
      orderInfo.innerHTML = `<strong>Paquetes listos:</strong> ${state.town.registeredOrders} uds esperando envío en los buzones.`;
    } else {
      orderInfo.innerHTML = `<strong>Tienda al día:</strong> Haz clic en un nodo del árbol para ver su detalle o doble clic para desbloquear.`;
    }

    orderBar.appendChild(orderInfo);

    if (state.town.rawMushrooms > 0) {
      const uploadBtn = document.createElement('button');
      uploadBtn.className = 'btn pc-upload-btn';
      uploadBtn.textContent = `Subir ${state.town.rawMushrooms} hongos`;
      uploadBtn.onclick = () => {
        registerOrderWithCarlitos(state);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      orderBar.appendChild(uploadBtn);
    }

    this.pcDialog.appendChild(orderBar);

    const body = document.createElement('div');
    body.className = 'pc-modal-body pc-tree-layout';

    // Columna izquierda: Tablero del Árbol de Progresión
    const treeWrap = document.createElement('div');
    treeWrap.className = 'pc-tree-wrap';

    const legendRow = document.createElement('div');
    legendRow.className = 'pc-tree-legend';
    legendRow.innerHTML = `
      <span><i style="background:${WEB_BRANCH_META.web_clearnet.accentColor}"></i>Dark Web → Clearnet</span>
      <span><i style="background:${WEB_BRANCH_META.fin_lavado.accentColor}"></i>Cripto y Lavado</span>
      <span><i style="background:${WEB_BRANCH_META.opsec_cripto.accentColor}"></i>OpSec</span>
      <span><i style="background:${WEB_BRANCH_META.logistica_grafos.accentColor}"></i>Logística</span>
      <span><i style="background:#10B981"></i>Activa</span>
    `;
    treeWrap.appendChild(legendRow);

    const board = document.createElement('div');
    board.className = 'pc-tree-board';

    const TREE_W = 920;
    const TREE_H = 650;
    const NODE_H = 52;

    const positions: Record<string, { x: number; y: number }> = {
      __web_root__: { x: 460, y: 44 },
      ux_catalog: { x: 120, y: 148 },
      ml_wallets: { x: 345, y: 148 },
      op_alias: { x: 575, y: 148 },
      log_routing: { x: 800, y: 148 },
      ux_reviews: { x: 95, y: 266 },
      ml_mixer: { x: 275, y: 266 },
      op_pgp: { x: 460, y: 266 },
      log_coldchain: { x: 645, y: 266 },
      log_packaging: { x: 825, y: 266 },
      cw_mirrors: { x: 120, y: 384 },
      ml_microfachadas: { x: 345, y: 384 },
      op_escrow: { x: 575, y: 384 },
      log_automesh: { x: 800, y: 384 },
      cw_clearnet: { x: 120, y: 502 },
      ml_offshore: { x: 345, y: 502 },
      op_tor_nodes: { x: 575, y: 502 },
      log_drones: { x: 800, y: 502 },
      cw_brand: { x: 240, y: 608 },
      ml_restaurant: { x: 560, y: 608 },
    };

    const svg = this.buildTreeSvg(TREE_W, TREE_H, NODE_H, positions, unlockedSet);
    board.appendChild(svg);

    // Nodo raíz fijo: MyShrooms .onion v0.1
    const rootNode = document.createElement('div');
    rootNode.className = 'pc-tree-node root unlocked';
    rootNode.style.left = `${positions.__web_root__.x}px`;
    rootNode.style.top = `${positions.__web_root__.y}px`;
    rootNode.innerHTML = `
      <div class="pc-tree-node-stripe" style="background:#222428"></div>
      <div class="pc-tree-node-title">MyShrooms .onion</div>
      <div class="pc-tree-node-status">Dark Web v0.1</div>
    `;
    board.appendChild(rootNode);

    // 19 Nodos del árbol de progresión
    for (const node of WEB_DAG_NODES) {
      const pos = positions[node.id];
      if (!pos) continue;
      const meta = WEB_BRANCH_META[node.branch];
      const isUnlocked = unlockedSet.has(node.id);
      const prereqsMet = node.prerequisites.every((p) => unlockedSet.has(p));
      const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);
      const isSelected = this.selectedWebNodeId === node.id;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = [
        'pc-tree-node',
        isUnlocked ? 'unlocked' : check.ok ? 'available' : prereqsMet ? 'affordable-locked' : 'locked',
        isSelected ? 'selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.style.setProperty('--branch-accent', meta.accentColor);

      const statusText = isUnlocked
        ? '✓ Activa'
        : prereqsMet
          ? `$${node.cost}`
          : `🔒 $${node.cost}`;

      el.innerHTML = `
        <div class="pc-tree-node-stripe" style="background:${isUnlocked ? '#10B981' : meta.accentColor}"></div>
        <div class="pc-tree-node-title">${node.label}</div>
        <div class="pc-tree-node-status">${statusText}</div>
      `;

      el.onclick = () => {
        this.selectedWebNodeId = node.id;
        this.update(state);
      };

      el.ondblclick = () => {
        if (!isUnlocked && check.ok) {
          unlockWebUpgrade(state, node.id);
          this.update(state);
          this.callbacks.onStateChanged();
        }
      };

      board.appendChild(el);
    }

    treeWrap.appendChild(board);

    // Columna derecha: Inspector del nodo seleccionado + Reseñas
    const sidebar = document.createElement('div');
    sidebar.className = 'pc-tree-sidebar';

    const selectedNode = WEB_DAG_NODES.find((n) => n.id === this.selectedWebNodeId) ?? WEB_DAG_NODES[0];
    sidebar.appendChild(this.createNodeInspector(state, selectedNode, unlockedSet));

    const reviewsSection = document.createElement('div');
    reviewsSection.className = 'pc-reviews-section';
    const revTitle = document.createElement('div');
    revTitle.className = 'pc-section-title';
    revTitle.textContent = `Reseñas (${state.reviews.length})`;
    reviewsSection.appendChild(revTitle);

    const revList = document.createElement('div');
    revList.className = 'pc-reviews-list';

    if (state.reviews.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pc-reviews-empty';
      empty.textContent = 'Sin reseñas todavía.';
      revList.appendChild(empty);
    } else {
      for (const review of state.reviews) {
        revList.appendChild(this.createReviewCard(review));
      }
    }

    reviewsSection.appendChild(revList);
    sidebar.appendChild(reviewsSection);

    body.append(treeWrap, sidebar);
    this.pcDialog.appendChild(body);
  }

  private buildTreeSvg(
    width: number,
    height: number,
    nodeHeight: number,
    positions: Record<string, { x: number; y: number }>,
    unlockedSet: ReadonlySet<string>,
  ): SVGSVGElement {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'pc-tree-svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));

    const defs = document.createElementNS(NS, 'defs');
    const markerPalette: Array<{ id: string; color: string }> = [
      { id: 'arrow-unlocked', color: '#10B981' },
      { id: 'arrow-locked', color: '#94A3B8' },
      { id: 'arrow-web_clearnet', color: WEB_BRANCH_META.web_clearnet.accentColor },
      { id: 'arrow-fin_lavado', color: WEB_BRANCH_META.fin_lavado.accentColor },
      { id: 'arrow-opsec_cripto', color: WEB_BRANCH_META.opsec_cripto.accentColor },
      { id: 'arrow-logistica_grafos', color: WEB_BRANCH_META.logistica_grafos.accentColor },
    ];

    for (const m of markerPalette) {
      const marker = document.createElementNS(NS, 'marker');
      marker.setAttribute('id', m.id);
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '8');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '6');
      marker.setAttribute('markerHeight', '6');
      marker.setAttribute('orient', 'auto');
      const arrowPath = document.createElementNS(NS, 'path');
      arrowPath.setAttribute('d', 'M 0 1.5 L 8 5 L 0 8.5 z');
      arrowPath.setAttribute('fill', m.color);
      marker.appendChild(arrowPath);
      defs.appendChild(marker);
    }
    svg.appendChild(defs);

    const halfH = nodeHeight / 2;

    const addConnector = (
      fromId: string,
      toId: string,
      branch: WebBranchId,
      fromActive: boolean,
      toActive: boolean,
      elbowOffset = 0,
    ): void => {
      const p1 = positions[fromId];
      const p2 = positions[toId];
      if (!p1 || !p2) return;

      const x1 = p1.x;
      const y1 = p1.y + halfH;
      const x2 = p2.x;
      const y2 = p2.y - halfH - 2;
      const midY = Math.round((y1 + y2) * 0.5) + elbowOffset;

      const isSelectedLink =
        this.selectedWebNodeId === fromId || this.selectedWebNodeId === toId;
      const bothActive = fromActive && toActive;
      const color = bothActive
        ? '#10B981'
        : fromActive
          ? WEB_BRANCH_META[branch].accentColor
          : '#94A3B8';
      const markerId = bothActive
        ? 'arrow-unlocked'
        : fromActive
          ? `arrow-${branch}`
          : 'arrow-locked';

      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute(
        'stroke-width',
        isSelectedLink ? '3.5' : bothActive ? '2.8' : fromActive ? '2.4' : '1.7',
      );
      if (!fromActive) {
        path.setAttribute('stroke-dasharray', '5 4');
      }
      path.setAttribute('marker-end', `url(#${markerId})`);
      svg.appendChild(path);
    };

    // Conexiones desde la raíz MyShrooms .onion hacia los 4 nodos Nivel 1
    for (const rootChildId of ['ux_catalog', 'ml_wallets', 'op_alias', 'log_routing'] as const) {
      const node = WEB_DAG_NODES.find((n) => n.id === rootChildId);
      if (node) {
        addConnector('__web_root__', node.id, node.branch, true, unlockedSet.has(node.id));
      }
    }

    // Conexiones entre mejoras del DAG
    for (const node of WEB_DAG_NODES) {
      node.prerequisites.forEach((prereqId, idx) => {
        const offset = node.prerequisites.length > 1 ? (idx === 0 ? -7 : 7) : 0;
        addConnector(
          prereqId,
          node.id,
          node.branch,
          unlockedSet.has(prereqId),
          unlockedSet.has(node.id),
          offset,
        );
      });
    }

    return svg;
  }

  private createNodeInspector(
    state: GameState,
    node: WebUpgradeNode,
    unlockedSet: ReadonlySet<string>,
  ): HTMLElement {
    const meta = WEB_BRANCH_META[node.branch];
    const isUnlocked = unlockedSet.has(node.id);
    const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);

    const card = document.createElement('div');
    card.className = `pc-inspector-card${isUnlocked ? ' unlocked' : ''}`;
    card.style.borderTopColor = meta.accentColor;

    const head = document.createElement('div');
    head.className = 'pc-dag-card-top';
    head.innerHTML = `
      <div>
        <div class="pc-inspector-branch" style="color:${meta.accentColor}">${meta.name} · Nivel ${node.tier}</div>
        <div class="pc-dag-name" style="font-size:13.5px">${node.label}</div>
      </div>
      <span class="pc-dag-cost">${isUnlocked ? '✓ Activa' : `$${node.cost}`}</span>
    `;

    const desc = document.createElement('div');
    desc.className = 'pc-dag-desc';
    desc.textContent = node.description;

    const effectsRow = document.createElement('div');
    effectsRow.className = 'pc-dag-effects';
    for (const tag of formatEffects(node.effects)) {
      const pill = document.createElement('span');
      pill.className = 'pc-effect-pill';
      pill.textContent = tag;
      effectsRow.appendChild(pill);
    }

    const prereqsEl = document.createElement('div');
    prereqsEl.className = 'pc-prereq-text';
    if (node.prerequisites.length === 0) {
      prereqsEl.textContent = 'Prerrequisito: MyShrooms .onion (✓)';
    } else {
      const reqList = node.prerequisites
        .map((pid) => {
          const pNode = WEB_DAG_NODES.find((n) => n.id === pid);
          const done = unlockedSet.has(pid);
          return `${done ? '✓' : '🔒'} ${pNode?.label ?? pid}`;
        })
        .join(' · ');
      prereqsEl.textContent = `Requiere: ${reqList}`;
    }

    card.append(head, desc, effectsRow, prereqsEl);

    if (!isUnlocked) {
      const btn = document.createElement('button');
      btn.className = 'btn pc-unlock-btn';
      btn.style.width = '100%';
      btn.style.marginTop = '4px';
      btn.disabled = !check.ok;
      btn.textContent = check.ok
        ? `Desbloquear ($${node.cost})`
        : check.missingPrerequisites.length > 0
          ? 'Bloqueada (faltan requisitos)'
          : `Dinero insuficiente ($${node.cost})`;
      btn.onclick = () => {
        unlockWebUpgrade(state, node.id);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      card.appendChild(btn);
    }

    return card;
  }

  private createReviewCard(review: CustomerReview): HTMLElement {
    const item = document.createElement('div');
    item.className = `pc-review-card${review.isComplaint ? ' complaint' : ''}`;
    item.innerHTML = `
      <div class="pc-review-top">
        <span class="pc-review-author">${review.author}</span>
        <span class="pc-review-stars">${renderStars(review.stars)}</span>
      </div>
      <div class="pc-review-meta">${review.sourceLabel} · ${review.quality}%${review.isComplaint ? ' · Queja' : ''}</div>
      <div class="pc-review-comment">“${review.comment}”</div>
    `;
    return item;
  }
}
