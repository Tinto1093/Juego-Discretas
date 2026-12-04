export interface DagNode<TEffect = Record<string, number>> {
  id: string;
  label: string;
  branch: string;
  cost: number;
  prerequisites: string[];
  effects: TEffect;
  description?: string;
  tier?: number;
}

export interface MissingDagPrerequisite {
  nodeId: string;
  missingId: string;
}

export interface DagValidationResult {
  isDag: boolean;
  hasCycle: boolean;
  topoOrder: string[];
  cycleNodeIds: string[];
  missingPrerequisites: MissingDagPrerequisite[];
  duplicateIds: string[];
}

export interface DagUnlockCheck {
  ok: boolean;
  reason?: string;
  missingPrerequisites: string[];
}

export function validateDag<T>(nodes: readonly DagNode<T>[]): DagValidationResult {
  const seenIds = new Set<string>();
  const duplicateSet = new Set<string>();
  const duplicateIds: string[] = [];
  const uniqueNodes: DagNode<T>[] = [];

  for (const node of nodes) {
    if (seenIds.has(node.id)) {
      if (!duplicateSet.has(node.id)) {
        duplicateSet.add(node.id);
        duplicateIds.push(node.id);
      }
      continue;
    }
    seenIds.add(node.id);
    uniqueNodes.push(node);
  }

  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of uniqueNodes) {
    adj.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  const missingPrerequisites: MissingDagPrerequisite[] = [];

  for (const node of uniqueNodes) {
    const uniquePrereqs = Array.from(new Set(node.prerequisites));
    for (const prereq of uniquePrereqs) {
      if (!seenIds.has(prereq)) {
        missingPrerequisites.push({ nodeId: node.id, missingId: prereq });
        continue;
      }
      adj.get(prereq)!.push(node.id);
      inDegree.set(node.id, (inDegree.get(node.id) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const node of uniqueNodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
    }
  }

  const topoOrder: string[] = [];
  const topoSet = new Set<string>();
  let head = 0;

  while (head < queue.length) {
    const u = queue[head++];
    topoOrder.push(u);
    topoSet.add(u);

    for (const v of adj.get(u) ?? []) {
      const nextDeg = (inDegree.get(v) ?? 0) - 1;
      inDegree.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  const cycleNodeIds: string[] = [];
  for (const node of uniqueNodes) {
    if (!topoSet.has(node.id)) {
      cycleNodeIds.push(node.id);
    }
  }

  const hasCycle = cycleNodeIds.length > 0;
  const isDag = !hasCycle && missingPrerequisites.length === 0 && duplicateIds.length === 0;

  return {
    isDag,
    hasCycle,
    topoOrder,
    cycleNodeIds,
    missingPrerequisites,
    duplicateIds,
  };
}

export function canUnlockDagNode<T>(
  nodes: readonly DagNode<T>[],
  unlockedIds: ReadonlySet<string> | readonly string[],
  targetId: string,
  budget?: number,
): DagUnlockCheck {
  const node = nodes.find((n) => n.id === targetId);
  if (!node) {
    return {
      ok: false,
      reason: 'Mejora no encontrada.',
      missingPrerequisites: [],
    };
  }

  const unlocked = new Set(unlockedIds);
  if (unlocked.has(node.id)) {
    return {
      ok: false,
      reason: 'Esta mejora ya fue desbloqueada.',
      missingPrerequisites: [],
    };
  }

  const missingPrerequisites = Array.from(new Set(node.prerequisites)).filter(
    (prereq) => !unlocked.has(prereq),
  );

  if (missingPrerequisites.length > 0) {
    return {
      ok: false,
      reason: 'Faltan prerrequisitos por desbloquear.',
      missingPrerequisites,
    };
  }

  if (budget !== undefined && budget < node.cost) {
    return {
      ok: false,
      reason: `Presupuesto insuficiente (requiere $${node.cost}).`,
      missingPrerequisites: [],
    };
  }

  return {
    ok: true,
    missingPrerequisites: [],
  };
}

export function aggregateDagEffects<TEffect extends Record<string, number | undefined>>(
  nodes: readonly DagNode<TEffect>[],
  unlockedIds: ReadonlySet<string> | readonly string[],
): Record<string, number> {
  const unlocked = new Set(unlockedIds);
  const totals: Record<string, number> = {};

  for (const node of nodes) {
    if (!unlocked.has(node.id)) {
      continue;
    }
    for (const [key, value] of Object.entries(node.effects)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        totals[key] = (totals[key] ?? 0) + value;
      }
    }
  }

  return totals;
}
