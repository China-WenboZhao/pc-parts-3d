import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'memory', version: '0.1.0'};
export const generate = boardGenerator({kind: 'memory', generator, assetFields: ({part}) => ({
  ...(part.facts?.length && {facts: part.facts})
})});
