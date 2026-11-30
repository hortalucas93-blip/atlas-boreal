const {test,expect}=require('@playwright/test');
const brazil=require('../brazil');
const {createEngine}=require('../engine');

test('os 36 territórios do Brasil formam um tabuleiro conectado nas cinco regiões',()=>{
  const {regions,links,bonuses,missionDeck}=brazil;
  expect(new Set(regions.map(r=>r.name)).size).toBe(36);
  expect(regions).toHaveLength(36);
  expect([...new Set(regions.map(r=>r.continent))].sort()).toEqual(Object.keys(bonuses).sort());
  expect(Object.keys(bonuses)).toHaveLength(5);
  const engine=createEngine(brazil,4);
  const visited=new Set([0]);
  for(const i of visited)for(const j of engine.neighbors[i])visited.add(j);
  expect(visited.size).toBe(36);
  expect(links.every(([a,b])=>a!==b&&regions[a]&&regions[b])).toBe(true);
  expect(missionDeck).toHaveLength(12);
  expect(missionDeck.filter(c=>c.type==='eliminate')).toHaveLength(4);
  for(const card of missionDeck.filter(c=>c.pair))expect(card.pair.every(group=>group in bonuses)).toBe(true);
  expect(()=>engine.initial(5)).toThrow();
});

test('sala do Brasil leva os convidados ao tabuleiro certo e começa com quatro vagas',async({page,browser,request})=>{
  await page.goto('/');
  await page.locator('#board-mode').getByText('Brasil',{exact:true}).click();
  await expect(page).toHaveURL(/mapa=brasil/);
  await expect(page.locator('#cover-regions')).toHaveText('5');
  await expect(page.locator('#cover-territories')).toHaveText('36');
  await expect(page.locator('#cover-capacity')).toHaveText('3–4');
  await expect(page.locator('input[name="size"][value="5"]')).toBeDisabled();
  await page.getByText('Sala online',{exact:true}).click();
  await page.locator('#start-game').click();
  await expect(page.locator('#add-cpu')).toBeVisible();
  const url=new URL(page.url());
  const room=url.searchParams.get('sala');
  url.searchParams.delete('mapa');
  const guest=await browser.newPage();
  try{
    await guest.goto(url.href);
    await expect(guest).toHaveURL(/mapa=brasil/);
    await guest.locator('#lobby-options [data-color="2"]').click();
    await guest.locator('#confirm-colors').click();
    await expect(page.locator('#lobby-summary')).toContainText('2 de 4');
    await page.locator('#add-cpu').click();
    await page.locator('#add-cpu').click();
    await expect(page.locator('#add-cpu')).toBeDisabled();
    expect((await request.post('/join',{data:{room,color:1}})).status()).toBe(409);
    await page.locator('#start-room').click();
    for(const client of [page,guest]){
      await expect(client.locator('#setup')).toBeHidden();
      await expect(client.locator('#map .zone')).toHaveCount(36);
      const map=await client.evaluate(()=>({
        mode:gameMode,players:state.order.length,missions:document.querySelectorAll('#objective-list li').length,
        outside:regions.filter((r,i)=>!document.querySelector('.zone[data-i="'+i+'"] .land').isPointInFill(new DOMPoint(...r.center))).map(r=>r.name)
      }));
      expect(map).toEqual({mode:'brasil',players:4,missions:12,outside:[]});
    }
  }finally{await guest.close()}
});

test('o marcador DF permite reforçar por clique e toque',async({browser})=>{
  const id=brazil.regions.findIndex(r=>r.name==='Distrito Federal');
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:{width:mobile?390:1280,height:800},hasTouch:mobile,isMobile:mobile});
    try{
      await page.goto('/?mapa=brasil');
      await page.evaluate(id=>{
        startMatch('local',null,3);
        document.getElementById('new-armies').close();
        state.owner[id]=state.turn;state.troops[id]=1;
        state.continentReserve={};state.reserve=3;
        render();
      },id);
      const marker=page.locator('.district-marker');
      await expect(marker.locator('.troop-count')).toHaveText('1');
      const badge=marker.locator('rect').last();
      if(mobile)await badge.tap();else await badge.click();
      await expect(page.locator('#picker-title')).toHaveText('Distrito Federal');
      await page.locator('#picker-apply').click();
      await expect(marker.locator('.troop-count')).toHaveText('2');
    }finally{await page.close()}
  }
});
