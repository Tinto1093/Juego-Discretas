import { type EdgeId, type NodeId } from '../core/graph';
import { NODE_SPECS } from '../simulation/constants';
import { canPlaceEdge, canPlaceNode, getNodeById } from '../simulation/engine';
import { computeEdgeMetrics, getBiomeBonusForNode, getCell, getMushroomSpecForTerrain, tileCenterPx } from '../simulation/map';
import { isAltVisionActive, type GameState, type SimNode } from '../simulation/state';
import { renderAltOverlay } from './altOverlay';
import type { Camera2D, Point2D } from './camera';
import {
  buildEdgeCurves,
  distanceToQuadBezier,
  evalQuadBezier,
  type EdgeCurve,
} from './geometry';
import type { SpriteId, SpriteRegistry } from './spriteRegistry';

export interface HoverState {
  cell: { col: number; row: number } | null;
  nodeId: NodeId | null;
  edgeId: EdgeId | null;
  worldPos: Point2D | null;
}

export class GameRenderer {
  private curves = new Map<EdgeId, EdgeCurve>();

  getEdgeCurves(): Map<EdgeId, EdgeCurve> {
    return this.curves;
  }

  hitTestEdge(worldX: number, worldY: number, thresholdPx = 12): EdgeId | null {
    let bestId: EdgeId | null = null;
    let bestDist = thresholdPx;
    for (const [edgeId, curve] of this.curves) {
      const d = distanceToQuadBezier(worldX, worldY, curve.p0, curve.cp, curve.p1);
      if (d < bestDist) {
        bestDist = d;
        bestId = edgeId;
      }
    }
    return bestId;
  }

