import type { EdgeId } from '../core/graph';
import { getEffectiveEdgeCapacity } from '../simulation/engine';
import type { GameState } from '../simulation/state';
import { tileCenterPx } from '../simulation/map';
import type { EdgeCurve } from './geometry';

export function renderAltOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  curves: Map<EdgeId, EdgeCurve>,
): void {
  const { analysis, map } = state;
  const worldW = map.cols * map.tileSize;
  const worldH = map.rows * map.tileSize;

  // Velo papel sutil para realzar la lectura del grafo
  ctx.save();
  ctx.fillStyle = 'rgba(245, 242, 235, 0.42)';
  ctx.fillRect(0, 0, worldW, worldH);

  // 1. Ruta óptima de Dijkstra δ(s, t) en azul cobalto
  for (const edgeId of analysis.shortestPathEdgeIds) {
    const curve = curves.get(edgeId);
    if (!curve) continue;
    ctx.save();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.85)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(curve.p0.x, curve.p0.y);
    ctx.quadraticCurveTo(curve.cp.x, curve.cp.y, curve.p1.x, curve.p1.y);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Aristas del corte mínimo (S*, T*) en rojo carmín discontinuo
  for (const edgeId of analysis.minCutEdgeIds) {
    const curve = curves.get(edgeId);
    if (!curve) continue;
    ctx.save();
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(curve.p0.x, curve.p0.y);
    ctx.quadraticCurveTo(curve.cp.x, curve.cp.y, curve.p1.x, curve.p1.y);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Etiquetas matemáticas por arista: w(e) · f/c (+ CORTE si aplica)
  ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const edge of state.edges) {
    const curve = curves.get(edge.id);
    if (!curve) continue;

    const flow = analysis.edgeFlows.get(edge.id) ?? 0;
    const cap = getEffectiveEdgeCapacity(state, edge);
    const isCut = analysis.minCutEdgeIds.has(edge.id);
    const isDijkstra = analysis.shortestPathEdgeIds.has(edge.id);

    const flowStr = Number.isInteger(flow) ? String(flow) : flow.toFixed(1);
    const text = isCut
      ? `w=${edge.weight} · ${flowStr}/${cap} · CORTE`
      : `w=${edge.weight} · ${flowStr}/${cap}`;

    const metrics = ctx.measureText(text);
    const padX = 6;
    const boxW = metrics.width + padX * 2;
    const boxH = 18;
    const bx = curve.mid.x - boxW * 0.5;
    const by = curve.mid.y - boxH * 0.5 - 12;

    ctx.fillStyle = isCut ? '#FEF2F2' : isDijkstra ? '#EFF6FF' : '#FBF9F5';
    ctx.strokeStyle = isCut ? '#DC2626' : isDijkstra ? '#2563EB' : '#B9B1A3';
    ctx.lineWidth = 1.25;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.fillStyle = isCut ? '#991B1B' : isDijkstra ? '#1D4ED8' : '#222428';
    ctx.fillText(text, curve.mid.x, by + boxH * 0.5 + 0.5);
  }

  // 4. Badges S* / T* junto a los nodos cuando existe red fuente -> mercado
  if (analysis.hasSourceAndMarket) {
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    for (const node of state.nodes) {
      if (!node.discovered) continue;
      const center = tileCenterPx(node.col, node.row, map.tileSize);
      const inS = analysis.minCutS.has(node.id);
      const badge = inS ? 'S*' : 'T*';
      const bx = center.x + 24;
      const by = center.y - 16;

      ctx.fillStyle = inS ? '#2563EB' : '#DC2626';
      ctx.fillRect(bx - 11, by - 8, 22, 16);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(badge, bx, by + 0.5);
    }
  }

  ctx.restore();
}
