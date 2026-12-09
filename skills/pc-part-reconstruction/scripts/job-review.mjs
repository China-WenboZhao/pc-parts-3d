// part_review: stamped verdicts in a tiered job's review.json, so job verdicts are never hand-written.
// - target 'instance': a type, position or orientation verdict for one or more interfaces, on their part_render
//   close-ups and the source receipts they were compared with.
// - target 'appearance': one whole-part appearance feature, on the part_render views and one photo per view.
// - target 'detail': where the model carries one appearance detail, a GLB node or material, and the photo showing it.
// A review records the model, contract, inventory and knowledge hashes it was made against. A verdict for files
// that have changed since starts a new review: no verdict carries over to inputs it did not judge.
// A separate reviewer agent records verdicts, never the agent that wrote part.json.
// An instance verdict answers the review rubric items of its feature (references/review-rubric.json), and an
// interface with landmarks or a stated keying is judged in a verdict of its own (spec §8.3 and §8.4).
import {readFile, mkdir} from 'node:fs/promises';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {readGlb} from './glb-reader.mjs';
import {componentLandmarks, effectiveVerdict, resolveComponent} from './library.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {currentRenders} from './build-job.mjs';
import {APPEARANCE_FEATURES, CLOSEUP_MODES, DETAIL_KINDS, VIEW_MODES, wholePartViews} from './review-vocabulary.mjs';
import {loadRubric, rubricIssues} from './rubric.mjs';
import {resolveRoots} from './roots.mjs';
import {LAYOUT, closeupFile, viewFile} from './paths.mjs';

export {APPEARANCE_FEATURES, DETAIL_KINDS};
export const REVIEW_TARGETS = ['instance', 'appearance', 'detail'];

async function bytesOf(root, file, missing) {
  try {
    return await readFile(await confined(root, file));
  } catch {
    throw Error(missing);
  }
}

// The four hashes a review is bound to. Every file must exist: build first and write knowledge.json.
async function reviewedHashes(root) {
  const need = 'run part_build and write ' + LAYOUT.knowledge + ' before the review';
  const model = JSON.parse((await bytesOf(root, LAYOUT.model, LAYOUT.model + ' is missing; ' + need)).toString('utf8'));
  const glb = await bytesOf(root, model.glb, model.glb + ' is missing; ' + need);
  const sha = async key => hash(await bytesOf(root, LAYOUT[key], LAYOUT[key] + ' is missing; ' + need));
  return {glb, hashes: {modelSha256: hash(glb), assetSha256: await sha('asset'), inventorySha256: await sha('inventory'), knowledgeSha256: await sha('knowledge')}};
}

// A cited render must be a part_render capture of the current model whose bytes are unchanged.
async function currentCapture(root, renders, file) {
  const capture = renders.get(file);
  if (!capture) throw Error('Render ' + file + ' is not a part_render capture of the current ' + LAYOUT.glb + '; run part_render');
  if (hash(await bytesOf(root, file, 'Render ' + file + ' is missing; run part_render')) !== capture.renderSha256) throw Error('Render ' + file + ' changed after part_render; run part_render');
  return capture;
}

const union = (a, b) => [...new Set([...(a ?? []), ...b])].sort();

// The interfaces among ids that are not symmetric, each {id, what}: the contract states a keying (polarization.code
// other than null or 'none'), or the instance's component has landmarks for its params. An instance whose component
// cannot be resolved, or whose landmarks are malformed, counts too, so it is judged alone.
async function asymmetricInterfaces(root, roots, asset, ids) {
  let instances = [];
  let partReadable = false;
  try {
    const part = await json(await confined(root, LAYOUT.part));
    if (Array.isArray(part?.instances)) { instances = part.instances; partReadable = true; }
  } catch {}
  const found = [];
  for (const id of ids) {
    const what = [];
    const code = asset.interfaces.find(i => i.id === id)?.polarization?.code ?? null;
    if (code !== null && code !== 'none') what.push('keying "' + code + '"');
    if (!partReadable) {
      what.push('a component that cannot be resolved (part.json is missing or invalid)');
    } else {
      const instance = instances.find(i => i?.id === id);
      if (typeof instance?.component !== 'string') {
        what.push('a component that cannot be resolved (no instance or component in part.json)');
      } else {
        try {
          const resolved = await resolveComponent({libraryRoot: roots.libraryRoot, jobRoot: root}, instance.component);
          if (!resolved.mating) {
            what.push('a component that cannot be resolved (job-local component, no landmarks available)');
          } else {
            const landmarks = componentLandmarks(resolved, instance.params ?? {});
            if (landmarks.landmarks.length) what.push('landmarks ' + landmarks.landmarks.map(l => l.id).join(', '));
            if (landmarks.issues.length) what.push('landmarks that cannot be read (' + landmarks.issues.join('; ') + ')');
          }
        } catch (e) {
          what.push('a component that cannot be resolved (' + e.message + ')');
        }
      }
    }
    if (what.length) found.push({id, what: what.join(' and ')});
  }
  return found;
}

