# Modelo matemático preliminar — *How to Sell Mushrooms Online*

**Matemáticas Discretas I (2025963) · UNAL · Avance del 7 de diciembre de 2026**
Grupo: Jesús David Cáceres Fonseca, Luis Alejandro Cáceres Olejua, Sebastián Triana Guanay.
**Bloque eje: Teoría de Grafos y Árboles.**

> Este documento describe el modelo **tal como está implementado** en `src/core/graph/` y
> `src/simulation/` (commit `0648301` del 6-12-2026: fases 1 a 4). Cada definición indica el archivo y la
> función que la implementa. Lo que todavía no está en el código se marca como *pendiente*.

---

## 1. Descripción del juego

El jugador monta una red logística que lleva hongos desde las fincas proveedoras (fuentes) hasta el
mercado de Pueblo Capicúa. Las fincas están fijas en el mapa y se descubren al avanzar de hito; el
jugador coloca secaderos y empaques y traza a mano rutas dirigidas (senderos, carreteras, puentes,
drones) entre los nodos. **El jugador construye y la matemática evalúa**: cada ciclo de 2.5 s el juego
calcula sobre el grafo construido cuántas unidades llegan (flujo máximo), cuál es el cuello de botella
(corte mínimo), cuánto cuesta el envío (camino mínimo) y qué tan eficiente es la infraestructura
(árbol de expansión mínima). Sin esos cálculos el juego no puede avanzar: las ventas, el dinero y el
paso de hito salen de ellos.

---

## 2. Definiciones formales

### 2.1 Mapa y pesos de terreno
El mapa es una cuadrícula $M = \{0,\dots,59\} \times \{0,\dots,37\}$. Cada celda tiene un terreno
$\tau(x) \in \mathcal{T} = \{\text{carretera}, \text{pradera}, \text{desierto}, \text{bosque}, \text{pantano}, \text{montaña}\}$
con peso
$$\omega(\text{carretera})=0.5,\ \omega(\text{pradera})=1,\ \omega(\text{desierto})=1.5,\ \omega(\text{bosque})=2,\ \omega(\text{pantano})=4,\ \omega(\text{montaña})=6.$$
*Código:* `TERRAIN_WEIGHTS` en `src/core/graph/types.ts`; mapa en `createValleyMap()` (`src/simulation/map.ts`).

### 2.2 Tipos de nodo y etapas
Cada nodo tiene un tipo $\kappa(v) \in K = \{s, \text{SEC}, \text{EMP}, t\}$ (finca proveedora, secadero,
empaque, mercado) y una **etapa** $\sigma : K \to \{0,1,2,3\}$ con
$\sigma(s)=0,\ \sigma(\text{SEC})=1,\ \sigma(\text{EMP})=2,\ \sigma(t)=3$.
Hay 5 fincas fijas, una por bioma, que se descubren por hito (`ZONE_PRODUCER_DEFS`), y un único mercado,
Pueblo Capicúa (`TOWN_NODE_ID`). El jugador solo coloca secaderos y empaques (`canPlaceNode()`).
*Código:* `NODE_SPECS[...].stage` en `src/simulation/constants.ts`.

### 2.3 Relación de conexión válida
Sea $R \subseteq K \times K$ la relación de etapas consecutivas
$$R = \{(s,\text{SEC}),\ (\text{SEC},\text{EMP}),\ (\text{EMP},t)\}.$$
Equivalentemente: $(a,b) \in R \iff \sigma(b) - \sigma(a) = 1$.
($R$ es irreflexiva, asimétrica y no transitiva: no se permiten conexiones $\text{SEC}\to\text{SEC}$, $\text{EMP}\to\text{EMP}$ ni saltos $(s,\text{EMP})$.)
*Código:* `isValidStageLink()` en `src/simulation/engine.ts`.

