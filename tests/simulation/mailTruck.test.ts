// Camión de correo y cartas de los buzones (lógica pura del render del pueblo).
import { describe, expect, it } from 'vitest';
import {
  getMailboxLetters,
  getMailmanPose,
  getMailTruckPose,
  MAIL_TRUCK_ARRIVE_END_SEC,
  MAIL_TRUCK_DOOR_CLOSE_END_SEC,
  MAIL_TRUCK_LOAD_END_SEC,
  MAIL_TRUCK_PACKAGES,
  MAIL_TRUCK_PERIOD_SEC,
  MAIL_TRUCK_WIDTH,
  MAILMAN_COLLECT_END_SEC,
} from '../../src/render/townRenderer';
import { CYCLES_PER_DAY } from '../../src/simulation/constants';
import {
  collectFromPollito,
  discoverPollitoFarm,
  dispatchFromMailbox,
  registerOrderWithCarlitos,
  unlockLogisticsUpgrade,
} from '../../src/simulation/engine';
import { createInitialGameState, pushNews } from '../../src/simulation/state';

describe('Camión de correo y cartero', () => {
  const ts = 48;

  it('el camión llega menos seguido, es grande y espera a que el cartero cargue los 3 paquetes antes de irse', () => {
    expect(MAIL_TRUCK_PERIOD_SEC).toBeGreaterThanOrEqual(90);
    expect(MAIL_TRUCK_WIDTH).toBeGreaterThanOrEqual(120);

    // Durante la ronda de recolección el camión no está en el pueblo
    expect(getMailTruckPose(10, ts)).toBeNull();

    // Entra desde el puente derecho
    const arriving = getMailTruckPose(MAILMAN_COLLECT_END_SEC, ts);
    expect(arriving).toMatchObject({ x: 40 * ts, parked: false, facingLeft: true, loadedPackages: 0 });

    // Estacionado: espera mientras el cartero sube 0 -> 1 -> 2 -> 3 paquetes
    const beforeLoad = getMailTruckPose(MAIL_TRUCK_ARRIVE_END_SEC + 0.5, ts);
    expect(beforeLoad).toMatchObject({ parked: true, facingLeft: true, loadedPackages: 0, doorsOpen: true });

    const midLoad = getMailTruckPose(MAIL_TRUCK_ARRIVE_END_SEC + 10, ts);
    expect(midLoad?.parked).toBe(true);
    expect(midLoad?.loadedPackages).toBeLessThan(MAIL_TRUCK_PACKAGES);

    // Solo después de cargar los 3 paquetes arranca hacia la derecha
    const readyToGo = getMailTruckPose(MAIL_TRUCK_LOAD_END_SEC + 0.5, ts);
    expect(readyToGo).toMatchObject({ parked: true, loadedPackages: MAIL_TRUCK_PACKAGES });

    const departing = getMailTruckPose(MAIL_TRUCK_DOOR_CLOSE_END_SEC + 2, ts);
    expect(departing).toMatchObject({ parked: false, facingLeft: false, loadedPackages: MAIL_TRUCK_PACKAGES });

    expect(getMailTruckPose(MAIL_TRUCK_PERIOD_SEC - 1, ts)).toBeNull();
  });

  it('el cartero camina continuamente por el pueblo y carga paquetes sin teletransportarse', () => {
    const step = 0.25;
    let prev = getMailmanPose(0, ts);
    let sawCarrying = false;
    let sawCollectingWalk = false;

    for (let t = step; t <= MAIL_TRUCK_PERIOD_SEC; t += step) {
      const curr = getMailmanPose(t, ts);
      const jump = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      expect(jump).toBeLessThan(1.2 * ts);
      if (curr.carryingPackage) sawCarrying = true;
      if (curr.phase === 'collecting' && curr.walking) sawCollectingWalk = true;
      prev = curr;
    }

    expect(sawCarrying).toBe(true);
    expect(sawCollectingWalk).toBe(true);
  });

  it('los buzones se llenan de cartas y se vacían hasta 0..3 en todo el ciclo', () => {
    const count = 6;
    for (let t = 0; t < MAIL_TRUCK_PERIOD_SEC * 2; t += 2) {
      for (let i = 0; i < count; i++) {
        const n = getMailboxLetters(t, i, count);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(3);
      }
    }
    const minLettersPerMailbox = Array.from({ length: count }, (_, idx) => {
      let minSeen = 3;
      for (let t = 0; t < MAIL_TRUCK_PERIOD_SEC; t += 0.5) {
        minSeen = Math.min(minSeen, getMailboxLetters(t, idx, count));
      }
      return minSeen;
    });
    expect(minLettersPerMailbox.every((v) => v === 0)).toBe(true);
  });

  it('bloquea prov_pollito en Progresión [L] antes de hablar con Carlitos y solo aplica +3 de revisión de camión de día', () => {
    const state = createInitialGameState();
    expect(unlockLogisticsUpgrade(state, 'prov_pollito')).toBe(false);
    expect(state.tutorialStep).toBe('talk_carlitos');

    discoverPollitoFarm(state);
    expect(state.tutorialStep).toBe('visit_pollito');

    pushNews(state, 'truck_inspection', 'Revisión postal', 'Revisan paquetes del camión.');

    // De noche (21:00 -> cycleCount = 15/24 * CYCLES_PER_DAY): sin +3 extra por revisión del camión
    state.cycleCount = Math.floor((15 / 24) * CYCLES_PER_DAY);
    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    dispatchFromMailbox(state, 'mb_plaza');
    const nightSuspicion = state.town.suspicion;

    // De día (06:00 -> cycleCount = 0): suma +3 extra por revisión del camión
    state.cycleCount = 0;
    state.town.suspicion = 0;
    state.town.mailboxes.forEach((m) => (m.heat = 0));
    state.town.lastMailboxId = null;
    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    dispatchFromMailbox(state, 'mb_plaza');
    expect(state.town.suspicion).toBe(nightSuspicion + 3);
  });
});
