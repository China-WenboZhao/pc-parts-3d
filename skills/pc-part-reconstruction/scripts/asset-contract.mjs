import {checkRawMeasurement} from './measurements.mjs';
import {readFile} from 'node:fs/promises';
import {isMain} from './job-files.mjs';
const states=new Set(['verified','nominal','estimated','unknown']);
const preciseKinds=new Set(['manufacturer_drawing','manufacturer_cad','physical_measurement']);
const domains=['mechanical','electrical','firmware','clearance'];
export const genders=new Set(['male_pin','female_contact','edge_pad','spring_contact','unknown']);
export const roles=new Set(['board_header','cable_plug','receptacle','edge_card_receptacle','card_edge','cpu_socket','cpu_package','mount','unknown']);
const known=f=>f&&f.status==='verified'&&f.value!==null&&f.value!=='unknown';
export function validateAsset(a){
 const errors=[],fail=m=>errors.push(m);
 if(!a||typeof a!=='object'||!Array.isArray(a.sources)||!Array.isArray(a.interfaces))return {valid:false,errors:['Asset object, sources and interfaces arrays required'],interfaceCount:0};
 if(a.schemaVersion!=='1.0'||!a.assetId)fail('schemaVersion 1.0 and assetId required');
 if(a.coordinateFrame?.units!=='mm'||a.coordinateFrame?.handedness!=='right')fail('Explicit right-handed mm authoring frame required');
 if(!a.identity?.model)fail('Exact model or explicit unknown identity required');
 const sources=new Map(a.sources.map(s=>[s.id,s]));if(sources.size!==a.sources.length)fail('Duplicate source IDs');
 for(const s of sources.values())if(!s.id||!s.kind||!s.locator||!(s.url||s.file))fail('Source requires id, kind, locator and url/file');
 function refs(ids,where,precision=false){
  if(!Array.isArray(ids)||!ids.length){fail(where+': evidence required');return;}
  for(const id of ids){const s=sources.get(id);if(!s)fail(where+': unknown source '+id);else if(precision&&(!preciseKinds.has(s.kind)||s.scope==='generic_candidate'))fail(where+': exact-part dimensional evidence required');else if(precision&&s.kind==='physical_measurement'&&(!s.instrument||!Number.isFinite(s.uncertaintyMm)||s.uncertaintyMm<=0||!s.date))fail(where+': physical measurement instrument, date and positive uncertainty required');}
 }
 function measure(m,where){if(!m||!states.has(m.status)||m.unit!=='mm'){fail(where+': invalid measurement');return;}if(m.status==='unknown'){if(m.value!==null)fail(where+': unknown value must be null');return;}if(!Number.isFinite(m.value)||m.value<0)fail(where+': finite nonnegative value required');refs(m.sourceIds,where,m.status==='verified');if((m.raw||m.status==='verified')&&!checkRawMeasurement(m).valid)fail(where+': raw measurement/unit normalization failed');if(m.status==='verified'&&(!Number.isFinite(m.toleranceMm)||m.toleranceMm<0))fail(where+': verified tolerance required');}
 function field(f,where){if(!f||!states.has(f.status)){fail(where+': evidence state required');return;}if(f.status!=='unknown')refs(f.sourceIds,where);}
 for(const [n,m] of Object.entries(a.dimensions??{}))measure(m,'dimension '+n);
 const ids=new Set();
 for(const i of a.interfaces){
  if(!i.id||ids.has(i.id))fail('Duplicate/missing interface ID');ids.add(i.id);
  if(!i.nodeName||!i.family||!roles.has(i.matingRole))fail(i.id+': named interface and explicit matingRole required');
  if(!states.has(i.identityStatus))fail(i.id+': identity evidence required');refs(i.sourceIds,i.id);
  const c=i.contacts;if(!c||!genders.has(c.gender?.value)){fail(i.id+': explicit contact gender required');continue;}
  field(c.gender,i.id+' contact gender');
  for(const n of ['positions','populated']){field(c[n],i.id+' '+n);if(c[n]?.value!==null&&(!Number.isInteger(c[n]?.value)||c[n].value<0))fail(i.id+': invalid contact count');}
  if(i.matingRole==='mount'&&(c.positions?.value!==0||c.populated?.value!==0))fail(i.id+': contactless mount must declare zero positions and contacts');
  if(Number.isInteger(c.positions?.value)&&Number.isInteger(c.populated?.value)&&c.populated.value>c.positions.value)fail(i.id+': populated contacts exceed positions');
  if(!states.has(c.layout?.status))fail(i.id+': contact layout evidence required');
  if(c.layout?.status==='verified'){refs(c.layout.sourceIds,i.id+' layout');if(c.layout.rows!==null&&c.layout.columns!==null&&c.layout.rows*c.layout.columns!==c.positions.value)fail(i.id+': grid dimensions disagree with positions');
  // A segmented layout numbers its segments continuously from 1, and together they hold every position.
  if(Array.isArray(c.layout.segments)){let next=1;for(const s of c.layout.segments){if(s?.firstPosition!==next||!Number.isInteger(s?.rows)||!Number.isInteger(s?.columns)||s.rows<1||s.columns<1){fail(i.id+': layout segments must be numbered continuously from 1');break;}next+=s.rows*s.columns;}if(next-1!==c.positions.value)fail(i.id+': layout segments disagree with positions');}}
  const missing=c.layout?.missingPositions??[];
  if(!Array.isArray(missing)||new Set(missing).size!==missing.length||missing.some(p=>!Number.isInteger(p)||p<1||p>c.positions?.value))fail(i.id+': invalid/duplicate missing contact position');
  if(Array.isArray(missing)&&c.layout?.status==='verified'&&Number.isInteger(c.positions?.value)&&Number.isInteger(c.populated?.value)&&c.populated.value!==c.positions.value-missing.length)fail(i.id+': populated count disagrees with missing positions');
  if(c.pitch)measure(c.pitch,i.id+' contact pitch');
  if(!states.has(c.pin1?.status))fail(i.id+': pin-1 orientation evidence required');
  if(c.pin1?.status==='verified')refs(c.pin1.sourceIds,i.id+' pin-1 orientation');
  if(!states.has(c.pinout?.status))fail(i.id+': pinout evidence required');
  if(c.pinout?.status==='verified'){refs(c.pinout.sourceIds,i.id+' pinout');const pins=c.pinout.pins??[],seen=new Set();if(!pins.length&&!(i.matingRole==='mount'&&c.populated?.value===0))fail(i.id+': verified pinout has no pins');if(['verified','nominal'].includes(c.populated?.status)&&pins.length!==c.populated.value)fail(i.id+': verified pinout must cover every populated contact');for(const p of pins){if(!Number.isInteger(p.position)||seen.has(p.position)||p.position<1||p.position>c.positions.value||(Array.isArray(missing)&&missing.includes(p.position)))fail(i.id+': invalid/duplicate pin number');seen.add(p.position);if(!p.function||!p.direction)fail(i.id+': pin function and direction required');refs(p.sourceIds,i.id+' pin '+p.position);}}
  if(!states.has(i.polarization?.status))fail(i.id+': keying/polarization evidence required');
  if(i.polarization?.status==='verified')refs(i.polarization.sourceIds,i.id+' keying');
  for(const [n,v] of Object.entries(i.electrical??{}))if(v&&typeof v==='object'&&'value' in v)field(v,i.id+' electrical '+n);
  if(!states.has(i.geometry?.status))fail(i.id+': geometry evidence required');
  const dims=i.geometry?.criticalDimensions??[];
  if(i.geometry?.status==='verified'){refs(i.geometry.sourceIds,i.id+' geometry',true);if(i.geometry.complete!==true||!dims.length||dims.some(m=>m.status!=='verified'))fail(i.id+': verified geometry requires complete, verified critical dimensions');}
  dims.forEach((m,n)=>measure(m,i.id+' critical dimension '+n));
  const f=i.frame;if(!states.has(f?.status))fail(i.id+': frame evidence required');
  if(f?.status==='unknown'){if(f.positionMm!==null||f.quaternion!==null)fail(i.id+': unknown frame must be null');}
  else{if(!Array.isArray(f?.positionMm)||f.positionMm.length!==3||!f.positionMm.every(Number.isFinite))fail(i.id+': invalid mating position');if(!Array.isArray(f?.quaternion)||f.quaternion.length!==4||!f.quaternion.every(Number.isFinite)||Math.abs(Math.hypot(...f.quaternion)-1)>.0001)fail(i.id+': invalid mating quaternion');refs(f?.sourceIds,i.id+' frame',f?.status==='verified');}
  const normal=i.insertion?.outwardNormal;if(normal!==null&&(!Array.isArray(normal)||normal.length!==3||!normal.every(Number.isFinite)||Math.abs(Math.hypot(...normal)-1)>.0001))fail(i.id+': invalid insertion normal');
  if(i.insertion?.status==='verified')refs(i.insertion.sourceIds,i.id+' insertion',true);
  if(i.keepOut?.status==='verified'){refs(i.keepOut.sourceIds,i.id+' keep-out',true);if(!i.keepOut.volumes?.length)fail(i.id+': verified keep-out volumes required');}
  for(const check of i.checks??[]){if(!domains.includes(check.domain)||!['compatible','incompatible','unknown','not_applicable'].includes(check.status)||!check.counterpartAssetId||!check.counterpartInterfaceId||!check.rationale)fail(i.id+': invalid pair check');if(check.status!=='unknown')refs(check.sourceIds,i.id+' '+check.domain+' check');}
 }
 if(!ids.size)fail('Individual interfaces required');
 if(a.claims?.mechanicalFit!=='unknown'||a.claims?.assemblyReady!==false)fail('Standalone asset cannot claim pair fit or assembly readiness');
 return {valid:!errors.length,errors,interfaceCount:ids.size};
}
function precision(i){const c=i.contacts;return i.identityStatus==='verified'&&i.geometry.status==='verified'&&i.geometry.complete&&i.geometry.criticalDimensions.every(m=>m.status==='verified')&&i.frame.status==='verified'&&i.insertion.status==='verified'&&i.keepOut?.status==='verified'&&c.pin1.status==='verified'&&known(c.gender)&&known(c.positions)&&known(c.populated)&&c.layout.status==='verified'&&i.polarization.status==='verified';}
function contactPair(x,y){const p=[x,y].sort().join('/');return ['female_contact/male_pin','edge_pad/spring_contact','edge_pad/female_contact'].includes(p);}
function mappedPins(i,j,check){const map=check.pinMap;if(!Array.isArray(map)||!known(i.contacts.populated)||!known(j.contacts.populated)||map.length!==i.contacts.populated.value||map.length!==j.contacts.populated.value)return 'unknown';if(new Set(map.map(p=>p.fromPosition)).size!==map.length||new Set(map.map(p=>p.toPosition)).size!==map.length)return 'unknown';for(const p of map){const from=i.contacts.pinout.pins.find(x=>x.position===p.fromPosition),to=j.contacts.pinout.pins.find(x=>x.position===p.toPosition);if(!from||!to)return 'unknown';if(from.function!==to.function)return 'incompatible';if(!((from.direction==='reference'&&to.direction==='reference')||(from.direction==='output'&&to.direction==='input')||(from.direction==='input'&&to.direction==='output')))return 'incompatible';}return 'compatible';}
function powerEvidence(x,y){if(![x.electrical?.domain,y.electrical?.domain].some(d=>['power','fan_power_control'].includes(d)))return true;return known(x.electrical?.voltageV)&&known(y.electrical?.voltageV)&&((known(x.electrical?.maxCurrentA)&&known(y.electrical?.demandCurrentA))||(known(y.electrical?.maxCurrentA)&&known(x.electrical?.demandCurrentA)));}
// An interface's keying: a hand-written contract states it as key, a generated one as polarization.code.
const keyOf=i=>i.key??i.polarization?.code??null;
export function assessMating(a,idA,b,idB){
 const validation=[validateAsset(a),validateAsset(b)];if(validation.some(v=>!v.valid))return {status:'unknown',domains:{},reasons:['Invalid asset contract'],validation};
 const x=a.interfaces.find(i=>i.id===idA),y=b.interfaces.find(i=>i.id===idB);if(!x||!y)return {status:'unknown',domains:{},reasons:['Interface not found']};
 const result={status:'unknown',domains:Object.fromEntries(domains.map(d=>[d,{status:'unknown',reasons:[]}])),reasons:[]};
 const reject=(d,r)=>result.domains[d]={status:'incompatible',reasons:[r]};
 if(x.identityStatus==='verified'&&y.identityStatus==='verified'&&x.family!==y.family)reject('mechanical','Different interface families; pin count alone does not establish mating');
 else if(x.identityStatus==='verified'&&y.identityStatus==='verified'&&keyOf(x)&&keyOf(y)&&keyOf(x)!==keyOf(y))reject('mechanical','Different keying or generation; an explicit adapter/configuration would need its own interfaces');
 if(known(x.contacts.gender)&&known(y.contacts.gender)&&!contactPair(x.contacts.gender.value,y.contacts.gender.value)&&x.matingRole!=='mount'&&y.matingRole!=='mount')reject('mechanical','Non-complementary contact genders: '+x.contacts.gender.value+' / '+y.contacts.gender.value);
 const vx=x.electrical?.voltageV,vy=y.electrical?.voltageV;if(known(vx)&&known(vy)&&vx.value!==vy.value)reject('electrical','Verified operating voltage mismatch');
 for(const [supply,load] of [[x,y],[y,x]])if(known(supply.electrical?.maxCurrentA)&&known(load.electrical?.demandCurrentA)&&load.electrical.demandCurrentA.value>supply.electrical.maxCurrentA.value)reject('electrical','Load current exceeds verified header rating');
 for(const d of domains){
  if(result.domains[d].status==='incompatible')continue;
  const checks=[[a,x,b,y],[b,y,a,x]].map(([owner,i,other,j])=>(i.checks??[]).filter(c=>c.domain===d&&c.counterpartAssetId===other.assetId&&c.counterpartInterfaceId===j.id&&c.sourceIds?.length&&c.sourceIds.every(id=>owner.sources.some(s=>s.id===id))));
  const wiring=checks.map((cs,n)=>cs.filter(c=>c.status==='compatible').map(c=>mappedPins(n?y:x,n?x:y,c)));
  if(d==='electrical'&&wiring.flat().includes('incompatible')){reject(d,'Explicit pin mapping connects different functions or conflicting signal/power directions');continue;}
  const pinMappingSupported=wiring.every(list=>list.includes('compatible'));
  const all=checks.flat(),pairSupported=checks.every(cs=>cs.some(c=>['compatible','not_applicable'].includes(c.status)));
  const countsMatch=known(x.contacts.positions)&&known(y.contacts.positions)&&x.contacts.positions.value===y.contacts.positions.value&&known(x.contacts.populated)&&known(y.contacts.populated)&&x.contacts.populated.value===y.contacts.populated.value;
  if(all.some(c=>c.status==='incompatible'))reject(d,all.filter(c=>c.status==='incompatible').map(c=>c.rationale).join('; '));
  else if(pairSupported&&((d==='mechanical'||d==='clearance')?(precision(x)&&precision(y)&&countsMatch):d==='electrical'?(x.contacts.pinout.status==='verified'&&y.contacts.pinout.status==='verified'&&x.contacts.pin1.status==='verified'&&y.contacts.pin1.status==='verified'&&pinMappingSupported&&powerEvidence(x,y)):true))result.domains[d]={status:'compatible',reasons:all.map(c=>c.rationale)};
  else result.domains[d]={status:'unknown',reasons:[d==='mechanical'||d==='clearance'?'Verified gender, pin layout/count, keying, geometry, datums and pair checks required; unequal counts require an explicit subset mapping':d==='electrical'?'Both pinouts, physical pin-1 orientation, electrical ratings and pair-specific wiring evidence required':'Pair-specific platform/firmware support evidence required']};
 }
 const s=Object.values(result.domains).map(v=>v.status);result.status=s.includes('incompatible')?'incompatible':s.every(v=>v==='compatible')?'compatible':'unknown';result.reasons=Object.entries(result.domains).filter(([,v])=>v.status!=='compatible').map(([d,v])=>d+': '+v.reasons.join('; '));return result;
}
if(isMain(import.meta.url)){const files=process.argv.slice(2);if(!files.length){console.error('Usage: node asset-contract.mjs asset.json');process.exitCode=2;}for(const f of files){try{const r=validateAsset(JSON.parse(await readFile(f,'utf8')));console.log(JSON.stringify({file:f,...r},null,2));if(!r.valid)process.exitCode=1;}catch(e){console.error(e.message);process.exitCode=1;}}}