### 2.4 La red del jugador
La red construida es un **multigrafo dirigido ponderado y capacitado**
$$G = (V, E, \text{orig}, \text{dest}, w, c)$$
donde
- $V$ es el conjunto finito de nodos **descubiertos** (las fincas aún ocultas no cuentan); cada $v$ ocupa una celda $p(v) \in M$ distinta;
- $E$ es el conjunto finito de aristas (rutas) entre nodos de $V$ y $\text{orig}, \text{dest} : E \to V$; cada arista tiene un tipo $k(e) \in \{\text{sendero}, \text{carretera}, \text{puente}, \text{dron}\}$ y un **camino discreto ortogonal** en la cuadrícula $P(e) = (c_0, c_1, \dots, c_m)$ de celdas distintas de $M$, con $c_0 = p(\text{orig}(e))$, $c_m = p(\text{dest}(e))$, $m \ge 1$ y $\lVert c_i - c_{i-1} \rVert_1 = 1$ para todo $i \in \{1,\dots,m\}$;
- se permiten aristas paralelas (hasta 4 por par ordenado), pero no lazos;
- $w : E \to \mathbb{R}_{>0}$ es el **peso** (tiempo/costo de recorrido);
- $c : E \to \mathbb{Z}_{\ge 0}$ es la **capacidad** (unidades por ciclo).

**Regla de construcción (invariante de $G$).** Toda arista cumple
$$(\kappa(\text{orig}(e)),\ \kappa(\text{dest}(e))) \in R.$$
*Código:* clase `Graph` (`src/core/graph/Graph.ts`) rechaza lazos, pesos $\le 0$ y capacidades $< 0$;
`canPlaceEdge()` y `validateTilePath()` exigen la regla de $R$, el camino ortogonal simple sobre $M$ y el máximo de paralelas.

**Peso discreto de una arista.** Si $e$ recorre el camino discreto de casillas $P(e) = (c_0, c_1, \dots, c_m)$ entre $p(u)$ y $p(v)$, su peso base es la suma exacta de los pesos individuales de cada casilla recorrida (sin ambigüedad al cruzar fronteras de biomas):
$$\tilde w(e) = \begin{cases}\displaystyle\sum_{i=0}^{m} \omega(\tau(c_i)) & \text{sendero o puente,}\\[8pt] 0.5\,(m + 1) & \text{carretera o dron,}\end{cases}$$
y el peso es $w(e) = \max\big(0.5,\ \varphi(u)\,\tilde w(e)\big)$ redondeado a 0.1, donde $\varphi(u)$ es el
factor de transporte del hongo si $u$ es una finca (pradera $0.85$, bosque $1$, desierto $1.15$, pantano
$1.45$, montaña $1.75$) y $\varphi(u)=1$ si no. Los cambios de bioma de $e$ son exactamente los pasos $i \in \{1,\dots,m\}$ donde $\tau(c_i) \ne \tau(c_{i-1})$.
*Código:* `computeEdgeMetrics()`, `validateTilePath()`, `extendOrthogonalPath()` y `findShortestTilePath()` en `src/simulation/map.ts`, `MUSHROOM_SPECS` en `constants.ts`.

**Capacidad de una arista.** Al construirla se guarda $c_0(e) = c_k + 5\,\ell(\text{orig}(e))$, con
$c_{\text{sendero}}=10$, $c_{\text{carretera}}=25$, $c_{\text{puente}}=15$, $c_{\text{dron}}=20$ y
$\ell(u)\in\{0,1,2,3\}$ el nivel de capacidad del nodo de salida. Al evaluar la red se usa
$$\bar c(e) = c_0(e) + \beta(\text{orig}(e)) + b,$$
donde $\beta(u)\in\{0,2,4\}$ es el bono de bioma (finca en bosque $+2$, secadero en desierto $+4$, empaque en
pradera $+2$) y $b \in \mathbb{Z}_{\ge0}$ la suma de los bonos de capacidad comprados en los dos árboles.
Cada ruta tiene además una **durabilidad** $d(e)\in[0,100]$ que se desgasta al transportar, y
$$c(e) = \begin{cases} 0 & d(e) = 0,\\ \max\big(1,\ \lfloor \bar c(e)\, d(e)/50 \rfloor\big) & 0 < d(e) < 30,\\ \bar c(e) & d(e) \ge 30.\end{cases}$$
Todas las capacidades son enteras y no negativas.
*Código:* `placeEdge()`, `upgradeEdge()`, `getEffectiveEdgeCapacity()` en `src/simulation/engine.ts`;
`getBiomeBonusForNode()` en `map.ts`.

