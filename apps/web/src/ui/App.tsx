import { useStore } from '../lib/store';
import { JoinScreen, Landing, ProfileModal, Waking } from './Landing';
import { AuctionSlip, BottomLeft, Nameplates, Prompt, TopLeft, TopRight, YouChip } from './Hud';
import {
  Actions, BiddingBox, CallPicker, ClaimRespond, Confetti, Crowning, FaceUpSheet, Letterbox, LobbyBottom, LobbyPanel, Notes, ResultCard, Review, Scorepad, WashPrompt,
} from './Panels';

function TableHud() {
  return (
    <>
      <Nameplates />
      <TopLeft />
      <TopRight />
      <AuctionSlip />
      <YouChip />
      <BottomLeft />
      <Prompt />
      <LobbyPanel />
      <LobbyBottom />
      <BiddingBox />
      <CallPicker />
      <WashPrompt />
      <ClaimRespond />
      <FaceUpSheet />
      <Actions />
      <ResultCard />
      <Crowning />
    </>
  );
}

export function App() {
  const screen = useStore(s => s.screen);
  return (
    <>
      <div id="hud">
        {screen !== 'table' && <Landing />}
        {screen === 'join' && <JoinScreen />}
        <Waking />
        {screen === 'table' && <TableHud />}
        <Notes />
      </div>
      <Letterbox />
      <ProfileModal />
      <Scorepad />
      <Review />
      <Confetti />
    </>
  );
}
