import { useEffect } from 'react';
import { Toasts } from './components/Toasts';
import { EndSessionDialog } from './dialogs/EndSessionDialog';
import { HelpDialog } from './dialogs/HelpDialog';
import { LyricsDialog } from './dialogs/LyricsDialog';
import { PhotosDialog } from './dialogs/PhotosDialog';
import { QueueDialog } from './dialogs/QueueDialog';
import { SessionDialog } from './dialogs/SessionDialog';
import { SettingsDialog } from './dialogs/SettingsDialog';
import { BreakScreen } from './screens/BreakScreen';
import { HomeScreen } from './screens/HomeScreen';
import { KaraokeScreen } from './screens/KaraokeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { SummaryScreen } from './screens/SummaryScreen';
import { initApp, logout, useApp } from './store/app';

function Dialogs() {
  const dialog = useApp((s) => s.dialog);
  if (!dialog) return null;
  switch (dialog.type) {
    case 'session':
      return dialog.purpose === 'new'
        ? <SessionDialog purpose="new" source={dialog.source} fromQueue={dialog.fromQueue} />
        : <SessionDialog purpose="edit" />;
    case 'settings': return <SettingsDialog welcome={dialog.welcome} />;
    case 'queue': return <QueueDialog />;
    case 'help': return <HelpDialog />;
    case 'lyrics': return <LyricsDialog />;
    case 'photos': return <PhotosDialog />;
    case 'endSession': return <EndSessionDialog />;
  }
}

function PlayerErrorBanner() {
  const error = useApp((s) => s.playerError);
  if (!error) return null;
  return (
    <div className="banner">
      <span>{error}</span>
      {error.includes('log in') && <button className="button button--small" onClick={logout}>Log in again</button>}
    </div>
  );
}

export function App() {
  const screen = useApp((s) => s.screen);
  const busy = useApp((s) => s.busy);

  const theme = useApp((s) => s.settings.theme);

  useEffect(() => { void initApp(); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  return (
    <>
      {screen === 'loading' && <main className="screen theme-bg center-content"><div className="spinner" /></main>}
      {screen === 'login' && <LoginScreen />}
      {screen === 'home' && <HomeScreen />}
      {screen === 'break' && <BreakScreen />}
      {screen === 'karaoke' && <KaraokeScreen />}
      {screen === 'summary' && <SummaryScreen />}
      {screen !== 'login' && <PlayerErrorBanner />}
      <Dialogs />
      {busy && <div className="busy"><div className="spinner" /><span>{busy}</span></div>}
      <Toasts />
    </>
  );
}
