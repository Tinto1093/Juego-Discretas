import { type EdgeId, type EdgeKind, type NodeId } from '../core/graph';
import { NODE_SPECS } from '../simulation/constants';
import {
  canPlaceEdge,
  canPlaceNode,
  getEffectiveEdgeCapacity,
  getNodeById,
  isValidStageLink,
} from '../simulation/engine';
import {
  computeEdgeMetrics,
  extendOrthogonalPath,
  getBiomeBonusForNode,
  getCell,
  getMushroomSpecForTerrain,
  getTileStepWeight,
  tileCenterPx,
  type TileCoord,
} from '../simulation/map';
import { isAltVisionActive, type GameState, type SimNode } from '../simulation/state';
import { renderAltOverlay } from './altOverlay';
import type { Camera2D, Point2D } from './camera';
import {
  buildEdgeCurves,
  distanceToEdgeCurve,
  evalEdgeCurve,
  traceEdgeCurve,
  type EdgeCurve,
} from './geometry';
import type { AnySpriteId, SpriteId, SpriteRegistry } from './spriteRegistry';

export interface HoverState {
  cell: { col: number; row: number } | null;
  nodeId: NodeId | null;
  edgeId: EdgeId | null;
  worldPos: Point2D | null;
}

export class GameRenderer {
  private curves = new Map<EdgeId, EdgeCurve>();
  private cameraZoom = 1;

  private getZoomBoost(): number {
    return 1 / Math.max(0.45, Math.min(1, this.cameraZoom));
  }

  getEdgeCurves(): Map<EdgeId, EdgeCurve> {
    return this.curves;
  }

  hitTestEdge(worldX: number, worldY: number, thresholdPx = 12): EdgeId | null {
    let bestId: EdgeId | null = null;
    let bestDist = thresholdPx;
    for (const [edgeId, curve] of this.curves) {
      const d = distanceToEdgeCurve(worldX, worldY, curve);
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
    selectedEdgeId: EdgeId | null = null,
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
    this.cameraZoom = camera.zoom;
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    this.curves = buildEdgeCurves(
      state.nodes.filter((n) => n.discovered),
      state.edges,
      state.map.tileSize,
    );

    this.drawMap(ctx, state, sprites);
    this.drawEdges(ctx, state, hover, elapsedSec, selectedEdgeId);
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
        const h = Math.abs((col * 73 + row * 37 + col * row * 11) | 0);
        const grassId: AnySpriteId =
          h % 7 === 0 ? 'tile_grass_v2' : h % 3 === 0 ? 'tile_grass_v1' : 'tile_grass';

        if (sprites) {
          if (cell.terrain === 'forest') {
            sprites.drawSprite(ctx, grassId, x, y, ts, ts, { alpha: 0.58 });
            sprites.drawSprite(ctx, 'tile_forest', x, y, ts, ts, { alpha: 0.66 });
          } else {
            const tileSpriteId: AnySpriteId =
              cell.terrain === 'desert'
                ? 'tile_desert'
                : cell.terrain === 'swamp'
                  ? 'tile_swamp'
                  : cell.terrain === 'mountain'
                    ? 'tile_mountain'
                    : cell.terrain === 'road'
                      ? (h % 3 === 0 ? 'tile_path_v1' : 'tile_path')
                      : grassId;

            const spriteAlpha =
              cell.terrain === 'meadow'
                ? 0.58
                : cell.terrain === 'desert'
                  ? 0.64
                  : 0.66;

            sprites.drawSprite(ctx, tileSpriteId, x, y, ts, ts, { alpha: spriteAlpha });
          }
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

    // Grilla sutil para no tapar el arte del terreno
    ctx.strokeStyle = 'rgba(92, 82, 68, 0.16)';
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
    selectedEdgeId: EdgeId | null,
  ): void {
    const { analysis } = state;
    const altActive = isAltVisionActive(state);
    const kindShortNames: Record<EdgeKind, string> = {
      trail: 'Sendero',
      road: 'Carretera',
      bridge: 'Puente',
      drone: 'Dron',
    };

    for (const edge of state.edges) {
      const curve = this.curves.get(edge.id);
      if (!curve) continue;

      const flow = analysis.edgeFlows.get(edge.id) ?? 0;
      const effCap = getEffectiveEdgeCapacity(state, edge);
      const ratio = effCap > 0 ? flow / effCap : 0;
      const isSaturated = analysis.saturatedEdgeIds.has(edge.id);
      const isSelected = selectedEdgeId === edge.id;
      const isHovered = hover.edgeId === edge.id;
      const isHoveredForDelete = state.activeTool === 'delete' && isHovered;
      const isHoveredForSelect = state.activeTool === 'select' && isHovered && !isSelected;
      const isDamaged = edge.durability < 30;
      const isCritical = edge.durability <= 10;

      let strokeColor =
        edge.kind === 'road'
          ? '#475569'
          : edge.kind === 'bridge'
            ? '#0F766E'
            : edge.kind === 'drone'
              ? '#0284C7'
              : '#A59E92';
      let lineWidth =
        edge.kind === 'road'
          ? 7.5
          : edge.kind === 'bridge'
            ? 6.5
            : edge.kind === 'drone'
              ? 4
              : 4.5;

      if (isHoveredForDelete) {
        strokeColor = '#DC2626';
        lineWidth = 7.5;
      } else if (isCritical) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 7);
        strokeColor = '#DC2626';
        lineWidth += 1 + pulse * 1.4;
      } else if (isSaturated) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 6);
        strokeColor = '#D93838';
        lineWidth = Math.max(lineWidth, 6.5) + pulse * 1.5;
      } else if (isDamaged) {
        strokeColor = '#EA580C';
        lineWidth = Math.max(lineWidth, 5.5);
      } else if (ratio >= 0.7) {
        strokeColor = '#D97706';
        lineWidth = Math.max(lineWidth, 6);
      } else if (flow > 0) {
        strokeColor = edge.kind === 'drone' ? '#0EA5E9' : '#2D7D5B';
        lineWidth = Math.max(lineWidth, 5.5);
      }

