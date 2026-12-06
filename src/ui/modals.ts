import { validateDag, type DagUnlockCheck } from '../core/graph';
import { renderCharacterPortrait } from '../render/characterPortrait';
import type { SpriteRegistry } from '../render/spriteRegistry';
import { computeCharacterMood } from '../simulation/characterMood';
import { MILESTONES, getDayNumber } from '../simulation/constants';
import {
  getEffectiveEdgeCapacity,
  getNodeById,
  registerOrderWithCarlitos,
  unlockLogisticsUpgrade,
  unlockWebUpgrade,
} from '../simulation/engine';
import {
  LOGISTICS_BRANCH_META,
  LOGISTICS_DAG_NODES,
  canUnlockLogisticsNode,
  computeLogisticsEffects,
  getLogisticsNodeImagePath,
  type LogisticsBranchId,
  type LogisticsUpgradeEffects,
} from '../simulation/logisticsTree';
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
} from '../simulation/webTree';

export interface ModalCallbacks {
  onStateChanged: () => void;
  onShowAltInNetwork: () => void;
  onFitView: () => void;
  onReset: () => void;
}

const WEB_BRANCH_ORDER: WebBranchId[] = [
  'dark_clearnet',
  'cripto_lavado',
  'opsec_anon',
];

const LOGISTICS_BRANCH_ORDER: LogisticsBranchId[] = ['logistica', 'proveedores'];

interface DagTreeNodeView {
  id: string;
  label: string;
  branch: string;
  tier: 1 | 2 | 3 | 4;
  cost: number;
  prerequisites: string[];
  description: string;
  iconCode: string;
  colSlot: 'root' | 0 | 1 | 2;
  rowSlot: 0 | 1 | 2 | 3;
}

interface DagBranchMetaView {
  id: string;
  name: string;
  accentColor: string;
}

const STAGE_W = 264;
const STAGE_H = 274;
const ROOT_POS = { x: 132, y: 40 };
const LANE_X: Record<0 | 1 | 2, number> = { 0: 46, 1: 132, 2: 218 };
const ROW_Y: Record<0 | 1 | 2 | 3, number> = { 0: 40, 1: 132, 2: 224, 3: 316 };

function getNodeStagePos(node: DagTreeNodeView): { x: number; y: number } {
  if (node.colSlot === 'root') {
    return { x: ROOT_POS.x, y: ROW_Y[node.rowSlot] };
  }
  return { x: LANE_X[node.colSlot], y: ROW_Y[node.rowSlot] };
}

