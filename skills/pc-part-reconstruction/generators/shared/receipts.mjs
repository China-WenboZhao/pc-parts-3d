// Source receipt rules shared by the generated contract (contract.mjs) and the source tools.
// Pure, with no imports: generators import nothing from the skill's scripts/, and the tools must not load three.js.
// Every job receipt names its bytes at resources/<id>.<ext> in the job, with their sha256.

// A missing or unrecognised license counts as restricted.
export const licenseOf = source => (source?.license === 'redistributable' ? 'redistributable' : 'restricted');
