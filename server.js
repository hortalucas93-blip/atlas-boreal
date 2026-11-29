const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID,randomInt}=require('node:crypto');
const {initial,move,visibleState,armyNames,expireTurn,turnLength}=require('./engine');
const rooms=new Map();
const roomLifetime=24*60*60*1000;
setInterval(()=>{
  for(const [code,room] of rooms){
    if(Date.now()-room.lastSeen>roomLifetime)rooms.delete(code);
    else if(room.state)expireTurn(room.state);
  }
},200).unref();
function visibleMessages(room,seat){return (room.messages||[]).filter(m=>m.to==null||m.from===seat||m.to===seat)}
function lobbyInfo(room,seat){
  const {state,seats}=room;
  return {needsPassword:Boolean(room.password),privateChat:room.privateChat!==false,players:seats.length,joined:seats.filter(Boolean).length,seat,slots:seats.map(s=>s?.color??null),names:seats.map(s=>s?.name||null),started:Boolean(state),name:room.name||'',welcome:room.welcome||'',chatEnabled:room.chatEnabled!==false,turnSeconds:(room.turnMs??120000)/1000,chat:room.chat||[]};
}
const server=http.createServer(async(req,res)=>{function json(code,o){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))}
try{if(req.method==='GET'){
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file={'/':'index.html','/engine.js':'engine.js','/game.js':'game.js','/world.js':'world.js','/menu.css':'menu.css','/theme.css':'theme.css'}[pathname];
  if(typeof file!=='string')return json(404,{});
  res.writeHead(200,{'Content-Type':file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html; charset=utf-8','Cache-Control':'no-cache'});
  return res.end(fs.readFileSync(path.join(__dirname,file)));
}
if(req.method!=='POST'||req.headers['content-type']!=='application/json')return json(400,{error:'Pedido inválido.'});let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)return json(413,{error:'Pedido muito grande.'})}
const d=JSON.parse(raw);
if(req.url==='/create'){
  if(![3,4,5,6].includes(d.players))return json(400,{error:'Escolha entre 3 e 6 jogadores.'});
  if(rooms.size>=500)return json(503,{error:'Limite de salas atingido. Tente mais tarde.'});
  let code;
  do{code=String(randomInt(10000,100000))}while(rooms.has(code));
  const jokers=[0,2,3,5].includes(d.jokers)?d.jokers:3;
  const password=typeof d.password==='string'?d.password.trim().slice(0,12):'';
  rooms.set(code,{jokers,password,privateChat:d.privateChat!==false,state:null,seats:Array(d.players).fill(null),lastSeen:Date.now(),welcome:typeof d.welcome==='string'?d.welcome.trim().slice(0,100):'',chatEnabled:d.chatEnabled!==false,name:typeof d.name==='string'?d.name.trim().slice(0,40):'',turnMs:([0,60,120,180].includes(d.turnSeconds)?d.turnSeconds:120)*1000,chat:[]});
  return json(201,{code});
}
const room=rooms.get(d.room);
if(!room)return json(404,{error:'Sala não encontrada. Confira o código do convite.'});
const {seats}=room;
let {state}=room;
room.lastSeen=Date.now();
if(state)expireTurn(state);
let seat=seats.findIndex(s=>s&&s.token===d.token);
if(req.url==='/lobby')return json(200,lobbyInfo(room,seat));
if(req.url==='/unlock'){
  if(seat<0&&room.password&&d.password!==room.password)return json(403,{error:'Senha incorreta.'});
  return json(200,lobbyInfo(room,seat));
}
if(req.url==='/chat'){
  if(room.chatEnabled===false)return json(403,{error:'O chat desta sala está desativado.'});
  if(seat<0)return json(403,{error:'Entre na sala para conversar.'});
  const text=typeof d.text==='string'?d.text.trim().slice(0,200):'';
  if(text){room.chat.push({who:seats[seat].name||'Jogador '+(seat+1),c:seats[seat].color,text});room.chat=room.chat.slice(-50)}
  return json(200,lobbyInfo(room,seat));
}
if(req.url==='/leave'){
  if(state)return json(409,{error:'A partida já começou.'});
  if(seat>=0)seats[seat]=null;
  return json(200,lobbyInfo(room,-1));
}
if(req.url==='/join'){
  if(state){
    if(seat<0&&d.color!==undefined)return json(409,{error:'A última vaga já foi preenchida. Você pode assistir à partida.'});
  }else{
    if(![3,4,5,6].includes(d.players))return json(400,{error:'Escolha entre 3 e 6 jogadores.'});
    if(seats.length&&d.players!==seats.length)return json(409,{error:'A sala foi criada com '+seats.length+' vagas.'});
    if(seat<0&&room.password&&d.password!==room.password)return json(403,{error:'Senha incorreta.'});
    if(!Number.isInteger(d.color)||d.color<0||d.color>=armyNames.length)return json(400,{error:'Escolha uma cor disponível.'});
    if(seats.some((s,i)=>i!==seat&&s?.color===d.color))return json(409,{error:'Outra pessoa já escolheu essa cor. Escolha uma das cores livres.'});
    if(seat<0){
      seat=seats.indexOf(null);
      const key=typeof d.token==='string'&&/^[a-f0-9]{32}$/i.test(d.token)?d.token:randomUUID();
      seats[seat]={token:key,color:d.color};
    }else seats[seat].color=d.color;
    if(typeof d.name==='string')seats[seat].name=d.name.trim().slice(0,32);
    if(seats.every(Boolean)){
      state=initial(seats.length,seats.map(s=>s.color),{jokers:room.jokers??3});
      room.state=state;state.turnMs=room.turnMs??120000;state.turnEndsAt=Date.now()+turnLength(state);
      state.playerNames=seats.map((s,i)=>s.name||'Jogador '+(i+1));
    }
  }
  return json(200,{...lobbyInfo(room,seat),token:seats[seat]?.token||'',state:state?visibleState(state,seat):null,serverNow:Date.now()});
}
if(!state)return json(409,{error:seats.length?'Aguardando todos os jogadores confirmarem as cores.':'Abra o menu para criar a sala.'});
if(req.url==='/match-chat'){
  if(seat<0||room.chatEnabled===false)return json(403,{error:'Chat indisponível.'});
  const text=typeof d.text==='string'?d.text.trim().slice(0,200):'';
  if(!text)return json(400,{error:'Escreva uma mensagem.'});
  const to=Number.isInteger(d.to)?d.to:null;
  if(to!==null&&room.privateChat===false)return json(403,{error:'As mensagens privadas estão desativadas nesta sala.'});
  if(to!==null&&(to===seat||to<0||to>=seats.length||!seats[to]))return json(400,{error:'Escolha um jogador da partida.'});
  const messages=room.messages??=[];
  messages.push({id:(messages.at(-1)?.id||0)+1,from:seat,to,who:state.playerNames[seat],text});
  if(messages.length>80)messages.shift();
  return json(200,{messages:visibleMessages(room,seat)});
}
if(req.url==='/move'){
  if(seats.length!==state.order.length||seat<0||d.rev!==state.rev)return json(409,{error:'Aguarde a atualização da sala.'});
  move(state,seat,d.m,d.a,d.b,d.count);state.rev++;
}else if(req.url!=='/state')return json(404,{});
json(200,{state:visibleState(state,seat),joined:seats.length,messages:seat>=0&&room.chatEnabled!==false?visibleMessages(room,seat):[],serverNow:Date.now()});
}catch(e){json(400,{error:e.message})}});
const port=Number(process.env.ATLAS_PORT||3037);server.listen(port,process.env.ATLAS_BIND||'0.0.0.0',()=>{console.log('WAR 2: http://127.0.0.1:'+port);for(const [name,interfaces] of Object.entries(os.networkInterfaces()))for(const nic of interfaces||[])if(nic.family==='IPv4'&&!nic.internal)console.log(name+'   http://'+nic.address+':'+port);console.log('Mantenha esta janela aberta durante a partida.')});
