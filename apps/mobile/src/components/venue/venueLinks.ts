import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { phoneHref, websiteHref } from '@/lib/format';
import { mapsUrl, mapsWebUrl, type MapsLinkMode } from '@/lib/maps';
import type { VenueDetail } from '@/lib/types';
import { trackVenue } from '@/lib/venueEvents';

/** Ways out of the venue page, counted for the owner's statistics where those count them. */

/** The phone, the browser or the mail app may be missing: then a tap does nothing, rather than crash. */
const open = (url: string) => Linking.openURL(url).catch(() => {});

export function callVenue(v: VenueDetail) {
  if (!v.phone) return;
  trackVenue(v.id, 'call');
  void open(phoneHref(v.phone));
}

export function openWebsite(v: VenueDetail) {
  if (!v.website) return;
  trackVenue(v.id, 'website');
  void open(websiteHref(v.website));
}

export function openMenu(v: VenueDetail) {
  if (!v.menuUrl) return;
  trackVenue(v.id, 'menu');
  void open(v.menuUrl);
}

/** Open the venue in the phone's maps app; fall back to Google Maps on the web if nothing takes the link. */
export function openVenueInMaps(v: VenueDetail, mode: MapsLinkMode) {
  const name = v.nameLatin && v.nameLatin !== v.name ? `${v.name} (${v.nameLatin})` : v.name;
  Linking.openURL(mapsUrl(Platform.OS, v.location, name, mode)).catch(() => {
    void open(mapsWebUrl(v.location, mode));
  });
}
