// Finds the likely cause of a failed build from its log. Runs in the browser, so the log never leaves the page.
// Rules run from most to least specific. A generic line such as "exit code 1" is never reported as a cause.
const RULES = [
  { find: /no space left on device|ENOSPC/i, cause: 'The machine ran out of disk space', fix: 'Clear old images and caches before the build, or use a runner with a larger disk.' },
  { find: /out of memory|OOMKilled|heap out of memory|exit(?:ed with)? code:? 137|OutOfMemoryError/i, cause: 'The build ran out of memory', fix: 'Raise the memory limit or run fewer jobs in parallel. If it started recently, check what the last change loads.' },
  { find: /ERESOLVE|could not resolve dependency|conflicting (?:peer )?dependenc|ResolutionImpossible/i, cause: 'Two packages need versions that conflict', fix: 'Align the versions named in the log, then commit the updated lockfile.' },
  { find: /npm ci.*(?:in sync|lock)|frozen-lockfile|lock ?file.*(?:out of date|not up to date|needs to be updated)/i, cause: 'The lockfile does not match the package file', fix: 'Run the install locally and commit the updated lockfile.' },
  { find: /cannot find module|ModuleNotFoundError|no module named|module not found|cannot find package/i, cause: 'A module could not be found', fix: 'Check that it is listed as a dependency, and that the path and letter case are right. Linux paths are case-sensitive.' },
  { find: /AccessDenied|not authorized to perform|permission denied|403 Forbidden/i, cause: 'The job does not have permission', fix: 'Check the role, token scope or file mode used by this step.' },
  { find: /401 Unauthorized|authentication failed|bad credentials|invalid (?:api key|token|credentials)|token (?:has )?expired/i, cause: 'The credentials were rejected', fix: 'Check that the secret exists for this branch or environment and has not expired.' },
  { find: /(?:status|code|error|HTTP\/[\d.]+)\W{0,3}429\b|too many requests|rate limit(?:ed)? exceeded|toomanyrequests/i, cause: 'A service is limiting requests', fix: 'Sign in to the registry or API, cache downloads, or retry with a delay.' },
  { find: /ECONNREFUSED|connection refused/i, cause: 'A service was not running or not ready', fix: 'Add a health check, and wait for it before the step that connects.' },
  { find: /ENOTFOUND|could not resolve host|temporary failure in name resolution/i, cause: 'A host name could not be found', fix: 'Check the address and the network. If it only happens sometimes, retry the step.' },
  { find: /address already in use|EADDRINUSE/i, cause: 'The port is already in use', fix: 'Stop the earlier process or use a free port for each job.' },
  { find: /error TS\d+|SyntaxError|cannot find symbol|undefined reference|compilation failed|BUILD FAILED.*compil/i, cause: 'The code does not compile', fix: 'Fix the first compiler error. Later ones are often caused by it.' },
  { find: /AssertionError|assertion failed|expected .+ (?:to |but |received|got)|--- FAIL:|\b[1-9]\d* (?:tests? )?failed/i, cause: 'A test failed', fix: 'Compare the expected and actual values, then run that one test locally.' },
  { find: /timed? ?out|ETIMEDOUT|deadline exceeded/i, cause: 'A step took too long', fix: 'Find what the step was waiting for before raising the limit.' }
];

// Hide secrets, because people paste logs without checking them.
const SECRETS = [
  [/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|sk-[\w-]{16,}|xox[abpr]-[\w-]{10,})/g, '[hidden]'],
  [/\b(password|passwd|secret|token|api[_-]?key)(\s*[=:]\s*)[^\s'"]+/gi, '$1$2[hidden]'],
  [/(\bBearer\s+)[\w.~+/-]+=*/gi, '$1[hidden]'],
  [/(:\/\/[^\s:/@]+:)[^\s@]+@/g, '$1[hidden]@']
];

function cleanLine(line) {
  const plain = line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, '').trimEnd();
  return SECRETS.reduce((text, [find, replacement]) => text.replace(find, replacement), plain);
}

function checkLog(log) {
  const lines = log.split(/\r?\n/).map(cleanLine);
  for (const { find, cause, fix } of RULES) {
    const at = lines.findIndex(line => find.test(line));
    if (at === -1) continue;
    const from = Math.max(0, at - 2);
    return { cause, fix, evidence: lines.slice(from, at + 3).map((text, i) => ({ number: from + i + 1, text, match: from + i === at })) };
  }
  return null;
}