function formatWebEffects(effects: WebUpgradeEffects): string[] {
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

function formatLogisticsEffects(effects: LogisticsUpgradeEffects): string[] {
  const tags: string[] = [];
  if (effects.unlockRoad) tags.push('Desbloquea Carreteras');
  if (effects.unlockBridge) tags.push('Desbloquea Puentes');
  if (effects.unlockDrone) tags.push('Desbloquea Drones');
  if (effects.shippingDiscountPct) {
    tags.push(`-${Math.round(effects.shippingDiscountPct * 100)}% envío`);
  }
  if (effects.repairDiscountPct) {
    tags.push(`-${Math.round(effects.repairDiscountPct * 100)}% reparación`);
  }
  if (effects.biomeWearReductionPct) {
    tags.push(`-${Math.round(effects.biomeWearReductionPct * 100)}% desgaste`);
  }
  if (effects.zoneValueBonusPct) {
    tags.push(`+${Math.round(effects.zoneValueBonusPct * 100)}% valor zona`);
  }
  if (effects.zoneDiscoveryTier) {
    tags.push(`+${effects.zoneDiscoveryTier} prospección`);
  }
  if (effects.qualityRetentionBonus) {
    tags.push(`+${effects.qualityRetentionBonus}% calidad`);
  }
  if (effects.flowCapacityBonus) {
    tags.push(`+${effects.flowCapacityBonus} cap. flujo`);
  }
  if (effects.priceBonus) tags.push(`+$${effects.priceBonus.toFixed(1)} precio`);
  return tags;
}

function renderStars(stars: number): string {
  const clamped = Math.max(1, Math.min(5, Math.round(stars)));
  return '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
}

interface IntroSlide {
  code: string;
  title: string;
  stamp: string;
  body: string;
  accent: string;
  drawArt: (ctx: CanvasRenderingContext2D, w: number, h: number, sprites: SpriteRegistry) => void;
}

const INTRO_SLIDES: ReadonlyArray<IntroSlide> = [
  {
    code: 'EXPEDIENTE 01 // EL PLAN',
    title: 'How to Sell Mushrooms Online',
    stamp: 'PUEBLO CAPICÚA',
    accent: '#FACC15',
    body: 'Pueblo Capicúa es un rincón tranquilo donde nadie ha oído hablar de hongos exóticos... todavía. Tu plan: venderlos en línea. Sin stock ni red logística, toca empezar desde el barrio.',
    drawArt: (ctx, w, h, sprites) => {
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, w, h);
      // Estrellas pixeladas
      ctx.fillStyle = '#475569';
      for (const [sx, sy] of [[24, 18], [66, 12], [118, 22], [202, 14], [268, 24], [296, 16]]) {
        ctx.fillRect(sx, sy, 2, 2);
      }
      // Silueta horizonte del pueblo
      ctx.fillStyle = '#131B2E';
      ctx.fillRect(0, 96, w, 44);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(18, 72, 44, 24);
      ctx.fillRect(72, 64, 52, 32);
      ctx.fillRect(216, 68, 48, 28);
      ctx.fillRect(272, 76, 36, 20);
      // Monitor central estilo Gungeon dossier
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(114, 22, 92, 62);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.strokeRect(114, 22, 92, 62);
      ctx.fillStyle = '#041E17';
      ctx.fillRect(120, 28, 80, 44);
      ctx.fillStyle = '#00FF66';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MYSHROOMS.NET', 160, 41);
      sprites.drawSprite(ctx, 'item_mushroom_raw', 148, 45, 24, 24);
      // Suelo
      ctx.fillStyle = '#2B1E16';
      ctx.fillRect(0, 108, w, 32);
      sprites.drawSprite(ctx, 'char_player', 44, 82, 34, 34);
      sprites.drawSprite(ctx, 'node_restaurant_wide', 238, 74, 48, 40);
    },
  },
  {
    code: 'EXPEDIENTE 02 // EL HACKER',
    title: 'Carlitos & los "Brothers"',
    stamp: 'PIJAMA MORADA',
    accent: '#00FF66',
    body: 'Tu socio técnico Carlitos no se quita su pijama morada de ponis ni para desplegar nodos en la Dark Web. "Brothers, ya monté la tienda en línea; ustedes traigan los hongos."',
    drawArt: (ctx, w, h, sprites) => {
      ctx.fillStyle = '#060B10';
      ctx.fillRect(0, 0, w, h);
      // Cuarto oscuro con brillo neón
      ctx.fillStyle = '#0B1820';
      ctx.fillRect(18, 16, w - 36, 92);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 16, w - 36, 92);
      // Pantallas DAG de fondo
      ctx.fillStyle = '#052E1E';
      ctx.fillRect(36, 28, 78, 46);
      ctx.fillRect(206, 28, 78, 46);
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(52, 42);
      ctx.lineTo(75, 58);
      ctx.lineTo(98, 40);
      ctx.moveTo(222, 56);
      ctx.lineTo(246, 38);
      ctx.lineTo(268, 54);
      ctx.stroke();
      ctx.fillStyle = '#00FF66';
      ctx.fillRect(50, 40, 5, 5);
      ctx.fillRect(73, 56, 5, 5);
      ctx.fillRect(96, 38, 5, 5);
      // Carlitos en el centro
      sprites.drawSprite(ctx, 'char_carlitos', 136, 54, 48, 48);
      // Globo de texto pixel
      ctx.fillStyle = '#FFF4D6';
      ctx.fillRect(102, 22, 116, 22);
      ctx.strokeStyle = '#140B06';
      ctx.strokeRect(102, 22, 116, 22);
      ctx.fillStyle = '#140B06';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('"Listo, brothers"', 160, 37);
      ctx.fillStyle = '#1E1410';
      ctx.fillRect(0, 108, w, 32);
    },
  },
  {
    code: 'EXPEDIENTE 03 // PROVEEDOR',
    title: 'La Finca de Polla Joven',
    stamp: 'BOSQUE OESTE',
    accent: '#22C55E',
    body: 'En el bosque oeste te espera la Finca de Polla Joven: galpón rural, vacas curiosas y hongos Caquita recién brotados. Habla con Carlitos primero para que te pase las coordenadas.',
    drawArt: (ctx, w, h, sprites) => {
      ctx.fillStyle = '#0B1A14';
      ctx.fillRect(0, 0, w, h);
      // Árboles del bosque
      ctx.fillStyle = '#143825';
      for (let x = 8; x < w; x += 38) {
        ctx.fillRect(x, 20, 24, 62);
        ctx.fillStyle = '#1F4D34';
        ctx.fillRect(x + 4, 12, 16, 14);
        ctx.fillStyle = '#143825';
      }
      // Pradera / tierra de la finca
      ctx.fillStyle = '#2B4229';
      ctx.fillRect(0, 82, w, 58);
      ctx.fillStyle = '#6E4F3A';
      ctx.fillRect(110, 92, 100, 48);
      // Galpón + Polisombra + Polla Joven
      sprites.drawSprite(ctx, 'node_farm', 44, 44, 56, 56);
      sprites.drawSprite(ctx, 'char_pollito', 142, 64, 40, 40);
      sprites.drawSprite(ctx, 'item_mushroom_raw', 214, 80, 24, 24);
      sprites.drawSprite(ctx, 'item_mushroom_raw', 244, 80, 24, 24);
      // Vaca pixelada simple en el corral
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(262, 60, 26, 16);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(268, 63, 7, 6);
      ctx.fillRect(280, 62, 6, 8);
      ctx.fillRect(264, 76, 4, 6);
      ctx.fillRect(282, 76, 4, 6);
    },
  },
  {
    code: 'EXPEDIENTE 04 // OPSEC Y GRAFOS',
    title: 'Buzones, Patrullas y Red',
    stamp: 'MODO [M]',
    accent: '#38BDF8',
    body: 'Nadie en el pueblo sospecha nada, ni el Oficial Vargas, que solo hace su ronda. Cuando salga la primera noticia de tu imperio, la policía empezará a vigilar los buzones: rota envíos desde el principio. Luego abre el Mapa [M] y diseña rutas óptimas con Dijkstra, flujo máximo y Kruskal.',
    drawArt: (ctx, w, h, sprites) => {
      ctx.fillStyle = '#090E17';
      ctx.fillRect(0, 0, w, h);
      // Mitad izquierda: calle con buzón y policía
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 92, 158, 48);
      // Cono de linterna policial
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.beginPath();
      ctx.moveTo(106, 78);
      ctx.lineTo(36, 54);
      ctx.lineTo(36, 102);
      ctx.closePath();
      ctx.fill();
      // Buzón
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(26, 70, 18, 22);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(30, 75, 10, 3);
      sprites.drawSprite(ctx, 'npc_police', 96, 62, 38, 38);
      // Divisor expediente
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(159, 10, 2, h - 20);
      // Mitad derecha: grafo s -> sec -> emp -> t
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(188, 72);
      ctx.lineTo(222, 44);
      ctx.lineTo(258, 92);
      ctx.lineTo(294, 66);
      ctx.stroke();
      sprites.drawSprite(ctx, 'node_farm', 174, 58, 28, 28);
      sprites.drawSprite(ctx, 'node_dryer', 208, 30, 28, 28);
      sprites.drawSprite(ctx, 'node_packer', 244, 78, 28, 28);
      sprites.drawSprite(ctx, 'node_post_market', 280, 52, 28, 28);
    },
  },
];