  render(
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    camera: Camera2D,
    state: GameState,
    hover: HoverState,
    elapsedSec: number,
    sprites?: SpriteRegistry,
  ): void {
    const dpr = window.devicePixelRatio || 1;
    const viewW = canvas.clientWidth || canvas.width || 1000;
    const viewH = canvas.clientHeight || canvas.height || 700;
    if (canvas.width !== Math.round(viewW * dpr) || canvas.height !== Math.round(viewH * dpr)) {
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Fondo estilo papel Mini Metro
    ctx.fillStyle = '#F5F2EB';
    ctx.fillRect(0, 0, viewW, viewH);

    // Transformación de cámara
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    this.curves = buildEdgeCurves(
      state.nodes.filter((n) => n.discovered),
      state.edges,
      state.map.tileSize,
    );

    this.drawMap(ctx, state, sprites);
    this.drawEdges(ctx, state, hover, elapsedSec);
    this.drawBuildPreview(ctx, state, hover);
    this.drawNodes(ctx, state, hover, sprites);

    if (isAltVisionActive(state)) {
      renderAltOverlay(ctx, state, this.curves);
    }

    ctx.restore();
  }

  private drawMap(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    sprites?: SpriteRegistry,
  ): void {
    const { map } = state;
    const ts = map.tileSize;
    const worldW = map.cols * ts;
    const worldH = map.rows * ts;

    // Marco limpio del tablero
    ctx.fillStyle = '#FAF8F3';
    ctx.fillRect(0, 0, worldW, worldH);

    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.cols; col++) {
        const cell = map.cells[row][col];
        const x = col * ts;
        const y = row * ts;

        if (sprites) {
          const tileSpriteId: SpriteId =
            cell.terrain === 'forest'
              ? 'tile_forest'
              : cell.terrain === 'desert'
                ? 'tile_desert'
                : cell.terrain === 'swamp'
                  ? 'tile_swamp'
                  : cell.terrain === 'mountain'
                    ? 'tile_mountain'
                    : cell.terrain === 'road'
                      ? 'tile_path'
                      : 'tile_grass';

          const spriteAlpha =
            cell.terrain === 'meadow'
              ? 0.42
              : cell.terrain === 'desert'
                ? 0.52
                : cell.terrain === 'forest'
                  ? 0.46
                  : 0.48;

          sprites.drawSprite(ctx, tileSpriteId, x, y, ts, ts, { alpha: spriteAlpha });
        } else if (cell.terrain === 'meadow') {
          ctx.fillStyle = '#E4EED6';
          ctx.fillRect(x, y, ts, ts);
        } else if (cell.terrain === 'forest') {
          ctx.fillStyle = '#E2EDE0';
          ctx.fillRect(x, y, ts, ts);
          // Micro-árbol minimalista
          ctx.fillStyle = '#9BB899';
          ctx.beginPath();
          ctx.arc(x + ts * 0.32, y + ts * 0.36, 3.2, 0, Math.PI * 2);
          ctx.arc(x + ts * 0.68, y + ts * 0.66, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (cell.terrain === 'desert') {
          ctx.fillStyle = '#EEDCB3';
          ctx.fillRect(x, y, ts, ts);
        } else if (cell.terrain === 'swamp') {
          ctx.fillStyle = '#CBD9D2';
          ctx.fillRect(x, y, ts, ts);
          // Achurado sutil
          ctx.strokeStyle = '#9EB5AB';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 8, y + ts - 8);
          ctx.lineTo(x + ts - 8, y + 8);
          ctx.stroke();
        }
      }
    }

    // Grilla sutil
    ctx.strokeStyle = '#E6E0D4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = 0; col <= map.cols; col++) {
      const x = col * ts;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldH);
    }
    for (let row = 0; row <= map.rows; row++) {
      const y = row * ts;
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
    }
    ctx.stroke();

    // Borde exterior
    ctx.strokeStyle = '#CFC7B8';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, worldW, worldH);
  }

  private drawEdges(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    hover: HoverState,
    elapsedSec: number,
  ): void {
    const { analysis } = state;

    for (const edge of state.edges) {
      const curve = this.curves.get(edge.id);
      if (!curve) continue;

      const flow = analysis.edgeFlows.get(edge.id) ?? 0;
      const ratio = edge.capacity > 0 ? flow / edge.capacity : 0;
      const isSaturated = analysis.saturatedEdgeIds.has(edge.id);
      const isHoveredForDelete =
        state.activeTool === 'delete' && hover.edgeId === edge.id;

      let strokeColor = '#A59E92';
      let lineWidth = 4.5;

      if (isHoveredForDelete) {
        strokeColor = '#DC2626';
        lineWidth = 7;
      } else if (isSaturated) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 6);
        strokeColor = '#D93838';
        lineWidth = 6.5 + pulse * 1.6;
      } else if (ratio >= 0.7) {
        strokeColor = '#D97706';
        lineWidth = 6;
      } else if (flow > 0) {
        strokeColor = '#2D7D5B';
        lineWidth = 5.5;
      }

      // Halo blanco tipo Mini Metro para separar cruces
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#FAF8F3';
      ctx.lineWidth = lineWidth + 4;
      ctx.beginPath();
      ctx.moveTo(curve.p0.x, curve.p0.y);
      ctx.quadraticCurveTo(curve.cp.x, curve.cp.y, curve.p1.x, curve.p1.y);
      ctx.stroke();

      // Trazo principal
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(curve.p0.x, curve.p0.y);
      ctx.quadraticCurveTo(curve.cp.x, curve.cp.y, curve.p1.x, curve.p1.y);
      ctx.stroke();

      // Flecha direccional en el punto medio
      ctx.save();
      ctx.translate(curve.mid.x, curve.mid.y);
      ctx.rotate(curve.midAngle);
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Lotes animados recorriendo la arista si tiene flujo positivo
      if (flow > 0 && !state.paused) {
        const count = Math.max(1, Math.min(4, Math.ceil(flow / 3.5)));
        const speed = (0.34 * state.speedMultiplier) / Math.max(0.7, Math.sqrt(edge.weight));
        for (let i = 0; i < count; i++) {
          const t = (elapsedSec * speed + i / count) % 1;
          const pos = evalQuadBezier(curve.p0, curve.cp, curve.p1, t);
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  private drawBuildPreview(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    hover: HoverState,
  ): void {
    const tool = state.activeTool;

    if (tool === 'source' || tool === 'dryer' || tool === 'packer') {
      if (!hover.cell) return;
      const check = canPlaceNode(state, tool, hover.cell.col, hover.cell.row);
      const center = tileCenterPx(hover.cell.col, hover.cell.row, state.map.tileSize);

      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = check.ok ? NODE_SPECS[tool].accentColor : '#DC2626';
      ctx.fillStyle = check.ok ? '#FFFFFF' : '#FEE2E2';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(center.x, center.y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = check.ok ? '#222428' : '#991B1B';
      ctx.fillText(NODE_SPECS[tool].shortLabel, center.x, center.y);

      const cell = getCell(state.map, hover.cell.col, hover.cell.row);
      let pillLabel: string | null = null;
      if (check.ok && cell) {
        if (tool === 'source') {
          const mushroom = getMushroomSpecForTerrain(cell.terrain);
          const formatFactor = Number.isInteger(mushroom.transportWeightFactor)
            ? mushroom.transportWeightFactor.toFixed(1)
            : String(mushroom.transportWeightFactor);
          pillLabel = `Hongo ${mushroom.name} · ${mushroom.baseQuality}% cal · Peso ×${formatFactor}`;
        } else {
          const biome = getBiomeBonusForNode(cell.terrain, tool);
          pillLabel = biome.label;
        }
      }

      if (pillLabel) {
        ctx.globalAlpha = 1;
        ctx.font = '600 10.5px system-ui, sans-serif';
        const bw = ctx.measureText(pillLabel).width + 12;
        const bx = center.x - bw * 0.5;
        const by = center.y - 38;
        ctx.fillStyle = tool === 'source' ? '#ECFDF5' : '#FFFBEB';
        ctx.strokeStyle = tool === 'source' ? '#2D7D5B' : '#D97706';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bw, 18);
        ctx.strokeRect(bx, by, bw, 18);
        ctx.fillStyle = tool === 'source' ? '#065F46' : '#92400E';
        ctx.fillText(pillLabel, center.x, by + 9.5);
      }
      ctx.restore();
      return;
    }

    if (tool === 'trail' && state.selectedEdgeStartNodeId) {
      const fromNode = getNodeById(state, state.selectedEdgeStartNodeId);
      if (!fromNode) return;
      const p0 = tileCenterPx(fromNode.col, fromNode.row, state.map.tileSize);
      const targetNode = hover.nodeId ? getNodeById(state, hover.nodeId) : undefined;
      const p1 = targetNode
        ? tileCenterPx(targetNode.col, targetNode.row, state.map.tileSize)
        : hover.worldPos;
      if (!p1) return;

      let valid = true;
      let pillText = 'Elige destino';

      if (targetNode) {
        const check = canPlaceEdge(state, fromNode.id, targetNode.id, 'trail');
        valid = check.ok;
        if (check.ok) {
          pillText = `$${check.cost}`;
        } else {
          pillText = check.reason ?? 'Inválido';
        }
      } else if (hover.cell) {
        const originTerrain =
          fromNode.kind === 'source'
            ? getCell(state.map, fromNode.col, fromNode.row)?.terrain
            : undefined;
        const m = computeEdgeMetrics(
          state.map,
          { col: fromNode.col, row: fromNode.row },
          hover.cell,
          'trail',
          originTerrain,
        );
        pillText = `~$${m.buildCost}`;
      }

      ctx.save();
      ctx.strokeStyle = valid ? '#2D7D5B' : '#DC2626';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Pill informativa cerca del cursor
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const w = ctx.measureText(pillText).width + 14;
      const bx = p1.x - w * 0.5;
      const by = p1.y - 34;
      ctx.fillStyle = valid ? '#FBF9F5' : '#FEF2F2';
      ctx.strokeStyle = valid ? '#2D7D5B' : '#DC2626';
      ctx.lineWidth = 1.5;
      ctx.fillRect(bx, by, w, 20);
      ctx.strokeRect(bx, by, w, 20);
      ctx.fillStyle = valid ? '#222428' : '#991B1B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, p1.x, by + 10.5);
      ctx.restore();
    }
  }

  private drawNodes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    hover: HoverState,
    sprites?: SpriteRegistry,
  ): void {
    for (const node of state.nodes) {
      if (!node.discovered) continue;
      const center = tileCenterPx(node.col, node.row, state.map.tileSize);
      const isEdgeStart = state.selectedEdgeStartNodeId === node.id;
      const isNodeSelected = state.selectedNodeId === node.id;
      const isCurrentLocation = state.currentNodeId === node.id;
      const isHovered = hover.nodeId === node.id;
      const isDeleteHover = state.activeTool === 'delete' && isHovered && !node.fixed;

      const cell = node.kind === 'source' ? getCell(state.map, node.col, node.row) : undefined;
      const varietySublabel = cell ? getMushroomSpecForTerrain(cell.terrain).name : undefined;

      this.drawNodeGlyph(
        ctx,
        node,
        center,
        isEdgeStart,
        isNodeSelected,
        isCurrentLocation,
        isHovered,
        isDeleteHover,
        varietySublabel,
        sprites,
      );
    }
  }

  private drawNodeGlyph(
    ctx: CanvasRenderingContext2D,
    node: SimNode,
    center: Point2D,
    isEdgeStart: boolean,
    isNodeSelected: boolean,
    isCurrentLocation: boolean,
    isHovered: boolean,
    isDeleteHover: boolean,
    varietySublabel?: string,
    sprites?: SpriteRegistry,
  ): void {
    const spec = NODE_SPECS[node.kind];
    const border = isDeleteHover ? '#DC2626' : isCurrentLocation ? '#0F766E' : '#222428';
    const isHighlighted = isEdgeStart || isNodeSelected;
    const r = isHovered || isHighlighted || node.fixed ? 18 : 16;

    ctx.save();

    if (isEdgeStart || isNodeSelected || isCurrentLocation) {
      ctx.strokeStyle = isEdgeStart ? '#2563EB' : isNodeSelected ? '#10B981' : '#0F766E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(center.x, center.y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;

    if (node.kind === 'source') {
      ctx.beginPath();
      ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!sprites) {
        ctx.fillStyle = spec.accentColor;
        ctx.beginPath();
        ctx.arc(center.x, center.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.kind === 'dryer') {
      ctx.beginPath();
      ctx.moveTo(center.x, center.y - r - 2);
      ctx.lineTo(center.x + r + 2, center.y);
      ctx.lineTo(center.x, center.y + r + 2);
      ctx.lineTo(center.x - r - 2, center.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (!sprites) {
        ctx.fillStyle = spec.accentColor;
        ctx.beginPath();
        ctx.arc(center.x, center.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.kind === 'packer') {
      const size = r * 1.75;
      const x = center.x - size * 0.5;
      const y = center.y - size * 0.5;
      ctx.fillRect(x, y, size, size);
      ctx.strokeRect(x, y, size, size);

      if (!sprites) {
        ctx.fillStyle = spec.accentColor;
        ctx.fillRect(center.x - 4.5, center.y - 4.5, 9, 9);
      }
    } else {
      ctx.beginPath();
      ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!sprites) {
        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(center.x, center.y, r - 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (sprites) {
      const nodeSpriteId: SpriteId =
        node.environmentKind === 'town'
          ? 'node_house'
          : node.kind === 'source'
            ? 'node_farm'
            : node.kind === 'dryer'
              ? 'node_dryer'
              : node.kind === 'packer'
                ? 'node_packer'
                : 'node_post_market';
      const iconSize = r * 1.25;
      sprites.drawSprite(
        ctx,
        nodeSpriteId,
        center.x - iconSize * 0.5,
        center.y - iconSize * 0.5,
        iconSize,
        iconSize,
      );
    }

    if (isCurrentLocation) {
      const badge = 'AQUÍ';
      ctx.font = '800 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      const bw = ctx.measureText(badge).width + 8;
      const bx = center.x - bw * 0.5;
      const by = center.y - r - 20;
      ctx.fillStyle = '#0F766E';
      ctx.fillRect(bx, by, bw, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, center.x, by + 7.5);
    } else if (node.qualityLevel > 0 || node.capacityLevel > 0) {
      // Indicador compacto recto de mejoras interiores del nodo
      const lvlText =
        node.kind === 'market'
          ? `Nv.${node.qualityLevel}`
          : `Nv.${node.qualityLevel}/${node.capacityLevel}`;
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      const bw = ctx.measureText(lvlText).width + 8;
      const bx = center.x - bw * 0.5;
      const by = center.y - r - 18;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(bx, by, bw, 14);
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lvlText, center.x, by + 7.5);
    }

    // Etiqueta limpia bajo el nodo
    ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#222428';
    ctx.fillText(node.label, center.x, center.y + r + 5);

    if (varietySublabel) {
      ctx.font = '600 9px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#4B5563';
      ctx.fillText(varietySublabel, center.x, center.y + r + 18);
    }

    if (isHovered && !isDeleteHover) {
      ctx.font = '600 9px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#0F766E';
      const hintOffsetY = varietySublabel ? r + 30 : r + 18;
      ctx.fillText('[E] / Doble clic: Entrar', center.x, center.y + hintOffsetY);
    }

    ctx.restore();
  }
}
