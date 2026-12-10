# GAME_SPEC.md: bridgeee

> Source of truth for **rules, flow, scoring, bots and multiplayer**.
> How it looks, moves and sounds lives in `DESIGN.md`. If the two disagree about behaviour, this doc wins. If they disagree about presentation, `DESIGN.md` wins.

**The game is Singapore Bridge (also called floating bridge), not contract bridge.** There is no dummy and there are no fixed partnerships. The auction winner calls a card, and whoever holds it is their secret partner until that card is played.

---

## 1. Glossary

| Term | Meaning |
|---|---|
| **Board** | One deal, played through to a result. Washed deals don't count as boards |
| **Session** | A run of boards (default 8) that ends with a crowned winner |
| **Bidder** | The player who won the auction |
| **Called card** | The card the bidder names. Whoever holds it is the **partner** |
| **Partner reveal** | The moment the called card is played and everyone learns who the partner is |
| **Bidding side / defending side** | Bidder + partner vs. the other two |
| **Target** | The number of tricks a side needs to win the board |
| **Trumps broken** | A trump has been played on a trick led in another suit. Until then, nobody may lead trumps |
| **Wash** | Throwing in a very weak hand and redealing |

---

## 2. Rules

### 2.1 Setup
- 4 seats, a standard 52-card deck, 13 cards each. Seats are numbered 0–3 clockwise. Every client rotates the view so its own seat is at the bottom (South).
- The dealer of board 1 is seat 0 (the host's seat if they sat). The dealer rotates clockwise each board. Washes and all-pass redeals pass the deal to the next player.

### 2.2 Wash (weak-hand redeal)
- **Hand points:** A = 2, K = 1, Q = 1, J = 1. There are 20 points in the deck, about 5 per hand.
- A hand with **fewer than 3 points** is washable.
- This happens to about 10% of hands, which means at least one washable hand in **about 37% of deals**. Because of that:
  - **Default ("player's choice"):** after the deal, any player holding a washable hand gets a private paper note: *"Weak hand (2 pts). Wash it?"* with **Wash** and **Keep** buttons and an 8s timer that defaults to Keep.
    - If anyone washes, all cards are revealed for 2s, then thrown in and redealt by the next dealer.
    - Bots always wash.
  - **Host setting "Wash: automatic":** the server washes without asking.
  - **Host setting "Wash: off":** washing is disabled.
- Nobody else sees that a prompt is showing. While it's open, every seat shows the same "sorting cards" idle animation, so no information leaks.

### 2.3 Auction
- The player to the **dealer's left** bids first, and bidding goes clockwise.
- A bid is a **level (1–7) plus a strain**. Strain rank: **♣ < ♦ < ♥ < ♠ < NT**.
  - Every bid must be higher than the last: a higher level, or the same level in a higher strain.
- **Pass** is always legal. Passing does **not** lock you out. You may bid again later.
  - House rule **"Pass is final"** (off by default) changes this.
- There is no double or redouble.
- The auction ends when **three players pass in a row after a bid**.
- If all four pass before anyone bids, the board is thrown in and the next dealer redeals. This doesn't count as a board.
- A bid of level L means the bidding side's **target is 6 + L tricks**. The defending side's target is **8 − L**, the number of tricks that makes the bidding side's target impossible.

| Bid level | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Bidding side needs | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
| Defenders need | 7 | 6 | 5 | 4 | 3 | 2 | 1 |

### 2.4 Calling a partner
- The bidder names any card **not in their own hand** (a rank and a suit picker on a paper card). The usual tactic is the highest trump you're missing.
- The called card is announced to everyone: *"Juniper bid 3♥ and is looking for the A♥."*
- The holder learns privately that they are the partner. **Nobody else knows who the partner is**, and that includes the bidder.
- Every player still knows their own role straight away:
  - the bidder knows they're the bidder
  - the holder knows they're the partner
  - the other two know they're defending, but not which of the others is their fellow defender
- House rule **"Go solo"** (off by default): the bidder may call a card they hold, which means they play alone against three defenders.

### 2.5 Play
- **Opening lead:** in a suit contract, the player to the **bidder's left** leads. In NT, **the bidder** leads.
- You must follow suit if you can. Otherwise you may play any card.
- **Trumps can't be led until trumps are broken.** The exception is a player holding only trumps.
  - Trumps are broken the first time a player who can't follow suit plays a trump on a trick.
  - In NT there are no trumps and no restriction.
- A trick goes to the highest trump played, or if none, the highest card of the suit led. The trick winner leads next.
- Each player keeps **their own trick pile** in front of them. Piles aren't grouped by side, because sides are secret.
- **Partner reveal:** the moment the called card is played, the partner is revealed to everyone (cinematic in `DESIGN.md` §10.4). From then on the HUD shows side totals.

### 2.6 End of the board
- **Default: the board ends the moment either side reaches its target.** The server always knows the sides, so it can do this even before the reveal.
  - Remaining cards are laid face-up for everyone to see.
  - If the partner hasn't been revealed yet, the reveal plays first, then the result.
- **Claim** (after the partner reveal, with 6 or fewer cards left in hand): on your turn you may tap **Claim**, which means "my side reaches our target".
  - Your hand is laid face-up on the table.
  - The opposing side's humans get **Accept** and **Reject** buttons. Bots accept only if every card in the claimant’s hand is a sure winner (no higher card or possible ruff on the other side).
  - If everyone opposing accepts, the board ends as claimed.
  - If anyone rejects, play continues **with the claimant's hand left face-up**. That's the cost of a bad claim.
- **House rule "Call it"** (off by default; this was the user's idea): the board does **not** auto-end.
  - At any point any player may tap **Call it: we've won**.
  - If their side really has reached its target, the board ends in their favour.
  - If not, **the board goes to the other side**.
  - This rewards tracking tricks while sides are still secret.

### 2.7 No take-backs
A take-back means undoing a card or bid after you've played it, usually a misclick. bridgeee has none.
- Misclicks are prevented by input design instead:
  - On touch, tapping a card lifts it and a second tap plays it.
  - In the bidding box, tapping a bid selects it and a second tap on the bid or on **Bid** confirms it.
  - On desktop, one click plays, because hover already shows a clear lift.

---

## 3. Scoring

- Scores are **individual**, because partnerships change every board.
- Let **L** be the contract level (1–7). The bid sets the stakes for everyone:

| Outcome | Bidder | Partner | Each defender |
|---|---|---|---|
| Bidding side makes target | **+2L** | **+L** | 0 |
| Defenders reach their target | 0 | 0 | **+L** |
| Solo bidder makes (house rule) | **+4L** | — | 0 |
| Solo bidder fails | 0 | — | **+L** |

- There are no overtrick or vulnerability points. Washed and all-pass deals score nothing.
- **Result card wording** (exact format): *"Juniper & Bramble made 3♥ (9 tricks). Juniper +6 · Bramble +3"* or *"3♥ set! Hazel +3 · Pip +3"*.

### 3.1 Session and winner
- Session length is a host setting: **4, 8 (default) or 12 boards**.
- The **winner is the highest total after the last board.**
  - Tiebreak 1: most contracts made as bidder.
  - Tiebreak 2: shared win.
- **Declaring the winner must be unmistakable:**
  1. The scorepad fills the screen with every board and the totals.
  2. The winner's animal stands, a crown drops onto their head, the camera pushes in, and the title card reads **"Hazel wins!"** in Fraunces 96. For a shared win it reads "Hazel & Bramble share the crown!".
  3. 2nd–4th places are written beneath in Caveat.
- A leader crown is drawn on the scorepad during the session as well, so the standings are always clear.

### 3.2 Light cycle mapping
- Light step = `min(3, floor((boardIndex) * 4 / sessionLength))`, where boardIndex is 0-based.
  - With 8 boards: boards 1–2 are afternoon, 3–4 golden hour, 5–6 dusk (the lamp turns on as board 5 is dealt), and 7–8 night.

---

## 4. Happy path (the flow to build first)

The scenario: you host, two friends join, and one seat is filled by a bot.

| # | Step | What happens | Notes |
|---|---|---|---|
| 1 | **Landing** | Golden-hour room, the camera drifts around the table, the bridgeee sign sways. Buttons: **Host a table**, **Join with code**, **Practice with bots**. On first visit a card asks for a name and an animal; both are remembered in localStorage | |
| 2 | **Host** | The camera glides down to the table and a luggage tag swings in with the room code (e.g. **MEWS**). **Invite** copies `https://<host>/r/MEWS` | Codes come from a curated list of cozy 4-letter words (§6.2) |
| 3 | **Friends join** | The deep link skips the code screen. First-timers pick a name and animal and appear in the room. The cat looks up when someone arrives | |
| 4 | **Lobby** | 4 chairs. Tap a chair to sit. Cushions show each player's signature colour, since there are no fixed teams. The host can **Add bot**, **Kick** or **Swap** on a seat, and opens Settings (§7). Each seated human lifts their teacup to say they're ready. When all are lifted and all 4 seats are filled, the host gets **Deal** | Can't deal with an empty seat |
| 5 | **Deal** | Deal cinematic, then hands fan open | `DESIGN.md` §10.4 |
| 6 | **Wash check** | Private Wash/Keep prompt for any washable hand (§2.2). Usually nothing happens | |
| 7 | **Auction** | On your turn the wooden bidding box slides up with illegal bids tucked down. Bid cards land on the felt in front of each bidder and the auction slip fills in. With learning aids on, a lightbulb suggests a bid and explains it (§8). Three passes after a bid end the auction | |
| 8 | **Call partner** | The bidder picks a card from a rank-and-suit picker, with the hint suggesting the top missing trump. Contract reveal cinematic: *"3♥ · Juniper · looking for the A♥"*, with the called card shown as a big ghost card. Role text differs per viewer: <br>• Bidder: *"Make 9 tricks with your secret partner"* <br>• Partner: *"Psst, that's you. Help Juniper make 9."* (shown only to them, glowing on their own card) <br>• Defenders: *"You're defending. Take 5 tricks to stop it."* | The partner's avatar must not react visibly |
| 9 | **Play** | Opening lead per §2.5. The plaque shows the contract, the called card, and a *trumps broken* mark. Every seat's trick pile is counted on its nameplate | |
| 10 | **Partner reveal** | The called card lands and glows. A yarn thread draws between the bidder's and partner's chairs, their cushions turn the same colour, and they nod to each other. The tally switches to side totals: *"Bidding side 5/9 · Defenders 3/5"* | Cinematic, skippable |
| 11 | **Board ends** | When a side reaches its target, the remaining hands fan face-up, then the result card slides in (§3 wording) and the scorepad updates. **Review hand** lays all four original hands and the auction on the table | |
| 12 | **Next board** | Each player taps their teacup to say ready (§5). The light advances, the cat shifts position, and the deal moves clockwise | |
| 13 | **Session end** | The scorepad fills the screen, the winner is crowned (§3.1), then **Play again** (same seats, fresh scores, back to afternoon) or **Leave** | |

---

## 5. Keeping the game moving (presence, timers, bots)

### 5.1 Between boards
- The result card shows a **teacup on every seat**. Tapping your teacup means "ready".
- As soon as **the first human taps**, a **15s sand-timer** starts.
- The game advances when **every human has tapped**, or when the timer runs out.
- **At timeout, anyone who didn't tap becomes a spectator:**
  - their avatar gets up and moves to the armchair or sofa
  - a bot in a bobble hat takes their seat
  - **their score total is frozen, and points the bot earns go to the seat, not to them**
- A spectator can **tap their old chair** at any time to reclaim it at the start of the next board. The bot gives it back with a little wave.
- If nobody has tapped, nothing happens, because no countdown starts without a human. The room just waits.

### 5.2 During a board
- **Turn timer** (host setting: Off by default, or 30s / 60s). The sand-timer appears in the last 15s.
  - On timeout a bot plays one move for you.
  - **Two timeouts in a row** make you a spectator (§5.1 rules) at the end of the board. Until then, the bot keeps playing for you.
- **Disconnect:** your avatar dozes ("z z z") straight away. After **30s**, a bot plays your seat. When you reconnect, you take your seat back immediately, mid-board, because nothing is hidden from the seat's owner.

### 5.3 Host
- If the host leaves, host passes to the longest-seated human.
- A room with no connected humans for **10 minutes** is closed.

---

## 6. Multiplayer architecture

### 6.1 Model
- **The server is authoritative.** Clients send *intents*. The server validates them, applies them to the game state, and sends each client only what that seat is allowed to know.
- **Hidden-information rules (must be enforced server-side):**
  - Other players' hands are never sent, except cards laid face-up by the rules (claims, end-of-board reveal, wash reveal, review).
  - Who holds the called card is sent **only to the holder** until the reveal.
  - Wash prompts are sent only to the player concerned.
  - Bot reasoning never runs on the client in online games.
- The game engine is a **pure, deterministic TypeScript module** (state + action → new state + events), shared by:
  - the server
  - bots
  - the client, for legal-move highlighting only
  - Practice mode, which runs the same `Room` class in the page with an in-memory transport, so offline play uses exactly the same code path

### 6.2 Rooms
- **Room code:** 4 letters from a curated list of about 1,000 friendly words (MEWS, PURR, YARN, TEAS, FERN…), checked against a blocklist. If all are taken, fall back to random consonant strings.
  - Codes are case-insensitive.
  - Deep link: `/r/CODE`.
- Capacity: 4 seats plus up to 8 spectators.
- **Identity:** anonymous. localStorage holds `{playerId, secret, name, animal}`, and the secret authenticates reconnects. There are no accounts in v1.

### 6.3 Protocol (JSON over WebSocket)
**Client → server**

| Message | Payload |
|---|---|
| `hello` | `{playerId, secret, name, animal, room?}` |
| `host` | `{settings}` |
| `sit` / `stand` | `{seat}` |
| `seat.addBot` / `seat.kick` / `seat.swap` | `{seat, other?}` (host only) |
| `settings` | `{...}` (host only, lobby only) |
| `ready` | `{}`. This is the teacup, used in the lobby and between boards |
| `deal` | `{}` (host only) |
| `wash` | `{wash: boolean}` |
| `bid` | `{level, strain}` or `{pass: true}` |
| `call` | `{card}` |
| `play` | `{card}` |
| `claim` / `claim.respond` | `{}` / `{accept}` |
| `callIt` | `{}` (house rule) |
| `emote` | `{id}` |

**Server → client**
- `room`: public room state (seats, names, animals, presence, settings, scores, phase).
- `view`: this seat's private view (own hand, own role, legal actions). It is re-sent after every change.
- `event`: an ordered, numbered stream for animation. Event types:
  - `dealt`, `washOffered`, `washed`
  - `bid`, `auctionEnd`, `called`
  - `played`, `trickWon`, `trumpsBroken`, `partnerRevealed`
  - `claim`, `boardEnd`, `sessionEnd`
  - `presence`, `emote`
- `error`: `{code}`, shown as a handwritten pinned note.

**The client animates from `event`s and trusts `view`/`room` for truth.**
- If it falls behind or reconnects, it snaps to the snapshot with no cinematics.
- Each event carries `seq`, and gaps trigger a resync.

### 6.4 Stack
- **Client:** Vite + React + TypeScript + react-three-fiber + drei + @react-three/postprocessing, with a DOM HUD animated using Motion, per `DESIGN.md`.
- **Server:** Node 20 + TypeScript + `ws`, rooms held in memory in one process. Deploy on Fly.io or Render, with sticky single-instance hosting to start.
- **Repo:** npm workspaces with `packages/engine`, `apps/server` and `apps/web`.
- **Tests:** Vitest on the engine. Covers:
  - legality, follow suit and trump breaking
  - auction end and all-pass
  - target maths and early end
  - wash points, claims and scoring
  - a bot-vs-bot soak of 10,000 boards with zero exceptions and deterministic replays from a seed

---

## 7. Host settings (lobby)

| Setting | Options | Default |
|---|---|---|
| Session length | 4 / 8 / 12 boards | 8 |
| Wash | Player's choice / Automatic / Off | Player's choice |
| Turn timer | Off / 30s / 60s | Off |
| Learning aids | On / Off (each player can still turn theirs off) | On |
| Bot skill | Gentle / Canny | Gentle |
| House rules | Pass is final · Go solo · Call it | all off |

---

## 8. Learning aids (Singapore bridge version)

- **Bid hint (lightbulb):** estimates your tricks and explains in one handwritten line.
  - **Estimate:**
    - Honour tricks: A = 1; K = 1 with the A in the same suit, 0.5 if guarded (2+ cards), otherwise 0; Q = 0.25 if guarded by 3+ cards.
    - Plus **length tricks:** (suit length − 4) for each suit of 5 or more cards.
    - Trump-suit tricks are length minus losers in the top three cards (losing-trick count); side suits count honour tricks.
    - Expected partner contribution is **+3 tricks** (tuned with the 10,000-board bot soak: about 1% of deals are passed out).
  - **Choosing the bid:**
    - Suggested strain: your longest suit, with ties going to the higher-ranking suit. Suggest NT if no suit is longer than 4 and you have 3+ aces.
    - Suggested level: `floor(estimate + 2 − 6)`.
    - If that's below 1 or below the current bid, the hint is **Pass**.
  - Example note: *"6 hearts (A K) + 1 side ace ≈ 6 tricks. With a partner’s ~3, bid 2♥."*
- **Call hint:** suggests the highest trump you're missing (in NT, your missing ace in your longest suit), with the line *"Your partner will hold the A♥, the card you need most."*
- **Why can't I play this?** Tapping a dimmed card shows a pencil note, e.g. *"Must follow ♦"* or *"Trumps aren't broken yet"*.
- **Detective notes:** a private sticky-note token you can place on any avatar marked **"partner?"**. Only you see it. It disappears at the reveal.
- **Trick goal tag:** your own target, always visible. *"Your side needs 5"* (defenders know their target even before they know their fellow defender).
- **Glossary:** dotted underlines on terms like *called card*, *trumps broken* and *wash*.

---

## 9. Bots

- **Bidding:** use the bid-hint estimate and stop at its level. *Canny* bots add ±0.5 noise so they aren't predictable, and will try a second 5+ card suit.
- **Calling:** the highest missing trump. In NT, the highest missing ace.
- **Play (Gentle):**
  - Follow with the lowest card that wins if a teammate isn't already winning; otherwise play the lowest card.
  - Lead from the longest non-trump suit.
  - Trump when void if the trick is worth winning.
- **Play (Canny):** adds inference.
  - Before the reveal, treat a player as a likely partner if they've led or protected the trump suit.
  - Draw trumps as the bidding side.
  - Count tricks against the target and stop fighting for lost tricks.
- Bots respond in **600–1400ms**, randomised, so the table rhythm feels human.
- Bots wear the bobble hat (`DESIGN.md` §7.3) and never pretend to be human.

---

## 10. Out of scope for v1 / KIV

- **Big 2** as a second game in the same room. KIV idea: offer it when a deal would wash, or as a room mode. The engine/transport split in §6.1 should keep a second game possible.
- Contract (rubber/duplicate) bridge.
- Accounts, stats, friends lists, chat beyond emotes.
- Multiple tables per room, tournaments.
- Spectator-only rooms and replays.

---

## 11. Acceptance (rules and flow)

- [ ] A full 8-board session with 2 humans + 2 bots runs from landing to crowned winner with no dead ends
- [ ] No client ever receives another player's hand or the partner's identity early. Verify with a network-log test
- [ ] Wash, all-pass redeal, early board end, partner reveal at board end, claims accepted and rejected, and every house rule are each covered by an engine test
- [ ] A player who closes their tab mid-board is replaced by a bot within 30s and can rejoin into their own seat
- [ ] Between boards, a non-tapping player never blocks the table for more than 15s after the first tap
- [ ] The winner is announced with name, crown and final standings. Ties are handled
