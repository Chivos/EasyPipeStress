// Outils des tests de l'interface : serveur de fichiers, navigateur, ouverture de l'application.
// Playwright n'est pas une dépendance du projet : il est cherché parmi les modules disponibles
// (voir README, « Tests »). Le navigateur est celui de Playwright ou, à défaut, Chrome.

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/** Sert le dépôt sur un port libre de la machine. */
async function serve() {
  const server = createServer(async (req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try {
      assert.ok(file.startsWith(ROOT));
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': `${TYPES[path.extname(file)] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

async function launch() {
  let chromium;
  try {
    ({ chromium } = createRequire(import.meta.url)('playwright'));
  } catch {
    throw new Error('Playwright absent : npm install --no-save playwright, puis npx playwright install chromium (ou Chrome installé sur la machine).');
  }
  // langue système en UTF-8 : sans elle, le navigateur refuse les accents dans les noms de fichiers
  const env = { ...process.env, LC_ALL: 'C.UTF-8' };
  try {
    return await chromium.launch({ env });
  } catch {
    return chromium.launch({ env, channel: 'chrome' });
  }
}

/** Navigateur et serveur, à fermer après les tests. */
export async function startBrowser() {
  const [server, browser] = [await serve(), await launch()];
  return {
    /**
     * Ouvre l'application dans une session neuve. Toute erreur de la page fait échouer le test à la
     * fin, sauf celles qu'il provoque (`expected`).
     */
    async app(run, { locale = 'fr-FR', expected = null } = {}) {
      const context = await browser.newContext({ locale, viewport: { width: 1400, height: 900 } });
      context.setDefaultTimeout(10_000);
      const errors = [];
      const watch = (page) => {
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      };
      context.on('page', watch);
      try {
        const page = await context.newPage();
        await page.goto(server.url);
        await run(page, driver(page), context);
        assert.deepEqual(errors.filter((e) => !expected?.test(e)), [], 'erreurs de la page');
      } finally {
        await context.close();
      }
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}

/** Gestes courants. L'affichage suit la saisie au tour de boucle suivant : `settle` l'attend. */
function driver(page) {
  const settle = () => page.evaluate(() => new Promise((resolve) => setTimeout(() => setTimeout(resolve, 0), 0)));
  const d = {
    settle,
    modelText: () => page.evaluate(() => localStorage.getItem('easypipestress:model')),
    model: async () => JSON.parse(await d.modelText()),
    tab: async (name) => (await page.click(`#tabs button:has-text("${name}")`), settle()),
    activeTab: () => page.textContent('#tabs button.active'),
    status: () => page.textContent('#status'),
    async example(title) {
      await page.click('#btn-example');
      await page.locator('.example', { hasText: title }).locator('button').click();
      await settle();
    },
    /** Lance le calcul et attend la fin (résultats, ou message d'erreur). */
    async calculate(timeout = 20_000) {
      await page.click('#btn-run');
      await page.waitForFunction(() => !document.body.classList.contains('calculating') && /Résultats à jour|Results up to date|Calcul impossible|Analysis failed/.test(document.body.innerText), null, { timeout });
      await settle();
    },
    press: async (keys) => (await page.keyboard.press(keys), settle()),
  };
  return d;
}
