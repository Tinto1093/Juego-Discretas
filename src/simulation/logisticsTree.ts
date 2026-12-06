import {
  aggregateDagEffects,
  canUnlockDagNode,
  type DagNode,
  type DagUnlockCheck,
} from '../core/graph';

export type LogisticsBranchId =
  | 'rutas_infra'
  | 'biomas_zonas'
  | 'flota_flujo';

export type LogisticsUpgradeEffects = {
  unlockRoad?: number;
  unlockBridge?: number;
  unlockDrone?: number;
  repairDiscountPct?: number;
  shippingDiscountPct?: number;
  biomeWearReductionPct?: number;
  zoneValueBonusPct?: number;
  zoneDiscoveryTier?: number;
  qualityRetentionBonus?: number;
  flowCapacityBonus?: number;
  priceBonus?: number;
};

export interface ComputedLogisticsEffects {
  unlockRoad: boolean;
  unlockBridge: boolean;
  unlockDrone: boolean;
  repairDiscountPct: number;
  shippingDiscountPct: number;
  biomeWearReductionPct: number;
  zoneValueBonusPct: number;
  zoneDiscoveryTier: number;
  qualityRetentionBonus: number;
  flowCapacityBonus: number;
  priceBonus: number;
}

export type LogisticsUpgradeNode = DagNode<LogisticsUpgradeEffects> & {
  branch: LogisticsBranchId;
  tier: 1 | 2 | 3 | 4;
  description: string;
  iconCode: string;
  colSlot: 'root' | 0 | 1 | 2;
  rowSlot: 0 | 1 | 2 | 3;
};

export interface LogisticsBranchMeta {
  id: LogisticsBranchId;
  name: string;
  accentColor: string;
}

export const LOGISTICS_BRANCH_META: Record<LogisticsBranchId, LogisticsBranchMeta> = {
  rutas_infra: {
    id: 'rutas_infra',
    name: 'Rutas e Infraestructura',
    accentColor: '#38BDF8',
  },
  biomas_zonas: {
    id: 'biomas_zonas',
    name: 'Biomas y Zonas',
    accentColor: '#34D399',
  },
  flota_flujo: {
    id: 'flota_flujo',
    name: 'Flota y Flujo',
    accentColor: '#FBBF24',
  },
};

export function getLogisticsNodeImagePath(nodeId: string): string {
  return `./assets/logistics-tree/${nodeId}.png`;
}

