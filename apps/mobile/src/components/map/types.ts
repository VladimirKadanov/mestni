export interface VenueMapProps {
  /** Cuisine slug from the chips above the map, or null for all. */
  cuisine: string | null;
  onClearCuisine: () => void;
}
