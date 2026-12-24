import {
  ContractError,
  parseSandboxConfiguration,
  type SandboxConfiguration,
} from '../../packages/contracts/src/index.js';

const activeSetupKey = 'shieldwall.sandbox.active';

export function readActiveSandbox(): SandboxConfiguration | null {
  const json = sessionStorage.getItem(activeSetupKey);
  return json === null ? null : parseSandboxJson(json);
}

export function saveActiveSandbox(configuration: SandboxConfiguration): void {
  sessionStorage.setItem(activeSetupKey, JSON.stringify(configuration));
}

export function parseSandboxJson(json: string): SandboxConfiguration {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('The file is not valid JSON. Choose a Shieldwall setup JSON file.');
  }
  return parseSandboxConfiguration(value);
}

const fieldLabels: Record<string, string> = {
  '/name': 'Scenario name',
  '/seed': 'Seed',
  '/timeLimitSeconds': 'Battle duration',
  '/arenaId': 'Arena',
  '/conditions': 'Conditions',
  '/forces/reed': 'Reed roster',
  '/forces/hill': 'Hill roster',
  '/schemaVersion': 'Schema version',
};

export function sandboxErrorDetails(error: unknown): readonly string[] {
  if (!(error instanceof ContractError))
    return [error instanceof Error ? error.message : String(error)];
  if (error.code === 'unsupported-version')
    return ['Unsupported setup version. Choose a Shieldwall JSON file with schemaVersion 1.'];
  return error.details.map((detail) => {
    const path = detail.match(/^\/\S*(?= )/)?.[0];
    if (!path) return detail;
    const message = detail.slice(path.length + 1);
    if (path === '/name' && message.startsWith('must match pattern'))
      return 'Scenario name must contain at least one non-space character.';
    if (path === '/') return message;
    const roster = path.match(/^\/forces\/(reed|hill)\/(spearmen|axemen|bowmen|leader)$/);
    const label = roster
      ? `${roster[1] === 'reed' ? 'Reed' : 'Hill'} ${roster[2]}`
      : (fieldLabels[path] ?? path);
    return `${label} ${message}`;
  });
}

export function sandboxHref(
  mode: 'setup' | 'command' | 'custom',
  search = location.search,
): string {
  const params = new URLSearchParams({ mode: mode === 'custom' ? 'command' : mode });
  if (mode === 'custom') params.set('arena', 'custom');
  if (new URLSearchParams(search).get('renderer') === 'webgl') params.set('renderer', 'webgl');
  return `/?${params}`;
}