      const traceCurve = (): void => {
        traceEdgeCurve(ctx, curve);
      };

      ctx.save();
      ctx.lineCap = edge.kind === 'drone' ? 'butt' : 'round';
      ctx.lineJoin = 'round';

      // Resaltado discreto de las casillas que recorre la ruta al seleccionarla o pasar el cursor
      if ((isSelected || isHovered) && edge.path && edge.path.length > 0) {
        const ts = state.map.tileSize;
        ctx.save();
        ctx.fillStyle = isHoveredForDelete
          ? 'rgba(220, 38, 38, 0.16)'
          : isSelected
            ? 'rgba(16, 185, 129, 0.18)'
            : 'rgba(15, 118, 110, 0.12)';
        ctx.strokeStyle = isHoveredForDelete
          ? 'rgba(220, 38, 38, 0.48)'
          : isSelected
            ? 'rgba(16, 185, 129, 0.55)'
            : 'rgba(15, 118, 110, 0.35)';
        ctx.lineWidth = 1.25;
        for (const step of edge.path) {
          ctx.fillRect(step.col * ts + 2, step.row * ts + 2, ts - 4, ts - 4);
          ctx.strokeRect(step.col * ts + 2, step.row * ts + 2, ts - 4, ts - 4);
        }
        ctx.restore();
      }

      // Halo de selección o hover en modo seleccionar
      if (isSelected || isHoveredForSelect) {
        ctx.strokeStyle = isSelected ? '#10B981' : 'rgba(15, 118, 110, 0.45)';
        ctx.lineWidth = lineWidth + (isSelected ? 10 : 7);
        traceCurve();
        ctx.stroke();
      }

      // Halo blanco tipo Mini Metro o borde de carretera/puente
      if (edge.kind === 'road') {
        ctx.strokeStyle = isDamaged ? '#F59E0B' : '#1E293B';
        ctx.lineWidth = lineWidth + 4.5;
        traceCurve();
        ctx.stroke();
      } else if (edge.kind === 'bridge') {
        ctx.strokeStyle = isDamaged ? '#F59E0B' : '#0F172A';
        ctx.lineWidth = lineWidth + 4;
        traceCurve();
        ctx.stroke();
      } else {
        ctx.strokeStyle = isDamaged ? 'rgba(245, 158, 11, 0.75)' : '#FAF8F3';
        ctx.lineWidth = lineWidth + 4;
        traceCurve();
        ctx.stroke();
      }

