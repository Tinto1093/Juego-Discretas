// Panel de noticias del imperio y lo que sabe la policía.
import { describe, expect, it } from 'vitest';
import { TOWN_AMBIENT_NPCS } from '../../src/simulation/constants';
import {
  buildNpcDialogue,
  collectFromPollito,
  dispatchFromMailbox,
  registerOrderWithCarlitos,
} from '../../src/simulation/engine';
import { createInitialGameState, pushNews } from '../../src/simulation/state';

describe('Noticias del imperio', () => {
  it('nadie habla de hongos hasta la primera noticia; la primera venta la publica', () => {
    const state = createInitialGameState();
    expect(state.news).toEqual([]);
    expect(buildNpcDialogue(state, 'police').text).not.toMatch(/hongo/i);

    collectFromPollito(state);
    registerOrderWithCarlitos(state);
    expect(dispatchFromMailbox(state).ok).toBe(true);

    expect(state.news.map((n) => n.id)).toEqual(['launch']);
    expect(buildNpcDialogue(state, 'police').text).toMatch(/hongo/i);
  });

  it('cada noticia sale una sola vez y la más reciente va primero', () => {
    const state = createInitialGameState();
    pushNews(state, 'a', 'A', 'a');
    pushNews(state, 'b', 'B', 'b');
    pushNews(state, 'a', 'A otra vez', 'a');
    expect(state.news.map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('los vecinos del pueblo no mencionan hongos', () => {
    for (const npc of TOWN_AMBIENT_NPCS) {
      for (const line of npc.ambientLines) {
        expect(line).not.toMatch(/hongo|champi|Polla Joven/i);
      }
    }
  });
});
