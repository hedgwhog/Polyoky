import { useState, type CSSProperties } from 'react';
import { Artwork } from '../components/Artwork';
import { Modal } from '../components/Modal';
import { MicBadge } from '../components/Remote';
import { MAX_PLAYERS, PLAYER_PALETTE } from '../config';
import type { SavedPlayerSetup } from '../lib/storage';
import { closeDialog, startSession, updateSessionSetup, useApp } from '../store/app';
import type { Source } from '../lib/spotify/api';
import type { SplitMode } from '../types';

const MODES: Array<{ value: SplitMode; title: string; text: string }> = [
  { value: 'logical', title: 'Logical', text: 'A realistic split for each song: duets stay duets, a lead with ad-libs, and so on.' },
  { value: 'equal', title: 'Equal', text: 'Everyone gets about the same amount to sing.' },
];

export function SessionDialog({ purpose, source, fromQueue = false }: {
  purpose: 'new' | 'edit'; source?: Source; fromQueue?: boolean;
}) {
  const saved = useApp((s) => s.playerSetup);
  const [setup, setSetup] = useState<SavedPlayerSetup>(saved);
  const active = setup.allPlayers.slice(0, setup.count);

  const updatePlayer = (index: number, patch: { name?: string; color?: string }) => {
    setSetup((s) => ({
      ...s,
      allPlayers: s.allPlayers.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    }));
  };

  const setCount = (count: number) => {
    setSetup((s) => {
      // Make sure newly added players don't share a colour with active ones.
      const players = s.allPlayers.map((p) => ({ ...p }));
      for (let i = 0; i < count; i++) {
        const taken = players.slice(0, i).map((p) => p.color);
        if (taken.includes(players[i].color)) {
          players[i].color = PLAYER_PALETTE.find((c) => !taken.includes(c.value))!.value;
        }
      }
      return { ...s, count, allPlayers: players };
    });
  };

  const submit = () => {
    const cleaned: SavedPlayerSetup = {
      ...setup,
      allPlayers: setup.allPlayers.map((p, i) => ({ ...p, name: p.name.trim() || `Player ${i + 1}` })),
    };
    if (purpose === 'new' && source) startSession(source, cleaned, fromQueue);
    else {
      updateSessionSetup(cleaned);
      closeDialog();
    }
  };

  const songCount = source?.tracks.length ?? 0;
  const reservedCount = useApp((s) => s.queue.length);

  return (
    <Modal
      title={purpose === 'new' ? "Who's on the mic?" : 'Mics & mode'}
      onClose={closeDialog}
      wide
      footer={
        <>
          <button className="button button--ghost" onClick={closeDialog}>Cancel</button>
          <button className="button button--primary" onClick={submit}>
            {purpose === 'new' ? "Let's sing" : 'Save'}
          </button>
        </>
      }
    >
      {source && (
        <div className="source-summary">
          <Artwork src={source.image} size={56} />
          <div>
            <strong>{source.title}</strong>
            <span className="muted">
              {[source.subtitle, songCount > 1 ? `${songCount} songs` : ''].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
      )}

      <div className="form-section">
        <span className="form-label">Number of mics</span>
        <div className="segmented">
          {Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).map((n) => (
            <button key={n} className={setup.count === n ? 'is-selected' : ''} onClick={() => setCount(n)}>{n}</button>
          ))}
        </div>
      </div>

      <div className="form-section">
        <span className="form-label">Singers</span>
        <div className="player-list">
          {active.map((player, i) => {
            const taken = active.filter((_, j) => j !== i).map((p) => p.color);
            return (
              <div key={player.id} className="player-row">
                <MicBadge number={i + 1} color={player.color} />
                <input
                  value={player.name}
                  maxLength={16}
                  onChange={(e) => updatePlayer(i, { name: e.target.value })}
                  placeholder={`Player ${i + 1}`}
                  style={{ '--mic': player.color } as CSSProperties}
                  aria-label={`Name of player ${i + 1}`}
                />
                <div className="swatches">
                  {PLAYER_PALETTE.map((c) => (
                    <button
                      key={c.value}
                      className={`swatch${player.color === c.value ? ' is-selected' : ''}`}
                      style={{ background: c.value }}
                      disabled={taken.includes(c.value)}
                      onClick={() => updatePlayer(i, { color: c.value })}
                      title={c.name}
                      aria-label={c.name}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {setup.count > 1 && (
        <div className="form-section">
          <span className="form-label">How should the lyrics be split?</span>
          <div className="option-cards">
            {MODES.map((m) => (
              <button
                key={m.value}
                className={`option-card${setup.mode === m.value ? ' is-selected' : ''}`}
                onClick={() => setSetup((s) => ({ ...s, mode: m.value }))}
              >
                <strong>{m.title}</strong>
                <span>{m.text}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {purpose === 'new' && songCount > 1 && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={setup.shufflePlaylist}
            onChange={(e) => setSetup((s) => ({ ...s, shufflePlaylist: e.target.checked }))}
          />
          <span>Shuffle the song order</span>
        </label>
      )}

      {purpose === 'edit' && <p className="hint">Changes apply to the song that's up next.</p>}
      {purpose === 'new' && !fromQueue && reservedCount > 0 && (
        <p className="hint">Your {reservedCount} reserved {reservedCount === 1 ? 'song comes' : 'songs come'} after these.</p>
      )}
    </Modal>
  );
}
