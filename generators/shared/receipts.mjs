// Source receipt rules shared by the generated contract (contract.mjs), the evidence ledger and the source tools.
// Pure, with no imports: generators cannot import from skills/, and the tools must not load three.js.

// A store receipt (source_import) names its bytes by content address in the store; other receipts name a job file.
export const isStoreReceipt = source => source?.store === true;

// A missing or unrecognised license counts as restricted.
export const licenseOf = source => (source?.license === 'redistributable' ? 'redistributable' : 'restricted');
