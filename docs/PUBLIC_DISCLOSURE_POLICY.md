# Public disclosure policy

All unauthenticated product data must pass through `server/services/public-projection.ts`. This is RenoVote's application-level disclosure boundary. It complements authentication and database authorization; it is not database row-level security.

## Resolution order

For a published item, policy is resolved in this order:

1. The parent project and address must be public and have a latest published version.
2. The global category switch must allow the item type.
3. The individual item's `isPublic` value must allow the record.
4. A non-null item field override wins over the corresponding global field setting.
5. Fields that are not allowed are omitted, never replaced with zero or another plausible value.

Addresses have two layers of policy: `isPublic` controls whether the property can appear at all, while `showNamePublic`, `showStreetPublic`, `showCityPublic`, `showStatePublic`, `showZipCodePublic`, and `showCountryPublic` independently control its displayed location fields. A property may therefore remain public while every identifying location field is redacted.

Public aggregates are calculated only after this projection. A hidden item or hidden field must not affect a count, sum, progress value, date range, chart, or other derived value.

## Published-state rule

Public responses read product content from the latest published snapshot, not mutable working tables. Publishing captures project metadata, phases, tasks, ideas, phase costs, task costs, floorplan rooms, global settings, and item overrides. Votes may remain live because they are public interaction data attached only to already-projected ideas.

## Data minimization

Projection functions return explicit allowlists. Public payloads must not expose owner IDs, private address fields, membership data, receipt URLs, vendor IDs, creator IDs, or other fields merely because they exist on a database record.

## Adding public data

When adding a public field or aggregate:

1. Add the setting or override capability to the policy model.
2. Capture its source data in the published snapshot.
3. Add an allowlisted projection in `public-projection.ts`.
4. Derive aggregates from projected data only.
5. Return a public contract rather than a database model.
6. Test global denial, item denial, override precedence, serialization variants, and aggregate exclusion.

Authenticated editing routes must continue to enforce membership and role authorization independently. Never reuse a public projection as authorization for a write.
