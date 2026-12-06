# Plan Maestro y Contexto Completo para IAs — *How to Sell Mushrooms Online* (Edición Colombia · Web)

> **Propósito de este documento:** Entregar a cualquier integrante del equipo (y a sus asistentes de IA) todo el contexto, las reglas inviolables, la arquitectura real ya implementada y el plan técnico detallado de las próximas fases del proyecto. Léelo completo antes de editar código, proponer cambios o crear ramas.

---

## 1. Instrucciones Obligatorias para Cualquier IA del Equipo

1. **Repositorio Oficial del Proyecto:** `https://github.com/Tinto1093/Juego-Discretas.git` (rama principal `main`, aplicación **100% Web**).
2. **Idioma de Comunicación:** Responder siempre en **español**, de forma clara y concisa.
3. **Stack Tecnológico Estricto (Cero Dependencias en Runtime):**
   - **TypeScript + Vite + HTML5 Canvas 2D + Vitest**.
   - **Prohibido** instalar Phaser 3, Three.js, PixiJS, React, Vue, Tailwind o librerías de UI/grafos externas. El proyecto debe mantenerse con **0 dependencias en `dependencies`** (`package.json` solo tiene `typescript`, `vite` y `vitest` en `devDependencies`).
4. **Principio KISS y Regla Crítica de Gameplay:**
   - **El jugador hace TODO; la matemática simula y evalúa (nunca juega por el jugador).**
   - El jugador camina, recoge, coloca manualmente cada nodo, traza manualmente cada arista y administra su presupuesto. Los algoritmos de grafos únicamente calculan rutas óptimas, flujo máximo, corte mínimo, árboles de expansión mínima y validación del DAG.
5. **Invariantes Técnicos que NO se Pueden Romper:**
   - `src/core/graph/` es **100% puro** (cero imports de `DOM`, `window`, `document`, `Canvas` o estado de UI).
   - No romper las APIs públicas de `Graph`, `runDijkstra`, `runKruskalMST`, `runEdmondsKarp`, `validateDag`, `canUnlockDagNode` ni `aggregateDagEffects`.
   - Mantener los **51 tests unitarios actuales** pasando siempre (`npm test`).
   - En `src/main.ts`, conservar `e.preventDefault()` al pulsar `Alt` y `Tab`, y el reseteo de `altHeld` / teclas de movimiento en `window.blur` (evita que Windows robe foco al menú del navegador).
   - En `src/ui/styles.css`, `.kpi-label` **NO** debe tener `text-transform: uppercase` para no distorsionar la notación matemática (`δ(s,t)` no debe volverse `Δ(S,T)`, ni `|f*|` volverse `|F*|`).
6. **Workflow y Skills del Workspace (`.agents/`):**
   - Está activo **`.agents/rules/workflow.md`** con **`ponytail`** en nivel `full` (cambio mínimo completo, sin sobre-ingeniería, comentar límites conocidos como `shortcut: <límite>, <cuándo escalar>` y cerrar toda lógica nueva no trivial con tests en `tests/`).
   - Skills disponibles localmente en `.agents/skills/`: `vitest`, `vite`, `game-engine`, `ponytail`, `find-skills`, `skill-inspector`.
   - **Regla de seguridad:** antes de agregar cualquier skill nueva a `.agents/skills/`, auditarla primero con `.agents/skills/skill-inspector/SKILL.md` y reportar su veredicto (`APPROVE` / `CAUTION` / `REJECT`).

---

## 2. Visión de Diseño, Inspiración y Tono Narrativo

### 2.1 Inspiraciones de Juego
- **How to Sell Drugs Online (Fast):** progresión de ventas desde un cuarto y una web precaria con producto de mala calidad → quejas de clientes → escalamiento logístico y tecnológico → lavado de dinero / presión policial.
- **Factorio / shapez.io / Satisfactory:** lectura inmediata de redes de producción, cuellos de botella visibles, pureza/calidad de fuentes, zoom/pan fluido en Canvas 2D y amenaza externa proporcional a la escala productiva.
- **Mini Metro:** claridad extrema de grafos, aristas paralelas en curvas Bézier separadas por halos, saturación en rojo y lectura matemática instantánea.
- **Pokémon clásicos (Pueblo Paleta):** pueblito inicial caminable (`26×20` tiles) con edificios reconocibles y transición natural hacia las rutas exteriores.

