<meta property="article:published_time" content="2026-12-30">

<header parcel:slot="header">
  <h1>Parcel 3 alpha 6: Frameworks</h1>
  <div class="summary">
    <time datetime="2026-12-30" class="entry-date js-replace-date">2026-12-30</time>
  </div>
</header>

Modern web frameworks are as much about the build as they are about the runtime. File-based routing, server rendering, code splitting, and server functions all depend on a bundler that understands both the server and the client. In many tools these are separate builds, and it's up to the framework to connect them.

Parcel builds your server and client together, in a single build with a unified module graph. Parcel 3 alpha 6 opens this up to framework authors, with new plugin types to find an app's entry points, generate code, and connect the server to the client. It also adds support for splitting individual modules by their exports, so each page only loads the code it uses.

To test these features, we built prototypes of several existing frameworks on top of Parcel, including React Router, SvelteKit, Solid Start, and TanStack Start. Each one needed only a fraction of the code of its existing bundler integration. This post explains the Parcel features that make this possible.

## One build for every environment

A typical full stack app has at least two environments: the server and the browser. Frameworks that support React Server Components have a third. These environments depend on each other in both directions:

- The server needs the URLs of the client's scripts and stylesheets in order to render a page. These aren't known until the client is built.
- The client calls server functions, which must be included in the server even if no server code imports them directly. These aren't known until the client's modules are processed.

Bundlers handle this in different ways. In webpack and Rspack, each environment has its own compiler, and framework plugins or wrapper CLIs coordinate between them manually. Vite's [Environment API](https://vite.dev/guide/api-environment) manages multiple environments in one dev server. However, each still has an isolated module graph, and the framework is responsible for ordering the builds and passing information such as manifests between them. This requires each framework to re-implement a lot of orchestration code.

In Parcel, there is only one module graph for the entire app across all environments. Each module in the graph knows which environment it is built for, and an import can cross from one environment to another. Parcel follows these imports just like any other, so code splitting, tree shaking, and hot reloading all work across the whole app.

