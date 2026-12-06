import {
  aggregateDagEffects,
  canUnlockDagNode,
  type DagNode,
  type DagUnlockCheck,
} from '../core/graph';
import { ZONE_PRODUCER_DEFS } from './constants';

export type LogisticsBranchId = 'logistica' | 'proveedores';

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
  /** Finca fija (ZONE_PRODUCER_DEFS) que se descubre al comprar este nodo. */
  revealsProducerId?: string;
};

export interface LogisticsBranchMeta {
  id: LogisticsBranchId;
  name: string;
  accentColor: string;
}

export const LOGISTICS_BRANCH_META: Record<LogisticsBranchId, LogisticsBranchMeta> = {
  logistica: {
    id: 'logistica',
    name: 'Logística',
    accentColor: '#38BDF8',
  },
  proveedores: {
    id: 'proveedores',
    name: 'Proveedores',
    accentColor: '#34D399',
  },
};

export function getLogisticsNodeImagePath(nodeId: string): string {
  // Comparte carpeta con el árbol web: todas las hojas viven en assets/web-tree.
  return `./assets/web-tree/${nodeId}.png`;
}

export const LOGISTICS_DAG_NODES: LogisticsUpgradeNode[] = [
  // Logística: rutas e infraestructura + flota y flujo (10 nodos)
  {
    id: 'log_ruteo',
    label: 'Ruteo de Senderos',
    branch: 'logistica',
    tier: 1,
    cost: 55,
    prerequisites: [],
    effects: { shippingDiscountPct: 0.12, qualityRetentionBonus: 4 },
    description: 'Evita pantanos y montañas usando rutas óptimas Dijkstra.',
    iconCode: 'DIJ',
    colSlot: 0,
    rowSlot: 0,
  },
  {
    id: 'log_carreteras',
    label: 'Carreteras Asfaltadas',
    branch: 'logistica',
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
    branch: 'logistica',
    tier: 2,
    cost: 80,
    prerequisites: ['log_ruteo'],
    effects: { repairDiscountPct: 0.25, biomeWearReductionPct: 0.1 },
    description: 'Reduce el costo de reparar rutas dañadas por clima y bioma.',
    iconCode: 'REP',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'log_puentes',
    label: 'Ingeniería de Puentes',
    branch: 'logistica',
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
    branch: 'logistica',
    tier: 4,
    cost: 210,
    prerequisites: ['log_carreteras', 'log_drones'],
    effects: { unlockDrone: 1, shippingDiscountPct: 0.1 },
    description: 'Habilita mejorar rutas a Dron aéreo sin desgaste por terreno.',
    iconCode: 'AIR',
    colSlot: 1,
    rowSlot: 3,
  },

  // Proveedores: una finca por zona + mejoras de bioma (9 nodos)
  {
    id: 'prov_pollito',
    label: 'Finca de Polla Joven',
    branch: 'proveedores',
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
    id: 'prov_pradera',
    label: 'Finca Pradera Este',
    branch: 'proveedores',
    tier: 2,
    cost: 110,
    prerequisites: ['prov_pollito'],
    effects: {},
    description: 'Contacto con la finca de hongos Enigma (50% cal.). Se habilita en el Hito 2.',
    iconCode: 'ENI',
    colSlot: 0,
    rowSlot: 1,
    revealsProducerId: 'node_zone_meadow',
  },
  {
    id: 'prov_desierto',
    label: 'Invernadero Desierto Sur',
    branch: 'proveedores',
    tier: 3,
    cost: 140,
    prerequisites: ['prov_pradera'],
    effects: {},
    description: 'Contacto con el invernadero de hongos Picantes (45% cal.). Se habilita en el Hito 2.',
    iconCode: 'PIC',
    colSlot: 0,
    rowSlot: 2,
    revealsProducerId: 'node_zone_desert',
  },
  {
    id: 'prov_pantano',
    label: 'Cultivo Pantano Este',
    branch: 'proveedores',
    tier: 4,
    cost: 220,
    prerequisites: ['prov_desierto'],
    effects: {},
    description: 'Contacto con el cultivo de hongos Brillosos (65% cal.). Se habilita en el Hito 3.',
    iconCode: 'BRI',
    colSlot: 0,
    rowSlot: 3,
    revealsProducerId: 'node_zone_swamp',
  },
  {
    id: 'prov_montana',
    label: 'Estación Cumbre Noroeste',
    branch: 'proveedores',
    tier: 4,
    cost: 300,
    prerequisites: ['prov_pantano'],
    effects: {},
    description: 'Contacto con la estación de hongos Alpinos (75% cal.). Se habilita en el Hito 4.',
    iconCode: 'ALP',
    colSlot: 1,
    rowSlot: 3,
    revealsProducerId: 'node_zone_mountain',
  },
  {
    id: 'prov_sustrato',
    label: 'Composta Estéril',
    branch: 'proveedores',
    tier: 2,
    cost: 75,
    prerequisites: ['prov_pollito'],
    effects: { qualityRetentionBonus: 8, flowCapacityBonus: 2 },
    description: 'Mejora el sustrato base para reducir humedad y elevar pureza.',
    iconCode: 'SUB',
    colSlot: 1,
    rowSlot: 1,
  },
  {
    id: 'bio_sellado_clima',
    label: 'Blindaje Climático',
    branch: 'proveedores',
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
    branch: 'proveedores',
    tier: 3,
    cost: 120,
    prerequisites: ['prov_sustrato', 'bio_sellado_clima'],
    effects: { zoneValueBonusPct: 0.1 },
    description: 'Mapea los biomas y mejora el valor de venta por variedad de origen.',
    iconCode: 'MAP',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'bio_aclimatacion',
    label: 'Aclimatación Extrema',
    branch: 'proveedores',
    tier: 4,
    cost: 185,
    prerequisites: ['bio_rutas_zonales'],
    effects: { biomeWearReductionPct: 0.3, zoneValueBonusPct: 0.15, qualityRetentionBonus: 6 },
    description: 'Resiliencia avanzada en pantano/montaña y prima gourmet de origen.',
    iconCode: 'BIO',
    colSlot: 2,
    rowSlot: 2,
  },

  {
    id: 'flota_carga',
    label: 'Flota de Mulas',
    branch: 'logistica',
    tier: 1,
    cost: 60,
    prerequisites: [],
    effects: { flowCapacityBonus: 2 },
    description: 'Refuerza las recuas iniciales para subir la capacidad por arista.',
    iconCode: 'FLT',
    colSlot: 2,
    rowSlot: 0,
  },
  {
    id: 'log_vacio',
    label: 'Sellado al Vacío',
    branch: 'logistica',
    tier: 2,
    cost: 95,
    prerequisites: ['flota_carga', 'log_ruteo'],
    effects: { qualityRetentionBonus: 10, flowCapacityBonus: 2 },
    description: 'Empaque compacto que conserva frescura y aumenta capacidad de carga.',
    iconCode: 'VAC',
    colSlot: 1,
    rowSlot: 2,
  },
  {
    id: 'flota_empaque',
    label: 'Cadena de Empaque',
    branch: 'logistica',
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
    branch: 'logistica',
    tier: 3,
    cost: 170,
    prerequisites: ['flota_empaque'],
    effects: { flowCapacityBonus: 6, shippingDiscountPct: 0.12 },
    description: 'Unidades nocturnas que amplían capacidad y reducen costo operativo.',
    iconCode: 'DRN',
    colSlot: 2,
    rowSlot: 2,
  },
  {
    id: 'log_malla',
    label: 'Malla Gourmet',
    branch: 'logistica',
    tier: 4,
    cost: 220,
    prerequisites: ['log_vacio', 'prov_sustrato', 'log_drones'],
    effects: { flowCapacityBonus: 5, shippingDiscountPct: 0.15, priceBonus: 3.5 },
    description: 'Sincroniza fincas, desierto y empaques rumbo al Restaurante final.',
    iconCode: 'NET',
    colSlot: 2,
    rowSlot: 3,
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
  milestoneIndex?: number,
): DagUnlockCheck {
  const check = canUnlockDagNode(LOGISTICS_DAG_NODES, unlockedIds, nodeId, budget);
  if (!check.ok || milestoneIndex === undefined) return check;
  // Un proveedor solo se puede contratar desde el hito en que se habilita su zona.
  const producerId = LOGISTICS_DAG_NODES.find((n) => n.id === nodeId)?.revealsProducerId;
  const def = ZONE_PRODUCER_DEFS.find((d) => d.id === producerId);
  if (def && def.unlockMilestone > milestoneIndex) {
    return {
      ok: false,
      reason: `Este proveedor se habilita en el Hito ${def.unlockMilestone + 1}.`,
      missingPrerequisites: [],
    };
  }
  return check;
}
