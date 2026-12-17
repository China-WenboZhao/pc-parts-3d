import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'cooler', version: '0.2.0'};
export const generate = boardGenerator({kind: 'cooler', generator, assetFields: ({part}) => ({
  ...(part.facts?.length && {facts: part.facts}),
  coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y toward the fan or heatsink face',
    origin: 'Corner of the reference footprint. For a radiator +X follows its length and +Z its width. Flexible hoses and leads occupy the authored pose.'}
})});
