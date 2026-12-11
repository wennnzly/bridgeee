# DESIGN.md: bridgeee

> The visual and experiential source of truth for bridgeee, an online multiplayer **Singapore (floating) bridge** game.
> Game rules, bidding logic, scoring and networking belong in `GAME_SPEC.md`. This doc covers **how it looks, moves, sounds and feels**.

**How to use this doc (for whoever builds it, human or AI):**
1. Treat every hex code, font, duration and spring value here as a requirement, not a suggestion.
2. When something isn't specified, choose what best fits the **Pillars** (§1). Do not fall back to framework defaults.
3. Check the **Anti-goals** (§2) before shipping any screen.
4. The **Acceptance checklist** (§16) defines "done" for visual quality.

---

## 1. Vision & pillars

**One-liner:** *A late-afternoon bridge game in a friend's cozy living room, painted like a storybook, that you can join from anywhere with a room code.*

| Pillar | Means | Does NOT mean |
|---|---|---|
| **Cozy** | Warm light, soft shapes, tactile paper and wood, a cat asleep on the windowsill | Cutesy overload, pastel candy, clutter that hurts readability |
| **Illustrated** | Painterly toon-shaded 3D, hand-made feel, every surface looks painted | Photorealism, glossy PBR, default grey Three.js materials |
| **Calm play, cinematic moments** | Gameplay is quiet and readable; a few key beats get a big moment (deal, contract + called card, partner reveal, crowning the winner) | Constant animation, screenshake on every card, waiting through animations |
| **Bridge-literate** | Respects how Singapore bridge is really played at a table (bidding-box cards, calling a card, the secret-partner tension, trick piles, a handwritten scorepad) | Simplifying it into a generic trick-taking game |
| **Social** | You can always see who's at the table, whose turn it is and how they're reacting | Anonymous seats, chat-heavy UI |

**Emotional target:** the player should smile when the scene first loads, *before* touching anything.

---

## 2. Anti-goals (banned)

These are the boilerplate AI-app tells. None of them may appear:

- Purple/blue gradients, neon accents, glassmorphism, frosted blur panels
- Generic component-library look (shadcn/MUI default cards, pill buttons, grey borders)
- Emoji used as icons or UI. All icons are custom (simple SVG, ink-line style §5.4)
- System or default fonts (Inter, Roboto, Arial, `sans-serif` fallback visible)
- Pure `#000000` or `#FFFFFF` anywhere. Use `ink` and `paper` tokens
- Grey, neutral shadows. Shadows are always warm-tinted
- Default Three.js look: `MeshStandardMaterial` grey, harsh directional shadows, chrome HDRI reflections
- Floating "card UI" panels with no physical metaphor. UI is paper, card stock, wood or brass (§8)
- Animations that block input for more than 1.2s during normal play (cinematics are skippable, §10.4)

---

## 3. Art direction

### 3.1 Rendering style: painterly toon
- **Shading:** toon/cel shading with **3-step soft gradient ramps** (not hard 2-tone). Shadow tones shift **warm to cool** (shadow hue moves toward `sky-dusk`, never toward grey).
- **Outlines:** thin, slightly warm-dark ink lines (`ink` at 70% opacity) on silhouettes only, not interior edges. Use an inverted hull for characters and props, or a post-process edge pass on the high quality tier.
- **Texture:** surfaces carry subtle **brush-stroke / paper-grain texture** (procedural noise or low-res painted textures). Nothing is perfectly flat-colored and nothing is noisy.
- **Painterly post-process (high tier only):** light Kuwahara filter (radius 2–3) for the oil-paint smear, plus a subtle paper grain overlay over everything (2–4% opacity).
- **Shapes:** rounded, slightly chunky, gently imperfect. Bevel every edge, and let lamp shades and teacups be a touch oversized and squat.

### 3.2 Setting: the living room
A small, lived-in living room seen from the table:

