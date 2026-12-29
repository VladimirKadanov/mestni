import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router/react-navigation';
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import MapView, { Marker, PROVIDER_DEFAULT, PROVIDER_GOOGLE, type Details, type Region } from 'react-native-maps';
import { Button, Text, colors, radius, shadow, space, touch } from '@mestni/ui';
import { LocationNotice } from '@/components/LocationNotice';
import { OsmAttribution } from '@/components/OsmAttribution';
import { useI18n } from '@/i18n/I18nProvider';
import { scoreLabel, venueName } from '@/lib/format';
import { areaChanged, isAroundCity, regionForRadius, regionToArea, type LatLng, type MapArea } from '@/lib/geo';
import { isLocationProblem, useLocation } from '@/lib/location';
import { mapAvailable, mapProvider } from '@/lib/mapConfig';
import type { VenueSummary } from '@/lib/types';
import { useMapVenues } from '@/lib/useMapVenues';
import { MapListFallback } from './MapListFallback';
import { MapVenueCard } from './MapVenueCard';
import { ScoreMarkerFace } from './ScoreMarker';
import type { VenueMapProps } from './types';
import { useCityCenter } from './useCityCenter';

/** How much of the city the map shows at first, and around the person. */
const START_RADIUS_M = 2000;
const ME_RADIUS_M = 1200;
/** Wait this long after the map stops before fetching, so a fling is one request. */
const SETTLE_MS = 400;

/** Apple Maps on iPhone, Google Maps on Android (MAP_PROVIDERS), or a list where no map can run. */
export function VenueMap(props: VenueMapProps) {
  const { t } = useI18n();
  if (!mapAvailable) return <MapListFallback {...props} note={t.map.noKeyNote} />;
  return <NativeVenueMap {...props} />;
}

function NativeVenueMap({ cuisine, onClearCuisine }: VenueMapProps) {
  const { t, locale, fill } = useI18n();
  const location = useLocation();
  const { center: cityCenter, slug: city } = useCityCenter();
  const mapRef = useRef<MapView>(null);
  const userMoved = useRef(false);
  const focused = useIsFocused();
  const shownCity = useRef(city);
  const center = useRef(cityCenter);
  center.current = cityCenter;
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [initialRegion] = useState(() => {
    const me = location.coords;
    return regionForRadius(me && isAroundCity(me, cityCenter) ? me : cityCenter, START_RADIUS_M);
  });
  const [area, setArea] = useState<MapArea>(() => regionToArea(initialRegion));
  const [selected, setSelected] = useState<VenueSummary | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);

  const { venues, truncated, tooLarge, isFetching, isError, refetch } = useMapVenues(area, { cuisine });

  const moveTo = useCallback((at: LatLng, radiusM: number, ms = 400) => {
    mapRef.current?.animateToRegion(regionForRadius(at, radiusM), ms);
  }, []);

  useEffect(() => {
    // Another city was chosen, here or on another tab: go there, wherever the map is now.
    if (shownCity.current !== city) {
      // A map that is off screen may ignore the move: do it when it is back.
      if (!focused) return;
      shownCity.current = city;
      userMoved.current = true;
      setSelected(null);
      moveTo(cityCenter, START_RADIUS_M);
      return;
    }
    // The city list may arrive after the first render: go to the city centre
    // once, unless the person has moved the map or is in that city themselves.
    const here = location.coords != null && isAroundCity(location.coords, cityCenter);
    if (!userMoved.current && !here) moveTo(cityCenter, START_RADIUS_M, 0);
  }, [city, focused, cityCenter.lat, cityCenter.lng]);

  // Permission given earlier: start where the person is, without asking
  // anything. Not when they chose a city they are not in.
  useEffect(() => {
    void location.locateIfAllowed().then((at) => {
      if (at && !userMoved.current && isAroundCity(at, center.current)) moveTo(at, ME_RADIUS_M);
    });
  }, []);

  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
  }, []);

  // A new cuisine may not include the open card's venue.
  useEffect(() => setSelected(null), [cuisine]);

  const onRegionChangeComplete = useCallback((region: Region, details?: Details) => {
    if (details?.isGesture) userMoved.current = true;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const next = regionToArea(region);
      setArea((prev) => (areaChanged(prev, next) ? next : prev));
    }, SETTLE_MS);
  }, []);

  const goToMe = async () => {
    setNoticeOpen(true);
    const at = await location.locate();
    if (at) {
      userMoved.current = true;
      moveTo(at, ME_RADIUS_M);
    }
  };

  const onCardLayout = (e: LayoutChangeEvent) => setCardHeight(Math.round(e.nativeEvent.layout.height));
  const located = location.coords != null && (location.status === 'ok' || location.status === 'locating');

  return (
    <View style={styles.root}>
      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={mapProvider === 'google' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
          initialRegion={initialRegion}
          onRegionChangeComplete={onRegionChangeComplete}
          onPress={() => setSelected(null)}
          // Only after the person said yes: showing the dot would otherwise make iOS ask.
          showsUserLocation={located}
          showsMyLocationButton={false}
          showsPointsOfInterests={false}
          toolbarEnabled={false}
          moveOnMarkerPress={false}
          pitchEnabled={false}
          rotateEnabled={false}
          // Keeps the provider's logo and legal link clear of the venue card.
          mapPadding={{ top: 0, right: 0, bottom: selected ? cardHeight + space.md : 0, left: 0 }}
        >
          {venues.map((v) => (
            <VenueMarker
              key={v.id}
              venue={v}
              locale={locale}
              selected={selected?.id === v.id}
              label={`${venueName(v, locale)}, ${scoreLabel(v.score, t, locale)}`}
              onPress={setSelected}
            />
          ))}
        </MapView>

        <View style={styles.topOverlay} pointerEvents="box-none">
          <View style={styles.status} pointerEvents="box-none">
            {isError ? (
              <Pill>
                <Text variant="caption">{t.errors.loadFailed}</Text>
                <Button label={t.common.retry} variant="ghost" fullWidth={false} onPress={refetch} />
              </Pill>
            ) : tooLarge ? (
              <Pill>
                <Text variant="caption">{t.map.tooLarge}</Text>
              </Pill>
            ) : truncated ? (
              <Pill>
                <Text variant="caption">{fill(t.map.zoomIn, { count: venues.length })}</Text>
              </Pill>
            ) : !isFetching && venues.length === 0 ? (
              <Pill>
                <Text variant="caption">{t.map.none}</Text>
                {cuisine ? (
                  <Button label={t.filters.clearCuisine} variant="ghost" fullWidth={false} onPress={onClearCuisine} />
                ) : null}
              </Pill>
            ) : null}
            {isFetching ? (
              <View style={styles.spinner} accessibilityLabel={t.map.loading}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.map.myLocation}
            onPress={() => void goToMe()}
            style={({ pressed }) => [styles.meButton, pressed && { backgroundColor: colors.field }]}
          >
            {location.status === 'locating' ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Ionicons name={located ? 'locate' : 'locate-outline'} size={22} color={colors.text} />
            )}
          </Pressable>
        </View>

        {noticeOpen && isLocationProblem(location.status) ? (
          <View style={styles.notice}>
            <LocationNotice onDismiss={() => setNoticeOpen(false)} />
          </View>
        ) : null}

        {selected ? (
          <View style={styles.card} onLayout={onCardLayout}>
            <MapVenueCard venue={selected} onClose={() => setSelected(null)} />
          </View>
        ) : null}
      </View>
      {/* Venue data is OpenStreetMap's (ODbL): the credit stays visible under the map. */}
      <View style={styles.credit}>
        <OsmAttribution />
      </View>
    </View>
  );
}

