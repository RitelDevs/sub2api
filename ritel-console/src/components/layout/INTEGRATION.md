# Console integration

## Pages and navigation

1. Register a route with translated metadata in `router/index.ts`.
2. Add its destination to `navigation/useConsoleNavSource.ts`. Apply role, run-mode and feature gates there before grouping or search.
3. Classify it in `navigation/consoleNavigation.ts`. Keep existing paths and meaningful query parameters so bookmarks and usage views retain their behaviour.
4. Render content inside `AppLayout`. Use `#actions` for page-wide actions. Keep choices and actions that depend on a selection next to the selected item. Keep `main` and `h1` in the layout. Use the `title` prop to override the heading.
5. Check the rail, mobile dock, drawer and search for each permitted role. Test the destination from a bookmark and with browser history.

Define each permitted destination once in the navigation source. The personal and management workspaces have independent primary sections.

- On desktop the personal rail splits setup from key management and analysis from request history. The mobile dock groups both pairs. Use the account menu for personal settings and security records.
- `ConsoleSectionTabs` adapts longer personal sections to a mobile selector when there are no badge controls. Personal usage and team details own their task switches to preserve filters and team context. Keep the observer workspace on its existing navigation.
- Carry public IDs across steps. Validate a requested group against the account's available groups and a model against the selected key's catalog. A client hint never authorizes a key. If the specified group or model is unavailable, require a new choice before applying a different one.
- Check linked CC Switch profiles separately from manual client support. Keep the same client, tool, primary group and model when returning from key creation. Use `supportsConnectClient` in the directory, editor and setup panel. Refresh eligibility for subscription groups before suggesting a key.

Use `features/user-keys/setupNavigation.ts` for `/connect` and `/keys?create=1&returnTo=connect`. Carry only the public `client`, `tool`, `group_id`, `model` and numeric `key` ID. Closing the editor stays in the directory. Back returns to the original key when the primary group is unchanged. After a group change, Back drops the old key and model and sets `pick=1` to require an explicit selection. Keep the same safeguard when the linked key is unavailable. A desktop link never starts an import.

`AppLayout` calls `provideConsoleNav()` once; descendants use `useConsoleNav()`. Workspace restoration stores only permitted structural route parameters, scoped by identity, role and run mode. A saved route must still be granted. Never store credentials or free-text filters there.

Use `useConsoleDestination` in descendants of `AppLayout` for contextual links. Check `/usage?view=analysis` and `/usage?view=records` separately. Keep readouts visible when a link disappears. An independent public catalogue may offer setup through login when there is no shell.

For usage links, keep the selected key ID, dates, `metric` and `breakdown` in the route. `breakdown` defaults to `models` when absent. A missing or mismatched key attachment on a historical receipt must not add an `api_key_id` filter. Open current prices by the public request model only. Never substitute the response model or infer a platform from its spelling.

Feature gates control visibility, not server authorization. Register new public flags through `utils/featureFlags.ts` and preserve protected payment access checks.

## Responsive behaviour

- Preserve `inert`/`aria-hidden` on hidden navigation measurement elements.
- The drawer manages background scrolling, keyboard focus and focus restoration; dialogs above it retain their own focus handling.
- Section tabs determine shell height. `TablePageLayout` also measures its content offset and bottom padding; avoid fixed viewport deductions in individual list pages.
- Keep the skip link, translated control names, active-route states and minimum text sizes. Numeric badges use `sectionBadge`/`tabBadge` and `formatNavBadge`.

## Checks and preview

Use the installed frontend tools without changing dependencies:

```sh
node_modules/.bin/vitest run --maxWorkers=4 --minWorkers=2
node_modules/.bin/eslint . --ext .vue,.js,.jsx,.cjs,.mjs,.ts,.tsx,.cts,.mts
node_modules/.bin/vue-tsc --noEmit
node_modules/.bin/vite build --config vite.config.ts
```

For development, set `VITE_DEV_PROXY_TARGET` to the intended local backend and run Vite on loopback. An offline fixture establishes UI behaviour only. Do not send preview writes to production to fill fixture gaps.

Check desktop/phone widths in English and Hong Kong Traditional Chinese: workspace restoration, drawer click targets, search, language switching, balance states. Build and DOM-string checks cannot establish visual clickability.
