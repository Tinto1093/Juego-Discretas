import type { TitleAudioController } from '../audio/titleAudio';
import type { GameState } from '../simulation/state';

export type TitleSubpanelKind = 'none' | 'options' | 'controls' | 'credits';

export interface TitleMenuCallbacks {
  hasSavedGame: () => boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onReplayIntro: () => void;
  onToggleSpeed: () => void;
  onToggleTypewriter: () => void;
}

export class TitleMenuController {
  private readonly root: HTMLDivElement;
  private readonly subpanelEl: HTMLElement;
  private readonly primaryBtn: HTMLButtonElement;
  private readonly secondaryNewBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly btnMap = new Map<TitleSubpanelKind, HTMLButtonElement>();
  private subpanel: TitleSubpanelKind = 'none';
  private confirmNewGameArmed = false;
  private confirmTimer: number | null = null;
  private lastSig = '';
  private currentState: GameState | null = null;

  constructor(
    parent: HTMLElement,
    private readonly audio: TitleAudioController,
    private readonly callbacks: TitleMenuCallbacks,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'title-menu-overlay notranslate';
    this.root.setAttribute('translate', 'no');
    this.root.addEventListener('pointerdown', () => {
      if (!this.audio.isMuted()) this.audio.start();
    });

    const sidebar = document.createElement('aside');
    sidebar.className = 'title-sidebar';

    // Logo principal estilo título fantástico/cyber (como Arcane Blast)
    const logoWrap = document.createElement('div');
    logoWrap.className = 'title-logo';
    logoWrap.innerHTML = `
      <span class="title-logo-kicker">HOW TO SELL</span>
      <h1 class="title-logo-main">MUSHROOMS<br/>ONLINE</h1>
      <span class="title-logo-ornament" aria-hidden="true">◆ ── ✦ ── ◆</span>
      <span class="title-logo-sub">Edición Colombia</span>
    `;

    // Acciones principales apiladas
    const nav = document.createElement('nav');
    nav.className = 'title-nav';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'title-btn title-btn-primary';
    this.primaryBtn.onclick = () => {
      this.primaryBtn.blur();
      if (this.callbacks.hasSavedGame()) {
        this.clearNewConfirm();
        this.subpanel = 'none';
        this.callbacks.onContinue();
      } else {
        this.subpanel = 'none';
        this.callbacks.onNewGame();
      }
    };
    nav.appendChild(this.primaryBtn);

    this.secondaryNewBtn = document.createElement('button');
    this.secondaryNewBtn.type = 'button';
    this.secondaryNewBtn.className = 'title-btn';
    this.setDecoratedLabel(this.secondaryNewBtn, 'NUEVA PARTIDA');
    this.secondaryNewBtn.onclick = () => {
      this.secondaryNewBtn.blur();
      if (!this.confirmNewGameArmed) {
        this.confirmNewGameArmed = true;
        this.secondaryNewBtn.classList.add('title-btn-warn');
        this.setDecoratedLabel(this.secondaryNewBtn, '¿BORRAR PROGRESO?');
        this.confirmTimer = window.setTimeout(() => this.clearNewConfirm(), 4000);
        return;
      }
      this.clearNewConfirm();
      this.subpanel = 'none';
      this.callbacks.onNewGame();
    };
    nav.appendChild(this.secondaryNewBtn);

    const optionsBtn = this.makeSubpanelButton('OPCIONES', 'options');
    const controlsBtn = this.makeSubpanelButton('CONTROLES', 'controls');
    const creditsBtn = this.makeSubpanelButton('CRÉDITOS', 'credits');
    nav.append(optionsBtn, controlsBtn, creditsBtn);

    const introBtn = document.createElement('button');
    introBtn.type = 'button';
    introBtn.className = 'title-btn';
    this.setDecoratedLabel(introBtn, 'VER INTRO');
    introBtn.onclick = () => {
      introBtn.blur();
      this.clearNewConfirm();
      this.subpanel = 'none';
      this.callbacks.onReplayIntro();
    };
    nav.appendChild(introBtn);

    // Footer compacto (música, GitHub, versión)
    const footer = document.createElement('footer');
    footer.className = 'title-footer';

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.className = 'title-footer-icon';
    this.muteBtn.title = 'Activar o silenciar música del menú';
    this.muteBtn.onclick = () => {
      this.muteBtn.blur();
      this.audio.toggleMute();
      this.refreshMuteButton();
      if (this.currentState && this.subpanel === 'options') {
        this.renderSubpanel(this.currentState);
      }
    };
    this.refreshMuteButton();

    const ghLink = document.createElement('a');
    ghLink.className = 'title-footer-badge';
    ghLink.href = 'https://github.com/Tinto1093/Juego-Discretas';
    ghLink.target = '_blank';
    ghLink.rel = 'noreferrer';
    ghLink.textContent = '★ JUEGO-DISCRETAS';

    const verTag = document.createElement('span');
    verTag.className = 'title-footer-ver';
    verTag.textContent = 'v0.4';

    footer.append(this.muteBtn, ghLink, verTag);

    sidebar.append(logoWrap, nav, footer);

    // Subpanel lateral flotante para Opciones / Controles / Créditos
    this.subpanelEl = document.createElement('section');
    this.subpanelEl.className = 'title-subpanel';

    this.root.append(sidebar, this.subpanelEl);
    parent.appendChild(this.root);
  }