### 2.2 Tono y Personajes (Parodia Humorística con "Doble Fachada" — Apta para Sustentar en UNAL)
Todo el juego maneja una **parodia cómica con doble fachada** (*"Hongos Gourmet / Adaptógenos Artesanales sin registro INVIMA"*):
- **Jugador:** emprendedor que arranca caminando en el pueblo y termina orquestando una red logística basada en teoría de grafos.
- **Carlitos** *(cameo a Lenny; desarrollador con rasgos peruanos vestido con pijama de My Little Pony morada)*: vive en su casa del pueblo. Su PC alberga la tienda online y el **Árbol de Progresión de la Página Web (DAG)** junto con el historial de reseñas (`1★–5★`).
- **Pollito** *(cameo humorístico a Buba; proveedor con rasgos asiáticos y su granja/potrero a las afueras)*: provee los primeros hongos sacados de estiércol de vaca (**calidad base `30%`**), lo que provoca quejas y reseñas de `1★` hasta que el jugador construye secaderos, empaques o mejora sus instalaciones.
- **Policía / Sanidad (INVIMA) / DIAN** *(antagonista planificado para Fase 3)*: cierran granjas clandestinas, ponen retenes sobre las rutas críticas del grafo y auditan cripto sin lavar.

### 2.3 Alcance de Progresión (Sin Procedural ni Roguelike en la Base)
- **Decisión explícita:** El juego base usa **mapas fijos diseñados a mano** y **1 final único principal** (*inaugurar el Restaurante Gourmet como red propia de distribución*, al estilo *Los Pollos Hermanos*).
- **NO implementar generación procedural ni bucle roguelike todavía** para mantener el desarrollo viable para un equipo de 3 personas.
- **Futuro (Post-MVP, solo si sobra tiempo):** finales alternativos (empresa de jugos / cartel público) y un modo rápido roguelike *"How to Sell Mushrooms Online (Fast)"*.

---

## 3. Arquitectura Real Ya Implementada (Fase 1 + Pulido UI/Personaje · 51/51 Tests)

