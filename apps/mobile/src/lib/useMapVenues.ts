import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, call } from './api';
import { bboxParam, roundCoord, type MapArea } from './geo';
import { MAP_MARKER_LIMIT } from './maps';
import type { VenueSummary } from './types';

export interface MapVenues {
  venues: VenueSummary[];
  /** More venues are in the area than we show: ask the person to zoom in. */
  truncated: boolean;
  /**
   * The visible area is larger than the API accepts (10 degrees each way):
   * nothing was asked, ask the person to zoom in. The previous markers stay.
   */
  tooLarge: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * The venues to draw on the map for the visible area: the best-ranked 200
 * inside the visible rectangle (`bbox`, sorted `top`).
 *
 * `distanceFrom` adds `distanceM` to each venue (lists that stand in for the
 * map show it); with `bbox` the API ignores the radius, so it never narrows
 * the results.
 *
 * Markers from the previous area stay on screen while the next area loads,
 * and when the area is too large to ask for.
 */
export function useMapVenues(
  area: MapArea | null,
  filters: { cuisine: string | null; distanceFrom?: { lat: number; lng: number } | null },
): MapVenues {
  const bbox = area ? bboxParam(area.bbox) : null;
  const from = filters.distanceFrom;
  const query = bbox
    ? {
        bbox,
        sort: 'top' as const,
        limit: MAP_MARKER_LIMIT,
        ...(from ? { lat: roundCoord(from.lat), lng: roundCoord(from.lng) } : {}),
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
    tooLarge: area != null && bbox == null,
    isFetching: result.isFetching,
    isError: result.isError,
    error: result.error,
    refetch: () => void result.refetch(),
  };
}