### 2.5 Red de flujo con superfuente y supersumidero
Sean $S_0 = \{v : \kappa(v)=s\}$ y $T_0 = \{v : \kappa(v)=t\}$. Se forma
$G^+ = (V \cup \{\hat s, \hat t\},\ E^+)$ agregando aristas $\hat s \to v$ para $v \in S_0$ y
$v \to \hat t$ para $v \in T_0$, todas con capacidad $C_\infty = 10^6$.
*Código:* `evaluateNetwork()`, paso 2.

**Flujo.** Una función $f : E^+ \to \mathbb{R}_{\ge 0}$ es un *flujo factible* si
1. (capacidad) $0 \le f(e) \le c(e)$ para toda $e$;
2. (conservación) para todo $v \in V$: $\displaystyle\sum_{\text{dest}(e)=v} f(e) = \sum_{\text{orig}(e)=v} f(e)$.

Su valor es $|f| = \sum_{\text{orig}(e)=\hat s} f(e)$.

**Corte.** Un *corte* es una partición $(S,T)$ de $V \cup \{\hat s,\hat t\}$ con $\hat s \in S$, $\hat t \in T$.
Su capacidad es $c(S,T) = \sum_{e:\ \text{orig}(e)\in S,\ \text{dest}(e)\in T} c(e)$.

### 2.6 Cantidades que el juego calcula

| Símbolo | Definición | Algoritmo | Código |
|---|---|---|---|
| $\delta(s,t)$ | $\min$ sobre $u\in S_0$, $v \in T_0$ del peso mínimo de un camino dirigido $u \leadsto v$ | Dijkstra | `runDijkstra()` |
| $\lvert f^*\rvert$ | valor máximo de un flujo factible en $G^+$ | Edmonds-Karp | `runEdmondsKarp()` |
| $(S^*,T^*)$ | nodos alcanzables desde $\hat s$ en la red residual final | BFS final de Edmonds-Karp | `minCutS`, `minCutT` |
| $w(\text{MST})$ | peso de un árbol de expansión mínima del grafo completo $K_V$ con pesos de sendero sin factor ($\varphi=1$) | Kruskal | `runKruskalMST()` |
| $\text{Ef}$ | $\min\big(100,\ 100\cdot w(\text{MST}) / \sum_{e\in E} w(e)\big)$ si la proyección no dirigida de $G$ es conexa | Kruskal | `evaluateNetwork()`, paso 3 |

### 2.7 Árboles de progresión (DAG)
Hay dos grafos dirigidos de mejoras, $W_{\text{web}} = (U_{\text{web}}, P_{\text{web}})$ (árbol web de Carlitos:
18 mejoras en 3 ramas) y $W_{\text{log}} = (U_{\text{log}}, P_{\text{log}})$ (Logística: 19 mejoras en 2 ramas, Logística y Proveedores),
con $(a,b) \in P$ si $a$ es prerrequisito de $b$. Los conjuntos de mejoras compradas son
$A_{\text{web}} \subseteq U_{\text{web}}$ y $A_{\text{log}} \subseteq U_{\text{log}}$.
*Código:* `WEB_DAG_NODES` (`src/simulation/webTree.ts`), `LOGISTICS_DAG_NODES` (`logisticsTree.ts`),
`validateDag()` (algoritmo de Kahn) y `canUnlockDagNode()` (`src/core/graph/dag.ts`).

### 2.8 Demanda por hito
$$D_1 = 20, \qquad D_n = 2D_{n-1} + 10 \quad (n \ge 2).$$
*Código:* `computeMilestoneDemand()` en `src/simulation/constants.ts`.

---

## 3. Reglas del juego como propiedades del modelo

1. **Conexión válida.** Una arista $u \to v$ de tipo $k$ se puede construir si y solo si
   $(\kappa(u),\kappa(v)) \in R$, $u \ne v$, hay menos de 4 aristas $u\to v$ y el presupuesto cubre
   $\max(m_k, \text{round}(p_k\,w(e)))$ (sendero: $m=10, p=10$; carretera: $20, 16$; puente: $30, 22$; dron: $45, 28$).
