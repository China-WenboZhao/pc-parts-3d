// part_review: stamped verdicts in a tiered job's review.json, so job verdicts are never hand-written.
// - target 'instance': a type, position or orientation verdict for one or more interfaces, on their part_render
//   close-ups and the source receipts they were compared with.
// - target 'appearance': one whole-part appearance feature, on the part_render views and one photo per view.
// - target 'detail': where the model carries one appearance detail, a GLB node or material, and the photo showing it.
// A review records the model, contract, inventory and knowledge hashes it was made against. A verdict for files
// that have changed since starts a new review: no verdict carries over to inputs it did not judge.
// A separate reviewer agent records verdicts, never the agent that wrote part.json.
import {readFile, open, unlink} from 'node:fs/promises';
import {confined, hash, json, save} from './job-files.mjs';
import {readGlb} from './glb-reader.mjs';
import {effectiveVerdict} from './library.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {currentRenders, wholePartViews} from './build-job.mjs';

export const APPEARANCE_FEATURES = ['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness'];
export const DETAIL_KINDS = ['markings', 'surfacePattern', 'smallComponents', 'materialFinish'];
export const REVIEW_TARGETS = ['instance', 'appearance', 'detail'];
const CLOSEUP_MODES = ['mating_face', 'oblique', 'geometry_only'];
const VIEW_MODES = ['beauty', 'geometry_only'];

async function bytesOf(root, file, missing) {
  try {
    return await readFile(await confined(root, file));
  } catch {
    throw Error(missing);
  }
}

// The four hashes a review is bound to. Every file must exist: build first and write knowledge.json.
async function reviewedHashes(root, state) {
  const need = 'run part_build and write ' + state.files.knowledge + ' before the review';
  const model = JSON.parse((await bytesOf(root, state.files.model, state.files.model + ' is missing; ' + need)).toString('utf8'));
  const glb = await bytesOf(root, model.glb, model.glb + ' is missing; ' + need);
  const sha = async key => hash(await bytesOf(root, state.files[key], state.files[key] + ' is missing; ' + need));
  return {glb, hashes: {modelSha256: hash(glb), assetSha256: await sha('asset'), inventorySha256: await sha('inventory'), knowledgeSha256: await sha('knowledge')}};
}

// A cited render must be a part_render capture of the current model whose bytes are unchanged.
async function currentCapture(root, renders, file) {
  const capture = renders.get(file);
  if (!capture) throw Error('Render ' + file + ' is not a part_render capture of the current model.glb; run part_render');
  if (hash(await bytesOf(root, file, 'Render ' + file + ' is missing; run part_render')) !== capture.renderSha256) throw Error('Render ' + file + ' changed after part_render; run part_render');
  return capture;
}

const union = (a, b) => [...new Set([...(a ?? []), ...b])].sort();

function pending(review, asset, kind) {
  const instances = [];
  for (const i of asset.interfaces) {
    const socket = review.sockets.find(s => s.interfaceId === i.id);
    for (const feature of INSTANCE_REVIEW_FEATURES) if (effectiveVerdict(socket?.features?.[feature])?.status !== 'pass') instances.push(i.id + '/' + feature);
  }
  const appearance = review.appearance;
  return {
    instances,
    appearance: APPEARANCE_FEATURES.filter(f => appearance?.features?.[f]?.status !== 'pass'),
    details: DETAIL_KINDS.filter(k => !(appearance?.details ?? []).some(d => d.kind === k)),
    views: wholePartViews(kind).flatMap(view => VIEW_MODES.map(mode => view + '/' + mode)).filter(v => !(appearance?.comparisons ?? []).some(c => c.view + '/' + c.mode === v))
  };
}

