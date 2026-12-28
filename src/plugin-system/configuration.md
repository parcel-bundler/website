# Configuration

Parcel configuration can be shared between projects by publishing a [`.parcelrc`](../features/plugins.md) file in a package on npm. This also allows multiple plugins to be distributed together.

## Shared configuration

This example shows how a company might distribute a shared Parcel configuration to be used between projects. It extends `@parcel/config-default` and adds several additional plugins.

<code-sample>
<code-file name="package.json">

```json
{
  "name": "@company/parcel-config",
  "main": "index.json",
  "version": "1.0.0",
  "engines": {
    "parcel": "^3.0.0-0"
  }
}
```

</code-file>
<code-file name="index.json">

```json
{
  "extends": "@parcel/config-default",
  "transformers": {
    "*.svg": ["...", "@parcel/transformer-svg-jsx"]
  },
  "namers": ["@company/parcel-namer", "..."],
  "reporters": ["...", "@company/parcel-reporter"]
}
```

</code-file>
</code-sample>

## Multi-plugin packages

In addition to sharing configuration between projects, Parcel config packages are also useful to distribute multiple plugins that are required to work together. For example, a transformer and optimizer combination may be needed for a new file format.

<p-note>

**Note**: In this case, it's best to not extend the default Parcel config and allow users of your config package to choose which default to extend from.

</p-note>

<code-sample>
<code-file name="package.json">

```json
{
  "name": "parcel-config-xyz",
  "main": "index.json",
  "version": "1.0.0",
  "engines": {
    "parcel": "^3.0.0-0"
  }
}
```

</code-file>
<code-file name="index.json">

```json
{
  "transformers": {
    "*.xyz": ["parcel-transformer-xyz"]
  },
  "optimizers": {
    "*.xyz": ["parcel-optimizer-xyz"]
  }
}
```

</code-file>
</code-sample>

Once published, users can now consume `parcel-config-xyz` in their projects by extending it in addition to the default config of their choice.

<code-sample>
<code-file name=".parcelrc">

```json
{
  "extends": ["@parcel/config-default", "parcel-config-xyz"]
}
```

</code-file>
</code-sample>

## Presets

A config package can also accept options from the user. This is called a **preset**. Presets are useful when a set of plugins should be configured together, without requiring the user to know about each plugin. For example, a framework may include an entry resolver, a resolver, and a transformer, but only expose a few options to configure them.

Users provide options using an object with `preset` and `config` properties in the `extends` field of their `.parcelrc`.

<code-sample>
<code-file name=".parcelrc">

```json
{
  "extends": {
    "preset": "my-framework/parcelrc.json",
    "config": {
      "routes": "app/routes",
      "react": {
        "compiler": true
      }
    }
  }
}
```

</code-file>
</code-sample>

In your preset, use the `configBindings` property to define which options are passed to each plugin. Each key is the location in the plugin's config to set, and each value is the location of the option in the preset's config. Both are [JSON pointers](https://www.rfc-editor.org/rfc/rfc6901), which start with a `/`, and use additional slashes to refer to nested properties.

<code-sample>
<code-file name="package.json">

```json
{
  "name": "my-framework",
  "version": "1.0.0",
  "type": "module",
  "exports": {
    "./parcelrc.json": "./parcelrc.json",
    "./entry-resolver": "./src/entry-resolver.js",
    "./resolver": "./src/resolver.js"
  },
  "engines": {
    "parcel": "^3.0.0-0"
  }
}
```

</code-file>
<code-file name="parcelrc.json">

```json/6-8,16
{
  "extends": "@parcel/config-default",
  "entryResolvers": ["my-framework/entry-resolver", "..."],
  "resolvers": [
    {
      "plugin": "my-framework/resolver",
      // Used if the option is not specified.
      "config": {"routes": "src/routes"},
      "configBindings": {"/routes": "/routes"}
    },
    "..."
  ],
  "transformers": {
    "*.{js,jsx,ts,tsx}": [
      {
        "plugin": "@parcel/transformer-js",
        "configBindings": {"/reactCompiler": "/react/compiler"}
      }
    ]
  }
}
```

</code-file>
</code-sample>

- Options are only passed to plugins that have a binding for them. In the above example, `my-framework/entry-resolver` does not receive any config.
- `config` defines the default values. If the user does not specify an option, its binding has no effect.
- An empty string refers to the whole config. `{"": ""}` passes all of the options to the plugin.
- Bindings can configure any plugin, including the ones built into Parcel. However, they do not apply to plugins that are included by `"..."`, so list the plugin by name instead, as described in [Plugin configuration](../features/plugins.md#plugin-configuration).

A preset can extend another preset in the same way. This example passes the `routes` option through, and sets another option itself.

```json
{
  "extends": {
    "preset": "my-framework/parcelrc.json",
    "config": {"platform": "node"},
    "configBindings": {"/routes": "/routes"}
  }
}
```
