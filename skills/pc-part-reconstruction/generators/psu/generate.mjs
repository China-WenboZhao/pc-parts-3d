import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'psu', version: '0.1.0'};
export const generate = boardGenerator({kind: 'psu', generator, assetFields: () => ({
  coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y above the housing base',
    origin: 'Rear left bottom corner of the PSU housing. +X across its width and +Z from the AC inlet toward the DC leads.'}
})});