export async function recordPartVerdict(root, input) {
  const state = await json(await confined(root, 'workflow.json'));
  if (state.target !== 'tiered') throw Error('part_review runs only for target tiered');
  if (!REVIEW_TARGETS.includes(input.target)) throw Error('target must be one of ' + REVIEW_TARGETS.join(', '));
  if (!['pass', 'fail'].includes(input.status)) throw Error('status must be pass or fail');
  const {glb, hashes} = await reviewedHashes(root, state);
  const receipts = new Map((state.sources ?? []).map(s => [s.id, s]));
  const cited = input.referenceSourceIds ?? [];
  const unknown = cited.filter(id => !receipts.has(id));
  if (!cited.length || unknown.length) throw Error('Cite the source receipts the renders were compared with; unknown: ' + (unknown.join(', ') || 'none given'));
  const renders = await currentRenders(root, hashes.modelSha256);
  const verdict = {status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session}, recordedAt: new Date().toISOString()};

  const file = await confined(root, state.files.review, false);
  // An exclusive lock around the read-modify-write, so a verdict recorded in parallel, such as a detail fail, is never overwritten.
  const lockFile = await confined(root, 'review.lock', false);
  let lockHandle;
  try {
    lockHandle = await open(lockFile, 'wx');
  } catch (e) {
    if (e.code === 'EEXIST') throw Error('Job review for ' + root + ' is locked; retry');
    throw e;
  }
  try {
    let review = null;
    try {
      review = await json(file);
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error(state.files.review + ' is unreadable: ' + e.message);
    }
    const current = review !== null && Object.entries(hashes).every(([key, value]) => review[key] === value) && Array.isArray(review.sockets);
    const next = current ? review : {...hashes, renderSha256: {}, sockets: [], appearance: null};
    next.renderSha256 = next.renderSha256 ?? {};
    const asset = await json(await confined(root, state.files.asset));

    if (input.target === 'instance') {
      if (!INSTANCE_REVIEW_FEATURES.includes(input.feature)) throw Error('An instance feature is one of ' + INSTANCE_REVIEW_FEATURES.join(', '));
      const ids = input.interfaceIds ?? [];
      if (!ids.length) throw Error('interfaceIds must name the interfaces judged');
      for (const id of ids) if (!asset.interfaces.some(i => i.id === id)) throw Error('Unknown interface ID: ' + id);
      if (input.renderFiles && ids.length !== 1) throw Error('renderFiles applies to one interface; leave it out to cite each interface\'s close-ups');
      for (const id of ids) {
        const files = input.renderFiles ?? CLOSEUP_MODES.map(mode => 'review/closeups/' + id + '-' + mode + '.png');
        // An instance verdict needs at least one close-up, and every cited capture must be a close-up of this interface.
        if (!files.length) throw Error('renderFiles must cite at least one close-up of ' + id);
        for (const f of files) {
          const capture = await currentCapture(root, renders, f);
          if (capture.framing !== 'interface' || capture.interfaceId !== id) throw Error(f + ' is a close-up of ' + (capture.interfaceId ?? capture.view) + ', not ' + id);
          next.renderSha256[f] = capture.renderSha256;
        }
        let socket = next.sockets.find(s => s.interfaceId === id);
        if (!socket) next.sockets.push((socket = {interfaceId: id, features: {}, renderFiles: [], referenceSourceIds: []}));
        // A review.json written outside part_review may lack these fields; start them empty.
        socket.features ??= {};
        socket.renderFiles ??= [];
        socket.referenceSourceIds ??= [];
        const previous = socket.features[input.feature];
        socket.features[input.feature] = [...(Array.isArray(previous) ? previous : previous ? [previous] : []), verdict];
        socket.renderFiles = union(socket.renderFiles, files);
        socket.referenceSourceIds = union(socket.referenceSourceIds, cited);
      }
    } else {
      const fresh = next.appearance?.modelSha256 === hashes.modelSha256;
      const appearance = (next.appearance = fresh ? next.appearance : {modelSha256: hashes.modelSha256, features: {}, verdicts: {}, comparisons: [], details: []});
      // A review.json written outside part_review may lack these fields; start them empty.
      appearance.verdicts ??= {};
      appearance.features ??= {};
      appearance.comparisons ??= [];
      appearance.details ??= [];
      if (input.target === 'appearance') {
        if (!APPEARANCE_FEATURES.includes(input.feature)) throw Error('An appearance feature is one of ' + APPEARANCE_FEATURES.join(', '));
        const comparisons = [];
        for (const view of wholePartViews(state.part.kind)) {
          const photo = cited.find(id => receipts.get(id).kind === 'manufacturer_photo' && receipts.get(id).view === view);
          if (!photo) throw Error('Cite a manufacturer_photo receipt with view ' + view + ' for the ' + view + ' comparison');
          for (const mode of VIEW_MODES) {
            const capture = await currentCapture(root, renders, 'review/views/' + view + '-' + mode + '.png');
            // An appearance verdict compares whole-part views; an interface close-up cannot stand in for one.
            if (capture.framing !== 'whole_part') throw Error('review/views/' + view + '-' + mode + '.png is not a whole-part view capture; run part_render with views');
            comparisons.push({...capture, referenceSourceId: photo});
          }
        }
        appearance.comparisons = comparisons;
        appearance.verdicts[input.feature] = [...(appearance.verdicts[input.feature] ?? []), verdict];
        appearance.features[input.feature] = effectiveVerdict(appearance.verdicts[input.feature]);
      } else {
        if (!DETAIL_KINDS.includes(input.feature)) throw Error('A detail kind is one of ' + DETAIL_KINDS.join(', '));
        // A detail is judged on the whole-part views, so part_render must have listed them for the current model.
        if (![...renders.values()].some(c => c.framing === 'whole_part')) throw Error('Run part_render with whole-part views before recording detail verdicts');
        const {gltf} = readGlb(glb);
        const name = input.implementedBy;
        const where = (gltf.nodes ?? []).some(n => n.name === name) ? {nodeName: name} : (gltf.materials ?? []).some(m => m.name === name) ? {materialName: name} : null;
        if (!where) throw Error('implementedBy must name a node or material in model.glb; ' + (name ?? 'none given') + ' is neither');
        // The detail's source is the photo showing it: the first cited manufacturer_photo, whatever else is cited.
        const photo = cited.find(id => receipts.get(id).kind === 'manufacturer_photo');
        if (!photo) throw Error('Cite the manufacturer_photo receipt that shows the ' + input.feature + ' detail');
        appearance.verdicts[input.feature] = [...(appearance.verdicts[input.feature] ?? []), {...verdict, ...where, referenceSourceId: photo}];
        // Only a passing detail counts as implemented; a failing one removes the claim.
        appearance.details = appearance.details.filter(d => d.kind !== input.feature);
        const effective = effectiveVerdict(appearance.verdicts[input.feature]);
        if (effective.status === 'pass') appearance.details.push({kind: input.feature, referenceSourceId: effective.referenceSourceId, ...(effective.nodeName ? {nodeName: effective.nodeName} : {materialName: effective.materialName}), reason: effective.reason, reviewer: effective.reviewer});
      }
    }
    await save(file, next);
    return {target: input.target, feature: input.feature, verdict, replacedStaleReview: review !== null && !current, pending: pending(next, asset, state.part.kind)};
  } finally {
    await lockHandle.close();
    await unlink(lockFile).catch(() => {});
  }
}
