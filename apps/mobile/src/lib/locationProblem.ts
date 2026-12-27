/** Why the location can't be used. Apart from location.tsx, so modules shared with the website don't pull in Expo. */
export type LocationProblem = 'denied' | 'blocked' | 'servicesOff' | 'timeout' | 'unavailable';
