export function formatDistance(distanceM: number): string {
  return `${Math.round(distanceM / 1000)} km`;
}

export function formatDuration(durationS: number): string {
  const totalMin = Math.round(durationS / 60);
  return totalMin >= 60 ? `${Math.floor(totalMin / 60)} h ${totalMin % 60} min` : `${totalMin} min`;
}

export function formatTravel(distanceM: number, durationS: number): string {
  return `${formatDistance(distanceM)} · ${formatDuration(durationS)}`;
}