- **Center:** a square **card table** with a walnut rail and a **sage-green felt** top. This is the stage.
- **Behind North (in camera view):** a big multi-pane **window** with a deep sill, curtains, potted plants and **a sleeping cat** (it occasionally stretches, ear-flicks or moves position between boards).
- **Left side:** a bookshelf with uneven books, a record player, and a standing lamp with a mustard shade.
- **Right side:** an armchair with a knitted throw, a side table with a teapot and cups, and a fern.
- **Floor:** honey wood planks with a terracotta patterned rug under the table.
- **Small table props:** a bidding box at each seat, a scorepad and pencil near the scorer, a teacup by each seat (steam wisps), a small bowl of biscuits.

Everything outside the table is **atmosphere**: lower detail, slightly softer, and never competing with cards for attention.

### 3.3 Light & time of day: the session clock
Light moves through four steps over the session: **two boards per step** in the default 8-board session (the mapping is in `GAME_SPEC.md` §3.2). This is the session's visual heartbeat:

| Step | Window light | Key color | Lamp | Mood |
|---|---|---|---|---|
| 1. Afternoon | Bright warm sun, long shadows across the table | `#FFD39A` | off | Fresh, inviting |
| 2. Golden hour | Low orange sun, dust motes in beams | `#FFAE6B` | off | Peak cozy |
| 3. Dusk | Lavender sky, sun gone | `#C9A3C8` fill | **switches on** (brief cinematic, §10.4) | Warm interior glow |
| 4. Evening / night | Indigo window, stars, moonlight rim | `#7D8FC4` rim | on, primary key | Intimate, lamplit |

Once night arrives, the light stays at night. A new session or room restart starts at afternoon. Light transitions happen **during the deal** over about 3s, never mid-play.

---

## 4. Color tokens

### 4.1 Scene
| Token | Hex | Use |
|---|---|---|
| `wall-cream` | `#EADBC0` | Walls |
| `wall-shadow` | `#B89F86` | Wall shadow tone |
| `floor-honey` | `#B07A4A` | Floorboards |
| `wood-walnut` | `#7A4B2E` | Table rail, shelves |
| `felt-sage` | `#6F8F68` | Table felt (cards must read clearly on this) |
| `felt-sage-deep` | `#4F6B4B` | Felt shadow / worn areas |
| `rug-terracotta` | `#B5533C` | Rug, cushions |
| `lamp-mustard` | `#E0A458` | Lamp shade, brass-ish accents |
| `leaf-green` | `#5F7F52` | Plants |
| `sky-dusk` | `#8FA3C8` | Cool shadow tint, dusk sky |
| `night-indigo` | `#2F3552` | Night window, deepest shadow tint |

### 4.2 UI
| Token | Hex | Use |
|---|---|---|
| `paper` | `#FBF5E6` | Panel backgrounds, cards in UI |
| `paper-shade` | `#F1E6CC` | Secondary surfaces, pressed states |
| `ink` | `#3B2F2F` | Primary text, outlines |
| `ink-soft` | `#6B5A52` | Secondary text |
| `mustard` | `#E0A458` | Primary action, "your turn" glow |
| `sage` | `#8AA899` | Positive / confirm |
| `terracotta` | `#C8553D` | Destructive, alerts |
| `team-us` | `#4F7F86` | Your side, shown only once you know it (always relative to the viewer) |
| `team-them` | `#C8553D` | The other side, shown only once known |
| `called` | `#E0A458` | Glow on the called card and the partner-reveal yarn thread |
| `shadow-warm` | `rgba(59, 47, 47, 0.18)` | All UI shadows |

### 4.3 Cards
| Token | Hex | Use |
|---|---|---|
| `card-face` | `#FAF3E0` | Face stock (with paper grain) |
| `suit-red` | `#C2412D` | ♥ ♦ |
| `suit-black` | `#2E2A33` | ♠ ♣ |
| `card-edge` | `#E6D9BC` | Visible card thickness / edge |

**Contrast rule:** text on `paper` uses `ink` (≥ 7:1). Never put body text on `felt-sage`. Use a paper label instead.

---

## 5. Typography & iconography

