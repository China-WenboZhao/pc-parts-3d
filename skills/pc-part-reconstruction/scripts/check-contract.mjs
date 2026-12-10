import assert from 'node:assert/strict';
import {validateAsset,assessMating} from './asset-contract.mjs';
const vf=value=>({value,status:'verified',sourceIds:['manual']});
const board={schemaVersion:'1.0',assetId:'synthetic-header',identity:{manufacturer:'SYNTHETIC',model:'Test fixture'},coordinateFrame:{units:'mm',handedness:'right'},sources:[{id:'manual',kind:'manufacturer_manual',file:'synthetic.pdf',locator:'Synthetic fixture only'},{id:'front-photo',kind:'manufacturer_photo',file:'synthetic.png',locator:'Synthetic fixture only'}],interfaces:[{id:'CHA_FAN1',nodeName:'interface:CHA_FAN1',label:'Synthetic fan header',family:'pc-fan',matingRole:'board_header',identityStatus:'verified',sourceIds:['manual'],contacts:{gender:vf('male_pin'),positions:vf(4),populated:vf(4),layout:{rows:1,columns:4,missingPositions:[],status:'verified',sourceIds:['manual']},modeledCount:null,pin1:{status:'unknown',sourceIds:[]},pinout:{status:'verified',view:'Synthetic mating face',sourceIds:['manual'],pins:['ground','power','tach','pwm'].map((fn,n)=>({position:n+1,function:fn,direction:['reference','output','input','output'][n],sourceIds:['manual']}))}},polarization:{code:'pc-fan-polarized',status:'nominal',sourceIds:['manual']},electrical:{},geometry:{status:'estimated',sourceIds:['front-photo'],complete:false,criticalDimensions:[{name:'width',value:10,unit:'mm',status:'estimated',toleranceMm:null,sourceIds:['front-photo']}]},frame:{positionMm:[0,0,0],quaternion:[0,0,0,1],status:'estimated',sourceIds:['front-photo']},insertion:{outwardNormal:[0,0,1],status:'estimated',sourceIds:['front-photo']},keepOut:{status:'unknown',sourceIds:[],volumes:[]},checks:[]}],claims:{mechanicalFit:'unknown',assemblyReady:false}};
let passed=0;const test=(n,fn)=>{fn();passed++;console.log('PASS '+n);},copy=structuredClone;
const field=v=>({value:v,status:'verified',sourceIds:['test']});
function pair(){
 const a=copy(board),b=copy(board);
 for(const [j,o] of [a,b].entries()){o.assetId='synthetic-'+j;o.identity={manufacturer:'TEST ONLY',model:'Synthetic fixture',revision:'test'};o.sources.push({id:'test',kind:'manufacturer_drawing',title:'Synthetic test evidence, not hardware verification',file:'synthetic-test',locator:'Test fixture'});o.interfaces=[copy(board.interfaces.find(i=>i.id==='CHA_FAN1'))];const i=o.interfaces[0];i.id='endpoint';i.family='pc-fan';i.matingRole=j?'cable_plug':'board_header';i.contacts.gender=field(j?'female_contact':'male_pin');i.contacts.positions=field(4);i.contacts.populated=field(4);i.contacts.layout={rows:1,columns:4,status:'verified',sourceIds:['test'],missingPositions:[]};i.contacts.pin1={status:'verified',sourceIds:['test']};i.geometry={status:'verified',complete:true,sourceIds:['test'],criticalDimensions:[{name:'test-width',value:10,unit:'mm',status:'verified',toleranceMm:.1,sourceIds:['test']}],omittedFeatures:[]};i.frame.status='verified';i.frame.sourceIds=['test'];i.insertion.status='verified';i.insertion.sourceIds=['test'];i.polarization={status:'verified',code:'pc-fan-polarized',sourceIds:['test']};i.keepOut={status:'verified',sourceIds:['test'],volumes:[{type:'aabb',minMm:[0,0,0],maxMm:[1,1,1]}]};i.electrical={domain:'fan_power_control',voltageV:field(12),...(j?{demandCurrentA:field(.2)}:{maxCurrentA:field(1)})};}
 for(const p of b.interfaces[0].contacts.pinout.pins){if(p.direction==='output')p.direction='input';else if(p.direction==='input')p.direction='output';}
 for(const [o,other] of [[a,b],[b,a]])o.interfaces[0].checks=['mechanical','electrical','firmware','clearance'].map(domain=>({domain,status:domain==='firmware'?'not_applicable':'compatible',counterpartAssetId:other.assetId,counterpartInterfaceId:'endpoint',sourceIds:['test'],rationale:'Synthetic unit test assertion only',...(domain==='electrical'?{pinMap:[1,2,3,4].map(n=>({fromPosition:n,toPosition:n}))}:{})}));
 return [a,b];
}
const assess=(a,b)=>assessMating(a,'endpoint',b,'endpoint');
test('Synthetic baseline contract validates',()=>assert.equal(validateAsset(board).valid,true));
test('Complete synthetic evidence can pass',()=>{const [a,b]=pair();assert.equal(assess(a,b).status,'compatible');});
test('Male header cannot mate to male pins',()=>{const [a,b]=pair();b.interfaces[0].contacts.gender=field('male_pin');assert.equal(assess(a,b).status,'incompatible');});
test('Female contacts cannot mate to female contacts',()=>{const [a,b]=pair();a.interfaces[0].contacts.gender=field('female_contact');assert.equal(assess(a,b).status,'incompatible');});
test('Different keying rejects mechanically, stated as key or, as the generator writes it, as polarization.code',()=>{
 for(const keyed of [(i,k)=>{i.key=k;},(i,k)=>{i.polarization={...i.polarization,code:k};}]){const [a,b]=pair();keyed(a.interfaces[0],'A');keyed(b.interfaces[0],'B');assert.equal(assess(a,b).domains.mechanical.status,'incompatible');}
});
test('Unknown contact gender never passes',()=>{const [a,b]=pair();b.interfaces[0].contacts.gender={value:'unknown',status:'unknown',sourceIds:[]};assert.equal(assess(a,b).status,'unknown');});
test('EPS8 and PCIe8 do not match by pin count',()=>{const [a,b]=pair();for(const o of [a,b]){o.interfaces[0].contacts.positions=field(8);o.interfaces[0].contacts.populated=field(8);o.interfaces[0].contacts.layout={rows:2,columns:4,status:'verified',sourceIds:['test']};o.interfaces[0].contacts.pinout.pins=Array.from({length:8},(_,n)=>({position:n+1,function:'synthetic',direction:'reference',sourceIds:['test']}));assert.equal(validateAsset(o).valid,true);}a.interfaces[0].family='eps-cpu-power';b.interfaces[0].family='pcie-aux-power';assert.equal(assess(a,b).status,'incompatible');});
test('Verified 5V fan and 12V header reject electrically',()=>{const [a,b]=pair();b.interfaces[0].electrical.voltageV=field(5);assert.equal(assess(a,b).domains.electrical.status,'incompatible');});
test('Fan current above header capacity rejects',()=>{const [a,b]=pair();b.interfaces[0].electrical.demandCurrentA=field(1.2);assert.equal(assess(a,b).domains.electrical.status,'incompatible');});
test('3-pin/4-pin pairing needs an explicit subset mapping',()=>{const [a,b]=pair();b.interfaces[0].contacts.positions=field(3);b.interfaces[0].contacts.populated=field(3);b.interfaces[0].contacts.layout.columns=3;b.interfaces[0].contacts.pinout.pins=b.interfaces[0].contacts.pinout.pins.slice(0,3);assert.equal(assess(a,b).status,'unknown');});
test('Unknown physical pin-1 orientation blocks positive fit',()=>{const [a,b]=pair();b.interfaces[0].contacts.pin1={status:'unknown',sourceIds:[]};assert.equal(assess(a,b).status,'unknown');});
test('Unknown pinout blocks electrical compatibility',()=>{const [a,b]=pair();b.interfaces[0].contacts.pinout={status:'unknown',sourceIds:[],pins:[]};assert.equal(assess(a,b).status,'unknown');});
test('Populated count cannot exceed positions',()=>{const [a]=pair();a.interfaces[0].contacts.populated=field(5);assert.equal(validateAsset(a).valid,false);});
test('Grid count must agree with available positions',()=>{const [a]=pair();a.interfaces[0].contacts.layout.columns=8;assert.equal(validateAsset(a).valid,false);});
test('A missing pair-specific electrical assertion remains unknown',()=>{const [a,b]=pair();b.interfaces[0].checks=b.interfaces[0].checks.filter(c=>c.domain!=='electrical');assert.equal(assess(a,b).status,'unknown');});
test('Standalone assembly-ready claim is rejected',()=>{const [a]=pair();a.claims.assemblyReady=true;assert.equal(validateAsset(a).valid,false);});
test('Electrical support needs an explicit per-pin mating map',()=>{const [a,b]=pair();delete a.interfaces[0].checks.find(c=>c.domain==='electrical').pinMap;assert.equal(assess(a,b).status,'unknown');});
test('A power-to-ground mapping is rejected',()=>{const [a,b]=pair();const map=a.interfaces[0].checks.find(c=>c.domain==='electrical').pinMap;map[0].toPosition=2;map[1].toPosition=1;assert.equal(assess(a,b).domains.electrical.status,'incompatible');});
test('Missing verified voltage blocks electrical approval',()=>{const [a,b]=pair();b.interfaces[0].electrical.voltageV={value:null,status:'unknown',sourceIds:[]};assert.equal(assess(a,b).status,'unknown');});
test('Missing load rating blocks power approval',()=>{const [a,b]=pair();delete b.interfaces[0].electrical.demandCurrentA;assert.equal(assess(a,b).status,'unknown');});
test('Verified segmented layouts must number their segments continuously and hold every position',()=>{
 const [a]=pair(),c=a.interfaces[0].contacts;
 c.layout={rows:null,columns:null,numbering:'segmented',segments:[{firstPosition:1,rows:1,columns:3,numbering:'row_major'},{firstPosition:4,rows:1,columns:1,numbering:'row_major'}],missingPositions:[],status:'verified',sourceIds:['test']};
 assert.deepEqual(validateAsset(a).errors,[]);
 c.layout.segments[1].firstPosition=5;
 assert.match(validateAsset(a).errors.join('; '),/endpoint: layout segments must be numbered continuously from 1/);
 c.layout.segments[1]={firstPosition:4,rows:1,columns:2,numbering:'row_major'};
 assert.match(validateAsset(a).errors.join('; '),/endpoint: layout segments disagree with positions/);
});
console.log(passed+' connector and evidence guardrail tests passed');
