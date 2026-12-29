import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router/js-tabs';
import { colors, fontFamily } from '@mestni/ui';
import { useI18n } from '@/i18n/I18nProvider';

type IconName = keyof typeof Ionicons.glyphMap;

function icon(name: IconName, focusedName: IconName) {
  return ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? focusedName : name} size={size} color={color as string} />
  );
}

/** The default 49 cuts the bottom of the labels in Sofia Sans, which is taller than the system font. */
const TAB_BAR = 58;

export default function TabLayout() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: TAB_BAR + insets.bottom },
        tabBarItemStyle: { paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: 16 },
        // Android moves the tab bar above the keyboard otherwise, over the search results.
        tabBarHideOnKeyboard: Platform.OS === 'android',
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.tabs.discover, tabBarIcon: icon('compass-outline', 'compass') }} />
      <Tabs.Screen name="search" options={{ title: t.tabs.search, tabBarIcon: icon('search-outline', 'search') }} />
      <Tabs.Screen name="map" options={{ title: t.tabs.map, tabBarIcon: icon('map-outline', 'map') }} />
      <Tabs.Screen name="profile" options={{ title: t.tabs.profile, tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}
