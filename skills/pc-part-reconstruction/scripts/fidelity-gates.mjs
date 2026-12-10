import {readFile} from 'node:fs/promises';
import {confined,hash} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {APPEARANCE_FEATURES,DETAIL_KINDS,VIEW_MODES,wholePartViews} from './review-vocabulary.mjs';
// The appearance gate's coverage and freshness checks: the layers model.json names, the whole-part comparisons and
// the implemented details. They cannot authenticate a visual judgment; tiered-gates.mjs adds the verdict stamps.
export async function appearanceGate(root,model,review,gltf,sourceIds,modelHash,partKind){
 const appearance=[],nodes=gltf?.nodes??[],byName=new Map(nodes.map((n,i)=>[n.name,i]));
 const reachable=name=>{const found=new Set(),walk=i=>{if(found.has(i))return;found.add(i);for(const c of nodes[i]?.children??[])walk(c);};if(byName.has(name))walk(byName.get(name));return found;};
 const groups={};for(const role of ['appearance','interfaces']){groups[role]=new Set();const names=model?.layers?.[role];if(!Array.isArray(names)||!names.length)appearance.push('Missing '+role+' layer node names');for(const name of names??[]){if(!byName.has(name))appearance.push('Missing layer node: '+name);for(const i of reachable(name))groups[role].add(i);}if(![...groups[role]].some(i=>Number.isInteger(nodes[i]?.mesh)))appearance.push('Layer has no meshes: '+role);}
 if([...groups.appearance].some(i=>groups.interfaces.has(i)))appearance.push('Appearance and mating layers overlap');
 async function capture(c,issues){
  const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  if(!c?.renderFile||!sourceIds.has(c.referenceSourceId)||!vector(c.camera?.position)||!vector(c.camera?.target)||!['perspective','orthographic'].includes(c.camera?.projection)||(c.camera.projection==='perspective'?!(Number.isFinite(c.camera.fov)&&c.camera.fov>0&&c.camera.fov<180):!(Number.isFinite(c.camera.orthographicScale)&&c.camera.orthographicScale>0))||typeof c.renderer?.colorSpace!=='string'||typeof c.renderer?.toneMapping!=='string'||typeof c.renderer?.lighting!=='string'||!Number.isFinite(c.renderer?.exposure)||c.renderer.exposure<=0||!Array.isArray(c.renderer?.viewport)||c.renderer.viewport.length!==2||!c.renderer.viewport.every(n=>Number.isFinite(n)&&n>0)){issues.push('Capture requires valid source, camera and renderer metadata');return;}
  let bytes;try{bytes=await readFile(await confined(root,c.renderFile));}catch{issues.push('Missing fidelity render: '+c.renderFile);return;}
  if(hash(bytes)!==c.renderSha256)issues.push('Stale fidelity render: '+c.renderFile);
  const info=imageInfo(bytes),[width,height]=c.renderer.viewport;
  if(!info)issues.push('Fidelity render is not a PNG or JPEG image: '+c.renderFile);
  else if(info.width!==width||info.height!==height)issues.push('Fidelity render is '+info.width+'x'+info.height+' but declares viewport '+width+'x'+height+': '+c.renderFile);
 }
 const q=review?.appearance;if(q?.modelSha256!==modelHash)appearance.push('Appearance review missing or stale');
 for(const name of APPEARANCE_FEATURES){const f=q?.features?.[name];if(f?.status!=='pass'||!f.reason?.trim())appearance.push('Appearance feature not passed: '+name);}
 const views=wholePartViews(partKind);
 const hashes=[];for(const view of views)for(const mode of VIEW_MODES){const c=q?.comparisons?.find(c=>c.view===view&&c.mode===mode);if(!c){appearance.push('Missing comparison: '+view+'/'+mode);continue;}await capture(c,appearance);hashes.push(c.renderSha256);if(c.framing!=='whole_part')appearance.push('Whole-part comparison framing required');}
 if(hashes.length&&new Set(hashes).size!==views.length*2)appearance.push('Comparison views/passes must have distinct render bytes');
 for(const kind of DETAIL_KINDS)if(!(q?.details??[]).some(d=>d.kind===kind&&sourceIds.has(d.referenceSourceId)&&(byName.has(d.nodeName)||(gltf?.materials??[]).some(m=>m.name===d.materialName))))appearance.push('Detail missing source or implemented node/material: '+kind);
 return {id:'appearance',status:appearance.length?'fail':'pass',issues:appearance,action:'Restore source-like appearance with mapped details/materials and controlled beauty/geometry comparisons'};
}
