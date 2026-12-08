// Identity within one scan revision. Callers scope comparisons to an authorized repository.
export function findingOccurrenceKey(finding: { filePath: string; line: number; check: string; title: string }, path = finding.filePath) {
  return JSON.stringify([path, finding.line, finding.check, finding.title]);
}
