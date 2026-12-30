// Motherboard generator: the shared board generator (generators/shared/board-generator.mjs) for kind motherboard,
// with the motherboard kind rules.
import {boardGenerator} from '../shared/board-generator.mjs';

// 0.4.0: the outputs moved to the fixed job layout (output/, and model.json names output/model.glb).
export const generator = {id: 'motherboard', version: '0.4.0'};
// The motherboard kind rules, which part_build runs against model.glb: the ATX outline and holes, the registration
// points the ATX standard places, and the mating rule. They change no output.
export {kindRules, registrationPoints, facingIssue} from './kind-rules.mjs';
export {SIDE_MATERIALS} from '../shared/board-generator.mjs';
export const generate = boardGenerator({kind: 'motherboard', generator});
