// Usage: node scripts/generate-europe.cjs <admin1.shp> <Natural Earth Ukraine POV admin0.shp> <mapshaper module directory>
// Natural Earth 1:10m (public domain): https://www.naturalearthdata.com/downloads/10m-cultural-vectors/
const fs = require('node:fs');
const path = require('node:path');
const [admin1, admin0, dependency] = process.argv.slice(2);
if (!admin1 || !admin0 || !dependency) {
  throw new Error('Informe os dois shapefiles do Natural Earth e o diretório do Mapshaper.');
}
const mapshaper = require(path.resolve(dependency));
const projection = '+proj=laea +lat_0=55 +lon_0=16 +datum=WGS84 +units=m';

// Keys double as stable game territory IDs. Anchors sit inside each grouped region.
const anchors = [
  [-19,65],[-4.2,57],[-8.5,53.5],[-1.3,52.3],[8.4,61],[16,62.8],[27.5,64.5],[9.4,56.3],
  [-8.05,41.48],[-8,38.85],[-0.65,41.65],[-4,39.3],[4.8,51.25],[2.25,48.7],[1.7,44.3],
  [8.2,46.85],[10.4,45.28],[13.3,42],[12.4,52.8],[8.85,50.6],[15.3,49.9],[13.7,47.7],
  [19.45,47.7],[24.9,45.7],[17.9,43.9],[25.05,42.6],[38.5,62],[49.1,56],[25.4,59],
  [25.3,56.9],[19.6,52.9],[20.8,50.35],[28.25,53.5],[37.5,55.7],[24,55.4],[32.2,49]
];
const countries = {
  ISL:0, IRL:2, IMN:3, NOR:4, SWE:5, FIN:6, DNK:7,
  BEL:12, NLD:12, LUX:12, JEY:13, GGY:13, AND:14, MCO:14, CHE:15, LIE:15,
  SMR:17, VAT:17, CZE:20, AUT:21, HUN:22, SVK:22, ROU:23, MDA:23,
  SVN:24, HRV:24, BIH:24, MNE:24, SRB:24, KOS:24, BGR:25,
  EST:28, LVA:29, BLR:32, LTU:34, UKR:35
};
const codes = {
  porto:'PT-01 PT-03 PT-04 PT-09 PT-13 PT-16 PT-17 PT-18',
  barcelona:'ES-NA ES-SS ES-VI ES-BI ES-LO ES-Z ES-HU ES-TE ES-L ES-GI ES-B ES-T ES-CS ES-V ES-A ES-PM',
  paris:'02 08 10 14 18 21 22 27 28 29 35 36 37 41 44 45 49 50 51 52 53 54 55 56 57 58 59 60 61 62 67 68 70 72 75 76 77 78 79 86 88 89 90 91 92 93 94 95',
  berlim:'DE-BE DE-BB DE-HB DE-HH DE-MV DE-NI DE-SH DE-SN DE-ST DE-TH',
  cracovia:'PL-DS PL-OP PL-SL PL-MA PL-SK PL-PK PL-LU',
  petersburgo:'RU-SPE RU-LEN RU-KR RU-MUR RU-ARK RU-VLG RU-NGR RU-PSK RU-KGD',
  kazan:'RU-TA RU-NIZ RU-CU RU-ME RU-MO RU-PNZ RU-ULY RU-SAM RU-SAR RU-KIR RU-UD RU-BA RU-PER',
  moscou:'RU-MOW RU-MOS RU-TVE RU-YAR RU-KOS RU-IVA RU-VLA RU-RYA RU-TUL RU-KLU RU-SMO RU-BRY RU-ORL RU-KRS RU-BEL RU-VOR RU-LIP RU-TAM RU-ROS RU-VGG'
};
const northernItaly = "Valle d'Aosta|Piemonte|Liguria|Lombardia|Trentino-Alto Adige|Veneto|Friuli-Venezia Giulia|Emilia-Romagna".split('|');

function territory(row) {
  const {adm0_a3: country, iso_3166_2: code, geonunit, region} = row;
  const inGroup = group => codes[group].split(' ').includes(code);
  if (code === 'UA-43' || code === 'UA-40') return 35; // Crimeia e Sebastopol.
  if (country === 'GBR') return geonunit === 'Scotland' ? 1 : geonunit === 'Northern Ireland' ? 2 : 3;
  if (country === 'NOR' && (code === 'NO-21' || code === 'NO-X01~')) return undefined;
  if (country === 'PRT') return ['PT-20','PT-30'].includes(code) ? undefined : inGroup('porto') ? 8 : 9;
  if (country === 'ESP') return ['ES-CE','ES-ML','ES-TF','ES-GC'].includes(code) ? undefined : inGroup('barcelona') ? 10 : 11;
  if (country === 'FRA') return /^FR-(\d\d|2[AB])$/.test(code) ? (codes.paris.split(' ').includes(code.slice(3)) ? 13 : 14) : undefined;
  if (country === 'ITA') return northernItaly.includes(region) ? 16 : 17;
  if (country === 'DEU') return inGroup('berlim') ? 18 : 19;
  if (country === 'POL') return inGroup('cracovia') ? 31 : 30;
  if (country === 'RUS') {
    if (inGroup('petersburgo')) return 26;
    if (inGroup('kazan')) return 27;
    if (inGroup('moscou')) return 33;
  }
  return countries[country];
}

