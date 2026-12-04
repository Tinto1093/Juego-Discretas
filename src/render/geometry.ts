import type { EdgeId } from '../core/graph';
import { tileCenterPx } from '../simulation/map';
import type { SimEdge, SimNode } from '../simulation/state';
import type { Point2D } from './camera';

export interface EdgeCurve {
  edge: SimEdge;
  p0: Point2D;
  cp: Point2D;
  p1: Point2D;
  mid: Point2D;
  midAngle: number;
}

export function evalQuadBezier(p0: Point2D, cp: Point2D, p1: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y,
  };
}

export function tangentQuadBezier(p0: Point2D, cp: Point2D, p1: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: 2 * mt * (cp.x - p0.x) + 2 * t * (p1.x - cp.x),
    y: 2 * mt * (cp.y - p0.y) + 2 * t * (p1.y - cp.y),
  };
}

export function distanceToQuadBezier(
  px: number,
  py: number,
  p0: Point2D,
  cp: Point2D,
  p1: Point2D,
): number {
  const samples = 16;
  let minDist = Infinity;
  let prev = p0;

  for (let i = 1; i <= samples; i++) {
    const curr = evalQuadBezier(p0, cp, p1, i / samples);
    const dist = distanceToSegment(px, py, prev, curr);
    if (dist < minDist) minDist = dist;
    prev = curr;
  }
  return minDist;
}

function distanceToSegment(px: number, py: number, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = px - a.x;
  const wy = py - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(px - a.x, py - a.y);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const projX = a.x + t * vx;
  const projY = a.y + t * vy;
  return Math.hypot(px - projX, py - projY);
}

export function buildEdgeCurves(
  nodes: SimNode[],
  edges: SimEdge[],
  tileSize: number,
): Map<EdgeId, EdgeCurve> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const groups = new Map<string, SimEdge[]>();

  for (const edge of edges) {
    const key = edge.from < edge.to ? `${edge.from}__${edge.to}` : `${edge.to}__${edge.from}`;
    const list = groups.get(key) ?? [];
    list.push(edge);
    groups.set(key, list);
  }

  const curves = new Map<EdgeId, EdgeCurve>();

  for (const group of groups.values()) {
    const count = group.length;
    group.forEach((edge, idx) => {
      const fromNode = nodeMap.get(edge.from);
      const toNode = nodeMap.get(edge.to);
      if (!fromNode || !toNode) return;

      const p0 = tileCenterPx(fromNode.col, fromNode.row, tileSize);
      const p1 = tileCenterPx(toNode.col, toNode.row, tileSize);

      // Dirección canónica del grupo para que paralelas y antiparalelas no se superpongan
      const canonicalFrom = edge.from < edge.to ? p0 : p1;
      const canonicalTo = edge.from < edge.to ? p1 : p0;
      const dx = canonicalTo.x - canonicalFrom.x;
      const dy = canonicalTo.y - canonicalFrom.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      const offsetStep = count <= 2 ? 22 : 20;
      const centeredIndex = idx - (count - 1) / 2;
      const offset = centeredIndex * offsetStep;

      const cp: Point2D = {
        x: (p0.x + p1.x) * 0.5 + nx * offset,
        y: (p0.y + p1.y) * 0.5 + ny * offset,
      };
      const mid = evalQuadBezier(p0, cp, p1, 0.5);
      const tang = tangentQuadBezier(p0, cp, p1, 0.5);

      curves.set(edge.id, {
        edge,
        p0,
        cp,
        p1,
        mid,
        midAngle: Math.atan2(tang.y, tang.x),
      });
    });
  }

  return curves;
}
