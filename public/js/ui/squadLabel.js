// Read the server's stable squad assignment; do not regroup eliminated players in the UI.
export function squadLabel(number, playerCount) {
  return playerCount > 4 && Number.isInteger(number) && number >= 1 && number <= 20
    ? `${String.fromCharCode(64 + number)}组` : '';
}
export function roomSquadLabel(room, playerId) {
  const count = (room?.seats || []).filter(Boolean).length;
  return squadLabel((room?.squads || []).findIndex(group => group.includes(playerId)) + 1, count);
}
