// Battery generator: the shared part generator (generators/shared/board-generator.mjs) for kind battery. A coin cell
// or a pack has no PCB (body.pcb false): its outline is its footprint, its cells and wrap look parts (cylinder, block)
// or a sculpted relief, and its terminals or plug connector instances, a plug on a lead with instance cable.
import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'battery', version: '0.1.0'};
export const generate = boardGenerator({kind: 'battery', generator});
