# AGENTS.md — Memoria Compartida del Proyecto

> Archivo de memoria persistente para cualquier asistente de IA del equipo en **`Juego-Discretas`** (*How to Sell Mushrooms Online · Edición Colombia Web*). Léelo antes de proponer cambios o editar código. Para el plan maestro detallado de fases futuras, consulta [docs/PLAN_MAESTRO_CONTEXTO_IA.md](docs/PLAN_MAESTRO_CONTEXTO_IA.md) y el modelo matemático en [docs/modelo.md](docs/modelo.md).

---

## 1. Reglas Obligatorias y Stack
- **Repositorio oficial:** `https://github.com/Tinto1093/Juego-Discretas.git` (rama `main`, despliegue estático en GitHub Pages vía `.github/`).
- **Idioma:** responder siempre en **español**, de forma clara y concisa.
- **Stack estricto (0 dependencias en runtime):** TypeScript + Vite + HTML5 Canvas 2D + Vitest. **Prohibido** añadir librerías en `dependencies` (nada de React, Phaser, Three.js, Tailwind, etc.).
- **Principio de gameplay (KISS):** *el jugador hace TODO; la matemática simula y evalúa (nunca juega por el jugador).* El jugador camina, recolecta, coloca nodos, traza aristas y gestiona su red; los algoritmos de grafos calculan rutas, flujo máximo, corte mínimo, MST y DAG.
- **Workflow activo:** `.agents/rules/workflow.md` (modo `ponytail` `full`: cambio mínimo completo, sin sobre-ingeniería, comentar límites conocidos como `shortcut: <límite>, <cuándo escalar>`).
- **Sincronización Git:** ejecutar siempre `git fetch origin` antes de editar o hacer `push` para revisar si otros compañeros subieron cambios (`git log HEAD..origin/main`).

### Invariantes Técnicos que NO se Pueden Romper
1. `src/core/graph/` es **100% puro** (cero imports de `DOM`, `window`, `document`, `Canvas` o UI).
2. No romper las APIs públicas de `Graph`, `runDijkstra`, `runKruskalMST`, `runEdmondsKarp`, `validateDag`, `canUnlockDagNode` ni `aggregateDagEffects`.
3. En `src/ui/styles.css`, conservar bordes rectos (`border-radius: 0`) y **NO** poner `text-transform: uppercase` en `.kpi-label` (para no distorsionar notación como `δ(s,t)` o `|f*|`).
4. En `src/main.ts`, conservar `e.preventDefault()` al pulsar `Alt` y `Tab`, y limpiar teclas de movimiento / `altHeld` en `window.blur`.
5. Al terminar cambios, `npm test` y `npm run build` deben pasar sin errores.

---

## 2. Qué Hemos Construido Hasta Ahora (Estado Actual en `main`)

### 2.1 Núcleo de Matemáticas Discretas (`src/core/graph/`)
- `types.ts` y `Graph.ts`: grafo dirigido ponderado con soporte de aristas paralelas identificadas por `EdgeId`. Pesos de terreno: `road: 0.5`, `meadow: 1`, `forest: 2`, `swamp: 4`, `mountain: 6`.
- `dijkstra.ts`: camino mínimo $\delta(s,t)$ desde fuentes a mercados con reconstrucción exacta por `EdgeId`; impacta el costo de envío.
- `edmondsKarp.ts`: flujo máximo $|f^*|$ con arcos residuales emparejados (`idx` y `idx ^ 1`) + partición de Corte Mínimo $(S^*, T^*)$ y aristas de corte. Limita unidades entregadas por ciclo.
- `kruskal.ts`: MST no dirigido con Union-Find para calcular `Eficiencia MST %`.
- `dag.ts`: ordenamiento topológico de Kahn, detección de ciclos, validación de prerrequisitos y agregación de bonos del árbol web.

### 2.2 Simulación y Mecánicas de Juego (`src/simulation/`)
- `constants.ts` y `map.ts`: mapa fijo `24×15` del Valle (Hito 1, demanda `20`) y cálculo de costos/pesos de aristas.
- `state.ts` y `engine.ts`: estado global (`viewMode: 'town' | 'network' | 'interior'`), validación de colocación (`source -> dryer -> packer -> market`), calidad del flujo (`0..100%`), reputación (`1.0★..5.0★`), reseñas/quejas y ciclos de simulación.
- `town.ts`: pueblo caminable `26×20` con `WASD`/Flechas, colisión AABB y sistema de **4 buzones** (`mb_norte`, `mb_plaza`, `mb_este`, `mb_sur`) con mecánica de **sospecha/calor**: usar siempre el mismo buzón lo calienta hasta bloquearlo o provocar decomiso al `100%`; rotar buzones enfría los demás.
- **Interacciones `[E]`:** se puede pulsar `E` frente a NPCs, edificios, buzones y objetos decorativos del pueblo/interiores; los objetos sin acción especial muestran una descripción breve contextual (sin cuadro verde de resaltado sobre tiles).
- **Personajes y tono:** parodia de *How to Sell Drugs Online (Fast)* (*Hongos Gourmet*). **Carlitos** (rasgos peruanos, pijama de My Little Pony morada) usa siempre la muletilla `"brothers"` en sus saludos y diálogos; **Pollito** (granja al suroeste, calidad base `30%`); **Oficial Vargas** (estación de vigilancia).
- `missions.ts`: guía paso a paso de 6 etapas (`talk_carlitos` → `visit_pollito` → `register_carlitos` → `dispatch_mailbox` → `connect_network` → `grow_empire` / `restaurant_ready`), mostrada bajo el minimapa.
- `webTree.ts`: **Árbol de Progresión Hacker (DAG de 19 nodos en 4 ramas)** en la PC de Carlitos:
  1. `dark_clearnet` (*Dark Web → Clearnet*)
  2. `cripto_lavado` (*Lavado y Fachadas*)
  3. `opsec_anon` (*OpSec y Anonimato*)
  4. `logistica_red` (*Logística y Grafos*)
