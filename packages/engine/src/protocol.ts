/** Wire protocol shared by server, client and practice mode. GAME_SPEC.md §6.3. */
import type { Bid, Card, Seat } from './cards';
import type { AuctionEntry, BoardResult, Contract, GameEvent, Phase, Play, Settings } from './rules';

export type Animal = 'badger' | 'fox' | 'hedgehog' | 'owl' | 'rabbit' | 'tortoise' | 'mole' | 'otter';
export const ANIMALS: Animal[] = ['badger', 'fox', 'hedgehog', 'owl', 'rabbit', 'tortoise', 'mole', 'otter'];
/** Signature colours (DESIGN.md §4 palette). Used for cushions, nameplates, scorepad columns. */
export const ANIMAL_COLOR: Record<Animal, string> = {
  badger: '#C8553D', fox: '#8AA899', hedgehog: '#E0A458', owl: '#4F7F86',
  rabbit: '#B5533C', tortoise: '#5F7F52', mole: '#6B5A52', otter: '#8FA3C8',
};

export type EmoteId = 'wellPlayed' | 'oops' | 'thinking' | 'whosGotIt' | 'thanksPartner' | 'sorryPartner';
export const EMOTES: Record<EmoteId, string> = {
  wellPlayed: 'Well played!', oops: 'Oops!', thinking: 'Thinking…', whosGotIt: 'Who’s got it?',
  thanksPartner: 'Thanks partner', sorryPartner: 'Sorry partner',
};
export const PARTNER_EMOTES: EmoteId[] = ['thanksPartner', 'sorryPartner'];

export interface Profile { playerId: string; secret: string; name: string; animal: Animal }

export type ClientMsg =
  | ({ type: 'hello'; room: string } & Profile)
  | ({ type: 'host'; settings?: Partial<Settings> } & Profile)
  | { type: 'profile'; name: string; animal: Animal }
  | { type: 'sit'; seat: Seat }
  | { type: 'stand' }
  | { type: 'addBot'; seat: Seat }
  | { type: 'removeSeat'; seat: Seat }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'ready'; ready: boolean }
  | { type: 'deal' }
  | { type: 'wash'; wash: boolean }
  | { type: 'bid'; bid: Bid | null }
  | { type: 'call'; card: Card }
  | { type: 'play'; card: Card }
  | { type: 'claim' }
  | { type: 'claimRespond'; accept: boolean }
  | { type: 'callIt' }
  | { type: 'emote'; id: EmoteId }
  | { type: 'playAgain' }
  | { type: 'leave' };

/** Events the client animates. Game events minus anything secret, plus room events. */
export type ClientEvent =
  | Exclude<GameEvent, { t: 'washOffered' }>
  | { t: 'sync' }
  | { t: 'room' }
  | { t: 'emote'; seat: Seat | null; playerId: string; id: EmoteId }
  | { t: 'between' }
  | { t: 'sessionEnd' }
  | { t: 'sessionStart' };

export type ServerMsg =
  | { type: 'snap'; seq: number; ev: ClientEvent; snap: Snapshot }
  | { type: 'error'; code: string; message: string }
  | { type: 'closed'; reason: string };

export type RoomPhase = 'lobby' | 'playing' | 'between' | 'ended';

export interface SeatInfo {
  kind: 'empty' | 'human' | 'bot';
  id: string | null;
  name: string | null;
  animal: Animal | null;
  color: string | null;
  connected: boolean;
  autoplay: boolean;            // a bot is playing this human's seat (disconnected)
  standInFor: string | null;    // bot keeping the seat warm for this player id
  standInName: string | null;
  ready: boolean;               // teacup lifted
}

export interface PlayerInfo {
  id: string; name: string; animal: Animal; connected: boolean; seat: Seat | null; host: boolean; benchedFrom: Seat | null;
}

export interface Participant { id: string; name: string; animal: Animal; bot: boolean; points: number; bids: number; made: number }
export interface BoardRecord {
  board: number; contract: Contract; bidderId: string; partnerId: string; solo: boolean; made: boolean;
  bidSideTricks: number; points: Record<string, number>; seatIds: string[];
}

export interface PublicBoard {
  number: number;
  dealer: Seat;
  phase: Phase;
  washing: boolean;
  turn: Seat | null;
  auction: AuctionEntry[];
  contract: Contract | null;
  called: Card | null;
  revealed: boolean;
  partner: Seat | null;         // only once revealed
  solo: boolean;                // only once revealed
  trumpsBroken: boolean;
  trick: Play[];
  lastTrick: Play[] | null;
  lastTrickWinner: Seat | null;
  leader: Seat;
  tricksWon: number[];
  sideTricks: { bid: number; def: number } | null; // only once revealed
  targets: { bid: number; def: number } | null;
  handCounts: number[];
  exposed: (Card[] | null)[];   // face-up hands (rejected claim, board end)
  claim: { seat: Seat; awaiting: Seat[] } | null;
  result: BoardResult | null;
  original: Card[][] | null;    // all hands as dealt, only when the board is over
  history: { plays: Play[]; winner: Seat }[] | null; // only when over
}

export interface PrivateView {
  hand: Card[];
  role: 'bidder' | 'partner' | 'defender' | null;
  washOffer: { points: number } | null;
  legalBids: Bid[] | null;      // non-null when it's your turn to bid
  canCall: boolean;
  legalPlays: Card[];
  canClaim: boolean;
  claimRespond: boolean;
  canCallIt: boolean;
  turnEndsIn: number | null;    // ms, when a turn timer is running for you
}

export interface Snapshot {
  code: string;
  practice: boolean;
  you: string;
  host: string;
  mySeat: Seat | null;
  phase: RoomPhase;
  seats: SeatInfo[];
  players: PlayerInfo[];
  settings: Settings;
  boardNo: number;              // boards completed
  light: number;                // 0..3 session clock step for the current/next board
  participants: Participant[];
  history: BoardRecord[];
  countdown: number | null;     // ms left on the between-board countdown
  board: PublicBoard | null;
  me: PrivateView | null;
  winners: string[] | null;     // participant ids when the session is over
}

export function lightFor(boardIndex0: number, total: number) {
  return Math.min(3, Math.floor((boardIndex0 * 4) / total));
}
