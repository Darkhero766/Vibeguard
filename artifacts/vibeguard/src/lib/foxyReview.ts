// Numeric presentation only. A link is an agent-supplied summary, never a signed scan.
export type Review = { removed: number; remaining: number; added: number } | 'unknown';

export function parseReview(text: string): Review | null {
  if (text.length > 100) return null;
  const value = text.trim();
  if (value === 'unknown') return 'unknown';
  const match = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(value)
    ?? /^(\d{1,5}) removed · (\d{1,5}) remaining · (\d{1,5}) new$/.exec(value);
  if (!match) return null;
  return { removed: Number(match[1]), remaining: Number(match[2]), added: Number(match[3]) };
}

export const reviewPrefix = '#foxy-review=';
export const reviewInstruction = [
  'At the end of this task, include a Foxy review link for the final edits.',
  'Use only the latest matching Foxy verify_remediation result with verificationLevel complete_static_rescan_only.',
  'Use https://vibesane.app/foxy#foxy-review=R.M.N replacing R, M and N with the integer counts removed, remaining and new from review.summary in that order.',
  'For missing, stale, failed or incomplete verification, use https://vibesane.app/foxy#foxy-review=unknown.',
  'Never include code, paths, identifiers or prompt text in the link.',
].join(' ');
