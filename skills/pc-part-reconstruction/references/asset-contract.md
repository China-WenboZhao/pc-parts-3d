# Asset contract v1
The JSON sidecar is the source of truth for grounded answers; a render alone is not a part specification.

Local file paths are relative to the job directory, including sources in a sidecar stored under a subfolder. Use pathBase:"job" explicitly when exporting a sidecar. The workflow receipt with the same source ID is authoritative.

Required: schemaVersion "1.0", assetId, identity, coordinateFrame, dimensions, sources, interfaces, claims. Authoring is right-handed millimetres, Y up; GLB is metres. Record imported CAD conventions explicitly.

Measurement: {value:number|null, unit:"mm", status, toleranceMm:number|null, sourceIds:string[]}.
- verified: exact-part drawing/CAD or physical measurement with stated tolerance/uncertainty.
- nominal: published value or standard-level value; no implied manufacturing tolerance.
- estimated: reconstructed/photo-based; record calibration, use null for unknown uncertainty.
- unknown: value and tolerance are null.

Sources: id, kind, title, url or file, locator, and license (restricted or redistributable). Kinds: manufacturer_manual, manufacturer_photo, manufacturer_drawing, manufacturer_cad, standard, physical_measurement, press_release, reconstruction (an earlier model's files, cited for what they show) and inference. A generated asset lists every source that part.json, its job models and their standards cite: job receipts by their IDs, with their files (resources/<id>.<ext>), and library sources as lib:<id>, with their sha256. A physical_measurement is a photo_measure record, evidence/measurements/dimensions/<name>.json as photo_measure writes it: its name, the photo and the registration it was measured on, each with its sha256, the two ends in px and mm, distanceMm, uncertaintyMm, mmPerPx, the note, the method and the author stamp. A job receipt of that kind must be the job's own record, byte for byte, and a library source of that kind such a record; a record is no other kind. Generic supplier evidence uses scope generic_candidate and cannot verify exact-part geometry.

Interfaces: id, nodeName, label, matingRole, housing gender and contact gender, family, key (a generated contract states it as polarization.code), sourceIds;
geometry {status, sourceIds, criticalDimensions:measurement[], complete:boolean, omittedFeatures:string[]};
frame {positionMm:[3]|null, quaternion:[4]|null, status, sourceIds} with the origin at the mating datum, not the mesh centre;
insertion {outwardNormal:[3]|null, status, sourceIds};
requirements (source-backed protocol/generation/power/support facts);
keepOut {status, sourceIds, volumes?};
checks (pair-specific counterpartAssetId, counterpartInterfaceId, domain, status, sourceIds, rationale).
Checks use domains mechanical/electrical/firmware/clearance; status compatible/incompatible/unknown/not_applicable. Not applicable also requires evidence and rationale.

A standalone asset starts with claims.mechanicalFit "unknown" and assemblyReady false. Pair/assembly verification is separate. The validator rejects unsupported positive claims but cannot authenticate citations or perform collision simulation.
assessMating checks supported family/key mismatches, critical geometry, frames and pair-specific assertions on BOTH assets. An imported assertion without cited evidence cannot establish fit.

missingMeasurements names the feature, required evidence and blocked downstream claim. Estimated models can be rendered/exported without being promoted to assembly-ready.

Different concerns: DDR generation vs form factor/key; PCIe mating vs GPU case length/bracket/thickness/power; fan holes vs screws/cable header; cooler socket support vs installed brackets, retention pressure and RAM clearance.

Contact records require gender, positions, populated, layout, pitch, modeledCount, pin1 and pinout evidence. Verified pinouts cover every populated position. missingPositions is a unique list of unpopulated position numbers; it reconciles total positions with populated contacts. Contactless mounts declare zero positions and contacts, with electrical contact fields unknown/not applicable. A layout is either one grid (rows, columns, pitch, pin 1) or numbering "segmented" with segments [{firstPosition, rows, columns, numbering}], numbered continuously across the segments. A generated connector always models its contacts, which its standard places. See connector-semantics.md for required distinctions. local frame +Z is the outward mating normal. Nominal contact counts do not verify hidden contact geometry.
