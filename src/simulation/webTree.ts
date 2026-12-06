import {
  aggregateDagEffects,
  canUnlockDagNode,
  type DagNode,
  type DagUnlockCheck,
} from '../core/graph';

export type WebBranchId =
  | 'dark_clearnet'
  | 'cripto_lavado'
  | 'opsec_anon'
  | 'logistica_red';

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
  tier: 1 | 2 | 3 | 4;
  description: string;
  iconCode: string;
  colSlot: 'root' | 0 | 1 | 2;
  rowSlot: 0 | 1 | 2 | 3;
};

export interface WebBranchMeta {
  id: WebBranchId;
  name: string;
  accentColor: string;
}

export const WEB_BRANCH_META: Record<WebBranchId, WebBranchMeta> = {
  dark_clearnet: {
    id: 'dark_clearnet',
    name: 'Dark Web → Clearnet',
    accentColor: '#C084FC',
  },
  cripto_lavado: {
    id: 'cripto_lavado',
    name: 'Cripto y Lavado',
    accentColor: '#F59E0B',
  },
  opsec_anon: {
    id: 'opsec_anon',
    name: 'OpSec / Anonimato',
    accentColor: '#FB7185',
  },
  logistica_red: {
    id: 'logistica_red',
    name: 'Logística / Red',
    accentColor: '#38BDF8',
  },
};

export function getWebNodeImagePath(nodeId: string): string {
  return `./assets/web-tree/${nodeId}.png`;
}

