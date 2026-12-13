export type SpriteId =
  // Terreno (7)
  | 'tile_grass'
  | 'tile_path'
  | 'tile_forest'
  | 'tile_desert'
  | 'tile_swamp'
  | 'tile_water'
  | 'tile_mountain'
  // Personajes (4)
  | 'char_player'
  | 'char_carlitos'
  | 'char_pollito'
  | 'npc_police'
  // Edificios / Nodos (6)
  | 'node_house'
  | 'node_farm'
  | 'node_dryer'
  | 'node_packer'
  | 'node_post_market'
  | 'node_restaurant'
  | 'node_restaurant_wide'
  // Ítems y props (3)
  | 'item_mushroom_raw'
  | 'item_mushroom_packed'
  | 'prop_fountain';

export type ExtraSpriteId =
  | 'tile_grass_v1'
  | 'tile_grass_v2'
  | 'tile_path_v1'
  | 'tile_water_v1'
  | 'building_player_house'
  | 'building_carlitos_house'
  | 'building_police_station'
  | 'building_post_office'
  | 'building_cafe'
  | 'building_apartments'
  | 'building_workshop'
  | 'building_shop_warm'
  | 'building_shop_cool'
  | 'building_restaurant_open';

export type AnySpriteId = SpriteId | ExtraSpriteId;

export const EXTRA_SPRITE_IDS: readonly ExtraSpriteId[] = [
  'tile_grass_v1',
  'tile_grass_v2',
  'tile_path_v1',
  'tile_water_v1',
  'building_player_house',
  'building_carlitos_house',
  'building_police_station',
  'building_post_office',
  'building_cafe',
  'building_apartments',
  'building_workshop',
  'building_shop_warm',
  'building_shop_cool',
  'building_restaurant_open',
] as const;

const EXTRA_FALLBACK: Record<ExtraSpriteId, SpriteId> = {
  tile_grass_v1: 'tile_grass',
  tile_grass_v2: 'tile_grass',
  tile_path_v1: 'tile_path',
  tile_water_v1: 'tile_water',
  building_player_house: 'node_house',
  building_carlitos_house: 'node_house',
  building_police_station: 'node_post_market',
  building_post_office: 'node_post_market',
  building_cafe: 'node_house',
  building_apartments: 'node_house',
  building_workshop: 'node_dryer',
  building_shop_warm: 'node_house',
  building_shop_cool: 'node_packer',
  building_restaurant_open: 'node_restaurant_wide',
};

export const SPRITE_IDS: readonly SpriteId[] = [
  'tile_grass',
  'tile_path',
  'tile_forest',
  'tile_desert',
  'tile_swamp',
  'tile_water',
  'tile_mountain',
  'char_player',
  'char_carlitos',
  'char_pollito',
  'npc_police',
  'node_house',
  'node_farm',
  'node_dryer',
  'node_packer',
  'node_post_market',
  'node_restaurant',
  'node_restaurant_wide',
  'item_mushroom_raw',
  'item_mushroom_packed',
  'prop_fountain',
] as const;

export interface SpriteDrawOptions {
  frame?: number;
  flipX?: boolean;
  alpha?: number;
}

const SPRITE_FRAME_COUNT: Partial<Record<AnySpriteId, number>> = {
  char_player: 4,
  npc_police: 4,
  char_carlitos: 2,
  char_pollito: 2,
  prop_fountain: 2,
};

export class SpriteRegistry {
  private readonly images = new Map<AnySpriteId, HTMLImageElement>();
  private readonly loaded = new Set<AnySpriteId>();
  private readonly failed = new Set<AnySpriteId>();
  private preloaded = false;

  preloadAll(): void {
    if (this.preloaded) return;
    if (typeof Image === 'undefined') return;

    this.preloaded = true;
    const allIds: readonly AnySpriteId[] = [...SPRITE_IDS, ...EXTRA_SPRITE_IDS];
    for (const id of allIds) {
      const img = new Image();
      img.onload = () => {
        this.loaded.add(id);
        this.failed.delete(id);
      };
      img.onerror = () => {
        this.failed.add(id);
        this.loaded.delete(id);
      };
      img.src = `./sprites/${id}.png`;
      this.images.set(id, img);
    }
  }

