import { validateDag } from '../core/graph';
import { renderCharacterPortrait } from '../render/characterPortrait';
import type { SpriteRegistry } from '../render/spriteRegistry';
import { computeCharacterMood } from '../simulation/characterMood';
import { MILESTONES } from '../simulation/constants';
import {
  getEffectiveEdgeCapacity,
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
  getWebNodeImagePath,
  type WebBranchId,
  type WebUpgradeEffects,
  type WebUpgradeNode,
} from '../simulation/webTree';

export interface ModalCallbacks {
  onStateChanged: () => void;
  onShowAltInNetwork: () => void;
  onFitView: () => void;
  onReset: () => void;
}

const BRANCH_ORDER: WebBranchId[] = [
  'dark_clearnet',
  'cripto_lavado',
  'opsec_anon',
  'logistica_red',
];

const STAGE_W = 264;
const STAGE_H = 274;
const ROOT_POS = { x: 132, y: 40 };
const LANE_X: Record<0 | 1 | 2, number> = { 0: 46, 1: 132, 2: 218 };
const ROW_Y: Record<0 | 1 | 2 | 3, number> = { 0: 40, 1: 132, 2: 224, 3: 256 };

function getNodeStagePos(node: WebUpgradeNode): { x: number; y: number } {
  if (node.colSlot === 'root') {
    return { x: ROOT_POS.x, y: ROW_Y[node.rowSlot] };
  }
  return { x: LANE_X[node.colSlot], y: ROW_Y[node.rowSlot] };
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
  private selectedWebNodeId: string = 'app_catalog';
  private showReviewsPanel = false;
  private lastPcSig = '';

  private readonly graphBackdrop: HTMLElement;
  private readonly graphDialog: HTMLElement;
  private lastGraphSig = '';

  private readonly charBackdrop: HTMLElement;
  private readonly charDialog: HTMLElement;
  private charMenuTab: 'portrait' | 'controls' | 'options' = 'portrait';
  private lastCharSig = '';

  private readonly dialogueBox: HTMLElement;
  private lastDialogueSig = '';
  private typewriterTimer: number | null = null;

  private currentState: GameState | null = null;

  constructor(root: HTMLElement, sprites: SpriteRegistry, callbacks: ModalCallbacks) {
    this.sprites = sprites;
    this.callbacks = callbacks;

    // 1. Modal PC de Carlitos (Árbol de Progresión Hacker)
    this.pcBackdrop = document.createElement('div');
    this.pcBackdrop.className = 'modal-backdrop hacker-backdrop';
    this.pcBackdrop.addEventListener('click', (e) => {
      if (e.target === this.pcBackdrop && this.currentState) {
        this.closeCarlitosPc(this.currentState);
      }
    });

    this.pcDialog = document.createElement('div');
    this.pcDialog.className = 'pc-modal hacker-modal';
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

    // 3. Menú de Personaje [F]
    this.charBackdrop = document.createElement('div');
    this.charBackdrop.className = 'modal-backdrop';
    this.charBackdrop.addEventListener('click', (e) => {
      if (e.target === this.charBackdrop && this.currentState) {
        this.closeCharacterMenu(this.currentState);
      }
    });

    this.charDialog = document.createElement('div');
    this.charDialog.className = 'char-menu-modal';
    this.charDialog.setAttribute('role', 'dialog');
    this.charDialog.setAttribute('aria-modal', 'true');
    this.charBackdrop.appendChild(this.charDialog);

    // 4. Caja de diálogo con NPCs / Inspecciones
    this.dialogueBox = document.createElement('div');
    this.dialogueBox.className = 'npc-dialogue';

    root.append(this.pcBackdrop, this.graphBackdrop, this.charBackdrop, this.dialogueBox);
  }

  closeCarlitosPc(state: GameState): void {
    if (!state.carlitosPcOpen) return;
    state.carlitosPcOpen = false;
    this.showReviewsPanel = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeGraphModal(state: GameState): void {
    if (!state.graphModalOpen) return;
    state.graphModalOpen = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeCharacterMenu(state: GameState): void {
    if (!state.characterMenuOpen) return;
    state.characterMenuOpen = false;
    this.charMenuTab = 'portrait';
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
    this.updateCharacterMenu(state);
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
      this.showReviewsPanel,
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

  private updateCharacterMenu(state: GameState): void {
    this.charBackdrop.classList.toggle('visible', state.characterMenuOpen);
    if (!state.characterMenuOpen) {
      this.charMenuTab = 'portrait';
      this.lastCharSig = 'closed';
      return;
    }

    const sig = [
      'open',
      this.charMenuTab,
      state.budget,
      state.reputation.toFixed(2),
      state.town.suspicion,
      state.cycleCount,
      state.town.manualDispatches,
      state.milestoneCompleted,
      state.unlockedWebNodes.length,
      state.speedMultiplier,
      state.settings.typewriterEnabled,
      state.altLocked,
      state.debugMode,
    ].join('|');

    if (sig === this.lastCharSig) return;
    this.lastCharSig = sig;
    this.renderCharacterMenu(state);
  }

  private updateDialogue(state: GameState): void {
    const dlg = state.activeDialogue;
    this.dialogueBox.classList.toggle('visible', dlg !== null);
    if (!dlg) {
      if (this.typewriterTimer !== null) {
        window.clearInterval(this.typewriterTimer);
        this.typewriterTimer = null;
      }
      this.lastDialogueSig = 'closed';
      return;
    }

    const sig = [
      dlg.npcId,
      dlg.speaker,
      dlg.text,
      dlg.options.map((o) => `${o.id}:${o.label}`).join(','),
      state.settings.typewriterEnabled,
    ].join('|');

    if (sig === this.lastDialogueSig) return;
    this.lastDialogueSig = sig;
    this.renderDialogue(state);
  }

  private renderDialogue(state: GameState): void {
    const dlg = state.activeDialogue;
    if (!dlg) return;

    if (this.typewriterTimer !== null) {
      window.clearInterval(this.typewriterTimer);
      this.typewriterTimer = null;
    }

    this.dialogueBox.innerHTML = '';

    const nameTag = document.createElement('div');
    nameTag.className = 'npc-name-tag';
    nameTag.textContent = dlg.speaker;
    this.dialogueBox.appendChild(nameTag);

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
    const subSpan = document.createElement('span');
    subSpan.className = 'npc-dialogue-sub';
    subSpan.textContent = dlg.subtitle;
    header.appendChild(subSpan);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeDialogue(state);
    };
    header.appendChild(closeBtn);

    const textRow = document.createElement('div');
    textRow.className = 'npc-dialogue-text-wrap';
    const textEl = document.createElement('p');
    textEl.className = 'npc-dialogue-text';
    const fullText = dlg.text;

    const caret = document.createElement('span');
    caret.className = 'npc-dialogue-caret';
    caret.textContent = '▼';

    textRow.append(textEl, caret);

    const finishTyping = (): void => {
      if (this.typewriterTimer !== null) {
        window.clearInterval(this.typewriterTimer);
        this.typewriterTimer = null;
      }
      textEl.textContent = fullText;
      caret.classList.add('ready');
    };

    if (!state.settings.typewriterEnabled) {
      textEl.textContent = fullText;
      caret.classList.add('ready');
    } else {
      let charIdx = 0;
      textEl.textContent = '';
      this.typewriterTimer = window.setInterval(() => {
        charIdx += 2;
        if (charIdx >= fullText.length) {
          finishTyping();
        } else {
          textEl.textContent = fullText.slice(0, charIdx);
        }
      }, 18);
    }

    textRow.onclick = () => finishTyping();

    const actions = document.createElement('div');
    actions.className = 'npc-dialogue-actions';
    dlg.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn${idx === 0 && opt.action !== 'close' ? ' pc-upload-btn' : ''}`;
      const keyLabel = opt.action === 'close' ? 'Esc' : String(idx + 1);
      btn.textContent = `[${keyLabel}] ${opt.label}`;
      btn.onclick = () => {
        btn.blur();
        applyDialogueOption(state, opt.id);
        this.update(state);
        this.callbacks.onStateChanged();
      };
      actions.appendChild(btn);
    });

    content.append(header, textRow, actions);
    this.dialogueBox.append(portraitWrap, content);
  }

  private renderCharacterMenu(state: GameState): void {
    this.charDialog.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'char-menu-grid';

    // Columna izquierda: marco rectangular con 4 franjas trapezoidales apiladas
    const frame = document.createElement('div');
    frame.className = 'char-menu-frame';

    const makeStrip = (
      stripClass: string,
      label: string,
      isActive: boolean,
      onClick: (btn: HTMLButtonElement) => void,
    ): HTMLElement => {
      const wrap = document.createElement('div');
      wrap.className = `char-strip-wrap ${stripClass}${isActive ? ' active' : ''}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-strip-btn';
      btn.textContent = label;
      btn.onclick = () => {
        btn.blur();
        onClick(btn);
      };
      wrap.appendChild(btn);
      return wrap;
    };

    const strip1 = makeStrip('strip-1', 'Árbol de Progresión', false, () => {
      state.characterMenuOpen = false;
      state.carlitosPcOpen = true;
      this.charMenuTab = 'portrait';
      this.update(state);
      this.callbacks.onStateChanged();
    });

    const strip2 = makeStrip('strip-2', 'Controles', this.charMenuTab === 'controls', () => {
      this.charMenuTab = this.charMenuTab === 'controls' ? 'portrait' : 'controls';
      this.update(state);
    });

    const strip3 = makeStrip('strip-3', 'Opciones', this.charMenuTab === 'options', () => {
      this.charMenuTab = this.charMenuTab === 'options' ? 'portrait' : 'options';
      this.update(state);
    });

    // 4ta franja dividida: Panel de Grafos [G] / Cerrar [Esc]
    const strip4Wrap = document.createElement('div');
    strip4Wrap.className = 'char-strip-wrap strip-4';
    const strip4Inner = document.createElement('div');
    strip4Inner.className = 'char-strip-split';

    const graphsBtn = document.createElement('button');
    graphsBtn.type = 'button';
    graphsBtn.className = 'char-strip-split-btn';
    graphsBtn.textContent = 'Panel de Grafos [G]';
    graphsBtn.onclick = () => {
      graphsBtn.blur();
      state.characterMenuOpen = false;
      state.graphModalOpen = true;
      this.charMenuTab = 'portrait';
      this.update(state);
      this.callbacks.onStateChanged();
    };

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'char-strip-split-btn close-half';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeCharacterMenu(state);
    };

    strip4Inner.append(graphsBtn, closeBtn);
    strip4Wrap.appendChild(strip4Inner);

    frame.append(strip1, strip2, strip3, strip4Wrap);

    // Columna derecha: Retrato dinámico o panel Controles / Opciones
    const rightCol = document.createElement('div');
    rightCol.className = 'char-menu-right';

    if (this.charMenuTab === 'portrait') {
      const mood = computeCharacterMood(state);

      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 270;
      canvas.className = 'char-portrait-canvas';
      const ctx = canvas.getContext('2d');
      if (ctx) {
        renderCharacterPortrait(ctx, 240, 270, mood);
      }

      const moodBadge = document.createElement('div');
      moodBadge.className = `char-mood-badge mood-${mood.primaryMood}`;
      moodBadge.textContent = `Estado: ${mood.headline}`;

      const moodNote = document.createElement('div');
      moodNote.className = 'char-mood-note';
      moodNote.textContent = mood.flavorNote;

      const microStats = document.createElement('div');
      microStats.className = 'char-micro-stats';
      microStats.innerHTML = `
        <span>Ciclos <strong>${state.cycleCount}</strong></span>
        <span>Despachos <strong>${state.town.manualDispatches}</strong></span>
        <span>Web <strong>${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}</strong></span>
      `;

      rightCol.append(canvas, moodBadge, moodNote, microStats);
    } else if (this.charMenuTab === 'controls') {
      const panelHead = document.createElement('div');
      panelHead.className = 'char-panel-head';
      panelHead.innerHTML = '<h3>Controles</h3>';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'btn char-back-btn';
      backBtn.textContent = '← Ver Retrato';
      backBtn.onclick = () => {
        backBtn.blur();
        this.charMenuTab = 'portrait';
        this.update(state);
      };
      panelHead.appendChild(backBtn);

      const list = document.createElement('div');
      list.className = 'char-controls-list';
      const bindings: Array<[string, string]> = [
        ['WASD / Flechas', 'Mover personaje'],
        ['E', 'Interactuar / Inspeccionar / Entrar'],
        ['M / Tab', 'Abrir o cerrar Mapa de Red'],
        ['F', 'Menú de personaje'],
        ['G', 'Panel de Grafos'],
        ['P', 'Pausar / Reanudar'],
        ['Alt', 'Mostrar capa de Grafos'],
        ['1–5 / 0', 'Herramientas en Red'],
        ['Esc', 'Cerrar menú / Salir de interior'],
      ];
      for (const [key, desc] of bindings) {
        const row = document.createElement('div');
        row.className = 'char-control-row';
        row.innerHTML = `<span class="char-key-chip">${key}</span><span>${desc}</span>`;
        list.appendChild(row);
      }

      rightCol.append(panelHead, list);
    } else {
      const panelHead = document.createElement('div');
      panelHead.className = 'char-panel-head';
      panelHead.innerHTML = '<h3>Opciones</h3>';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'btn char-back-btn';
      backBtn.textContent = '← Ver Retrato';
      backBtn.onclick = () => {
        backBtn.blur();
        this.charMenuTab = 'portrait';
        this.update(state);
      };
      panelHead.appendChild(backBtn);

      const optsList = document.createElement('div');
      optsList.className = 'char-options-list';

      const makeToggleRow = (
        label: string,
        btnText: string,
        isOn: boolean,
        onToggle: () => void,
      ): HTMLElement => {
        const row = document.createElement('div');
        row.className = 'char-option-row';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn char-opt-btn${isOn ? ' active' : ''}`;
        btn.textContent = btnText;
        btn.onclick = () => {
          btn.blur();
          onToggle();
        };
        row.append(lbl, btn);
        return row;
      };

      optsList.append(
        makeToggleRow(
          'Velocidad',
          state.speedMultiplier === 2 ? '2x Rápida' : '1x Normal',
          state.speedMultiplier === 2,
          () => {
            state.speedMultiplier = state.speedMultiplier === 1 ? 2 : 1;
            this.update(state);
            this.callbacks.onStateChanged();
          },
        ),
        makeToggleRow(
          'Typewriter',
          state.settings.typewriterEnabled ? 'Activado' : 'Instantáneo',
          state.settings.typewriterEnabled,
          () => {
            state.settings.typewriterEnabled = !state.settings.typewriterEnabled;
            this.update(state);
            this.callbacks.onStateChanged();
          },
        ),
        makeToggleRow(
          'Capa de Grafos (Alt)',
          state.altLocked ? 'Fija' : 'Al mantener',
          state.altLocked,
          () => {
            state.altLocked = !state.altLocked;
            this.update(state);
            this.callbacks.onStateChanged();
          },
        ),
        makeToggleRow(
          'Modo Debug (F9)',
          state.debugMode ? 'Activado' : 'Desactivado',
          state.debugMode,
          () => {
            state.debugMode = !state.debugMode;
            this.update(state);
            this.callbacks.onStateChanged();
          },
        ),
      );

      const actionRow = document.createElement('div');
      actionRow.className = 'char-option-actions';

      const fitBtn = document.createElement('button');
      fitBtn.type = 'button';
      fitBtn.className = 'btn';
      fitBtn.textContent = 'Centrar Cámara';
      fitBtn.onclick = () => {
        fitBtn.blur();
        this.callbacks.onFitView();
      };

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn char-reset-btn';
      resetBtn.textContent = 'Reiniciar Partida';
      resetBtn.onclick = () => {
        resetBtn.blur();
        state.characterMenuOpen = false;
        this.charMenuTab = 'portrait';
        this.callbacks.onReset();
      };

      actionRow.append(fitBtn, resetBtn);
      rightCol.append(panelHead, optsList, actionRow);
    }

    grid.append(frame, rightCol);
    this.charDialog.appendChild(grid);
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
    showAltBtn.type = 'button';
    showAltBtn.className = 'btn alt-active';
    showAltBtn.textContent = 'Ver capa Alt en Red';
    showAltBtn.onclick = () => {
      showAltBtn.blur();
      this.callbacks.onShowAltInNetwork();
    };

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeGraphModal(state);
    };

    headerActions.append(showAltBtn, closeBtn);
    header.appendChild(headerActions);
    this.graphDialog.appendChild(header);

    const body = document.createElement('div');
    body.className = 'graph-modal-body';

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

    const tableTitle = document.createElement('div');
    tableTitle.className = 'pc-section-title';
    tableTitle.style.marginTop = '14px';
    tableTitle.textContent = `Aristas dirigidas de la red (${state.edges.length})`;
    body.appendChild(tableTitle);

    if (state.edges.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pc-reviews-empty';
      empty.textContent = 'No hay aristas trazadas todavía. Cambia a la vista Red [M] para construir nodos y rutas.';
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
          <td>${flow} / ${getEffectiveEdgeCapacity(state, edge)}</td>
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
    const unlockedSet = new Set(state.unlockedWebNodes);

    if (!WEB_DAG_NODES.some((n) => n.id === this.selectedWebNodeId)) {
      const firstAvail = WEB_DAG_NODES.find(
        (n) => !unlockedSet.has(n.id) && canUnlockWebNode(state.unlockedWebNodes, n.id, state.budget).ok,
      );
      this.selectedWebNodeId = firstAvail?.id ?? WEB_DAG_NODES[0].id;
    }

    // 1. Top Terminal Header (solo título y botón cerrar; indicadores van abajo)
    const header = document.createElement('div');
    header.className = 'hacker-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hacker-title-wrap';
    titleWrap.innerHTML = `
      <span class="hacker-prompt">&gt;_ CARLITOS_OS // MYSHROOMS.DAG</span>
      <span class="hacker-subtitle">Pasa el ratón sobre cada hoja para ver su descripción · Doble clic para desbloquear</span>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hacker-btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeCarlitosPc(state);
    };

    header.append(titleWrap, closeBtn);
    this.pcDialog.appendChild(header);

    // 2. Carlitos "brothers" Upload Bar (siempre visible si hay hongos, o línea compacta)
    if (state.town.rawMushrooms > 0 || state.town.registeredOrders > 0) {
      const orderBar = document.createElement('div');
      orderBar.className = 'hacker-order-bar';

      const orderInfo = document.createElement('div');
      orderInfo.className = 'hacker-order-info';
      if (state.town.rawMushrooms > 0) {
        orderInfo.innerHTML = `<strong>¡Habla brothers! Lote pendiente:</strong> ${state.town.rawMushrooms} hongos (${state.town.rawQuality}% cal.) listos para subir a la red.`;
      } else {
        orderInfo.innerHTML = `<strong>¡Todo subido, brothers!</strong> ${state.town.registeredOrders} paquetes esperando despacho en los buzones.`;
      }
      orderBar.appendChild(orderInfo);

      if (state.town.rawMushrooms > 0) {
        const uploadBtn = document.createElement('button');
        uploadBtn.type = 'button';
        uploadBtn.className = 'hacker-btn hacker-btn-neon';
        uploadBtn.textContent = `Subir ${state.town.rawMushrooms} hongos`;
        uploadBtn.onclick = () => {
          uploadBtn.blur();
          registerOrderWithCarlitos(state);
          this.update(state);
          this.callbacks.onStateChanged();
        };
        orderBar.appendChild(uploadBtn);
      }

      this.pcDialog.appendChild(orderBar);
    }

    // Tooltip flotante al pasar el ratón sobre las hojas
    const tooltip = document.createElement('div');
    tooltip.className = 'hacker-leaf-tooltip';
    tooltip.hidden = true;

    const positionTooltip = (anchorRect: DOMRect): void => {
      const margin = 10;
      const ttRect = tooltip.getBoundingClientRect();
      let left = anchorRect.right + margin;
      if (left + ttRect.width > window.innerWidth - 12) {
        left = anchorRect.left - ttRect.width - margin;
      }
      if (left < 12) {
        left = Math.max(12, Math.min(window.innerWidth - ttRect.width - 12, anchorRect.left));
      }
      let top = anchorRect.top + anchorRect.height * 0.5 - ttRect.height * 0.5;
      if (top + ttRect.height > window.innerHeight - 12) {
        top = window.innerHeight - ttRect.height - 12;
      }
      if (top < 12) top = 12;
      tooltip.style.left = `${Math.round(left)}px`;
      tooltip.style.top = `${Math.round(top)}px`;
    };

    const showLeafTooltip = (node: WebUpgradeNode, anchorEl: HTMLElement): void => {
      const meta = WEB_BRANCH_META[node.branch];
      const isUnlocked = unlockedSet.has(node.id);
      const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);

      const prereqText =
        node.prerequisites.length === 0
          ? node.id === 'prov_pollito'
            ? '✓ Descubrimiento NPC (Carlitos)'
            : '✓ Nodo raíz de columna'
          : node.prerequisites
              .map((pid) => {
                const pNode = WEB_DAG_NODES.find((n) => n.id === pid);
                return `${unlockedSet.has(pid) ? '✓' : '🔒'} ${pNode?.label ?? pid}`;
              })
              .join(' · ');

      const effectPills = formatEffects(node.effects)
        .map((tag) => `<span class="hacker-effect-pill" style="border-color:${meta.accentColor};color:${meta.accentColor}">${tag}</span>`)
        .join('');

      const statusText = isUnlocked
        ? '✓ ACTIVO'
        : check.ok
          ? `$${node.cost} · Disponible (doble clic)`
          : check.missingPrerequisites.length > 0
            ? `$${node.cost} · Requiere mejoras previas`
            : `$${node.cost} · Faltan $${node.cost - state.budget}`;

      tooltip.style.borderColor = meta.accentColor;
      tooltip.innerHTML = `
        <div class="hacker-tt-head">
          <strong class="hacker-tt-title">${node.label}</strong>
          <span class="hacker-tt-branch" style="color:${meta.accentColor}">${meta.name} · T${node.tier}</span>
        </div>
        <div class="hacker-tt-desc">${node.description}</div>
        ${effectPills ? `<div class="hacker-tt-effects">${effectPills}</div>` : ''}
        <div class="hacker-tt-prereqs">Req: ${prereqText}</div>
        <div class="hacker-tt-status ${isUnlocked ? 'ok' : check.ok ? 'avail' : ''}" style="${isUnlocked ? `color:${meta.accentColor}` : ''}">${statusText}</div>
      `;
      tooltip.hidden = false;
      positionTooltip(anchorEl.getBoundingClientRect());
    };

    // 3. Grid de 4 Columnas Verticales (estética hacker con color propio por rama)
    const columnsGrid = document.createElement('div');
    columnsGrid.className = 'hacker-columns-grid';

    for (const branchId of BRANCH_ORDER) {
      const meta = WEB_BRANCH_META[branchId];
      const branchNodes = WEB_DAG_NODES.filter((n) => n.branch === branchId);
      const colCard = document.createElement('div');
      colCard.className = 'hacker-col';
      colCard.style.setProperty('--branch-accent', meta.accentColor);

      const colHeader = document.createElement('div');
      colHeader.className = 'hacker-col-header';
      colHeader.textContent = meta.name;
      colCard.appendChild(colHeader);

      const treeStage = document.createElement('div');
      treeStage.className = 'hacker-col-tree';

      const svg = this.buildColumnTreeSvg(branchId, branchNodes, unlockedSet, meta.accentColor);
      treeStage.appendChild(svg);

      for (const node of branchNodes) {
        const pos = getNodeStagePos(node);
        const isRoot = node.colSlot === 'root';
        const isUnlocked = unlockedSet.has(node.id);
        const prereqsMet = node.prerequisites.every((p) => unlockedSet.has(p));
        const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);
        const isSelected = this.selectedWebNodeId === node.id;
        const hasCrossPrereq = node.prerequisites.some((pid) => {
          const pNode = WEB_DAG_NODES.find((n) => n.id === pid);
          return pNode !== undefined && pNode.branch !== node.branch;
        });

        const nodeBtn = document.createElement('button');
        nodeBtn.type = 'button';
        nodeBtn.className = [
          'hacker-node',
          isRoot ? 'root' : 'sub',
          isUnlocked ? 'unlocked' : check.ok ? 'available' : prereqsMet ? 'affordable-locked' : 'locked',
          isSelected ? 'selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        nodeBtn.style.left = `${pos.x}px`;
        nodeBtn.style.top = `${pos.y}px`;
        nodeBtn.setAttribute('aria-label', `${node.label}: ${node.description}`);

        const statusBadge = isUnlocked ? '✓' : prereqsMet ? `$${node.cost}` : '🔒';
        nodeBtn.innerHTML = `
          <img class="hacker-node-img" src="${getWebNodeImagePath(node.id)}" alt="${node.label}" />
          <span class="hacker-node-status">${statusBadge}</span>
          ${hasCrossPrereq ? '<span class="hacker-cross-badge" title="Requiere mejora de otra columna">↗</span>' : ''}
        `;

        nodeBtn.onmouseenter = () => {
          showLeafTooltip(node, nodeBtn);
        };
        nodeBtn.onmouseleave = () => {
          tooltip.hidden = true;
        };

        nodeBtn.onclick = () => {
          nodeBtn.blur();
          this.selectedWebNodeId = node.id;
          this.update(state);
        };

        nodeBtn.ondblclick = () => {
          if (!isUnlocked && check.ok) {
            unlockWebUpgrade(state, node.id);
            this.update(state);
            this.callbacks.onStateChanged();
          }
        };

        treeStage.appendChild(nodeBtn);
      }

      colCard.appendChild(treeStage);

      // Barra de porcentaje al pie de cada columna
      const unlockedInBranch = branchNodes.filter((n) => unlockedSet.has(n.id)).length;
      const pct = branchNodes.length > 0 ? Math.round((unlockedInBranch / branchNodes.length) * 100) : 0;

      const progWrap = document.createElement('div');
      progWrap.className = 'hacker-col-progress';
      progWrap.innerHTML = `
        <div class="hacker-prog-track">
          <div class="hacker-prog-fill" style="width:${pct}%"></div>
          <span class="hacker-prog-label">${pct}%</span>
        </div>
      `;
      colCard.appendChild(progWrap);

      columnsGrid.appendChild(colCard);
    }

    this.pcDialog.appendChild(columnsGrid);
    this.pcDialog.appendChild(tooltip);

    // Drawer compacto de Reseñas (solo si se activa el botón [Reseñas (N)])
    if (this.showReviewsPanel) {
      const reviewsDrawer = document.createElement('div');
      reviewsDrawer.className = 'hacker-reviews-drawer';
      const revHead = document.createElement('div');
      revHead.className = 'hacker-reviews-head';
      revHead.innerHTML = `<span>&gt; LOG DE RESEÑAS (${state.reviews.length})</span>`;
      const closeRevBtn = document.createElement('button');
      closeRevBtn.type = 'button';
      closeRevBtn.className = 'hacker-btn';
      closeRevBtn.textContent = 'Ocultar';
      closeRevBtn.onclick = () => {
        closeRevBtn.blur();
        this.showReviewsPanel = false;
        this.update(state);
      };
      revHead.appendChild(closeRevBtn);
      reviewsDrawer.appendChild(revHead);

      const revList = document.createElement('div');
      revList.className = 'hacker-reviews-list';
      if (state.reviews.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'hacker-reviews-empty';
        empty.textContent = 'Sin reseñas registradas todavía.';
        revList.appendChild(empty);
      } else {
        for (const review of state.reviews) {
          revList.appendChild(this.createReviewCard(review));
        }
      }
      reviewsDrawer.appendChild(revList);
      this.pcDialog.appendChild(reviewsDrawer);
    }

    // 4. Barra / Terminal Inferior Compacta
    const selectedNode = WEB_DAG_NODES.find((n) => n.id === this.selectedWebNodeId) ?? WEB_DAG_NODES[0];
    this.pcDialog.appendChild(this.createHackerTerminalBar(state, selectedNode, unlockedSet));
  }

  private buildColumnTreeSvg(
    branchId: WebBranchId,
    branchNodes: WebUpgradeNode[],
    unlockedSet: ReadonlySet<string>,
    accentColor: string,
  ): SVGSVGElement {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'hacker-tree-svg');
    svg.setAttribute('viewBox', `0 0 ${STAGE_W} ${STAGE_H}`);
    svg.setAttribute('width', String(STAGE_W));
    svg.setAttribute('height', String(STAGE_H));

    const branchMap = new Map(branchNodes.map((n) => [n.id, n]));

    const drawLine = (
      fromPos: { x: number; y: number },
      toPos: { x: number; y: number },
      fromActive: boolean,
      toActive: boolean,
      dashed = false,
      label?: string,
    ): void => {
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(fromPos.x));
      line.setAttribute('y1', String(fromPos.y));
      line.setAttribute('x2', String(toPos.x));
      line.setAttribute('y2', String(toPos.y));
      const color =
        fromActive && toActive
          ? accentColor
          : fromActive
            ? accentColor
            : '#1E293B';
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', fromActive && toActive ? '3' : '2');
      if (fromActive && !toActive) {
        line.setAttribute('stroke-opacity', '0.55');
      }
      if (dashed) {
        line.setAttribute('stroke-dasharray', '4 3');
      }
      svg.appendChild(line);

      if (label) {
        const text = document.createElementNS(NS, 'text');
        text.setAttribute('x', String(Math.round((fromPos.x + toPos.x) * 0.5) + 4));
        text.setAttribute('y', String(Math.round((fromPos.y + toPos.y) * 0.5)));
        text.setAttribute('fill', '#94A3B8');
        text.setAttribute('font-size', '9');
        text.setAttribute('font-family', 'monospace');
        text.textContent = label;
        svg.appendChild(text);
      }
    };

    // Líneas intra-columna (rectas entre padre e hijo)
    for (const node of branchNodes) {
      const toPos = getNodeStagePos(node);
      for (const prereqId of node.prerequisites) {
        const prereqNode = branchMap.get(prereqId);
        if (!prereqNode) continue; // Cross-column se muestra en badge + terminal inferior
        drawLine(
          getNodeStagePos(prereqNode),
          toPos,
          unlockedSet.has(prereqNode.id),
          unlockedSet.has(node.id),
        );
      }
    }

    // Conector visual punteado [NPC] en Logística / Red: log_ruteo -> prov_pollito
    if (branchId === 'logistica_red') {
      const rootNode = branchMap.get('log_ruteo');
      const pollitoNode = branchMap.get('prov_pollito');
      if (rootNode && pollitoNode) {
        drawLine(
          getNodeStagePos(rootNode),
          getNodeStagePos(pollitoNode),
          true,
          unlockedSet.has(pollitoNode.id),
          true,
          '[NPC]',
        );
      }
    }

    return svg;
  }

  private createHackerTerminalBar(
    state: GameState,
    node: WebUpgradeNode,
    unlockedSet: ReadonlySet<string>,
  ): HTMLElement {
    const effects = computeWebEffects(state.unlockedWebNodes);
    const isUnlocked = unlockedSet.has(node.id);
    const check = canUnlockWebNode(state.unlockedWebNodes, node.id, state.budget);

    const bar = document.createElement('div');
    bar.className = 'hacker-terminal-bar';

    const statsPanel = document.createElement('div');
    statsPanel.className = 'hacker-bottom-stats';
    statsPanel.innerHTML = `
      <div class="hacker-stat-box">
        <span class="hacker-stat-label">DINERO</span>
        <strong class="hacker-stat-value money">$${state.budget}</strong>
      </div>
      <div class="hacker-stat-box">
        <span class="hacker-stat-label">REPUTACIÓN</span>
        <strong class="hacker-stat-value rep">${state.reputation.toFixed(1)}★</strong>
      </div>
      <div class="hacker-stat-box">
        <span class="hacker-stat-label">NODOS</span>
        <strong class="hacker-stat-value nodes">${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}</strong>
      </div>
      <div class="hacker-stat-box bonuses">
        <span class="hacker-stat-label">BONOS ACTIVOS</span>
        <strong class="hacker-stat-bonuses">+$${effects.priceBonus.toFixed(1)} precio · -${Math.round(effects.shippingDiscountPct * 100)}% envío · +${effects.qualityRetentionBonus}% cal.</strong>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'hacker-terminal-actions';

    const unlockBtn = document.createElement('button');
    unlockBtn.type = 'button';
    unlockBtn.className = `hacker-btn ${!isUnlocked && check.ok ? 'hacker-btn-neon' : ''}`;
    unlockBtn.disabled = isUnlocked || !check.ok;
    unlockBtn.textContent = isUnlocked
      ? `✓ ${node.label}`
      : check.ok
        ? `[DESBLOQUEAR ${node.label} · $${node.cost}]`
        : check.missingPrerequisites.length > 0
          ? `${node.label} (BLOQUEADO)`
          : `${node.label} (FALTAN $${node.cost - state.budget})`;
    unlockBtn.onclick = () => {
      unlockBtn.blur();
      if (!isUnlocked && check.ok) {
        unlockWebUpgrade(state, node.id);
        this.update(state);
        this.callbacks.onStateChanged();
      }
    };

    const reviewsBtn = document.createElement('button');
    reviewsBtn.type = 'button';
    reviewsBtn.className = `hacker-btn${this.showReviewsPanel ? ' active' : ''}`;
    reviewsBtn.textContent = `[Reseñas (${state.reviews.length})]`;
    reviewsBtn.onclick = () => {
      reviewsBtn.blur();
      this.showReviewsPanel = !this.showReviewsPanel;
      this.update(state);
    };

    actions.append(unlockBtn, reviewsBtn);
    bar.append(statsPanel, actions);
    return bar;
  }

  private createReviewCard(review: CustomerReview): HTMLElement {
    const item = document.createElement('div');
    item.className = `hacker-review-card${review.isComplaint ? ' complaint' : ''}`;
    item.innerHTML = `
      <div class="pc-review-top">
        <span class="pc-review-author">${review.author}</span>
        <span class="pc-review-stars">${renderStars(review.stars)}</span>
      </div>
      <div class="hacker-review-meta">${review.sourceLabel} · ${review.quality}%${review.isComplaint ? ' · Queja' : ''}</div>
      <div class="hacker-review-comment">“${review.comment}”</div>
    `;
    return item;
  }
}
