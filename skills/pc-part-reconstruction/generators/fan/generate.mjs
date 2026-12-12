// Fan generator: the shared part generator (generators/shared/board-generator.mjs) for kind fan. A case or cooler fan
// has no PCB (body.pcb false): its outline is the frame's footprint, its frame, hub and blades a sculpted relief or a
// look fan read on the registered top photo, and its plug a connector instance on its lead (instance cable).
import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'fan', version: '0.1.0'};
export const generate = boardGenerator({kind: 'fan', generator});