### 3.1 Árbol Actual del Proyecto
```text
c:\Proyectos\web-juego-matematicas-discretas\
├── .agents/
│   ├── rules/workflow.md               # Regla de workflow con ponytail (full) y skills locales
│   └── skills/                         # find-skills, skill-inspector, ponytail, vitest, vite, game-engine
├── docs/
│   ├── modelo.md                       # Modelo matemático formal
│   └── PLAN_MAESTRO_CONTEXTO_IA.md     # Este documento (y AGENTS.md en la raíz como memoria rápida)
├── index.html                          # Punto de entrada HTML (#app, #game-canvas, #hud-root)
├── package.json                        # Scripts: dev, build, preview, test, test:watch
├── tsconfig.json
├── vite.config.ts                      # base: './' para despliegue estático
├── src/
│   ├── main.ts                         # Loop requestAnimationFrame, cámara, entrada teclado/mouse y 3 vistas
│   ├── core/graph/                     # MOTOR MATEMÁTICO PURO (0 DOM, 0 Canvas)
│   │   ├── types.ts                    # NodeId, EdgeId, TerrainType, pesos, EdgeKind, resultados
│   │   ├── Graph.ts                    # Grafo dirigido ponderado con aristas paralelas por EdgeId
│   │   ├── dijkstra.ts                 # Camino mínimo δ(s,t) con reconstrucción exacta por EdgeId
│   │   ├── kruskal.ts                  # MST no dirigido (Union-Find) y desempate determinista
│   │   ├── edmondsKarp.ts              # Flujo máximo con arcos residuales emparejados + Corte Mínimo (S*, T*)
│   │   ├── dag.ts                      # Validación acíclica (Kahn), prerrequisitos y agregación del DAG web
│   │   └── index.ts                    # Exportaciones públicas de core/graph
│   ├── simulation/                     # LÓGICA DE JUEGO Y ECONOMÍA
│   │   ├── constants.ts                # Constantes de mapa, hitos, nodos, aristas, calidad y reputación
│   │   ├── map.ts                      # Mapa fijo del Valle (Hito 1) + muestreo de pesos de aristas
│   │   ├── state.ts                    # GameState (3 vistas, TownState, InteriorState, reseñas, DAG, análisis)
│   │   ├── webTree.ts                  # Definición del DAG web de Carlitos (4 ramas, 19 nodos estilo hacker)
│   │   ├── engine.ts                   # Colocación/borrado, evaluateNetwork(), calidad, reseñas y ciclos
│   │   ├── town.ts                     # Mapa 26×20 del pueblo, colisiones WASD, buzones y ciclo manual
│   │   ├── interiors.ts                # Salas 10×7 caminables para edificios y nodos de la red
│   │   ├── missions.ts                 # Tracker de misión paso a paso (6 etapas)
│   │   ├── characterMood.ts            # Estado emocional + adaptación hedónica (dinero y fama)
│   │   └── debug.ts                    # Utilidades de depuración
│   ├── render/                         # RENDERIZADO CANVAS 2D
│   │   ├── spriteRegistry.ts           # Carga opcional ./sprites/<id>.png (16×16) + 18 placeholders
│   │   ├── camera.ts                   # Zoom al cursor (0.55..2.4), pan y fitWorld
│   │   ├── geometry.ts                 # Curvas Bézier cuadráticas para aristas paralelas + hit-testing
│   │   ├── renderer.ts                 # Vista Red Completa (mapa, aristas animadas, nodos, preview)
│   │   ├── altOverlay.ts               # Capa Alt · Visión de Grafos (δ(s,t), (S*,T*), f/c, badges S*/T*)
│   │   ├── townRenderer.ts             # Vista Pueblo con cámara centrada en el jugador y prompts [E]
│   │   ├── interiorRenderer.ts         # Vista Interior 10×7 con estaciones interactivas
│   │   └── characterPortrait.ts        # Retrato pixel-art dinámico según rasgos/ánimo [F]
│   └── ui/                             # INTERFAZ HTML SUPERPUESTA
│       ├── hud.ts                      # HUD minimalista (Dinero/Rep/Sospecha, minimapa [M], misiones)
│       ├── modals.ts                   # PC de Carlitos (Árbol Hacker DAG), Menú [F] y Grafos [G]
│       └── styles.css                  # Tema oscuro/recto (border-radius: 0) y estilos del árbol hacker
└── tests/
    ├── graph/
    │   ├── dijkstra.test.ts            # Tests de camino mínimo
    │   ├── kruskal.test.ts             # Tests de MST
    │   ├── edmondsKarp.test.ts         # Tests de flujo máximo y corte mínimo
    │   ├── dag.test.ts                 # Tests de Kahn, ciclos, prerrequisitos y bonos
    │   └── modelo.test.ts              # Validación del modelo matemático
    └── simulation/
        └── qualityAndTown.test.ts      # Tests de calidad, quejas, pueblo, interiores, webTree y ánimo
```

### 3.2 Contratos Matemáticos Implementados (`src/core/graph/`)
1. **Pesos de terreno (`types.ts`):** `road: 0.5`, `meadow: 1`, `forest: 2`, `swamp: 4`, `mountain: 6`. Todo peso $w(e) > 0$ y capacidad $c(e) \ge 0$; auto-lazos rechazados.
2. **Dijkstra (`dijkstra.ts`):** ejecuta sobre el grafo dirigido $G_{\text{dir}}$ desde cada `source` (`s`) hasta cada `market` (`t`). Almacena `previousEdge: EdgeId` para seleccionar la arista más liviana cuando hay paralelas. Impacta el costo de envío:
   $$\text{shippingPenalty} = \min\big(12,\; \delta(s,t) \cdot 0.45 \cdot (1 - \text{shippingDiscountPct})\big)$$
3. **Edmonds-Karp (`edmondsKarp.ts`):** crea super-fuente y super-sumidero virtuales en `evaluateNetwork()` con capacidad `1_000_000`. Usa arcos residuales emparejados (`idx` e `idx ^ 1`) para soportar aristas paralelas y antiparalelas. Calcula `maxFlow`, `edgeFlows`, `saturatedEdgeIds`, partición del corte mínimo `(minCutS, minCutT)` y `minCutEdgeIds`. El flujo máximo $|f^*|$ limita las unidades entregadas por ciclo (`2.5s`).
4. **Kruskal MST (`kruskal.ts`):** corre sobre la proyección no dirigida tanto de la red construida como del grafo completo entre los nodos colocados para calcular `Eficiencia MST %` sin construir por el jugador.
5. **DAG (`dag.ts`):** `validateDag()` implementa ordenamiento topológico de Kahn (detecta ciclos y prerrequisitos faltantes), `canUnlockDagNode()` valida prerrequisitos y presupuesto, y `aggregateDagEffects()` suma bonificaciones de los nodos desbloqueados.