/**
 * Custom marker views are snapshotted on Android; tracking view changes on
 * every frame is slow with up to 200 markers (react-native-maps recommends
 * turning `tracksViewChanges` off whenever possible), so track only briefly
 * after the look changes (first draw, selection), then stop.
 */
const VenueMarker = memo(function VenueMarker({
  venue,
  locale,
  selected,
  label,
  onPress,
}: {
  venue: VenueSummary;
  locale: string;
  selected: boolean;
  label: string;
  onPress: (v: VenueSummary) => void;
}) {
  const [tracks, setTracks] = useState(true);
  useEffect(() => {
    setTracks(true);
    const timer = setTimeout(() => setTracks(false), 600);
    return () => clearTimeout(timer);
  }, [selected, venue.score.value, locale]);

  return (
    <Marker
      coordinate={{ latitude: venue.location.lat, longitude: venue.location.lng }}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracks}
      stopPropagation
      zIndex={selected ? 1000 : venue.score.value != null ? Math.round(venue.score.value * 100) : 0}
      accessibilityLabel={label}
      onPress={() => onPress(venue)}
    >
      <ScoreMarkerFace score={venue.score.value} locale={locale} selected={selected} />
    </Marker>
  );
});

function Pill({ children }: { children: ReactNode }) {
  return <View style={styles.pill}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mapWrap: { flex: 1, overflow: 'hidden' },
  topOverlay: {
    position: 'absolute',
    top: space.sm,
    left: space.md,
    right: space.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  status: { flex: 1, alignItems: 'flex-start', gap: space.xs },
  pill: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    maxWidth: '100%',
    ...shadow.card,
  },
  spinner: {
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  meButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  notice: { position: 'absolute', top: space.sm + touch.min + space.sm, left: space.md, right: space.md },
  card: { position: 'absolute', left: space.md, right: space.md, bottom: space.md },
  credit: {
    paddingHorizontal: space.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
