// Generated contract files: asset.json, inventory.json and model.json, from part.json, the job models and the
// assembled instances. part_build's confidence labels map to contract states:
//   identity citing job sources -> verified
//   geometry: the lower of the instance's shape and position labels; measured or drawn -> nominal, never verified
//   (a standard is not exact-part geometry); estimated -> estimated; unknown -> unknown. The frame, insertion and
//   critical dimensions are the standard's, so they take its label with the position.
import {exportsProductFacts} from '../../scripts/paths.mjs';
import {citedSourceIds} from './part.mjs';
import {statedKeying} from './keying.mjs';
import {contactCell, contactTotal} from './layout.mjs';
const licenseOf = source => (source?.license === 'redistributable' ? 'redistributable' : 'restricted');
export const LABELS = ['drawn', 'measured', 'estimated', 'unknown'];
// The lower of labels, in the order drawn > measured > estimated > unknown.
export const lowestLabel = labels => LABELS[Math.max(0, ...labels.map(l => LABELS.indexOf(l ?? 'unknown')).map(i => (i < 0 ? 3 : i)))];
const STATE = {drawn: 'nominal', measured: 'nominal', estimated: 'estimated', unknown: 'unknown'};
const geometryState = (...labels) => STATE[lowestLabel(labels)];

export function assetId(part) {
  return (part.identity.manufacturer + '-' + part.identity.model).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// lib: sources become contract sources with url 'lib:<id>', marked generic so they never count as exact-part evidence.
function librarySource(entry) {
  return {id: entry.id, kind: entry.kind, title: entry.title, locator: entry.locator, url: entry.id, scope: 'generic_candidate', sha256: entry.sha256, license: entry.license};
}

// The positions a pinout covers: the populated contact positions, or for an outline-only standard, which models no
// contacts, 1 to the contact count its source gives.
const pinPositions = (resolved, expected) => (resolved.component.outlineOnly ? Array.from({length: resolved.component.outlineOnly.contactCount}, (_, i) => i + 1) : expected.positions.map(p => p.position).sort((a, b) => a - b));

function pinoutOf({instance, resolved, expected}, status, sourceIds) {
  const pins = instance.pinout ?? (resolved.component.contacts?.pinout ?? []).map(p => ({pos: p.pos, function: p.function, direction: p.direction}));
  if (!pins.length) return {status: 'unknown', sourceIds: [], pins: []};
  const populated = pinPositions(resolved, expected);
  const listed = pins.map(p => p.pos).sort((a, b) => a - b);
  if (JSON.stringify(listed) !== JSON.stringify(populated)) throw Error(instance.id + ': pinout must cover exactly the populated positions ' + populated.join(','));
  const pinSources = instance.pinout ? instance.evidence.identity.sources : sourceIds;
  return {status, sourceIds: pinSources, pins: pins.map(p => ({position: p.pos, function: p.function, direction: p.direction, sourceIds: pinSources}))};
}

// The contact layout as the contract states it. A segmented layout has no single row and column count.
function layoutOf(expected, status, sourceIds) {
  if (!Array.isArray(expected.segments)) return {rows: expected.rows, columns: expected.cols, missingPositions: expected.missing, numbering: expected.numbering, status, sourceIds};
  const segments = expected.segments.map(s => ({firstPosition: s.firstPosition, rows: s.rows, columns: s.cols, numbering: s.numbering}));
  return {rows: null, columns: null, segments, missingPositions: expected.missing, numbering: 'segmented', status, sourceIds};
}
const unknown = () => ({status: 'unknown', sourceIds: []});

function interfaceContract(placed, availableSources) {
  const {instance, resolved, expected, worldFrame} = placed;
  const component = resolved.component;
  // Contactless: a mount, or an optical port (TOSLINK), which mates by light (scripts/asset-contract.mjs contactless).
  const mount = ['mount', 'optical_receptacle'].includes(component.matingRole);
  const libIds = [...resolved.sources.map(s => s.id), ...(resolved.jobSourceIds ?? [])];
  const identitySources = instance.evidence.identity.sources;
  const positionSources = instance.evidence.position?.sources ?? [];
  // A family-level source can identify a candidate while leaving its presence on this SKU estimated.
  const identity = identitySources.length && instance.evidence.identity.status !== 'estimated' ? 'verified' : 'estimated';
  const geometry = geometryState(instance.labels?.shape, instance.labels?.position);
  const iface = geometryState(component.interfaceLabel, instance.labels?.position);
  const withLib = [...identitySources, ...libIds];
  const sourcesFor = state => (state === 'nominal' ? [...positionSources, ...libIds] : positionSources);
  const counted = value => ({value, status: identity, sourceIds: withLib});
  const inference = instance.inferredContacts;
  const illustrated = inference && {status: 'estimated', sourceIds: inference.sources, locator: inference.locator};
  // The stated keying is null for a mount: nothing shows how it is polarized, so the polarization is unknown.
  const keying = inference ? expected.keying ?? component.keying : statedKeying(component, expected);
  // An outline-only standard gives a sourced count without contact geometry.
  const outline = component.outlineOnly ?? null, count = outline && !mount ? outline.contactCount : null;
  const pinEvidence = instance.evidence.pin1;
  let pin1 = unknown();
  if (!mount && !outline && !inference) {
    if (pinEvidence?.status === 'unknown') pin1.locator = pinEvidence.locator;
    else {
      pin1 = {localMm: contactCell(expected, 1), status: identity, sourceIds: pinEvidence?.sources ?? withLib};
      if (pinEvidence) pin1.locator = pinEvidence.locator;
    }
  }
  return {
    id: instance.id,
    nodeName: 'interface:' + instance.id,
    label: instance.label ?? component.family,
    ...(instance.accessory && {accessory: instance.accessory}),
    family: component.family,
    component: instance.component,
    matingRole: component.matingRole,
    identityStatus: identity,
    sourceIds: identitySources,
    ...(outline ? {outlineOnly: {reason: outline.reason, upgrade: outline.upgrade}} : {}),
    contacts: {
      gender: mount || component.gender === 'unknown' ? {value: 'unknown', ...unknown()} : inference ? {value: component.gender, ...illustrated} : counted(component.gender),
      positions: inference ? {value: contactTotal(expected), status: 'nominal', sourceIds: inference.sources} : counted(count ?? contactTotal(expected)),
      populated: inference ? {value: null, ...unknown()} : counted(count ?? expected.populated),
      layout: outline ? {rows: null, columns: null, missingPositions: [], numbering: null, ...unknown()} : layoutOf(expected, illustrated?.status ?? identity, illustrated?.sourceIds ?? withLib),
      modeledCount: expected.populated,
      ...(illustrated && {geometryEvidence: illustrated}),
      pin1,
      pinout: mount || inference ? {...unknown(), pins: []} : pinoutOf(placed, identity, withLib)
    },
    polarization: keying === null ? {code: null, ...unknown()} : {code: keying, status: identity, sourceIds: withLib},
    electrical: {},
    geometry: {
      status: geometry, complete: false, sourceIds: sourcesFor(geometry), omittedFeatures: [],
      criticalDimensions: Object.entries(component.dimensions ?? {}).map(([name, d]) => {
        // A missing drawing cannot establish a mating dimension, even when the model has a nominal shape.
        if (!availableSources.has(d.source)) return {name, value: null, unit: 'mm', status: 'unknown', sourceIds: []};
        return {name, value: d.value, unit: 'mm', status: iface, toleranceMm: d.toleranceMm, sourceIds: [d.source]};
      })
    },
    frame: {positionMm: worldFrame.positionMm, quaternion: worldFrame.quaternion, status: iface, sourceIds: sourcesFor(iface)},
    insertion: {outwardNormal: worldFrame.outwardNormal, status: iface, sourceIds: sourcesFor(iface)},
    keepOut: {status: 'unknown', sourceIds: [], volumes: []},
    checks: []
  };
}

// A job source names its job file, resources/<id>.<ext>. A missing license is restricted.
function jobSource(s) {
  return {
    id: s.id, kind: s.kind, ...(s.title ? {title: s.title} : {}), ...(s.file ? {file: s.file} : {}), locator: s.locator,
    ...(s.url ? {url: s.url} : {}), ...(s.view ? {view: s.view} : {}), license: licenseOf(s)
  };
}

// asset.json lists every job source the part cites, the photos embedded in model.glb among them, then the library sources:
// the connectors' and the ones part.json cites (libraries, resolved by build.mjs, such as a form factor's hole positions).
export function assetJson({part, sources, instances, libraries = []}) {
  const cited = citedSourceIds(part);
  // A job connector cites the job's own sources, which its interfaces name.
  for (const placed of instances) for (const id of placed.resolved.jobSourceIds ?? []) cited.add(id);
  const jobSources = sources.filter(s => cited.has(s.id)).map(jobSource);
  const libSources = new Map();
  for (const placed of instances) for (const entry of placed.resolved.sources) libSources.set(entry.id, librarySource(entry));
  for (const entry of libraries) if (cited.has(entry.id)) libSources.set(entry.id, librarySource(entry));
  const availableSources = new Set([...jobSources.map(source => source.id), ...libSources.keys()]);
  const body = part.body;
  const bodyState = label => STATE[label ?? 'estimated'];
  // A body size with its sources and label; one no source gives (the default board thickness) is unknown.
  const dimension = (value, label, sources) => (sources?.length ? {value, unit: 'mm', status: bodyState(label), sourceIds: sources} : {value: null, unit: 'mm', status: 'unknown', sourceIds: []});
  // The whole part's box (body.envelopeMm), when the maker gives it: its size along each board axis.
  const envelope = body.envelopeMm, extent = k => Math.round((envelope.max[k] - envelope.min[k]) * 1e4) / 1e4;
  const envelopeDimensions = envelope ? Object.fromEntries(['X', 'Y', 'Z'].map((axis, k) => ['envelope' + axis, dimension(extent(k), envelope.label, envelope.sources)])) : {};
  return {
    schemaVersion: '1.0',
    assetId: assetId(part),
    identity: {manufacturer: part.identity.manufacturer, model: part.identity.model, revision: part.identity.revision ?? null},
    coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y board normal', origin: 'board corner, top surface'},
    sources: [...jobSources, ...[...libSources.values()].sort((a, b) => a.id.localeCompare(b.id))],
    dimensions: {
      width: dimension(body.outlineMm.width, body.outlineMm.label, body.outlineMm.sources),
      depth: dimension(body.outlineMm.depth, body.outlineMm.label, body.outlineMm.sources),
      thickness: dimension(body.thicknessMm.value, body.thicknessMm.label, body.thicknessMm.sources),
      ...envelopeDimensions
    },
    interfaces: instances.map(placed => interfaceContract(placed, availableSources)),
    claims: {mechanicalFit: 'unknown', assemblyReady: false},
    ...(exportsProductFacts(part.identity.kind) && part.facts?.length && {facts: part.facts})
  };
}

export function inventoryJson(part) {
  // An unplaced instance is inventoried, not modelled: unplaced says why, and the contract has no interface for it.
  const unplaced = (part.unplaced ?? []).map(i => ({id: i.id, component: i.component, sourceIds: i.evidence.identity.sources, unplaced: i.hidden}));
  return {complete: part.inventory.complete, sourceIds: part.inventory.sources, interfaces: [...part.instances.filter(i => !i.lookOnly).map(i => ({id: i.id, component: i.component, sourceIds: i.evidence.identity.sources})), ...unplaced]};
}

// appearance: the names of the appearance-layer nodes, the board body first. layout: the job layout (paths.mjs
// LAYOUT), which places the GLB and part_build's report.
export function modelJson({generator, layout, appearance = ['body'], envelope, instances = []}) {
  const finitePoint = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const bounds = finitePoint(envelope?.min) && finitePoint(envelope?.max) ? {min: envelope.min, max: envelope.max} : null;
  const cables = instances.filter(i => i.cable && !i.lookOnly);
  return {
    glb: layout.glb, units: 'metres', layers: {appearance, interfaces: ['interfaces']}, report: layout.report, generator,
    ...(bounds && {bodyBoundsMm: bounds}),
    ...(cables.length && {cableNotes: Object.fromEntries(cables.map(i => [i.id, i.cable]))})
  };
}