  hasLoadedSprite(id: AnySpriteId): boolean {
    if (this.failed.has(id)) return false;
    const img = this.images.get(id);
    if (!img) return false;
    return this.loaded.has(id) || (img.complete && img.naturalWidth > 0);
  }

  drawSprite(
    ctx: CanvasRenderingContext2D,
    id: AnySpriteId,
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: SpriteDrawOptions,
  ): void {
    if (this.hasLoadedSprite(id)) {
      const img = this.images.get(id)!;
      const expectedFrames = SPRITE_FRAME_COUNT[id] ?? 1;
      const natW = img.naturalWidth || w;
      const natH = img.naturalHeight || h;
      const frameCount =
        expectedFrames > 1 && natW >= expectedFrames * natH ? expectedFrames : 1;
      const frameW = natW / frameCount;
      const frameH = natH;
      const rawFrame = Math.floor(opts?.frame ?? 0);
      const frameIdx = ((rawFrame % frameCount) + frameCount) % frameCount;
      const sx = frameIdx * frameW;

      let dx = Math.round(x);
      let dy = Math.round(y);
      let dw = Math.round(w);
      let dh = Math.round(h);

      // Nunca estirar sprites no-tile; ajustar a múltiplo entero cuando quepa >= 1x
      if (!id.startsWith('tile_') && frameW > 0 && frameH > 0) {
        const rawScale = Math.min(w / frameW, h / frameH);
        const scale = rawScale >= 1 ? Math.floor(rawScale) : rawScale;
        dw = Math.max(1, Math.round(frameW * scale));
        dh = Math.max(1, Math.round(frameH * scale));
        dx = Math.round(x + (w - dw) * 0.5);
        const bottomAligned =
          id.startsWith('char_') ||
          id.startsWith('npc_') ||
          id.startsWith('building_') ||
          id === 'node_restaurant_wide';
        dy = bottomAligned ? Math.round(y + (h - dh)) : Math.round(y + (h - dh) * 0.5);
      }

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (opts?.alpha !== undefined) {
        ctx.globalAlpha = opts.alpha;
      }
      if (opts?.flipX) {
        ctx.translate(dx + dw, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(img, sx, 0, frameW, frameH, 0, 0, dw, dh);
      } else {
        ctx.drawImage(img, sx, 0, frameW, frameH, dx, dy, dw, dh);
      }
      ctx.restore();
      return;
    }

    const fallbackId: SpriteId = id in EXTRA_FALLBACK ? EXTRA_FALLBACK[id as ExtraSpriteId] : (id as SpriteId);
    this.drawPlaceholder(ctx, fallbackId, x, y, w, h, opts);
  }

  drawPlaceholder(
    ctx: CanvasRenderingContext2D,
    id: SpriteId,
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: SpriteDrawOptions,
  ): void {
    ctx.save();
    if (opts?.alpha !== undefined) {
      ctx.globalAlpha = opts.alpha;
    }
    if (opts?.flipX) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }

    const ux = w / 16;
    const uy = h / 16;
    const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(gx * ux, gy * uy, gw * ux, gh * uy);
    };
    const frame = Math.floor(opts?.frame ?? 0);

