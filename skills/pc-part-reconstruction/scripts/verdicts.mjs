// Stamped verdicts, shared by standard_review, part_review and the gates that read them. Pure, with no imports.

// A judgment is one verdict or a list of verdicts. Any reviewer type satisfies a gate, but the latest human
// verdict takes precedence over agent verdicts.
export function effectiveVerdict(value) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  return verdicts.findLast(v => v?.reviewer?.type === 'human') ?? verdicts.at(-1) ?? null;
}

export function verdictStampIssues(value, label) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  if (!verdicts.length) return [label + ': no verdict'];
  const issues = [];
  for (const v of verdicts) {
    if (!['pass', 'fail', 'not_applicable'].includes(v?.status) || typeof v?.reason !== 'string' || !v.reason.trim()) issues.push(label + ': each verdict needs status pass|fail|not_applicable and a reason');
    const r = v?.reviewer;
    if (!['human', 'agent'].includes(r?.type) || typeof r?.id !== 'string' || !r.id.trim() || typeof r?.session !== 'string' || !r.session.trim()) issues.push(label + ': each verdict needs reviewer {type: human|agent, id, session}');
  }
  return issues;
}
