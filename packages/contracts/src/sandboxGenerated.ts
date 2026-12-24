// Generated from sandbox-v1.schema.json. Run pnpm contracts:generate. Do not edit.

/**
 * This interface was referenced by `SandboxConfiguration`'s JSON-Schema
 * via the `definition` "SandboxArenaId".
 */
export type SandboxArenaId = 'open-meadow' | 'reedwater-ford' | 'timber-gate';
/**
 * This interface was referenced by `SandboxConfiguration`'s JSON-Schema
 * via the `definition` "SandboxConditions".
 */
export type SandboxConditions = 'daylight' | 'passing-front' | 'heavy-rain' | 'fog' | 'moonlight';
/**
 * This interface was referenced by `SandboxConfiguration`'s JSON-Schema
 * via the `definition` "SandboxRosterCount".
 */
export type SandboxRosterCount = number;

export interface SandboxConfiguration {
  schemaVersion: 1;
  name: string;
  arenaId: SandboxArenaId;
  conditions: SandboxConditions;
  seed: number;
  timeLimitSeconds: number;
  forces: {
    reed: SandboxForce;
    hill: SandboxForce;
  };
}
/**
 * This interface was referenced by `SandboxConfiguration`'s JSON-Schema
 * via the `definition` "SandboxForce".
 */
export interface SandboxForce {
  spearmen: SandboxRosterCount;
  axemen: SandboxRosterCount;
  bowmen: SandboxRosterCount;
  leader: 'retinue-leader' | 'hersir' | 'none';
}
