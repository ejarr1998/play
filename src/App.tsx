import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import PlayerApp from './player/PlayerApp';

// Phones load only the player bundle; the TV and review page load their own.
const HostApp = lazy(() => import('./host/HostApp'));
const ReviewApp = lazy(() => import('./review/ReviewApp'));
const RemoteApp = lazy(() => import('./remote/RemoteApp'));
// Fish Bowl is a separate game in its own folder.
const FishBowl = lazy(() => import('./fishbowl/PhoneApp'));
const FishBowlTv = lazy(() => import('./fishbowl/TvApp'));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/host" element={<HostApp key="host" />} />
          <Route path="/practice" element={<HostApp key="practice" practice />} />
          <Route path="/climb" element={<HostApp key="climb" playtest />} />
          <Route path="/review" element={<ReviewApp />} />
          <Route path="/remote" element={<RemoteApp />} />
          <Route path="/fishbowl" element={<FishBowl />} />
          <Route path="/fishbowl/tv" element={<FishBowlTv />} />
          <Route path="*" element={<PlayerApp />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
