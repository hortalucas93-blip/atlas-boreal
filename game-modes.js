const gameModes = {
  mundo: {name:'Mundo clássico',maxPlayers:6},
  europa: {name:'Europa',maxPlayers:4},
  brasil: {name:'Brasil',maxPlayers:4}
};

function normalizeGameMode(id){
  return typeof id==='string'&&Object.hasOwn(gameModes,id)?id:'mundo';
}

function setGameModeParam(url,id){
  if(id==='mundo')url.searchParams.delete('mapa');
  else url.searchParams.set('mapa',id);
}

if(typeof module!=='undefined')module.exports={gameModes,normalizeGameMode,setGameModeParam};