2. **Red conectada.** El juego vende solo si $\delta(s,t) < \infty$, es decir, si existe un camino dirigido
   de alguna finca descubierta al mercado.
3. **Unidades entregadas por ciclo.** En el hito $n$, con bono de demanda $b_D$:
   $$u = \min\big(D_n + b_D,\ \lfloor |f^*| \rfloor\big)$$
   si la red está conectada, y $u = 0$ si no. *(`advanceSimulation()`)*
4. **Costo de envío.** Penalización por unidad $\min(12,\ 0.45\,\delta(s,t))\cdot(1-d)$, con $d$ el
   descuento comprado. Rutas más cortas dan más margen. Además, cada ruta con flujo positivo cobra un
   peaje fijo por ciclo (2 por cada cambio de bioma que cruza, más 2 si es carretera o 3 si es puente; los drones no pagan peaje).
5. **Cuello de botella.** Las aristas que cruzan de $S^*$ a $T^*$ se dibujan en rojo en la capa *Alt*:
   son las que limitan $u$.
6. **Paso de hito.** El hito se completa cuando $u \ge D_n + b_D$ durante 3 ciclos seguidos.
7. **Mejoras.** En cada árbol, una mejora $b$ se puede comprar si y solo si $b \notin A$, todo
   prerrequisito de $b$ (en ese mismo árbol) está en $A$ y alcanza el dinero.
8. **Desgaste.** Cada ciclo, las rutas con flujo pierden durabilidad según los biomas que cruzan (los drones
   no se desgastan); con $d(e)<30$ su capacidad baja como en la sección 2.4, y repararlas la devuelve.

---

## 4. Resultados y demostraciones

### Proposición 1 (todo producto se seca y se empaca, y $G$ es acíclico)
*$G$ no contiene ciclos dirigidos y todo camino dirigido en $G$ de una finca al mercado tiene longitud exacta $3$, pasando por un único secadero y, después, por un único empaque.*

**Demostración.** Por la regla de construcción, toda arista $e$ cumple $(\kappa(\text{orig}(e)),\kappa(\text{dest}(e)))\in R$, es decir, $\sigma(\text{dest}(e)) - \sigma(\text{orig}(e)) = 1$. En cualquier camino dirigido $v_0 v_1 \cdots v_k$ se tiene entonces $\sigma(v_i) = \sigma(v_0) + i$. En particular, $\sigma(v_k) = \sigma(v_0) + k > \sigma(v_0)$ para $k \ge 1$, así que $v_k \ne v_0$ y $G$ es un DAG. Si además $\kappa(v_0)=s$ ($\sigma=0$) y $\kappa(v_k)=t$ ($\sigma=3$), necesariamente $k=3$, $\sigma(v_1)=1$ ($v_1$ es secadero) y $\sigma(v_2)=2$ ($v_2$ es empaque). $\blacksquare$

**Consecuencia en el juego:** no hay forma de vender producto crudo; por eso la calidad mínima de lo que
llega al mercado ya incluye las bonificaciones de secado y empaque.

### Proposición 2 (fórmula cerrada de la demanda)
*Para todo $n \ge 1$, $D_n = 15 \cdot 2^n - 10$.* Así las metas son $20, 50, 110, 230$.

**Demostración (inducción sobre $n$).**
*Base:* $n=1$: $15\cdot 2 - 10 = 20 = D_1$.
*Paso inductivo:* supongamos $D_k = 15\cdot 2^k - 10$ para algún $k\ge1$. Entonces
$$D_{k+1} = 2D_k + 10 = 2(15\cdot 2^k - 10) + 10 = 15\cdot 2^{k+1} - 20 + 10 = 15\cdot 2^{k+1} - 10.$$
Por el principio de inducción, la fórmula vale para todo $n\ge1$. $\blacksquare$

**Consecuencia en el juego:** la demanda se duplica (más 10) en cada hito, así que la capacidad del
cuello de botella también tiene que duplicarse por lo menos (ver Teorema 4).

