# Realistic appearance and accurate interfaces
The acceptance target is a source-like physical product with correct mating details. A blockout is an intermediate artifact. A textured image is appearance evidence, not proof of socket geometry.

## Representations
Use two disjoint render groups in the GLB, declared in model.layers:

~~~json
{"layers":{"appearance":["Appearance"],"interfaces":["MatingGeometry"]}}
~~~

- Appearance: PCB solder mask, observed traces/silkscreen/labels, component density, markings, screws, capacitors, heatsink shapes/fins and source-fitted materials. Use real geometry for silhouette, relief and occlusion; registered texture/decal/PBR maps for surface detail. Preserve this detail during connector repair. Random scattered blocks are not observed components.
- Mating geometry: individually replaceable headers/receptacles, actual cavities, contacts, keys, latches and mating datums. Choose a connector-family-specific profile using exact supplier CAD when identified. A generic box with the correct pin count is insufficient. Preserve IDs and installation transforms.
- Assembly representation: separate simplified collision/keep-out geometry and semantic contract data. It need not be a visible layer; never substitute it for the beauty render. Pair fit/path verification remains separate.

Layers share one coordinate system. Each visible surface has one owner. If an existing beauty reconstruction includes a socket, mask/remove its socket region before replacing it; avoid duplicate housings, photo pins under real pins and z-fighting. Keep immutable raw references and fitted UV/material provenance. Assembly offsets must not alter stored assembled datums.

## Execution
1. Inventory source appearance by region before generation. Map identity-defining details to real exported nodes/materials: markings, surface patterns, small components, material finish. Record unknown regions.
2. Establish a realistic beauty baseline with source-matched front, side and rear-I/O views. Fit camera, silhouette, component placement and materials before accepting the whole-board appearance. Avoid baked lighting in albedo; keep bevels, cavities and raised components as geometry.
3. Build/replace each interface independently. Review housing outline, male/female contact shape, populated/absent positions, pin numbering, shroud opening, key/latch/retention, orientation and placement. Hidden contact details remain unknown until supported.
4. Capture isolated mating-face, oblique and geometry-only views for each interface. Compare against source crops. Target at least 128 pixels on the interface short side; increase resolution when contact details are unreadable. An overview cannot approve a small header. The renderer records interfacePixels; code checks the declaration, while the reviewer must inspect saved pixels.
5. Render the close-ups and the whole-board views again (part_render) after every repair. Preserve the accepted appearance baseline and compare after integration; a socket fix cannot excuse a new visual regression. Route appearance defects to geometry/material repair and interface defects to the relevant connector profile. Missing precision evidence calls for research, not stylistic simplification.

## The appearance gate and interface shape
appearance checks layer ownership and mesh presence, current model hash, detail-to-node/material coverage, feature decisions and required comparisons. Its features are silhouette, componentPlacement, surfaceDetail, materials and referenceLikeness. Each requires status:pass and a specific reason. Add these in review.appearance.

review.appearance.comparisons contains front/side beauty and geometry_only captures; motherboards also require rear_io captures. Each uses view, mode, framing:whole_part, renderFile, renderSha256, referenceSourceId, camera and renderer. Its details array uses {kind,referenceSourceId,nodeName} or materialName, for markings/surfacePattern/smallComponents/materialFinish. Annotate uncertain materials rather than certifying inferred composition.

Interface shape has no gate of its own. A released library standard places each interface's contacts, mating face and landmarks; the conformance gate checks every job model against it; the landmark gate checks orientation against the observer's blind photo marks; and part_review judges each instance's type, position and orientation and each job model's housing on part_render close-ups: mode mating_face, oblique and geometry_only, framing interface, with interfaceId and interfacePixels and the shared capture fields. A count/coverage pass never substitutes for these shape decisions.

Shared capture fields: camera {projection:perspective|orthographic,position:[3],target:[3],fov or orthographicScale}; renderer {viewport:[width,height],colorSpace,toneMapping,exposure,lighting}. Retain reference crop/landmark registration and source hashes alongside comparisons. Use the actual Three.js target route, not a different renderer, for acceptance screenshots. Reopen all captured images before marking pass.

Capture hashes and source receipts establish freshness. These gates verify declared evidence coverage; they do not authenticate a reviewer or automatically establish photorealism, pin-shape accuracy or dimensional truth. User rejection remains a failed review even when file/annotation checks pass: record it as an escape. Missing reports fail.

## Reference patterns adopted
- [img2threejs detail inventory](https://github.com/img2threejs/img2threejs/blob/main/grimoire/intake/detail_inventory.md): details must map to implemented geometry/material features; holes are geometry.
- [Material pipeline](https://github.com/img2threejs/img2threejs/blob/main/docs/materials/README.md): source-fitted regional materials and controlled comparisons.
- [Three.js render bridge](https://github.com/img2threejs/img2threejs/blob/main/grimoire/build/python_threejs_render_bridge.md): target-browser captures, controlled camera/render settings and multiple inspection passes.

This package adopts these requirements; it has not installed or integrated the img2threejs generator.