### 3.3 Sistema de 3 Vistas Conectadas y UI Minimalista (`viewMode: 'town' | 'network' | 'interior'`)
- **Estilo visual UI:** bordes 100% rectos (`border-radius: 0`), cero textos largos en pantalla y **ningún número de matemáticas discretas en el HUD principal**. Todas las métricas matemáticas (`|f*|`, `(S*, T*)`, `δ(s,t)`, `Eficiencia MST`, `DAG Kahn`) viven en el menú dedicado **`Grafos [G]`** (`GraphModal`) o en la capa visual **`Alt`**.
1. **Vista Pueblo (`town` — mapa fijo `26×20`, `TOWN_TILE_SIZE = 48`):**
   - Jugador camina con `WASD` o Flechas (`4.6` tiles/seg) con colisión AABB contra árboles, cercas, agua, buzones y edificios.
   - **Diálogos con NPCs (`E`):** hablar con **Carlitos**, **Pollito** o el **Oficial Vargas** abre la caja de diálogo inferior con su retrato pixel-art y opciones (`[1]`, `[2]`, `[Esc]`).
   - **4 Buzones con Sospecha (`mb_norte`, `mb_plaza`, `mb_este`, `mb_sur`):** los pedidos registrados con Carlitos se envían desde cualquiera de los 4 buzones distribuidos en el pueblo (`E`), nunca desde una oficina central. Usar repetidamente el mismo buzón eleva su barra de calor y la **Sospecha** policial (hasta bloquearlo temporalmente o sufrir decomiso al `100%`); rotar entre buzones enfría los demás.
   - Edificios con puertas (`E`): **Tu Casa** `(4,4)`, **Casa de Carlitos** `(16,4)`, **Estación de Vigilancia** `(10,10)`, **Granja de Pollito** `(3,14)` y **Restaurante Gourmet** `(19,11)` (en obra hasta `4.0★` + red activa).
2. **Vista Red Completa (`network` — mapa `24×15`, `TILE_SIZE = 56`, tecla `Tab` o `M`):**
   - Conexiones válidas entre etapas: `source -> dryer`, `dryer -> dryer|packer`, `packer -> packer|market`.
   - Herramientas: `1` Bosque (`$40`), `2` Secadero (`$55`), `3` Empaque (`$65`), `4` Mercado (`$40`), `5` Sendero (`cap=10`, `costo = max(10, round(w*10))`, máx. `4` paralelos por par), `0` Mover, `6` Borrar (reembolso `50%`).
   - **Doble clic** o tecla **`E`** sobre un nodo seleccionado entra a su **Interior**.
   - Tecla **`Alt`** (mantener) o botón **`Alt · Grafos`** activa la capa matemática: $\delta(s,t)$ en azul `#2563EB`, corte mínimo $(S^*, T^*)$ en rojo discontinuo `#DC2626`, badges `S*`/`T*` y etiquetas `w=... · f/c · CORTE`.
3. **Vista Interior (`interior` — sala `10×7`, `INTERIOR_TILE_SIZE = 56`):**
   - Caminable con `WASD`/Flechas; salir con `Esc` o pisando/interactuando en la puerta inferior (`cols 4..5, row 6`).
   - En nodos de la red (`source`, `dryer`, `packer`, `market`), permite comprar hasta **nivel 3** (`MAX_NODE_UPGRADE_LEVEL = 3`) de:
     - **Mejora de Calidad** (`+10%` por nivel, costo base `$60`).
     - **Mejora de Capacidad** (`+5` de capacidad saliente en aristas del nodo por nivel, costo base `$50`).

### 3.4 Economía de Calidad, Reputación y DAG de Carlitos
- **Calidad del flujo (`0..100%`):**
  - Fuente base (Pollito): `30%`.
  - Secadero (`dryer`): `+25%` base (`+10%` por nivel de mejora interior).
  - Empaque (`packer`): `+20%` base (`+10%` por nivel de mejora interior).
  - Bonificación por retención de calidad en el DAG de Carlitos (`qualityRetentionBonus`).
  - Multiplicador al precio base (`BASE_SALE_PRICE = 14`): `<40% → ×0.65`, `<60% → ×0.85`, `<75% → ×1.0`, `<90% → ×1.15`, `≥90% → ×1.35`.
