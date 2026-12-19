// Photo provenance is independent of the plane or geometry measured from it.
export const isPartPhoto = source => ['manufacturer_photo', 'editorial_photo', 'field_photo'].includes(source?.kind);

// A crop or duplicate receipt of the same photograph belongs to that exposure. Different
// photographs packaged in one gallery archive can still supply independent camera angles.
export function samePhotoIds(sourceId, sources) {
  const byId = new Map(sources.map(source => [source.id, source]));
  function photoHashes(source) {
    const hashes = new Set();
    while (isPartPhoto(source) && !hashes.has(source.sha256)) {
      hashes.add(source.sha256);
      source = byId.get(source.derivedFrom?.id);
    }
    return hashes;
  }
  const reference = photoHashes(byId.get(sourceId));
  return new Set(sources.filter(source => [...photoHashes(source)].some(hash => reference.has(hash))).map(source => source.id));
}
