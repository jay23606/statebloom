# StateBloom

A local-first frontend runtime and component library. Components are standard custom elements,
written in TypeScript, rendered with `lit-html` templates and kept up to date by signals.

> **Status: pre-release, nothing published yet.** The packages below are versioned `0.1.0` and
> marked private until their first public release. On npm their names, including the
> `create-statebloom` scaffolder, are reserved by empty `0.0.1` placeholders that contain no code.

## What it is not

- Not a virtual-DOM framework: there is no diffing pass, no JSX and no compiler step.
- Not a server renderer: there is no SSR and no hydration.
- Not Shadow DOM by default: components render into light DOM, and Shadow DOM is an explicit
  opt-in.
- Not something you have to adopt all at once. One element can live inside an existing app.

## Why not an existing framework?

StateBloom is built for code that coding agents write and humans review. It adds no language of its
own: TypeScript, `lit-html` tagged templates and signals all have a large body of public code that an
agent has already seen. What it adds is feedback an agent can act on without a person in the loop:
strict types across the public API, `statebloom-lint-preset` (an oxlint config plus ast-grep rules
for StateBloom's authoring patterns), `@statebloom/testing` for component tests, conformance suites
that run real elements in Chromium, WebKit and Firefox and inside other frameworks, and an
`AGENT_GUIDE.md` shipped inside `@statebloom/view`.

[Compared with Lit, Solid and Preact Signals](https://docs.statebloom.dev/comparison/) says
where StateBloom differs from its closest relatives, when each of them is the better choice, and what
StateBloom is not: not a CRDT library, not a database and not a full framework.

## Using it inside React or Vue

A StateBloom element is a custom element, so a React or Vue app renders it like any other tag.
ADR-0017 states which DOM regions the element
writes and which the host framework may rerender: each region has exactly one writer.
[`examples/framework-interop-conformance`](examples/framework-interop-conformance) checks that
contract with one shared specification of 18 cases against eight hosts (plain DOM, React, Vue, Svelte,
Solid, Angular, Lit and Preact): 128 tests under happy-dom, and all 18 cases on each host in three browser engines
(`pnpm check:framework-interop`). [`examples/react-kernel-demo`](examples/react-kernel-demo) is a
React 19 app that embeds one StateBloom element whose state lives in a local-first store.

## The escape hatch

You can leave the high-level API one component at a time.
The one-spectrum tutorial takes a single component from a
`defineView()` call, to the same call hosting a controller, to an ejected, hand-written
`HTMLElement` subclass that you own line by line. `signal`, `html`, `render`, `effect` and the
controller carry over unchanged.

## Packages

| Package                   | Purpose                                                                 |
| ------------------------- | ----------------------------------------------------------------------- |
| `@statebloom/core`        | `Result`, branded identifiers and parse helpers every package builds on |
| `@statebloom/boundaries`  | Types-only contracts between a store, its projections and its commands  |
| `@statebloom/observe`     | Redacted tracing and observability primitives for boundary layers       |
| `@statebloom/view`        | Signals and the custom-element renderer that draws StateBloom views     |
| `@statebloom/local-first` | Local store with optimistic writes that sync to a server                |
| `@statebloom/router`      | Framework-neutral Navigation API router                                 |
| `@statebloom/ui`          | Styled component catalog on top of `@statebloom/view`                   |
| `@statebloom/devtools`    | Dev-only inspector, render HUD and time-travel panel                    |
| `@statebloom/testing`     | Component testing kit for custom elements                               |
| `@statebloom/vite-hmr`    | Vite plugin for state-preserving `defineView` hot reload                |
| `create-statebloom`       | Project scaffolder (`npm create statebloom`)                            |
| `statebloom-lint-preset`  | oxlint config and ast-grep rules for StateBloom authoring patterns      |

## The host app

Some READMEs, guides and code comments mention the host app. It is the application StateBloom was
extracted from and that still consumes it. Its source is not part of this repository, so a mention
names a consumer that exists but that you cannot open: read it as an example of one application using
the package, not as something to depend on.

## Layout

```
packages/<name>/   one directory per package
examples/          runnable example consumers
site/              documentation site (a separate npm project; see site/README.md)
scripts/           pack, scaffold and browser conformance checks
```

## Develop

Requires Node `^22.18 || ^24 || >=26` and pnpm 11 (`corepack enable` picks up the pinned version).
The `statebloom-lint-preset` tests need the [`ast-grep`](https://ast-grep.github.io) CLI on `PATH`,
and the browser tests need Playwright's Chromium, Firefox and WebKit (some launch all three).

```bash
pnpm install
pnpm exec playwright install chromium firefox webkit
pnpm build          # every package and example, in dependency order
pnpm test           # build, then each package's and example's tests
pnpm lint
pnpm fmt:check
pnpm check          # every CI gate except the browser-conformance and docs-site jobs
```

`pnpm check` runs, in order: `fmt:check`, `lint`, the prose, generated-files and guard checks,
`test:guards`, `pnpm test` and `pack:check`. The guards job runs `check:audit` against the registry,
so it needs network access.

One package with the workspace packages it depends on:

```bash
pnpm --filter '@statebloom/view...' build
pnpm --filter '@statebloom/view...' test
```

The `...` suffix selects the package and everything it depends on. A package's tests resolve those
dependencies through their built `dist/` output, so skipping the build step runs them against
whatever build is on disk, which may be stale. `pnpm --filter @statebloom/view test` alone runs only
that package's tests, against the dependencies' current `dist/`.

Generated files (`API.md` in five packages, the API pages, `help-exports.json`, and the counts stamped
into `site/public/llms.txt` and the view README): `pnpm gen:docs` regenerates them and
`pnpm check:generated` fails when a committed one is stale; CI runs the check on every push and pull
request.

Prose: `pnpm check:prose` fails when a document has more em-dashes per 1,000 words, or more
boilerplate constructions, than its ceiling in `scripts/statebloom-prose-baseline.json`. A new document
is held to the limit named in `scripts/lib/statebloom-prose.mjs`. After improving a document,
`node scripts/check-statebloom-prose.mjs --update-baseline` lowers its ceiling and never raises one.
CI runs the check on every push and pull request.

Browser conformance: six checks build `@statebloom/view` and its workspace dependencies and run in
real browsers. `pnpm check:native-upgrade` loads a fixture page in Chromium, Firefox and WebKit that
gives an element properties and children before its definition arrives and checks the browser's own
upgrade keeps them. `pnpm check:framework-interop` runs the shared interop specification against eight
host frameworks in the same three engines. `pnpm check:island` packs `@statebloom/ui` and checks in
Chromium that the no-build island hydrates, styles and validates with only an import map.
`pnpm check:create-statebloom-nobuild` loads the shipped no-build page in Chromium against the built
`@statebloom/view/view` entry, checks that the counter increments and that the page never requests
`@floating-ui/dom` or `motion`. `pnpm check:gallery` builds the component gallery and checks every theme in Chromium: the theme applies, every section renders, the console is clean, and axe finds no WCAG 2.2 AA violation on the page or in any overlay a demo opens (`examples/gallery/README.md`).
`pnpm smoke:create-statebloom` packs the packages, scaffolds a new app from them and runs it.
They need `pnpm exec playwright install chromium firefox webkit`. CI runs all six in one job on every push and
pull request.

Before a release: `pnpm pack:check` and `pnpm pack:check:testing` pack the packages and install the
tarballs into a scratch consumer (it regenerates the docs it bundles first, so nothing has to be generated beforehand); `pnpm smoke:create-statebloom` scaffolds and runs a new app.

Publishing: `pnpm release` runs `pnpm pack:check`, stops while a package meant to publish is still
private or depends on a workspace package that will not publish, and only then runs
`pnpm changeset publish`. [CONTRIBUTING.md](CONTRIBUTING.md#releasing) describes each step.

## License

[Apache License 2.0](LICENSE). Each package carries its own `LICENSE` and `NOTICE`.

## Contributing

Contributions are accepted under the Developer Certificate of Origin: sign off every commit with
`git commit -s`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

Report a vulnerability privately, not in a public issue. [SECURITY.md](SECURITY.md) says how and
what is in scope.