### Lema 3 (ningún flujo supera a ningún corte)
*Si $f$ es un flujo factible y $(S,T)$ un corte de $G^+$, entonces*
$$|f| = \sum_{\substack{\text{orig}(e)\in S\\ \text{dest}(e)\in T}} f(e) \;-\; \sum_{\substack{\text{orig}(e)\in T\\ \text{dest}(e)\in S}} f(e) \;\le\; c(S,T).$$

**Demostración.** Para cada $v$ sea $\text{exc}(v) = \sum_{\text{orig}(e)=v} f(e) - \sum_{\text{dest}(e)=v} f(e)$.
Por conservación, $\text{exc}(v)=0$ para $v \in V$. Como no entran aristas a $\hat s$, $\text{exc}(\hat s)=|f|$,
y $\hat t \notin S$. Luego $|f| = \sum_{v\in S}\text{exc}(v)$. Al sumar, cada arista con ambos extremos en $S$
aparece una vez con signo $+$ y una con signo $-$ y se cancela; quedan solo las aristas que cruzan el
corte, lo que da la igualdad. Como $f(e)\le c(e)$ en las que van de $S$ a $T$ y $f(e)\ge0$ en las que
vuelven, $|f| \le c(S,T)$. $\blacksquare$

### Teorema 4 (el cuello de botella que muestra el juego es exacto)
*Supongamos $\sum_{e\in E} c(e) < C_\infty$. Cuando Edmonds-Karp termina con el flujo $f^*$ y la partición
$(S^*,T^*)$, se cumple:*
1. $|f^*| = c(S^*,T^*)$, y por el Lema 3, $f^*$ es máximo y $(S^*,T^*)$ es un corte de capacidad mínima;
2. *todas las fincas están en $S^*$ y el mercado en $T^*$, así que las aristas de corte son
   rutas reales del jugador (nunca las virtuales de $\hat s$ o $\hat t$);*
3. **(propia, sobre el juego)** *si se aumenta la capacidad de cualquier conjunto de rutas que **no**
   van de $S^*$ a $T^*$, el flujo máximo no cambia. En particular, mejorar la capacidad de un nodo $u$
   (que suma 5 a todas sus aristas de salida) no aumenta las ventas si ninguna arista de salida de $u$
   cruza de $S^*$ a $T^*$.*

**Demostración.**
1. El algoritmo termina cuando no hay camino de $\hat s$ a $\hat t$ en la red residual, y $S^*$ son los
   nodos alcanzables desde $\hat s$ por arcos residuales positivos; así $\hat t \in T^*$ y $(S^*,T^*)$ es
   un corte. Si una arista $e$ fuera de $S^*$ a $T^*$ con $f^*(e) < c(e)$, su arco residual hacia adelante
   sería positivo y $\text{dest}(e)$ sería alcanzable, contradicción; luego $f^*(e)=c(e)$. Si una arista
   fuera de $T^*$ a $S^*$ con $f^*(e) > 0$, el arco residual de regreso sería positivo y $\text{orig}(e)$
   sería alcanzable, contradicción; luego $f^*(e)=0$. Reemplazando en la igualdad del Lema 3,
   $|f^*| = c(S^*,T^*)$. Para cualquier otro flujo $f$ y corte $(S,T)$:
   $|f| \le c(S^*,T^*) = |f^*| \le c(S,T)$.
2. Tomemos el corte $S = \{\hat s\}\cup S_0$. A las fincas no entra ninguna arista (ningún par de $R$
   termina en $s$), así que las únicas aristas que cruzan de $S$ a $T$ son rutas que salen de fincas, y
   por el Lema 3, $|f^*| \le \sum_{e\in E} c(e) < C_\infty$. Como todo flujo es no negativo y por conservación
   cada arista virtual lleva a lo sumo $|f^*|$, se tiene $f^*(\hat s v) < C_\infty$ para $v \in S_0$: el arco
   residual $\hat s\to v$ es positivo y $v\in S^*$. Si un mercado $v\in T_0$ estuviera en $S^*$, como
   $f^*(v\hat t) < C_\infty$, el arco residual $v\to\hat t$ sería positivo y $\hat t$ sería alcanzable,
   contradicción. Luego $T_0\subseteq T^*$, y las aristas virtuales nunca cruzan de $S^*$ a $T^*$.
