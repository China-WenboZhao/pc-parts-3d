// The render and appearance-review vocabulary shared by part_render, part_review, standard_render and the
// appearance gate. Plain data with no imports: render.mjs imports it and must never load three.js.

// Close-ups of one interface or standard render: straight down the mating face, a perspective
// three-quarter view, and an orthographic side view in one neutral colour.
export const CLOSEUP_MODES = ['mating_face', 'oblique', 'geometry_only'];

// The two passes of every whole-part view: material colours, and one neutral colour.
export const VIEW_MODES = ['beauty', 'geometry_only'];

// Every whole-part view the renderer can make.
export const PART_VIEWS = ['front', 'side', 'rear_io'];

// The whole-part views a part's appearance review compares: a motherboard adds its rear I/O.
export const wholePartViews = kind => (kind === 'motherboard' ? [...PART_VIEWS] : ['front', 'side']);

// The whole-part appearance features, each with its own verdict.
export const APPEARANCE_FEATURES = ['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness'];

// The appearance details, each implemented by a GLB node or material and shown in a cited photo.
export const DETAIL_KINDS = ['markings', 'surfacePattern', 'smallComponents', 'materialFinish'];

// What the observer marks for each landmark kind (standards.mjs LANDMARK_KINDS), in the landmark gate's messages and
// the observer's brief.
export const SEEN_AS = {missing_contact: 'gap', contact: 'contact', key: 'key', latch: 'latch', polarizing_wall: 'polarizing wall', notch: 'notch'};
