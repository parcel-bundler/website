<header>
  <h1>Authoring Plugins</h1>
  <p class="summary">
    <span>What to keep in mind when authoring a plugin</span>
  </p>
</header>

## Plugin APIs

There are several different types of plugins. They all look very similar, but
are kept separate so we can have strict contracts on what each one is allowed
to do.

There are some rules that should be followed across every type of plugin:

- **Stateless** — Avoid any kind of state, it will likely be the source of bugs
  for your users. For example, the same transform may exist in multiple
  separate workers which are not allowed to communicate with one another, state
  will not work as expected.
- **Pure** — Given the same input, a plugin must produce the same output, and
  you must not have any observable side effects, or implicit dependencies.
  Otherwise Parcel's incremental rebuilds will break and your users will be sad.

The plugin APIs all follow a common shape:

```js
import { NameOfPluginType } from "@parcel/plugin";

export default new NameOfPluginType({
  async methodName(opts: JSONObject): Promise<JSONObject> {
    return result;
  },
});
```

Each method of a plugin is an async function that:

- Accept a strictly validated `opts` object.
- Return a strictly validated `result` object.

Methods may also return their result directly rather than a promise.

If something you need is not being passed through `opts`, please come talk to
the Parcel team about it. Avoid trying to get information yourself from other
sources, especially from the file system.

Plugins can also be written in Rust, Go, Swift, or any other language that can produce a shared library with a C ABI. See [Native plugins](native-plugins.md) for details.

## JavaScript runtime

