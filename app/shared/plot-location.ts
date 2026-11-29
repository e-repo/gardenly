import type { PlotLocation } from '~/domain/garden';

export function formatPlotLocation(location: PlotLocation): string {
  const administrativeNames = location.administrativePath
    .map((area) => area.name)
    .reverse();

  return [location.name, ...administrativeNames, location.country].join(', ');
}
