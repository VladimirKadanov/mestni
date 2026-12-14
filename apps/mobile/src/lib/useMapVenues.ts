import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, call } from './api';
import { roundCoord, type MapArea } from './geo';
import { MAP_MARKER_LIMIT } from './maps';
import type { VenueSummary } from './types';

export interface MapVenues {
  venues: VenueSummary[];
  /** More venues are in the area than we show: ask the person to zoom in. */
  truncated: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * The venues to draw on the map for the visible area.
 *
 * Today this asks for the best-ranked venues in the circle that covers the
 * screen (lat/lng/radiusM, one page of 50). The backend is adding
 * `bbox=west,south,east,north` with up to 200 results: switch the query
 * below to `area.bbox` then; nothing outside this hook needs to change.
 *
 * Markers from the previous area stay on screen while the next area loads.
 */
export function useMapVenues(area: MapArea | null, filters: { cuisine: string | null }): MapVenues {
  const query = area
    ? {
        lat: roundCoord(area.center.lat),
        lng: roundCoord(area.center.lng),
        radiusM: Math.round(area.radiusM / 50) * 50 || 100,
        sort: 'top' as const,
        limit: MAP_MARKER_LIMIT,
        ...(filters.cuisine ? { cuisine: filters.cuisine } : {}),
      }
    : null;

  const result = useQuery({
    queryKey: ['venues', 'map', query],
    queryFn: () => call(api.GET('/v1/venues', { params: { query: query! } })),
    enabled: query != null,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  return {
    venues: result.data?.items ?? [],
    truncated: result.data?.nextCursor != null,
    isFetching: result.isFetching,
    isError: result.isError,
    error: result.error,
    refetch: () => void result.refetch(),
  };
}
