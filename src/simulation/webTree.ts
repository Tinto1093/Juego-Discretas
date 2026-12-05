import {
  aggregateDagEffects,
  canUnlockDagNode,
  type DagNode,
  type DagUnlockCheck,
} from '../core/graph';

export type WebBranchId =
  | 'web_clearnet'
  | 'fin_lavado'
  | 'opsec_cripto'
  | 'logistica_grafos';

export type WebUpgradeEffects = {
  priceBonus?: number;
  shippingDiscountPct?: number;
  qualityRetentionBonus?: number;
  reputationGainBonus?: number;
  complaintDampening?: number;
  flowCapacityBonus?: number;
  demandBonus?: number;
  suspicionReduction?: number;
};

export type WebUpgradeNode = DagNode<WebUpgradeEffects> & {
  branch: WebBranchId;
  tier: 1 | 2 | 3 | 4 | 5;
  description: string;
};

export interface WebBranchMeta {
  id: WebBranchId;
  name: string;
  accentColor: string;
}

export const WEB_BRANCH_META: Record<WebBranchId, WebBranchMeta> = {
  web_clearnet: {
    id: 'web_clearnet',
    name: 'Dark Web → Web Normal',
    accentColor: '#2563EB',
  },
  fin_lavado: {
    id: 'fin_lavado',
    name: 'Cripto y Lavado',
    accentColor: '#D97706',
  },
  opsec_cripto: {
    id: 'opsec_cripto',
    name: 'Anonimato / OpSec',
    accentColor: '#7C3AED',
  },
  logistica_grafos: {
    id: 'logistica_grafos',
    name: 'Logística / Red',
    accentColor: '#2D7D5B',
  },
};