function restoreRing(ids, arcs) {
  return ids.flatMap((id, i) => {
    const points = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
    return i === 0 ? points : points.slice(1);
  });
}

function ringArea(ring) {
  let sum = 0;
  for (let i=1; i<ring.length; i++) {
    sum += ring[i-1][0] * ring[i][1] - ring[i][0] * ring[i-1][1];
  }
  return Math.abs(sum / 2);
}

async function run() {
  const quote = value => JSON.stringify(path.resolve(value).replaceAll('\\','/'));
  const labels = {
    type:'FeatureCollection',
    features: anchors.map((coordinates,id)=>({type:'Feature',properties:{id},geometry:{type:'Point',coordinates}}))
  };
  const source = quote(admin1);
  const fields = 'adm1_code,adm0_a3,iso_3166_2,geonunit,region';
  const rows = JSON.parse(Object.values(await mapshaper.applyCommands(
    '-i '+source+' -filter-fields '+fields+' -o format=json', {}
  ))[0]);
  const mapping = rows.map(row=>({adm1_code:row.adm1_code,id:territory(row)})).filter(row=>row.id !== undefined);
  const output = await mapshaper.applyCommands(
    '-i '+source+' -join ids.json keys=adm1_code,adm1_code fields=id -filter \'id!=null\' '+
    '-explode -filter \'$.centroidX >= -28 && $.centroidX < 63 && $.centroidY > 35 && $.centroidY < 70\' '+
    '-dissolve id -proj \''+projection+'\' '+
    '-simplify dp interval=1750 keep-shapes -o regions.topojson format=topojson no-quantization',
    {'ids.json':JSON.stringify(mapping)}
  );
  const outlines = JSON.parse(output['regions.topojson']);
  const shapes = Object.values(outlines.objects)[0].geometries.sort((a,b)=>a.properties.id-b.properties.id);
  if (shapes.length !== anchors.length) throw new Error('A base deve produzir os 36 territórios.');
  const polygons = shape=>shape.type === 'Polygon' ? [shape.arcs] : shape.arcs;
  const rings = shapes.map(shape=>polygons(shape).map(polygon=>polygon.map(ring=>restoreRing(ring,outlines.arcs))));
  const points = rings.flat(3);
  const left = Math.min(...points.map(p=>p[0]));
  const right = Math.max(...points.map(p=>p[0]));
  const bottom = Math.min(...points.map(p=>p[1]));
  const top = Math.max(...points.map(p=>p[1]));
  const scale = Math.min(805/(right-left), 489/(top-bottom));
  const point = ([x,y])=>[+(600+(x-(left+right)/2)*scale).toFixed(1),+(262.5-(y-(top+bottom)/2)*scale).toFixed(1)];
  const contextBounds = [(left+right)/2-415/scale,(top+bottom)/2-262.5/scale,
    (left+right)/2+415/scale,(top+bottom)/2+262.5/scale].join(',');
  const svgPath = polygons=>polygons.flatMap(polygon=>{
    if (ringArea(polygon[0])*scale**2 < 0.26) return [];
    return polygon.filter((ring,i)=>!i||ringArea(ring)*scale**2>=0.26)
      .map(ring=>'M'+ring.slice(0,-1).map(p=>point(p).join(' ')).join('L')+'Z');
  }).join('');

  const labelData = await mapshaper.applyCommands(
    '-i anchors.json -proj \''+projection+'\' -o anchors-out.json format=geojson gj2008',
    {'anchors.json':JSON.stringify(labels)}
  );
  const centers = JSON.parse(labelData['anchors-out.json']).features.map(f=>point(f.geometry.coordinates));
  const contextData = await mapshaper.applyCommands(
    '-i '+quote(admin0)+' -clip bbox=-65,10,120,88 -dissolve -proj \''+projection+'\' -clip bbox='+contextBounds+
    ' -simplify dp interval=3000 -o context.json format=geojson geojson-type=FeatureCollection gj2008',
    {}
  );
  const contextRings = JSON.parse(contextData['context.json']).features.flatMap(
    ({geometry:g})=>g.type==='Polygon'?[g.coordinates]:g.coordinates
  );

  // Identify shared border arcs so that links without a land border can be drawn.
  const owners = outlines.arcs.map(()=>new Set());
  for (const shape of shapes) {
    for (const id of shape.arcs.flat(Infinity)) owners[id < 0 ? ~id : id].add(shape.properties.id);
  }
  const landLinks = new Set();
  for (const set of owners) {
    if (set.size === 2) landLinks.add([...set].sort((a,b)=>a-b).join(':'));
  }
  const body = '// Generated by scripts/generate-europe.cjs from Natural Earth 1:10m (public domain).\n'+
    'const europeGeometry = {\n'+
    '  centers: '+JSON.stringify(centers)+',\n'+
    '  outlines: [\n'+rings.map(ring=>'    '+JSON.stringify(svgPath(ring))).join(',\n')+'\n  ],\n'+
    '  context: '+JSON.stringify(svgPath(contextRings))+',\n'+
    '  landLinks: '+JSON.stringify([...landLinks].sort())+'\n};\n'+
    "if(typeof module!=='undefined')module.exports=europeGeometry;\n";
  fs.writeFileSync(path.join(__dirname,'..','europe-geometry.js'),body);
}

run().catch(error=>{console.error(error);process.exitCode=1});
