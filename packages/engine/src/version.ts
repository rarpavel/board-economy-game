/**
 * Version of the rules this engine implements (spec #62, D82, D217). Stored with every match so a disputed match
 * is replayed by the same rules. Bump it by hand in any PR that changes rule behaviour (engine-draft, golden
 * replays): major for a rules change list (D188), minor for new behaviour, patch for a bug fix.
 */
export const ENGINE_VERSION = '2.0.0';
