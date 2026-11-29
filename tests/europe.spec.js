const {test,expect}=require('@playwright/test');

test('Europa mantém os 36 territórios na sala e ao abrir um convite pelo código',async({page,browser})=>{
  await page.goto('/');
  await page.getByLabel('Tabuleiro',{exact:true}).selectOption('europa');
  await expect(page).toHaveURL(/mapa=europa/);
  await page.locator('input[name="play-mode"][value="network"]').check({force:true});
  await page.locator('#start-game').click();
  await page.locator('#add-cpu').click();
  await page.locator('#add-cpu').click();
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
