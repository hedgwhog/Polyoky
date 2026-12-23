import { Modal } from '../components/Modal';
import { APP_VERSION, THEMES } from '../config';
import { usesOwnApp } from '../lib/spotify/auth';
import { closeDialog, logout, updateSettings, useApp } from '../store/app';

function NumberSetting({ label, value, min, max, unit, onChange }: {
  label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void;
}) {
  return (
    <label className="field field--inline">
      <span>{label}</span>
      <span className="stepper">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
        <span>{value} {unit}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      </span>
    </label>
  );
}

export function SettingsDialog({ welcome = false }: { welcome?: boolean }) {
  const settings = useApp((s) => s.settings);
  const screen = useApp((s) => s.screen);
  const close = () => {
    if (!settings.setupDone) updateSettings({ setupDone: true });
    closeDialog();
  };

  return (
    <Modal
      title={welcome ? 'Welcome to Polyoky 🎤' : 'Settings'}
      onClose={close}
      wide
      footer={<button className="button button--primary" onClick={close}>{welcome ? "Let's go" : 'Done'}</button>}
    >
      {welcome && (
        <p className="intro">
          Pick a song or playlist, choose up to 4 singers, and Polyoky splits the lyrics between you. These settings
          can be changed any time under ⚙ Settings.
        </p>
      )}

      <section className="settings-section">
        <h3>Colour theme</h3>
        <div className="theme-picker">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              className={`theme-swatch${settings.theme === theme.id ? ' is-selected' : ''}`}
              onClick={() => updateSettings({ theme: theme.id })}
            >
              <span className="theme-swatch__preview" style={{ background: `linear-gradient(120deg, ${theme.preview[0]}, ${theme.preview[1]})` }} />
              <span>{theme.name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <h3>Karaoke</h3>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.countdownEnabled}
            onChange={(e) => updateSettings({ countdownEnabled: e.target.checked })}
          />
          <span>Show countdown dots before someone's part starts</span>
        </label>
        {settings.countdownEnabled && (
          <NumberSetting
            label="Countdown length"
            value={settings.countdownSeconds}
            min={1}
            max={5}
            unit="sec"
            onChange={(v) => updateSettings({ countdownSeconds: v })}
          />
        )}
        <NumberSetting
          label="Break between songs"
          value={settings.breakSeconds}
          min={3}
          max={60}
          unit="sec"
          onChange={(v) => updateSettings({ breakSeconds: v })}
        />
        <label className="field field--inline">
          <span>Lyrics size</span>
          <span className="segmented segmented--small">
            {(['small', 'medium', 'large'] as const).map((size) => (
              <button
                key={size}
                className={settings.lyricsSize === size ? 'is-selected' : ''}
                onClick={() => updateSettings({ lyricsSize: size })}
              >
                {size[0].toUpperCase() + size.slice(1)}
              </button>
            ))}
          </span>
        </label>
        <label className="field field--inline">
          <span>Highlight the lyrics</span>
          <span className="segmented segmented--small">
            <button
              className={settings.lyricsHighlight === 'line' ? 'is-selected' : ''}
              onClick={() => updateSettings({ lyricsHighlight: 'line' })}
            >
              Whole line
            </button>
            <button
              className={settings.lyricsHighlight === 'words' ? 'is-selected' : ''}
              onClick={() => updateSettings({ lyricsHighlight: 'words' })}
            >
              Word by word
            </button>
          </span>
        </label>
        <p className="hint">
          Lyrics are timed per line, so "word by word" is an estimate. Songs with real word timing always colour in
          word by word.
        </p>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.photoChallenge}
            onChange={(e) => updateSettings({ photoChallenge: e.target.checked })}
          />
          <span>Group photo challenge (after song 3, then every hour)</span>
        </label>
      </section>

      {!welcome && screen !== 'karaoke' && (
        <section className="settings-section">
          <h3>Spotify</h3>
          <p className="hint">
            {usesOwnApp()
              ? 'Logged in with your own Spotify app. To switch back, log out and choose "Stop using it".'
              : 'Logged in with the Polyoky Spotify app.'}
          </p>
          <button className="button button--ghost" onClick={logout}>Log out of Spotify</button>
        </section>
      )}

      {screen === 'karaoke' && <p className="hint">The song continues after a short countdown when you close this.</p>}
      <p className="hint small">Polyoky v{APP_VERSION} · Lyrics from LRCLIB · Music from Spotify</p>
    </Modal>
  );
}
