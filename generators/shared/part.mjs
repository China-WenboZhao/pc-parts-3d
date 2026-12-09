// part.json structure shared by every generator. Parameter values are checked against each component's
// declared params by part_build (library.mjs validateParams) before the generator runs.
import {APPEARANCE_TARGETS, homography, checkPointOrientation} from './appearance.mjs';

export const SIDES = ['top', 'bottom'];
const TIERS = ['T0', 'T1', 'T2', 'T3'];
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const positive = v => Number.isFinite(v) && v > 0;
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

// appearance.views: [{id, source, target, registration: {imagePx: 4 x [x, y], boardMm: 4 x [x, z]}, method}].
// Each view projects one photo receipt onto one target surface; method says how the points were measured.
function appearanceIssues(appearance, sources) {
  if (appearance === undefined) return [];
  if (!Array.isArray(appearance?.views)) return ['appearance.views must be a list'];
  const issues = [], ids = new Set(), targets = new Set();
  for (const [index, view] of appearance.views.entries()) {
    const where = 'appearance.views[' + index + ']' + (typeof view?.id === 'string' ? ' ' + view.id : '');
    if (typeof view?.id !== 'string' || !INSTANCE_ID.test(view.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(view.id)) issues.push(where + ': duplicate view id');
    ids.add(view?.id);
    if (!APPEARANCE_TARGETS.includes(view?.target)) issues.push(where + ': target must be one of ' + APPEARANCE_TARGETS.join(', '));
    else if (targets.has(view.target)) issues.push(where + ': only one view may project onto ' + view.target);
    targets.add(view?.target);
    const receipt = sources.find(s => s.id === view?.source);
    if (!receipt) issues.push(where + ': cites unknown source receipt ' + view?.source);
    else if (receipt.kind !== 'manufacturer_photo') issues.push(where + ': source ' + receipt.id + ' must be a manufacturer_photo receipt');
    if (typeof view?.method !== 'string' || !view.method.trim()) issues.push(where + ': method must say how the registration points were measured');
    const {imagePx, boardMm} = view?.registration ?? {};
    if (![imagePx, boardMm].every(list => Array.isArray(list) && list.length === 4 && list.every(point2))) {
      issues.push(where + ': registration needs four imagePx and four boardMm points');
      continue;
    }
    let H;
    try {
      H = homography(boardMm, imagePx);
    } catch (e) {
      issues.push(where + ': ' + e.message);
      continue;
    }
    // Check for crossed or mirrored point orders: orientation must match in board and image spaces.
    try {
      checkPointOrientation(boardMm, imagePx);
    } catch (e) {
      issues.push(where + ': ' + e.message);
      continue;
    }
    // Guard against projections that fold the board: w must be positive at every registration point.
    for (const [x, z] of boardMm) {
      if (H[6] * x + H[7] * z + H[8] <= 0) {
        issues.push(where + ': registration flips the board');
        break;
      }
    }
  }
  return issues;
}

// sources: job receipts [{id, ...}]. components: Map ref -> resolved component ({component, mating, ...}).
export function validatePart(part, {kind, sources, components}) {
  const issues = [];
  const receiptIds = new Set(sources.map(s => s.id));
  const cited = (list, where) => {
    if (!Array.isArray(list) || !list.length) issues.push(where + ' needs at least one source receipt ID');
    else for (const id of list) if (!receiptIds.has(id)) issues.push(where + ' cites unknown source receipt ' + id);
  };
  const evidence = (value, where) => {
    if (!TIERS.includes(value?.tier)) issues.push(where + '.tier must be one of ' + TIERS.join(', '));
    cited(value?.sources, where + '.sources');
  };
  if (!part || typeof part !== 'object') return ['part.json must be an object'];
  if (part.schemaVersion !== '1.0') issues.push('part.json schemaVersion must be 1.0');
  if (part.identity?.kind !== kind) issues.push('identity.kind must be ' + kind);
  for (const key of ['manufacturer', 'model']) if (typeof part.identity?.[key] !== 'string' || !part.identity[key].trim()) issues.push('identity.' + key + ' is required');
  if (part.extends != null) issues.push('extends is not supported yet; it must be null');
  const outline = part.body?.outlineMm;
  if (!positive(outline?.width) || !positive(outline?.depth)) issues.push('body.outlineMm needs positive width and depth');
  evidence(outline, 'body.outlineMm');
  if (!positive(part.body?.thicknessMm?.value)) issues.push('body.thicknessMm.value must be positive');
  evidence(part.body?.thicknessMm, 'body.thicknessMm');
  if (typeof part.inventory?.complete !== 'boolean') issues.push('inventory.complete must be true or false');
  cited(part.inventory?.sources, 'inventory.sources');
  issues.push(...appearanceIssues(part.appearance, sources));
  if (!Array.isArray(part.instances) || !part.instances.length) return [...issues, 'instances must list at least one placed component'];
  const ids = new Set();
  for (const [index, instance] of part.instances.entries()) {
    const where = 'instances[' + index + ']' + (instance?.id ? ' ' + instance.id : '');
    if (typeof instance?.id !== 'string' || !INSTANCE_ID.test(instance.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(instance.id)) issues.push(where + ': duplicate instance id');
    ids.add(instance?.id);
    const resolved = components.get(instance?.component);
    if (!resolved) issues.push(where + ': component ' + instance?.component + ' was not resolved');
    if (instance?.params !== undefined && (typeof instance.params !== 'object' || instance.params === null || Array.isArray(instance.params))) issues.push(where + ': params must be an object');
    const placement = instance?.placement;
    if (!finite3(placement?.positionMm) || !Number.isFinite(placement?.rotationDeg) || !SIDES.includes(placement?.side)) issues.push(where + ': placement needs positionMm [x, y, z], rotationDeg and side top|bottom');
    evidence(instance?.evidence?.position, where + ' evidence.position');
    evidence(instance?.evidence?.identity, where + ' evidence.identity');
    for (const key of ['position', 'identity']) if (typeof instance?.evidence?.[key]?.locator !== 'string' || !instance.evidence[key].locator.trim()) issues.push(where + ' evidence.' + key + '.locator is required');
    if (instance?.pinout !== undefined) {
      if (resolved && (!resolved.component.pinoutRequired || resolved.component.contacts?.pinout)) issues.push(where + ': a pinout override is only for pinoutRequired components without a static pinout');
      const pins = Array.isArray(instance.pinout) ? instance.pinout : [];
      if (!pins.length || pins.some(p => !Number.isInteger(p?.pos) || typeof p?.function !== 'string' || !p.function || typeof p?.direction !== 'string' || !p.direction)) issues.push(where + ': pinout entries need pos, function and direction');
      if (new Set(pins.map(p => p?.pos)).size !== pins.length) issues.push(where + ': pinout positions must be unique');
    }
  }
  return issues;
}
