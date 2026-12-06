import { describe, expect, it } from 'vitest';
import {
  aggregateDagEffects,
  canUnlockDagNode,
  validateDag,
  type DagNode,
} from '../../src/core/graph';
import {
  WEB_DAG_NODES,
  canUnlockWebNode,
  computeCombinedProgressionEffects,
  computeWebEffects,
} from '../../src/simulation/webTree';
import {
  LOGISTICS_DAG_NODES,
  canUnlockLogisticsNode,
  computeLogisticsEffects,
} from '../../src/simulation/logisticsTree';

function makeNode(
  id: string,
  prerequisites: string[] = [],
  cost = 50,
  effects: Record<string, number> = {},
): DagNode<Record<string, number>> {
  return {
    id,
    label: id,
    branch: 'test',
    cost,
    prerequisites,
    effects,
  };
}

describe('DAG & Árbol de Mejoras Web (Carlitos)', () => {
  it('valida WEB_DAG_NODES como un DAG acíclico de 18 nodos en 3 ramas con orden topológico válido', () => {
    const result = validateDag(WEB_DAG_NODES);

    expect(result.isDag).toBe(true);
    expect(result.hasCycle).toBe(false);
    expect(result.cycleNodeIds).toEqual([]);
    expect(result.missingPrerequisites).toEqual([]);
    expect(result.duplicateIds).toEqual([]);
    expect(result.topoOrder).toHaveLength(18);
    expect(new Set(result.topoOrder).size).toBe(18);

    const branches = new Set(WEB_DAG_NODES.map((n) => n.branch));
    expect(branches).toEqual(
      new Set(['dark_clearnet', 'cripto_lavado', 'opsec_anon']),
    );
    for (const branch of branches) {
      expect(WEB_DAG_NODES.filter((n) => n.branch === branch)).toHaveLength(6);
    }

    const pos = new Map<string, number>();
    result.topoOrder.forEach((id, index) => pos.set(id, index));

    for (const node of WEB_DAG_NODES) {
      const nodePos = pos.get(node.id);
      expect(nodePos).toBeDefined();
      for (const prereq of node.prerequisites) {
        const prereqPos = pos.get(prereq);
        expect(prereqPos).toBeDefined();
        expect(prereqPos!).toBeLessThan(nodePos!);
      }
    }
  });

  it('produce orden topológico determinista según Kahn respetando el orden de entrada y prerrequisitos repetidos', () => {
    const nodes: DagNode<Record<string, number>>[] = [
      makeNode('n3', ['n1', 'n2']),
      makeNode('n1', []),
      makeNode('n2', ['n1', 'n1']), // prerrequisito duplicado en el mismo nodo
      makeNode('root_b', []),
      makeNode('n4', ['n3', 'root_b']),
    ];

    const runA = validateDag(nodes);
    const runB = validateDag(nodes);

    expect(runA.isDag).toBe(true);
    expect(runA.hasCycle).toBe(false);
    expect(runA.topoOrder).toEqual(runB.topoOrder);
    // Raíces iniciales en orden de entrada: 'n1' luego 'root_b'; al procesar 'n1' se libera 'n2', luego 'n3', luego 'n4'
    expect(runA.topoOrder).toEqual(['n1', 'root_b', 'n2', 'n3', 'n4']);

    const pos = new Map<string, number>();
    runA.topoOrder.forEach((id, idx) => pos.set(id, idx));
    for (const node of nodes) {
      for (const prereq of node.prerequisites) {
        expect(pos.get(prereq)!).toBeLessThan(pos.get(node.id)!);
      }
    }
  });

  it('detecta ciclos de 2 nodos, 3 nodos y auto-lazos', () => {
    // Ciclo de 2 nodos: a <-> b (con raíz acíclica r -> a)
    const twoNodeCycle: DagNode<Record<string, number>>[] = [
      makeNode('r', []),
      makeNode('a', ['r', 'b']),
      makeNode('b', ['a']),
    ];
    const res2 = validateDag(twoNodeCycle);
    expect(res2.isDag).toBe(false);
    expect(res2.hasCycle).toBe(true);
    expect(res2.topoOrder).toEqual(['r']);
    expect(res2.cycleNodeIds).toEqual(expect.arrayContaining(['a', 'b']));
    expect(res2.cycleNodeIds).toHaveLength(2);

    // Ciclo de 3 nodos: x -> y -> z -> x
    const threeNodeCycle: DagNode<Record<string, number>>[] = [
      makeNode('x', ['z']),
      makeNode('y', ['x']),
      makeNode('z', ['y']),
    ];
    const res3 = validateDag(threeNodeCycle);
    expect(res3.isDag).toBe(false);
    expect(res3.hasCycle).toBe(true);
    expect(res3.topoOrder).toEqual([]);
    expect(res3.cycleNodeIds).toEqual(expect.arrayContaining(['x', 'y', 'z']));
    expect(res3.cycleNodeIds).toHaveLength(3);

    // Auto-lazo: self depende de self
    const selfLoop: DagNode<Record<string, number>>[] = [
      makeNode('ok', []),
      makeNode('self', ['self']),
    ];
    const resSelf = validateDag(selfLoop);
    expect(resSelf.isDag).toBe(false);
    expect(resSelf.hasCycle).toBe(true);
    expect(resSelf.topoOrder).toEqual(['ok']);
    expect(resSelf.cycleNodeIds).toEqual(['self']);
  });

  it('detecta prerrequisitos faltantes y IDs duplicados marcando isDag = false', () => {
    const missingOnly: DagNode<Record<string, number>>[] = [
      makeNode('a', []),
      makeNode('b', ['a', 'ghost_node']),
    ];
    const resMissing = validateDag(missingOnly);
    expect(resMissing.isDag).toBe(false);
    expect(resMissing.hasCycle).toBe(false);
    expect(resMissing.missingPrerequisites).toEqual([
      { nodeId: 'b', missingId: 'ghost_node' },
    ]);
    expect(resMissing.duplicateIds).toEqual([]);

    const duplicateOnly: DagNode<Record<string, number>>[] = [
      makeNode('dup', []),
      makeNode('dup', []),
      makeNode('child', ['dup']),
    ];
    const resDup = validateDag(duplicateOnly);
    expect(resDup.isDag).toBe(false);
    expect(resDup.hasCycle).toBe(false);
    expect(resDup.duplicateIds).toEqual(['dup']);
    expect(resDup.missingPrerequisites).toEqual([]);
  });

  it('evalúa canUnlockDagNode y canUnlockWebNode en todos los casos límite y de éxito', () => {
    // 1. Mejora inexistente
    const missing = canUnlockDagNode(WEB_DAG_NODES, [], 'no_existe', 1000);
    expect(missing.ok).toBe(false);
    expect(missing.reason).toBe('Mejora no encontrada.');
    expect(missing.missingPrerequisites).toEqual([]);

    // 2. Ya desbloqueada (probado con Set y arreglo)
    const already = canUnlockDagNode(WEB_DAG_NODES, new Set(['app_catalog']), 'app_catalog', 1000);
    expect(already.ok).toBe(false);
    expect(already.reason).toBe('Esta mejora ya fue desbloqueada.');
    expect(already.missingPrerequisites).toEqual([]);

    // 3. Prerrequisitos faltantes (devuelve lista exacta)
    const missingPrereq = canUnlockWebNode(['app_mirrors'], 'app_gourmet', 1000);
    expect(missingPrereq.ok).toBe(false);
    expect(missingPrereq.reason).toBe('Faltan prerrequisitos por desbloquear.');
    expect(missingPrereq.missingPrerequisites).toEqual(['sec_escrow']);

    const missingBothPrereqs = canUnlockWebNode([], 'app_gourmet', 1000);
    expect(missingBothPrereqs.ok).toBe(false);
    expect(missingBothPrereqs.missingPrerequisites).toEqual(['app_mirrors', 'sec_escrow']);

    // 4. Presupuesto insuficiente
    const lowBudget = canUnlockWebNode(['app_catalog'], 'app_reviews', 79);
    expect(lowBudget.ok).toBe(false);
    expect(lowBudget.reason).toContain('Presupuesto insuficiente');
    expect(lowBudget.missingPrerequisites).toEqual([]);

    // 5. Desbloqueo válido (presupuesto exacto y sin parámetro budget)
    const exactBudget = canUnlockWebNode(['app_catalog'], 'app_reviews', 80);
    expect(exactBudget).toEqual({ ok: true, missingPrerequisites: [] });

    const noBudgetCheck = canUnlockDagNode(WEB_DAG_NODES, ['app_mirrors', 'sec_escrow'], 'app_gourmet');
    expect(noBudgetCheck).toEqual({ ok: true, missingPrerequisites: [] });
  });

  it('agrega efectos con aggregateDagEffects y aplica límites de computeWebEffects', () => {
    const customNodes: DagNode<{ a?: number; b?: number }>[] = [
      { id: 'n1', label: 'N1', branch: 'x', cost: 10, prerequisites: [], effects: { a: 2.5, b: 1 } },
      {
        id: 'n2',
        label: 'N2',
        branch: 'x',
        cost: 20,
        prerequisites: ['n1'],
        effects: { a: 1.5, b: Number.NaN },
      },
      { id: 'n3', label: 'N3', branch: 'x', cost: 30, prerequisites: ['n2'], effects: { a: 99 } },
    ];

    expect(aggregateDagEffects(customNodes, [])).toEqual({});
    expect(aggregateDagEffects(customNodes, ['n1', 'n2'])).toEqual({ a: 4, b: 1 });

    // Sin mejoras desbloqueadas en WEB_DAG_NODES
    expect(computeWebEffects([])).toEqual({
      priceBonus: 0,
      shippingDiscountPct: 0,
      qualityRetentionBonus: 0,
      reputationGainBonus: 0,
      complaintDampening: 0,
      flowCapacityBonus: 0,
      demandBonus: 0,
      suspicionReduction: 0,
    });

    // Con todas las 18 mejoras de WEB_DAG_NODES desbloqueadas
    const allIds = WEB_DAG_NODES.map((n) => n.id);
    const fullEffects = computeWebEffects(allIds);
    expect(fullEffects.priceBonus).toBeCloseTo(30.5, 6);
    expect(fullEffects.shippingDiscountPct).toBeCloseTo(0.19, 6);
    expect(fullEffects.shippingDiscountPct).toBeLessThanOrEqual(0.65);
    expect(fullEffects.qualityRetentionBonus).toBeCloseTo(6, 6);
    expect(fullEffects.reputationGainBonus).toBeCloseTo(0.7, 6);
    expect(fullEffects.complaintDampening).toBeCloseTo(0.6, 6);
    expect(fullEffects.complaintDampening).toBeLessThanOrEqual(0.75);
    expect(fullEffects.flowCapacityBonus).toBe(0);
    expect(fullEffects.demandBonus).toBe(18);
    expect(fullEffects.suspicionReduction).toBeCloseTo(0.6, 6); // clamped a <= 0.6

    // Verifica explícitamente el clamping superior (<= 0.65, <= 0.75 y <= 0.6) e inferior (>= 0)
    WEB_DAG_NODES.push({
      id: '__test_clamp_over__',
      label: 'Test Over Clamp',
      branch: 'dark_clearnet',
      tier: 3,
      cost: 1,
      prerequisites: [],
      effects: { shippingDiscountPct: 0.6, complaintDampening: 0.9, suspicionReduction: 0.9 },
      description: 'Temporal para verificar límites',
      iconCode: 'TST',
      colSlot: 2,
      rowSlot: 3,
    });
    try {
      const clampedHigh = computeWebEffects([...allIds, '__test_clamp_over__']);
      expect(clampedHigh.shippingDiscountPct).toBe(0.65);
      expect(clampedHigh.complaintDampening).toBe(0.75);
      expect(clampedHigh.suspicionReduction).toBe(0.6);
    } finally {
      WEB_DAG_NODES.pop();
    }

    WEB_DAG_NODES.push({
      id: '__test_clamp_under__',
      label: 'Test Under Clamp',
      branch: 'opsec_anon',
      tier: 1,
      cost: 1,
      prerequisites: [],
      effects: { shippingDiscountPct: -0.4, complaintDampening: -0.2, suspicionReduction: -0.3 },
      description: 'Temporal para verificar límite inferior',
      iconCode: 'UND',
      colSlot: 2,
      rowSlot: 3,
    });
    try {
      const clampedLow = computeWebEffects(['__test_clamp_under__']);
      expect(clampedLow.shippingDiscountPct).toBe(0);
      expect(clampedLow.complaintDampening).toBe(0);
      expect(clampedLow.suspicionReduction).toBe(0);
    } finally {
      WEB_DAG_NODES.pop();
    }
  });
});

