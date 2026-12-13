# AGENTS.md — Memoria Compartida del Proyecto

> Archivo de memoria persistente para cualquier asistente de IA del equipo en **`Juego-Discretas`** (*How to Sell Mushrooms Online · Edición Colombia Web*). Léelo antes de proponer cambios o editar código. Para contexto histórico y detalle extendido del diseño, consulta [docs/PLAN_MAESTRO_CONTEXTO_IA.md](docs/PLAN_MAESTRO_CONTEXTO_IA.md) y el modelo matemático en [docs/modelo.md](docs/modelo.md).

---

## 1. Reglas Obligatorias y Stack
- **Repositorio oficial:** `https://github.com/Tinto1093/Juego-Discretas.git` (rama `main`, despliegue estático en GitHub Pages vía `.github/`).
- **Idioma:** responder siempre en **español**, de forma clara y concisa.
- **Stack estricto (0 dependencias en runtime):** TypeScript + Vite + HTML5 Canvas 2D + Vitest. **Prohibido** añadir librerías en `dependencies` (nada de React, Phaser, Three.js, Tailwind, etc.).
- **Principio de gameplay (KISS):** *el jugador hace TODO; la matemática simula y evalúa (nunca juega por el jugador).* El jugador camina, recolecta, coloca nodos, traza aristas y gestiona su red; los algoritmos de grafos calculan rutas, flujo máximo, corte mínimo, MST y DAG.
- **Workflow activo:** `.agents/rules/workflow.md` (modo `ponytail` `full`: cambio mínimo completo, sin sobre-ingeniería, comentar límites conocidos como `shortcut: <límite>, <cuándo escalar>`).
- **Sincronización Git:** ejecutar siempre `git fetch origin` antes de editar o hacer `push` para revisar si otros compañeros subieron cambios (`git log HEAD..origin/main`).
- **Auto-despliegue a la web:** al terminar cualquier cambio en el proyecto, ejecutar automáticamente `npm test`, `npm run build`, `git add`, `git commit` y `git push origin main` (previo `git fetch origin`) para que se publique en GitHub Pages (`https://tinto1093.github.io/Juego-Discretas/`).

### Invariantes Técnicos que NO se Pueden Romper
1. `src/core/graph/` es **100% puro** (cero imports de `DOM`, `window`, `document`, `Canvas` o UI).
2. No romper las APIs públicas de `Graph`, `runDijkstra`, `runKruskalMST`, `runEdmondsKarp`, `validateDag`, `canUnlockDagNode` ni `aggregateDagEffects`.
3. En `src/ui/styles.css`, conservar bordes rectos (`border-radius: 0 !important`) y **NO** poner `text-transform: uppercase` en `.kpi-label` (para no distorsionar notación como `δ(s,t)` o `|f*|`).
4. En `src/main.ts`, conservar `e.preventDefault()` al pulsar `Alt` y `Tab`, y limpiar teclas de movimiento / `altHeld` en `window.blur`.
5. En `index.html`, conservar `translate="no" class="notranslate"` y `<meta name="google" content="notranslate" />`.
6. Al terminar cambios, `npm test` y `npm run build` deben pasar sin errores.

---

## 2. Qué Hemos Construido Hasta Ahora (Fases 1–4 Implementadas en `main`)

### 2.1 Núcleo de Matemáticas Discretas (`src/core/graph/`)
- `types.ts` y `Graph.ts`: grafo dirigido ponderado con soporte de aristas paralelas identificadas por `EdgeId`. Pesos de terreno: `road: 0.5`, `meadow: 1`, `desert: 1.5`, `forest: 2`, `swamp: 4`, `mountain: 6`. Tipos de arista (`EdgeKind`): `'trail' | 'road' | 'bridge' | 'drone'`.
- `dijkstra.ts`: camino mínimo $\delta(s,t)$ desde fuentes a mercados con reconstrucción exacta por `EdgeId`; impacta el costo de envío.
- `edmondsKarp.ts`: flujo máximo $|f^*|$ con arcos residuales emparejados (`idx` y `idx ^ 1`) + partición de Corte Mínimo $(S^*, T^*)$ y aristas de corte. Limita unidades entregadas por ciclo.
- `kruskal.ts`: MST no dirigido con Union-Find para calcular `Eficiencia MST %`.
- `dag.ts`: ordenamiento topológico de Kahn, detección de ciclos, validación de prerrequisitos y agregación de bonos para ambos árboles de progresión (Web y Logística).

