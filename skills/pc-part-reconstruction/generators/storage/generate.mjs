import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'storage', version: '0.1.0'};
export const generate = boardGenerator({kind: 'storage', generator, assetFields: ({part}) => ({
  ...(part.facts?.length && {facts: part.facts})
})});
