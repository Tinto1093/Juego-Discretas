// Camión de correo y cartas de los buzones (lógica pura del render del pueblo).
import { describe, expect, it } from 'vitest';
import { getMailboxLetters, getMailTruckPose, MAILMAN_VISIT_SEC } from '../../src/render/townRenderer';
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

  it('el camión entra por la derecha, para en la Oficina de Correo y vuelve a salir', () => {
    expect(getMailTruckPose(0, ts)).toEqual({ x: 40 * ts, parked: false, facingLeft: true });
    expect(getMailTruckPose(10, ts)).toEqual({ x: 26 * ts, parked: true, facingLeft: true });
    expect(getMailTruckPose(19, ts)?.facingLeft).toBe(false);
    expect(getMailTruckPose(30, ts)).toBeNull();
  });

  it('los buzones se llenan de cartas y el cartero los vacía al pasar', () => {
    const count = 6;
    expect(getMailboxLetters(0, 0, count)).toBe(0); // el cartero acaba de pasar
    expect(getMailboxLetters(MAILMAN_VISIT_SEC * count - 1, 0, count)).toBe(3);
    for (let t = 0; t < 200; t += 3) {
      for (let i = 0; i < count; i++) {
        const n = getMailboxLetters(t, i, count);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(3);
      }
    }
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