- **Reputación (`1.0★..5.0★`, inicia en `2.0★`):**
  - En entregas manuales o ciclos de red con calidad `<65%` se generan **quejas** (`isComplaint: true`, `1★–2★`) que bajan reputación; calidades altas generan reseñas de `4★–5★` que la suben.
- **Árbol Web de Carlitos (`src/simulation/webTree.ts`, 19 nodos en 4 ramas con estética hacker):**
  - **Dark Web → Clearnet (`dark_clearnet`):** transición desde la Dark Web hasta salir a la web pública.
  - **Lavado y Fachadas (`cripto_lavado`):** nodos de blanqueo y cobertura fiscal.
  - **OpSec y Anonimato (`opsec_anon`):** alias, PGP, custodia y mitigación de sospecha.
  - **Logística y Grafos (`logistica_red`):** ruteo, empaque, cadena de frío y automatización de red.
- **Hitos de Demanda (`computeMilestoneDemand`):** $D_n = 2 D_{n-1} + 10$ → **`20, 50, 110, 230`**, requiriendo racha de `3` ciclos sostenidos (`MILESTONE_STREAK_TARGET = 3`).

---

## 4. Guía de Arte (`16×16`) y Placeholders para el Equipo

`src/render/spriteRegistry.ts` busca automáticamente cada archivo PNG en **`public/sprites/<id>.png`** (Vite lo sirve en `./sprites/<id>.png` gracias a `base: './'`) y lo renderiza con `ctx.imageSmoothingEnabled = false`. Si el PNG aún no existe, el motor dibuja automáticamente un placeholder pixel-art legible.

### 4.1 Lista Exacta de los 18 Sprites PNG `16×16` a Dibujar
*(No hace falta tocar código al agregar un dibujo: solo guardar el PNG de `16×16` px con fondo transparente en `public/sprites/<id>.png`).*

| Categoría | ID / Nombre de archivo en `public/sprites/` | Uso en el juego |
| :--- | :--- | :--- |
| **Terreno (6)** | `tile_grass.png` | Pasto de pueblo y pradera (`w=1`) |
| | `tile_path.png` | Caminos de tierra / adoquín del pueblo |
| | `tile_forest.png` | Bosque oeste (`w=2`, zona de fuentes `s`) |
| | `tile_swamp.png` | Pantano / humedal (`w=4`) |
| | `tile_water.png` | Laguna del pueblo y río (Hito 3) |
| | `tile_mountain.png` | Páramo / cumbre rocosa (`w=6`, Hito 4) |
| **Personajes (4)** | `char_player.png` | Personaje jugable cenital |
| | `char_carlitos.png` | Carlitos (afroperuano, dev en su casa/PC) |
| | `char_pollito.png` | Pollito (rasgos asiáticos, proveedor en granja) |
| | `npc_police.png` | Oficial Vargas / Policía / Sanidad |
| **Edificios / Nodos (6)** | `node_house.png` | Casas del pueblo (Tu Casa y Casa de Carlitos) |
| | `node_farm.png` | Granja de Pollito y nodos fuente (`s`) |
| | `node_dryer.png` | Secadero (`SEC`) |
| | `node_packer.png` | Empaque (`EMP`) |
| | `node_post_market.png` | Oficina de Correo y Mercados (`t`) |
| | `node_restaurant.png` | Restaurante Gourmet (meta final) |
| **Ítems (2)** | `item_mushroom_raw.png` | Hongo crudo de potrero |
| | `item_mushroom_packed.png` | Lote empacado gourmet |

### 4.2 Lo que el Código Ya Dibuja (NO Dibujar en Sprites)
- Curvas Bézier de rutas, halos blancos, flechas direccionales y partículas animadas de flujo.
- Capa matemática `Alt · Visión de Grafos` (rutas Dijkstra, líneas punteadas de corte mínimo, badges `S*`/`T*`, etiquetas `w / f/c`).
- Barras de progreso, KPIs, botones, HUD, bordes de sala e interfaz modal de la PC de Carlitos.

---

## 5. Roadmap Técnico Detallado de Fases Pendientes (Fases 2, 3 y 4)