3. Sea $c'$ la nueva capacidad, con $c'(e)\ge c(e)$ para todo $e$ y $c'(e)=c(e)$ en las aristas de
   $S^*$ a $T^*$. Sea $f'^*$ un flujo máximo con $c'$. Como $f^*$ sigue siendo factible con $c'$,
   $|f'^*| \ge |f^*|$. Por el Lema 3 aplicado al corte $(S^*,T^*)$ con las capacidades nuevas,
   $|f'^*| \le c'(S^*,T^*) = c(S^*,T^*) = |f^*|$. Luego $|f'^*| = |f^*|$, y por la regla 3 las unidades
   entregadas $u$ no cambian. $\blacksquare$

   Esto cubre todas las formas de subir capacidad que tiene el juego: mejorar la capacidad de un nodo,
   convertir un sendero en carretera, reparar una ruta desgastada o construir rutas nuevas que no vayan
   de $S^*$ a $T^*$ (una arista nueva de capacidad $c'$ equivale a subir de $0$ a $c'$ una arista que no cruza).

**Qué garantiza en el juego:** la capa *Alt* no es decorativa. Las aristas rojas son exactamente donde
vale la pena invertir: gastar en cualquier otra parte de la red no sube las ventas. Y para pasar el hito
$n$ hace falta $c(S^*,T^*) \ge D_n + b_D$ (Lema 3), así que la Proposición 2 dice cuánto debe crecer el
cuello de botella de un hito al siguiente. *(La hipótesis $\sum c(e) < 10^6$ se cumple de sobra: cada
ruta tiene capacidad a lo sumo $25+15+4+21=65$, así que harían falta más de 15 000 rutas.)*

### Proposición 5 (cuándo la eficiencia de infraestructura no pasa de 100 %)
Para $u,v \in V$ sea $w_T(u,v) = \min_{P: p(u)\leadsto p(v)} \sum_{c \in P} \omega(\tau(c))$ el peso mínimo de un sendero discreto ortogonal entre $p(u)$ y $p(v)$ sin factor de transporte (el peso de
$\{u,v\}$ en $K_V$; es simétrico porque invertir $P$ recorre exactamente las mismas casillas). *Si la proyección no dirigida de $G$ es conexa y toda arista $e$ entre $u$ y $v$ cumple
$w(e) \ge w_T(u,v)$, entonces $\sum_{e\in E} w(e) \ge w(\text{MST})$, con igualdad si y solo si las aristas de
$G$ forman un árbol de expansión mínima de $K_V$ y cada una sigue un camino discreto de peso mínimo en la cuadrícula. Así la razón $w(\text{MST})/\sum w(e)$ es a lo sumo 1, y
vale 1 exactamente en ese caso óptimo (el juego la muestra redondeada como porcentaje).*

La hipótesis se cumple para cualquier sendero o puente trazado por el jugador que no salga de la finca de pradera: su camino discreto $P(e)$ satisface $\tilde w(e) = \sum_{c\in P(e)}\omega(\tau(c)) \ge w_T(u,v)$ y su factor es $\varphi\ge1$.

