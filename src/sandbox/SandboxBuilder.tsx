import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  parseSandboxConfiguration,
  sandboxForceTotal,
  type SandboxConfiguration,
  type SandboxForce,
} from '../../packages/contracts/src/index.js';
import {
  DEFAULT_SANDBOX_CONFIGURATION,
  SANDBOX_ARENAS,
  SANDBOX_CONDITIONS,
} from '../../packages/simulation/src/sandboxScenario.js';
import {
  parseSandboxJson,
  readActiveSandbox,
  sandboxErrorDetails,
  sandboxHref,
  saveActiveSandbox,
} from './storage.js';
import './sandbox.css';

const rosterTypes = [
  ['spearmen', 'Spearmen'],
  ['axemen', 'Axemen'],
  ['bowmen', 'Bowmen'],
] as const;
const MAX_SETUP_FILE_BYTES = 64 * 1024;
type RosterType = (typeof rosterTypes)[number][0];
type ForceDraft = Record<RosterType, string> & Pick<SandboxForce, 'leader'>;
type Side = keyof SandboxConfiguration['forces'];
type SandboxDraft = Omit<SandboxConfiguration, 'seed' | 'timeLimitSeconds' | 'forces'> & {
  seed: string;
  timeLimitSeconds: string;
  forces: Record<Side, ForceDraft>;
};
type Feedback = { heading: string; details: readonly string[] };

function forceDraft(force: SandboxForce): ForceDraft {
  return {
    spearmen: String(force.spearmen),
    axemen: String(force.axemen),
    bowmen: String(force.bowmen),
    leader: force.leader,
  };
}

function setupDraft(configuration: SandboxConfiguration): SandboxDraft {
  return {
    ...configuration,
    seed: String(configuration.seed),
    timeLimitSeconds: String(configuration.timeLimitSeconds),
    forces: {
      reed: forceDraft(configuration.forces.reed),
      hill: forceDraft(configuration.forces.hill),
    },
  };
}

function integer(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : Number.NaN;
}

function forceValues(force: ForceDraft): SandboxForce {
  return {
    spearmen: integer(force.spearmen),
    axemen: integer(force.axemen),
    bowmen: integer(force.bowmen),
    leader: force.leader,
  };
}

function validateDraft(draft: SandboxDraft): SandboxConfiguration {
  return parseSandboxConfiguration({
    ...draft,
    seed: integer(draft.seed),
    timeLimitSeconds: integer(draft.timeLimitSeconds),
    forces: {
      reed: forceValues(draft.forces.reed),
      hill: forceValues(draft.forces.hill),
    },
  });
}

function initialSetup(): { draft: SandboxDraft; feedback: Feedback | null } {
  try {
    return {
      draft: setupDraft(readActiveSandbox() ?? DEFAULT_SANDBOX_CONFIGURATION),
      feedback: null,
    };
  } catch (error) {
    return {
      draft: setupDraft(DEFAULT_SANDBOX_CONFIGURATION),
      feedback: {
        heading: 'The active setup could not be loaded. A new draft is ready.',
        details: sandboxErrorDetails(error),
      },
    };
  }
}