### 5.1 Fonts (Google Fonts, OFL)
| Role | Font | Settings |
|---|---|---|
| Display (titles, contract reveal, results) | **Fraunces** | `opsz` 72–144, `SOFT` 100, `WONK` 1, weight 600–800 |
| UI / body | **Figtree** | weight 400 / 600 / 700, `font-variant-numeric: tabular-nums` for scores |
| Handwritten (scorepad, auction notes, emote bubbles) | **Caveat** | weight 500–700 |
| Card indices | **Figtree** | weight 800, one size for every rank. Fraunces' flat-topped 3 is near-identical to its 5 at hand size (seen in UAT), so ranks (A, K, Q, J, 2–10) and bid levels everywhere (corner indices, bid cards, bidding box, auction, contract) use Figtree 800. `10` is condensed horizontally to the width of the widest single rank rather than drawn smaller, so it keeps the same height and weight |

### 5.2 Scale (px)
`12 · 14 · 16 · 20 · 24 · 32 · 48 · 64 · 96` (96 is only for cinematic title cards like the contract reveal)

### 5.3 Spacing & shape
- Spacing base **4px**: `4 8 12 16 24 32 48 64`
- Radius: `6` (chips, bid cards), `12` (panels), `20` (modals). Panels may have a **slightly irregular, hand-cut edge** (SVG mask) for a paper feel
- Shadows: two layers, warm: `0 1px 2px shadow-warm, 0 6px 16px shadow-warm`

### 5.4 Icons
Custom inline SVG, **1.75px ink-line strokes with rounded caps**, slightly imperfect (as if drawn with a fine pen). Needed: settings, sound on/off, chat, emote, hint, claim (small flag), leave, copy room code, crown (host and winner), zzz (away), info, magnifier (detective note).

---

## 6. Cards

### 6.1 Physical spec
- Ratio **2.5 : 3.5** (poker size), rounded corners 6% of width, visible **edge thickness** (~1% of width) in `card-edge`
- Generated in code as **SVG, rasterized to canvas textures** (front and back) at 2× the max on-screen size, with mipmaps. No external card assets needed
- Faint paper grain on the face, and a very soft inner vignette at the edges

### 6.2 Face design
- **Corner indices:** big and bold (Figtree 800, see §5.1). Rank sits above the suit symbol in both top-left and bottom-right. **Indices are the #1 legibility priority**: on the smallest supported screen (360×640), a fanned hand card's index must render at **≥ 14 CSS px**
- **Pip cards:** classic pip layouts with suit symbols drawn as **slightly hand-inked shapes** (subtle wobble, not vector-perfect)
- **Court cards (J/Q/K):** original illustrated **cozy-animal court figures** in the house style (a regal badger king, a fox queen, a hedgehog knave, etc.). Use a simple flat-painted look with 2–3 tones per suit. Each suit's court shares a color motif
- **Aces:** a large central suit symbol, with the A♠ getting an ornamental botanical wreath

### 6.3 Back design
Default: `felt-sage-deep` field with a cream **botanical lattice** (leaves and vines) and a small sleeping-cat medallion in the center, plus a cream border. The design is symmetric so it reads the same upside down.

### 6.4 Bid cards (bidding-box cards)
Narrow cards (ratio 1 : 2.2) like a real bridge bidding box, with level + strain (`1♣` … `7NT`). There is only one special card: **Pass**, in `sage`. Singapore bridge has no double or redouble.

---

## 7. The 3D scene

### 7.1 Camera
- **Default play camera:** seated just behind and above **the viewer's seat** (always rendered as South, so the viewer is at the bottom). The window and the North player sit at the top of the frame
  - **Validated in the PoC (`poc/index.html`)** with table top y = 0.74 and table half-width about 0.55:
    - Landscape: camera (0, 1.56, 1.32), looking at (0, 0.78, −0.28), FOV 46. That's a pitch of about **26°**. Steeper pitches lost the room and made it feel like a web board
    - Portrait: camera (0, 2.0, 1.02), looking at (0, 0.68, −0.04), FOV 60
    - Deal overhead: (0, 2.15, 0.78) in landscape, (0, 2.6, 0.55) in portrait
- **Idle parallax:** the camera sways up to ±1.5° toward the pointer (desktop) or the device tilt (mobile, if permitted). It is never freely orbitable during play
- **Cinematic cameras:** defined per moment in §10.4. They always return to the default with `spring.camera`

