// part_review: stamped verdicts in a tiered job's review.json, so job verdicts are never hand-written.
// - target 'instance': a type, position or orientation verdict for one or more interfaces, on their part_render
//   close-ups and the source receipts they were compared with.
// - target 'appearance': one whole-part appearance feature, on the part_render views and one photo per view.
// - target 'detail': where the model carries one appearance detail, a GLB node or material, and the photo showing it.
// - target 'model': the housing of one job model (spec/components/<name>/), on the close-ups of the interfaces that
//   place it: every housing feature seen in the photos, where it was seen and the model node that draws it.
// A review records the model, contract, inventory and knowledge hashes it was made against. A verdict for files
// that have changed since starts a new review: no verdict carries over to inputs it did not judge.
// A separate reviewer agent records verdicts, never the agent that wrote part.json: a reviewer who shares an id or a
// session with an author stamp (registrations, placements, photo measurements, the part_build author in build.json)
// or with the author of a standard version a job model implements is refused.
// Instance and model verdicts answer the review rubric items of their feature (references/review-rubric.json), and
// an interface with landmarks or a stated keying is judged in a verdict of its own (spec §8.3 and §8.4). A housing
// verdict also answers, for each receipt the model's look dimensions cite at T2 or better, whether it is what its
// kind says (R-SOURCE-1); a pass with a no is refused, and the fail takes the tier from every interface placing the
// model, as any failed housing does.
import {readFile, readdir, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {parseStandardRef} from './standards.mjs';
import {readGlb} from './glb-reader.mjs';
import {effectiveVerdict} from './verdicts.mjs';
import {dimensionSources, modelKeyed, resolveModel} from './job-models.mjs';
import {INSTANCE_REVIEW_FEATURES, MODEL_REVIEW_FEATURES, modelReview} from './tiered-gates.mjs';
import {currentRenders} from './build-job.mjs';
import {APPEARANCE_FEATURES, CLOSEUP_MODES, DETAIL_KINDS, VIEW_MODES, wholePartViews} from './review-vocabulary.mjs';
import {loadRubric, refutedSources, rubricIssues} from './rubric.mjs';
import {jobStamps, reviewerIndependenceIssue} from './policies.mjs';
import {resolveRoots} from './roots.mjs';
import {LAYOUT, STANDARD_LAYOUT, closeupFile, componentFile, libraryPaths, viewFile} from './paths.mjs';

export const REVIEW_TARGETS = ['instance', 'appearance', 'detail', 'model'];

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

// part.json's instances, or null when part.json is missing or has none.
async function partInstances(root) {
  try {
    const part = await json(await confined(root, LAYOUT.part));
    return Array.isArray(part?.instances) ? part.instances : null;
  } catch {
    return null;
  }
}

// The interfaces among ids that are not symmetric, each {id, what}: the contract states a keying (polarization.code
// other than null or 'none'), or the standard of the instance's job model has landmarks. An instance whose model
// cannot be resolved, or whose landmarks are malformed, counts too, so it is judged alone. role_brief lists them.
export async function asymmetricInterfaces(root, roots, state, asset, ids) {
  const instances = await partInstances(root);
  const found = [];
  for (const id of ids) {
    const what = [];
    const code = asset.interfaces.find(i => i.id === id)?.polarization?.code ?? null;
    if (code !== null && code !== 'none') what.push('keying "' + code + '"');
    const instance = instances?.find(i => i?.id === id);
    if (!instances) what.push('a job model that cannot be resolved (part.json is missing or invalid)');
    else if (typeof instance?.component !== 'string') what.push('a job model that cannot be resolved (no instance or component in part.json)');
    else {
      try {
        const {landmarks} = await resolveModel(root, instance.component, roots, state, instance);
        if (landmarks.landmarks.length) what.push('landmarks ' + landmarks.landmarks.map(l => l.id).join(', '));
        if (landmarks.issues.length) what.push('landmarks that cannot be read (' + landmarks.issues.join('; ') + ')');
      } catch (e) {
        what.push('a job model that cannot be resolved (' + e.message + ')');
      }
    }
    if (what.length) found.push({id, what: what.join(' and ')});
  }
  return found;
}

// A structured housing verdict: features [{name, seenIn, modelledAs}], one for every housing feature the reviewer saw
// in the photos. seenIn lists the job receipts it was seen in, and modelledAs names the model node that draws it, or
// is null when nothing does. A named node must be in model.glb under every instance of the model, every feature
// component.json lists must be among them, and a pass needs every feature modelled.
function housingFeatureIssues({features, status, receipts, declared, instanceIds, nodes}) {
  if (!Array.isArray(features) || !features.length) return ['A housing verdict needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the photos'];
  const issues = [], names = new Set();
  features.forEach((feature, index) => {
    const named = typeof feature?.name === 'string' && feature.name.trim() !== '';
    const seen = Array.isArray(feature?.seenIn) && feature.seenIn.length > 0 && feature.seenIn.every(id => receipts.has(id));
    const modelled = feature?.modelledAs === null || (typeof feature?.modelledAs === 'string' && feature.modelledAs.trim() !== '');
    if (!named || !seen || !modelled) {
      issues.push('housing feature ' + (index + 1) + ' needs name, seenIn [job source receipt IDs] and modelledAs, a node of the model or null');
      return;
    }
    if (names.has(feature.name)) issues.push('housing feature ' + feature.name + ' is listed twice');
    names.add(feature.name);
    if (feature.modelledAs === null) {
      if (status === 'pass') issues.push('housing cannot pass: ' + feature.name + ' is not modelled (modelledAs null); record fail, or model it and run part_build again');
      return;
    }
    for (const id of instanceIds) if (!nodes.has(id + '/' + feature.modelledAs)) issues.push('housing feature ' + feature.name + ' names node ' + feature.modelledAs + ', which model.glb does not contain under ' + id);
  });
  for (const name of declared) if (!names.has(name)) issues.push('housing feature ' + name + ', which component.json lists, is missing from features');
  return issues;
}

// The refusals of a verdict's rubric answers; keyed applies the items for a part with landmarks or a keying, sources
// (the IDs its dimensions cite at T2 or better) the items answered once per source. A pass is refused when an answer
// says a source is not what its kind says (R-SOURCE-1): the dimensions citing it lose their tier, so the verdict fails.
async function rubricRefusal(input, {keyed = false, sources = []} = {}) {
  const items = await loadRubric();
  const issues = rubricIssues(items, {target: input.target, feature: input.feature, keyed, sources}, input.rubric ?? {});
  if (issues.length) throw Error(issues.join('; '));
  const refuted = refutedSources(items, input.rubric);
  if (input.status === 'pass' && refuted.length) throw Error(input.feature + ' cannot pass: the rubric answers no for ' + refuted.join(', ') + ', so ' + (refuted.length > 1 ? 'they are' : 'it is') + ' not what ' + (refuted.length > 1 ? 'their kinds say' : 'its kind says') + ' and the dimensions citing ' + (refuted.length > 1 ? 'them' : 'it') + ' have no tier; record fail. The author then cites a source that is what its kind says, or measures the dimension with photo_measure, and runs part_build again');
}

function pending(review, asset, kind) {
  const instances = [];
  for (const i of asset.interfaces) {
    const socket = review.sockets.find(s => s.interfaceId === i.id);
    for (const feature of INSTANCE_REVIEW_FEATURES) if (effectiveVerdict(socket?.features?.[feature])?.status !== 'pass') instances.push(i.id + '/' + feature);
  }
  const models = [...new Set(asset.interfaces.map(i => i.component))].sort()
    .flatMap(name => MODEL_REVIEW_FEATURES.filter(f => effectiveVerdict(modelReview(review, name)?.features?.[f])?.status !== 'pass').map(f => name + '/' + f));
  const appearance = review.appearance;
  return {
    instances,
    models,
    appearance: APPEARANCE_FEATURES.filter(f => appearance?.features?.[f]?.status !== 'pass'),
    details: DETAIL_KINDS.filter(k => !(appearance?.details ?? []).some(d => d.kind === k)),
    views: wholePartViews(kind).flatMap(view => VIEW_MODES.map(mode => view + '/' + mode)).filter(v => !(appearance?.comparisons ?? []).some(c => c.view + '/' + c.mode === v))
  };
}

// The authors of the standard versions the job models implement, as author stamps naming the standard file.
async function standardAuthors(root, {libraryRoot}) {
  const names = await confined(root, LAYOUT.components).then(dir => readdir(dir)).catch(() => []);
  const authors = [];
  for (const name of names.sort()) {
    const model = await confined(root, componentFile(name, 'component')).then(json).catch(() => null);
    let ref;
    try {
      ref = parseStandardRef(model?.implements);
    } catch {
      continue;
    }
    const file = path.join(libraryPaths(libraryRoot).standardDir(ref.id, ref.version), STANDARD_LAYOUT.standard);
    const standard = await json(file).catch(() => null);
    if (standard?.author) authors.push({type: 'agent', id: standard.author.id, session: standard.author.session, role: 'author', file: model.implements + ' ' + STANDARD_LAYOUT.standard});
  }
  return authors;
}

export async function recordPartVerdict(root, input, roots = resolveRoots()) {
  const state = await json(await confined(root, LAYOUT.workflow));
  if (state.target !== 'tiered') throw Error('part_review runs only for target tiered');
  if (!REVIEW_TARGETS.includes(input.target)) throw Error('target must be one of ' + REVIEW_TARGETS.join(', '));
  if (!['pass', 'fail'].includes(input.status)) throw Error('status must be pass or fail');
  if (input.features !== undefined && input.target !== 'model') throw Error('features belong to a model housing verdict only');
  // Independence: a reviewer who shares an id or a session with an author stamp of the job, the build author in
  // evidence/build.json among them, or with the author of a standard version a job model implements, is refused.
  const shared = reviewerIndependenceIssue([...await jobStamps(root), ...await standardAuthors(root, roots)], input.reviewer, input.session);
  if (shared) throw Error(shared);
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
    const next = current ? review : {...hashes, renderSha256: {}, sockets: [], models: [], appearance: null};
    next.renderSha256 = next.renderSha256 ?? {};
    next.models ??= [];
    const asset = await json(await confined(root, LAYOUT.asset));

    // Cite the renders of one interface: at least one close-up, and every capture a close-up or an overlay (spec §6.5).
    const citeCloseups = async (id, files) => {
      let closeups = 0;
      for (const f of files) {
        const capture = await currentCapture(root, renders, f);
        const what = capture.framing === 'overlay' ? 'an overlay' : 'a close-up';
        if (!['interface', 'overlay'].includes(capture.framing) || capture.interfaceId !== id) throw Error(f + ' is ' + what + ' of ' + (capture.interfaceId ?? capture.view) + ', not ' + id);
        if (capture.framing === 'interface') closeups++;
        next.renderSha256[f] = capture.renderSha256;
      }
      if (!closeups) throw Error('renderFiles must cite at least one close-up of ' + id);
    };

    if (input.target === 'model') {
      if (!MODEL_REVIEW_FEATURES.includes(input.feature)) throw Error('A model feature is one of ' + MODEL_REVIEW_FEATURES.join(', '));
      const name = input.component;
      const instanceIds = ((await partInstances(root)) ?? []).filter(i => i?.component === name).map(i => i.id);
      if (typeof name !== 'string' || !instanceIds.length) throw Error('component must name a job model that part.json instances place; ' + (name ?? 'none given') + ' is not one');
      const resolved = await resolveModel(root, name, roots, state);
      await rubricRefusal(input, {keyed: modelKeyed(resolved), sources: (await dimensionSources(root, state, resolved.model)).map(s => s.id)});
      const nodes = new Set((readGlb(glb).gltf.nodes ?? []).map(n => n.name));
      const declared = (resolved.model.housingProfile?.features ?? []).map(f => f?.name).filter(n => typeof n === 'string');
      const issues = housingFeatureIssues({features: input.features, status: input.status, receipts, declared, instanceIds, nodes});
      if (issues.length) throw Error(issues.join('; '));
      const fileSets = input.renderFiles ? [[instanceIds[0], input.renderFiles]] : instanceIds.map(id => [id, CLOSEUP_MODES.map(mode => closeupFile(id, mode))]);
      if (input.renderFiles && instanceIds.length !== 1) throw Error('renderFiles applies to a model placed once; leave it out to cite the close-ups of every instance of ' + name);
      for (const [id, files] of fileSets) await citeCloseups(id, files);
      let entry = modelReview(next, name);
      if (!entry || entry.componentSha256 !== resolved.componentSha256 || entry.modelSha256 !== resolved.modelSha256) {
        next.models = next.models.filter(m => m.component !== name);
        next.models.push((entry = {component: name, componentSha256: resolved.componentSha256, modelSha256: resolved.modelSha256, features: {}, renderFiles: [], referenceSourceIds: []}));
      }
      const features = input.features.map(({name: feature, seenIn, modelledAs}) => ({name: feature, seenIn, modelledAs}));
      entry.features[input.feature] = [...(entry.features[input.feature] ?? []), {...verdict, features}];
      entry.renderFiles = union(entry.renderFiles, fileSets.flatMap(([, files]) => files));
      entry.referenceSourceIds = union(entry.referenceSourceIds, cited);
    } else if (input.target === 'instance') {
      if (!INSTANCE_REVIEW_FEATURES.includes(input.feature)) throw Error('An instance feature is one of ' + INSTANCE_REVIEW_FEATURES.join(', '));
      const ids = input.interfaceIds ?? [];
      if (!ids.length) throw Error('interfaceIds must name the interfaces judged');
      for (const id of ids) if (!asset.interfaces.some(i => i.id === id)) throw Error('Unknown interface ID: ' + id);
      if (input.renderFiles && ids.length !== 1) throw Error('renderFiles applies to one interface; leave it out to cite each interface\'s close-ups');
      // One part per verdict: a part with landmarks or a keying can be turned or mirrored, so it is judged alone.
      const asymmetric = await asymmetricInterfaces(root, roots, state, asset, ids);
      if (ids.length > 1 && asymmetric.length) throw Error('One part per verdict: ' + asymmetric.map(a => a.id + ' has ' + a.what).join('; ') + '. Judge each of them in a part_review verdict of its own; only symmetric parts may share one');
      await rubricRefusal(input, {keyed: asymmetric.length > 0});
      for (const id of ids) {
        const files = input.renderFiles ?? CLOSEUP_MODES.map(mode => closeupFile(id, mode));
        await citeCloseups(id, files);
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
      if (input.rubric !== undefined) await rubricRefusal(input);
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
