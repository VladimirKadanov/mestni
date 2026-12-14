import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import type { UserList } from '@/lib/types';

/** Flag for Want to visit, heart for Favorites, a list for the person's own. */
export function listIcon(list: Pick<UserList, 'kind'>): ComponentProps<typeof Ionicons>['name'] {
  return list.kind === 'favorites' ? 'heart-outline' : list.kind === 'want_to_visit' ? 'flag-outline' : 'list-outline';
}