### 7.2 Table layout (world space, viewer at South)
- **Own hand:** a camera-attached fan in the foreground (like holding the cards), arced and overlapping, sorted by suit (alternating colors: ♠ ♥ ♣ ♦) and by rank high to low
- **Other hands:** face-down fans held by each character at their seat (only backs and edges visible)
- **No dummy.** All four hands stay held until the end of the board (or a claim), when the remaining cards fan face-up in front of each player
- **Table card scale:** cards on the felt render at **1.4× real size** (PoC lesson). Hand cards use the true size
- **Called card:** a small ghost copy of the called card stands on a little brass easel at the bidder's corner of the table until the reveal
- **Played cards (current trick):** each card lands face-up just in front of the player who played it, slightly rotated (±4° random) for a hand-placed feel
- **Trick piles:** after a trick completes, cards gather into a face-down stack in front of **the player who won it** (not by side, because sides are secret). Piles overlap like real trick piles so counts are readable at a glance. After the partner reveal, the two piles on each side are tinted with a faint `team-us` / `team-them` edge
- **Bid cards during the auction:** each player's bids appear as bid cards laid in an overlapping row on the felt in front of them, and are cleared with a sweep once the auction ends

### 7.3 Characters (avatars)
- **Default approach: "paper puppets."** Each avatar is a set of layered, painted 2D planes (body, head, ears, eyes, arms) in the 3D scene, animated procedurally (bob, tilt, blink via texture swap, arm motions). This fits the illustrated style and is fully buildable in code (SVG art to textures) with no rigged models
- **Cast (original, pick on join):** Badger, Fox, Hedgehog, Owl, Rabbit, Tortoise, Mole, Otter. Each gets one accessory (scarf, spectacles, cardigan, flat cap…) and a signature color pulled from the palette
- **States & animations:**

| State | Animation |
|---|---|
| Idle | Slow breathing bob, a blink every 3–6s, eyes follow whoever's turn it is |
| Thinking (their turn) | Head tilt, paw to chin, a small "…" thought bubble after 4s |
| Plays a card | Arm reaches forward, the card flies from their fan to the felt |
| Wins a trick | Small satisfied nod |
| Is the secret partner | **Nothing visible.** Must look identical to defenders until the reveal |
| Partner revealed | Bidder and partner turn and nod to each other |
| Side wins the board | Gentle cheer, paws up |
| Side loses the board | Slump, ears droop |
| Session winner | Stands, a crown drops onto their head (§10.4) |
| Away / disconnected | **Dozes off**: head nods down, "z z z" bubble. Seat light dims |
| Bot (filling a seat) | Wears a tiny **knitted bobble hat** so bots are always identifiable |

### 7.4 Ambient life (low cost, high charm)
- The cat shifts position between boards and occasionally ear-flicks or tail-sways
- Steam curls from the teacups
- Dust motes drift in sunbeams (afternoon and golden hour only)
- Curtains sway faintly
- The record player turntable spins when music is on

### 7.5 Rendering tech (design-relevant decisions)
- **Plain Three.js (r170) driven by an imperative "director"**, with a React DOM HUD layered on top (§8). *Changed from react-three-fiber during the build:* the cinematics are timelines (await this flight, then that camera move), the PoC proved the imperative approach, and R3F would have added a translation layer without improving the look
- **Materials:** custom toon material (`MeshToonMaterial` with a custom 3-step gradient map, or a small custom shader with a warm-to-cool shadow ramp). No `MeshStandardMaterial` on visible hero objects
- **Environment props:** CC0 low-poly furniture (see §14), restyled with the toon material and palette colors. Never shipped with their original textures
- **Post-processing stack:** Neutral tone mapping with per-time-of-day exposure, additive glow sprites on the lamp and turn pool, and CSS vignette + paper-grain overlays. *Not built yet:* bloom, Kuwahara and depth of field for the high tier