> **Regla de ejecución para cualquier IA:** implementar **una fase a la vez**, manteniendo `npm test` y `npm run build` en verde al cerrar cada fase.

---

### FASE 2 — Lavado de Cripto (Doble Fachada) + Hito 2 · Pantano (`D₂ = 50`, Carreteras y Kruskal MST)

#### Objetivo de Gameplay
Pasar de ventas pequeñas en efectivo a una operación online que recibe **Cripto Caliente (`₿`)** y necesita **Nodos Fachada** para lavarla en **Pesos Limpios (`$`)**, mientras el jugador expande su red al **Pantano** pavimentando **Carreteras (`road`)** y optimizando infraestructura con **Kruskal MST**.

#### Cambios Técnicos Propuestos
1. **`src/simulation/state.ts` y `constants.ts`:**
   - Evolucionar la economía manteniendo compatibilidad con `budget` (o mapear `budget === cleanCash`) y añadir:
     - `hotCrypto: number` (empieza en `0`).
     - `cryptoEnabled: boolean` (se activa al desbloquear un nodo del DAG de Carlitos, p. ej. `op_pgp` o nuevo nodo `op_crypto_gateway` en `webTree.ts` con `prerequisites: ['op_alias']`).
     - Nuevo `NodeKind`: `'laundry'` (*Fachada de Lavado*, ej. *Empanadas Don Hongo* / *Café de Origen*, costo inicial `~$85`, `stage` conectado después de `market` o paralelo de cobro, capacidad base de lavado por ciclo `LAUNDRY_BASE_CAPACITY = 60` y comisión `12%`).
     - Nuevo `ToolMode`: `'laundry'`, `'road'` (arista tipo `'road'`).
2. **`src/simulation/map.ts` (Mapa Hito 2 · Pantano):**
   - Crear `createSwampMap()` (o desbloquear/cargar el mapa del Hito 2 cuando se completa el Hito 1 y el jugador avanza al siguiente hito):
     - Mapa fijo `24×15` con franja central extensa de **`swamp` (`w = 4`)** y manchas de **`forest` (`w = 2`)** para que los senderos (`trail`) resulten muy costosos y lentos.
   - Añadir opción en `engine.ts`: `advanceToNextMilestone(state)` (activada por botón explícito del jugador en el banner de hito completado, nunca automático sin aviso).
3. **`src/simulation/engine.ts` (Upgrade in-place + Kruskal + Lavado):**
   - Permitir **upgrade in-place** de arista `trail -> road` (`upgradeEdge(state, edgeId, 'road')`) pagando la diferencia de costo, para evitar demoler y reconstruir aristas (aprendizaje de *shapez.io*).
   - `road` usa `EDGE_SPECS.road` (`capacity: 25`, `costPerWeight: 16`, `minCost: 20`) y peso efectivo reducido (`TERRAIN_WEIGHTS.road = 0.5` en `computeEdgeMetrics`).
   - En `advanceSimulation()`:
     - Si `cryptoEnabled`, el ingreso del ciclo entra dividido (ej. `70%` a `hotCrypto`, `30%` a `cleanCash`/`budget`).
     - Los **Nodos Fachada (`laundry`)** lavan hasta `sum(capacidadLavado)` por ciclo de `hotCrypto` → `budget * (1 - fee)`.
     - La infraestructura física (nodos y aristas) se paga con `budget` (`Pesos Limpios`), mientras que los nodos avanzados de la rama `opsec_cripto` del DAG de Carlitos pueden pagarse con `hotCrypto` o `budget`.
     - **Protagonismo de Kruskal MST:** cuando `analysis.infraEfficiencyPct >= 75%` en Hito 2, otorgar un bono de mantenimiento/margen (`+10%`) visible en el HUD y requerido o destacado para avanzar con eficiencia.
4. **`src/simulation/interiors.ts`, `src/render/renderer.ts`, `src/ui/`:**
   - Interior `'laundry'` (`10×7`) con estación para mejorar capacidad de lavado o reducir comisión.
   - En `renderer.ts`: diferenciar visualmente aristas `trail` (línea orgánica/mulas) vs `road` (asfalto gris oscuro con línea central y vehículos/camiones más grandes).
   - HUD (`hud.ts`): mostrar `Cripto ₿` junto a `Pesos $` cuando `cryptoEnabled` sea `true`, y agregar botones/atajos para `Fachada` y `Carretera (cap 25)`.