    switch (id) {
      case 'tile_grass':
        this.drawGrassTile(px);
        break;
      case 'tile_path':
        this.drawPathTile(px);
        break;
      case 'tile_forest':
        this.drawForestTile(px);
        break;
      case 'tile_desert':
        this.drawDesertTile(px);
        break;
      case 'tile_swamp':
        this.drawSwampTile(px);
        break;
      case 'tile_water':
        this.drawWaterTile(px);
        break;
      case 'tile_mountain':
        this.drawMountainTile(px);
        break;
      case 'char_player':
        this.drawPlayerChar(px, frame);
        break;
      case 'char_carlitos':
        this.drawCarlitosChar(px, frame);
        break;
      case 'char_pollito':
        this.drawPollitoChar(px, frame);
        break;
      case 'npc_police':
        this.drawPoliceNpc(px);
        break;
      case 'node_house':
        this.drawHouseNode(px);
        break;
      case 'node_farm':
        this.drawFarmNode(px);
        break;
      case 'node_dryer':
        this.drawDryerNode(px);
        break;
      case 'node_packer':
        this.drawPackerNode(px);
        break;
      case 'node_post_market':
        this.drawPostMarketNode(px);
        break;
      case 'node_restaurant':
        this.drawRestaurantNode(px);
        break;
      case 'node_restaurant_wide':
        this.drawWideRestaurantNode(ctx, w, h);
        break;
      case 'item_mushroom_raw':
        this.drawRawMushroom(px);
        break;
      case 'item_mushroom_packed':
        this.drawPackedMushroom(px);
        break;
      case 'prop_fountain':
        this.drawFountainProp(px, frame);
        break;
    }

