// Blind observations (spec §6.2). An observer agent, given only photo_crop crops, marks where a subject is in a photo:
// a landmark such as "TPM missing_contact:14", or one point of a check-point set such as mounting-hole. Each entry is
// bound to the photo's sha256 and to the crop it was read from. An observation holds no model value: the tool takes
// a subject, a pixel and a crop, and nothing else. No three.js.
import {readFile, mkdir} from 'node:fs/promises';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {cropIndex, photoReceipt} from './photo.mjs';
import {independenceIssues, jobStamps, stampIssues, stampOf} from './policies.mjs';
import {LAYOUT} from './paths.mjs';

export const OBSERVATIONS_FILE = LAYOUT.observations;

// The observations of a job, oldest first. A job with no observations file has none.
export async function readObservations(root) {
  let file;
  try {
    file = await confined(root, OBSERVATIONS_FILE);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return (await json(file)).observations ?? [];
}

// The observations of one subject on the current bytes of a photo. Observations of an earlier photo do not count.
export const observationsOf = (observations, {sourceId, sourceSha256, subject}) =>
  observations.filter(o => o.sourceId === sourceId && o.sourceSha256 === sourceSha256 && o.subject === subject);

// A subject is "<interface ID> <landmark id>" or one set name, with no spaces inside either word.
const SUBJECT = /^\S+( \S+)?$/;

// The subject of an instance's housing, "<interface ID> housing": the observer marks it on every PNG photo where any
// of it shows, or records it hidden with what covers it. An instance part.json records as hidden is placed from the
// manual's layout drawing only while every PNG photo holds a hidden record of it and none a mark.
export const housingSubject = interfaceId => interfaceId + ' housing';

// Why the observations do not show an instance hidden in every PNG photo: a photo with no record of its housing, or
// one where the observer marked it. photos: the PNG photo receipts (photo.mjs pngPhotoReceipts).
export function hiddenIssues(observations, photos, interfaceId) {
  const subject = housingSubject(interfaceId), {shownOn, unrecorded} = hiddenRecords(observations, photos, interfaceId), issues = [];
  if (!photos.length) issues.push('there is no PNG photo for the observer to look for "' + subject + '" on');
  for (const photo of photos) {
    if (shownOn.includes(photo.id)) issues.push('the observer marked "' + subject + '" on ' + photo.id + ', so that photo shows it');
    else if (unrecorded.includes(photo.id)) issues.push('the observer has not recorded "' + subject + '" on ' + photo.id);
  }
  return issues;
}

// The PNG photos where the observer marked an instance's housing (shownOn), and those with no record of it yet
// (unrecorded), by receipt ID.
export function hiddenRecords(observations, photos, interfaceId) {
  const subject = housingSubject(interfaceId), shownOn = [], unrecorded = [];
  for (const photo of photos) {
    const records = observationsOf(observations, {sourceId: photo.id, sourceSha256: photo.sha256, subject});
    if (records.some(r => r.imagePx)) shownOn.push(photo.id);
    else if (!records.length) unrecorded.push(photo.id);
  }
  return {shownOn, unrecorded};
}

// photo_observe: append one stamped observation to evidence/observations.json (paths.mjs). limit: {count, bound},
// how many records of a check-point subject one photo takes (procedure.mjs checkPointLimit); a record beyond it is
// refused. The tool passes it; the observer does not.
export async function photoObserve(root, {sourceId, subject, imagePx, hidden, crop, observer, session}, {limit = null} = {}) {
  if (!SUBJECT.test(subject)) throw Error('subject must be "<interface ID> <landmark id>" or one set name such as mounting-hole');
  if (imagePx !== undefined && hidden !== undefined) throw Error('Give imagePx or hidden with a reason, not both');
  if (imagePx === undefined && hidden === undefined) throw Error('Give imagePx, or hidden with a reason');
  if (imagePx !== undefined && !(Array.isArray(imagePx) && imagePx.length === 2 && imagePx.every(Number.isFinite))) throw Error('imagePx must be [x, y] in full-image pixels');
  const stamp = stampOf({agent: observer, session}, 'observer');
  const stampProblems = stampIssues(stamp, 'observer');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const {receipt, bytes} = await photoReceipt(root, sourceId);
  const record = (await cropIndex(root)).get(crop);
  if (!record || record.sourceId !== sourceId || record.sourceSha256 !== receipt.sha256) throw Error(crop + ' is not a photo_crop crop of ' + sourceId + '; crop the photo with photo_crop first');
  if (hash(await readFile(await confined(root, crop))) !== record.sha256) throw Error(crop + ' no longer matches its photo_crop record; crop it again');
  if (imagePx !== undefined) {
    const {width, height} = imageInfo(bytes), [x0, y0, x1, y1] = record.boxPx, [x, y] = imagePx;
    if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error('imagePx [' + imagePx.join(', ') + '] lies outside the ' + width + ' x ' + height + ' px photo');
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) throw Error('imagePx [' + imagePx.join(', ') + '] lies outside crop ' + crop + ' box [' + record.boxPx.join(', ') + ']');
  }
  await mkdir(await confined(root, LAYOUT.evidence, false), {recursive: true});
  return withFileLock(await confined(root, LAYOUT.observationsLock, false), 'The observations of ' + root + ' are locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const observations = await readObservations(root);
    const held = observationsOf(observations, {sourceId, sourceSha256: receipt.sha256, subject}).length;
    if (limit && held >= limit.count) throw Error(sourceId + ' already holds ' + held + ' records of ' + subject + ', marked or hidden: all ' + limit.count + ' the kind rule expects (' + limit.bound + '); no more are taken');
    const entry = {id: 'obs-' + (observations.length + 1), sourceId, sourceSha256: receipt.sha256, subject, ...(imagePx !== undefined ? {imagePx} : {hidden}), crop, cropSha256: record.sha256, observer: stamp};
    await save(await confined(root, OBSERVATIONS_FILE, false), {observations: [...observations, entry]});
    return entry;
  });
}