export class ModalController {
  private readonly sprites: SpriteRegistry;
  private readonly callbacks: ModalCallbacks;

  private readonly pcBackdrop: HTMLElement;
  private readonly pcDialog: HTMLElement;
  private selectedWebNodeId: string = 'app_catalog';
  private selectedLogisticsNodeId: string = 'log_ruteo';
  private logisticsTreeOpen = false;
  private showReviewsPanel = false;
  private lastPcSig = '';

  private readonly graphBackdrop: HTMLElement;
  private readonly graphDialog: HTMLElement;
  private lastGraphSig = '';

  private readonly charBackdrop: HTMLElement;
  private readonly charDialog: HTMLElement;
  private charMenuTab: 'portrait' | 'inventory' | 'controls' | 'options' = 'portrait';
  private resetArmed = false;
  private resetConfirmTimer: number | null = null;
  private lastCharSig = '';

  private readonly introBackdrop: HTMLElement;
  private readonly introDialog: HTMLElement;
  private introSlideIndex = 0;
  private lastIntroSig = '';

  private readonly dialogueBox: HTMLElement;
  private lastDialogueSig = '';
  private typewriterTimer: number | null = null;

  private currentState: GameState | null = null;

  constructor(root: HTMLElement, sprites: SpriteRegistry, callbacks: ModalCallbacks) {
    this.sprites = sprites;
    this.callbacks = callbacks;

    // 1. Modal PC de Carlitos / Árbol de Logística (Progresión Hacker)
    this.pcBackdrop = document.createElement('div');
    this.pcBackdrop.className = 'modal-backdrop hacker-backdrop';
    this.pcBackdrop.addEventListener('click', (e) => {
      if (e.target === this.pcBackdrop && this.currentState) {
        if (this.logisticsTreeOpen) {
          this.closeLogisticsTree(this.currentState);
        } else {
          this.closeCarlitosPc(this.currentState);
        }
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

    // 5. Cinemática Intro estilo Enter the Gungeon
    this.introBackdrop = document.createElement('div');
    this.introBackdrop.className = 'modal-backdrop intro-backdrop';
    this.introDialog = document.createElement('div');
    this.introDialog.className = 'intro-modal';
    this.introDialog.setAttribute('role', 'dialog');
    this.introDialog.setAttribute('aria-modal', 'true');
    this.introBackdrop.appendChild(this.introDialog);

    root.append(
      this.pcBackdrop,
      this.graphBackdrop,
      this.charBackdrop,
      this.dialogueBox,
      this.introBackdrop,
    );
  }

  isLogisticsTreeOpen(): boolean {
    return this.logisticsTreeOpen;
  }

  openCarlitosModal(state: GameState): void {
    this.logisticsTreeOpen = false;
    state.carlitosPcOpen = true;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  openLogisticsTree(state: GameState): void {
    state.carlitosPcOpen = false;
    this.logisticsTreeOpen = true;
    this.showReviewsPanel = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeLogisticsTree(state: GameState): void {
    if (!this.logisticsTreeOpen) return;
    this.logisticsTreeOpen = false;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  toggleLogisticsTree(state: GameState): void {
    if (this.logisticsTreeOpen) {
      this.closeLogisticsTree(state);
    } else {
      this.openLogisticsTree(state);
    }
  }

  closeCarlitosPc(state: GameState): void {
    if (!state.carlitosPcOpen && !this.logisticsTreeOpen) return;
    state.carlitosPcOpen = false;
    this.logisticsTreeOpen = false;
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

  private disarmResetConfirm(): void {
    if (this.resetConfirmTimer !== null) {
      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = null;
    }
    this.resetArmed = false;
  }

  closeCharacterMenu(state: GameState): void {
    if (!state.characterMenuOpen) return;
    state.characterMenuOpen = false;
    this.charMenuTab = 'portrait';
    this.disarmResetConfirm();
    this.update(state);
    this.callbacks.onStateChanged();
  }

  closeDialogue(state: GameState): void {
    if (!state.activeDialogue) return;
    state.activeDialogue = null;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  advanceIntro(state: GameState): void {
    if (!state.introOpen) return;
    if (this.introSlideIndex < INTRO_SLIDES.length - 1) {
      this.introSlideIndex += 1;
      this.update(state);
      return;
    }
    this.skipIntro(state);
  }

  skipIntro(state: GameState): void {
    if (!state.introOpen && state.introSeen) return;
    state.introOpen = false;
    state.introSeen = true;
    this.introSlideIndex = 0;
    this.update(state);
    this.callbacks.onStateChanged();
  }

  update(state: GameState): void {
    this.currentState = state;
    this.updateIntroOverlay(state);
    this.updateCarlitosPc(state);
    this.updateGraphModal(state);
    this.updateCharacterMenu(state);
    this.updateDialogue(state);
  }

  private updateCarlitosPc(state: GameState): void {
    if (state.carlitosPcOpen && this.logisticsTreeOpen) {
      this.logisticsTreeOpen = false;
    }

    const isOpen = state.carlitosPcOpen || this.logisticsTreeOpen;
    this.pcBackdrop.classList.toggle('visible', isOpen);
    if (!isOpen) {
      this.lastPcSig = 'closed';
      return;
    }

    const mode: 'web' | 'logistics' = state.carlitosPcOpen ? 'web' : 'logistics';
    const sig = [
      mode,
      state.budget,
      state.reputation.toFixed(2),
      state.town.rawMushrooms,
      state.town.rawQuality,
      state.town.registeredOrders,
      state.unlockedWebNodes.join(','),
      state.unlockedLogisticsNodes.join(','),
      state.reviews.length,
      state.reviews[0]?.id ?? '',
      this.selectedWebNodeId,
      this.selectedLogisticsNodeId,
      this.showReviewsPanel,
    ].join('|');

    if (sig === this.lastPcSig) return;
    this.lastPcSig = sig;
    this.renderProgressionModal(state, mode);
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
      state.unlockedLogisticsNodes.join(','),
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
      this.disarmResetConfirm();
      this.lastCharSig = 'closed';
      return;
    }

    const sig = [
      'open',
      this.charMenuTab,
      this.resetArmed,
      state.budget,
      state.reputation.toFixed(2),
      state.town.suspicion,
      state.town.rawMushrooms,
      state.town.rawQuality,
      state.town.registeredOrders,
      state.town.registeredQuality,
      state.cycleCount,
      getDayNumber(state.cycleCount),
      state.town.manualDispatches,
      state.milestoneCompleted,
      state.unlockedWebNodes.length,
      state.unlockedLogisticsNodes.length,
      state.nodes.filter((n) => n.discovered).length,
      state.edges.length,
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
      this.disarmResetConfirm();
      state.characterMenuOpen = false;
      state.carlitosPcOpen = true;
      this.charMenuTab = 'portrait';
      this.update(state);
      this.callbacks.onStateChanged();
    });

    const strip2 = makeStrip('strip-2', 'Inventario', this.charMenuTab === 'inventory', () => {
      this.disarmResetConfirm();
      this.charMenuTab = this.charMenuTab === 'inventory' ? 'portrait' : 'inventory';
      this.update(state);
    });

    const strip3 = makeStrip('strip-3', 'Controles', this.charMenuTab === 'controls', () => {
      this.disarmResetConfirm();
      this.charMenuTab = this.charMenuTab === 'controls' ? 'portrait' : 'controls';
      this.update(state);
    });

    const strip4 = makeStrip('strip-4', 'Opciones', this.charMenuTab === 'options', () => {
      this.disarmResetConfirm();
      this.charMenuTab = this.charMenuTab === 'options' ? 'portrait' : 'options';
      this.update(state);
    });

    // 5ta franja dividida: Panel de Grafos [G] / Cerrar [Esc]
    const strip5Wrap = document.createElement('div');
    strip5Wrap.className = 'char-strip-wrap strip-5';
    const strip5Inner = document.createElement('div');
    strip5Inner.className = 'char-strip-split';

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

    strip5Inner.append(graphsBtn, closeBtn);
    strip5Wrap.appendChild(strip5Inner);

    frame.append(strip1, strip2, strip3, strip4, strip5Wrap);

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
        <span>Web <strong>${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}</strong></span>
        <span>Log. <strong>${state.unlockedLogisticsNodes.length}/${LOGISTICS_DAG_NODES.length}</strong></span>
      `;

      rightCol.append(canvas, moodBadge, moodNote, microStats);
    } else if (this.charMenuTab === 'inventory') {
      const panelHead = document.createElement('div');
      panelHead.className = 'char-panel-head';
      panelHead.innerHTML = '<h3>Inventario · Mochila y Red</h3>';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'btn char-back-btn';
      backBtn.textContent = '← Ver Retrato';
      backBtn.onclick = () => {
        backBtn.blur();
        this.disarmResetConfirm();
        this.charMenuTab = 'portrait';
        this.update(state);
      };
      panelHead.appendChild(backBtn);

      const discoveredNodes = state.nodes.filter((n) => n.discovered).length;
      const dayNumber = getDayNumber(state.cycleCount);

      const invBody = document.createElement('div');
      invBody.className = 'char-inventory-list';
      invBody.innerHTML = `
        <div class="char-inv-section">
          <div class="char-inv-title">Mochila (Operación Manual)</div>
          <div class="char-control-row">
            <span>Hongos crudos</span>
            <strong>${state.town.rawMushrooms} uds (${state.town.rawMushrooms > 0 ? `${state.town.rawQuality}% cal.` : '—'})</strong>
          </div>
          <div class="char-control-row">
            <span>Pedidos en web</span>
            <strong>${state.town.registeredOrders} uds (${state.town.registeredOrders > 0 ? `${state.town.registeredQuality}% cal.` : '—'})</strong>
          </div>
          <div class="char-control-row">
            <span>Despachos en buzón</span>
            <strong>${state.town.manualDispatches}</strong>
          </div>
        </div>
        <div class="char-inv-section">
          <div class="char-inv-title">Red y Progreso</div>
          <div class="char-control-row">
            <span>Jornada actual</span>
            <strong>Día ${dayNumber} (${state.cycleCount} ciclos)</strong>
          </div>
          <div class="char-control-row">
            <span>Nodos Árbol Web</span>
            <strong>${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length}</strong>
          </div>
          <div class="char-control-row">
            <span>Nodos Logística</span>
            <strong>${state.unlockedLogisticsNodes.length}/${LOGISTICS_DAG_NODES.length}</strong>
          </div>
          <div class="char-control-row">
            <span>Infraestructura</span>
            <strong>${discoveredNodes} nodos · ${state.edges.length} rutas</strong>
          </div>
        </div>
      `;

      rightCol.append(panelHead, invBody);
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
        this.disarmResetConfirm();
        this.charMenuTab = 'portrait';
        this.update(state);
      };
      panelHead.appendChild(backBtn);

      const list = document.createElement('div');
      list.className = 'char-controls-list';
      const bindings: Array<[string, string]> = [
        ['WASD / Flechas', 'Mover personaje'],
        ['E', 'Interactuar / Inspeccionar / Entrar'],
        ['M', 'Abrir o cerrar Mapa de Red'],
        ['F', 'Menú de personaje'],
        ['G', 'Panel de Grafos'],
        ['P', 'Pausar / Reanudar'],
        ['Alt', 'Mostrar capa de Grafos'],
        ['L', 'Árbol de Logística'],
        ['1–4 / 0, S', 'Herramientas en Red'],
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
        this.disarmResetConfirm();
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
      resetBtn.className = `btn char-reset-btn${this.resetArmed ? ' char-reset-armed' : ''}`;
      resetBtn.textContent = this.resetArmed ? '¿Confirmar reinicio?' : 'Reiniciar Partida';
      if (this.resetArmed) {
        resetBtn.style.background = '#DC2626';
        resetBtn.style.borderColor = '#FEF08A';
        resetBtn.style.color = '#FFFFFF';
        resetBtn.style.fontWeight = '700';
      }
      resetBtn.onclick = () => {
        resetBtn.blur();
        if (!this.resetArmed) {
          this.resetArmed = true;
          if (this.resetConfirmTimer !== null) {
            window.clearTimeout(this.resetConfirmTimer);
          }
          this.resetConfirmTimer = window.setTimeout(() => {
            this.resetConfirmTimer = null;
            this.resetArmed = false;
            if (this.currentState && this.currentState.characterMenuOpen && this.charMenuTab === 'options') {
              this.update(this.currentState);
            }
          }, 4000);
          this.update(state);
          return;
        }
        this.disarmResetConfirm();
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
    const logDagCheck = validateDag(LOGISTICS_DAG_NODES);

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
          <span>Árboles DAG · Kahn</span>
          <strong>Web ${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length} · Log. ${state.unlockedLogisticsNodes.length}/${LOGISTICS_DAG_NODES.length}</strong>
        </div>
        <div class="graph-bar-track"><div class="graph-bar-fill violet" style="width:${Math.round(((state.unlockedWebNodes.length + state.unlockedLogisticsNodes.length) / (WEB_DAG_NODES.length + LOGISTICS_DAG_NODES.length)) * 100)}%"></div></div>
        <div class="graph-stat-meta">Orden topológico: ${dagCheck.isDag && logDagCheck.isDag ? 'Acíclicos válidos' : 'Error'} · Web ${dagCheck.topoOrder.length} + Log. ${logDagCheck.topoOrder.length} nodos</div>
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

  private renderProgressionModal(state: GameState, mode: 'web' | 'logistics'): void {
    this.pcDialog.innerHTML = '';

    const isWeb = mode === 'web';
    const nodes: DagTreeNodeView[] = isWeb ? WEB_DAG_NODES : LOGISTICS_DAG_NODES;
    const branchOrder: string[] = isWeb ? WEB_BRANCH_ORDER : LOGISTICS_BRANCH_ORDER;
    const branchMeta: Record<string, DagBranchMetaView> = isWeb
      ? WEB_BRANCH_META
      : LOGISTICS_BRANCH_META;
    const unlockedIds = isWeb ? state.unlockedWebNodes : state.unlockedLogisticsNodes;
    const unlockedSet = new Set(unlockedIds);
    const canUnlock = (nodeId: string): DagUnlockCheck =>
      isWeb
        ? canUnlockWebNode(state.unlockedWebNodes, nodeId, state.budget)
        : canUnlockLogisticsNode(
            state.unlockedLogisticsNodes,
            nodeId,
            state.budget,
            state.milestoneIndex,
          );
    const unlockNode = (nodeId: string): void => {
      if (isWeb) {
        unlockWebUpgrade(state, nodeId);
      } else {
        unlockLogisticsUpgrade(state, nodeId);
      }
      this.update(state);
      this.callbacks.onStateChanged();
    };
    const getImagePath = (nodeId: string): string =>
      isWeb ? getWebNodeImagePath(nodeId) : getLogisticsNodeImagePath(nodeId);
    const getEffectsTags = (nodeId: string): string[] => {
      if (isWeb) {
        const found = WEB_DAG_NODES.find((n) => n.id === nodeId);
        return found ? formatWebEffects(found.effects) : [];
      }
      const found = LOGISTICS_DAG_NODES.find((n) => n.id === nodeId);
      return found ? formatLogisticsEffects(found.effects) : [];
    };

    let selectedId = isWeb ? this.selectedWebNodeId : this.selectedLogisticsNodeId;
    if (!nodes.some((n) => n.id === selectedId)) {
      const firstAvail = nodes.find((n) => !unlockedSet.has(n.id) && canUnlock(n.id).ok);
      selectedId = firstAvail?.id ?? nodes[0].id;
      if (isWeb) this.selectedWebNodeId = selectedId;
      else this.selectedLogisticsNodeId = selectedId;
    }

    // 1. Top Terminal Header con selector de pestaña Web / Logística
    const header = document.createElement('div');
    header.className = 'hacker-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hacker-title-wrap';
    titleWrap.innerHTML = isWeb
      ? `
        <span class="hacker-prompt">&gt;_ CARLITOS_OS // MYSHROOMS.DAG</span>
        <span class="hacker-subtitle">Árbol Web (Dark Web, Cripto y OpSec) · Doble clic para desbloquear</span>
      `
      : `
        <span class="hacker-prompt">&gt;_ LOGÍSTICA_OS // RUTAS_RED.DAG</span>
        <span class="hacker-subtitle">Logística y Proveedores · Doble clic para desbloquear</span>
      `;

    const headerActions = document.createElement('div');
    headerActions.className = 'hacker-header-actions';

    const webTabBtn = document.createElement('button');
    webTabBtn.type = 'button';
    webTabBtn.className = `hacker-btn${isWeb ? ' hacker-btn-neon active' : ''}`;
    webTabBtn.textContent = `Web (${state.unlockedWebNodes.length}/${WEB_DAG_NODES.length})`;
    webTabBtn.onclick = () => {
      webTabBtn.blur();
      if (!isWeb) this.openCarlitosModal(state);
    };

    const logTabBtn = document.createElement('button');
    logTabBtn.type = 'button';
    logTabBtn.className = `hacker-btn${!isWeb ? ' hacker-btn-neon active' : ''}`;
    logTabBtn.textContent = `Logística (${state.unlockedLogisticsNodes.length}/${LOGISTICS_DAG_NODES.length})`;
    logTabBtn.onclick = () => {
      logTabBtn.blur();
      if (isWeb) this.openLogisticsTree(state);
    };

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hacker-btn';
    closeBtn.textContent = 'Cerrar [Esc]';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeCarlitosPc(state);
    };

    headerActions.append(webTabBtn, logTabBtn, closeBtn);
    header.append(titleWrap, headerActions);
    this.pcDialog.appendChild(header);

    // 2. Carlitos "brothers" Upload Bar (solo en Árbol Web de Carlitos)
    if (isWeb && (state.town.rawMushrooms > 0 || state.town.registeredOrders > 0)) {
      const orderBar = document.createElement('div');
      orderBar.className = 'hacker-order-bar';

      const orderInfo = document.createElement('div');
      orderInfo.className = 'hacker-order-info';
      if (state.town.rawMushrooms > 0) {
        orderInfo.innerHTML = `<strong>Lote pendiente, brothers:</strong> ${state.town.rawMushrooms} hongos (${state.town.rawQuality}% cal.) listos para subir a la red.`;
      } else {
        orderInfo.innerHTML = `<strong>Todo subido, brothers.</strong> ${state.town.registeredOrders} paquetes esperando despacho en los buzones.`;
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

    const showLeafTooltip = (node: DagTreeNodeView, anchorEl: HTMLElement): void => {
      const meta = branchMeta[node.branch];
      const isUnlocked = unlockedSet.has(node.id);
      const check = canUnlock(node.id);

      const prereqText =
        node.prerequisites.length === 0
          ? node.id === 'prov_pollito'
            ? '✓ Descubrimiento NPC (Carlitos)'
            : '✓ Nodo raíz de columna'
          : node.prerequisites
              .map((pid) => {
                const pNode = nodes.find((n) => n.id === pid);
                return `${unlockedSet.has(pid) ? '✓' : '🔒'} ${pNode?.label ?? pid}`;
              })
              .join(' · ');

      const effectPills = getEffectsTags(node.id)
        .map(
          (tag) =>
            `<span class="hacker-effect-pill" style="border-color:${meta.accentColor};color:${meta.accentColor}">${tag}</span>`,
        )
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

    // 3. Una columna vertical por rama
    const columnsGrid = document.createElement('div');
    columnsGrid.className = 'hacker-columns-grid';
    columnsGrid.style.gridTemplateColumns = `repeat(${branchOrder.length}, minmax(264px, 1fr))`;

    for (const branchId of branchOrder) {
      const meta = branchMeta[branchId];
      const branchNodes = nodes.filter((n) => n.branch === branchId);
      const colCard = document.createElement('div');
      colCard.className = 'hacker-col';
      colCard.style.setProperty('--branch-accent', meta.accentColor);

      const colHeader = document.createElement('div');
      colHeader.className = 'hacker-col-header';
      colHeader.textContent = meta.name;
      colCard.appendChild(colHeader);

      const treeStage = document.createElement('div');
      treeStage.className = 'hacker-col-tree';
      const maxRow = Math.max(...branchNodes.map((n) => n.rowSlot));
      const stageH = maxRow === 3 ? ROW_Y[3] + 44 : STAGE_H;
      treeStage.style.height = `${stageH}px`;

      const svg = this.buildColumnTreeSvg(branchNodes, unlockedSet, meta.accentColor, stageH);
      treeStage.appendChild(svg);

      for (const node of branchNodes) {
        const pos = getNodeStagePos(node);
        const isRoot = node.colSlot === 'root';
        const isUnlocked = unlockedSet.has(node.id);
        const prereqsMet = node.prerequisites.every((p) => unlockedSet.has(p));
        const check = canUnlock(node.id);
        const isSelected = selectedId === node.id;
        const hasCrossPrereq = node.prerequisites.some((pid) => {
          const pNode = nodes.find((n) => n.id === pid);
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

        const img = document.createElement('img');
        img.className = 'hacker-node-img';
        img.src = getImagePath(node.id);
        img.alt = node.label;
        img.addEventListener('error', () => {
          img.remove();
          const codeSpan = document.createElement('span');
          codeSpan.className = 'hacker-node-code';
          codeSpan.textContent = node.iconCode;
          nodeBtn.insertBefore(codeSpan, nodeBtn.firstChild);
        });

        const statusSpan = document.createElement('span');
        statusSpan.className = 'hacker-node-status';
        statusSpan.textContent = isUnlocked ? '✓' : prereqsMet ? `$${node.cost}` : '🔒';

        nodeBtn.append(img, statusSpan);

        if (hasCrossPrereq) {
          const crossBadge = document.createElement('span');
          crossBadge.className = 'hacker-cross-badge';
          crossBadge.title = 'Requiere mejora de otra columna';
          crossBadge.textContent = '↗';
          nodeBtn.appendChild(crossBadge);
        }

        nodeBtn.onmouseenter = () => showLeafTooltip(node, nodeBtn);
        nodeBtn.onmouseleave = () => {
          tooltip.hidden = true;
        };

        nodeBtn.onclick = () => {
          nodeBtn.blur();
          if (isWeb) this.selectedWebNodeId = node.id;
          else this.selectedLogisticsNodeId = node.id;
          this.update(state);
        };

        nodeBtn.ondblclick = () => {
          if (!isUnlocked && check.ok) {
            unlockNode(node.id);
          }
        };

        treeStage.appendChild(nodeBtn);
      }

      colCard.appendChild(treeStage);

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

    // Drawer compacto de Reseñas (solo en Árbol Web si se activa [Reseñas (N)])
    if (isWeb && this.showReviewsPanel) {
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
    const selectedNode = nodes.find((n) => n.id === selectedId) ?? nodes[0];
    this.pcDialog.appendChild(
      this.createHackerTerminalBar(
        state,
        mode,
        selectedNode,
        unlockedSet,
        nodes.length,
        canUnlock(selectedNode.id),
        () => unlockNode(selectedNode.id),
      ),
    );
  }

  private buildColumnTreeSvg(
    branchNodes: DagTreeNodeView[],
    unlockedSet: ReadonlySet<string>,
    accentColor: string,
    stageH: number,
  ): SVGSVGElement {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'hacker-tree-svg');
    svg.setAttribute('viewBox', `0 0 ${STAGE_W} ${stageH}`);
    svg.setAttribute('width', String(STAGE_W));
    svg.setAttribute('height', String(stageH));

    const branchMap = new Map(branchNodes.map((n) => [n.id, n]));

    for (const node of branchNodes) {
      const toPos = getNodeStagePos(node);
      for (const prereqId of node.prerequisites) {
        const prereqNode = branchMap.get(prereqId);
        if (!prereqNode) continue;
        const fromPos = getNodeStagePos(prereqNode);
        const fromActive = unlockedSet.has(prereqNode.id);
        const toActive = unlockedSet.has(node.id);

        const line = document.createElementNS(NS, 'line');
        line.setAttribute('x1', String(fromPos.x));
        line.setAttribute('y1', String(fromPos.y));
        line.setAttribute('x2', String(toPos.x));
        line.setAttribute('y2', String(toPos.y));
        line.setAttribute('stroke', fromActive ? accentColor : '#1E293B');
        line.setAttribute('stroke-width', fromActive && toActive ? '3' : '2');
        if (fromActive && !toActive) {
          line.setAttribute('stroke-opacity', '0.55');
        }
        svg.appendChild(line);
      }
    }

    return svg;
  }

  private createHackerTerminalBar(
    state: GameState,
    mode: 'web' | 'logistics',
    node: DagTreeNodeView,
    unlockedSet: ReadonlySet<string>,
    totalNodes: number,
    check: DagUnlockCheck,
    onUnlock: () => void,
  ): HTMLElement {
    const isWeb = mode === 'web';
    const isUnlocked = unlockedSet.has(node.id);
    let bonusesText = '';
    if (isWeb) {
      const effects = computeWebEffects(state.unlockedWebNodes);
      bonusesText = `+$${effects.priceBonus.toFixed(1)} precio · -${Math.round(effects.shippingDiscountPct * 100)}% envío · +${effects.qualityRetentionBonus}% cal.`;
    } else {
      const effects = computeLogisticsEffects(state.unlockedLogisticsNodes);
      const infraUnlocked = [
        effects.unlockRoad ? 'Carretera' : null,
        effects.unlockBridge ? 'Puente' : null,
        effects.unlockDrone ? 'Dron' : null,
      ]
        .filter(Boolean)
        .join('/');
      bonusesText = `-${Math.round(effects.shippingDiscountPct * 100)}% envío · -${Math.round(effects.biomeWearReductionPct * 100)}% desgaste · +${effects.flowCapacityBonus} cap.${infraUnlocked ? ` · ${infraUnlocked}` : ''}`;
    }

    const unlockedCount = isWeb
      ? state.unlockedWebNodes.length
      : state.unlockedLogisticsNodes.length;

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
        <strong class="hacker-stat-value nodes">${unlockedCount}/${totalNodes}</strong>
      </div>
      <div class="hacker-stat-box bonuses">
        <span class="hacker-stat-label">BONOS ACTIVOS</span>
        <strong class="hacker-stat-bonuses">${bonusesText}</strong>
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
        onUnlock();
      }
    };

    actions.appendChild(unlockBtn);

    if (isWeb) {
      const reviewsBtn = document.createElement('button');
      reviewsBtn.type = 'button';
      reviewsBtn.className = `hacker-btn${this.showReviewsPanel ? ' active' : ''}`;
      reviewsBtn.textContent = `[Reseñas (${state.reviews.length})]`;
      reviewsBtn.onclick = () => {
        reviewsBtn.blur();
        this.showReviewsPanel = !this.showReviewsPanel;
        this.update(state);
      };
      actions.appendChild(reviewsBtn);
    }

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

  private updateIntroOverlay(state: GameState): void {
    this.introBackdrop.classList.toggle('visible', state.introOpen);
    if (!state.introOpen) {
      this.introSlideIndex = 0;
      this.lastIntroSig = 'closed';
      return;
    }

    const clampedIdx = Math.max(0, Math.min(INTRO_SLIDES.length - 1, this.introSlideIndex));
    this.introSlideIndex = clampedIdx;
    const sig = `open|${clampedIdx}`;
    if (sig === this.lastIntroSig) return;
    this.lastIntroSig = sig;
    this.renderIntroCutscene(state, INTRO_SLIDES[clampedIdx], clampedIdx);
  }

  private renderIntroCutscene(state: GameState, slide: IntroSlide, index: number): void {
    this.introDialog.innerHTML = '';
    this.introDialog.style.setProperty('--intro-accent', slide.accent);

    const topBar = document.createElement('div');
    topBar.className = 'intro-topbar';
    topBar.innerHTML = `
      <span class="intro-code">${slide.code}</span>
      <span class="intro-counter">${String(index + 1).padStart(2, '0')} / ${String(INTRO_SLIDES.length).padStart(2, '0')}</span>
    `;

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn intro-skip-btn';
    skipBtn.textContent = 'Saltar [Esc]';
    skipBtn.onclick = () => {
      skipBtn.blur();
      this.skipIntro(state);
    };
    topBar.appendChild(skipBtn);

    const stage = document.createElement('div');
    stage.className = 'intro-stage';

    const artCanvas = document.createElement('canvas');
    artCanvas.width = 320;
    artCanvas.height = 140;
    artCanvas.className = 'intro-art-canvas';
    const actx = artCanvas.getContext('2d');
    if (actx) {
      actx.imageSmoothingEnabled = false;
      slide.drawArt(actx, artCanvas.width, artCanvas.height, this.sprites);
    }

    const stamp = document.createElement('div');
    stamp.className = 'intro-stamp';
    stamp.textContent = slide.stamp;

    stage.append(artCanvas, stamp);

    const caption = document.createElement('div');
    caption.className = 'intro-caption';
    caption.innerHTML = `
      <h2 class="intro-title">${slide.title}</h2>
      <p class="intro-body">${slide.body}</p>
    `;

    const footer = document.createElement('div');
    footer.className = 'intro-footer';

    const dots = document.createElement('div');
    dots.className = 'intro-dots';
    for (let i = 0; i < INTRO_SLIDES.length; i++) {
      const dot = document.createElement('span');
      dot.className = `intro-dot${i === index ? ' active' : i < index ? ' seen' : ''}`;
      dots.appendChild(dot);
    }

    const hint = document.createElement('span');
    hint.className = 'intro-hint';
    hint.textContent = '[Espacio] / [Enter] avanzar · [Esc] saltar';

    const isLast = index >= INTRO_SLIDES.length - 1;
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn intro-next-btn';
    nextBtn.textContent = isLast ? '¡Empezar! [Enter]' : 'Siguiente →';
    nextBtn.onclick = () => {
      nextBtn.blur();
      this.advanceIntro(state);
    };

    footer.append(dots, hint, nextBtn);
    this.introDialog.append(topBar, stage, caption, footer);
  }
}
