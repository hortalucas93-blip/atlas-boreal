const {test,expect}=require('@playwright/test');

function modeOption(page,id){
  return page.locator('#board-mode label').filter({has:page.locator('input[value="'+id+'"]')});
}

test('menu oferece os três mapas e limita Europa no solo e na mesa compartilhada',async({page})=>{
  await page.goto('/');
  await expect(page.locator('#board-mode label')).toHaveCount(3);
  await expect(modeOption(page,'mundo').locator('input')).toBeChecked();
  await expect(page.locator('#cover-territories')).toHaveText('42');
  await expect(page.locator('#cover-capacity')).toHaveText('3–6');

  await modeOption(page,'europa').click();
  await expect(page).toHaveURL(/mapa=europa$/);
  await expect(page.locator('#cover-capacity')).toHaveText('3–4');
  await expect(page.locator('#solo-note')).toContainText('2 a 3');
  await expect(page.locator('input[name="size"][value="5"]')).toBeDisabled();
  await page.getByText('Mesa compartilhada',{exact:true}).click();
  await expect(page.locator('input[name="size"][value="5"]')).toBeDisabled();
  await page.locator('#size-field label').filter({hasText:'4'}).click();
  await page.locator('#start-game').click();
  await page.locator('#confirm-colors').click();
  await expect(page.locator('#setup')).toBeHidden();
  expect(await page.evaluate(()=>state.order.length)).toBe(4);
});

test('Europa mantém os 36 territórios na sala e ao abrir um convite pelo código',async({page,browser})=>{
  await page.goto('/');
  await modeOption(page,'europa').click();
  await expect(page).toHaveURL(/mapa=europa/);
  await page.locator('input[name="play-mode"][value="network"]').check({force:true});
  await page.locator('#start-game').click();
  await page.locator('#add-cpu').click();
  await page.locator('#add-cpu').click();
  await page.locator('#add-cpu').click();
  await expect(page.locator('#lobby-summary')).toContainText('4 de 4 participantes');
  await expect(page.locator('#add-cpu')).toBeDisabled();
  const url=new URL(page.url());
  url.searchParams.delete('mapa');
  const guest=await browser.newPage();
  await guest.goto(url.href);
  await expect(guest).toHaveURL(/mapa=europa/);
  await page.locator('#start-room').click();
  await expect(page.locator('#setup')).toBeHidden();
  await expect(page.locator('#map .zone')).toHaveCount(36);
  expect(await page.evaluate(()=>state.owner.length)).toBe(36);
  const countersOutsideTheirTerritories=await page.locator('#map .zone .land').evaluateAll(
    lands=>lands.flatMap((land,i)=>land.isPointInFill(new DOMPoint(...regions[i].center))?[]:[regions[i].name])
  );
  expect(countersOutsideTheirTerritories).toEqual([]);
  await expect(page.locator('#map .zone').filter({has:page.locator('title',{hasText:'Bucareste'})})).toHaveCount(1);
  await guest.close();
});

test('servidor bloqueia a quinta vaga na Europa para pessoas e computadores',async({request})=>{
  const post=(endpoint,data)=>request.post('/'+endpoint,{data});
  const {code:room,token}=await (await post('create',{map:'europa'})).json();
  expect((await post('join',{room,color:1})).ok()).toBe(true);
  expect((await post('computers',{room,token,computers:3})).status()).toBe(409);
  expect((await post('computers',{room,token,computers:2})).ok()).toBe(true);
  expect((await post('join',{room,color:2})).status()).toBe(409);
  const started=await post('start',{room,token});
  expect(started.ok()).toBe(true);
  expect((await started.json()).state.order).toHaveLength(4);
});

test('troca de mapas mantém a página e as opções abertas',async({page})=>{
  await page.goto('/');
  await page.getByText('Sala online',{exact:true}).click();
  await page.evaluate(()=>{window.boardSwitchMarker=true});
  for(const [id,count] of [['europa','36'],['brasil','35'],['mundo','42']]){
    await page.locator('#board-mode input[value='+id+']').locator('..').click();
    await expect(page.locator('#cover-territories')).toHaveText(count);
    await expect(page.locator('#room-controls')).toBeVisible();
    expect(await page.evaluate(()=>window.boardSwitchMarker)).toBe(true);
    expect(new URL(page.url()).searchParams.get('mapa')).toBe(id==='mundo'?null:id);
  }
});
