import { useCallback, useEffect, useRef, useState } from 'react';
import type { FactionObservation, ObservedGroup } from '../../packages/contracts/src/index.js';

const ENEMY_DOUBLE_CLICK_MS = 300;
export const enemyOrderLabels = { attack: 'Attack', charge: 'Charge' } as const;
type EnemyOrder = keyof typeof enemyOrderLabels;
type Eligibility = { supported: boolean; unavailable?: string };

export interface EnemyOrderContext {
  groups: ObservedGroup[];
  target: FactionObservation['enemyContacts'][number];
  selection: string;
  attackActions: ReadonlyMap<string, 'attack' | 'queue-attack'>;
  attack: Eligibility;
  charge: Eligibility;
  canAttack: boolean;
  canCharge: boolean;
}

interface EnemyAim {
  kind: EnemyOrder;
  selection: string;
}

interface EnemyClick {
  entityId: string;
  selection: string;
  clickedAt: number;
}

interface PendingEnemyClick extends EnemyClick {
  timer: number;
  flush(): void;
}

export function enemySelectionKey(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
): string {
  const selectedMembers = new Set(groups.flatMap(({ memberIds }) => memberIds));
  return JSON.stringify([
    observation.battleId,
    observation.factionId,
    groups.map(({ groupId, revision }) => [groupId, revision]),
    observation.mounts
      ?.filter(({ riderEntityId }) => selectedMembers.has(riderEntityId))
      .map(({ riderEntityId, horseEntityId, phase }) => [riderEntityId, horseEntityId, phase]),
    observation.harnesses
      ?.filter(({ driverEntityId }) => selectedMembers.has(driverEntityId))
      .map(({ driverEntityId, horseEntityId, phase }) => [driverEntityId, horseEntityId, phase]),
  ]);
}

export function useEnemyTargeting() {
  const pendingRef = useRef<PendingEnemyClick | null>(null);
  const aimRef = useRef<EnemyAim | null>(null);
  const explicitRef = useRef<EnemyClick | null>(null);
  const [enemyAim, setEnemyAim] = useState<EnemyAim | null>(null);
  const [fieldOrderNotice, setFieldOrderNotice] = useState('');

  const cancelEnemyClick = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) window.clearTimeout(pending.timer);
  }, []);
  const flushPendingEnemyClick = useCallback(() => pendingRef.current?.flush(), []);
  const clearEnemyAim = useCallback(() => {
    explicitRef.current = null;
    if (!aimRef.current) return false;
    aimRef.current = null;
    setEnemyAim(null);
    return true;
  }, []);
  const reconcileEnemyAim = useCallback(
    (observation: FactionObservation, selectedId: string, additionalIds: readonly string[]) => {
      if (!aimRef.current) return;
      const ids = new Set([selectedId, ...additionalIds]);
      const groups = observation.ownGroups.filter(({ groupId }) => ids.has(groupId));
      if (
        aimRef.current.selection !== enemySelectionKey(observation, groups) ||
        (observation.battleOutcome && observation.battleOutcome.status !== 'ongoing')
      )
        clearEnemyAim();
    },
    [clearEnemyAim],
  );
  useEffect(() => {
    const cancelFieldInput = () => {
      cancelEnemyClick();
      clearEnemyAim();
    };
    const cancelOnVisibilityChange = () => {
      if (document.hidden) cancelFieldInput();
    };
    const cancelOnFocusChange = (event: FocusEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable], dialog[open]')
      )
        cancelFieldInput();
    };
    window.addEventListener('blur', cancelFieldInput);
    document.addEventListener('visibilitychange', cancelOnVisibilityChange);
    document.addEventListener('focusin', cancelOnFocusChange);
    return () => {
      window.removeEventListener('blur', cancelFieldInput);
      document.removeEventListener('visibilitychange', cancelOnVisibilityChange);
      document.removeEventListener('focusin', cancelOnFocusChange);
      cancelEnemyClick();
      aimRef.current = null;
      explicitRef.current = null;
    };
  }, [cancelEnemyClick, clearEnemyAim]);

  function toggleEnemyAim(kind: EnemyOrder, selection: string) {
    const active = aimRef.current;
    if (active?.kind === kind && active.selection === selection) {
      clearEnemyAim();
      return;
    }
    flushPendingEnemyClick();
    setFieldOrderNotice('');
    explicitRef.current = null;
    const aim = { kind, selection };
    aimRef.current = aim;
    setEnemyAim(aim);
  }

  function clickEnemy(
    entityId: string,
    clickedAt: number,
    getContext: (entityId: string) => EnemyOrderContext | undefined,
    dispatch: (kind: EnemyOrder, context: EnemyOrderContext) => void,
  ) {
    const context = getContext(entityId);
    const aim = aimRef.current;
    if (aim) {
      clearEnemyAim();
      if (!context || context.selection !== aim.selection) {
        setFieldOrderNotice('The enemy or selected groups are no longer available.');
      } else {
        const eligibility = context[aim.kind];
        if (!eligibility.supported || eligibility.unavailable) {
          setFieldOrderNotice(
            eligibility.unavailable ??
              `${enemyOrderLabels[aim.kind]} is unavailable for this selection.`,
          );
        } else {
          setFieldOrderNotice('');
          dispatch(aim.kind, context);
        }
      }
      // Record the gesture after dispatch, which clears prior targeting input.
      explicitRef.current = { entityId, clickedAt, selection: aim.selection };
      return;
    }
    const explicit = explicitRef.current;
    explicitRef.current = null;
    if (
      explicit &&
      context?.selection === explicit.selection &&
      entityId === explicit.entityId &&
      clickedAt - explicit.clickedAt < ENEMY_DOUBLE_CLICK_MS
    )
      return;
    const pending = pendingRef.current;
    if (
      context &&
      pending?.entityId === entityId &&
      pending.selection === context.selection &&
      clickedAt - pending.clickedAt < ENEMY_DOUBLE_CLICK_MS
    ) {
      cancelEnemyClick();
      if (!context.canCharge) {
        setFieldOrderNotice(
          (context.charge.supported && context.charge.unavailable) ||
            'Charge is unavailable for this selection.',
        );
        return;
      }
      setFieldOrderNotice('');
      dispatch('charge', context);
      return;
    }
    flushPendingEnemyClick();
    setFieldOrderNotice('');
    if (!context) return;
    if (!context.canAttack && !context.canCharge) {
      if (context.attack.supported) setFieldOrderNotice(context.attack.unavailable ?? '');
      return;
    }
    const { selection } = context;
    const flush = () => {
      cancelEnemyClick();
      setFieldOrderNotice('');
      const current = getContext(entityId);
      if (current?.canAttack && current.selection === selection) dispatch('attack', current);
    };
    pendingRef.current = {
      entityId,
      selection,
      clickedAt,
      timer: window.setTimeout(flush, ENEMY_DOUBLE_CLICK_MS),
      flush,
    };
  }

  return {
    enemyAim,
    fieldOrderNotice,
    setFieldOrderNotice,
    cancelEnemyClick,
    flushPendingEnemyClick,
    clearEnemyAim,
    reconcileEnemyAim,
    toggleEnemyAim,
    clickEnemy,
  };
}
