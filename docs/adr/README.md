# Architecture Decision Records

One file per decision: `NNNN-slug.md`. Status is one of Proposed, Accepted, Superseded by NNNN.
On conflict, docs/product/spec.md v9 wins (§16 Architecture); an ADR records *why* and the parts the spec leaves open.
Source: the original ADR document (https://claude.ai/artifact/BE4J9hT4JXLw2qCWSDzcRp, 15–16.12.2026), updated to spec v9.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-stack.md) | Stack, hosting and testing | Accepted (device spikes pending #8, #11) |
| [0002](0002-desktop-wrapper.md) | Desktop wrapper for Steam: Electron | Accepted |
| [0003](0003-action-protocol.md) | Room action protocol and journal format | Accepted |
| [0004](0004-animation-library.md) | Animation library: GSAP on the PixiJS ticker | Accepted |
| [0005](0005-payments.md) | Payments: per-platform billing behind one entitlements table | Accepted (web provider pending) |
| [0006](0006-match-recovery-after-restart.md) | Match recovery after a server restart | Accepted |
| [0007](0007-plan-dom-layer.md) | «План» as a DOM layer next to the PixiJS canvas | Accepted (device check pending #139) |
| [0009](0009-single-vps-hosting.md) | Hosting on one VPS, with updates that do not stop matches | Accepted |
| [0010](0010-app-shells-open-the-live-site.md) | Trial app shells (Capacitor, Electron) open the live site | Accepted for trial builds |
| [0011](0011-iphone-app-with-the-client-inside.md) | The iPhone app carries the client inside it | Accepted (simulator only) |

## Updating
- MVP step 1 spikes (D189) fill the "Pinned versions" table in 0001; change only that table and the status line.
- A new decision gets a new file; do not rewrite an accepted ADR, supersede it.
