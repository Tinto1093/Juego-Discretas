import { expect, test } from '@playwright/test';

test.describe('Flujos principales de UI y partida', () => {
  test('carga la app sin errores, supera la intro, abre modales y cambia de vista', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location();
        consoleErrors.push(`${msg.text()} (${loc.url || 'sin-url'})`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');

    // Canvas principal visible y cinemática de intro activa
    await expect(page.locator('#game-canvas')).toBeVisible();
    await expect(page.locator('.intro-modal')).toBeVisible();

    // Avanzar una diapositiva con Space y luego omitir la intro con Escape
    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    await expect(page.locator('.intro-modal')).toBeHidden();

    // Verificar KPIs principales del HUD en vista pueblo
    await expect(page.locator('#kpi-budget')).toBeVisible();
    await expect(page.locator('#hud-root')).toContainText('Dinero');
    await expect(page.locator('#hud-root')).toContainText('Reputación');
    await expect(page.locator('#hud-root')).toContainText('Sospecha');
    await expect(page.locator('#hud-root')).toContainText('Jornada');

    // En vista pueblo el panel de construcción de red no debe mostrarse
    await expect(page.locator('.hud-build-panel')).toBeHidden();

    // Abrir menú [F] -> Inventario -> cerrar con Escape
    await page.keyboard.press('f');
    await expect(page.locator('.char-menu-modal')).toBeVisible();
    await page.locator('.char-menu-modal button', { hasText: 'Inventario' }).click();
    await expect(page.locator('.inv-grid')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.char-menu-modal')).toBeHidden();

    // Abrir modal de Grafos [G] -> cerrar con Escape
    await page.keyboard.press('g');
    await expect(page.locator('.graph-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.graph-modal')).toBeHidden();

    // Abrir árbol de progresión [L] -> cerrar con Escape
    await page.keyboard.press('l');
    await expect(page.locator('.pc-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.pc-modal')).toBeHidden();

    // Pausar [P] y reanudar [P]
    await page.keyboard.press('p');
    await expect(page.locator('.pause-modal')).toBeVisible();
    await page.keyboard.press('p');
    await expect(page.locator('.pause-modal')).toBeHidden();

    // Cambiar a vista Red con Tab (debe mostrar panel de construcción) y volver a Pueblo
    await page.keyboard.press('Tab');
    await expect(page.locator('.hud-build-panel')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('.hud-build-panel')).toBeHidden();

    // Mover al personaje en el pueblo sin errores
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(200);
    await page.keyboard.up('KeyD');

    expect(failedResponses, `Respuestas HTTP con error: ${failedResponses.join('\n')}`).toEqual([]);
    expect(consoleErrors, `Errores de consola: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(pageErrors, `Excepciones de página: ${pageErrors.join('\n')}`).toEqual([]);
  });

  test('persiste el progreso en localStorage al recargar la página', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.locator('.intro-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.intro-modal')).toBeHidden();

    // Verificar que se haya guardado el estado en localStorage
    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('htsm_save_v1')))
      .not.toBeNull();

    // Recargar y comprobar que la intro no vuelve a aparecer
    await page.reload();
    await expect(page.locator('#game-canvas')).toBeVisible();
    await expect(page.locator('.intro-modal')).toBeHidden();
    await expect(page.locator('#kpi-budget')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
