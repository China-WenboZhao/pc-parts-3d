// The keying a connector's contract states for one parameter combination. contract.mjs writes it into asset.json
// as the polarization code, and standards.mjs records it in the self-test combos, so the polarization reviewer
// sees what each combination will claim. Pure, with no imports: standards.mjs and workflow.mjs stay free of three.js.
//   - A mount states no keying: null.
//   - A stated keying, from expected() or else from the standard, is that string.
//   - A connector with contacts and no keying states 'none'.
//   - A connector without contacts (populated 0) and no stated key is null: unknown, because nothing
//     shows how it is polarized.
export function statedKeying(component, expected) {
  if (component.matingRole === 'mount') return null;
  const keying = expected.keying !== undefined ? expected.keying : component.keying;
  if (expected.populated === 0 && keying == null) return null;
  return keying ?? 'none';
}