### 7.6 Performance & quality tiers
| Tier | Target | Features |
|---|---|---|
| High (desktop GPU) | 60 fps | Soft shadows, edge outlines, Kuwahara, cinematic depth of field, motes |
| Medium (default mobile) | 60 fps, floor 45 | Baked/blob shadows, inverted-hull outlines, no Kuwahara, no depth of field |
| Low (old phones) | 30 fps | Simplified room, no post except vignette, static ambient life |

- Auto-detect the tier on load, with a manual override in Settings
- Device pixel ratio capped at **2** on desktop and **1.5** on mobile
- Initial load **< 8 MB** before the title scene is interactive. The rest of the room streams in progressively

---

## 8. UI (HUD) layer

UI is **DOM over canvas** for crisp text and accessibility. Every UI element is a **physical object** in the cozy world: paper, card stock, wood or brass.

| Element | Physical metaphor | Placement (desktop) |
|---|---|---|
| Contract badge | Small **brass plaque**: contract, bidder's name, the **called card** as a mini card, and a small crossed-trumps mark once **trumps are broken** | Top-left |
| Trick count | Paper tag. **Before the reveal:** your own goal (`Your side needs 5`) plus a count on every nameplate. **After the reveal:** side tallies in Caveat, `Bidding side ‖‖‖‖ 5/9 · Defenders ‖‖‖ 3/5` | Top-left, under the plaque |
| Your role | A small Caveat line on the plaque: *bidding*, *secret partner* (only you see it), or *defending* | Top-left |
| Auction history | Ruled **paper slip** with one column per player (names, not compass points), bids handwritten | Top-right, collapsible |
| Bidding panel (your turn) | **Wooden bidding box** that slides up, with a 7×5 grid of bid cards plus Pass. Illegal bids are greyed and slightly tucked down | Bottom center, above your hand |
| Call picker (bidder only) | A paper card with 4 suit tabs and 13 rank tiles. Your own cards are crossed out. The hint pencil-circles the suggestion | Center |
| Scorepad | A handwritten score sheet with **one column per player** (animal doodle at the top), one row per board, running totals, and a small crown doodle on the current leader | Opens as a modal; peeks out of the bottom-right corner |
| Wash prompt | A private paper note with **Wash** / **Keep** and a pencil-drawn countdown | Center, only for that player |
| Room code | A **luggage tag** hanging from the top-right with the code in large type and a copy button | Top-right |
| Chat & emotes | Paper speech bubbles above the avatar's head. Chat input is a small notecard | Bottom-right |
| Turn indicator | A **warm mustard pool of light** on the active seat in 3D, plus the active avatar's nameplate glows | In-scene |
| Last trick | Small fan of 4 cards on a paper slip, shown by hover/tap on the quitted-trick pile | Contextual |
| Settings / menu | Ink-line icon button that opens a notebook-style panel | Top-right corner |

**Your-turn clarity:** when it's your turn, three things happen together: your nameplate glows `mustard`, a soft chime plays, and (when playing) legal cards in your hand lift 6px while illegal cards dim to 70%.

---

## 9. Screens & flows

### 9.1 Title / landing
- The living room at **golden hour**, with the camera slowly drifting along a dolly path around the table (an 8s loop)
- The logo **"bridgeee"** in Fraunces (WONK on, SOFT 100) is painted onto a hanging wooden sign, with a subtle sway
- Two big paper-card buttons: **Host a table** and **Join with code**, plus an optional "Practice with bots"
- A name field and avatar picker appear inline (first visit only, remembered after)

### 9.2 Host / join
- **Host:** creates a room and the camera glides down to the table (cinematic, about 1.5s). The room code is shown large on the luggage tag, with a "copy invite link" button
- **Join:** a 4–6 character code entered into **letter tiles** (like a word-game rack). Deep links (`/r/ABCD`) skip this step
- **Error states** (room full, not found) appear as a handwritten note pinned to the screen, never a red toast

### 9.3 Lobby (at the table)
- Four empty **chairs** around the table. Click or tap a chair to sit, and your avatar walks or hops in
- The host sees per-seat controls: **Add bot**, **Kick**, **Swap seats**
- Chair cushions take each player's signature colour. There are no fixed partnerships in Singapore bridge
- The **Ready** check is a teacup each player lifts. When all four are lifted, a "Deal" button appears for the host (or an auto-start countdown)
- Room settings (host): session length, wash mode, turn timer, learning aids, bot skill, house rules (see `GAME_SPEC.md` §7)

