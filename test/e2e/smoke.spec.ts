import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const E2E_RESET_URL = 'http://127.0.0.1:3101/__e2e/reset';

async function erwarteKeinHorizontalenUeberlauf(page: Page) {
  const werte = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(werte.scrollWidth).toBeLessThanOrEqual(werte.clientWidth);
}

async function pruefeAxeWcagAA(page: Page) {
  const ergebnis = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(ergebnis.violations).toEqual([]);
}

test.describe('PflegeRunde E2E-Smoke-Tests', () => {
  test.beforeEach(async ({ request }) => {
    const res = await request.post(E2E_RESET_URL);
    expect(res.status()).toBe(204);
  });

  test('Desktop + Tastatur-Check: Skip-Link, Live-Region, Formular-ARIA, CRUD & Fokusfalle', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();

    // Dauerhafter aria-live="polite"-Container ist bereits vor jeder Benutzeraktion im DOM
    const liveRegion = page.locator('main#hauptinhalt [aria-live="polite"]');
    await expect(liveRegion).toBeAttached();
    await expect(liveRegion).toHaveText('');

    // Mit Tab auf den Skip-Link springen; Enter setzt den Fokus auf <main id="hauptinhalt">
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: 'Zum Hauptinhalt springen' });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#hauptinhalt')).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();
    await expect(page.getByText('Seite nicht gefunden')).toHaveCount(0);

    // Leeres Absenden im Login setzt aria-invalid und aria-describedby
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.locator('#anmeldung-fehler')).toBeVisible();
    await expect(page.locator('#login-kennung')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#login-kennung')).toHaveAttribute(
      'aria-describedby',
      'anmeldung-fehler',
    );

    // Tabliste auf Anmeldung per Pfeiltasten wechseln
    const tabAnmelden = page.getByRole('tab', { name: 'Anmelden' });
    await tabAnmelden.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Konto erstellen' })).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Konto erstellen' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(tabAnmelden).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();

    // Als Demo-Admin Max anmelden
    await page.getByRole('button', { name: /Max.*Direkt anmelden/i }).click();
    await expect(page.getByRole('button', { name: 'WG-Haushalt', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Katze Minka' })).toBeVisible();
    await expect(liveRegion).toContainText('Angemeldet als Max.');

    // Listenwechsel über Tastatur (ArrowDown + ArrowDown + Enter) in ListenKopf
    const listenAuswahl = page.getByRole('button', { name: 'WG-Haushalt', exact: true });
    await listenAuswahl.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'WG-Haushalt' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'Büro-Pflanzen (Etage 2)' })).toBeFocused();
    await page.keyboard.press('Enter');
    const bueroAuswahl = page.getByRole('button', { name: 'Büro-Pflanzen (Etage 2)', exact: true });
    await expect(bueroAuswahl).toBeVisible();
    await expect(bueroAuswahl).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(listenAuswahl).toBeVisible();

    // Benutzermenü im Header per Pfeiltasten öffnen und per Escape zurück auf den Auslöser schließen
    const benutzerKnopf = page.getByRole('button', { name: 'Max', exact: true });
    await benutzerKnopf.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitemradio', { name: 'WG-Haushalt' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Abmelden' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(benutzerKnopf).toBeFocused();

    // Erledigt-Markierung und Rückgängig über Live-Region prüfen
    await page.getByRole('button', { name: /Katze Minka als erledigt markieren/i }).click();
    await expect(liveRegion).toContainText('Katze Minka als erledigt markiert.');
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(liveRegion).toContainText('Markierung für Katze Minka zurückgesetzt.');

    // Neues Formular öffnen und beim leeren Absenden aria-invalid sowie aria-describedby prüfen
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neuer Eintrag' })).toBeVisible();
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('#eintrag-fehler')).toBeVisible();
    for (const selector of ['#eintrag-name', '#eintrag-standort', '#eintrag-aufgabe']) {
      await expect(page.locator(selector)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator(selector)).toHaveAttribute('aria-describedby', 'eintrag-fehler');
    }

    // Eintrag "Rosmarin" anlegen (eindeutiger Name ohne Kollision mit "Kräuterbeet (Basilikum & Minze)")
    await page.locator('#eintrag-name').fill('Rosmarin');
    await page.locator('#eintrag-standort').fill('Küchenfenster');
    await page.locator('#eintrag-aufgabe').fill('Täglich leicht gießen');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Rosmarin', exact: true })).toBeVisible();

    // Detailansicht öffnen und Fokusfalle sowie Schließen per Escape im Löschdialog prüfen
    await page.getByRole('link', { name: /Rosmarin/i }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rosmarin', exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Eintrag löschen' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    const abbrechenKnopf = dialog.getByRole('button', { name: 'Abbrechen' });
    const loeschenKnopf = dialog.getByRole('button', { name: 'Ja, löschen' });
    await expect(abbrechenKnopf).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(loeschenKnopf).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(abbrechenKnopf).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rosmarin', exact: true }),
    ).toBeVisible();

    // Anschließend den Eintrag endgültig löschen
    await page.getByRole('button', { name: 'Eintrag löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(page.getByRole('button', { name: 'WG-Haushalt', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rosmarin', exact: true })).toHaveCount(0);
  });

  test('Mobile-Check (375×812) & WCAG-Reflow (320×568): kein Überlauf, Listenwechsel & Einstellungen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();
    await erwarteKeinHorizontalenUeberlauf(page);

    await page.getByRole('button', { name: /Max.*Direkt anmelden/i }).click();
    await expect(page.getByRole('button', { name: 'WG-Haushalt', exact: true })).toBeVisible();
    await erwarteKeinHorizontalenUeberlauf(page);

    // Listenwechsel über das Dropdown auf Mobilgerät
    await page.getByRole('button', { name: 'WG-Haushalt', exact: true }).click();
    await page.getByRole('option', { name: 'Büro-Pflanzen (Etage 2)' }).click();
    await expect(
      page.getByRole('button', { name: 'Büro-Pflanzen (Etage 2)', exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Büro-Pflanzen (Etage 2)', exact: true }).click();
    await page.getByRole('option', { name: 'WG-Haushalt' }).click();
    await expect(page.getByRole('button', { name: 'WG-Haushalt', exact: true })).toBeVisible();

    // Listeneinstellungen öffnen und zuerst bei 375×812, dann bei 320×568 (WCAG Reflow) prüfen
    await page.getByRole('button', { name: /Einstellungen für WG-Haushalt/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeVisible();
    await erwarteKeinHorizontalenUeberlauf(page);

    await page.setViewportSize({ width: 320, height: 568 });
    await erwarteKeinHorizontalenUeberlauf(page);

    // Zugangscode-Liste ist sichtbar und bleibt innerhalb der Viewport-Breite
    const codesListe = page.getByRole('list', { name: 'Aktuell gültige Zugangscodes' });
    await expect(codesListe).toBeVisible();
    const codeBox = await codesListe.locator('li').first().boundingBox();
    expect(codeBox).not.toBeNull();
    expect((codeBox?.x ?? 0) + (codeBox?.width ?? 0)).toBeLessThanOrEqual(320);

    // Leeres Speichern des Listennamens setzt aria-invalid und aria-describedby
    const nameInput = page.locator('#liste-name-eingabe');
    await nameInput.fill('');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('#liste-name-fehler')).toBeVisible();
    await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    await expect(nameInput).toHaveAttribute('aria-describedby', 'liste-name-fehler');

    // Großer Zurück-Button führt zurück zur Startseite
    await page.getByRole('button', { name: 'Zurück' }).click();
    await expect(page.getByRole('button', { name: 'WG-Haushalt', exact: true })).toBeVisible();
  });

  test('Dark Mode (prefers-color-scheme: dark): nutzt dunkle Tokens ohne Überlauf', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();
    const farben = await page.evaluate(() => {
      const stil = getComputedStyle(document.body);
      return {
        backgroundColor: stil.backgroundColor,
        color: stil.color,
      };
    });
    expect(farben.backgroundColor).toBe('rgb(17, 24, 17)');
    expect(farben.color).toBe('rgb(238, 244, 237)');
    await erwarteKeinHorizontalenUeberlauf(page);
  });

  test('WCAG 2.2 AA (axe-core) & <time>: keine Verstöße in Light & Dark Mode', async ({
    page,
  }) => {
    // 1. Anmeldung (Light & Dark Mode)
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Willkommen zurück' })).toBeVisible();
    await pruefeAxeWcagAA(page);

    await page.emulateMedia({ colorScheme: 'dark' });
    await pruefeAxeWcagAA(page);

    // 2. Startseite inkl. semantischer <time datetime>-Elemente (Light & Dark Mode)
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: /Max.*Direkt anmelden/i }).click();
    await expect(page.getByRole('heading', { name: 'Katze Minka' })).toBeVisible();
    const kartenZeiten = page.locator('article time[datetime]');
    await expect(kartenZeiten.first()).toBeVisible();
    expect(await kartenZeiten.count()).toBeGreaterThanOrEqual(2);
    await pruefeAxeWcagAA(page);

    await page.emulateMedia({ colorScheme: 'dark' });
    await pruefeAxeWcagAA(page);

    // 3. Detailansicht inkl. <time datetime> (Light & Dark Mode)
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('link', { name: /Katze Minka/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Katze Minka' })).toBeVisible();
    await expect(page.locator('dl time[datetime]')).toHaveCount(2);
    await pruefeAxeWcagAA(page);

    await page.emulateMedia({ colorScheme: 'dark' });
    await pruefeAxeWcagAA(page);

    // 4. Formular (Neuer Eintrag)
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'Zurück' }).click();
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Neuer Eintrag' })).toBeVisible();
    await pruefeAxeWcagAA(page);

    // 5. Listeneinstellungen inkl. <time datetime> bei 24-Stunden-Code (Light & Dark Mode)
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    await page.getByRole('button', { name: /Einstellungen für WG-Haushalt/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Listeneinstellungen' })).toBeVisible();
    await expect(page.locator('ul[aria-label="Aktuell gültige Zugangscodes"] time[datetime]').first()).toBeVisible();
    await pruefeAxeWcagAA(page);

    await page.emulateMedia({ colorScheme: 'dark' });
    await pruefeAxeWcagAA(page);
  });
});