### 2.2 Simulación, Economía y Mecánicas de Juego (`src/simulation/`)
- `constants.ts` y `map.ts`: mapa fijo `60×38` con 4 hitos progresivos (`MILESTONES`: Valle `D₁=20`, Pantano `D₂=50`, Río `D₃=110`, Cumbre `D₄=230`).
- **Productores fijos por zona (`ZONE_PRODUCER_DEFS`):** 5 fincas fijas en biomas distintos (`caquita`/Bosque, `enigma`/Pradera, `picantes`/Desierto, `brillosos`/Pantano, `alpinos`/Montaña) desbloqueadas por hitos; `canPlaceNode` bloquea la colocación libre de `'source'`.
- `state.ts` y `engine.ts`: estado global (`viewMode: 'town' | 'network' | 'interior'`), cadena `source -> dryer -> packer -> market`, calidad (`0..100%`), reputación (`1.0★..5.0★`) y reseñas. Incluye:
  - Mejoras directas de nodos (`upgradeNodeDirect`) e interiores (`upgradeNodeInInterior`).
  - Mejoras de aristas (`upgradeEdge`: `trail -> road -> drone`, además de soporte `bridge`), reparación (`repairEdge`), desgaste por bioma (`getBiomeWearPerCycle` × `ROUTE_WEAR_SCALE = 1/3`, rutas 3 veces más durables; alerta bajo `30%` de durabilidad), cruces y peajes (`biomeCrossings`, `toll`, `tollsPaid` cobrados en rutas con flujo activo).
  - Auto-drenaje de `registeredOrders` en `advanceSimulation` (`AUTO_MARKET_BASE_DRAIN`) para evitar estancamiento del mercado manual.
  - Escritorio operativo en `Tu Casa` (`sellOrPackFromHouse` con acciones `pack_publish` y `direct_sale`), `houseHeat` (`registerHouseVisit`, decae `4`/ciclo) y sospecha por volumen de red + aristas de corte mínimo.
  - **Policía patrullante y escalable:** `officers[]` (`PoliceOfficerState`), `syncPoliceRoster` (escala de `1` a `4` oficiales de `POLICE_PATROL_ROUTES` según sospecha/hito) y `updateTownPolice` (`patrol`, `investigate`, `alert` con detección visual y subida de sospecha).
- `persistence.ts`: autoguardado/carga versionado en `localStorage` (`SAVE_STORAGE_KEY = 'htsm_save_v1'`, `SAVE_VERSION = 1`, `saveGameState`, `loadGameState`, `clearSavedGameState`), limpiado por `resetGameState`.
- `town.ts`: pueblo caminable `40×32` con **6 buzones** (`TOWN_MAILBOX_DEFS`) y mecánica de calor/rotación, 4 edificios funcionales (`Tu Casa`, `Casa de Carlitos`, `Estación de Vigilancia`, `Restaurante Gourmet`), edificios decorativos y **5 NPCs ambientales** (`TOWN_AMBIENT_NPCS`: Doña Marta, Memo, Don Fabio, Sofía, El Flaco).
- **Personajes y Granja de Polla Joven:** renombre global visible `"Pollito"` → `"Polla Joven"` (manteniendo IDs internos como `POLLITO_NODE_ID`, `pollito_farm`, `prov_pollito`). **Carlitos** (rasgos peruanos, pijama de My Little Pony morada, llama `"brothers"` al jugador, sin saludos tipo "habla brothers"); **Polla Joven** (granja al bosque oeste, calidad base `30%`); **Oficial Vargas** + patrullas adicionales.
- `interiors.ts`: salas `10×7` para edificios/nodos y el interior rural completo **`14×9` de `pollito_farm`** (`POLLITO_FARM_MAP` con establo, malla sombra, corral, pozo y salida).
- `missions.ts`: guía paso a paso de 7 pasos (`talk_carlitos` → `visit_pollito` → `register_carlitos` → `dispatch_mailbox` → `build_first_network` → `connect_network` → `grow_empire` / `restaurant_ready`).
- **Árboles DAG separados (PC de Carlitos y `[L]`):**
  - `webTree.ts`: **18 nodos en 3 ramas** (`dark_clearnet`, `cripto_lavado`, `opsec_anon`).
  - `logisticsTree.ts`: **19 nodos en 2 ramas** (`logistica`, `proveedores`; un solo menú [L]) — cada proveedor (`revealsProducerId`) descubre la finca de su zona y se habilita en el hito de esa zona; controla desbloqueo de `road`, `bridge`, `drone`, descuentos y resiliencia de biomas.
  - `computeCombinedProgressionEffects` combina ambos árboles.
- `characterMood.ts` y `src/render/characterPortrait.ts`: menú **`[F]`** con retrato pixel-art dinámico y adaptación hedónica (`RUSH_DURATION_CYCLES = 4`, `+250` dinero / `+0.6★` fama).