export const LOGISTICS_DAG_NODES: LogisticsUpgradeNode[] = [
  // Rama 1: Rutas e Infraestructura (5 nodos)
  {
    id: 'log_ruteo',
    label: 'Ruteo de Senderos',
    branch: 'rutas_infra',
    tier: 1,
    cost: 55,
    prerequisites: [],
    effects: { shippingDiscountPct: 0.12, qualityRetentionBonus: 4 },
    description: 'Evita pantanos y montañas usando rutas óptimas Dijkstra.',
    iconCode: 'DIJ',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'log_carreteras',
    label: 'Carreteras Asfaltadas',
    branch: 'rutas_infra',
    tier: 2,
    cost: 90,
    prerequisites: ['log_ruteo'],
    effects: { unlockRoad: 1, shippingDiscountPct: 0.06 },
    description: 'Habilita mejorar senderos a Carretera (cap. 25, bajo desgaste).',
    iconCode: 'ROD',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'log_cuadrillas',
    label: 'Cuadrillas Viales',
    branch: 'rutas_infra',
    tier: 2,
    cost: 80,
    prerequisites: ['log_ruteo'],
    effects: { repairDiscountPct: 0.25, biomeWearReductionPct: 0.1 },
    description: 'Reduce el costo de reparar rutas dañadas por clima y bioma.',
    iconCode: 'REP',
    colSlot: 2,
    rowSlot: 1,
  },
  {
    id: 'log_puentes',
    label: 'Ingeniería de Puentes',
    branch: 'rutas_infra',
    tier: 3,
    cost: 140,
    prerequisites: ['log_carreteras'],
    effects: { unlockBridge: 1, repairDiscountPct: 0.15 },
    description: 'Desbloquea puentes reforzados y optimiza mantenimiento estructural.',
    iconCode: 'BRG',
    colSlot: 0,
    rowSlot: 2,
  },
  {
    id: 'log_drones_ruta',
    label: 'Corredores Aéreos',
    branch: 'rutas_infra',
    tier: 4,
    cost: 210,
    prerequisites: ['log_carreteras', 'log_drones'],
    effects: { unlockDrone: 1, shippingDiscountPct: 0.1 },
    description: 'Habilita mejorar rutas a Dron aéreo sin desgaste por terreno.',
    iconCode: 'AIR',
    colSlot: 1,
    rowSlot: 2,
  },

  // Rama 2: Resiliencia de Biomas y Zonas (5 nodos)
  {
    id: 'prov_pollito',
    label: 'Finca de Polla Joven',
    branch: 'biomas_zonas',
    tier: 1,
    cost: 0,
    prerequisites: [],
    effects: { flowCapacityBonus: 1 },
    description: 'Primer proveedor en el bosque oeste (30% cal.). Descubierto en el tutorial.',
    iconCode: 'FRM',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'prov_sustrato',
    label: 'Composta Estéril',
    branch: 'biomas_zonas',
    tier: 2,
    cost: 75,
    prerequisites: ['prov_pollito'],
    effects: { qualityRetentionBonus: 8, flowCapacityBonus: 2 },
    description: 'Mejora el sustrato base para reducir humedad y elevar pureza.',
    iconCode: 'SUB',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'bio_sellado_clima',
    label: 'Blindaje Climático',
    branch: 'biomas_zonas',
    tier: 2,
    cost: 95,
    prerequisites: ['prov_pollito'],
    effects: { biomeWearReductionPct: 0.25, zoneValueBonusPct: 0.05 },
    description: 'Protege rutas contra humedad del pantano, arena y heladas.',
    iconCode: 'CLM',
    colSlot: 2,
    rowSlot: 1,
  },
  {
    id: 'bio_rutas_zonales',
    label: 'Mapeo de Zonas',
    branch: 'biomas_zonas',
    tier: 3,
    cost: 120,
    prerequisites: ['prov_sustrato', 'bio_sellado_clima'],
    effects: { zoneDiscoveryTier: 1, zoneValueBonusPct: 0.1 },
    description: 'Amplía prospección de fincas fijas y mejora valor por variedad.',
    iconCode: 'MAP',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'bio_aclimatacion',
    label: 'Aclimatación Extrema',
    branch: 'biomas_zonas',
    tier: 4,
    cost: 185,
    prerequisites: ['bio_rutas_zonales'],
    effects: { biomeWearReductionPct: 0.3, zoneValueBonusPct: 0.15, qualityRetentionBonus: 6 },
    description: 'Resiliencia avanzada en pantano/montaña y prima gourmet de origen.',
    iconCode: 'BIO',
    colSlot: 1,
    rowSlot: 2,
  },

  // Rama 3: Flota y Capacidad de Flujo (5 nodos)
  {
    id: 'flota_carga',
    label: 'Flota de Mulas',
    branch: 'flota_flujo',
    tier: 1,
    cost: 60,
    prerequisites: [],
    effects: { flowCapacityBonus: 2 },
    description: 'Refuerza las recuas iniciales para subir la capacidad por arista.',
    iconCode: 'FLT',
    colSlot: 'root',
    rowSlot: 0,
  },
  {
    id: 'log_vacio',
    label: 'Sellado al Vacío',
    branch: 'flota_flujo',
    tier: 2,
    cost: 95,
    prerequisites: ['flota_carga', 'log_ruteo'],
    effects: { qualityRetentionBonus: 10, flowCapacityBonus: 2 },
    description: 'Empaque compacto que conserva frescura y aumenta capacidad de carga.',
    iconCode: 'VAC',
    colSlot: 0,
    rowSlot: 1,
  },
  {
    id: 'flota_empaque',
    label: 'Cadena de Empaque',
    branch: 'flota_flujo',
    tier: 2,
    cost: 115,
    prerequisites: ['flota_carga'],
    effects: { flowCapacityBonus: 3, qualityRetentionBonus: 5 },
    description: 'Estandariza cajas térmicas entre secaderos y empaques.',
    iconCode: 'PKG',
    colSlot: 2,
    rowSlot: 1,
  },
  {
    id: 'log_drones',
    label: 'Flota Autónoma',
    branch: 'flota_flujo',
    tier: 3,
    cost: 170,
    prerequisites: ['flota_empaque'],
    effects: { flowCapacityBonus: 6, shippingDiscountPct: 0.12 },
    description: 'Unidades nocturnas que amplían capacidad y reducen costo operativo.',
    iconCode: 'DRN',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'log_malla',
    label: 'Malla Gourmet',
    branch: 'flota_flujo',
    tier: 4,
    cost: 220,
    prerequisites: ['log_vacio', 'prov_sustrato', 'log_drones'],
    effects: { flowCapacityBonus: 5, shippingDiscountPct: 0.15, priceBonus: 3.5 },
    description: 'Sincroniza fincas, desierto y empaques rumbo al Restaurante final.',
    iconCode: 'NET',
    colSlot: 1,
    rowSlot: 2,
  },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeLogisticsEffects(
  unlockedIds: ReadonlySet<string> | readonly string[],
): ComputedLogisticsEffects {
  const raw = aggregateDagEffects(LOGISTICS_DAG_NODES, unlockedIds);

  return {
    unlockRoad: (raw.unlockRoad ?? 0) > 0,
    unlockBridge: (raw.unlockBridge ?? 0) > 0,
    unlockDrone: (raw.unlockDrone ?? 0) > 0,
    repairDiscountPct: clamp(raw.repairDiscountPct ?? 0, 0, 0.65),
    shippingDiscountPct: clamp(raw.shippingDiscountPct ?? 0, 0, 0.65),
    biomeWearReductionPct: clamp(raw.biomeWearReductionPct ?? 0, 0, 0.75),
    zoneValueBonusPct: clamp(raw.zoneValueBonusPct ?? 0, 0, 0.5),
    zoneDiscoveryTier: Math.max(0, Math.round(raw.zoneDiscoveryTier ?? 0)),
    qualityRetentionBonus: raw.qualityRetentionBonus ?? 0,
    flowCapacityBonus: raw.flowCapacityBonus ?? 0,
    priceBonus: raw.priceBonus ?? 0,
  };
}

export function canUnlockLogisticsNode(
  unlockedIds: ReadonlySet<string> | readonly string[],
  nodeId: string,
  budget?: number,
): DagUnlockCheck {
  return canUnlockDagNode(LOGISTICS_DAG_NODES, unlockedIds, nodeId, budget);
}