export const WEB_DAG_NODES: WebUpgradeNode[] = [
  // Columna 1: Dark Web -> Clearnet (6 nodos)
  {
    id: 'app_catalog',
    label: 'Catálogo .onion',
    branch: 'dark_clearnet',
    tier: 1,
    cost: 45,
    prerequisites: [],
    effects: { priceBonus: 1.5, reputationGainBonus: 0.1 },
    description: 'Fotos reales y fichas claras de hongos en la app MyShrooms.',
    iconCode: 'ONN',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'app_reviews',
    label: 'Foro y Reseñas',
    branch: 'dark_clearnet',
    tier: 2,
    cost: 80,
    prerequisites: ['app_catalog'],
    effects: { priceBonus: 2.0, reputationGainBonus: 0.15, complaintDampening: 0.12 },
    description: 'Sistema de calificaciones estilo MyDrugs que dispara la confianza.',
    iconCode: 'REV',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'app_brand',
    label: 'Marca Viral',
    branch: 'dark_clearnet',
    tier: 4,
    cost: 210,
    prerequisites: ['app_reviews', 'app_gourmet'],
    effects: { demandBonus: 6, priceBonus: 3.0, reputationGainBonus: 0.15 },
    description: 'Campaña de adaptógenos virales con empaques coleccionables.',
    iconCode: 'BRD',
    colSlot: 0,
    rowSlot: 2,
  },
  {
    id: 'app_mirrors',
    label: 'Espejos y CDN',
    branch: 'dark_clearnet',
    tier: 2,
    cost: 125,
    prerequisites: ['app_catalog'],
    effects: { demandBonus: 4, priceBonus: 2.0 },
    description: 'Servidores espejo rápidos para soportar picos de pedidos en MyShrooms.',
    iconCode: 'CDN',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'app_gourmet',
    label: 'Portal Clearnet',
    branch: 'dark_clearnet',
    tier: 3,
    cost: 190,
    prerequisites: ['app_mirrors', 'sec_escrow'],
    effects: { demandBonus: 8, priceBonus: 3.5, reputationGainBonus: 0.2 },
    description: 'Saca MyShrooms a dominio público como tienda de adaptógenos gourmet.',
    iconCode: 'CLR',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'app_ux',
    label: 'Checkout Cifrado',
    branch: 'dark_clearnet',
    tier: 2,
    cost: 70,
    prerequisites: ['app_catalog'],
    effects: { priceBonus: 1.0, complaintDampening: 0.08 },
    description: 'Carrito en un clic con instrucciones claras de dosificación.',
    iconCode: 'UX$',
    colSlot: 2,
    rowSlot: 1,
  },

  // Columna 2: Cripto y Lavado (6 nodos)
  {
    id: 'ml_wallets',
    label: 'Billeteras Cripto',
    branch: 'cripto_lavado',
    tier: 1,
    cost: 50,
    prerequisites: [],
    effects: { priceBonus: 1.5, suspicionReduction: 0.08 },
    description: 'Pagos pseudónimos en cripto sin pasar por cuentas bancarias locales.',
    iconCode: 'BTC',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'ml_mixer',
    label: 'Mezclador Cripto',
    branch: 'cripto_lavado',
    tier: 2,
    cost: 95,
    prerequisites: ['ml_wallets'],
    effects: { priceBonus: 1.5, suspicionReduction: 0.12 },
    description: 'CoinJoin automatizado para cortar la trazabilidad en cadena.',
    iconCode: 'MIX',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'ml_offshore',
    label: 'Empresa Pantalla',
    branch: 'cripto_lavado',
    tier: 4,
    cost: 210,
    prerequisites: ['ml_mixer', 'sec_pgp'],
    effects: { priceBonus: 3.0, suspicionReduction: 0.14 },
    description: 'Consultora fúngica registrada en isla fiscal para facturar sin ruido.',
    iconCode: 'OFF',
    colSlot: 0,
    rowSlot: 2,
  },
  {
    id: 'log_fachadas',
    label: 'Locales Fachada',
    branch: 'cripto_lavado',
    tier: 2,
    cost: 145,
    prerequisites: ['ml_wallets', 'sec_alias'],
    effects: { priceBonus: 2.5, suspicionReduction: 0.12 },
    description: 'Puestos de empanadas y café que legitiman ingresos cripto ante la DIAN.',
    iconCode: 'POS',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'ml_restaurante',
    label: 'Cadena Gourmet',
    branch: 'cripto_lavado',
    tier: 4,
    cost: 260,
    prerequisites: ['log_fachadas', 'ml_offshore'],
    effects: { priceBonus: 4.0, suspicionReduction: 0.16, qualityRetentionBonus: 6 },
    description: 'Red de cocinas ocultas que absorbe capital y eleva el ticket promedio.',
    iconCode: 'RES',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'ml_stable',
    label: 'Token Estable',
    branch: 'cripto_lavado',
    tier: 2,
    cost: 85,
    prerequisites: ['ml_wallets'],
    effects: { priceBonus: 1.5, shippingDiscountPct: 0.06 },
    description: 'Liquidación inmediata en stablecoins sin comisiones de cambio.',
    iconCode: 'USD',
    colSlot: 2,
    rowSlot: 1,
  },

  // Columna 3: OpSec / Anonimato (6 nodos)
  {
    id: 'sec_alias',
    label: 'Alias y Remitentes',
    branch: 'opsec_anon',
    tier: 1,
    cost: 50,
    prerequisites: [],
    effects: { complaintDampening: 0.12, suspicionReduction: 0.1 },
    description: 'Remitentes falsos y empaque neutro en los buzones del pueblo.',
    iconCode: 'ID#',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'sec_pgp',
    label: 'Pedidos PGP',
    branch: 'opsec_anon',
    tier: 2,
    cost: 90,
    prerequisites: ['sec_alias'],
    effects: { priceBonus: 1.5, shippingDiscountPct: 0.08, suspicionReduction: 0.12 },
    description: 'Direcciones cifradas de extremo a extremo para esquivar vigilancia.',
    iconCode: 'PGP',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'sec_escrow',
    label: 'Vigías y Escrow',
    branch: 'opsec_anon',
    tier: 3,
    cost: 135,
    prerequisites: ['sec_pgp', 'app_catalog'],
    effects: { priceBonus: 2.0, reputationGainBonus: 0.1, suspicionReduction: 0.12 },
    description: 'Custodia de pagos y alertas tempranas ante operativos policiales.',
    iconCode: 'ESC',
    colSlot: 0,
    rowSlot: 2,
  },
  {
    id: 'sec_tor',
    label: 'Nodos Islandia',
    branch: 'opsec_anon',
    tier: 2,
    cost: 120,
    prerequisites: ['sec_alias'],
    effects: { suspicionReduction: 0.12, complaintDampening: 0.1 },
    description: 'Servidores blindados fuera de jurisdicción con respaldo automático.',
    iconCode: 'TOR',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'sec_abogados',
    label: 'Blindaje INVIMA',
    branch: 'opsec_anon',
    tier: 4,
    cost: 195,
    prerequisites: ['sec_escrow', 'sec_tor'],
    effects: { suspicionReduction: 0.14, complaintDampening: 0.18 },
    description: 'Asesoría jurídica y registros sanitarios fachada que frenan decomisos.',
    iconCode: 'LAW',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'sec_dead_drop',
    label: 'Rotación Buzones',
    branch: 'opsec_anon',
    tier: 2,
    cost: 75,
    prerequisites: ['sec_alias'],
    effects: { suspicionReduction: 0.1, shippingDiscountPct: 0.05 },
    description: 'Cronograma aleatorio de buzones que reduce el calor policial.',
    iconCode: 'BOX',
    colSlot: 2,
    rowSlot: 1,
  },

  // Columna 4: Logística / Red (6 nodos)
  {
    id: 'log_ruteo',
    label: 'Ruteo de Senderos',
    branch: 'logistica_red',
    tier: 1,
    cost: 55,
    prerequisites: [],
    effects: { shippingDiscountPct: 0.12, qualityRetentionBonus: 5 },
    description: 'Evita pantanos y montañas usando rutas óptimas Dijkstra.',
    iconCode: 'DIJ',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'log_vacio',
    label: 'Sellado al Vacío',
    branch: 'logistica_red',
    tier: 2,
    cost: 95,
    prerequisites: ['log_ruteo'],
    effects: { qualityRetentionBonus: 10, flowCapacityBonus: 2 },
    description: 'Empaque compacto que conserva frescura y aumenta capacidad de carga.',
    iconCode: 'VAC',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'log_malla',
    label: 'Malla Gourmet',
    branch: 'logistica_red',
    tier: 4,
    cost: 220,
    prerequisites: ['log_vacio', 'prov_sustrato'],
    effects: { flowCapacityBonus: 5, shippingDiscountPct: 0.15, priceBonus: 3.5 },
    description: 'Sincroniza fincas, desierto y empaques rumbo al Restaurante final.',
    iconCode: 'NET',
    colSlot: 0,
    rowSlot: 2,
  },
  {
    id: 'prov_pollito',
    label: 'Finca de Pollito',
    branch: 'logistica_red',
    tier: 1,
    cost: 0,
    prerequisites: [],
    effects: { flowCapacityBonus: 1 },
    description: 'Primer proveedor en el bosque oeste (30% cal.). Descubierto en el tutorial.',
    iconCode: 'FRM',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'prov_sustrato',
    label: 'Composta Estéril',
    branch: 'logistica_red',
    tier: 2,
    cost: 75,
    prerequisites: ['prov_pollito'],
    effects: { qualityRetentionBonus: 8, flowCapacityBonus: 2 },
    description: 'Mejora el sustrato de Pollito para reducir humedad y elevar pureza.',
    iconCode: 'SUB',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'log_drones',
    label: 'Flota Autónoma',
    branch: 'logistica_red',
    tier: 3,
    cost: 170,
    prerequisites: ['log_ruteo'],
    effects: { flowCapacityBonus: 6, shippingDiscountPct: 0.12 },
    description: 'Drones y mulas nocturnas que amplían capacidad en toda la red.',
    iconCode: 'DRN',
    colSlot: 2,
    rowSlot: 1,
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