### 9.4 Game loop
`Deal (cinematic)` → `Wash check` → `Auction` → `Call partner` → `Contract reveal (cinematic)` → `Opening lead` → tricks → `Partner reveal (cinematic, whenever the called card falls)` → a side reaches its target → `Remaining hands fan face-up` → `Board result` → `Scorepad update` → teacups → next board (light advances). The full step-by-step happy path is in `GAME_SPEC.md` §4

### 9.5 Hand result
- A paper card slides in with the contract, who partnered whom, the result and each player's points in Caveat, using the exact wording in `GAME_SPEC.md` §3
- Buttons: **Review hand** (all four hands laid out face-up on the table, with the auction beside them) and **Next board**

### 9.6 Session end
- The scorepad fills the screen and totals are underlined twice, then the **crowning** cinematic (§10.4) declares the winner. The winner must be unmistakable
- Options: **Play again** (same table) and **Leave**

---

## 10. Motion

### 10.1 Tokens
| Token | Value | Use |
|---|---|---|
| `dur-micro` | 120ms | Hover, press |
| `dur-short` | 220ms | UI panel in/out, card lift |
| `dur-medium` | 400ms | Card flight, bid placement |
| `dur-long` | 800ms | Trick sweep, light changes (per step) |
| `dur-cinematic` | 1.6–3.0s | Cinematic moments only |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default UI ease |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Camera moves (non-spring) |
| `spring.snappy` | stiffness 400, damping 30 | Buttons, card lift |
| `spring.gentle` | stiffness 170, damping 26 | Panels, bidding box |
| `spring.card` | stiffness 220, damping 24, mass 0.9 | Card flights |
| `spring.camera` | stiffness 60, damping 20 | Camera returns |

### 10.2 Card motion rules
- Cards travel on **arcs** (a lifted midpoint about 15% of the distance), never in straight lines
- Cards **flip** around their long axis mid-flight when revealed, with a slight overshoot rotation on landing (±3°, settling with `spring.card`)
- Landing on felt shows a tiny **dust puff** (2–3 soft particles) plus a soft thud sound
- Hovering a card in your hand lifts it 12px, tilts it 4° toward the pointer, and spreads its neighbors 8px apart
- **Mobile:** tap lifts a card, then a second tap (or swipe up) plays it. A drag-to-felt gesture also works

### 10.3 Everyday moments (fast, under 1.2s)
| Moment | Choreography |
|---|---|
| Bid made | Bid card slides from the bidder's box to the felt in front of them (`dur-medium`), with a soft card-stock tap sound |
| Card played | The character's arm reaches out and the card arcs to the felt with a flip (`spring.card`) |
| Trick complete | 600ms pause for reading → cards slide together → the stack glides to the winner's side (`dur-long`) → the winner's nod |
| Turn passes | The pool of light glides to the next seat (`dur-medium`) |