    ctx.restore();
  }

  private drawGrassTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#8BB878');
    px(1, 2, 2, 1, '#9CC98A');
    px(10, 1, 3, 1, '#7CA869');
    px(3, 5, 1, 2, '#6A9758');
    px(4, 6, 1, 1, '#A4D191');
    px(12, 6, 1, 2, '#6A9758');
    px(13, 5, 1, 2, '#A4D191');
    px(7, 9, 2, 1, '#7CA869');
    px(2, 12, 1, 2, '#6A9758');
    px(9, 13, 2, 1, '#A4D191');
    px(13, 12, 1, 1, '#E9F2C9');
  }

  private drawPathTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#C7B698');
    // Cobblestone grid
    px(1, 1, 6, 4, '#DDD0B8');
    px(8, 1, 7, 4, '#D4C5AA');
    px(1, 6, 4, 4, '#D4C5AA');
    px(6, 6, 5, 4, '#E3D7C1');
    px(12, 6, 3, 4, '#CFBF9F');
    px(1, 11, 7, 4, '#E0D3BC');
    px(9, 11, 6, 4, '#D4C5AA');
    // Pebble highlights
    px(2, 2, 2, 1, '#EFE6D5');
    px(7, 7, 2, 1, '#EFE6D5');
    px(10, 12, 2, 1, '#B3A182');
  }

  private drawForestTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#5D8A56');
    // Back tree
    px(9, 2, 4, 2, '#34683E');
    px(8, 4, 6, 4, '#2A5533');
    px(10, 8, 2, 3, '#5C3D24');
    // Foreground tree
    px(4, 3, 4, 2, '#4A854E');
    px(3, 5, 6, 4, '#386E41');
    px(2, 8, 8, 3, '#2B5934');
    px(5, 11, 2, 4, '#6B4423');
    // Highlights & undergrowth
    px(5, 4, 2, 1, '#68A366');
    px(12, 13, 2, 2, '#467346');
  }

  private drawDesertTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#E6CFA0');
    // Warm sand dunes
    px(1, 3, 7, 2, '#DFC085');
    px(8, 6, 7, 2, '#D8B675');
    px(2, 10, 8, 2, '#DFC085');
    px(1, 2, 5, 1, '#F2DFB8');
    px(9, 5, 5, 1, '#F2DFB8');
    // Small desert cactus & pebbles
    px(12, 10, 2, 4, '#6E8F4E');
    px(11, 11, 1, 2, '#6E8F4E');
    px(14, 11, 1, 1, '#6E8F4E');
    px(4, 13, 2, 1, '#B8955A');
  }

  private drawSwampTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#6E7F6D');
    // Murky water pool
    px(2, 5, 9, 5, '#4A6863');
    px(4, 4, 6, 7, '#4A6863');
    px(4, 6, 5, 2, '#5B7E78');
    px(5, 7, 2, 1, '#7CA19A');
    // Reeds and moss tufts
    px(12, 2, 1, 4, '#8A9C62');
    px(13, 3, 1, 3, '#72844F');
    px(2, 12, 3, 2, '#576856');
    px(11, 12, 3, 2, '#829460');
  }

  private drawWaterTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#387FB4');
    px(0, 0, 16, 2, '#4790C7');
    px(2, 4, 5, 1, '#84C5EF');
    px(9, 6, 4, 1, '#5EA5D9');
    px(4, 10, 6, 1, '#9BD4F7');
    px(11, 12, 3, 1, '#5EA5D9');
    px(1, 13, 3, 1, '#2D6B9B');
  }

  private drawMountainTile(px: PixelFn): void {
    px(0, 0, 16, 16, '#7E7B75');
    // Mountain pyramid
    px(6, 2, 4, 2, '#F3F0EA');
    px(5, 4, 6, 2, '#E5E1D8');
    px(4, 6, 8, 3, '#9B9790');
    px(2, 9, 12, 5, '#837F78');
    // Shadow side
    px(8, 6, 4, 3, '#63605A');
    px(9, 9, 5, 5, '#54514C');
    px(1, 13, 14, 2, '#6A6761');
  }

  private drawPlayerChar(px: PixelFn, frame: number): void {
    const stride = ((frame % 4) + 4) % 4;
    const bob = stride === 1 || stride === 3 ? -1 : 0;
    const leftLegY = stride === 1 ? 12 : 13;
    const rightLegY = stride === 3 ? 12 : 13;

    // Cap & visor
    px(5, 2 + bob, 6, 2, '#DC2626');
    px(4, 3 + bob, 8, 1, '#991B1B');
    // Head & eyes
    px(5, 4 + bob, 6, 4, '#E8BA8B');
    px(6, 5 + bob, 1, 1, '#1E293B');
    px(9, 5 + bob, 1, 1, '#1E293B');
    // Jacket + strap
    px(4, 8 + bob, 8, 5, '#0F766E');
    px(7, 8 + bob, 2, 5, '#14B8A6');
    px(5, 8 + bob, 1, 4, '#F59E0B');
    // Arms
    px(3, 8 + bob + (stride === 3 ? -1 : 0), 1, 4, '#0D9488');
    px(12, 8 + bob + (stride === 1 ? -1 : 0), 1, 4, '#0D9488');
    // Legs / boots
    px(5, leftLegY, 2, 3, '#1E293B');
    px(9, rightLegY, 2, 3, '#1E293B');
    px(5, leftLegY + 2, 2, 1, '#451A03');
    px(9, rightLegY + 2, 2, 1, '#451A03');
  }

  private drawCarlitosChar(px: PixelFn, frame: number): void {
    const bob = Math.abs(frame) % 2 === 1 ? -1 : 0;

    // Cuerno y orejas de poni morada
    px(7, 0 + bob, 2, 1, '#FACC15');
    px(7, 1 + bob, 2, 1, '#C084FC');
    px(3, 1 + bob, 2, 2, '#6D28D9');
    px(11, 1 + bob, 2, 2, '#6D28D9');
    // Capucha morada + crin fucsia
    px(4, 2 + bob, 8, 2, '#7C3AED');
    px(9, 2 + bob, 2, 2, '#EC4899');
    px(3, 3 + bob, 1, 5, '#6D28D9');
    px(12, 3 + bob, 1, 5, '#6D28D9');
    // Cabello negro lacio y rasgos peruanos (piel cobriza/trigueña)
    px(4, 3 + bob, 5, 1, '#18181B');
    px(4, 4 + bob, 1, 2, '#18181B');
    px(11, 4 + bob, 1, 2, '#18181B');
    px(5, 4 + bob, 6, 4, '#C68652');
    px(5, 7 + bob, 6, 1, '#A96838');
    px(6, 5 + bob, 1, 1, '#1E293B');
    px(9, 5 + bob, 1, 1, '#1E293B');
    // Mameluco morado My Little Pony con pecho lila y estrella fucsia
    px(4, 8 + bob, 8, 5, '#7C3AED');
    px(6, 9 + bob, 4, 4, '#DDD6FE');
    px(7, 10 + bob, 2, 2, '#EC4899');
    px(6, 10 + bob, 4, 1, '#F472B6');
    // Mangas moradas y manos
    px(3, 8 + bob, 1, 3, '#7C3AED');
    px(12, 8 + bob, 1, 3, '#7C3AED');
    px(3, 11 + bob, 1, 1, '#C68652');
    px(12, 11 + bob, 1, 1, '#C68652');
    // Piernas moradas y pezuñas/botas oscuras
    px(5, 13, 2, 2, '#6D28D9');
    px(9, 13, 2, 2, '#6D28D9');
    px(5, 15, 2, 1, '#4C1D95');
    px(9, 15, 2, 1, '#4C1D95');
  }

  private drawPollitoChar(px: PixelFn, frame: number): void {
    const bob = Math.abs(frame) % 2 === 1 ? -1 : 0;

    // Campesino straw hat (#D97706)
    px(5, 1 + bob, 6, 2, '#D97706');
    px(2, 3 + bob, 12, 1, '#F59E0B');
    px(5, 2 + bob, 6, 1, '#92400E');
    // Straight dark hair & warm Asian skin (#F1C27D)
    px(4, 4 + bob, 8, 2, '#1C1917');
    px(5, 4 + bob, 6, 4, '#F1C27D');
    px(6, 5 + bob, 1, 1, '#1C1917');
    px(9, 5 + bob, 1, 1, '#1C1917');
    // Cream shirt & green farm apron (#2D7D5B)
    px(4, 8 + bob, 8, 5, '#F5F2EB');
    px(5, 8 + bob, 6, 5, '#2D7D5B');
    px(6, 10 + bob, 4, 2, '#1F5E43');
    // Arms & hands
    px(3, 8 + bob, 1, 3, '#F5F2EB');
    px(12, 8 + bob, 1, 3, '#F5F2EB');
    px(3, 11 + bob, 1, 1, '#F1C27D');
    px(12, 11 + bob, 1, 1, '#F1C27D');
    // Trousers & boots
    px(5, 13, 2, 2, '#334155');
    px(9, 13, 2, 2, '#334155');
    px(5, 15, 2, 1, '#451A03');
    px(9, 15, 2, 1, '#451A03');
  }

  private drawPoliceNpc(px: PixelFn): void {
    // Police cap + gold emblem
    px(5, 1, 6, 2, '#1E3A5F');
    px(4, 3, 8, 1, '#0F172A');
    px(7, 2, 2, 1, '#FBBF24');
    // Face
    px(5, 4, 6, 4, '#E0AC69');
    px(6, 5, 1, 1, '#0F172A');
    px(9, 5, 1, 1, '#0F172A');
    // Navy uniform + badge + belt
    px(4, 8, 8, 5, '#1E3A5F');
    px(5, 9, 2, 2, '#FBBF24');
    px(4, 12, 8, 1, '#0F172A');
    px(7, 12, 2, 1, '#CBD5E1');
    // Arms
    px(3, 8, 1, 4, '#172554');
    px(12, 8, 1, 4, '#172554');
    // Trousers & boots
    px(5, 13, 2, 3, '#172554');
    px(9, 13, 2, 3, '#172554');
  }

  private drawHouseNode(px: PixelFn): void {
    // Chimney
    px(11, 1, 2, 4, '#9A3412');
    // Terracotta pitched roof
    px(3, 2, 10, 2, '#C2410C');
    px(1, 4, 14, 3, '#EA580C');
    // Cream walls
    px(2, 7, 12, 8, '#F7F1E3');
    px(2, 14, 12, 1, '#D6C7B2');
    // Door & windows
    px(7, 10, 3, 5, '#78350F');
    px(9, 12, 1, 1, '#FBBF24');
    px(3, 9, 3, 3, '#93C5FD');
    px(11, 9, 2, 3, '#93C5FD');
  }

  private drawFarmNode(px: PixelFn): void {
    // Timber roof
    px(3, 2, 10, 2, '#78350F');
    px(1, 4, 14, 3, '#92400E');
    // Barn walls
    px(2, 7, 12, 7, '#E7DEC8');
    px(2, 7, 1, 7, '#A16207');
    px(13, 7, 1, 7, '#A16207');
    // Barn door
    px(6, 9, 4, 5, '#57321A');
    // Mushroom & foliage patch in front
    px(2, 14, 12, 2, '#4D7C0F');
    px(3, 13, 2, 1, '#CA8A04');
    px(11, 13, 2, 1, '#FDE047');
  }

  private drawDryerNode(px: PixelFn): void {
    // Exhaust pipe & steam
    px(11, 1, 2, 1, '#E2E8F0');
    px(10, 2, 2, 4, '#475569');
    // Metal roof
    px(2, 4, 12, 3, '#475569');
    // Warm amber-brick dehydrator body
    px(2, 7, 12, 8, '#D97706');
    px(2, 13, 12, 2, '#92400E');
    // Vent grille & status light
    px(4, 8, 5, 4, '#FEF3C7');
    px(4, 9, 5, 1, '#B45309');
    px(4, 11, 5, 1, '#B45309');
    px(11, 9, 2, 5, '#334155');
    px(11, 8, 1, 1, '#EF4444');
  }

  private drawPackerNode(px: PixelFn): void {
    // Blue-trimmed roof & header
    px(2, 3, 12, 2, '#1D4ED8');
    px(2, 5, 12, 2, '#2563EB');
    // Clean warehouse walls
    px(2, 7, 12, 8, '#E2E8F0');
    // Loading bay
    px(3, 9, 6, 6, '#334155');
    // Packed boxes visible at bay
    px(4, 12, 3, 3, '#C2956B');
    px(5, 12, 1, 3, '#FDE047');
    px(10, 11, 3, 4, '#B88658');
    px(10, 8, 3, 2, '#93C5FD');
  }

  private drawPostMarketNode(px: PixelFn): void {
    // Civic red roof
    px(2, 2, 12, 2, '#991B1B');
    px(1, 4, 14, 3, '#B91C1C');
    // Stone-cream building
    px(2, 7, 12, 8, '#F5F0E6');
    // Postal banner & envelope emblem
    px(4, 7, 8, 2, '#1D4ED8');
    px(7, 7, 2, 2, '#FBBF24');
    // Double entrance
    px(6, 10, 4, 5, '#60A5FA');
    px(7, 10, 2, 5, '#78350F');
    px(3, 10, 2, 3, '#93C5FD');
    px(11, 10, 2, 3, '#93C5FD');
  }

  private drawRestaurantNode(px: PixelFn): void {
    // Unfinished concrete/slate structure
    px(3, 3, 10, 3, '#64748B');
    px(2, 6, 12, 9, '#CBD5E1');
    px(3, 7, 10, 7, '#94A3B8');
    // Scaffolding frame
    px(2, 5, 1, 10, '#57534E');
    px(13, 5, 1, 10, '#57534E');
    // Construction hazard tape (#FACC15 & #18181B alternating stripes)
    for (let i = 0; i < 14; i += 2) {
      px(1 + i, 9, 1, 2, '#FACC15');
      px(2 + i, 9, 1, 2, '#18181B');
    }
    for (let i = 0; i < 12; i += 2) {
      px(2 + i, 12, 1, 1, '#18181B');
      px(3 + i, 12, 1, 1, '#FACC15');
    }
  }

  private drawWideRestaurantNode(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Cohesive 8x3 wide restaurant construction structure (32x12 virtual grid)
    const ux = w / 32;
    const uy = h / 12;
    const rect = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(gx * ux, gy * uy, gw * ux, gh * uy);
    };

    // Techo amplio de obra
    rect(2, 1, 28, 2, '#475569');
    rect(3, 2, 26, 1, '#64748B');
    // Fachada ancha de concreto y ventanales en obra
    rect(1, 3, 30, 8, '#CBD5E1');
    rect(2, 4, 28, 6, '#94A3B8');
    // Columnas / andamios verticales
    rect(1, 3, 1, 8, '#57534E');
    rect(10, 3, 1, 8, '#57534E');
    rect(21, 3, 1, 8, '#57534E');
    rect(30, 3, 1, 8, '#57534E');
    // Ventanas centrales oscuras sin vidrio aún
    rect(4, 5, 5, 3, '#334155');
    rect(12, 5, 8, 3, '#334155');
    rect(23, 5, 5, 3, '#334155');
    // Puerta doble central en obra
    rect(14, 8, 4, 3, '#78350F');
    // Cinta de precaución continua de lado a lado
    for (let i = 1; i < 31; i += 2) {
      rect(i, 7, 1, 1, '#FACC15');
      rect(i + 1, 7, 1, 1, '#18181B');
    }
  }

  private drawRawMushroom(px: PixelFn): void {
    // Cap (wild amber-brown with pale spots)
    px(5, 3, 6, 2, '#A16207');
    px(3, 5, 10, 3, '#CA8A04');
    px(5, 4, 2, 1, '#FEF3C7');
    px(9, 6, 2, 1, '#FEF3C7');
    px(4, 6, 1, 1, '#FDE68A');
    // Stem
    px(6, 8, 4, 5, '#E7DCC8');
    px(9, 8, 1, 5, '#CBBBA0');
    // Fresh moss / soil speck
    px(5, 13, 6, 1, '#4D7C0F');
    px(4, 12, 2, 1, '#65A30D');
  }

  private drawPackedMushroom(px: PixelFn): void {
    // Cardboard box isometric-style front + top
    px(3, 4, 10, 3, '#D6A87C');
    px(3, 7, 10, 7, '#B88658');
    px(11, 7, 2, 7, '#9C6B3F');
    // Tape strip
    px(7, 4, 2, 10, '#FEF08A');
    // White shipping label + emerald seal
    px(4, 9, 4, 3, '#FFFFFF');
    px(4, 10, 3, 1, '#1E293B');
    px(10, 8, 2, 2, '#2D7D5B');
  }

  private drawFountainProp(px: PixelFn, frame: number): void {
    const ripple = Math.abs(frame) % 2 === 1;
    // Borde exterior de piedra
    px(1, 1, 14, 14, '#94A3B8');
    px(2, 1, 12, 1, '#CBD5E1');
    px(1, 2, 1, 12, '#CBD5E1');
    px(2, 14, 12, 1, '#64748B');
    px(14, 2, 1, 12, '#64748B');

    // Espejo de agua
    px(2, 2, 12, 12, '#2B7BB9');
    px(3, 3, 10, 10, '#3898DB');

    // Ondas animadas
    px(ripple ? 3 : 4, 4, 3, 1, '#9BD8F8');
    px(ripple ? 10 : 9, 11, 3, 1, '#9BD8F8');
    px(4, ripple ? 10 : 11, 2, 1, '#BAE6FD');

    // Pedestal central y plato superior
    px(6, 6, 4, 4, '#CBD5E1');
    px(7, 7, 2, 2, '#E2E8F0');
    px(6, 9, 4, 1, '#64748B');

    // Chorro de agua central animado
    px(7, ripple ? 4 : 5, 2, 3, '#E0F2FE');
    px(ripple ? 6 : 7, 4, 1, 1, '#FFFFFF');
    px(ripple ? 9 : 8, 4, 1, 1, '#FFFFFF');
  }
}

type PixelFn = (gx: number, gy: number, gw: number, gh: number, color: string) => void;