export const WEB_DAG_NODES: WebUpgradeNode[] = [
  // Nivel 1 (nacen de MyShrooms .onion v0.1)
  {
    id: 'ux_catalog',
    label: 'Catálogo .onion',
    branch: 'web_clearnet',
    tier: 1,
    cost: 45,
    prerequisites: [],
    effects: { priceBonus: 1.5, reputationGainBonus: 0.1 },
    description: 'Fotos reales y fichas claras de hongos en la tienda oculta.',
  },
  {
    id: 'ml_wallets',
    label: 'Billeteras Cripto',
    branch: 'fin_lavado',
    tier: 1,
    cost: 50,
    prerequisites: [],
    effects: { priceBonus: 1.5, suspicionReduction: 0.08 },
    description: 'Acepta pagos en cripto para dejar de cobrar todo en efectivo.',
  },
  {
    id: 'op_alias',
    label: 'Alias y Guías',
    branch: 'opsec_cripto',
    tier: 1,
    cost: 50,
    prerequisites: [],
    effects: { complaintDampening: 0.12, shippingDiscountPct: 0.08, suspicionReduction: 0.08 },
    description: 'Remitentes falsos y empaque neutro en los buzones del pueblo.',
  },
  {
    id: 'log_routing',
    label: 'Ruteo Inteligente',
    branch: 'logistica_grafos',
    tier: 1,
    cost: 55,
    prerequisites: [],
    effects: { shippingDiscountPct: 0.12, qualityRetentionBonus: 5 },
    description: 'Evita tramos húmedos y reduce el costo de transporte.',
  },

  // Nivel 2
  {
    id: 'ux_reviews',
    label: 'Foro y Reseñas',
    branch: 'web_clearnet',
    tier: 2,
    cost: 80,
    prerequisites: ['ux_catalog'],
    effects: { priceBonus: 2.0, reputationGainBonus: 0.15, complaintDampening: 0.15 },
    description: 'Sistema de calificaciones estilo MyDrugs que dispara la confianza.',
  },
  {
    id: 'ml_mixer',
    label: 'Mezclador Cripto',
    branch: 'fin_lavado',
    tier: 2,
    cost: 95,
    prerequisites: ['ml_wallets'],
    effects: { priceBonus: 1.5, suspicionReduction: 0.12 },
    description: 'Divide transacciones en micro-cuentas antes de bajar a pesos.',
  },
  {
    id: 'op_pgp',
    label: 'Pedidos PGP',
    branch: 'opsec_cripto',
    tier: 2,
    cost: 90,
    prerequisites: ['op_alias'],
    effects: { priceBonus: 1.5, shippingDiscountPct: 0.1, suspicionReduction: 0.1 },
    description: 'Direcciones cifradas de extremo a extremo para cada comprador.',
  },
  {
    id: 'log_coldchain',
    label: 'Cadena Térmica',
    branch: 'logistica_grafos',
    tier: 2,
    cost: 110,
    prerequisites: ['log_routing', 'op_alias'],
    effects: { qualityRetentionBonus: 12, priceBonus: 1.5 },
    description: 'Conserva frescura y aroma en rutas largas.',
  },
  {
    id: 'log_packaging',
    label: 'Sellado al Vacío',
    branch: 'logistica_grafos',
    tier: 2,
    cost: 95,
    prerequisites: ['log_routing'],
    effects: { qualityRetentionBonus: 10, flowCapacityBonus: 2 },
    description: 'Empaque compacto que protege la textura y amplía capacidad.',
  },

  // Nivel 3
  {
    id: 'cw_mirrors',
    label: 'Espejos y CDN',
    branch: 'web_clearnet',
    tier: 3,
    cost: 125,
    prerequisites: ['ux_reviews'],
    effects: { demandBonus: 4, priceBonus: 2.0 },
    description: 'Enlaces espejo rápidos listos para soportar tráfico masivo.',
  },
  {
    id: 'ml_microfachadas',
    label: 'Locales Fachada',
    branch: 'fin_lavado',
    tier: 3,
    cost: 145,
    prerequisites: ['ml_mixer'],
    effects: { priceBonus: 2.5, suspicionReduction: 0.12 },
    description: 'Facturación simulada con puestos de empanadas y café de origen.',
  },
  {
    id: 'op_escrow',
    label: 'Custodia Escrow',
    branch: 'opsec_cripto',
    tier: 3,
    cost: 135,
    prerequisites: ['op_pgp', 'ux_catalog'],
    effects: { priceBonus: 2.0, qualityRetentionBonus: 5, reputationGainBonus: 0.1 },
    description: 'Retiene el pago hasta confirmar entrega sin estafas.',
  },
  {
    id: 'log_automesh',
    label: 'Malla de Despacho',
    branch: 'logistica_grafos',
    tier: 3,
    cost: 160,
    prerequisites: ['log_packaging', 'log_coldchain'],
    effects: { flowCapacityBonus: 4, shippingDiscountPct: 0.15, qualityRetentionBonus: 8 },
    description: 'Sincroniza secaderos y empaques para maximizar flujo sin merma.',
  },

  // Nivel 4 (Hitos mayores de la serie)
  {
    id: 'cw_clearnet',
    label: 'Salto a Web Normal',
    branch: 'web_clearnet',
    tier: 4,
    cost: 190,
    prerequisites: ['cw_mirrors', 'op_escrow'],
    effects: { demandBonus: 8, priceBonus: 3.0, reputationGainBonus: 0.15 },
    description: 'Saca la tienda de la dark web a un dominio público .com.',
  },
  {
    id: 'ml_offshore',
    label: 'Empresa Pantalla',
    branch: 'fin_lavado',
    tier: 4,
    cost: 210,
    prerequisites: ['ml_microfachadas', 'op_pgp'],
    effects: { priceBonus: 3.0, suspicionReduction: 0.15 },
    description: 'Holding legal que limpia ingresos cripto a gran escala.',
  },
  {
    id: 'op_tor_nodes',
    label: 'Servidores Islandia',
    branch: 'opsec_cripto',
    tier: 4,
    cost: 185,
    prerequisites: ['op_escrow'],
    effects: { suspicionReduction: 0.15, complaintDampening: 0.15 },
    description: 'Infraestructura blindada en el extranjero fuera del alcance local.',
  },
  {
    id: 'log_drones',
    label: 'Flota Autónoma',
    branch: 'logistica_grafos',
    tier: 4,
    cost: 240,
    prerequisites: ['log_automesh', 'ml_offshore'],
    effects: { flowCapacityBonus: 6, shippingDiscountPct: 0.15 },
    description: 'Despacho directo de alto flujo que esquiva retenes terrestres.',
  },

  // Nivel 5 (Final de imperio)
  {
    id: 'cw_brand',
    label: 'Marca Viral Gourmet',
    branch: 'web_clearnet',
    tier: 5,
    cost: 280,
    prerequisites: ['cw_clearnet', 'ml_offshore'],
    effects: { demandBonus: 10, priceBonus: 4.0, reputationGainBonus: 0.2 },
    description: 'Campaña masiva en redes vendiendo adaptógenos premium legales.',
  },
  {
    id: 'ml_restaurant',
    label: 'Restaurante Fachada',
    branch: 'fin_lavado',
    tier: 5,
    cost: 300,
    prerequisites: ['ml_offshore', 'op_tor_nodes'],
    effects: { priceBonus: 4.5, suspicionReduction: 0.2, qualityRetentionBonus: 10 },
    description: 'Cadena gastronómica propia que legitima toda la red de distribución.',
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
    suspicionReduction: clamp(raw.suspicionReduction ?? 0, 0, 0.6),
  };
}

export function canUnlockWebNode(
  unlockedIds: ReadonlySet<string> | readonly string[],
  nodeId: string,
  budget?: number,
): DagUnlockCheck {
  return canUnlockDagNode(WEB_DAG_NODES, unlockedIds, nodeId, budget);
}