### 10.4 Cinematic moments (always skippable by tap/click or a setting)
| Moment | Beat sheet |
|---|---|
| **Deal** (~2.5s) | Camera rises to a top-down view → the dealer's avatar shuffles (riffle animation with sound) → cards dealt clockwise in a fast rhythmic stream, one at a time, each to its seat → camera settles back → your hand fans open card by card (an 18ms stagger) |
| **Wash** (~1.5s) | The washing player's animal slaps its hand face-up with a comic sigh → all hands flip face-up for 2s → cards sweep to the next dealer → quick riffle → the normal deal cinematic follows |
| **Contract reveal** (~2.4s) | Bid cards sweep off the felt → screen-space letterbox bars ease in (8% height) → camera pushes in toward the bidder → contract text (`3♥`) appears in Fraunces 96 with an ink-stroke draw-on effect → "Juniper · looking for the A♥" fades in beneath, with a large ghost of the called card spinning slowly → role line for the viewer → letterbox out, camera returns. **The secret partner sees their real card glow in their hand. Nothing on screen differs for anyone else** |
| **Partner reveal** (~1.8s) | The called card lands and glows `called` → a quick camera push between the bidder and the partner → a mustard yarn thread draws between their chairs → their cushions shift to the same colour → the two nod at each other → warm piano chord. Defenders' nameplates take `team-them` / `team-us` relative to the viewer |
| **Board decided** (~1.2s) | A side reaches its target → every remaining hand fans face-up with a soft "fwip" per seat → the result card slides in |
| **Lamp on** (dusk, ~1.5s) | A click sound, the lamp bulb flickers twice, then warm light floods the room (bloom ramps up) and the cat lifts its head briefly |
| **Big contract made** (level 6–7, ~3s) | The winning trick's cards burst upward and float down like leaves → camera does a slow quarter-orbit → all characters react (winners cheer, others applaud politely) → paper confetti in palette colors → a gentle brass flourish sting |
| **Contract set by 3+** | Characters do a small comedic reaction, and the bidder's teacup rattles |
| **Crowning** (session end, ~3.5s) | Scorepad slides away → camera pushes in on the winner → they stand on their chair → a small paper crown drops onto their head with a bounce → title card "Hazel wins!" (Fraunces 96, ink draw-on) → standings 2–4 in Caveat beneath → everyone else applauds → confetti and flourish. For shared wins, crown each winner in turn |

### 10.5 Reduced motion
Honor `prefers-reduced-motion`: cinematics become crossfades, cards fade-and-scale instead of arcing, and camera parallax is disabled.

---

## 11. Sound

**Palette:** warm, organic, soft. Real paper, wood and ceramics. No synthetic UI beeps.

| Event | Sound |
|---|---|
| Shuffle | Riffle + bridge (the card-shuffle kind) |
| Deal (per card) | Soft card slide, pitch varied ±5% |
| Card lands | Soft card-on-felt thud |
| Bid card placed | Light card-stock tap |
| Trick swept | Paper swish |
| Your turn | Gentle two-note wooden chime (marimba-ish) |
| UI press | Soft paper tap |
| Teacup ready (lobby) | Ceramic clink |
| Lamp on | Old switch click |
| Contract reveal | Low warm piano chord |
| Slam made | Short brass and strings flourish |
| Avatar emote | Tiny character vocalization (a squeak, hoot or chuff per animal) |

**Ambience:** room tone with a ticking clock, occasional birdsong (afternoon) changing to crickets (night), and soft rain on some sessions.

**Music:** optional lo-fi jazz piano/acoustic loops "playing" from the record player, low in the mix, ducking under cinematic stings.

**Mixing:** separate sliders for Master, Music, Ambience and Effects. Sound starts **after the first user interaction** (browser autoplay rules), and the mute state persists.

---

## 12. Learning aids

All are toggleable per player. The host can disable them for a "serious" table.

- **Bid hint:** a lightbulb icon on the bidding box. Tapping it highlights the suggested bid card with a handwritten margin note explaining it in plain language ("6 hearts + 2 aces ≈ 5 tricks. With a partner's ~2, bid 1♥."). The estimate formula is in `GAME_SPEC.md` §8
- **Bid explainer:** tap any bid in the auction slip to see the trick target it commits to (`3♥ = 9 tricks with a partner`), shown as a pencil annotation
- **Hand counter:** an optional small tag on your hand showing estimated tricks, wash points and suit lengths
- **Play hint:** a glow on the suggested card, with a short reason on request
- **No take-backs** anywhere (see `GAME_SPEC.md` §2.7). Misclicks are prevented by tap-to-lift, tap-to-play on touch and select-then-confirm in the bidding box
- **Detective notes, call hint and "why can't I play this?"** notes: see `GAME_SPEC.md` §8 for behaviour. Visually they're pencil annotations and sticky-note tokens
- **Glossary:** bridge terms in UI text get a dotted underline, and hover/tap shows a definition card

---

## 13. Responsive layouts

