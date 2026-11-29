const {test,expect}=require('@playwright/test');
const map=require('../europe');
const engine=require('../engine').createEngine(map,4);
const cards=map.missionDeck;

test('Europa distribui cartas distintas de um baralho fixo de 12 para três ou quatro exércitos',()=>{
  const rules=new Set(cards.map(card=>JSON.stringify(card)));
  expect(cards).toHaveLength(12);
  expect(rules.size).toBe(12);
  expect(cards.filter(card=>card.type==='eliminate').map(card=>card.target)).toEqual([0,1,2,3]);
  for(const count of [3,4]){
    for(let deal=0;deal<24;deal++){
      const s=engine.initial(count,[5,2,4,0].slice(0,count));
      const dealt=s.missions.map(card=>JSON.stringify(card));
      expect(new Set(dealt).size).toBe(count);
      expect(dealt.every(text=>rules.has(text))).toBe(true);
      for(const [seat,card] of s.missions.entries()){
        if(card.type==='eliminate'){
          expect(card.target).not.toBe(seat);
          expect(s.order).toContain(card.target);
          expect(engine.missionStatus(s,seat,card).text).toContain(engine.armyNames[s.armyColors[card.target]]);
        }
        const view=engine.visibleState(s,seat);
        expect(view.mission).toEqual(card);
        expect(view.missions).toBeUndefined();
      }
    }
  }
});

test('cada carta regional exige controle completo das regiões e da terceira quando indicada',()=>{
  const regional=cards.filter(card=>card.type==='continents');
  expect(regional).toHaveLength(6);
  expect(regional.filter(card=>card.extra)).toHaveLength(2);
  for(const card of regional){
    const s=engine.initial(3);
    const required=[...card.pair];
    const ownRegions=()=>map.regions.map(r=>required.includes(r.continent)?0:1);
    s.owner=ownRegions();
    if(card.extra){
      expect(engine.missionStatus(s,0,card).done).toBe(false);
      required.push(Object.keys(map.bonuses).find(name=>!required.includes(name)));
      s.owner=ownRegions();
    }
    expect(engine.missionStatus(s,0,card).done).toBe(true);
    for(const name of required){
      const i=map.regions.findIndex(r=>r.continent===name);
      expect(i).toBeGreaterThanOrEqual(0);
      s.owner[i]=1;
      expect(engine.missionStatus(s,0,card).done).toBe(false);
      s.owner[i]=0;
    }
  }
});

test('Europa exige 21 territórios, 16 fortificados ou a eliminação pessoal do rival indicado',()=>{
  const s=engine.initial(3);
  const expansion=cards.find(c=>c.type==='territories');
  const forts=cards.find(c=>c.type==='fortify');
  const rival=cards.find(c=>c.type==='eliminate'&&c.target===1);
  const done=card=>engine.missionStatus(s,0,card).done;
  s.owner=s.owner.map((_,i)=>i<20?0:2);
  expect(done(expansion)).toBe(false);
  s.owner[20]=0;
  expect(done(expansion)).toBe(true);
  s.troops=s.owner.map((owner,i)=>i<15||owner===2?2:1);
  expect(done(forts)).toBe(false);
  s.troops[15]=2;
  expect(done(forts)).toBe(true);

  s.owner[20]=2;
  expect(done(rival)).toBe(false);
  s.eliminatedBy[1]=0;
  expect(done(rival)).toBe(true);
  for(const byOther of [true,false]){
    s.eliminatedBy[1]=byOther?2:null;
    s.surrendered=[false,!byOther,false];
    expect(engine.missionStatus(s,0,rival).replacement).toBe(true);
    expect(done(rival)).toBe(false);
    s.owner[20]=0;
    expect(done(rival)).toBe(true);
    s.owner[20]=2;
  }
});
