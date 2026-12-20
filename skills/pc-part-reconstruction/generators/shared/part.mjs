// part.json structure shared by every generator. Each instance pins a job model by name, and may give params: the
// standard's params for that instance, over the ones the model's component.json gives, so one job model serves
// several variants. part_build checks each against the standard (build.mjs effectiveParams).
import {isPartPhoto} from './source-kinds.mjs';
import {APPEARANCE_TARGETS, homography, checkPointOrientation} from './appearance.mjs';
import {variantKey} from './variants.mjs';

export const SIDES = ['top', 'bottom'];
// The side materials a body feature may name; the generator maps each to its e48523c build.js colour.
export const FEATURE_MATERIALS = ['aluminum', 'can', 'epoxy', 'nickel'];
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
// Look parts (generators/shared/looks.mjs): the generic solids a box on the top photo may be drawn as, a cylinder's
// axes and a fan's frames.
export const LOOK_SHAPES = ['block', 'choke', 'cylinder', 'heatsink', 'fan'], LOOK_AXES = ['x', 'y', 'z'], FAN_FRAMES = ['ring', 'square', 'none'];

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const positive = v => Number.isFinite(v) && v > 0;
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const outline = (v, min = 3) => Array.isArray(v) && v.length >= min && v.every(point2);
const described = v => typeof v === 'string' && v.trim() !== '';

// appearance.views: [{id, source, target, registration: {imagePx: 4 x [x, y], boardMm: 4 x [x, z]}, method}].
// Each view projects one photo receipt onto one target surface; method says how the points were measured.
function appearanceIssues(appearance, sources, body, kind) {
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
    else if (view.target === 'rear' && kind !== 'motherboard' && body?.rearShield === undefined) issues.push(where + ': target rear needs body.rearShield');
    targets.add(view?.target);
    const receipt = sources.find(s => s.id === view?.source);
    if (!receipt) issues.push(where + ': cites unknown source receipt ' + view?.source);
    else if (!isPartPhoto(receipt)) issues.push(where + ': source ' + receipt.id + ' must be a part photograph');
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

// Every source receipt ID part.json cites: each `sources` list anywhere in it, and each appearance view's source.
export function citedSourceIds(part) {
  const cited = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if ((key === 'sources' || key === 'sourceIds') && Array.isArray(child)) child.forEach(id => cited.add(id));
      else collect(child);
    }
  };
  collect(part);
  for (const view of part?.appearance?.views ?? []) cited.add(view?.source);
  return cited;
}

const finsValid = (fins, height) =>
  positive(fins?.pitchMm) && positive(fins?.thicknessMm) && fins.thicknessMm < fins.pitchMm && positive(fins?.capMm) && fins.capMm < height &&
  positive(fins?.coreHeightMm) && fins.coreHeightMm <= height &&
  Array.isArray(fins?.coreScale) && fins.coreScale.length === 2 && fins.coreScale.every(s => Number.isFinite(s) && s > 0 && s <= 1);

