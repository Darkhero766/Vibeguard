export type Report = { checks: number; observations: number; incomplete: number; period: string };
export function csv(repo: string, r: Report) {
  const escape = (value: string | number) =>
    '"' +
    String(value)
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    'Repository,Period (UTC),Checks,Observations,Unconfirmed or incomplete\r\n' +
    [repo, r.period, r.checks, r.observations, r.incomplete].map(escape).join(',') +
    '\r\n'
  );
}

// One-page aggregate, no code or raw findings. Keep PDF offsets byte-exact with ASCII.
export function pdf(repo: string, r: Report) {
  const safe = (value: string) => value.replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&');
  const title = (value: string, y: number, size = 14) =>
    'BT /F1 ' + size + ' Tf 48 ' + y + ' Td (' + safe(value) + ') Tj ET\n';
  let stream = '0.99 0.97 0.92 rg 0 0 612 792 re f\n1 0.8 0.2 rg 48 686 148 12 re f\n0.12 0.1 0.1 rg\n';
  stream += title('VibeSane   /   Security report', 710, 28) + title(r.period + '   UTC', 640, 17);
  (repo.match(/.{1,60}/g) ?? []).forEach((line, i) => (stream += title(line, 602 - 21 * i)));
  stream +=
    title('Recorded checks: ' + r.checks, 450, 19) +
    title('Finding observations: ' + r.observations, 405, 19) +
    title('Unconfirmed or incomplete checks: ' + r.incomplete, 360, 19);
  stream +=
    title('Includes repository scans and change checks archived in this period.', 210, 12) +
    title('Repeated observations may refer to the same issue. Missing checks are unknown.', 186, 12) +
    title('This report does not certify a fix or complete coverage.', 162, 12);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ];
  let doc = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((value, i) => {
    xref += String(doc.length).padStart(10, '0') + ' 00000 n \n';
    doc += i + 1 + ' 0 obj\n' + value + '\nendobj\n';
  });
  return doc + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + doc.length + '\n%%EOF\n';
}
export function download(repo: string, r: Report, format: 'pdf' | 'csv') {
  const url = URL.createObjectURL(
    new Blob([format === 'pdf' ? pdf(repo, r) : csv(repo, r)], {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download =
    'VibeSane-' + repo.replace('/', '-') + '-' + r.period.replace(/[^0-9a-z-]+/gi, '_') + '.' + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
