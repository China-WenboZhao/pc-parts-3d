// CPU generator: the shared part generator (generators/shared/board-generator.mjs) for kind cpu. The package's
// substrate is the board (its outline and thickness), its lands or pins a connector instance on its bottom side, and
// its heat spreader a relief or a sculpted relief on the registered top photo.
import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'cpu', version: '0.1.0'};
export const generate = boardGenerator({kind: 'cpu', generator});
