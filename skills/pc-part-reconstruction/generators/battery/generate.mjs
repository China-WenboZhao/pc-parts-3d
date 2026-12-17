// A standalone replacement cell or pack uses its footprint, terminals and optional lead.
// The motherboard job includes its fitted RTC battery and holder.
import {boardGenerator} from '../shared/board-generator.mjs';

export const generator = {id: 'battery', version: '0.1.0'};
export const generate = boardGenerator({kind: 'battery', generator});
