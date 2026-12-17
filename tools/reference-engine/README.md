# Reference engine (Python, R9-2)

Executable reference of rules spec v8 → v9 from audit round 9 (0 Critical / 0 High). Used only to export golden replays (action journal + expected states) for TS engine conformance tests. Not shipped, not imported by any package.

- engine.py – rules state machine, no RNG or timers (randomness comes in action payloads).
- room.py – room model: RNG, time model, bots, fuzz, replay.
- scenarios.py – point scenarios S1–S18 with decision ids.

Known gaps are marked GUESS-R9-xx in engine.py; spec v9 (D249–D264) closed them. If the reference and spec v9 disagree, spec v9 wins: fix the reference in a separate PR approved by the human, then re-export replays.