      // Trazo principal diferenciado por tipo de arista
      if (edge.kind === 'drone') {
        ctx.setLineDash([8, 5]);
      } else if (isDamaged && edge.kind === 'trail') {
        ctx.setLineDash([10, 4]);
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      traceCurve();
      ctx.stroke();
      ctx.setLineDash([]);

      // Detalles secundarios por tipo (línea vial discontinua / vigas de puente)
      if (edge.kind === 'road') {
        ctx.strokeStyle = isDamaged ? '#FDE68A' : '#F8FAFC';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 6]);
        traceCurve();
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (edge.kind === 'bridge') {
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = lineWidth + 1.5;
        ctx.setLineDash([2.5, 6]);
        traceCurve();
        ctx.stroke();
        ctx.setLineDash([]);
      }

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
          const pos = evalEdgeCurve(curve, t);
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, edge.kind === 'drone' ? 3.5 : 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Badge de durabilidad cuando está dañada o hovered/seleccionada
      if ((isHovered || isSelected || isDamaged) && !isHoveredForDelete) {
        const durPct = Math.max(0, Math.round(edge.durability));
        const showDetail = isHovered || isSelected;
        const badgeText = showDetail
          ? `${kindShortNames[edge.kind]} · ${durPct}%`
          : `! ${durPct}%`;

        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        const bw = ctx.measureText(badgeText).width + 10;
        const bh = 16;
        const bx = curve.mid.x - bw * 0.5;
        const by = altActive ? curve.mid.y + 10 : curve.mid.y - 24;

        ctx.fillStyle = isCritical ? '#FEF2F2' : isDamaged ? '#FFFBEB' : '#FBF9F5';
        ctx.strokeStyle = isCritical ? '#DC2626' : isDamaged ? '#D97706' : isSelected ? '#10B981' : '#64748B';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);

        ctx.fillStyle = isCritical ? '#991B1B' : isDamaged ? '#92400E' : '#1E293B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, curve.mid.x, by + bh * 0.5 + 0.5);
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
    const zoomBoost = this.getZoomBoost();

