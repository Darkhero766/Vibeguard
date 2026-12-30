// Conservative Python security heuristics for AgentShield.
// This is not a Python AST or taint engine; ambiguous patterns stay Medium confidence.
const LINE_LIMIT = 8000;
const SEVERITY = Object.freeze({ Critical: 4, High: 3, Medium: 2, Low: 1 });

function lineAt(source, index) {
  return source.slice(0, index).split('\n').length;
}
function finding(file, check, severity, confidence, title, description, recommendation, index) {
  return {
    id: check + '-' + file.path + '-' + lineAt(file.content, index),
    check,
    ruleId: check,
    severity,
    confidence,
    engine: 'python_heuristics',
    title,
    description,
    recommendation,
    filePath: file.path,
    line: lineAt(file.content, index),
    column: index - file.content.lastIndexOf('\n', index - 1),
  };
}
function codeOnly(line) {
  // Avoid common false positives in comments/docstrings. This deliberately masks
  // only full-line comments and quoted lines, not a complete Python lexer.
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) return ' '.repeat(line.length);
  return line;
}
function inspectCall(source, pattern, callback) {
  for (const match of source.matchAll(pattern)) callback(match);
}
export function scanPythonFiles(files = []) {
  const findings = [];
  for (const file of files) {
    if (!/\.pyi?$/i.test(file.path)) continue;
    const lines = file.content.split('\n');
    if (lines.length > LINE_LIMIT) {
      findings.push(finding(file, 'python_scan_limit', 'Low', 'high',
        'Python file exceeds the per-file analysis line budget',
        'This file was not fully analyzed by the Python heuristic engine.',
        'Split the review or run a dedicated Python SAST tool; do not treat this file as covered.', 0));
      continue;
    }
    const source = lines.map(codeOnly).join('\n');
    // Static statement literals with separately bound values are in scope.
    // Computed statements need review, including SQL assembled by other functions.
    for (const call of source.matchAll(/\b(?:cursor|cur|connection|conn|db|session)\s*\.\s*(?:execute|executemany|executescript)\s*\(\s*/g)) {
      const start = call.index + call[0].length;
      const arg = source.slice(start, start + 4096);
      if (/^(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')\s*[,)]/.test(arg)) continue;
      const item = finding(file, 'python_query_review', 'Low', 'low',
        'Database statement requires manual verification',
        'Foxy could not establish a fixed statement at this call. SQL safety remains unknown.',
        'Check the statement source and verify separate parameter binding.', call.index);
      item.column = call.index - source.lastIndexOf('\n', call.index - 1);
      findings.push(item);
      break;
    }
    const taintedVariables = new Set();
    for (const line of lines.map(codeOnly)) {
      const assignment = /^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
      if (!assignment) continue;
      const [, variable, expression] = assignment;
      const requestSource = /\b(?:request|args|argv|query|params?|input|user|payload|form|headers?)\b/i.test(expression);
      const derivedSource = [...taintedVariables].some((name) =>
        new RegExp('\\b' + name + '\\b').test(expression));
      if (requestSource || derivedSource) taintedVariables.add(variable);
      else taintedVariables.delete(variable);
    }

    // shell=True turns a command string into a shell program. Only elevate to
    // High when dynamic or request-shaped values are visible nearby.
    inspectCall(source,
      /\b(?:subprocess\.)?(?:run|Popen|call|check_call|check_output)\s*\(([\s\S]{0,700}?)\bshell\s*=\s*True\b[\s\S]{0,180}?\)/g,
      (match) => {
        const snippet = match[0];
        const dynamic = /\bf["'][\s\S]*?\{|\.\s*format\s*\(|\s%\s*(?:\(|[A-Za-z_])|\s\+\s*[A-Za-z_]/.test(snippet);
        const untrusted = /\b(?:request|args|argv|query|params?|input|user|payload|form|headers?)\b/i.test(snippet);
        const firstArgument = /^\s*([A-Za-z_]\w*)\s*(?:,|$)/.exec(match[1])?.[1];
        const localTaint = Boolean(firstArgument && taintedVariables.has(firstArgument));
        if (!dynamic && !untrusted && !localTaint) return;
        const confidence = localTaint || (dynamic && untrusted) ? 'medium' : 'low';
        const severity = confidence === 'medium' ? 'High' : 'Medium';
        findings.push(finding(file, 'python_shell_injection', severity, confidence,
          'Potential command injection through shell=True',
          'A subprocess call enables shell interpretation and appears to construct or source part of the command dynamically. Confirm whether the value can be influenced by an untrusted caller.',
          'Prefer an argument array with shell=False. Validate each argument against an allowlist and avoid building shell command strings.',
          match.index || 0));
      });

    // os.system/os.popen interpret a shell command string. Keep the check
    // limited to request-shaped or locally request-tainted variables.
    for (const match of source.matchAll(/\b(?:os\.system|os\.popen)\s*\(([^)]{1,500})\)/g)) {
      const expression = match[1];
      const fromRequest = /\b(?:request|args|argv|query|params?|input|user|payload)\b/i.test(expression);
      const identifier = /^\s*([A-Za-z_]\w*)\s*$/.exec(expression)?.[1];
      if (!fromRequest && !(identifier && taintedVariables.has(identifier))) continue;
      findings.push(finding(file, 'python_shell_injection', 'High', 'medium',
        'Potential shell command injection through os.system/os.popen',
        'A shell command API appears to receive data derived from a request or user-controlled variable. Confirm reachability and input control.',
        'Avoid shell command strings. Use a fixed executable and an argument array with subprocess.run(..., shell=False).',
        match.index || 0));
    }


    // Unsafe pickle deserialization is only flagged when call context contains
    // a user/request-shaped source, reducing noise from trusted local caches.
    inspectCall(source,
      /\bpickle\.(?:loads?|Unpickler)\s*\(([\s\S]{0,500}?)\)/g,
      (match) => {
        const untrusted = /\b(?:request|args|argv|query|params?|input|user|payload|upload|body|socket|untrusted\w*)\b/i.test(match[1]);
        if (!untrusted) return;
        findings.push(finding(file, 'python_unsafe_deserialization', 'High', 'medium',
          'Potential unsafe pickle deserialization of externally influenced data',
          'Pickle can execute code during deserialization. A request-shaped or user-controlled value appears in the input expression; verify the actual data flow.',
          'Do not unpickle untrusted data. Use a safe, schema-validated serialization format such as JSON for untrusted inputs.',
          match.index || 0));
      });

    // yaml.load without a safe loader; FullLoader is intentionally not on the
    // safe allowlist because its safety properties are not equivalent to SafeLoader.
    inspectCall(source,
      /\byaml\.load\s*\(([\s\S]{0,500}?)\)/g,
      (match) => {
        if (/\bLoader\s*=\s*(?:yaml\.)?(?:SafeLoader|CSafeLoader)\b/.test(match[1])) return;
        findings.push(finding(file, 'python_unsafe_yaml_load', 'High', 'medium',
          'YAML loaded without a safe loader',
          'yaml.load appears to be called without SafeLoader or CSafeLoader. Unsafe YAML constructors can instantiate arbitrary Python objects.',
          'Use yaml.safe_load or explicitly pass yaml.SafeLoader/CSafeLoader, then validate the resulting data against an application schema.',
          match.index || 0));
      });

    // Disabling TLS verification defeats certificate validation.
    // Only match a direct keyword on the constructor. Stop at the call boundary.
    inspectCall(source,
      /\bhttpx\.(?:AsyncClient|Client)\s*\(\s*(?:[a-zA-Z_]\w*\s*=\s*(?:[\w.]+|"[^"\n]*"|'[^'\n]*')\s*,\s*){0,16}verify\s*=\s*False\s*(?=[,)])/g,
      (match) => findings.push(finding(file, 'python_tls_verification_disabled', 'High', 'high',
        'HTTPX client disables TLS verification',
        'Requests through this client can accept an untrusted certificate.',
        'Use the default verification policy or a trusted SSL context.', match.index || 0)));

    inspectCall(source,
      /\b(?:requests\.(?:get|post|put|patch|delete|request)|httpx\.(?:get|post|put|patch|delete|request)|session\.(?:get|post|put|patch|delete|request))\s*\(([\s\S]{0,500}?)\bverify\s*=\s*False\b/g,
      (match) => findings.push(finding(file, 'python_tls_verification_disabled', 'High', 'high',
        'TLS certificate verification is disabled',
        'An HTTP client call explicitly disables TLS certificate verification, enabling interception by an attacker able to influence the network path.',
        'Remove verify=False. Configure a trusted CA bundle if a private certificate authority is required.',
        match.index + match[0].lastIndexOf('verify'))));

    inspectCall(source,
      /\bssl\._create_unverified_context\s*\(/g,
      (match) => findings.push(finding(file, 'python_tls_verification_disabled', 'High', 'high',
        'Unverified TLS context is created',
        'ssl._create_unverified_context disables certificate validation for TLS connections.',
        'Use ssl.create_default_context and configure a trusted CA rather than disabling peer verification.',
        match.index || 0)));

    inspectCall(source,
      /\btempfile\.mktemp\s*\(/g,
      (match) => findings.push(finding(file, 'python_insecure_tempfile', 'Medium', 'high',
        'Race-prone temporary filename API is used',
        'tempfile.mktemp returns a name without securely creating the file, creating a time-of-check/time-of-use race.',
        'Use tempfile.NamedTemporaryFile, TemporaryDirectory, or mkstemp so the file is created securely.',
        match.index || 0)));

    inspectCall(source,
      /\b(?:eval|exec)\s*\(\s*(?:request\.[A-Za-z_]\w*|input\s*\(|request\[['"][^'"]+['"]\]|request\.args)/g,
      (match) => findings.push(finding(file, 'python_dynamic_code_from_input', 'Critical', 'medium',
        'Dynamic Python execution appears to consume request input',
        'eval or exec appears to receive a value obtained from a request or interactive input. Confirm whether this reaches executable source.',
        'Remove dynamic execution of untrusted data. Replace it with a fixed operation map and strict input validation.',
        match.index || 0)));
  }
  const unique = new Map();
  for (const item of findings) {
    const key = [item.filePath, item.line, item.check].join(':');
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()].sort((a, b) =>
    (SEVERITY[b.severity] || 0) - (SEVERITY[a.severity] || 0)
    || a.filePath.localeCompare(b.filePath) || a.line - b.line);
}