// The refusals of a verdict's rubric answers; keyed applies the items for a part with landmarks or a keying.
async function rubricRefusal(input, keyed) {
  const issues = rubricIssues(await loadRubric(), {target: input.target, feature: input.feature, keyed}, input.rubric ?? {});
  if (issues.length) throw Error(issues.join('; '));
}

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

export async function recordPartVerdict(root, input, roots = resolveRoots()) {
  const state = await json(await confined(root, LAYOUT.workflow));
  if (state.target !== 'tiered') throw Error('part_review runs only for target tiered');
  if (!REVIEW_TARGETS.includes(input.target)) throw Error('target must be one of ' + REVIEW_TARGETS.join(', '));
  if (!['pass', 'fail'].includes(input.status)) throw Error('status must be pass or fail');
  const {glb, hashes} = await reviewedHashes(root);
  const receipts = new Map((state.sources ?? []).map(s => [s.id, s]));
  const cited = input.referenceSourceIds ?? [];
  const unknown = cited.filter(id => !receipts.has(id));
  if (!cited.length || unknown.length) throw Error('Cite the source receipts the renders were compared with; unknown: ' + (unknown.join(', ') || 'none given'));
  const renders = await currentRenders(root, hashes.modelSha256);
  const verdict = {status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session}, ...(input.rubric !== undefined ? {rubric: input.rubric} : {}), recordedAt: new Date().toISOString()};

  const file = await confined(root, LAYOUT.review, false);
  // An exclusive lock around the read-modify-write, so a verdict recorded in parallel, such as a detail fail, is never overwritten.
  await mkdir(await confined(root, LAYOUT.evidence, false), {recursive: true});
  const lockFile = await confined(root, LAYOUT.reviewLock, false);
  return withFileLock(lockFile, 'Job review for ' + root + ' is locked; retry', async () => {
    let review = null;
    try {
      review = await json(file);
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error(LAYOUT.review + ' is unreadable: ' + e.message);
    }
    const current = review !== null && Object.entries(hashes).every(([key, value]) => review[key] === value) && Array.isArray(review.sockets);
    const next = current ? review : {...hashes, renderSha256: {}, sockets: [], appearance: null};
    next.renderSha256 = next.renderSha256 ?? {};
    const asset = await json(await confined(root, LAYOUT.asset));

    if (input.target === 'instance') {
      if (!INSTANCE_REVIEW_FEATURES.includes(input.feature)) throw Error('An instance feature is one of ' + INSTANCE_REVIEW_FEATURES.join(', '));
      const ids = input.interfaceIds ?? [];
      if (!ids.length) throw Error('interfaceIds must name the interfaces judged');
      for (const id of ids) if (!asset.interfaces.some(i => i.id === id)) throw Error('Unknown interface ID: ' + id);
      if (input.renderFiles && ids.length !== 1) throw Error('renderFiles applies to one interface; leave it out to cite each interface\'s close-ups');
      // One part per verdict: a part with landmarks or a keying can be turned or mirrored, so it is judged alone.
      const asymmetric = await asymmetricInterfaces(root, roots, asset, ids);
      if (ids.length > 1 && asymmetric.length) throw Error('One part per verdict: ' + asymmetric.map(a => a.id + ' has ' + a.what).join('; ') + '. Judge each of them in a part_review verdict of its own; only symmetric parts may share one');
      await rubricRefusal(input, asymmetric.length > 0);
      for (const id of ids) {
        const files = input.renderFiles ?? CLOSEUP_MODES.map(mode => closeupFile(id, mode));
        // An instance verdict needs at least one close-up, and every cited capture must be a close-up or an overlay
        // (spec §6.5) of this interface.
        let closeups = 0;
        for (const f of files) {
          const capture = await currentCapture(root, renders, f);
          const what = capture.framing === 'overlay' ? 'an overlay' : 'a close-up';
          if (!['interface', 'overlay'].includes(capture.framing) || capture.interfaceId !== id) throw Error(f + ' is ' + what + ' of ' + (capture.interfaceId ?? capture.view) + ', not ' + id);
          if (capture.framing === 'interface') closeups++;
          next.renderSha256[f] = capture.renderSha256;
        }
        if (!closeups) throw Error('renderFiles must cite at least one close-up of ' + id);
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
      // The rubric has no appearance or detail items, so answers given here can only be for another verdict.
      if (input.rubric !== undefined) await rubricRefusal(input, false);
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
            const capture = await currentCapture(root, renders, viewFile(view, mode));
            // An appearance verdict compares whole-part views; an interface close-up cannot stand in for one.
            if (capture.framing !== 'whole_part') throw Error(viewFile(view, mode) + ' is not a whole-part view capture; run part_render with views');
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
  });
}