  private setDecoratedLabel(btn: HTMLButtonElement, label: string): void {
    btn.innerHTML = `<span class="title-btn-orn" aria-hidden="true">─·</span><span class="title-btn-text">${label}</span><span class="title-btn-orn" aria-hidden="true">·─</span>`;
  }

  private makeSubpanelButton(label: string, kind: TitleSubpanelKind): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'title-btn';
    this.setDecoratedLabel(btn, label);
    btn.onclick = () => {
      btn.blur();
      this.clearNewConfirm();
      this.subpanel = this.subpanel === kind ? 'none' : kind;
      if (this.currentState) {
        this.lastSig = '';
        this.update(this.currentState);
      }
    };
    this.btnMap.set(kind, btn);
    return btn;
  }

  private clearNewConfirm(): void {
    if (this.confirmTimer !== null) {
      window.clearTimeout(this.confirmTimer);
      this.confirmTimer = null;
    }
    this.confirmNewGameArmed = false;
    this.secondaryNewBtn.classList.remove('title-btn-warn');
    this.setDecoratedLabel(this.secondaryNewBtn, 'NUEVA PARTIDA');
  }

  private refreshMuteButton(): void {
    const muted = this.audio.isMuted();
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-label', muted ? 'Activar música' : 'Silenciar música');
  }

  closeSubpanel(state: GameState): boolean {
    if (this.subpanel === 'none') return false;
    this.subpanel = 'none';
    this.lastSig = '';
    this.update(state);
    return true;
  }

  update(state: GameState): void {
    this.currentState = state;
    const isOpen = state.titleMenuOpen;
    this.root.classList.toggle('visible', isOpen);
    document.body.classList.toggle('title-screen-active', isOpen);

    if (!isOpen) {
      this.subpanel = 'none';
      this.clearNewConfirm();
      this.lastSig = 'closed';
      return;
    }

    const hasSave = this.callbacks.hasSavedGame();
    const sig = [
      hasSave ? 1 : 0,
      this.subpanel,
      state.speedMultiplier,
      state.settings.typewriterEnabled ? 1 : 0,
      this.audio.isMuted() ? 1 : 0,
      this.confirmNewGameArmed ? 1 : 0,
    ].join('|');

    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.setDecoratedLabel(this.primaryBtn, hasSave ? 'CONTINUAR' : 'NUEVA PARTIDA');
    this.secondaryNewBtn.style.display = hasSave ? 'flex' : 'none';
    if (!this.confirmNewGameArmed) {
      this.setDecoratedLabel(this.secondaryNewBtn, 'NUEVA PARTIDA');
    }
    this.refreshMuteButton();

    for (const [kind, btn] of this.btnMap) {
      btn.classList.toggle('active', this.subpanel === kind);
    }

    this.renderSubpanel(state);
  }

  private renderSubpanel(state: GameState): void {
    if (this.subpanel === 'none') {
      this.subpanelEl.classList.remove('visible');
      this.subpanelEl.innerHTML = '';
      return;
    }

    this.subpanelEl.classList.add('visible');
    this.subpanelEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'title-subpanel-head';
    const titleEl = document.createElement('h2');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'title-subpanel-close';
    closeBtn.textContent = '×';
    closeBtn.onclick = () => {
      closeBtn.blur();
      this.closeSubpanel(state);
    };

    const body = document.createElement('div');
    body.className = 'title-subpanel-body';

    if (this.subpanel === 'options') {
      titleEl.textContent = 'OPCIONES';
      body.append(
        this.makeOptionRow(
          'Música del menú',
          this.audio.isMuted() ? 'Silenciada' : 'Activa',
          () => {
            this.audio.toggleMute();
            this.refreshMuteButton();
            this.lastSig = '';
            this.update(state);
          },
        ),
        this.makeOptionRow(
          'Velocidad de simulación',
          `${state.speedMultiplier}x`,
          () => {
            this.callbacks.onToggleSpeed();
            this.lastSig = '';
            this.update(state);
          },
        ),
        this.makeOptionRow(
          'Texto máquina de escribir',
          state.settings.typewriterEnabled ? 'Activado' : 'Desactivado',
          () => {
            this.callbacks.onToggleTypewriter();
            this.lastSig = '';
            this.update(state);
          },
        ),
      );
    } else if (this.subpanel === 'controls') {
      titleEl.textContent = 'CONTROLES';
      const rows: Array<[string, string]> = [
        ['WASD / Flechas', 'Moverse en pueblo e interiores'],
        ['E', 'Interactuar / hablar / entrar'],
        ['M / Tab', 'Alternar Pueblo y Mapa de Red'],
        ['F', 'Menú de personaje e inventario'],
        ['L', 'Árbol de Progresión (Web y Logística)'],
        ['G', 'Panel matemático de Grafos'],
        ['1–4 / 0, S', 'Herramientas en Mapa de Red'],
        ['Space + arrastrar', 'Mover cámara en Mapa de Red'],
        ['Alt (mantener)', 'Ver δ(s,t), flujo y corte mínimo'],
        ['P / Esc', 'Pausar o cerrar modales'],
      ];
      for (const [key, desc] of rows) {
        const row = document.createElement('div');
        row.className = 'title-control-row';
        row.innerHTML = `<kbd>${key}</kbd><span>${desc}</span>`;
        body.appendChild(row);
      }
    } else if (this.subpanel === 'credits') {
      titleEl.textContent = 'CRÉDITOS';
      body.innerHTML = `
        <p class="title-credit-lead">Proyecto educativo de <strong>Matemáticas Discretas</strong> — Universidad Nacional de Colombia.</p>
        <div class="title-credit-block">
          <strong>Algoritmos del núcleo</strong>
          <span>Dijkstra · Edmonds-Karp · Kruskal MST · DAG (Kahn)</span>
        </div>
        <div class="title-credit-block">
          <strong>Tecnología</strong>
          <span>TypeScript · Vite · HTML5 Canvas 2D · Web Audio API (0 dependencias en runtime)</span>
        </div>
        <div class="title-credit-block">
          <strong>Inspiraciones</strong>
          <span>How to Sell Drugs Online (Fast) · Mini Metro · Factorio · Xenoblade Chronicles · Kingdom Hearts</span>
        </div>
      `;
    }

    head.append(titleEl, closeBtn);
    this.subpanelEl.append(head, body);
  }

  private makeOptionRow(label: string, value: string, onClick: () => void): HTMLElement {
    const row = document.createElement('div');
    row.className = 'title-option-row';
    const span = document.createElement('span');
    span.textContent = label;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'title-option-btn';
    btn.textContent = value;
    btn.onclick = () => {
      btn.blur();
      onClick();
    };
    row.append(span, btn);
    return row;
  }
}
