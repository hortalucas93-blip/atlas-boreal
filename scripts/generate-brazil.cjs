// node scripts/generate-brazil.cjs <BR_RG_Intermediarias_2024.shp> <admin0.shp> <mapshaper directory>
// IBGE: https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2024/Brasil/
// Neighbouring land: Natural Earth 1:10m. Geometry is built offline and shipped with the game.
const fs=require('node:fs');
const path=require('node:path');
const [ibge,countries,dependency]=process.argv.slice(2);
const mapshaper=require(path.resolve(dependency));
const quoted=file=>JSON.stringify(path.resolve(file).replaceAll('\\','/'));
const projection="'+proj=laea +lat_0=-14 +lon_0=-54 +datum=WGS84 +units=m'";

// These seven states are divided along intermediate-region boundaries. Other UFs stay whole.
const subdivisions={
  AM:[['Oeste do Amazonas','1302'],['Sul do Amazonas','1303'],['Manaus e Baixo Amazonas','1301 1304']],
  PA:[['Oeste do Pará','1505 1506'],['Belém e Marajó','1501 1502 1507'],['Sudeste do Pará','1503 1504']],
  BA:[['Oeste e Sertão da Bahia','2905 2906 2907 2908 2909'],['Bahia Oriental','2901 2902 2903 2904 2910']],
  MT:[['Norte de Mato Grosso','5103 5104'],['Sul de Mato Grosso','5101 5102 5105']],
  MG:[['Minas Ocidentais','3108 3109 3110 3111 3112 3113'],['Minas Orientais','3101 3102 3103 3104 3105 3106 3107']],
  SP:[['Oeste Paulista','3503 3504 3505 3506 3507'],['Leste Paulista','3501 3502 3508 3509 3510 3511']],
  RS:[['Norte Gaúcho','4305 4306 4307 4308'],['Sul Gaúcho','4301 4302 4303 4304']]
};

function gameTerritory(row){
  const choices=subdivisions[row.SIGLA_UF];
  if(!choices)return row.NM_UF;
  const matches=choices.filter(([,codes])=>codes.split(' ').includes(row.CD_RGINT));
  if(matches.length!==1)throw Error('Divisão ausente ou duplicada: '+row.CD_RGINT);
  return matches[0][0];
}

async function generate(){
  const source='-i '+quoted(ibge);
  const rows=JSON.parse(Object.values(await mapshaper.applyCommands(source+' -o format=json',{}))[0]);
  const mapping=rows.map(row=>({code:row.CD_RGINT,name:gameTerritory(row),group:row.NM_REGIA.replace('Centro-oeste','Centro-Oeste')}));
  const files=await mapshaper.applyCommands(source+
    ' -join lookup.json keys=CD_RGINT,code fields=name,group -dissolve fields=name,group name=land'+
    ' -proj '+projection+' -simplify dp interval=1300 keep-shapes'+
    ' -o land.json format=geojson gj2008 -o topology.json format=topojson no-quantization'+
    ' -points inner + name=counters -o counters.json format=geojson gj2008'+
    ' -dissolve group target=land name=groups -o groups.json format=geojson gj2008',
    {'lookup.json':JSON.stringify(mapping)});
  const features=JSON.parse(files['land.json']).features.sort((a,b)=>a.properties.name.localeCompare(b.properties.name,'pt'));
  if(features.length!==36)throw Error('Quantidade inesperada de territórios.');
  const ids=new Map(features.map((f,i)=>[f.properties.name,i]));
  const polys=g=>g.type==='Polygon'?[g.coordinates]:g.coordinates;
  const all=features.flatMap(f=>polys(f.geometry).flat(2));
  const bounds=axis=>[Math.min(...all.map(p=>p[axis])),Math.max(...all.map(p=>p[axis]))];
  const [xmin,xmax]=bounds(0),[ymin,ymax]=bounds(1);
  const scale=Math.min(520/(xmax-xmin),492/(ymax-ymin)),cx=(xmin+xmax)/2,cy=(ymin+ymax)/2;
  const project=([x,y])=>[600+(x-cx)*scale,262.5-(y-cy)*scale];
  const counters=JSON.parse(files['counters.json']).features;
  const district=counters.find(f=>f.properties.name==='Distrito Federal');
  const [fx,fy]=project(district.geometry.coordinates);
  // Enlarge the DF in place. Apply the same continuous deformation to both
  // sides of every shared border, including regional highlights and counters.
  const core=7,radius=55,magnification=3.8;
  function point(position){
    let [x,y]=project(position);
    const dx=x-fx,dy=y-fy,distance=Math.hypot(dx,dy);
    if(distance<radius){
      const extra=distance<=core?magnification-1:
        (magnification-1)*core/distance*((radius-distance)/(radius-core))**2;
      x+=dx*extra;
      y+=dy*extra;
    }
    return [+x.toFixed(1),+y.toFixed(1)];
  }
  const svg=g=>polys(g).flatMap(p=>p.map(r=>'M'+r.slice(0,-1).map(x=>point(x).join(' ')).join('L')+'Z')).join('');
  const centers=new Map(counters.map(f=>[f.properties.name,point(f.geometry.coordinates)]));
  const regions=features.map(({properties:{name,group}})=>({name,continent:group,center:centers.get(name)}));
  const continentBorders=Object.fromEntries(JSON.parse(files['groups.json']).features.map(f=>[f.properties.group,svg(f.geometry)]));
  const topology=JSON.parse(files['topology.json']);
  const owners=topology.arcs.map(()=>new Set());
  for(const g of Object.values(topology.objects)[0].geometries){
    for(const arc of g.arcs.flat(Infinity))owners[arc<0?~arc:arc].add(ids.get(g.properties.name));
  }
  const links=new Map();
  for(const border of owners){
    if(border.size!==2)continue;
    const pair=[...border].sort((a,b)=>a-b);
    links.set(pair.join(':'),pair);
  }
  const extent=[cx-415/scale,cy-262.5/scale,cx+415/scale,cy+262.5/scale].join(',');
  const coast=await mapshaper.applyCommands('-i '+quoted(countries)+
    ' -clip bbox=-96,-60,-15,25 -dissolve -proj '+projection+' -clip bbox='+extent+
    ' -simplify dp interval=2200 -o context.json format=geojson geojson-type=FeatureCollection gj2008',{});
  const context=JSON.parse(coast['context.json']).features.map(f=>svg(f.geometry)).join('');
  const geometry={regions,outlines:features.map(f=>svg(f.geometry)),links:[...links.values()],continentBorders,context};
  const output='// Generated from IBGE 2024 and Natural Earth by scripts/generate-brazil.cjs.\n'+
    'const brazilGeometry='+JSON.stringify(geometry,null,1)+';\n'+
    "if(typeof module!=='undefined')module.exports=brazilGeometry;\n";
  fs.writeFileSync(path.join(__dirname,'..','brazil-geometry.js'),output);
}

generate().catch(error=>{console.error(error);process.exitCode=1});