function ForceEditor({
  side,
  force,
  disabled,
  onChange,
}: {
  side: Side;
  force: ForceDraft;
  disabled: boolean;
  onChange: (force: ForceDraft) => void;
}) {
  const total = sandboxForceTotal(forceValues(force));
  const sideName = side === 'reed' ? 'Reed' : 'Hill';
  return (
    <fieldset className={`sandbox-builder__force is-${side}`} disabled={disabled}>
      <legend>
        {sideName} <span>{side === 'reed' ? 'Player' : 'CPU opponent'}</span>
      </legend>
      <div className="sandbox-builder__counts">
        {rosterTypes.map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              inputMode="numeric"
              required
              value={force[key]}
              onChange={(event) => onChange({ ...force, [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <label>
        <span id={`setup-${side}-leader-label`}>Leader</span>
        <select
          aria-labelledby={`setup-${side}-leader-label`}
          value={force.leader}
          onChange={(event) =>
            onChange({ ...force, leader: event.target.value as SandboxForce['leader'] })
          }
        >
          <option value="none">None</option>
          <option value="retinue-leader">Retinue leader</option>
          <option value="hersir">Hersir</option>
        </select>
      </label>
      <p className="sandbox-builder__total">
        <strong>{Number.isFinite(total) ? total : '—'}</strong> warriors
        <span>1–100 per side</span>
      </p>
    </fieldset>
  );
}

export function SandboxBuilder() {
  const [initial] = useState(initialSetup);
  const [draft, setDraft] = useState(initial.draft);
  const [feedback, setFeedback] = useState(initial.feedback);
  const [notice, setNotice] = useState('');
  const [importing, setImporting] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const arena = SANDBOX_ARENAS.find(({ id }) => id === draft.arenaId);

  useEffect(() => {
    document.title = 'Shieldwall — Scenario setup';
  }, []);

  useEffect(() => {
    if (feedback) errorRef.current?.focus();
  }, [feedback]);

  function update(patch: Partial<SandboxDraft>): void {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function report(heading: string, error: unknown): void {
    setNotice('');
    setFeedback({ heading, details: sandboxErrorDetails(error) });
  }

  function validatedSetup(): SandboxConfiguration | null {
    try {
      const configuration = validateDraft(draft);
      setFeedback(null);
      return configuration;
    } catch (error) {
      report('Check the scenario setup', error);
      return null;
    }
  }

  function play(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (importing) return;
    const configuration = validatedSetup();
    if (!configuration) return;
    try {
      saveActiveSandbox(configuration);
      location.assign(sandboxHref('custom'));
    } catch (error) {
      report('Could not save this setup for play. Export JSON to keep a local copy.', error);
    }
  }

  function exportFile(): void {
    const configuration = validatedSetup();
    if (!configuration) return;
    const file = new Blob([JSON.stringify(configuration, null, 2) + '\n'], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(file);
    const download = document.createElement('a');
    download.href = url;
    download.download = 'shieldwall-setup.json';
    document.body.append(download);
    download.click();
    download.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Setup JSON exported.');
  }

  async function importFile(file: File): Promise<void> {
    if (file.size > MAX_SETUP_FILE_BYTES) {
      report(
        'Could not import setup',
        new Error('Choose a Shieldwall setup JSON file of 64 KiB or less.'),
      );
      return;
    }
    setImporting(true);
    setFeedback(null);
    setNotice('Reading setup JSON…');
    try {
      const imported = parseSandboxJson(await file.text());
      setDraft(setupDraft(imported));
      setNotice(`Loaded ${imported.name}.`);
    } catch (error) {
      report('Could not import setup', error);
    } finally {
      setImporting(false);
    }
  }

  return (
    <main className="sandbox-builder">
      <a className="sandbox-builder__skip" href="#scenario-name">
        Skip to scenario fields
      </a>
      <header className="sandbox-builder__header">
        <div>
          <p>Shieldwall / Custom battle</p>
          <h1>Scenario setup</h1>
        </div>
        <a href={sandboxHref('command')}>
          Training battles <span aria-hidden="true">→</span>
        </a>
      </header>
      <form className="sandbox-builder__form" noValidate onSubmit={play}>
        <section className="sandbox-builder__panel" aria-labelledby="setup-battlefield">
          <h2 id="setup-battlefield">Battlefield</h2>
          <fieldset
            className="sandbox-builder__settings"
            aria-labelledby="setup-battlefield"
            disabled={importing}
          >
            <label className="sandbox-builder__name">
              Scenario name
              <input
                id="scenario-name"
                required
                value={draft.name}
                onChange={(event) => update({ name: event.target.value })}
              />
            </label>
            <label>
              <span id="setup-seed-label">Seed</span>
              <input
                inputMode="numeric"
                required
                aria-labelledby="setup-seed-label"
                aria-describedby="setup-seed-hint"
                value={draft.seed}
                onChange={(event) => update({ seed: event.target.value })}
              />
              <small id="setup-seed-hint">0–4294967295</small>
            </label>
            <label>
              <span id="setup-duration-label">Duration (seconds)</span>
              <input
                inputMode="numeric"
                required
                aria-labelledby="setup-duration-label"
                aria-describedby="setup-duration-hint"
                value={draft.timeLimitSeconds}
                onChange={(event) => update({ timeLimitSeconds: event.target.value })}
              />
              <small id="setup-duration-hint">60–240 seconds</small>
            </label>
            <label>
              <span id="setup-arena-label">Arena</span>
              <select
                aria-labelledby="setup-arena-label"
                aria-describedby="setup-arena-description"
                value={draft.arenaId}
                onChange={(event) =>
                  update({ arenaId: event.target.value as SandboxConfiguration['arenaId'] })
                }
              >
                {SANDBOX_ARENAS.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span id="setup-conditions-label">Conditions</span>
              <select
                aria-labelledby="setup-conditions-label"
                value={draft.conditions}
                onChange={(event) =>
                  update({ conditions: event.target.value as SandboxConfiguration['conditions'] })
                }
              >
                {SANDBOX_CONDITIONS.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <p id="setup-arena-description" className="sandbox-builder__description">
            {arena?.description}
          </p>
        </section>
        <section className="sandbox-builder__roster" aria-labelledby="setup-forces">
          <h2 id="setup-forces">Forces</h2>
          <div className="sandbox-builder__forces">
            {(['reed', 'hill'] as const).map((side) => (
              <ForceEditor
                key={side}
                side={side}
                force={draft.forces[side]}
                disabled={importing}
                onChange={(force) =>
                  setDraft((current) => ({
                    ...current,
                    forces: { ...current.forces, [side]: force },
                  }))
                }
              />
            ))}
          </div>
        </section>
        {feedback && (
          <div className="sandbox-builder__error" role="alert" tabIndex={-1} ref={errorRef}>
            <strong>{feedback.heading}</strong>
            <ul>
              {feedback.details.map((detail, index) => (
                <li key={index}>{detail}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="sandbox-builder__actions">
          <label className="sandbox-builder__import">
            Import setup JSON
            <input
              type="file"
              accept=".json,application/json"
              disabled={importing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </label>
          <div className="sandbox-builder__buttons">
            <button type="button" disabled={importing} onClick={exportFile}>
              Export JSON
            </button>
            <button className="sandbox-builder__play" type="submit" disabled={importing}>
              Play battle
            </button>
          </div>
        </div>
        <p className="sandbox-builder__notice" role="status">
          {notice}
        </p>
      </form>
    </main>
  );
}
