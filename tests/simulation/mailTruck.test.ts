// Camión de correo y cartas de los buzones (lógica pura del render del pueblo).
import { describe, expect, it } from 'vitest';
import { getMailboxLetters, getMailTruckPose, MAILMAN_VISIT_SEC } from '../../src/render/townRenderer';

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
});
