// Graphics card generator: the shared board generator (generators/shared/board-generator.mjs) for kind gpu. The
// card's PCB is the board and its bracket the rear plate (body.rearShield); its cooler shroud and backplate are
// reliefs. It has no kind rule yet: the PCIe CEM card outline and bracket are PCI-SIG members-only, so no standard
// places a position.
import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'gpu', version: '0.1.0'};
// The board mating rule: a part on the bracket (rear) photo faces out of the bracket end (-x), one inserted from the
// top faces up from its side of the PCB, and one inserted from the side faces along it.
export {facingIssue} from '../motherboard/kind-rules.mjs';
export const generate = boardGenerator({kind: 'gpu', generator});