5. **Tests de Fase 2 (`tests/simulation/phase2Economy.test.ts`):**
   - Upgrade in-place `trail -> road` recalcula `weight = 0.5 * dist` y `capacity = 25`.
   - Flujo de lavado convierte `hotCrypto` a `budget` respetando el tope de capacidad por ciclo y la comisión.
   - Transición Hito 1 → Hito 2 (`demand = 50`) conserva el dinero/DAG del jugador y carga el mapa Pantano.

---

### FASE 3 — Policía / Sanidad / DIAN Basada en Grafos

#### Objetivo de Gameplay
Introducir la mecánica secundaria de presión equivalente a los *biters* de *Factorio*, pero **100% acoplada a la teoría de grafos**: el crecimiento sin control genera **Calor (`Heat`)**, y la Policía/Sanidad ataca las aristas del **Corte Mínimo $(S^*, T^*)$** y **Dijkstra** y clausura nodos sospechosos.

#### Cambios Técnicos Propuestos
1. **`src/simulation/police.ts` (Nuevo módulo de reglas policiales):**
   - Estado policial en `GameState`:
     - `heat: number` (`0..100`).
     - `edgeBlockades: Map<EdgeId, { status: 'warning' | 'active'; cyclesLeft: number }>`
     - `closedNodes: Map<NodeId, { cyclesLeft: number; fineCost: number }>`
     - `gameOverReason: string | null`
   - **Fórmula de Calor por ciclo:**
     $$\Delta \text{Heat} = c_{\text{vol}} \cdot \text{delivered} + c_{\text{queja}} \cdot \text{complaints} + c_{\text{sat}} \cdot |\text{saturatedEdges}| + c_{\text{cripto}} \cdot \max(0, \text{hotCrypto} - \text{capLavado}) - \text{mitigacionOpSec}$$
   - **Acciones sobre el Grafo:**
     - **Aviso preventivo (2 ciclos antes) + Retén en arista (`Heat >= 40%`):** selecciona una arista prioritaria perteneciente a `analysis.minCutEdgeIds` o `analysis.shortestPathEdgeIds`. Tras 2 ciclos de advertencia, pasa a `'active'` durante `4` ciclos: en `evaluateNetwork()`, cualquier arista con retén activo entra al grafo de Edmonds-Karp/Dijkstra con **`capacity = 0`** (o se excluye del grafo temporalmente), capturando la carga de esa ruta.
     - **Contrajuego puro de grafos:** si el jugador construyó rutas paralelas o alternativas ($k$-conectividad), Edmonds-Karp redirige automáticamente el flujo por las aristas libres.
     - **Sellado por Sanidad en nodos (`Heat >= 70%`):** clausura temporalmente un nodo fuente o fachada (se excluyen sus aristas en `evaluateNetwork()`). El jugador puede esperar `cyclesLeft`, pagar la multa desde el HUD, o **entrar al interior del nodo con su personaje** para limpiar documentación y reabrirlo con un costo menor.
     - **Derrota (`Heat >= 100%`):** "Operativo Total de Sanidad y DIAN" → modal de fin de partida con resumen y botón de reiniciar.
2. **Renderizado y Capa `Alt` (`src/render/renderer.ts`, `src/render/altOverlay.ts`):**
   - Mostrar icono/cinta de advertencia ámbar (`warning`) o sello rojo (`active`) sobre aristas bloqueadas y nodos sellados.
   - En `altOverlay.ts`, mostrar badge de **Riesgo Policial** en las aristas críticas de $(S^*, T^*)$ para que el jugador anticipe dónde construir redundancia.
3. **Tests de Fase 3 (`tests/simulation/police.test.ts`):**
   - El calor sube con entregas + quejas + exceso de cripto y baja con mejoras `opsec_cripto`.
   - Un retén activo sobre una arista del corte mínimo reduce `maxFlow` a `0` si es puente único, pero mantiene flujo positivo si existe una ruta alternativa redundante.
   - Entrar al interior de un nodo sellado y limpiarlo restaura su operación en `evaluateNetwork()`.

---

### FASE 4 — Hitos 3 y 4 (Río/Puentes `D₃ = 110` + Cumbre/Drones `D₄ = 230`) + Final *Restaurante Gourmet*

