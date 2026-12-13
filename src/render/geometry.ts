import type { EdgeId } from '../core/graph';
import { tileCenterPx } from '../simulation/map';
import type { SimEdge, SimNode } from '../simulation/state';
import type { Point2D } from './camera';

export interface EdgeCurve {
  edge: SimEdge;
  points: Point2D[];
  segmentLengths: number[];
  totalLength: number;
  p0: Point2D;
  p1: Point2D;
  mid: Point2D;
  midAngle: number;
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

export function traceEdgeCurve(ctx: CanvasRenderingContext2D, curve: EdgeCurve): void {
  const pts = curve.points;
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
}

export function evalEdgeCurve(curve: EdgeCurve, t: number): Point2D {
  const pts = curve.points;
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1 || curve.totalLength <= 1e-6) return pts[0];

  const clamped = Math.max(0, Math.min(1, t));
  let targetDist = clamped * curve.totalLength;

  for (let i = 0; i < curve.segmentLengths.length; i++) {
    const segLen = curve.segmentLengths[i];
    if (targetDist <= segLen || i === curve.segmentLengths.length - 1) {
      const localT = segLen <= 1e-6 ? 0 : Math.min(1, targetDist / segLen);
      const a = pts[i];
      const b = pts[i + 1];
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
      };
    }
    targetDist -= segLen;
  }

  return pts[pts.length - 1];
}

function evalMidpointAndAngle(
  points: Point2D[],
  segmentLengths: number[],
  totalLength: number,
): { mid: Point2D; midAngle: number } {
  if (points.length === 0) {
    return { mid: { x: 0, y: 0 }, midAngle: 0 };
  }
  if (points.length === 1 || totalLength <= 1e-6) {
    return { mid: points[0], midAngle: 0 };
  }

  let half = totalLength * 0.5;
  for (let i = 0; i < segmentLengths.length; i++) {
    const segLen = segmentLengths[i];
    if (half <= segLen || i === segmentLengths.length - 1) {
      const a = points[i];
      const b = points[i + 1];
      const localT = segLen <= 1e-6 ? 0 : Math.min(1, half / segLen);
      return {
        mid: {
          x: a.x + (b.x - a.x) * localT,
          y: a.y + (b.y - a.y) * localT,
        },
        midAngle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    half -= segLen;
  }

  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    mid: last,
    midAngle: Math.atan2(last.y - prev.y, last.x - prev.x),
  };
}

export function distanceToEdgeCurve(px: number, py: number, curve: EdgeCurve): number {
  const pts = curve.points;
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0].x, py - pts[0].y);

  let minDist = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distanceToSegment(px, py, pts[i], pts[i + 1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function offsetOrthogonalPolyline(rawPoints: Point2D[], offset: number): Point2D[] {
  if (rawPoints.length < 2 || Math.abs(offset) <= 1e-4) {
    return rawPoints;
  }

  const normals: Point2D[] = [];
  for (let i = 0; i < rawPoints.length - 1; i++) {
    const dx = rawPoints[i + 1].x - rawPoints[i].x;
    const dy = rawPoints[i + 1].y - rawPoints[i].y;
    const len = Math.hypot(dx, dy) || 1;
    normals.push({ x: -dy / len, y: dx / len });
  }

  const shifted: Point2D[] = [];
  for (let i = 0; i < rawPoints.length; i++) {
    if (i === 0) {
      shifted.push({
        x: rawPoints[0].x + normals[0].x * offset,
        y: rawPoints[0].y + normals[0].y * offset,
      });
    } else if (i === rawPoints.length - 1) {
      const nLast = normals[normals.length - 1];
      shifted.push({
        x: rawPoints[i].x + nLast.x * offset,
        y: rawPoints[i].y + nLast.y * offset,
      });
    } else {
      const nPrev = normals[i - 1];
      const nNext = normals[i];
      const sameDir =
        Math.abs(nPrev.x - nNext.x) < 0.05 && Math.abs(nPrev.y - nNext.y) < 0.05;
      const ox = sameDir ? nNext.x : nPrev.x + nNext.x;
      const oy = sameDir ? nNext.y : nPrev.y + nNext.y;
      shifted.push({
        x: rawPoints[i].x + ox * offset,
        y: rawPoints[i].y + oy * offset,
      });
    }
  }
  return shifted;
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

      const basePoints: Point2D[] =
        edge.path && edge.path.length >= 2
          ? edge.path.map((step) => tileCenterPx(step.col, step.row, tileSize))
          : [
              tileCenterPx(fromNode.col, fromNode.row, tileSize),
              tileCenterPx(toNode.col, toNode.row, tileSize),
            ];

      const offsetStep = count <= 2 ? 11 : 9;
      const centeredIndex = idx - (count - 1) / 2;
      const sign = edge.from < edge.to ? 1 : -1;
      const offset = centeredIndex * offsetStep * sign;

      const points = offsetOrthogonalPolyline(basePoints, offset);
      const segmentLengths: number[] = [];
      let totalLength = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
        segmentLengths.push(len);
        totalLength += len;
      }

      const { mid, midAngle } = evalMidpointAndAngle(points, segmentLengths, totalLength);
      const p0 = points[0];
      const p1 = points[points.length - 1];

      curves.set(edge.id, {
        edge,
        points,
        segmentLengths,
        totalLength,
        p0,
        p1,
        mid,
        midAngle,
      });
    });
  }

  return curves;
}
