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

const BRANCH_ORDER: WebBranchId[] = ['tienda_ux', 'opsec_cripto', 'logistica_grafos'];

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
  private svgLayer: SVGSVGElement | null = null;
  private dagGridEl: HTMLElement | null = null;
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

    window.addEventListener('resize', () => {
      if (this.currentState?.carlitosPcOpen) {
        this.drawDagConnectors(this.currentState);
      }
    });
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

    const header = document.createElement('div');
    header.className = 'pc-modal-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'pc-modal-title-wrap';
    titleWrap.innerHTML = `
      <div class="pc-avatar">C</div>
      <div>
        <h2>PC de Carlitos · Plataforma Web (DAG)</h2>
        <p class="pc-subtitle">
          Dinero: <strong>$${state.budget}</strong> ·
          Reputación: <strong>${state.reputation.toFixed(1)}★</strong> ·
          Bonos: +$${effects.priceBonus.toFixed(1)} precio,
          -${Math.round(effects.shippingDiscountPct * 100)}% envío,
          +${effects.qualityRetentionBonus}% calidad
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
      orderInfo.innerHTML = `<strong>Paquetes listos:</strong> ${state.town.registeredOrders} uds esperando envío en los buzones del pueblo.`;
    } else {
      orderInfo.innerHTML = `<strong>Tienda al día:</strong> Recoge hongos con Pollito o pasa a la Red [Tab].`;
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
    body.className = 'pc-modal-body';

    const dagSection = document.createElement('div');
    dagSection.className = 'pc-dag-section';

    const dagHeader = document.createElement('div');
    dagHeader.className = 'pc-section-title';
    dagHeader.textContent = `Mejoras web (${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length})`;
    dagSection.appendChild(dagHeader);

    const dagGrid = document.createElement('div');
    dagGrid.className = 'pc-dag-grid';
    this.dagGridEl = dagGrid;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'pc-dag-svg');
    this.svgLayer = svg;
    dagGrid.appendChild(svg);

    const unlockedSet = new Set(state.unlockedWebNodes);

    for (const branchId of BRANCH_ORDER) {
      const meta = WEB_BRANCH_META[branchId];
      const lane = document.createElement('div');
      lane.className = 'pc-dag-lane';

      const laneLabel = document.createElement('div');
      laneLabel.className = 'pc-lane-label';
      laneLabel.style.borderLeftColor = meta.accentColor;
      laneLabel.textContent = meta.name;
      lane.appendChild(laneLabel);

      for (const tier of [1, 2, 3] as const) {
        const tierCol = document.createElement('div');
        tierCol.className = 'pc-tier-col';
        const nodesInSlot = WEB_DAG_NODES.filter(
          (n) => n.branch === branchId && n.tier === tier,
        );
        for (const node of nodesInSlot) {
          tierCol.appendChild(this.createDagCard(state, node, unlockedSet, meta.accentColor));
        }
        lane.appendChild(tierCol);
      }

      dagGrid.appendChild(lane);
    }

    dagSection.appendChild(dagGrid);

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
    body.append(dagSection, reviewsSection);
    this.pcDialog.appendChild(body);

    requestAnimationFrame(() => this.drawDagConnectors(state));
  }

  private createDagCard(
    state: GameState,
    node: WebUpgradeNode,
    unlockedSet: ReadonlySet<string>,
    accentColor: string,
  ): HTMLElement {
    const isUnlocked = unlockedSet.has(node.id);
    const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);

    const card = document.createElement('div');
    card.className = `pc-dag-card${isUnlocked ? ' unlocked' : check.ok ? ' available' : ' locked'}`;
    card.dataset.nodeId = node.id;
    card.style.setProperty('--branch-accent', accentColor);

    const top = document.createElement('div');
    top.className = 'pc-dag-card-top';
    top.innerHTML = `
      <span class="pc-dag-name">${node.label}</span>
      <span class="pc-dag-cost">${isUnlocked ? 'Activa' : `$${node.cost}`}</span>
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

    const footer = document.createElement('div');
    footer.className = 'pc-dag-footer';

    if (node.prerequisites.length > 0) {
      const prereqNames = node.prerequisites
        .map((pid) => WEB_DAG_NODES.find((n) => n.id === pid)?.label ?? pid)
        .join(' + ');
      const prereqEl = document.createElement('span');
      prereqEl.className = 'pc-prereq-text';
      prereqEl.textContent = `Req: ${prereqNames}`;
      footer.appendChild(prereqEl);
    } else {
      const rootEl = document.createElement('span');
      rootEl.className = 'pc-prereq-text';
      rootEl.textContent = 'Nivel 1';
      footer.appendChild(rootEl);
    }

    if (!isUnlocked) {
      const btn = document.createElement('button');
      btn.className = 'btn pc-unlock-btn';
      btn.disabled = !check.ok;
      btn.textContent = check.ok ? 'Desbloquear' : check.missingPrerequisites.length > 0 ? 'Bloqueada' : 'Falta $';
      if (check.reason) btn.title = check.reason;
      btn.onclick = () => {
        unlockWebUpgrade(state, node.id);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      footer.appendChild(btn);
    }

    card.append(top, desc, effectsRow, footer);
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

  private drawDagConnectors(state: GameState): void {
    const svg = this.svgLayer;
    const grid = this.dagGridEl;
    if (!svg || !grid) return;

    const gridRect = grid.getBoundingClientRect();
    if (gridRect.width === 0 || gridRect.height === 0) return;

    svg.setAttribute('width', String(gridRect.width));
    svg.setAttribute('height', String(gridRect.height));
    svg.setAttribute('viewBox', `0 0 ${gridRect.width} ${gridRect.height}`);
    svg.innerHTML = '';

    const cardBoxes = new Map<string, DOMRect>();
    grid.querySelectorAll<HTMLElement>('.pc-dag-card[data-node-id]').forEach((el) => {
      const id = el.dataset.nodeId;
      if (id) cardBoxes.set(id, el.getBoundingClientRect());
    });

    const unlockedSet = new Set(state.unlockedWebNodes);

    for (const node of WEB_DAG_NODES) {
      const toRect = cardBoxes.get(node.id);
      if (!toRect) continue;

      for (const prereqId of node.prerequisites) {
        const fromRect = cardBoxes.get(prereqId);
        if (!fromRect) continue;

        const x1 = fromRect.right - gridRect.left;
        const y1 = fromRect.top + fromRect.height * 0.5 - gridRect.top;
        const x2 = toRect.left - gridRect.left;
        const y2 = toRect.top + toRect.height * 0.5 - gridRect.top;

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', x1.toFixed(1));
        line.setAttribute('y1', y1.toFixed(1));
        line.setAttribute('x2', x2.toFixed(1));
        line.setAttribute('y2', y2.toFixed(1));
        const active = unlockedSet.has(prereqId) && unlockedSet.has(node.id);
        const ready = unlockedSet.has(prereqId);
        line.setAttribute(
          'stroke',
          active ? '#10B981' : ready ? WEB_BRANCH_META[node.branch].accentColor : '#CBD5E1',
        );
        line.setAttribute('stroke-width', active ? '2.5' : '1.8');
        if (!ready) {
          line.setAttribute('stroke-dasharray', '5 4');
        }
        svg.appendChild(line);
      }
    }
  }
}
