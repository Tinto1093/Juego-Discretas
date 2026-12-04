import {
  aggregateDagEffects,
  canUnlockDagNode,
  type DagNode,
  type DagUnlockCheck,
} from '../core/graph';

export type WebBranchId = 'tienda_ux' | 'opsec_cripto' | 'logistica_grafos';

export type WebUpgradeEffects = {
  priceBonus?: number;
  shippingDiscountPct?: number;
  qualityRetentionBonus?: number;
  reputationGainBonus?: number;
  complaintDampening?: number;
  flowCapacityBonus?: number;
  demandBonus?: number;
};

export type WebUpgradeNode = DagNode<WebUpgradeEffects> & {
  branch: WebBranchId;
  tier: 1 | 2 | 3;
  description: string;
};

export interface WebBranchMeta {
  id: WebBranchId;
  name: string;
  accentColor: string;
}

export const WEB_BRANCH_META: Record<WebBranchId, WebBranchMeta> = {
  tienda_ux: {
    id: 'tienda_ux',
    name: 'Tienda / UX',
    accentColor: '#2563EB',
  },
  opsec_cripto: {
    id: 'opsec_cripto',
    name: 'OpSec / Cripto',
    accentColor: '#7C3AED',
  },
  logistica_grafos: {
    id: 'logistica_grafos',
    name: 'Logística / Grafos',
    accentColor: '#2D7D5B',
  },
};

export const WEB_DAG_NODES: WebUpgradeNode[] = [
  {
    id: 'ux_catalog',
    label: 'Catálogo limpio',
    branch: 'tienda_ux',
    tier: 1,
    cost: 45,
    prerequisites: [],
    effects: { priceBonus: 1.5, reputationGainBonus: 0.1 },
    description: 'Fotos reales y fichas claras de cada variedad colombiana.',
  },
  {
    id: 'ux_reviews',
    label: 'Reseñas verificadas',
    branch: 'tienda_ux',
    tier: 2,
    cost: 80,
    prerequisites: ['ux_catalog'],
    effects: { priceBonus: 2.0, reputationGainBonus: 0.15, complaintDampening: 0.2 },
    description: 'Muestra reseñas reales de compradores y filtra reclamos falsos.',
  },
  {
    id: 'ux_gourmet',
    label: 'Portal Gourmet B2B',
    branch: 'tienda_ux',
    tier: 3,
    cost: 140,
    prerequisites: ['ux_reviews', 'log_routing'],
    effects: { priceBonus: 3.5, demandBonus: 5, reputationGainBonus: 0.2 },
    description: 'Suscripción directa para restaurantes con pedidos recurrentes.',
  },
  {
    id: 'op_alias',
    label: 'Alias y guías discretas',
    branch: 'opsec_cripto',
    tier: 1,
    cost: 50,
    prerequisites: [],
    effects: { complaintDampening: 0.15, shippingDiscountPct: 0.1 },
    description: 'Etiquetado neutro para reducir inspecciones y devoluciones.',
  },
  {
    id: 'op_pgp',
    label: 'Pedidos cifrados PGP',
    branch: 'opsec_cripto',
    tier: 2,
    cost: 90,
    prerequisites: ['op_alias'],
    effects: { priceBonus: 1.5, shippingDiscountPct: 0.15, reputationGainBonus: 0.1 },
    description: 'Confirmación privada con clientes frecuentes y menor costo de despacho.',
  },
  {
    id: 'op_escrow',
    label: 'Custodia Escrow',
    branch: 'opsec_cripto',
    tier: 3,
    cost: 135,
    prerequisites: ['op_pgp', 'ux_catalog'],
    effects: { priceBonus: 2.5, qualityRetentionBonus: 5 },
    description: 'Pago garantizado contra entrega verificada en destino.',
  },
  {
    id: 'log_routing',
    label: 'Ruteo inteligente',
    branch: 'logistica_grafos',
    tier: 1,
    cost: 55,
    prerequisites: [],
    effects: { shippingDiscountPct: 0.15, qualityRetentionBonus: 5 },
    description: 'Evita tramos húmedos y reduce el tiempo de tránsito.',
  },
  {
    id: 'log_packaging',
    label: 'Sellado al vacío',
    branch: 'logistica_grafos',
    tier: 2,
    cost: 95,
    prerequisites: ['log_routing'],
    effects: { qualityRetentionBonus: 10, flowCapacityBonus: 2 },
    description: 'Empaque compacto que protege la textura y amplía capacidad por envío.',
  },
  {
    id: 'log_coldchain',
    label: 'Cadena térmica',
    branch: 'logistica_grafos',
    tier: 2,
    cost: 110,
    prerequisites: ['log_routing', 'op_alias'],
    effects: { qualityRetentionBonus: 12, priceBonus: 1.5 },
    description: 'Conserva frescura y aroma durante rutas largas de montaña.',
  },
  {
    id: 'log_automesh',
    label: 'Malla de despacho',
    branch: 'logistica_grafos',
    tier: 3,
    cost: 160,
    prerequisites: ['log_packaging', 'log_coldchain'],
    effects: { flowCapacityBonus: 5, shippingDiscountPct: 0.2, qualityRetentionBonus: 8 },
    description: 'Sincroniza secaderos y empaques para maximizar flujo sin merma.',
  },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeWebEffects(
  unlockedIds: ReadonlySet<string> | readonly string[],
): Required<WebUpgradeEffects> {
  const raw = aggregateDagEffects(WEB_DAG_NODES, unlockedIds);

  return {
    priceBonus: raw.priceBonus ?? 0,
    shippingDiscountPct: clamp(raw.shippingDiscountPct ?? 0, 0, 0.65),
    qualityRetentionBonus: raw.qualityRetentionBonus ?? 0,
    reputationGainBonus: raw.reputationGainBonus ?? 0,
    complaintDampening: clamp(raw.complaintDampening ?? 0, 0, 0.75),
    flowCapacityBonus: raw.flowCapacityBonus ?? 0,
    demandBonus: raw.demandBonus ?? 0,
  };
}

export function canUnlockWebNode(
  unlockedIds: ReadonlySet<string> | readonly string[],
  nodeId: string,
  budget?: number,
): DagUnlockCheck {
  return canUnlockDagNode(WEB_DAG_NODES, unlockedIds, nodeId, budget);
}