describe('DAG & Árbol de Logística (LOGISTICS_DAG_NODES)', () => {
  it('valida LOGISTICS_DAG_NODES como un DAG acíclico de 19 nodos en 2 ramas (Logística y Proveedores) con orden topológico válido', () => {
    const result = validateDag(LOGISTICS_DAG_NODES);

    expect(result.isDag).toBe(true);
    expect(result.hasCycle).toBe(false);
    expect(result.cycleNodeIds).toEqual([]);
    expect(result.missingPrerequisites).toEqual([]);
    expect(result.duplicateIds).toEqual([]);
    expect(result.topoOrder).toHaveLength(19);
    expect(new Set(result.topoOrder).size).toBe(19);

    const branches = new Set(LOGISTICS_DAG_NODES.map((n) => n.branch));
    expect(branches).toEqual(new Set(['logistica', 'proveedores']));
    expect(LOGISTICS_DAG_NODES.filter((n) => n.branch === 'logistica')).toHaveLength(10);
    expect(LOGISTICS_DAG_NODES.filter((n) => n.branch === 'proveedores')).toHaveLength(9);
    // Cada finca fija de zona (salvo Pollito, que se descubre con Carlitos) tiene su proveedor.
    expect(
      LOGISTICS_DAG_NODES.map((n) => n.revealsProducerId).filter(Boolean).sort(),
    ).toEqual(['node_zone_desert', 'node_zone_meadow', 'node_zone_mountain', 'node_zone_swamp']);
    expect(LOGISTICS_DAG_NODES.find((n) => n.id === 'prov_pollito')?.branch).toBe('proveedores');
    expect(LOGISTICS_DAG_NODES.find((n) => n.id === 'prov_pollito')?.tier).toBe(1);

    const pos = new Map<string, number>();
    result.topoOrder.forEach((id, idx) => pos.set(id, idx));
    for (const node of LOGISTICS_DAG_NODES) {
      const nodePos = pos.get(node.id);
      expect(nodePos).toBeDefined();
      for (const prereq of node.prerequisites) {
        expect(pos.get(prereq)!).toBeLessThan(nodePos!);
      }
    }
  });

  it('evalúa canUnlockLogisticsNode y agrega efectos de computeLogisticsEffects y computeCombinedProgressionEffects', () => {
    // Prerrequisito faltante en rama cruzada (log_drones_ruta requiere log_carreteras y log_drones)
    const blocked = canUnlockLogisticsNode(['log_carreteras'], 'log_drones_ruta', 1000);
    expect(blocked.ok).toBe(false);
    expect(blocked.missingPrerequisites).toEqual(['log_drones']);

    // Presupuesto insuficiente
    const lowBudget = canUnlockLogisticsNode(['log_ruteo'], 'log_carreteras', 89);
    expect(lowBudget.ok).toBe(false);
    expect(lowBudget.reason).toContain('Presupuesto insuficiente');

    // Desbloqueo válido
    expect(canUnlockLogisticsNode(['log_ruteo'], 'log_carreteras', 90)).toEqual({
      ok: true,
      missingPrerequisites: [],
    });

    // Un proveedor espera al hito de su zona (pradera: índice 1 = Hito 2)
    const early = canUnlockLogisticsNode(['prov_pollito'], 'prov_pradera', 1000, 0);
    expect(early.ok).toBe(false);
    expect(early.reason).toContain('Hito 2');
    expect(canUnlockLogisticsNode(['prov_pollito'], 'prov_pradera', 1000, 1).ok).toBe(true);

    expect(computeLogisticsEffects([])).toEqual({
      unlockRoad: false,
      unlockBridge: false,
      unlockDrone: false,
      repairDiscountPct: 0,
      shippingDiscountPct: 0,
      biomeWearReductionPct: 0,
      zoneValueBonusPct: 0,
      zoneDiscoveryTier: 0,
      qualityRetentionBonus: 0,
      flowCapacityBonus: 0,
      priceBonus: 0,
    });

    const allLogIds = LOGISTICS_DAG_NODES.map((n) => n.id);
    const fullLog = computeLogisticsEffects(allLogIds);
    expect(fullLog.unlockRoad).toBe(true);
    expect(fullLog.unlockBridge).toBe(true);
    expect(fullLog.unlockDrone).toBe(true);
    expect(fullLog.repairDiscountPct).toBeCloseTo(0.4, 6);
    expect(fullLog.shippingDiscountPct).toBeCloseTo(0.55, 6);
    expect(fullLog.biomeWearReductionPct).toBeCloseTo(0.65, 6);
    expect(fullLog.zoneValueBonusPct).toBeCloseTo(0.3, 6);
    expect(fullLog.zoneDiscoveryTier).toBe(0);
    expect(fullLog.qualityRetentionBonus).toBe(33);
    expect(fullLog.flowCapacityBonus).toBe(21);
    expect(fullLog.priceBonus).toBeCloseTo(3.5, 6);

    const combined = computeCombinedProgressionEffects(
      WEB_DAG_NODES.map((n) => n.id),
      allLogIds,
    );
    expect(combined.priceBonus).toBeCloseTo(34, 6);
    expect(combined.shippingDiscountPct).toBeCloseTo(0.65, 6); // clamped <= 0.65
    expect(combined.qualityRetentionBonus).toBe(39);
    expect(combined.flowCapacityBonus).toBe(21);
    expect(combined.unlockRoad).toBe(true);
    expect(combined.unlockDrone).toBe(true);
  });
});
