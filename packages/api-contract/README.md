# @mestni/api-contract

`openapi.yaml` is the contract between the Mestni app and API. Change it first,
then the code; CI fails if the generated types are stale and the API tests
check every response they make against it.

```sh
pnpm --filter @mestni/api-contract generate   # after editing openapi.yaml
pnpm --filter @mestni/api-contract lint
```

## Using it from the app

```ts
import createClient from 'openapi-fetch';
import type { paths, components } from '@mestni/api-contract';

const api = createClient<paths>({ baseUrl: process.env.EXPO_PUBLIC_API_URL });

const { data, error } = await api.GET('/v1/venues', {
  params: { query: { q: 'щастлив', city: 'sofia' } },
});

type Venue = components['schemas']['VenueDetail'];
```

Rules of thumb for the app: switch on `error.code`, never on the message;
send search 250 ms after the last keystroke; show `score.value` with two
decimals and the review count next to it.
