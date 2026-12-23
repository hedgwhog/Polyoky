/** Maps roles to players and colours for display. */
import { EVERYONE_COLOR } from '../config';
import type { Assignment, Player, Singers } from '../types';

export function playerForRole(roleId: string, assignment: Assignment, players: Player[]): Player | undefined {
  return players.find((p) => p.id === assignment[roleId]);
}

export function singerColors(singers: Singers, assignment: Assignment, players: Player[]): string[] {
  if (singers === 'all') return [EVERYONE_COLOR];
  const colors = singers
    .map((id) => playerForRole(id, assignment, players)?.color)
    .filter((c): c is string => Boolean(c));
  return colors.length ? colors : [EVERYONE_COLOR];
}
