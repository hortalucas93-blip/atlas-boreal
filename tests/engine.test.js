const E=require(require('path').join(__dirname,'../engine.js'));
let ok=0,fail=0;const t=(name,cond,extra='')=>{cond?ok++:fail++;console.log((cond?'PASS ':'FAIL ')+name+(extra?' — '+extra:''))};
function play(diff,maxMoves=6000){
  const s=E.initial(3,[0,1,2],{difficulty:diff});let moves=0,maxAttacksInTurn=0,att=0,key='';
  while(s.winner===null&&moves<maxMoves){
    const k=s.round+'/'+s.turn;if(k!==key){key=k;att=0}
    const [a,...args]=E.computerMove(s,att);E.move(s,s.turn,a,...args);
    if(a==='terra'||a==='ar'){att++;maxAttacksInTurn=Math.max(maxAttacksInTurn,att)}
    s.rev++;moves++;
  }
  return {s,moves,maxAttacksInTurn};
}
for(const d of ['facil','medio','dificil']){
  let finished=0,threw=false,maxAtt=0,stats=true;
  for(let i=0;i<4;i++){try{const r=play(d);if(r.s.winner!==null)finished++;maxAtt=Math.max(maxAtt,r.maxAttacksInTurn);if(!r.s.stats||r.s.difficulty!==d)stats=false}catch(e){threw=true;console.log(e.message)}}
  t('IA '+d+' joga partidas sem erro',!threw,finished+'/4 terminaram, máx. ataques num turno = '+maxAtt);
  t('IA '+d+' registra estatísticas e dificuldade',stats);
  if(d==='facil')t('IA fácil ataca no máximo 2 vezes por turno',maxAtt<=2,'máx='+maxAtt);
}
// estatísticas do motor
const r=play('medio');const st=r.s.stats;
t('estatísticas: conquistas, dados 6 e maior ataque',st.conquests.some(v=>v>0)&&st.sixes.some(v=>v>0)&&st.biggest&&st.biggest.troops>=2,JSON.stringify({conq:st.conquests,seis:st.sixes,maior:st.biggest}));
// dificil só ataca com boa chance
const s=E.initial(3,[0,1,2],{difficulty:'dificil'});s.round=2;s.phase='ataque';const p=s.turn;
let pair=null;for(let a=0;a<s.owner.length&&!pair;a++){if(s.owner[a]!==p)continue;for(let b=0;b<s.owner.length;b++)if(s.owner[b]!==p&&E.reachable(a,b,'terra')){pair=[a,b];break}}
s.owner.forEach((o,i)=>{s.troops[i]=o===p?1:3});s.troops[pair[0]]=3;
t('IA difícil não ataca em desvantagem (3 contra 3 → ~15%)',E.computerMove(s,0)[0]==='manobrar');

for(const map of [require('../world'),require('../europe'),require('../brazil')]){
  const {createEngine}=require('../engine');
  const engine=createEngine(map);
  const state=engine.initial(4,undefined,{king:true,duos:true});
  t('Duplas alternam turnos e exigem quatro participantes',state.order.every((p,i)=>i===0||!engine.allies(state,p,state.order[i-1])));
  const last=state.order.at(-1),first=state.order[0],target=state.king.territory;
  state.round=2;state.turn=last;state.phase='manobra';state.owner[target]=first;
  engine.move(state,last,'fim');
  t('Rei do mapa dá seis tropas livres no próximo turno',state.turn===first&&state.king.bonus===6&&engine.freeReserve(state)===engine.baseAllowance(state)+6&&state.king.territory!==target);
  const a=state.owner.indexOf(first),b=[...engine.neighbors[a]][0];
  state.owner[b]=state.teams.findIndex((team,i)=>i!==first&&team===state.teams[first]);
  state.troops[a]=3;state.phase='ataque';
  let blocked=false;try{engine.move(state,first,'terra',a,b)}catch{blocked=true}
  t('Duplas bloqueiam ataques entre aliados',blocked);
}
console.log('\n'+ok+' ok, '+fail+' falhas');process.exit(fail?1:0);