### 2.3 Renderizado e Interfaz (`src/render/`, `src/ui/` e `index.html`)
- **HUD (`src/ui/hud.ts`, `src/ui/styles.css`):** KPIs (`Dinero`, `Reputación`, `Sospecha`, `Jornada: Día N · HH:MM`), **minimapa clickeable `252×162`** con indicador `[M]`, panel de misiones, **panel de construcción vertical a la derecha (`.hud-build-panel`)**, tooltip de la casilla abajo al centro, campana de noticias 🔔 (desplegable) y periódico diario (`.newspaper`), botones de Pausa / `[F] Menú`.
- **Día y noche (`constants.ts`):** `CYCLES_PER_DAY = 240` (10 min reales por día), `getHourOfDay`, `isNightHour` (20:00–6:00), velo nocturno en `main.ts`; dormir en la cama de casa (`sleepUntilMorning`, solo de noche).
- **Modales y Cinemática (`src/ui/modals.ts`):**
  - Cinemática intro estilo *Enter the Gungeon* (`introOpen` / `introSeen`, `INTRO_SLIDES`, avance con `Space`/`Enter` y omitir con `Esc`).
  - Menú `[F]` con botones (Árbol de Progresión, **Inventario** en cuadritos, Panel de Grafos, Pausa). Controles y Opciones viven en el **menú de pausa** (`P`/`Esc`).
  - **Un solo menú de progresión** (`PROGRESION.DAG`, 5 columnas: 3 ramas Web + 2 de Logística/Proveedores), desde el PC de Carlitos o `[L]`; `[G]` abre el modal **Grafos**. Los iconos de todas las hojas están en `public/assets/web-tree/`.
  - Tutorial: `.tutorial-focus` oscurece todo menos el botón que toca pulsar (opciones de diálogo y herramientas).
- **Renderizado (`src/render/`):** silueta de granja en el mapa de red (`drawFarmSilhouette` en `renderer.ts`), renderizador rural para `pollito_farm` (`interiorRenderer.ts`), camión postal que entra por el puente, para en la Oficina de Correo y sale (`getMailTruckPose`), cartero que vacía los buzones (`getMailboxLetters`) y calor de buzón visible solo tras el primer depósito (`townRenderer.ts`), `altOverlay.ts` al mantener `Alt` y `spriteRegistry.ts` (`public/sprites/<id>.png` con fallback procedural).
- `index.html`: protección `notranslate` para evitar traducción automática del navegador sobre términos del juego y notación matemática.

---

## 3. Estructura de Archivos y Pruebas
- `src/core/graph/`: `types.ts`, `Graph.ts`, `dijkstra.ts`, `edmondsKarp.ts`, `kruskal.ts`, `dag.ts`, `index.ts`.
- `src/simulation/`: `constants.ts`, `map.ts`, `state.ts`, `engine.ts`, `persistence.ts`, `town.ts`, `interiors.ts`, `missions.ts`, `webTree.ts`, `logisticsTree.ts`, `characterMood.ts`, `debug.ts`.
- `src/render/`: `camera.ts`, `geometry.ts`, `renderer.ts`, `altOverlay.ts`, `townRenderer.ts`, `interiorRenderer.ts`, `characterPortrait.ts`, `spriteRegistry.ts`.
- `src/ui/`: `hud.ts`, `modals.ts`, `styles.css`.
- `tests/` (**8 archivos, 71 tests pasando**):
  - `tests/graph/`: `dijkstra.test.ts` (5), `edmondsKarp.test.ts` (3), `kruskal.test.ts` (4), `dag.test.ts` (8), `modelo.test.ts` (6).
  - `tests/simulation/`: `qualityAndTown.test.ts` (34), `persistenceAndOccupancy.test.ts` (5), `economyAndPolice.test.ts` (6).

---

## 4. Comandos Diarios y Verificación
```powershell
npm install
npm run dev      # Servidor local Vite (http://localhost:5173/)
npm test         # Suite Vitest (8 archivos, 71 tests pasando)
npm run build    # tsc --noEmit + bundle Vite en dist/
```

## 5. Estado del Roadmap
- **Fases 1–4 completadas en `main`:** persistencia `localStorage`, productores fijos por bioma (`ZONE_PRODUCER_DEFS`), mejoras de rutas/desgaste/peajes, economía de casa y auto-drenaje de órdenes, árboles separados Web (18) + Logística (15), policía patrullante escalable (`officers[]`), Granja de Polla Joven `14×9`, 5 NPCs ambientales, intro cinemática, HUD `Día` + tooltip de perks + Inventario `[F]` y `notranslate`.
- **Post-MVP opcional:** finales alternativos o modo rápido adicional tras validar la entrega principal del Restaurante Gourmet.
