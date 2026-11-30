const brazilMap=(()=>{
  const geometry=typeof module==='undefined'?brazilGeometry:require('./brazil-geometry');
  const bonuses={'Norte':6,'Nordeste':5,'Centro-Oeste':3,'Sudeste':4,'Sul':2};
  const missionDeck=[
    ...[['Norte','Sul'],['Nordeste','Centro-Oeste'],['Norte','Sudeste'],['Nordeste','Sul']]
      .map(pair=>({type:'continents',pair})),
    ...[['Centro-Oeste','Sul'],['Sudeste','Sul']].map(pair=>({type:'continents',pair,extra:true})),
    {type:'territories',count:21},
    {type:'fortify',count:16},
    ...[0,1,2,3].map(target=>({type:'eliminate',target,replacementCount:21}))
  ];
  const badgeOffsets={'Alagoas':[20,-3],'Sergipe':[10,13]};
  return {...geometry,bonuses,missionDeck,badgeOffsets,badgeNames:{'Distrito Federal':'DF'},passages:[],eurasiaBoundary:''};
})();
if(typeof module!=='undefined')module.exports=brazilMap;