<svg class="env-diagram" viewBox="0 0 560 262" style="width: 100%; max-width: 560px; display: block; margin: 1.5em 0" role="img" aria-labelledby="env-title env-desc">
  <title id="env-title">Separate builds compared with a single module graph</title>
  <desc id="env-desc">With separate builds, the server and client each have their own module graph, and the framework passes manifests between them. In Parcel, the server and client are in a single module graph, and are connected by imports.</desc>
  <style>
    .env-diagram { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; --env-server: #2a78d6; --env-client: #eb6834; }
    html.dark .env-diagram { --env-server: #3987e5; --env-client: #d95926; }
    .env-diagram text { fill: currentColor; font-size: 13px; }
    .env-diagram .env-heading { font-size: 15px; font-weight: 600; }
    .env-diagram .env-box { fill: none; stroke: currentColor; stroke-opacity: 0.35; }
    .env-diagram .env-server { fill: var(--env-server); }
    .env-diagram .env-client { fill: var(--env-client); }
    .env-diagram .env-edge { fill: none; stroke: currentColor; stroke-width: 1.5; }
    .env-diagram .env-cross { stroke-dasharray: 4 3; }
    .env-diagram .env-arrow { fill: currentColor; }
  </style>
  <defs>
    <marker id="env-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="env-arrow" d="M0 0L8 4L0 8Z" /></marker>
  </defs>
  <text x="0" y="14" class="env-heading">Separate builds</text>
  <rect class="env-box" x="0.5" y="26.5" width="230" height="136" rx="8" />
  <rect class="env-box" x="0.5" y="174.5" width="230" height="86" rx="8" />
  <text x="12" y="46">Server graph</text>
  <text x="12" y="194">Client graph</text>
  <path class="env-edge" d="M115 72L74 104" marker-end="url(#env-arrow)" />
  <path class="env-edge" d="M115 72L156 104" marker-end="url(#env-arrow)" />
  <circle class="env-server" cx="115" cy="66" r="9" />
  <circle class="env-server" cx="68" cy="110" r="9" />
  <circle class="env-server" cx="162" cy="110" r="9" />
  <text x="115" y="150" text-anchor="middle">manifests, build order</text>
  <path class="env-edge env-cross" d="M200 143V214" marker-start="url(#env-arrow)" marker-end="url(#env-arrow)" />
  <path class="env-edge" d="M77 230H105" marker-end="url(#env-arrow)" />
  <circle class="env-client" cx="68" cy="230" r="9" />
  <circle class="env-client" cx="115" cy="230" r="9" />
  <text x="300" y="14" class="env-heading">Parcel</text>
  <rect class="env-box" x="300.5" y="26.5" width="259" height="234" rx="8" />
  <text x="312" y="46">One graph</text>
  <path class="env-edge" d="M430 72L389 104" marker-end="url(#env-arrow)" />
  <path class="env-edge" d="M430 72L471 104" marker-end="url(#env-arrow)" />
  <path class="env-edge env-cross" d="M383 119V176" marker-end="url(#env-arrow)" />
  <path class="env-edge" d="M392 186H466" marker-end="url(#env-arrow)" />
  <path class="env-edge env-cross" d="M477 177V121" marker-end="url(#env-arrow)" />
  <circle class="env-server" cx="430" cy="66" r="9" />
  <circle class="env-server" cx="383" cy="110" r="9" />
  <circle class="env-server" cx="477" cy="110" r="9" />
  <circle class="env-client" cx="383" cy="186" r="9" />
  <circle class="env-client" cx="477" cy="186" r="9" />
  <circle class="env-server" cx="352" cy="236" r="6" />
  <text x="364" y="240.5">Server</text>
  <circle class="env-client" cx="436" cy="236" r="6" />
  <text x="448" y="240.5">Client</text>
</svg>

Our goal is to make this architecture available to any framework, using a public plugin API.

## Loading the client from the server

In Parcel, a server can simply import its client code. The new [`assets`](../../languages/javascript.md#loading-client-code-from-a-server) import type builds a module for another environment, and returns the URLs of the scripts, stylesheets, and other files needed to load it.

<code-sample>
<code-file name="server.jsx">

```jsx/1,11
import {renderToReadableStream} from 'react-dom/server';
import client from './client.jsx' with {type: 'assets', env: 'browser'};
import {routes} from 'my-framework:routes';

export async function handle(request) {
  let {pathname} = new URL(request.url);
  let {default: Page} = await routes[pathname]();
  let stream = await renderToReadableStream(
    <html>
      <body><Page /></body>
    </html>,
    {bootstrapModules: client.scripts.map(s => s.url)},
  );

  return new Response(stream, {headers: {'Content-Type': 'text/html'}});
}
```

</code-file>
</code-sample>

There is no manifest file to read, and no separate code path for development and production. The import is also how Parcel discovers the client in the first place, so there is only one entry to build: the server.

## Finding the entry

[Entry resolver](../../plugin-system/entry-resolver.md) plugins determine what to build, so that users can run `parcel build` in an app without any configuration. They can also generate the code for an entry, and customize the target for each environment it uses.

<code-sample>
<code-file name="entry-resolver.js">

```javascript
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir}) {
    return [
      {
        filePath: path.join(dir, 'server.js'),
        code: `import 'my-framework/node';`,
        target: {
          environment: 'node',
          distDir: path.join(dir, 'dist'),
          environments: {
            browser: {
              distDir: path.join(dir, 'dist/client'),
              publicUrl: '/client/',
            },
          },
        },
      },
    ];
  },
});
```

</code-file>
</code-sample>

## Generating modules

Resolver plugins can now implement [virtual modules](../../plugin-system/resolver.md#virtual-modules), such as the list of routes in an app. The `load` method generates the code for the module, and has access to the file system. Parcel tracks which files it reads, so adding a route automatically regenerates this module.

<code-sample>
<code-file name="resolver.js">

```javascript
import {Resolver} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  resolve({specifier, options}) {
    if (specifier === 'my-framework:routes') {
      return {
        filePath: path.join(options.projectRoot, 'routes.js'),
        load: true,
      };
    }
  },
  load({options, fs}) {
    let routes = fs
      .globSync('routes/*.jsx', {cwd: options.projectRoot})
      .map(file => {
        let name = path.basename(file, '.jsx');
        let url = name === 'index' ? '/' : `/${name}`;
        return `'${url}': () => import('./${file}'),`;
      });

    return `export const routes = {${routes.join('\n')}};`;
  },
});
```

</code-file>
</code-sample>

Both the server and client can import `my-framework:routes`. Each gets a version built for its own environment, with every route split into its own bundle.

Some modules depend on information about the finished app, such as which stylesheets each route uses. Resolvers can also [generate modules from the bundle graph](../../plugin-system/resolver.md#generating-modules-from-the-bundle-graph), after the whole app has been bundled. Since the graph includes every environment, code running on the server can refer to any client bundle, and Parcel fills in the final URLs.

## Connecting the client to the server

[Linkers](../../plugin-system/linker.md) are a new type of plugin that determine what a module sees when it imports another. They run after the app is bundled, and are especially useful when an import crosses between environments.

For example, this linker implements server functions. When client code imports a function that runs on the server, it is replaced with one that sends a request instead.

<code-sample>
<code-file name="linker.js">

```javascript
import {Linker, assetId, code} from '@parcel/plugin';

export default new Linker({
  link({dependency, importer, bundleGraph}) {
    let target = bundleGraph.getResolvedAsset(dependency);
    if (!importer.target.isBrowser() || target.target.isBrowser()) {
      return null;
    }

    let exports = {};
    let symbols = bundleGraph.getDependencySymbols(dependency);
    for (let {name, asset, exportName} of symbols) {
      let key = JSON.stringify(exportName);
      exports[name] =
        code`(...args) => callServer(${assetId(asset)}, ${key}, args)`;
    }

    return {
      code: code`
        async function callServer(id, name, args) {
          let body = JSON.stringify({id, name, args});
          let response = await fetch('/_server', {method: 'POST', body});
          return response.json();
        }
      `,
      exports,
    };
  },
});
```

</code-file>
<code-file name="routes/index.jsx">

```jsx/0
import {like} from '../likes.js' with {env: 'node'};

export default function Home() {
  return <button onClick={() => like()}>Like</button>;
}
```

</code-file>
</code-sample>

The client's import adds `likes.js` to the server build automatically, and a module generated by the resolver can look it up by id to handle the request. There is no need to scan the client code ahead of time to find the server functions, or to run the builds in a certain order.

This is the same mechanism that Parcel's own support for [React Server Components](../../recipes/rsc.md) is built on. It used to be implemented as special cases in the core, and is now a linker.

## Development and deployment

The [`parcel run`](../../features/cli.md#parcel-run-%3Centries%3E) command builds a server, runs it, and hot reloads both the server and the client. Because this is one build, Parcel knows which environments are affected by each change. Editing a component updates it in place in the browser, and editing server code updates the running server.

In this model, the app or framework owns the development server rather than Parcel. `parcel run` simply builds your app and then spawns Node or another runtime to run the output. This simplifies a huge amount of coordination code needed by frameworks built for other tools, and matches more closesly with how apps run in production.

Parcel now supports building servers for [Bun, Deno, and Cloudflare Workers](../../features/targets.md#context) in addition to Node.js, and `parcel run` uses the matching runtime in development. Entry resolvers can also [generate files](../../plugin-system/entry-resolver.md#generating-output-files) at the end of a build, such as the configuration for a deployment platform.

Finally, a framework can package all of its plugins into a [preset](../../plugin-system/configuration.md#presets), and expose its own options. This is all that an app needs to include in its `.parcelrc`:

```json
{
  "extends": {
    "preset": "my-framework/parcelrc.json",
    "config": {
      "platform": "cloudflare"
    }
  }
}
```

## Less code to maintain

To find out what frameworks need, we built [prototypes](https://github.com/devongovett/parcel-frameworks) of four of them on top of Parcel: React Router, SvelteKit, TanStack Start, and a framework for Solid modeled on SolidStart. The first three run on the framework's own runtime, replacing only the bundler integration. All of them support server rendering, file-based or configured routes, data loading or server functions, hot reloading on the server and client, and deploying to both Node.js and Cloudflare Workers.

Each prototype is between about 700 and 1,600 lines of code. For the features they have in common, that's **roughly a quarter of the code** in the official Vite plugins for the same frameworks. <button popovertarget="methodology">ℹ️</button>

<div id="methodology" popover style="position-anchor:auto;position-area:bottom;margin:8px;max-width:min(100vw,400px);padding:20px;border-radius:16px;box-shadow:0 4px 12px rgb(0 0 0 / 20%)"><small>Lines of code without comments, blank lines, and types, formatted the same way. Compared with @react-router/dev 8.5.4, @sveltejs/kit 3.5.2 and @sveltejs/vite-plugin-svelte 7.4.0, @tanstack/start-plugin-core 1.173.1, and @solidjs/vite-plugin 3.0.1. Modules for features that the prototypes don't support, code that both versions share, and dependencies are not included. The ratio is approximate, and ranges from about 3× to 7× by framework.</small></div>

These are only prototypes. The official plugins are used in production, and handle many options and edge cases that ours don't. But the difference isn't only due to missing features. These are the pieces that our prototypes didn't need:

- **Dev server integration** – The server is a regular program that Parcel builds and runs, so there is no middleware to connect a dev server to the framework's request handler.
- **Build orchestration** – There is only one build to run.
- **Separate manifests for development and production** – The same imports work in both.
- **Tracking server functions across builds** – They are already in the graph.

## Splitting modules by export

Until now, modules were the smallest unit of code splitting in Parcel. Tree shaking removes exports that aren't used anywhere in your app, but if two pages used different exports of the same module, both would load all of them.

Parcel 3 can now split a module based on which exports are used by each page.

<code-sample>
<code-file name="utils.js">

```javascript
import {parse} from 'large-parser';
import {format} from 'large-formatter';

export function parseDate(value) {
  return parse(value);
}

export function formatDate(value) {
  return format(value);
}
```

</code-file>
<code-file name="page-a.js">

```javascript
import {parseDate} from './utils';
```

</code-file>
<code-file name="page-b.js">

```javascript
import {formatDate} from './utils';
```

</code-file>
</code-sample>

Here, `page-a.js` only loads `parseDate` and `large-parser`, and `page-b.js` only loads `formatDate` and `large-formatter`. As with tree shaking, this relies on the libraries being marked as [side effect free](../../features/tree-shaking.md#side-effects) in their `package.json`. Parcel preserves side effects and the order that code runs in, and leaves a module whole when it can't be split safely.

This works automatically in production builds, without any changes to your code. It's also useful for frameworks, where a single route file often contains both a component and the function that loads its data. For example, React Router can load a route's `clientLoader` separately from its component so that data starts loading sooner. Rather than implementing its own compiler to do this, our prototype imports each export separately, and Parcel splits them.

We also improved how Parcel shares code between bundles, taking into account that users often visit more than one page. Together, these changes reduced the average amount of JavaScript loaded by each page of the [React Spectrum](https://react-spectrum.adobe.com) docs by 29%.

|                               | Before | After  | Change |
| ----------------------------- | ------ | ------ | ------ |
| JavaScript per page (gzipped) | 880 KB | 626 KB | −29%   |
| Requests per page             | 10.6   | 8.9    | −16%   |

## Changes to React Server Components

[React Server Components](../../recipes/rsc.md) support is now built as a linker plugin as well. To enable them, extend `@parcel/config-rsc` in your `.parcelrc` instead of `@parcel/config-default`:

```json
{
  "extends": "@parcel/config-rsc"
}
```

Your targets no longer need the `react-server` context, and Server Components now work in Bun, Deno, and Cloudflare Workers as well as Node.js. If you're already using Server Components, see the [migration guide](../../migration/parcel-2.md#react-server-components) for the other changes you may need to make.

## Try it out

Install `parcel@next` to try out Parcel 3 alpha 6. If you're interested in building a framework, or adding support for Parcel to an existing one, the new [Building a framework](../../recipes/framework.md) guide goes from an empty folder to a small React framework with routing, server rendering, server functions, pre-rendering, and deployment. All of the new plugin types can be written in JavaScript, Rust, Go, or Swift.

We'd love to work with framework authors to find out what else you need. Please send your feedback on [GitHub](https://github.com/parcel-bundler/parcel/issues).
