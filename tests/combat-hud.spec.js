const { test, expect } = require('@playwright/test');
const { regions } = require('../world');

// Mesa controlada: um empate nos dados terrestres e, em seguida, uma conquista aérea.
async function openBattle(page) {
  await page.goto('/');
  await page.evaluate(() => {
    startMatch('local', null, 3);
    state.phase = 'ataque';
    state.round = 2;
    state.turn = 0;
    state.missions = state.order.map(() => ({type:'territories', count:99}));
    state.owner[0] = 0;
    state.owner[1] = state.owner[2] = state.owner[4] = 1;
    state.troops[0] = 12;
    state.troops[1] = 8;
    state.troops[2] = 1;
    document.querySelector('#new-armies').close();
    Math.random = () => 0.99;
    render();
  });
}

test('clicar no oceano não contorna o mapa e Tab destaca o próximo território', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    startMatch('local', null, 3);
    document.querySelector('#new-armies').close();
  });
  const map = page.locator('#map');
  const ocean = await map.evaluate(svg => {
    const point = new DOMPoint(57, 220).matrixTransform(svg.getScreenCTM());
    return {x:point.x, y:point.y};
  });
  await page.mouse.click(ocean.x, ocean.y);
  await expect(map).toBeFocused();
  await expect(map).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  const territory = page.locator('#map .zone:focus-visible');
  await expect(territory).toBeFocused();
  await expect(territory).toHaveCSS('outline-style', 'solid');
});

test('o radar mantém a área de clique durante a pressão do mouse', async ({ page }) => {
  await openBattle(page);
  const radar = page.locator('#radar');
  for (const width of [1280, 820, 390]) {
    await page.setViewportSize({ width, height: 820 });
    await radar.scrollIntoViewIfNeeded();
    const rect = await radar.boundingBox();
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height * 0.22 };
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await radar.evaluate(async button => {
      getComputedStyle(button).transform;
      await Promise.all(button.getAnimations().map(a => a.finished));
    });
    const hit = await page.evaluate(({x,y}) => document.elementFromPoint(x,y)?.id, point);
    expect(hit, 'Área do radar em '+width+'px').toBe('radar');
    await page.mouse.up();
    await expect(page.locator('[data-pane="scoreboard"]')).toBeVisible();
    await page.locator('#close-pane').click();
  }
  await page.evaluate(() => {
    state.hands[0] = [0,1,2,3,4];
    state.fullAt = {0:1};
    render();
  });
  await radar.focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => render());
  await expect(page.locator('[data-pane="scoreboard"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-pane="cards"]')).toBeVisible();
});

test('ataques seguidos mostram o impacto e os dados da conquista no mesmo quadro do mapa', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const click = i => document.querySelector('[data-count="'+i+'"]').dispatchEvent(new MouseEvent('click', { bubbles:true }));
    click(0);
    click(1);
    document.querySelector('[data-mode="ar"]').click();
    click(2);
    return {
      route:document.querySelector('#popup-route').textContent,
      fill:document.querySelector('.zone[data-i="2"] .land').getAttribute('fill'),
      expected:colors[0],
      impact:!!document.querySelector('#overlay .impact-burst'),
      result:document.querySelector('#popup-result').textContent,
      battles:state.battleNumber
    };
  });
  expect(result.battles).toBe(2);
  expect(result.route).toBe(regions[0].name+' → '+regions[2].name);
  expect(result.fill).toBe(result.expected);
  expect(result.impact).toBe(true);
  expect(result.result).toContain('conquistado');
});

test('o tiro online responde ao clique e só mostra a conquista depois da confirmação', async ({ page }) => {
  await openBattle(page);
  const snapshots = await page.evaluate(() => {
    const next = structuredClone(state);
    move(next, 0, 'ar', 0, 2);
    next.rev++;
    return {before:visibleState(state, 0), after:visibleState(next, 0)};
  });
  await page.route('**/state', route => route.fulfill({ json:{state:snapshots.before, joined:3} }));
  let respond;
  const confirmation = new Promise(resolve => { respond=resolve; });
  let accepted = false;
  await page.route('**/move', async route => {
    if (!accepted) return route.fulfill({status:409, json:{error:'Aguarde a atualização da sala.'}});
    await confirmation;
    await route.fulfill({json:{state:snapshots.after}});
  });
  await page.evaluate(before => startMatch('network', {state:before, seat:0, joined:3}, 3), snapshots.before);
  const target = page.locator('[data-count="2"]');
  await page.locator('[data-count="0"]').click();
  await page.locator('[data-mode="ar"]').click();
  await target.click();
  await expect(page.locator('#msg')).toContainText('Aguarde');
  await expect(page.locator('#overlay .shot-route')).toHaveCount(0);

  accepted=true;
  await target.click();
  try {
    await expect(page.locator('#overlay .shot-route')).toBeVisible();
    await expect(page.locator('.zone[data-i="2"]')).toHaveAttribute('aria-label', /Grafite/);
    await expect(page.locator('#dice-popup')).toBeHidden();
  } finally { respond(); }
  await expect(page.locator('.zone[data-i="2"]')).toHaveAttribute('aria-label', /Vermelho/);
  await expect(page.locator('#popup-result')).toHaveText('Território conquistado');
});