- `characterMood.ts` y `src/render/characterPortrait.ts`: menú de personaje **`[F]`** con retrato pixel-art dinámico que refleja el estado (`Normal`, `Más cansado`, `Más rico`, `Más pobre`, `Más triste`, `Más feliz`) e incluye **adaptación hedónica** estilo *HTSDOF*: el jugador empieza `normal`, siente un subidón `happy` temporal (`RUSH_DURATION_CYCLES = 4`) al superar hitos de dinero (`+250`) o fama (`+0.6★`), y luego vuelve a su estado base hasta lograr un nuevo pico.
- `interiors.ts` y `debug.ts`: salas `10×7` caminables para edificios del pueblo y nodos de la red (mejoras de calidad y capacidad hasta nivel `3`).

### 2.3 Renderizado e Interfaz (`src/render/` y `src/ui/`)
- **HUD minimalista (`src/ui/hud.ts`, `src/ui/styles.css`):** arriba a la izquierda muestra **Dinero, Reputación, Sospecha**, el **minimapa clickeable** con indicador **`[M]`** para abrir la vista de red y las **misiones** justo debajo; botón de **Pausa**; cero métricas de matemáticas discretas ni ruido de "Meta/Calidad" en el HUD principal.
- **Menús y teclas clave:**
  - `WASD` / Flechas: moverse en Pueblo o Interiores.
  - `E`: interactuar / hablar / inspeccionar cualquier objeto.
  - `F`: abrir Menú del Personaje (retrato dinámico + estado emocional + controles + acceso al árbol hacker de progresión).
  - `M` o `Tab`: alternar entre **Pueblo** y **Vista Red Completa**.
  - `G`: abrir el modal dedicado **Grafos `[G]`** con métricas matemáticas (`|f*|`, `(S*, T*)`, `δ(s,t)`, `Eficiencia MST`, `DAG Kahn`).
  - `Alt` (mantener): activa `src/render/altOverlay.ts` sobre la red con rutas Dijkstra, corte mínimo y flujos `f/c`.
- `src/render/spriteRegistry.ts`: carga sprites `16×16` desde `public/sprites/<id>.png` con fallback a placeholders pixel-art dibujados por código.

---

## 3. Estructura de Archivos y Pruebas
- `src/core/graph/`: `types.ts`, `Graph.ts`, `dijkstra.ts`, `edmondsKarp.ts`, `kruskal.ts`, `dag.ts`, `index.ts`.
- `src/simulation/`: `constants.ts`, `map.ts`, `state.ts`, `engine.ts`, `town.ts`, `interiors.ts`, `missions.ts`, `webTree.ts`, `characterMood.ts`, `debug.ts`.
- `src/render/`: `camera.ts`, `geometry.ts`, `renderer.ts`, `altOverlay.ts`, `townRenderer.ts`, `interiorRenderer.ts`, `characterPortrait.ts`, `spriteRegistry.ts`.
- `src/ui/`: `hud.ts`, `modals.ts`, `styles.css`.
- `tests/` (**6 archivos, 51 tests pasando**):
  - `tests/graph/dijkstra.test.ts`, `edmondsKarp.test.ts`, `kruskal.test.ts`, `dag.test.ts`, `modelo.test.ts`
  - `tests/simulation/qualityAndTown.test.ts`

---

## 4. Comandos Diarios
```powershell
npm install
npm run dev      # Servidor local Vite (http://localhost:5173/)
npm test         # Suite Vitest (51 tests en 6 archivos)
npm run build    # tsc --noEmit + bundle Vite en dist/
```

## 5. Próximos Pasos Planificados (Roadmap Pendiente)
Ver detalle técnico completo en [docs/PLAN_MAESTRO_CONTEXTO_IA.md](docs/PLAN_MAESTRO_CONTEXTO_IA.md):
1. **Fase 2:** Lavado de Cripto (`hotCrypto` vs `budget` limpio, nodos fachada `laundry`) + Hito 2 Pantano (`D₂ = 50`, carreteras `road`, upgrade in-place y protagonismo de Kruskal MST).
2. **Fase 3:** Policía / Sanidad / DIAN acoplada al corte mínimo $(S^*, T^*)$ y $\delta(s,t)$ (`Heat`, retenes en aristas críticas, sellado de nodos).
3. **Fase 4:** Hitos 3 y 4 (Río/Puentes `D₃ = 110` y Cumbre/Drones `D₄ = 230`) + apertura y final del **Restaurante Gourmet**.
