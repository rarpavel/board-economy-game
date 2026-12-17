/**
 * No drift between wire schemas and engine types (#35). Types are compared after making them deeply readonly and
 * dropping `undefined` from optional keys (Zod infers `x?: T | undefined`, the engine has exactOptionalPropertyTypes).
 */
import type {
  AuctionInterrupt,
  Interrupt,
  MatchState,
  PlayerAction,
  RoomSettings as EngineRoomSettings,
  RulesetConfig as EngineRulesetConfig,
  SeatId,
} from '@rollisle/engine';
import { PLAYER_ACTION_TYPES } from '@rollisle/engine';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { ClientIntent, ProjectedState, RoomSettings, RulesetConfig } from './index.ts';

type Norm<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [K in keyof T]: Norm<Exclude<T[K], undefined>> }
    : T;

/** Fields the room fills in; a client never sends them (ADR 0003, D108, D230). */
type RoomFields = 'seq' | 'by' | 'dice' | 'spare' | 'clientActionId';
type EngineIntent = PlayerAction extends infer A
  ? A extends PlayerAction
    ? Omit<A, RoomFields>
    : never
  : never;

type PileSizes = { readonly drawPile: number; readonly discard: number };
type WireInterrupt =
  | Exclude<Interrupt, AuctionInterrupt>
  | (Omit<AuctionInterrupt, 'passed'> & { readonly passed?: readonly SeatId[] });
type EngineProjection = Omit<
  MatchState,
  'config' | 'deck' | 'globalMiniDeck' | 'interrupts' | 'lastOfferId'
> & {
  readonly deck: PileSizes;
  readonly globalMiniDeck: PileSizes;
  readonly interrupts: readonly WireInterrupt[];
};

describe('schemas match engine types', () => {
  it('client intents = engine player actions without room-filled fields', () => {
    expectTypeOf<Norm<ClientIntent>>().toEqualTypeOf<Norm<EngineIntent>>();
    const schemaTypes = ClientIntent.options.map((o) => o.shape.type.value).sort();
    expect(schemaTypes).toEqual([...PLAYER_ACTION_TYPES].sort());
  });

  it('projected state = engine MatchState with hidden parts reduced (§7)', () => {
    expectTypeOf<Norm<ProjectedState>>().toEqualTypeOf<Norm<EngineProjection>>();
  });

  it('ruleset config and room settings = engine types', () => {
    expectTypeOf<Norm<z.infer<typeof RulesetConfig>>>().toEqualTypeOf<Norm<EngineRulesetConfig>>();
    expectTypeOf<Norm<z.infer<typeof RoomSettings>>>().toEqualTypeOf<Norm<EngineRoomSettings>>();
  });
});
