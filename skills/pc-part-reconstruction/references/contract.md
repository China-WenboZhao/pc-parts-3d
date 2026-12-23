# The asset contract, connectors and mating
output/asset.json is the source of truth for grounded answers about a built part; a render alone is not a part specification. The validator (scripts/asset-contract.mjs) rejects unsupported positive claims; it cannot authenticate a citation or simulate a collision.

## What asset.json states
- `schemaVersion "1.0"`, `assetId`, `identity`, `coordinateFrame` (right-handed millimetres, +Y the board normal; the GLB is in metres), `dimensions`, `sources`, `interfaces`, `claims`.
- A measurement is `{value, unit: "mm", status, toleranceMm, sourceIds}`. `dimensions` gives the board's width, depth and thickness, and envelopeX, envelopeY and envelopeZ where part.json gives the whole part's box; a size no source gives is `{value: null, status: "unknown"}`. part_build maps the labels to statuses: measured or drawn is `nominal` (a standard is not the exact part's geometry), estimated is `estimated`, unknown is `unknown`. An identity citing job sources is `verified`.
- Sources: each job source the part cites, with its file, and each library source its connectors or part.json cite as `lib:<id>` with scope generic_candidate: a generic drawing never verifies the exact part's geometry.
- Each interface: id, nodeName `interface:<id>`, family, matingRole, contacts (gender, positions, populated, layout, pin 1, pinout), polarization, geometry, frame (the mating datum, not the mesh centre), insertion normal, keepOut and checks. An outline-only interface states its contact count and leaves its layout and pin 1 unknown.
- A standalone asset claims `mechanicalFit: "unknown"` and `assemblyReady: false`. Fit is a property of a pair.

## Connector semantics
Keep these apart; a "socket" label settles none of them:
- matingRole, the housing's role, and the contacts' gender: never infer contact sex from the housing's look.
- positions and populated: a missing or keyed position is not a contact.
- pin 1: the physical marker and the direction the pinout diagram is drawn from; document numbering alone does not place it.
- polarization: the key, chamfer, missing pin, latch or guide, and how it is known.
- electrical: voltage, current capacity against the load, protocol and signal directions, and their conditions.

Equal counts do not make parts interchangeable: EPS CPU power and PCIe power both have eight contacts with other keying and pinouts; a four-pin fan header does not make a 5 V fan 12 V. Every modelled contact is a mesh tagged `{interfaceId, featureType: "contact", contactPosition, gender}`. Counting those meshes gives `contacts.modeledCount`. For a layout inferred from a mate, `contacts.geometryEvidence` records the basis and `contacts.populated.value` is null.

## mating_assess
It judges one interface against another job's in four domains: mechanical (family, key, gender, critical geometry, frames), electrical (a sourced pin map on both sides, complementary directions, voltage and current), firmware and clearance. Each is compatible, incompatible, unknown or not_applicable with its sources. Missing pin 1, pinout, gender, keying or ratings leaves the domain unknown; nothing missing becomes compatible.

## Assembly
An assembly is a graph of assets and the interface pairs meant to mate, each with its mating transform, prerequisites, evidence and domain checks; include the adapters, brackets, screws, cables and firmware. A suitable port is not a fit inside a case. Bounding boxes are a broad-phase filter, never proof of a collision-free path: that needs toleranced solids, narrow-phase and swept tests along the whole insertion path, latch travel and access. Without that evidence, describe a plan as illustrative and never suggest forcing a connector.