**Demostración.** Como la proyección de $G$ es conexa, contiene un árbol de expansión $T$; reemplazando
cada arista de $T$ por la arista correspondiente de $K_V$ obtenemos un árbol de expansión $T'$ de $K_V$ con
$w(T') \le w(T)$ por la hipótesis. Luego $\sum_{e\in E} w(e) \ge w(T) \ge w(T') \ge w(\text{MST})$. Si $G$ tiene más
de $|V|-1$ aristas, las que no están en $T$ tienen peso $>0$ y la primera desigualdad es estricta; si tiene
exactamente $|V|-1$, $G$ es el propio $T$, y la igualdad total exige $w(T)=w(T')=w(\text{MST})$. $\blacksquare$

*Limitación:* las carreteras y los drones pesan $0.5$ por unidad de longitud y la finca de pradera tiene
$\varphi = 0.85$, así que con ellos la red puede pesar menos que el MST de senderos. Por eso el código
conserva el $\min(100,\cdot)$: en ese caso la eficiencia mide "qué tanto mejor que un MST de senderos".

### Proposición 6 (las mejoras compradas siempre respetan los prerrequisitos)
*En todo momento de la partida y en cada uno de los dos árboles, si $b\in A$ y $(a,b)\in P$, entonces $a\in A$.*

**Demostración (inducción sobre el número de compras $k$).** Con $k=0$, $A=\varnothing$ y no hay nada que
probar. Supongamos que vale tras $k$ compras y que la compra $k+1$ agrega $b$. Por la regla 7, todo
prerrequisito de $b$ ya está en $A$; para los elementos que ya estaban vale la hipótesis de inducción, y
nunca se quitan elementos de $A$. Luego la propiedad vale tras $k+1$ compras. $\blacksquare$

Como `validateDag()` verifica con el algoritmo de Kahn que $W_{\text{web}}$ y $W_{\text{log}}$ son acíclicos,
cada uno tiene un orden topológico, así que las 18 + 19 mejoras se pueden comprar todas (con dinero
suficiente).

### Resultados de libro que usamos sin demostrar
- **Corrección de Dijkstra** con pesos positivos (Johnsonbaugh, 2017): $\delta(s,t)$ es el peso mínimo.
  Se cumple la hipótesis porque `Graph.addEdge()` rechaza $w(e)\le 0$.
- **Corrección de Kruskal** (propiedad del corte para MST; Levin, 2021).
- **Terminación de Edmonds-Karp** en $O(|V||E|^2)$; con capacidades enteras el flujo máximo es entero
  (Lehman, 2017), así que en el juego $\lfloor |f^*|\rfloor = |f^*|$.

---

## 5. Correspondencia con el código y pruebas

| Resultado | Prueba automática |
|---|---|
| Proposición 1 | `tests/graph/modelo.test.ts` — "Proposición 1" |
| Proposición 2 | `tests/graph/modelo.test.ts` — "Proposición 2" |
| Teorema 4 (1) | `tests/graph/edmondsKarp.test.ts` y `modelo.test.ts` |
| Teorema 4 (3) | `tests/graph/modelo.test.ts` — "Teorema 4" |
| Proposición 5 | `tests/graph/modelo.test.ts` — "Proposición 5" |
| Proposición 6 | `tests/graph/dag.test.ts` (prerrequisitos) y `modelo.test.ts` (los dos árboles son DAG) |

Comandos: `npm test` corre todas las pruebas; `npm run dev` abre el juego.

---

## 6. Pendiente para la entrega final (14-12)
- Pasar este modelo a la plantilla del documento de 2–3 páginas.
- Mostrar en el video un caso del Teorema 4: mejorar una ruta fuera del corte rojo y ver que $|f^*|$ no cambia.
- Mantener al día la sección 7 si se usan otras herramientas de IA.

## 7. Uso de inteligencia artificial
Como pide el enunciado, declaramos qué herramientas de IA usamos y para qué:

| Herramienta | Para qué la usamos |
|---|---|
| **Antigravity** (Google), con **Gemini** | Redactar la propuesta de una página; escribir el código del juego (`src/`), sus pruebas (`tests/`, salvo `tests/graph/modelo.test.ts`) y el plan de desarrollo (`docs/PLAN_MAESTRO_CONTEXTO_IA.md`) a partir de nuestras indicaciones. |
| **Claude** (Anthropic), en Claude Code | Redactar este documento a partir del código del repositorio, incluidas las demostraciones de la sección 4, y escribir las pruebas `tests/graph/modelo.test.ts` que comprueban esos resultados en el código. |

La idea del juego, el bloque eje, las reglas y la elección de qué demostrar son decisiones del grupo.
Los tres integrantes respondemos por el contenido: revisamos las definiciones y las demostraciones contra
el código, y cada uno puede explicar el modelo y el Teorema 4.

## Referencias
- Johnsonbaugh, R. (2017). *Discrete Mathematics* (8.ª ed.). Pearson.
- Lehman, E., Leighton, F. T. y Meyer, A. R. (2017). *Mathematics for Computer Science*. MIT.
- Levin, O. (2021). *Discrete Mathematics: An Open Introduction* (3.ª ed.).
- Scheinerman, E. (2012). *Mathematics: A Discrete Introduction* (3.ª ed.). Cengage.
