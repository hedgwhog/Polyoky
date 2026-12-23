import { useState } from 'react';
import { Logo } from '../components/Logo';
import { CONTACT_EMAIL, GUESTS } from '../guests';
import { getClientId, getRedirectUri, isClientIdFromEnv, startLogin, usesOwnApp } from '../lib/spotify/auth';
import { toast, updateSettings, useApp } from '../store/app';

const DASHBOARD = 'https://developer.spotify.com/dashboard';

function CopyField({ value }: { value: string }) {
  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => toast('Copied!'));
  };
  return (
    <span className="copy-field">
      <code>{value}</code>
      <button className="button button--small" onClick={copy}>Copy</button>
    </span>
  );
}

/** Step-by-step guide for friends who aren't on the guest list: make your own (free) Spotify app. */
function OwnAppGuide({ onBack }: { onBack: () => void }) {
  const savedId = useApp((s) => s.settings.spotifyClientId);
  const [clientId, setClientId] = useState(savedId);

  const save = async () => {
    const id = clientId.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) {
      toast("That doesn't look like a Client ID (32 letters and numbers).", 'error');
      return;
    }
    updateSettings({ spotifyClientId: id });
    try {
      await startLogin();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  return (
    <div className="guide">
      <h1 className="guide__title">Use your own Spotify app</h1>
      <p className="guide__intro">
        Takes about 5 minutes, and it's free. You only do this once; this browser remembers it.
      </p>
      <ol className="guide__steps">
        <li>
          <strong>Have Spotify Premium.</strong> Playing music in the browser only works with Premium.
        </li>
        <li>
          <strong>Open the Spotify developer dashboard</strong> and log in with your normal Spotify account. Accept the
          terms if it asks.
          <a className="button button--small guide__link" href={DASHBOARD} target="_blank" rel="noreferrer">
            Open the dashboard ↗
          </a>
        </li>
        <li>
          <strong>Press "Create app"</strong> and fill in:
          <ul>
            <li>App name: <em>Polyoky</em> (anything is fine)</li>
            <li>App description: <em>Karaoke with friends</em></li>
            <li>Redirect URI: paste this, then press <em>Add</em>: <CopyField value={getRedirectUri()} /></li>
            <li>Under "Which API/SDKs are you planning to use?", tick <em>Web API</em> and <em>Web Playback SDK</em></li>
          </ul>
          Accept the terms and press <em>Save</em>.
        </li>
        <li>
          <strong>Add yourself as a user.</strong> In your new app, open <em>User Management</em> and add your name and
          the email address of your Spotify account.
        </li>
        <li>
          <strong>Copy the Client ID.</strong> It's on your app's page (<em>Basic Information</em>): 32 letters and
          numbers.
        </li>
        <li>
          <strong>Paste it here and log in:</strong>
          <span className="guide__paste">
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Your Client ID"
              spellCheck={false}
              aria-label="Your Client ID"
            />
            <button className="button button--primary" onClick={() => void save()}>Log in</button>
          </span>
        </li>
      </ol>
      <p className="hint">
        Friends can use your app too: add them under <em>User Management</em> in your app.
      </p>
      <button className="link-button" onClick={onBack}>← Back</button>
    </div>
  );
}

export function LoginScreen() {
  const [guide, setGuide] = useState(false);
  const ownApp = usesOwnApp();
  const hasBuiltInApp = isClientIdFromEnv();

  const login = async () => {
    if (!getClientId()) {
      setGuide(true);
      return;
    }
    try {
      await startLogin();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const stopOwnApp = () => updateSettings({ spotifyClientId: '' });

  return (
    <main className="screen login theme-bg">
      <div className="stage-lights" aria-hidden="true"><span /><span /><span /></div>
      <div className="login__card panel">
        <div className="panel__bar"><span>POWER ON</span><span lang="ja">電源</span></div>
        <div className="panel__body login__body">
          {guide ? (
            <OwnAppGuide onBack={() => setGuide(false)} />
          ) : (
            <>
              <Logo size={56} />
              <div className="lcd lcd--message"><span className="lcd__blink">INSERT SPOTIFY TO START</span></div>
              <p className="login__tagline">
                Karaoke for the whole group. Pick a song on Spotify, split the lyrics, and sing together.
              </p>

              <button className="button button--primary button--large" onClick={() => void login()}>
                Log in with Spotify
              </button>
              {ownApp && (
                <p className="hint">
                  Using your own Spotify app.{' '}
                  {hasBuiltInApp && <button className="link-button" onClick={stopOwnApp}>Stop using it</button>}
                </p>
              )}

              {hasBuiltInApp && !ownApp && (
                <div className="guest-note">
                  <p className="guest-note__title">Private guest list</p>
                  <p>
                    Spotify only lets people on the guest list log in to this app.
                    {GUESTS.length > 0 && <> On the list: <strong>{GUESTS.join(', ')}</strong>.</>}
                  </p>
                  <p>
                    Want to sing along? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with your name
                    and the email address of your Spotify account, and you'll be added.
                  </p>
                  <p>
                    Can't wait, or not on the list? Use your own (free) Spotify app instead.
                  </p>
                  <button className="button button--small" onClick={() => setGuide(true)}>
                    Use your own Spotify app
                  </button>
                </div>
              )}

              <p className="hint">Needs Spotify Premium and a desktop browser (Chrome works best).</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
