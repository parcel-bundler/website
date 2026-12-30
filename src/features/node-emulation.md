# Node Emulation

Parcel includes several features that emulate the Node.js API. This allows many modules on npm that were originally written for Node to also work in the browser. In addition, many browser modules have also adopted Node.js-based APIs for things like environment variables.

## Environment Variables

Parcel supports inlining environment variables in JavaScript. This can be used to determine the build environment (e.g. development, staging, production), inject API keys, etc.

To access an environment variable, read the corresponding property from the `process.env` object.

```js
if (process.env.NODE_ENV === 'development') {
  console.log('Happy developing!');
}
```

You can also use destructuring syntax to access multiple properties at once.

```js
let {NODE_ENV, API_TOKEN} = process.env;
```

Accessing `process.env` in any non-static ways (e.g. dynamic property lookups) is not supported.

In code that runs on a server, `process.env` is not replaced. Variables are read when your server runs, so you can change them without rebuilding. The exception is `process.env.NODE_ENV`, which is still replaced at build time. Use [`import.meta.env`](#import.meta.env) to replace a variable at build time in server code.

### `import.meta.env`

Environment variables can also be accessed using `import.meta.env` in ES modules. This works the same way as `process.env`, but it is always replaced at build time, including in code that runs on a server.

```js
console.log(import.meta.env.API_URL);
```

Several built-in values are also available:

- `import.meta.env.MODE` – `"development"` or `"production"`.
- `import.meta.env.DEV` – Whether the code is built in development mode.
- `import.meta.env.PROD` – Whether the code is built in production mode.
- `import.meta.env.SSR` – Whether the code is built for a server environment.
- `import.meta.env.BASE_URL` – The public URL of the [target](targets.md), always ending with a slash. The default is `/`.

Variables that aren't defined are replaced with `undefined`. When the `import.meta.env` object is used as a whole, it only includes the built-in values, to avoid exposing secrets in your environment by accident.

You can define additional values with the [`defines`](targets.md#defines) option of a target.

### `NODE_ENV`

The `NODE_ENV` environment variable is automatically set by Parcel depending on the mode. When running `parcel build`, `NODE_ENV` is set to `production` by default, otherwise it is set to `development`. This can be overridden by setting `NODE_ENV` yourself (e.g. in your shell).

### `.env` files

Parcel supports loading environment variables defined in `.env` files in your project root. This supports `NAME=value` pairs separated by newlines. Lines starting with `#` are treated as comments. See [dotenv](https://github.com/motdotla/dotenv) for more details.

These files are only used at build time, so the variables they define are not available on `process.env` in server code. Use `import.meta.env`, or load the file when starting your server, e.g. with Node's [`--env-file`](https://nodejs.org/api/cli.html#--env-filefile) option.

<code-sample>
<code-file name=".env">

```ini
APP_NAME=test
API_KEY=12345
```

</code-file>
</code-sample>

In addition to `.env`, environment-specific overrides such as `.env.production` and `.env.development` can also be created. These are applied based on the `NODE_ENV` environment variable (including when automatically set by Parcel). Any variables that are not set in environment-specific overrides fall back to the values defined in the base `.env` file.

The `.env.local` file is also supported for local overrides of environment variables, however, it is not used when `NODE_ENV=test` so that tests produce the same result for everyone. This is also supported for environment-specific overrides, such as `.env.production.local`.

## Polyfilling & Excluding Builtin Node Modules

When targetting the browser and your code, or more likely a dependency, imports builtin Node modules such as `crypto`, `fs` or `process`, Parcel will automatically use one of the following polyfills. If no polyfill is available, then an empty module will be used instead. You can also use [aliases](dependency-resolution.md#aliases) to override these.

Polyfills are not installed automatically. If your code or a dependency uses a builtin Node module, install the corresponding npm package listed below as a dependency of your project.

| native module | npm replacement        | native module  | npm replacement     |
| ------------- | ---------------------- | -------------- | ------------------- |
| assert        | `assert`               | process        | `process`           |
| buffer        | `buffer`               | punycode       | `punycode`          |
| console       | `console-browserify`   | querystring    | `querystring-es3`   |
| constants     | `constants-browserify` | stream         | `stream-browserify` |
| crypto        | `crypto-browserify`    | string_decoder | `string_decoder`    |
| domain        | `domain-browser`       | sys            | `util`              |
| events        | `events`               | timers         | `timers-browserify` |
| http          | `stream-http`          | tty            | `tty-browserify`    |
| https         | `https-browserify`     | url            | `url`               |
| os            | `os-browserify`        | util           | `util`              |
| path          | `path-browserify`      | vm             | `vm-browserify`     |
| zlib          | `browserify-zlib`      |

## Shimming Builtin Node Globals

When targetting the browser, usages of global variables that are available in Node are replaced to not break code written for Node:

- `process` is imported automatically from the `process` module, unless it's part of a `process.browser` or `process.env.FOO` expression which is replaced by a boolean or the value of the environment variable.

- `Buffer` is imported automatically from the `buffer` module.

- `__filename` and `__dirname` are replaced by string literals of the asset's filepath (or the parent folder) relative to the project root.

- `global` is replaced with a reference to the global variable (behaving like the newer `globalThis`).

Like the builtin module polyfills above, the `process` and `buffer` packages must be installed in your project when these globals are used.

## Inlining fs.readFileSync

Calls to `fs.readFileSync` are replaced with the file's contents if the filepath is statically determinable and inside the project root.

- `fs.readFileSync(__dirname + "/file", "utf8")` – the contents of the file as a string. The "utf8", "utf-8", "hex", and "base64" encodings are supported.
- `fs.readFileSync(__dirname + "/file")` – a [Buffer](https://nodejs.org/dist/latest-v16.x/docs/api/buffer.html) object. Note that the Buffer polyfill is quite large so this may be undesired.

The `__dirname` and `__filename` variables can be used in the filename argument. String concatenation via the `+` operator and the `path.join` function may be used. Other functions, variables, or dynamic computations are not supported. Computed paths should always be absolute, and not rely on the current working directory.

<code-sample>
<code-file name="index.js">

```js/3
import fs from "fs";
import path from "path";

const data = fs.readFileSync(path.join(__dirname, "data.json"), "utf8");
console.log(data);
```

</code-file>
<code-file name="data.json">

```json
{
  "foo": "bar"
}
```

</code-file>
</code-sample>

## Disabling These Features

Inlining of [environment variables](#environment-variables) and [`readFileSync` calls](#inlining-fs.readfilesync) can be disabled by configuring `@parcel/transformer-js` in your `.parcelrc`.

<code-sample>
<code-file name=".parcelrc">

```json
{
  "extends": "@parcel/config-default",
  "transformers": {
    "*.{js,mjs,cjs,jsm,jsx,es6,ts,mts,cts,tsx,mdx}": [
      {
        "plugin": "@parcel/transformer-js",
        "config": {
          "inlineFS": false,
          "inlineEnvironment": false
        }
      }
    ]
  }
}
```

</code-file>
</code-sample>

`inlineEnvironment` can also be an array of glob strings, which allows you to filter the allowed environment variables. This is a good idea to ensure security, since third party code in node_modules can also read environment variables.

```json
{
  "extends": "@parcel/config-default",
  "transformers": {
    "*.{js,mjs,cjs,jsm,jsx,es6,ts,mts,cts,tsx,mdx}": [
      {
        "plugin": "@parcel/transformer-js",
        "config": {
          "inlineEnvironment": ["SENTRY_*"]
        }
      }
    ]
  }
}
```

By default, all environment variables except those starting with `npm_` are inlined into your source code, but only `NODE_ENV` is inlined into files in `node_modules`. When `inlineEnvironment` is configured, it applies to all files, including those in `node_modules`.