| Layout | Breakpoint | Camera | HUD |
|---|---|---|---|
| **Desktop / tablet landscape** | ≥ 1024w | Default (§7.1) | As in §8 |
| **Mobile landscape** | < 1024w, landscape | Slightly closer, pitch 60° | Plaque and tally merge into one top-left chip. Auction slip collapses to a button |
| **Mobile portrait** | < 640w, portrait | The PoC portrait pose (§7.1), FOV 60 | Your hand takes the bottom 28% of the screen in a tighter fan (3.1° per card vs 4.7° in landscape). West/East nameplates become **edge tabs** pinned to the screen sides (PoC lesson: floating plates collided with the HUD). The bidding box and call picker become bottom sheets. Contract, tricks and room code share a slim top bar. Chat becomes an emote-first radial picker |

- Design and test at **360×640, 390×844, 768×1024, 1366×768 and 1920×1080**
- Touch targets **≥ 44×44 px**
- Use the safe-area insets on notched phones

---

## 14. Asset sourcing (licenses matter)

| Asset | Source | License |
|---|---|---|
| Fonts | Google Fonts (Fraunces, Figtree, Caveat) | OFL |
| Furniture / props | Kenney, Quaternius, Poly Pizza (CC0-filtered) | CC0 |
| HDRI / textures (for lighting reference only) | Poly Haven | CC0 |
| Sound effects | Kenney Audio, Freesound (CC0 filter only) | CC0 |
| Music | Commission, or CC0 / royalty-free with license recorded | Record per track |
| Cards, bid cards, avatars, icons, logo | **Generated in code (SVG)** by us | Ours |

Keep an `ASSETS.md` listing every external file, its source URL and its license.

---

## 15. Multiplayer UX details

- **Presence:** every seat always shows its avatar, name and connection state. A disconnect triggers the dozing animation, and after a host-set timeout a bot (in a bobble hat) takes over until the player returns
- **Turn timer** (optional, host setting): a small **sand-timer** next to the nameplate that only appears in the last 15s
- **Emotes:** a fixed set of friendly bubbles ("Well played!", "Oops!", "Thinking…", "Who's got it?", "Thanks partner", "Sorry partner"), with a 3s per-player cooldown. The two partner emotes unlock only after the reveal, so they can't be used to fish for the partner
- **Spectators:** players who miss the between-board countdown (`GAME_SPEC.md` §5) get up and move to the armchair or sofa as small avatars. Tapping their old chair reclaims it next board
- **Teacup ready:** between boards, a sand-timer appears beside the result card once the first player taps their teacup (15s)

---

## 16. Visual acceptance checklist

A screen is done when **all** of these are true:

- [ ] A screenshot at any moment could plausibly be a frame from an illustrated indie game, not a web app
- [ ] No item from §2 Anti-goals appears
- [ ] All colors come from §4 tokens and all type from §5 fonts
- [ ] Card indices in your hand are readable at 360×640 without zooming
- [ ] Whose turn it is is obvious within 1 second, without reading text
- [ ] Contract, bidder, called card, your own role and goal, and trick counts are visible at all times during play
- [ ] Before the reveal, nothing on screen (animation, timing, sound) differs between the secret partner and a defender, as seen by other players
- [ ] Every interaction has sound and motion feedback, and nothing blocks input for more than 1.2s except a skippable cinematic
- [ ] The medium quality tier holds 45+ fps on a mid-range phone
- [ ] Shadows are warm or cool-tinted, never grey, and no default grey material is visible
- [ ] The room changes visibly between the first and last board (the session clock works)

---

## 17. Open questions

1. ~~Scoring format~~ **Resolved:** Singapore bridge with individual scores, 8-board sessions by default (`GAME_SPEC.md` §3).
2. **Avatar tech:** paper puppets (default, buildable in code) vs. CC0 3D animal models restyled with toon shading (more 3D, more asset risk).
3. **Court card art:** fully custom cozy animals (more charm, more SVG work) vs. simplified traditional court figures.
4. ~~Room size~~ **Resolved for v1:** 4 seats + up to 8 spectators.
5. ~~Accounts~~ **Resolved for v1:** anonymous name + animal. Sign-in later.
6. **Big 2 (KIV):** a second game for the same room. Not designed yet.
