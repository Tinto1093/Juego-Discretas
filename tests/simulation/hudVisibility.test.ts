// Visibilidad progresiva de KPIs del HUD según el avance de la partida.
import { describe, expect, it } from 'vitest';
import { INITIAL_BUDGET } from '../../src/simulation/constants';
import { createInitialGameState } from '../../src/simulation/state';
import { getVisibleHudKpis } from '../../src/ui/hud';

describe('Visibilidad progresiva de KPIs del HUD', () => {
  it('al iniciar muestra solo la jornada (día y hora)', () => {
    const state = createInitialGameState();
    expect(getVisibleHudKpis(state)).toEqual({
      day: true,
      budget: false,
      reputation: false,
      suspicion: false,
    });
  });

  it('revela Dinero al avanzar del primer paso o cambiar el presupuesto', () => {
    const state = createInitialGameState();
    state.tutorialStep = 'visit_pollito';
    expect(getVisibleHudKpis(state)).toEqual({
      day: true,
      budget: true,
      reputation: false,
      suspicion: false,
    });

    const spent = createInitialGameState();
    spent.budget = INITIAL_BUDGET - 20;
    expect(getVisibleHudKpis(spent).budget).toBe(true);
  });

  it('revela Reputación al registrar paquetes o recibir ventas/reseñas', () => {
    const state = createInitialGameState();
    state.tutorialStep = 'connect_network';
    state.town.registeredOrders = 2;
    expect(getVisibleHudKpis(state)).toEqual({
      day: true,
      budget: true,
      reputation: true,
      suspicion: false,
    });
  });

  it('revela Sospecha cuando hay envíos, vigilancia, noticias o sospecha > 0', () => {
    const state = createInitialGameState();
    state.tutorialStep = 'connect_network';
    state.town.manualDispatches = 1;
    expect(getVisibleHudKpis(state)).toEqual({
      day: true,
      budget: true,
      reputation: true,
      suspicion: true,
    });
  });
});
