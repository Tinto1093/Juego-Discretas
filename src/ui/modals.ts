import {
  registerOrderWithCarlitos,
  unlockWebUpgrade,
} from '../simulation/engine';
import type { CustomerReview, GameState } from '../simulation/state';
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
  private readonly backdrop: HTMLElement;
  private readonly dialog: HTMLElement;
  private readonly callbacks: ModalCallbacks;
  private lastSignature = '';
  private currentState: GameState | null = null;
  private svgLayer: SVGSVGElement | null = null;
  private dagGridEl: HTMLElement | null = null;

  constructor(root: HTMLElement, callbacks: ModalCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop';
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop && this.currentState) {
        this.close(this.currentState);
      }
    });

    this.dialog = document.createElement('div');
    this.dialog.className = 'pc-modal';
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'PC de Carlitos · Plataforma Web');

    this.backdrop.appendChild(this.dialog);
    root.appendChild(this.backdrop);

    window.addEventListener('resize', () => {
      if (this.currentState?.carlitosPcOpen) {
        this.drawDagConnectors(this.currentState);
      }
    });
  }

  close(state: GameState): void {
    if (!state.carlitosPcOpen) return;
    state.carlitosPcOpen = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  update(state: GameState): void {
    this.currentState = state;
    this.backdrop.classList.toggle('visible', state.carlitosPcOpen);

    if (!state.carlitosPcOpen) {
      this.lastSignature = 'closed';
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

    if (sig === this.lastSignature) {
      return;
    }
    this.lastSignature = sig;
    this.renderContent(state);
  }

  private renderContent(state: GameState): void {
    this.dialog.innerHTML = '';
    const effects = computeWebEffects(state.unlockedWebNodes);

    // Header
    const header = document.createElement('div');
    header.className = 'pc-modal-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'pc-modal-title-wrap';
    titleWrap.innerHTML = `
      <div class="pc-avatar">C</div>
      <div>
        <h2>PC de Carlitos · Plataforma Web (Árbol DAG)</h2>
        <p class="pc-subtitle">
          Presupuesto: <strong>$${state.budget}</strong> ·
          Reputación: <strong>${state.reputation.toFixed(1)}★</strong> ·
          Bonos activos: +$${effects.priceBonus.toFixed(1)} precio,
          -${Math.round(effects.shippingDiscountPct * 100)}% envío,
          +${effects.qualityRetentionBonus}% calidad
        </p>
      </div>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => this.close(state);

    header.append(titleWrap, closeBtn);
    this.dialog.appendChild(header);

    // Order upload bar
    const orderBar = document.createElement('div');
    orderBar.className = 'pc-order-bar';

    const orderInfo = document.createElement('div');
    orderInfo.className = 'pc-order-info';
    if (state.town.rawMushrooms > 0) {
      orderInfo.innerHTML = `<strong>Lote fresco pendiente:</strong> ${state.town.rawMushrooms} hongos de Pollito (${state.town.rawQuality}% calidad) listos para subir al catálogo.`;
    } else if (state.town.registeredOrders > 0) {
      orderInfo.innerHTML = `<strong>Pedidos registrados:</strong> ${state.town.registeredOrders} uds esperando despacho en la Oficina de Correo.`;
    } else {
      orderInfo.innerHTML = `<strong>Catálogo al día:</strong> Visita a Pollito si quieres recoger un lote manual, o optimiza la red logística (Tab).`;
    }

    orderBar.appendChild(orderInfo);

    if (state.town.rawMushrooms > 0) {
      const uploadBtn = document.createElement('button');
      uploadBtn.className = 'btn pc-upload-btn';
      uploadBtn.textContent = `Subir ${state.town.rawMushrooms} hongos a la web`;
      uploadBtn.onclick = () => {
        registerOrderWithCarlitos(state);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      orderBar.appendChild(uploadBtn);
    }

    this.dialog.appendChild(orderBar);

    // Main body: DAG grid + Reviews sidebar
    const body = document.createElement('div');
    body.className = 'pc-modal-body';

    const dagSection = document.createElement('div');
    dagSection.className = 'pc-dag-section';

    const dagHeader = document.createElement('div');
    dagHeader.className = 'pc-section-title';
    dagHeader.textContent = `Árbol de mejoras web (${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length} desbloqueadas)`;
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

    // Reviews column
    const reviewsSection = document.createElement('div');
    reviewsSection.className = 'pc-reviews-section';
    const revTitle = document.createElement('div');
    revTitle.className = 'pc-section-title';
    revTitle.textContent = `Reseñas y quejas recientes (${state.reviews.length})`;
    reviewsSection.appendChild(revTitle);

    const revList = document.createElement('div');
    revList.className = 'pc-reviews-list';

    if (state.reviews.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pc-reviews-empty';
      empty.textContent =
        'Aún no hay reseñas. Completa un despacho en Correo o un ciclo en la Red para recibir comentarios de clientes.';
      revList.appendChild(empty);
    } else {
      for (const review of state.reviews) {
        revList.appendChild(this.createReviewCard(review));
      }
    }

    reviewsSection.appendChild(revList);
    body.append(dagSection, reviewsSection);
    this.dialog.appendChild(body);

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
      rootEl.textContent = 'Nodo raíz (Tier 1)';
      footer.appendChild(rootEl);
    }

    if (!isUnlocked) {
      const btn = document.createElement('button');
      btn.className = 'btn pc-unlock-btn';
      btn.disabled = !check.ok;
      btn.textContent = check.ok ? 'Desbloquear' : check.missingPrerequisites.length > 0 ? 'Bloqueada' : `Falta $`;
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
      <div class="pc-review-meta">${review.sourceLabel} · Calidad ${review.quality}%${review.isComplaint ? ' · Queja' : ''}</div>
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
        const dx = Math.max(24, Math.abs(x2 - x1) * 0.5);

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute(
          'd',
          `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        );
        const active = unlockedSet.has(prereqId) && unlockedSet.has(node.id);
        const ready = unlockedSet.has(prereqId);
        path.setAttribute('fill', 'none');
        path.setAttribute(
          'stroke',
          active ? '#10B981' : ready ? WEB_BRANCH_META[node.branch].accentColor : '#CBD5E1',
        );
        path.setAttribute('stroke-width', active ? '2.5' : '1.8');
        if (!ready) {
          path.setAttribute('stroke-dasharray', '5 4');
        }
        svg.appendChild(path);
      }
    }
  }
}