    if (tool === 'dryer' || tool === 'packer') {
      if (!hover.cell) return;
      const check = canPlaceNode(state, tool, hover.cell.col, hover.cell.row);
      const center = tileCenterPx(hover.cell.col, hover.cell.row, state.map.tileSize);
      const ghostR = 19 * zoomBoost;

      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = check.ok ? NODE_SPECS[tool].accentColor : '#DC2626';
      ctx.fillStyle = check.ok ? '#FFFFFF' : '#FEE2E2';
      ctx.lineWidth = 2.5 * zoomBoost;
      ctx.beginPath();
      ctx.arc(center.x, center.y, ghostR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = `700 ${Math.round(10.5 * zoomBoost)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = check.ok ? '#222428' : '#991B1B';
      ctx.fillText(NODE_SPECS[tool].shortLabel, center.x, center.y);

      const cell = getCell(state.map, hover.cell.col, hover.cell.row);
      let pillLabel: string | null = null;
      if (check.ok && cell) {
        const biome = getBiomeBonusForNode(cell.terrain, tool);
        pillLabel = biome.label;
      }

      if (pillLabel) {
        ctx.globalAlpha = 1;
        ctx.font = `600 ${Math.round(10.5 * zoomBoost)}px system-ui, sans-serif`;
        const padX = 12 * zoomBoost;
        const bh = 18 * zoomBoost;
        const bw = ctx.measureText(pillLabel).width + padX;
        const bx = center.x - bw * 0.5;
        const by = center.y - ghostR - bh - 6 * zoomBoost;
        ctx.fillStyle = '#FFFBEB';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 1.5 * zoomBoost;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = '#92400E';
        ctx.fillText(pillLabel, center.x, by + bh * 0.5 + 0.5);
      }
      ctx.restore();
      return;
    }

    if (tool === 'trail' && state.selectedEdgeStartNodeId) {
      const fromNode = getNodeById(state, state.selectedEdgeStartNodeId);
      if (!fromNode) return;
      const ts = state.map.tileSize;
      const basePath: TileCoord[] =
        state.draftEdgePath.length > 0
          ? state.draftEdgePath
          : [{ col: fromNode.col, row: fromNode.row }];

      const targetNode = hover.nodeId ? getNodeById(state, hover.nodeId) : undefined;
      const targetCell: TileCoord | null =
        targetNode && targetNode.id !== fromNode.id
          ? { col: targetNode.col, row: targetNode.row }
          : hover.cell;

      const previewPath: TileCoord[] = targetCell
        ? extendOrthogonalPath(state.map, basePath, targetCell)
        : basePath;

      const originTerrain =
        fromNode.kind === 'source'
          ? getCell(state.map, fromNode.col, fromNode.row)?.terrain
          : undefined;

      let valid = true;
      let pillText = 'Traza casillas hacia el destino';

      if (targetNode && targetNode.id !== fromNode.id) {
        const stageOk = isValidStageLink(fromNode.kind, targetNode.kind);
        if (!stageOk.ok) {
          valid = false;
          pillText = stageOk.reason ?? 'Etapa inválida';
        } else {
          const check = canPlaceEdge(state, fromNode.id, targetNode.id, 'trail', previewPath);
          valid = check.ok;
          pillText = check.ok
            ? `${previewPath.length} casillas · w=${check.weight} · $${check.cost}`
            : (check.reason ?? 'Inválido');
        }
      } else if (previewPath.length >= 2) {
        const tip = previewPath[previewPath.length - 1];
        const m = computeEdgeMetrics(
          state.map,
          { col: fromNode.col, row: fromNode.row },
          tip,
          'trail',
          originTerrain,
          previewPath,
        );
        valid = state.budget >= m.buildCost;
        pillText = `${previewPath.length} casillas · w=${m.weight} (~$${m.buildCost})`;
      }

      const anchoredKeys = new Set(
        basePath.map((c) => c.row * state.map.cols + c.col),
      );

      ctx.save();

      // 1. Casillas discretas del camino resaltadas una por una con su peso individual
      for (let i = 0; i < previewPath.length; i++) {
        const step = previewPath[i];
        const x = step.col * ts;
        const y = step.row * ts;
        const isAnchored = anchoredKeys.has(step.row * state.map.cols + step.col);

        ctx.fillStyle = valid
          ? isAnchored
            ? 'rgba(45, 125, 91, 0.28)'
            : 'rgba(45, 125, 91, 0.16)'
          : 'rgba(220, 38, 38, 0.22)';
        ctx.strokeStyle = valid
          ? isAnchored
            ? '#2D7D5B'
            : 'rgba(45, 125, 91, 0.72)'
          : '#DC2626';
        ctx.lineWidth = isAnchored ? 2 : 1.25;
        ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);
        ctx.strokeRect(x + 2, y + 2, ts - 4, ts - 4);

        const cell = getCell(state.map, step.col, step.row);
        if (cell && this.cameraZoom >= 0.45) {
          const tileW = getTileStepWeight(cell.terrain, 'trail');
          ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillStyle = valid ? '#064E3B' : '#991B1B';
          ctx.fillText(`+${tileW}`, x + ts - 5, y + 4);
        }
      }

      // 2. Polilínea ortogonal por los centros de las casillas trazadas
      if (previewPath.length >= 2) {
        ctx.strokeStyle = valid ? '#2D7D5B' : '#DC2626';
        ctx.lineWidth = 4;
        ctx.lineJoin = 'round';
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        const startPx = tileCenterPx(previewPath[0].col, previewPath[0].row, ts);
        ctx.moveTo(startPx.x, startPx.y);
        for (let i = 1; i < previewPath.length; i++) {
          const pt = tileCenterPx(previewPath[i].col, previewPath[i].row, ts);
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Pill informativa cerca del extremo del trazo
      const lastStep = previewPath[previewPath.length - 1];
      const anchorPx = targetNode
        ? tileCenterPx(targetNode.col, targetNode.row, ts)
        : hover.worldPos ?? tileCenterPx(lastStep.col, lastStep.row, ts);

      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const w = ctx.measureText(pillText).width + 14;
      const bx = anchorPx.x - w * 0.5;
      const by = anchorPx.y - 36;
      ctx.fillStyle = valid ? '#FBF9F5' : '#FEF2F2';
      ctx.strokeStyle = valid ? '#2D7D5B' : '#DC2626';
      ctx.lineWidth = 1.5;
      ctx.fillRect(bx, by, w, 20);
      ctx.strokeRect(bx, by, w, 20);
      ctx.fillStyle = valid ? '#222428' : '#991B1B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, anchorPx.x, by + 10.5);
      ctx.restore();
    }
  }

  private drawNodes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    hover: HoverState,
    sprites?: SpriteRegistry,
  ): void {
    const zoomBoost = this.getZoomBoost();
    for (const node of state.nodes) {
      if (!node.discovered) continue;
      const center = tileCenterPx(node.col, node.row, state.map.tileSize);
      const isEdgeStart = state.selectedEdgeStartNodeId === node.id;
      const isNodeSelected = state.selectedNodeId === node.id;
      const isCurrentLocation = state.currentNodeId === node.id;
      const isHovered = hover.nodeId === node.id;
      const isDeleteHover = state.activeTool === 'delete' && isHovered && !node.fixed;
      const isFixedDeleteHover = state.activeTool === 'delete' && isHovered && Boolean(node.fixed);

      const cell = node.kind === 'source' ? getCell(state.map, node.col, node.row) : undefined;
      const varietySublabel = cell ? getMushroomSpecForTerrain(cell.terrain).name : undefined;

      this.drawNodeGlyph(
        ctx,
        node,
        center,
        zoomBoost,
        isEdgeStart,
        isNodeSelected,
        isCurrentLocation,
        isHovered,
        isDeleteHover,
        isFixedDeleteHover,
        varietySublabel,
        sprites,
      );
    }
  }

  private drawFarmSilhouette(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    border: string,
    accentColor: string,
    zoomBoost: number,
  ): void {
    const w = r * 2.15;
    const h = r * 1.85;
    const left = cx - w * 0.5;
    const top = cy - h * 0.48;

    // Fondo de finca rural (pradera + cielo claro)
    ctx.fillStyle = '#F7F5EE';
    ctx.fillRect(left, top, w, h);

    // Zona de pradera / huerta inferior
    const plotY = top + h * 0.54;
    const plotH = h * 0.46;
    ctx.fillStyle = '#BBF7D0';
    ctx.fillRect(left, plotY, w, plotH);

    // Surcos de cultivo de hongos a la derecha
    const bedX = cx - w * 0.02;
    const bedW = w * 0.46;
    ctx.fillStyle = '#57321A';
    ctx.fillRect(bedX, plotY + plotH * 0.14, bedW, plotH * 0.24);
    ctx.fillRect(bedX, plotY + plotH * 0.52, bedW, plotH * 0.24);

    // Pequeños hongos en las filas
    const capR = Math.max(1.5, r * 0.09);
    for (let i = 0; i < 3; i++) {
      const mx = bedX + bedW * (0.2 + i * 0.3);
      ctx.fillStyle = i % 2 === 0 ? '#F8FAFC' : '#FACC15';
      ctx.beginPath();
      ctx.arc(mx, plotY + plotH * 0.22, capR, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = i % 2 === 0 ? '#FACC15' : accentColor;
      ctx.beginPath();
      ctx.arc(mx, plotY + plotH * 0.60, capR, Math.PI, 0);
      ctx.fill();
    }

    // Acento de granja (silo / tanque verde) al fondo derecho
    const siloW = w * 0.22;
    const siloH = h * 0.38;
    const siloX = left + w * 0.68;
    const siloY = top + h * 0.22;
    ctx.fillStyle = accentColor;
    ctx.fillRect(siloX, siloY, siloW, siloH);
    ctx.fillStyle = '#1F5E43';
    ctx.beginPath();
    ctx.arc(siloX + siloW * 0.5, siloY, siloW * 0.5, Math.PI, 0);
    ctx.fill();

    // Granero rural con techo a dos aguas (gable roof) a la izquierda
    const barnW = w * 0.48;
    const barnX = left + w * 0.07;
    const roofPeakY = top + h * 0.04;
    const eaveY = top + h * 0.38;
    const barnBottomY = plotY + plotH * 0.36;

    // Paredes del granero
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(barnX + barnW * 0.08, eaveY, barnW * 0.84, barnBottomY - eaveY);

    // Techo a dos aguas
    ctx.fillStyle = '#B91C1C';
    ctx.beginPath();
    ctx.moveTo(barnX + barnW * 0.5, roofPeakY);
    ctx.lineTo(barnX + barnW * 1.04, eaveY + r * 0.06);
    ctx.lineTo(barnX - barnW * 0.04, eaveY + r * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7F1D1D';
    ctx.lineWidth = 1.4 * zoomBoost;
    ctx.stroke();

    // Puerta del granero con travesaño
    const doorW = barnW * 0.42;
    const doorH = (barnBottomY - eaveY) * 0.68;
    const doorX = barnX + barnW * 0.5 - doorW * 0.5;
    const doorY = barnBottomY - doorH;
    ctx.fillStyle = '#57321A';
    ctx.fillRect(doorX, doorY, doorW, doorH);
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1 * zoomBoost;
    ctx.strokeRect(doorX, doorY, doorW, doorH);

    // Cerca frontal de madera sobre la parcela
    const fenceY = top + h - Math.max(4, r * 0.22);
    ctx.fillStyle = '#92400E';
    ctx.fillRect(left, fenceY, w, Math.max(2, r * 0.1));
    const postW = Math.max(2.5, r * 0.12);
    for (let i = 0; i <= 4; i++) {
      const px = left + (w - postW) * (i / 4);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(px, fenceY - r * 0.12, postW, r * 0.28);
    }

    // Marco exterior de la ficha
    ctx.strokeStyle = border;
    ctx.lineWidth = 2.8 * zoomBoost;
    ctx.strokeRect(left, top, w, h);
  }

  private drawNodeGlyph(
    ctx: CanvasRenderingContext2D,
    node: SimNode,
    center: Point2D,
    zoomBoost: number,
    isEdgeStart: boolean,
    isNodeSelected: boolean,
    isCurrentLocation: boolean,
    isHovered: boolean,
    isDeleteHover: boolean,
    isFixedDeleteHover: boolean,
    varietySublabel?: string,
    sprites?: SpriteRegistry,
  ): void {
    const spec = NODE_SPECS[node.kind];
    const border = isDeleteHover
      ? '#DC2626'
      : isFixedDeleteHover
        ? '#64748B'
        : isCurrentLocation
          ? '#0F766E'
          : '#261C1A';
    const isHighlighted = isEdgeStart || isNodeSelected;
    const baseR = isHovered || isHighlighted || node.fixed ? 21 : 19;
    const r = baseR * zoomBoost;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Sombra suave bajo el nodo
    ctx.fillStyle = 'rgba(38, 28, 26, 0.14)';
    if (node.kind === 'source') {
      ctx.fillRect(center.x - r * 1.07 + 2, center.y - r * 0.88 + 4, r * 2.15, r * 1.85);
    } else if (node.kind === 'packer') {
      const sz = r * 1.75;
      ctx.fillRect(center.x - sz * 0.5 + 2, center.y - sz * 0.5 + 4, sz, sz);
    } else {
      ctx.beginPath();
      ctx.arc(center.x + 1.5, center.y + 3, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isEdgeStart || isNodeSelected || isCurrentLocation) {
      ctx.strokeStyle = isEdgeStart ? '#2563EB' : isNodeSelected ? '#10B981' : '#0F766E';
      ctx.lineWidth = 2.5 * zoomBoost;
      ctx.beginPath();
      ctx.arc(center.x, center.y, r + 6 * zoomBoost, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isFixedDeleteHover) {
      ctx.save();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2 * zoomBoost;
      ctx.setLineDash([4 * zoomBoost, 3 * zoomBoost]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, r + (isCurrentLocation ? 9 : 6) * zoomBoost, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = border;
    ctx.lineWidth = 3 * zoomBoost;

    if (node.kind === 'source') {
      this.drawFarmSilhouette(ctx, center.x, center.y, r, border, spec.accentColor, zoomBoost);
    } else if (node.kind === 'dryer') {
      ctx.beginPath();
      ctx.moveTo(center.x, center.y - r - 2 * zoomBoost);
      ctx.lineTo(center.x + r + 2 * zoomBoost, center.y);
      ctx.lineTo(center.x, center.y + r + 2 * zoomBoost);
      ctx.lineTo(center.x - r - 2 * zoomBoost, center.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (!sprites) {
        ctx.fillStyle = spec.accentColor;
        ctx.beginPath();
        ctx.arc(center.x, center.y, 4.5 * zoomBoost, 0, Math.PI * 2);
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
        const inner = 9 * zoomBoost;
        ctx.fillRect(center.x - inner * 0.5, center.y - inner * 0.5, inner, inner);
      }
    } else {
      ctx.beginPath();
      ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!sprites) {
        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 2.5 * zoomBoost;
        ctx.beginPath();
        ctx.arc(center.x, center.y, r - 6 * zoomBoost, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (sprites && node.kind !== 'source') {
      const nodeSpriteId: SpriteId =
        node.environmentKind === 'town'
          ? 'node_house'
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
      ctx.font = `800 ${Math.round(9 * zoomBoost)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const bw = ctx.measureText(badge).width + 8 * zoomBoost;
      const bh = 14 * zoomBoost;
      const bx = center.x - bw * 0.5;
      const by = center.y - r - 20 * zoomBoost;
      ctx.fillStyle = '#0F766E';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, center.x, by + bh * 0.5 + 0.5);
    } else if (node.qualityLevel > 0 || node.capacityLevel > 0) {
      // Indicador compacto recto de mejoras interiores del nodo
      const lvlText =
        node.kind === 'market'
          ? `Nv.${node.qualityLevel}`
          : `Nv.${node.qualityLevel}/${node.capacityLevel}`;
      ctx.font = `700 ${Math.round(9 * zoomBoost)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const bw = ctx.measureText(lvlText).width + 8 * zoomBoost;
      const bh = 14 * zoomBoost;
      const bx = center.x - bw * 0.5;
      const by = center.y - r - 18 * zoomBoost;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lvlText, center.x, by + bh * 0.5 + 0.5);
    }

    // Etiqueta limpia bajo el nodo con halo sutil para legibilidad a cualquier zoom
    const labelY = center.y + r + 5 * zoomBoost;
    ctx.font = `700 ${Math.round(11 * zoomBoost)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(250, 248, 243, 0.9)';
    ctx.lineWidth = 3.5 * zoomBoost;
    ctx.strokeText(node.label, center.x, labelY);
    ctx.fillStyle = '#222428';
    ctx.fillText(node.label, center.x, labelY);

    if (varietySublabel) {
      const subY = center.y + r + 19 * zoomBoost;
      ctx.font = `600 ${Math.round(9.5 * zoomBoost)}px system-ui, -apple-system, sans-serif`;
      ctx.strokeStyle = 'rgba(250, 248, 243, 0.88)';
      ctx.lineWidth = 2.8 * zoomBoost;
      ctx.strokeText(varietySublabel, center.x, subY);
      ctx.fillStyle = '#4B5563';
      ctx.fillText(varietySublabel, center.x, subY);
    }

    if (isFixedDeleteHover) {
      const lockBadge = 'Fijo · No borrable';
      ctx.font = `700 ${Math.round(10 * zoomBoost)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const bw = ctx.measureText(lockBadge).width + 12 * zoomBoost;
      const bh = 18 * zoomBoost;
      const bx = center.x - bw * 0.5;
      const by = center.y - r - (isCurrentLocation ? 40 : 24) * zoomBoost;
      ctx.fillStyle = '#F1F5F9';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.5 * zoomBoost;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lockBadge, center.x, by + bh * 0.5 + 0.5);
    }

    if (isHovered && !isDeleteHover && !isFixedDeleteHover) {
      ctx.font = `600 ${Math.round(9.5 * zoomBoost)}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = '#0F766E';
      const hintOffsetY = varietySublabel ? r + 32 * zoomBoost : r + 20 * zoomBoost;
      ctx.fillText('[E] / Doble clic: Entrar', center.x, center.y + hintOffsetY);
    }

    ctx.restore();
  }
}