// The optional body parts. cited(list, where) reports a missing or unknown source receipt; evidence(value, where)
// does the same for value.sources, which may also give lib: IDs (the rear shield's ATX aperture).
function bodyIssues(body, instances, cited, evidence) {
  const issues = [];
  // outlineMm.cornerRadiusMm rounds the four corners.
  const {width, depth, cornerRadiusMm} = body?.outlineMm ?? {};
  if (cornerRadiusMm !== undefined && !(Number.isFinite(cornerRadiusMm) && cornerRadiusMm >= 0 && cornerRadiusMm < Math.min(width, depth) / 2)) {
    issues.push('body.outlineMm.cornerRadiusMm must be at least 0 and less than half the width and the depth');
  }
  // outlineMm.points: the polygon the board is cut to (a card's finger tab and key notch), within width x depth.
  const points = body?.outlineMm?.points, within = ([x, z]) => x >= -1e-6 && x <= width + 1e-6 && z >= -1e-6 && z <= depth + 1e-6;
  if (points !== undefined && !(outline(points) && points.every(within))) issues.push('body.outlineMm.points needs at least three [x, z] points within its width and depth');
  // envelopeMm: the whole part's box in the board frame, {min, max} [x, y, z], from the maker's overall size (a
  // graphics card's cooler longer than its PCB).
  const envelope = body?.envelopeMm;
  if (envelope !== undefined) {
    if (!finite3(envelope?.min) || !finite3(envelope?.max) || envelope.min.some((v, k) => v >= envelope.max[k])) issues.push('body.envelopeMm needs min and max [x, y, z], min below max on each axis');
    if (!described(envelope?.locator)) issues.push('body.envelopeMm.locator must say where the size comes from');
    if (envelope?.scope !== undefined && !['exterior', 'clearance'].includes(envelope.scope)) issues.push('body.envelopeMm.scope must be exterior or clearance');
    evidence(envelope, 'body.envelopeMm');
  }
  // pcb: false for a part with no printed circuit board (for example, a fan): nothing is drawn for the board, and the
  // outline is the part's footprint. It has no holes to drill.
  if (body?.pcb !== undefined && typeof body.pcb !== 'boolean') issues.push('body.pcb must be true or false');
  if (body?.photoTop !== undefined && typeof body.photoTop !== 'boolean') issues.push('body.photoTop must be true or false');
  if (body?.pcb === false && body?.holes !== undefined) issues.push('body.holes needs a PCB; body.pcb is false');
  // holes: drilled at the (x, z) of named instances, inside the outline.
  const holes = body?.holes;
  if (holes !== undefined) {
    if (!positive(holes?.diameterMm)) issues.push('body.holes.diameterMm must be positive');
    if (!described(holes?.method)) issues.push('body.holes.method must say how the holes were measured');
    cited(holes?.sources, 'body.holes.sources');
    const byId = new Map((Array.isArray(instances) ? instances : []).map(i => [i?.id, i]));
    if (!Array.isArray(holes?.instances) || !holes.instances.length) issues.push('body.holes.instances must name at least one instance');
    else if (new Set(holes.instances).size !== holes.instances.length) issues.push('body.holes.instances must not repeat an instance');
    for (const id of Array.isArray(holes?.instances) ? holes.instances : []) {
      const position = byId.get(id)?.placement?.positionMm;
      if (!finite3(position)) {
        issues.push('body.holes names unknown instance ' + id);
        continue;
      }
      const r = holes.diameterMm / 2;
      if (positive(r) && (position[0] - r < 0 || position[0] + r > width || position[2] - r < 0 || position[2] + r > depth)) issues.push('body.holes: the hole at ' + id + ' runs off the board outline');
    }
  }
  // features: raised board features with board (x, z) outlines.
  const features = body?.features;
  if (features !== undefined && !Array.isArray(features)) issues.push('body.features must be a list');
  const featureIds = new Set();
  for (const [index, feature] of (Array.isArray(features) ? features : []).entries()) {
    const where = 'body.features[' + index + ']' + (typeof feature?.id === 'string' ? ' ' + feature.id : '');
    if (typeof feature?.id !== 'string' || !INSTANCE_ID.test(feature.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (featureIds.has(feature.id)) issues.push(where + ': duplicate feature id');
    featureIds.add(feature?.id);
    if (!outline(feature?.outlineMm)) issues.push(where + ': outlineMm needs at least three [x, z] points');
    if (!Number.isFinite(feature?.baseMm) || !positive(feature?.heightMm)) issues.push(where + ': baseMm must be a number and heightMm positive');
    if (!FEATURE_MATERIALS.includes(feature?.material)) issues.push(where + ': material must be one of ' + FEATURE_MATERIALS.join(', '));
    if (feature?.fins !== undefined && !finsValid(feature.fins, feature.heightMm)) {
      issues.push(where + ': fins need positive pitchMm, thicknessMm below pitchMm, capMm below heightMm, coreHeightMm up to heightMm and coreScale [x, z] in (0, 1]');
    }
    if (!described(feature?.method)) issues.push(where + ': method must say how the feature was measured');
    cited(feature?.sources, where + '.sources');
  }
  // color: the board's solder-mask colour {hex: '#rrggbb', sourceId, locator}, read from a photo.
  if (body?.color !== undefined && (!/^#[0-9a-fA-F]{6}$/.test(body.color?.hex ?? '') || !described(body.color?.locator))) issues.push('body.color needs hex #rrggbb, the sourceId of the photo it was read from and a locator');
  if (body?.color !== undefined) cited([body.color?.sourceId].filter(Boolean), 'body.color.sourceId');
  // rearShield: the rear I/O plate, with rear-plane (z, -y) outlines.
  const shield = body?.rearShield;
  if (shield !== undefined) {
    if (!Number.isFinite(shield?.faceXMm) || !positive(shield?.thicknessMm) || !outline(shield?.outlineMm)) {
      issues.push('body.rearShield needs a faceXMm, a positive thicknessMm and an outlineMm of at least three [z, -y] points');
    }
    if (!Array.isArray(shield?.apertures)) issues.push('body.rearShield.apertures must be a list');
    const apertureIds = new Set();
    for (const [index, aperture] of (Array.isArray(shield?.apertures) ? shield.apertures : []).entries()) {
      const where = 'body.rearShield.apertures[' + index + ']' + (typeof aperture?.id === 'string' ? ' ' + aperture.id : '');
      if (typeof aperture?.id !== 'string' || !INSTANCE_ID.test(aperture.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
      else if (apertureIds.has(aperture.id)) issues.push(where + ': duplicate aperture id');
      apertureIds.add(aperture?.id);
      if (!outline(aperture?.outlineMm)) issues.push(where + ': outlineMm needs at least three [z, -y] points');
    }
    if (!described(shield?.method)) issues.push('body.rearShield.method must say how the shield was measured');
    evidence(shield, 'body.rearShield');
  }
  return issues;
}

// sources: job receipts [{id, ...}]. components: Map name -> resolved job model ({component, mating, ...}).
export function validatePart(part, {kind, sources, components}) {
  const issues = [];
  const receiptIds = new Set(sources.map(s => s.id));
  const cited = (list, where) => {
    if (!Array.isArray(list) || !list.length) issues.push(where + ' needs at least one source receipt ID');
    else for (const id of list) if (!receiptIds.has(id)) issues.push(where + ' cites unknown source receipt ' + id);
  };
  // Sources a lib: ID may also give, such as the ATX specification for a kind rule's position.
  const evidence = (value, where) => {
    if (!Array.isArray(value?.sources) || !value.sources.length) issues.push(where + '.sources needs at least one source ID');
    else for (const id of value.sources) if (!receiptIds.has(id) && !String(id).startsWith('lib:')) issues.push(where + ' cites unknown source ' + id);
  };
  if (!part || typeof part !== 'object') return ['part.json must be an object'];
  if (part.schemaVersion !== '1.0') issues.push('part.json schemaVersion must be 1.0');
  if (part.identity?.kind !== kind) issues.push('identity.kind must be ' + kind);
  for (const key of ['manufacturer', 'model']) if (typeof part.identity?.[key] !== 'string' || !part.identity[key].trim()) issues.push('identity.' + key + ' is required');
  if (part.extends != null) issues.push('extends is not supported yet; it must be null');
  // The outline and thickness cite their sources when they have them; part_build labels an uncited one estimated.
  const bodyOutline = part.body?.outlineMm;
  if (!positive(bodyOutline?.width) || !positive(bodyOutline?.depth)) issues.push('body.outlineMm needs positive width and depth');
  if (bodyOutline?.sources !== undefined) evidence(bodyOutline, 'body.outlineMm');
  if (!positive(part.body?.thicknessMm?.value)) issues.push('body.thicknessMm.value must be positive');
  if (part.body?.thicknessMm?.sources !== undefined) evidence(part.body.thicknessMm, 'body.thicknessMm');
  if (typeof part.inventory?.complete !== 'boolean') issues.push('inventory.complete must be true or false');
  cited(part.inventory?.sources, 'inventory.sources');
  const expected = part.inventory?.expected;
  if (expected !== undefined && !Array.isArray(expected)) issues.push('inventory.expected must be an array');
  const selectors = new Set();
  for (const row of Array.isArray(expected) ? expected : []) {
    const keys = ['connector', 'component'].filter(k => row?.[k] !== undefined);
    if (keys.length !== 1 || typeof row[keys[0]] !== 'string' || !/^[a-z][a-z0-9-]*$/.test(row[keys[0]])) {
      issues.push('inventory.expected needs exactly one connector type (without a version) or component name');
      continue;
    }
    const selector = keys[0] + ' ' + row[keys[0]];
    if (selectors.has(selector)) issues.push('inventory.expected repeats ' + selector);
    selectors.add(selector);
    if (!Number.isSafeInteger(row.count) || row.count < 0) issues.push(selector + ': expected count must be a nonnegative integer');
    if (row.contactsEach !== undefined && (!Number.isSafeInteger(row.contactsEach) || row.contactsEach < 0)) issues.push(selector + ': contactsEach must be a nonnegative integer');
    if (!described(row.locator)) issues.push(selector + ': expected count needs a source locator');
    cited(row.sources, selector + ' expected count');
  }
  issues.push(...bodyIssues(part.body, part.instances, cited, evidence));
  issues.push(...appearanceIssues(part.appearance, sources, part.body, kind));
  if (!Array.isArray(part.instances) || !part.instances.length) return [...issues, 'instances must list at least one placed job model'];
  const ids = new Set();
  for (const [index, instance] of part.instances.entries()) {
    const where = 'instances[' + index + ']' + (instance?.id ? ' ' + instance.id : '');
    if (typeof instance?.id !== 'string' || !INSTANCE_ID.test(instance.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(instance.id)) issues.push(where + ': duplicate instance id');
    ids.add(instance?.id);
    const resolved = components.get(variantKey(instance));
    if (!resolved) issues.push(where + ': job model ' + instance?.component + ' was not resolved');
    if (instance?.lookOnly !== undefined && typeof instance.lookOnly !== 'boolean') issues.push(where + ': lookOnly must be a boolean');
    if (instance?.lookOnly && resolved && resolved.component.matingRole !== 'mount') issues.push(where + ': lookOnly requires a contactless mount or relief');
    // placement is what part_build computes from the instance's at and rotationDeg; it builds only placed instances.
    // Its position evidence cites the registered photo or the source the position comes from.
    const placement = instance?.placement;
    if (placement !== undefined && (!finite3(placement?.positionMm) || !Number.isFinite(placement?.rotationDeg) || !SIDES.includes(placement?.side))) issues.push(where + ': placement needs positionMm [x, y, z], rotationDeg and side top|bottom');
    if (instance?.evidence?.position?.sources !== undefined) evidence(instance.evidence.position, where + ' evidence.position');
    // stack: ports stacked in one housing share an id and may overlap one another.
    if (instance?.stack !== undefined && !described(instance.stack)) issues.push(where + ': stack must name the housing its stacked ports share');
    evidence(instance?.evidence?.identity, where + ' evidence.identity');
    if (instance?.evidence?.identity?.status !== undefined && instance.evidence.identity.status !== 'estimated') issues.push(where + ' evidence.identity.status may only lower a sourced identity to estimated');
    if (typeof instance?.evidence?.identity?.locator !== 'string' || !instance.evidence.identity.locator.trim()) issues.push(where + ' evidence.identity.locator is required');
    const pin1 = instance?.evidence?.pin1;
    if (pin1 !== undefined) {
      if (!['verified', 'unknown'].includes(pin1?.status) || !described(pin1?.locator)) issues.push(where + ' evidence.pin1 needs a status and a locator for the numbering');
      if (pin1?.status === 'verified') evidence(pin1, where + ' evidence.pin1');
    }
    if (instance?.inferredContacts !== undefined) {
      evidence(instance.inferredContacts, where + ' inferredContacts');
      if (!described(instance.inferredContacts?.locator)) issues.push(where + ' inferredContacts needs the basis for the illustrated contacts');
    }
    if (instance?.pinout !== undefined) {
      if (resolved && (!resolved.component.pinoutRequired || resolved.component.contacts?.pinout)) issues.push(where + ': a pinout override is only for pinoutRequired standards without a static pinout');
      const pins = Array.isArray(instance.pinout) ? instance.pinout : [];
      if (!pins.length || pins.some(p => !Number.isInteger(p?.pos) || typeof p?.function !== 'string' || !p.function || typeof p?.direction !== 'string' || !p.direction)) issues.push(where + ': pinout entries need pos, function and direction');
      if (new Set(pins.map(p => p?.pos)).size !== pins.length) issues.push(where + ': pinout positions must be unique');
    }
  }
  // unplaced: the inventoried instances every photo hides that no other source places. Each is listed in the
  // inventory, never modelled, needs no job model, and the report lists it as unknown:
  // {id, component, hidden: "<what covers it>", evidence: {identity: {sources, locator}}}.
  if (part.unplaced !== undefined && !Array.isArray(part.unplaced)) issues.push('unplaced must be a list of the instances every photo hides that are not placed');
  for (const [index, entry] of (Array.isArray(part.unplaced) ? part.unplaced : []).entries()) {
    const where = 'unplaced[' + index + ']' + (entry?.id ? ' ' + entry.id : '');
    if (typeof entry?.id !== 'string' || !INSTANCE_ID.test(entry.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(entry.id)) issues.push(where + ': duplicate instance id');
    ids.add(entry?.id);
    if (typeof entry?.component !== 'string' || !entry.component.trim()) issues.push(where + ': component must name what the inventory lists, such as its job model or standard');
    if (typeof entry?.hidden !== 'string' || !entry.hidden.trim()) issues.push(where + ': hidden must say what covers the part in every photo');
    for (const key of ['placement', 'params', 'pinout']) if (entry?.[key] !== undefined) issues.push(where + ': an unplaced instance is not modelled, so it has no ' + key);
    evidence(entry?.evidence?.identity, where + ' evidence.identity');
    if (typeof entry?.evidence?.identity?.locator !== 'string' || !entry.evidence.identity.locator.trim()) issues.push(where + ' evidence.identity.locator is required');
  }
  // looks: the look parts part_build resolved, {id, shape, boxMm: {min: [x, z], max: [x, z]}, baseMm, heightMm,
  // finish: {hex, finish, sampled?}, photoTop, axis? (a cylinder), fins? {count, along?} (a heatsink), blades, frame?
  // and mirror? (a fan)}, in the board frame.
  if (part.looks !== undefined && !Array.isArray(part.looks)) issues.push('looks must be a list');
  for (const [index, look] of (Array.isArray(part.looks) ? part.looks : []).entries()) {
    const where = 'looks[' + index + ']' + (look?.id ? ' ' + look.id : '');
    if (typeof look?.id !== 'string' || !INSTANCE_ID.test(look.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(look.id)) issues.push(where + ': duplicate id');
    ids.add(look?.id);
    if (!LOOK_SHAPES.includes(look?.shape)) issues.push(where + ': shape must be one of ' + LOOK_SHAPES.join(', '));
    const {min, max} = look?.boxMm ?? {};
    if (!point2(min) || !point2(max) || min.some((v, k) => !(v < max[k]))) issues.push(where + ': boxMm needs min and max [x, z], min below max');
    if (!Number.isFinite(look?.baseMm) || !positive(look?.heightMm)) issues.push(where + ': baseMm must be a number and heightMm positive');
    if (!/^#[0-9a-fA-F]{6}$/.test(look?.finish?.hex ?? '') || !described(look?.finish?.finish)) issues.push(where + ': finish needs hex #rrggbb and a finish');
    if (typeof look?.photoTop !== 'boolean') issues.push(where + ': photoTop must be true or false');
    if (look?.axis !== undefined && (look.shape !== 'cylinder' || !LOOK_AXES.includes(look.axis))) issues.push(where + ': axis is a cylinder\'s, one of ' + LOOK_AXES.join(', '));
    if (look?.shape === 'heatsink' ? !(Number.isInteger(look.fins?.count) && look.fins.count >= 1 && [undefined, 'x', 'z'].includes(look.fins.along)) : look?.fins !== undefined) issues.push(where + ': fins {count, along? x|z} are a heatsink\'s, at least one');
    if (look?.shape === 'fan' ? !(Number.isInteger(look.blades) && look.blades >= 2) : look?.blades !== undefined) issues.push(where + ': blades are a fan\'s, at least two');
    if (look?.frame !== undefined && (look.shape !== 'fan' || !FAN_FRAMES.includes(look.frame))) issues.push(where + ': frame is a fan\'s, one of ' + FAN_FRAMES.join(', '));
    if (look?.mirror !== undefined && (look.shape !== 'fan' || typeof look.mirror !== 'boolean')) issues.push(where + ': mirror is a fan\'s, true or false');
  }
  return issues;
}
