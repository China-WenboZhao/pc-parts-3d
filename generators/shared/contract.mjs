// Generated contract files: asset.json, inventory.json and model.json, from part.json, the pinned components
// and the assembled instances. Evidence tiers map to contract states deliberately:
//   identity evidence T1 or above (with job sources)  -> verified; T0 -> estimated
//   component geometry and frames from a standard or supplier drawing (instance tier T2+) -> nominal, never
//   verified: a generic component definition is not exact-part geometry. Below T2 -> estimated.
const TIERS = ['T0', 'T1', 'T2', 'T3'];
const tierIndex = tier => TIERS.indexOf(tier);
const identityState = tier => (tierIndex(tier) >= 1 ? 'verified' : 'estimated');
const geometryState = (shapeTier, placementTier) => (Math.min(tierIndex(shapeTier), tierIndex(placementTier)) >= 2 ? 'nominal' : 'estimated');

export function assetId(part) {
  return (part.identity.manufacturer + '-' + part.identity.model).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// lib: sources become contract sources with url 'lib:<id>', marked generic so they never count as exact-part evidence.
function librarySource(entry) {
  return {id: entry.id, kind: entry.kind, title: entry.title, locator: entry.locator, url: entry.id, scope: 'generic_candidate', sha256: entry.sha256, license: entry.license};
}

function pinoutOf({instance, resolved, expected}, status, sourceIds) {
  const pins = instance.pinout ?? (resolved.component.contacts?.pinout ?? []).map(p => ({pos: p.pos, function: p.function, direction: p.direction}));
  if (!pins.length) return {status: 'unknown', sourceIds: [], pins: []};
  const populated = expected.positions.map(p => p.position).sort((a, b) => a - b);
  const listed = pins.map(p => p.pos).sort((a, b) => a - b);
  if (JSON.stringify(listed) !== JSON.stringify(populated)) throw Error(instance.id + ': pinout must cover exactly the populated positions ' + populated.join(','));
  const pinSources = instance.pinout ? instance.evidence.identity.sources : sourceIds;
  return {status, sourceIds: pinSources, pins: pins.map(p => ({position: p.pos, function: p.function, direction: p.direction, sourceIds: pinSources}))};
}

function interfaceContract(placed) {
  const {instance, resolved, expected, worldFrame} = placed;
  const component = resolved.component;
  const mount = component.matingRole === 'mount';
  const libIds = resolved.sources.map(s => s.id);
  const identitySources = instance.evidence.identity.sources;
  const positionSources = instance.evidence.position.sources;
  const identity = identityState(instance.evidence.identity.tier);
  const geometry = geometryState(component.shapeTier, instance.evidence.position.tier);
  const withLib = [...identitySources, ...libIds];
  const geometrySources = geometry === 'nominal' ? [...positionSources, ...libIds] : positionSources;
  const total = expected.rows * expected.cols;
  const counted = value => ({value, status: identity, sourceIds: withLib});
  return {
    id: instance.id,
    nodeName: 'interface:' + instance.id,
    label: instance.label ?? component.family,
    family: component.family,
    component: instance.component,
    matingRole: component.matingRole,
    identityStatus: identity,
    sourceIds: identitySources,
    contacts: {
      gender: mount ? {value: 'unknown', status: 'unknown', sourceIds: []} : counted(component.gender),
      positions: counted(total),
      populated: counted(expected.populated),
      layout: {rows: expected.rows, columns: expected.cols, missingPositions: expected.missing, numbering: expected.numbering, status: identity, sourceIds: withLib},
      modeledCount: expected.populated,
      pin1: mount ? {status: 'unknown', sourceIds: []} : {localMm: expected.pin1Mm, status: identity, sourceIds: withLib},
      pinout: mount ? {status: 'unknown', sourceIds: [], pins: []} : pinoutOf(placed, identity, withLib)
    },
    polarization: mount ? {code: null, status: 'unknown', sourceIds: []} : {code: component.keying ?? 'none', status: identity, sourceIds: withLib},
    electrical: {},
    geometry: {
      status: geometry, complete: false, sourceIds: geometrySources, omittedFeatures: [],
      criticalDimensions: Object.entries(component.dimensions ?? {}).map(([name, d]) => ({name, value: d.value, unit: 'mm', status: geometry, toleranceMm: d.toleranceMm, sourceIds: geometry === 'nominal' ? [d.source] : positionSources}))
    },
    frame: {positionMm: worldFrame.positionMm, quaternion: worldFrame.quaternion, status: geometry, sourceIds: geometrySources},
    insertion: {outwardNormal: worldFrame.outwardNormal, status: geometry, sourceIds: geometrySources},
    keepOut: {status: 'unknown', sourceIds: [], volumes: []},
    checks: []
  };
}

export function assetJson({part, sources, instances}) {
  const cited = new Set([
    ...part.body.outlineMm.sources, ...part.body.thicknessMm.sources, ...part.inventory.sources,
    ...part.instances.flatMap(i => [...i.evidence.position.sources, ...i.evidence.identity.sources])
  ]);
  const jobSources = sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, kind: s.kind, file: s.file, locator: s.locator, ...(s.url ? {url: s.url} : {}), ...(s.view ? {view: s.view} : {})}));
  const libSources = new Map();
  for (const placed of instances) for (const entry of placed.resolved.sources) libSources.set(entry.id, librarySource(entry));
  const body = part.body;
  const bodyState = tier => (tierIndex(tier) >= 2 ? 'nominal' : 'estimated');
  return {
    schemaVersion: '1.0',
    assetId: assetId(part),
    identity: {manufacturer: part.identity.manufacturer, model: part.identity.model, revision: part.identity.revision ?? null},
    coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y board normal', origin: 'board corner, top surface'},
    sources: [...jobSources, ...[...libSources.values()].sort((a, b) => a.id.localeCompare(b.id))],
    dimensions: {
      width: {value: body.outlineMm.width, unit: 'mm', status: bodyState(body.outlineMm.tier), sourceIds: body.outlineMm.sources},
      depth: {value: body.outlineMm.depth, unit: 'mm', status: bodyState(body.outlineMm.tier), sourceIds: body.outlineMm.sources},
      thickness: {value: body.thicknessMm.value, unit: 'mm', status: bodyState(body.thicknessMm.tier), sourceIds: body.thicknessMm.sources}
    },
    interfaces: instances.map(interfaceContract),
    claims: {mechanicalFit: 'unknown', assemblyReady: false}
  };
}

export function inventoryJson(part) {
  return {complete: part.inventory.complete, sourceIds: part.inventory.sources, interfaces: part.instances.map(i => ({id: i.id, component: i.component, sourceIds: i.evidence.identity.sources}))};
}

export function modelJson({generator}) {
  return {glb: 'model.glb', units: 'metres', layers: {appearance: ['body'], interfaces: ['interfaces']}, formatReport: 'format.json', generator};
}
