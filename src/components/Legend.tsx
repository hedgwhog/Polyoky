import type { CSSProperties } from 'react';
import { EVERYONE_COLOR } from '../config';
import { playerForRole } from '../lib/colors';
import type { Assignment, Player, Split } from '../types';
import { MicBadge } from './Remote';

/** Who is which colour: MIC number, name and role, plus "Everyone". */
export function Legend({ split, assignment, players, vertical = false }: {
  split: Split; assignment: Assignment; players: Player[]; vertical?: boolean;
}) {
  return (
    <div className={`legend${vertical ? ' legend--vertical' : ''}`}>
      {split.roles.map((role) => {
        const player = playerForRole(role.id, assignment, players);
        if (!player) return null;
        return (
          <div key={role.id} className="legend__item">
            <MicBadge number={players.indexOf(player) + 1} color={player.color} />
            <span className="legend__text">
              <span className="legend__name" style={{ '--mic': player.color } as CSSProperties}>{player.name}</span>
              {split.source !== 'solo' && <span className="legend__role">{role.name}</span>}
            </span>
          </div>
        );
      })}
      {split.source !== 'solo' && (
        <div className="legend__item">
          <span className="mic-badge mic-badge--all" style={{ '--mic': EVERYONE_COLOR } as CSSProperties}>ALL</span>
          <span className="legend__text"><span className="legend__name">Everyone</span></span>
        </div>
      )}
    </div>
  );
}
