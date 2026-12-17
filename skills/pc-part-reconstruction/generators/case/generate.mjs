// An enclosure has a floor coordinate system and mounts on many planes. Use the shared
// geometry/export path so names, sources, contact meshes and frames retain their normal meanings.
import {boardGenerator} from '../shared/board-generator.mjs';
import {caseAssemblyIssues} from './assembly.mjs';

export const assemblyIssues = asset => caseAssemblyIssues(asset.caseAssembly, asset.interfaces, asset.sources);

export const generator = {id: 'case', version: '1.0.0'};

function caseContract({part}) {
  const fields = {coordinateFrame: {
    units: 'mm', handedness: 'right', up: '+Y case height',
    origin: 'Lower rear left exterior corner; +X across the width to the right, +Z from rear to front.'
  }};
  if (part.caseAssembly !== undefined) fields.caseAssembly = part.caseAssembly;
  return fields;
}

export const generate = boardGenerator({kind: 'case', generator, assetFields: caseContract});