JavaScript plugins do not run in Node.js. Parcel includes an embedded JavaScript engine ([QuickJS](https://bellard.org/quickjs/)), and runs plugins inside it on each of its worker threads. This means you don't need Node installed to use JavaScript plugins, but there are some differences to be aware of.

Parcel emulates the subset of Node's built-in modules that plugins and the compilers they wrap commonly need: `assert`, `buffer`, `console`, `constants`, `crypto`, `events`, `fs`, `fs/promises`, `module`, `os`, `path`, `process`, `punycode`, `querystring`, `stream`, `string_decoder`, `tty`, `url`, `util`, `vm`, and `zlib`. Each may also be imported with the `node:` prefix. Globals such as `process`, `Buffer`, `URL`, `URLSearchParams`, `TextEncoder`, `TextDecoder`, `atob`, `btoa`, `structuredClone`, and `crypto` are available as well.

Some things are not supported:

- There is no network access, no child processes or worker threads, and no timers such as `setTimeout`.
- Native Node addons (`.node` files) cannot be loaded.

npm dependencies of your plugin are loaded from `node_modules` as usual, as long as they only use the supported APIs.

<!-- TODO(v3): the list of builtins/limitations was taken from crates/plugin-js/src/cjs.rs (BUILTIN_MODULES), fs.rs (FS_EXPORTS) and lib.rs (globals). Confirm which limitations are permanent vs. not implemented yet (e.g. timers, fs writes for reporters). -->

## Module formats

Parcel supports plugins written as either CommonJS or ES modules. The module format of a plugin is determined from either the file extension of the resolved module, or from its `package.json`. Use the `.mjs` extension for ES module plugins, and either `.cjs` or `.js` for CommonJS. If `"type": "module"` is declared in the plugin's `package.json`, the `.js` extension is treated as ESM instead of CommonJS. This behavior matches how Node.js loads modules.

Plugins can also be written in TypeScript. Files with a `.ts` or `.tsx` extension are loaded directly, with their types stripped, so a local plugin does not need to be compiled first. The `@parcel/plugin` package includes TypeScript types for all of the plugin APIs.

<!-- TODO(v3): published plugins in packages-v3 are compiled from src/*.ts to lib/*.js. Decide whether to recommend shipping compiled JS (faster startup, no transpile per thread) over shipping .ts. -->

## Configuration

Plugins can accept configuration from the user's project. This is specified in the `.parcelrc` file, by using an object with `plugin` and `config` properties in place of the plugin name:

<code-sample>
<code-file name=".parcelrc">

```json
{
  "extends": "@parcel/config-default",
  "transformers": {
    "*.svg": [
      {
        "plugin": "parcel-transformer-foo",
        "config": {
          "bar": true
        }
      }
    ]
  }
}
```

</code-file>
</code-sample>

The config is passed to every plugin method as the `config` option. It is `undefined` if no config was provided.

```javascript
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset, config}) {
    if (config?.bar) {
      // ...
    }
  },
});
```

Because the same plugin may appear multiple times in a `.parcelrc` with different configuration, avoid storing config in module-level state.

### Invalidation

Many plugins read other files from the file system, in addition to the input they receive. Parcel tracks these files so that it can re-run the plugin when they change.

Every method of a JavaScript plugin that returns a result receives an `fs` object. It has the same API as the methods of the Node [`fs`](https://nodejs.org/api/fs.html) module that read files, including `fs.promises`. When a file that was read using `fs` changes, Parcel only updates the results that depend on it. The same is true when a file that was checked for (e.g. using `fs.existsSync`) is created or deleted, or when a new file matches a glob passed to `fs.globSync`.

```javascript
import {Transformer} from '@parcel/plugin';
import path from 'path';

export default new Transformer({
  async transform({asset, options, fs}) {
    let banner = fs.readFileSync(
      path.join(options.projectRoot, 'banner.txt'),
      'utf8',
    );
    asset.setCode(`/* ${banner} */\n${asset.getCode()}`);
  },
});
```

In the above example, changing `banner.txt` runs the transformer again for the assets that it applies to, but does not affect the rest of the build. What is updated depends on the type of plugin:

- **[Transformers](transformer.md) and [Resolvers](resolver.md)** – The asset is transformed again, and its dependencies are resolved again.
- **[Namers](namer.md), [Linkers](linker.md), and [Optimizers](optimizer.md)** – Bundles are named, linked, and packaged again, without re-running transformers.
- **[Entry resolvers](entry-resolver.md)** – Entries are resolved again, and the whole project is rebuilt.

The `fs` object can only be used during the call that it was passed to. Avoid storing anything derived from a file that was read this way in module-level state, because Parcel won't know that later results depend on it.

Some plugins wrap a compiler or tool that reads files itself (e.g. Babel's `babel.config.json`). Parcel also tracks the files that JavaScript plugins and their dependencies read using the Node `fs` module, along with their own source files. However, since these could be cached by the plugin, Parcel rebuilds the whole project when one of them changes. Prefer the `fs` object when you have the choice. Some tools also accept a custom file system to read from.

When a transformer needs to resolve a dependency itself (e.g. to inline an imported file), use the `resolve` function passed to `transform`. This resolves a specifier using the resolvers configured in `.parcelrc`, exactly as a dependency of the asset would be, and only invalidates the asset being transformed when the result would change. Like a dependency, it accepts an `importType` option describing how the file will be used. A file resolved as `javascript` (the default) must have a transformer that turns it into JavaScript, so pass `importType: 'url'` to resolve any file, e.g. one you will read yourself. It returns `{filePath, pipeline, query, sideEffects}`, `{isExternal: true}` or `{isExcluded: true}`, or `null` when no resolver resolves the specifier, and rejects with the resolvers' diagnostics when one fails.

```javascript
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset, resolve, fs}) {
    let {filePath} = await resolve(asset.filePath, './included.txt', {
      importType: 'url',
    });
    let contents = fs.readFileSync(filePath, 'utf8');
    // ...
  },
});
```

## Naming

All plugins must follow a naming system:

<div style="font-size: 0.9em">

|                 | Official package                | Community packages             | Private company/scoped team packages    |
| --------------- | ------------------------------- | ------------------------------ | --------------------------------------- |
| Configs         | `@parcel/config-{name}`         | `parcel-config-{name}`         | `@scope/parcel-config[-{name}]`         |
| Entry resolvers | `@parcel/entry-resolver-{name}` | `parcel-entry-resolver-{name}` | `@scope/parcel-entry-resolver[-{name}]` |
| Resolvers       | `@parcel/resolver-{name}`       | `parcel-resolver-{name}`       | `@scope/parcel-resolver[-{name}]`       |
| Transformers    | `@parcel/transformer-{name}`    | `parcel-transformer-{name}`    | `@scope/parcel-transformer[-{name}]`    |
| Namers          | `@parcel/namer-{name}`          | `parcel-namer-{name}`          | `@scope/parcel-namer[-{name}]`          |
| Linkers         | `@parcel/linker-{name}`         | `parcel-linker-{name}`         | `@scope/parcel-linker[-{name}]`         |
| Optimizers      | `@parcel/optimizer-{name}`      | `parcel-optimizer-{name}`      | `@scope/parcel-optimizer[-{name}]`      |
| Reporters       | `@parcel/reporter-{name}`       | `parcel-reporter-{name}`       | `@scope/parcel-reporter[-{name}]`       |

</div>

The `{name}` must be descriptive and directly related to the purpose of the
package. Someone should be able to have an idea of what the package does simply
by reading the name in a `.parcelrc` or `package.json#devDependencies`.

```
parcel-transformer-posthtml
parcel-optimizer-svgo
parcel-reporter-graph-visualizer
```

If your plugin adds support for a specific tool, please use the name of the
tool.

```
parcel-transformer-es6 (bad)
parcel-transformer-babel (good)
```

If your plugin is a reimplementation of something that exists, try naming it
something that explains why it is a separate:

```
parcel-transformer-better-typescript (bad)
parcel-transformer-typescript-server (good)
```

We ask that community members work together and when forks happen to try and
resolve them. If someone made a better version of your plugin, please consider
giving the better package name over, have them make a major version bump, and
redirect people to the new tool.

See [Local plugins](../features/plugins.md#local-plugins) for recommendations on using
plugins in your project without publishing them.

## Versioning

You must follow semantic versioning (to the best of your ability). No, it's not
the perfect system, but it's the best one we have and people do depend on it.

If plugin authors intentionally don't follow semantic versioning, Parcel may
start warning users that they should be locking down the version number for
your plugin.

## Engines

You must specify a `package.json#engines.parcel` field with the version range
of Parcel that your plugin supports:

```json
{
  "name": "parcel-transformer-imagemin",
  "engines": {
    "parcel": "^3.0.0-0"
  }
}
```

If you do not specify this field, Parcel will output a warning:

```
Warning: The plugin "parcel-transformer-typescript" needs to specify a
`package.json#engines.parcel` field with the supported Parcel version range.
```

If you do specify the parcel engine field and the user is using an incompatible
version of Parcel, they will see an error:

```
Error: The plugin "parcel-transformer-typescript" is not compatible with the
current version of Parcel. Requires "2.x" but the current version is "3.0.0".
```

Parcel uses npm's semver rules to match version ranges. Prerelease versions of
Parcel (e.g. `3.0.0-alpha.1`) only match ranges that include a prerelease, so use
`^3.0.0-0` rather than `^3.0.0` or `3.x` to support them.

Native plugins are also checked against the ABI version declared in their
`parcel.abi` field. See [Native plugins](native-plugins.md#publishing)
for details.
