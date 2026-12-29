# 1000. Several people on one device

## Goal

2–5 people play on one phone, tablet or computer and pass it round, with bots on the other seats if they like. No
network and no accounts. Builds on the match on the device (З980).

## Who sees what

Almost everything in the game is public (cash, property, cards). One person alone may see: the two roles offered to
them, and offers between them and another seat. So the table always sends **one view**: that of the person who holds the
device, or the public one (a spectator's) while the device is passed on, lies on the table for an auction, or its last
holder is out of the match. The screen never gets what it must not show.

`DeviceTable` tells the screen what it asks of the people (`TableAsk`), apart from the messages of protocol 8, which does
not change.

## When the device moves (D1261–D1263)

| The match waits for | What happens |
| --- | --- |
| Roles | Goes round once, from the last seat to the first: whoever moves first then has it already |
| The turn, a card, a debt of another person | «Передай телефон: {ім'я}» |
| An answer to an offer from another person | Goes to them at once, then back |
| An answer to an offer from a bot | Waits until that person has the device anyway |
| An auction | Not passed on. One card for everyone: pick the sum, tap who bids; «Більше ніхто» closes it; if bots still bid, the card stays with nothing to tap until they are done (`open: false`). Then whoever had the device goes on without being asked |
| A bot | Nothing; the last holder's view stays |

In an auction nobody presses «Пас» in front of the others: a pass is hidden by the rules (§16), so silence is the pass
and «Більше ніхто» passes for everyone at once. A person with the «Аукціоніст» role may see who has passed: the card
shows it only on their own tap, as they would show a card of theirs at a table.

## Time (D1264)

Nothing runs out on a person: no step, debt or role timer, an auction waits while a person can still bid, an offer to a
person does not expire. While the device is passed on the match stands. The match limit stays: the match clock counts a
person's decisions as with timers, at most 12 s a turn, and an auction the people talk over does not count.

## Kept on the device (D1265)

As in З980, with the names and seats. Saved as version 2, so an older build does not offer it. Names never go to the
server. No XP, rewards, league or statistics.

## Steps

1. `packages/table`: people, views, auction, time.
2. Client: names, passing screen, shared auction card. No entry on the hub.
3. The hub: a card in «Грати», «Продовжити».

## Must not change

Rules and `ENGINE_VERSION`, protocol 8, online matches and the server's room, a solo match on the device, the first
load (260 KB).