#### Objetivo de Gameplay
Completar la curva de automatización hasta la cima del grafo y cerrar la historia con la apertura del **Restaurante Gourmet** en el pueblo.

#### Cambios Técnicos Propuestos
1. **`src/simulation/map.ts` (Mapas Fijos de Hito 3 y Hito 4):**
   - **Hito 3 · Río (`createRiverMap()`, demanda `110`):** franja vertical de terreno `'water'` que parte el mapa en dos orillas. Las aristas terrestres (`trail`, `road`) no pueden cruzar celdas `'water'`; solo **`bridge`** (`capacity: 15`, `costPerWeight: 22`, `minCost: 30`) cruza el río, creando un **Corte Mínimo $(S^*, T^*)$** literal y muy visual sobre los puentes.
   - **Hito 4 · Cumbre (`createSummitMap()`, demanda `230`):** cordillera de `'mountain'` (`w = 6`) entre el oeste y el este. Se desbloquean los **Drones (`drone`, `capacity: 20`, `weight = 0.5 * dist`)** desde el DAG de Carlitos, que ignoran terreno/río/retenes terrestres y conectan nodos en $S^*$ directamente con $T^*$, demostrando el teorema de flujo máximo = corte mínimo.
2. **Desbloqueo del Restaurante Gourmet (`town.ts`, `interiors.ts`, `modals.ts`):**
   - Al completar los 4 hitos (o cumplir la meta final `Hito 4 + Reputación ≥ 4.0★`), el **Restaurante Gourmet** del pueblo abre sus puertas (`interiorKind: 'restaurant'`).
   - Entrar al restaurante muestra la sala del local funcionando con clientes satisfechos (`5★`) y dispara la pantalla de **Victoria / Cierre de Campaña** (con botón *"Seguir jugando en modo libre"*).
3. **Tests de Fase 4 (`tests/simulation/milestonesAndEndgame.test.ts`):**
   - `canPlaceEdge()` rechaza `trail`/`road` cruzando `'water'` y permite `bridge` y `drone`.
   - Añadir un `drone` de $S^*$ a $T^*$ incrementa `maxFlow` exactamente como predice Edmonds-Karp.
   - Cumplir Hito 4 + reputación desbloquea el estado final del Restaurante Gourmet.

---

### Post-MVP (Solo si sobra tiempo tras cerrar Fases 2–4)
1. **Finales Alternativos:** Empresa de Jugos Saludables vs. Cartel Público sin fachada (mayor precio, calor máximo permanente).
2. **Modo *"How to Sell Mushrooms Online (Fast)"*:** modo roguelike rápido con semillas (`rng.ts`), mapas compactos y draft de 1 de 3 cartas entre rondas.

---

## 6. Guía Operativa para el Equipo (3 Personas)

### 6.1 Comandos Diarios
```powershell
git clone https://github.com/Tinto1093/Juego-Discretas.git
cd Juego-Discretas
npm install
npm run dev      # Servidor local Vite (http://localhost:5173/)
npm test         # Suite Vitest (51 tests actualmente)
npm run build    # Typecheck tsc --noEmit + bundle Vite en dist/
```

### 6.2 División Recomendada de Trabajo sin Conflictos
- **Persona A (Arte & Vistas):** dibuja los 18 sprites `16×16` en `public/sprites/` y pule `townRenderer.ts` / `interiorRenderer.ts` / `renderer.ts`.
- **Persona B (Simulación & Economía):** implementa `Fase 2` (cripto/lavado/Kruskal) y `Fase 3` (`police.ts`) + sus tests en `tests/simulation/`.
- **Persona C (UI, Mapas & Hitos 3–4):** implementa `hud.ts` / `modals.ts`, mapas fijos de Río/Cumbre, puentes/drones y el interior/final del Restaurante Gourmet.

### 6.3 Checklist Obligatorio Antes de Cada `git push`
1. Trabajar en rama propia (`git checkout -b feat/mi-tarea`) y hacer `git pull origin main` antes de integrar.
2. Verificar que **NO** se agregó ninguna dependencia en `dependencies` de `package.json`.
3. Ejecutar `npm test` (todos los tests en verde) y `npm run build` (`tsc --noEmit` sin errores).
4. Probar manualmente en navegador que las 3 vistas (`Pueblo`, `Red [Tab]`, `Interior [E]`) y la capa `Alt` funcionan sin errores de consola.
