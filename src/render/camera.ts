export interface Point2D {
  x: number;
  y: number;
}

export class Camera2D {
  x = 0;
  y = 0;
  zoom = 1;
  readonly minZoom = 0.22;
  readonly maxZoom = 2.4;

  fitWorld(worldWidth: number, worldHeight: number, viewWidth: number, viewHeight: number): void {
    const padX = 48;
    const padY = 128;
    const availW = Math.max(200, viewWidth - padX * 2);
    const availH = Math.max(200, viewHeight - padY * 2);
    const scale = Math.min(availW / worldWidth, availH / worldHeight);
    this.zoom = Math.max(this.minZoom, Math.min(1.35, scale));
    this.x = (viewWidth - worldWidth * this.zoom) * 0.5;
    this.y = (viewHeight - worldHeight * this.zoom) * 0.5;
  }

  screenToWorld(sx: number, sy: number): Point2D {
    return {
      x: (sx - this.x) / this.zoom,
      y: (sy - this.y) / this.zoom,
    };
  }

  worldToScreen(wx: number, wy: number): Point2D {
    return {
      x: wx * this.zoom + this.x,
      y: wy * this.zoom + this.y,
    };
  }

  panBy(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
  }

  zoomAtScreenPoint(factor: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    this.zoom = nextZoom;
    this.x = sx - before.x * this.zoom;
    this.y = sy - before.y * this.zoom;
  }
}
