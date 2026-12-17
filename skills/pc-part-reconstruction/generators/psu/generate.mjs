import {boardGenerator} from '../shared/board-generator.mjs';
import {cableAssemblyIssues} from './assembly.mjs';

export const assemblyIssues = asset => cableAssemblyIssues(asset.cableAssemblies, asset.interfaces, asset.sources);
export const generator = {id: 'psu', version: '0.2.0'};
export const generate = boardGenerator({kind: 'psu', generator, assetFields: ({part}) => ({
  ...(part.facts?.length && {facts: part.facts}),
  ...(part.cableAssemblies?.length && {cableAssemblies: part.cableAssemblies}),
  coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y above the housing base',
    origin: 'Rear left bottom corner of the PSU housing. +X across its width and +Z from the AC inlet toward the DC leads.'}
})});
