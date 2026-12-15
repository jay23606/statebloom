# router-demo

A minimal, runnable demonstration of [`@statebloom/router`](../../packages/router). It shows the
whole router loop with **no domain coupling** (no stores, no framework, no host app type):

- news up an in-memory `RouterNavigator` (`createMemoryNavigator`);
- defines a two-route table typed with the demo's _own_ `DemoDepKey` union, showing the router
  package names none of a consumer's dependency keys (the `RouteObject<TDepKey>` generic);
- matches URLs with `matchRoutes`, including a `:thingId` route guarded by a Zod `paramsSchema` whose
  numeric-only rule makes an invalid id fall through to the `*` catch-all;
- drives push + back navigation and publishes the active match into the shared `currentMatch` signal.

See `src/router-demo.ts` for the ~60-line walkthrough and `src/router-demo.test.ts` for it exercised
end to end.

```bash
pnpm -C examples/router-demo test    # run the demo's assertions
pnpm -C examples/router-demo build   # type-check + emit
```
