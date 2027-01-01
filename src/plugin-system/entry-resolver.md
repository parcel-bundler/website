# Entry Resolver

Entry resolver plugins determine the entry points of a build. They receive the files and directories passed to the Parcel CLI, and return the entries that should be built for them, along with the [target](../features/targets.md) for each one. This allows a framework to define the structure of an app, so that running `parcel build` in a project finds everything that needs to be built without any configuration.

Entry resolvers can generate entries that don't exist on disk, and output additional files at the end of a build, such as configuration for a deployment platform.

Entry resolvers can be written in JavaScript, or as [native plugins](native-plugins.md) in Rust, Go, or Swift. Choose a language above any example to switch the examples and API names throughout the page.

## Example

An entry resolver implements one method: <api-name js="resolve" rust="resolve_entry" go="ResolveEntry" swift="resolveEntry(_:options:)"></api-name>. It receives the absolute path of a file or directory, and returns a list of entries. If no entries are passed to the CLI, the path is the current directory. Entry resolvers run in a pipeline until one of them returns a result. See [Entry resolvers](../features/plugins.md#entry-resolvers) in the Parcel configuration docs for details on how this works.

This example resolves a directory to a server in `app/server.js`. If the path is not a directory containing an app, it returns <api-name js="null" rust="None" go="nil" swift="nil"></api-name> to allow the next entry resolver in the pipeline to handle it.

<code-tabs>

```javascript
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir, fs}) {
    let server = path.join(dir, 'app/server.js');
    if (!fs.existsSync(server)) {
      // Let the next entry resolver in the pipeline
      // handle this path.
      return null;
    }

    return [
      {
        filePath: server,
        target: {environment: 'node'},
      },
    ];
  },
});
```

```rust
use parcel_plugin::{
  Config, Diagnostic, EntryOptions, Environment, FileKind, Options, Plugin, TargetOptions,
  register_plugin,
};
use std::path::Path;

struct MyEntryResolver;

impl Plugin for MyEntryResolver {
  fn new(_config: &Config, _options: &Options) -> Result<Self, Diagnostic> {
    Ok(MyEntryResolver)
  }

  fn resolve_entry(
    &self,
    dir: &Path,
    options: &Options,
  ) -> Result<Option<Vec<EntryOptions>>, Diagnostic> {
    let server = dir.join("app/server.js");
    if !options.file_kind(&server).contains(FileKind::FILE) {
      // Let the next entry resolver in the pipeline
      // handle this path.
      return Ok(None);
    }

    Ok(Some(vec![
      EntryOptions::file(server).target(TargetOptions::new(Environment::Node)),
    ]))
  }
}

register_plugin!(MyEntryResolver);
```

```go
package main

import (
	"path/filepath"

	parcel "github.com/parcel-bundler/parcel/plugin-go/v3"
)

type MyEntryResolver struct{}

func (r *MyEntryResolver) ResolveEntry(dir string, options *parcel.Options) ([]parcel.EntryOptions, error) {
	server := filepath.Join(dir, "app/server.js")
	if options.FileKind(server) == 0 {
		// Let the next entry resolver in the pipeline
		// handle this path.
		return nil, nil
	}

	return []parcel.EntryOptions{
		{
			FilePath: server,
			Target:   parcel.TargetOptions{Environment: parcel.EnvironmentNode},
		},
	}, nil
}

func init() {
	parcel.RegisterPlugin(func(_ *parcel.Config, _ *parcel.Options) (any, error) {
		return &MyEntryResolver{}, nil
	})
}

func main() {}
```

```swift
import ParcelPlugin

struct MyEntryResolver: EntryResolver {
  init(config: NoConfig, context: InitContext) {}

  func resolveEntry(_ dir: String, options: Options) async throws -> [EntryOptions]? {
    let server = "\(dir)/app/server.js"
    guard options.fileSystem.exists(server) else {
      // Let the next entry resolver in the pipeline
      // handle this path.
      return nil
    }

    return [EntryOptions(server, target: TargetOptions(.node))]
  }
}

#parcelPlugin(MyEntryResolver.self)
```

</code-tabs>

See [Native plugins](native-plugins.md) for how to build native plugins and use them in a project. The rest of the examples on this page omit the setup code.

## Targets

Each entry has a target, which describes the environment that the code will run in and where to write the output. An entry without one is built for browsers.

All of the options are optional, and similar to the [target options](../features/targets.md#target-options) in package.json:

- <api-name js="environment" rust="environment" go="Environment" swift="environment"></api-name> – The [environment](../features/targets.md#context) to build for. Defaults to a browser.
- <api-name js="outputFormat" rust="output_format" go="OutputFormat" swift="outputFormat"></api-name> – The type of module to output. The default depends on the environment, the file extension of the entry, and the `"type"` field in package.json. See [`outputFormat`](../features/targets.md#outputformat).
- <api-name js="engines" rust="engines" go="Engines" swift="engines"></api-name> – The minimum versions of the engines to support. Defaults to the `engines` and `browserslist` fields in package.json. JavaScript plugins may use semver ranges and [browserslist](https://github.com/browserslist/browserslist) queries, and native plugins provide the minimum version of each one.
- <api-name js="distDir" rust="dist_dir" go="DistDir" swift="distDir"></api-name> – The absolute path of the output directory. Defaults to the `--dist-dir` CLI option, or `dist` in the project root.
- <api-name js="publicUrl" rust="public_url" go="PublicURL" swift="publicURL"></api-name> – The URL that the output will be served from. Defaults to the `--public-url` CLI option.
- <api-name js="includeNodeModules" rust="include_node_modules" go="IncludeNodeModules" swift="includeNodeModules"></api-name> – Whether to bundle `node_modules`. Defaults to true. JavaScript plugins may also specify a list or object of packages. See [`includeNodeModules`](../features/targets.md#includenodemodules).
- <api-name js="shouldOptimize" rust="should_optimize" go="ShouldOptimize" swift="shouldOptimize"></api-name> – Whether to optimize the output. By default, this depends on the mode and the `--optimize` and `--no-optimize` CLI options.
- <api-name js="defines" rust="define(name, value)" go="Defines" swift="defines"></api-name> – Global variables to replace with constants. See [Defines](#defines) below.
- <api-name js="conditions" rust="conditions" go="Conditions" swift="conditions"></api-name> – Additional [conditions](../features/dependency-resolution.md#conditional-exports) to resolve `exports` in package.json with. In native plugins, conditions without a built-in flag are set using <api-name rust="custom_condition(name)" go="CustomConditions" swift="customConditions"></api-name>.
- <api-name js="isomorphic" rust="isomorphic()" go="IsIsomorphic" swift="isIsomorphic"></api-name> – Whether servers also run the code built for this browser target, e.g. to render components to HTML. See [`isomorphic`](../features/targets.md#isomorphic).
- <api-name js="environments" rust="environment_target(target)" go="Environments" swift="environments"></api-name> – The targets of code that runs in other environments. See below.

The values of the CLI options are available to plugins as <api-name js="options.defaultTargetOptions" rust="options.dist_dir()" go="options.DistDir()" swift="options.distDir"></api-name>, in case your plugin needs to use them to compute other options.

### Other environments

The code for an entry might depend on code that runs in a different environment. For example, a server may [import the client code](../languages/javascript.md#environments) for a page to get its URL. Parcel builds this code for a target based on the target of the entry. Use the <api-name js="environments" rust="environment_target" go="Environments" swift="environments"></api-name> option to customize it.

This example builds a server into the `dist` folder, and the code it loads in the browser into `dist/client`, which will be served from the `/static/` path.

<code-tabs>

```javascript/10-14
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir}) {
    return [
      {
        filePath: path.join(dir, 'app/server.js'),
        target: {
          environment: 'node',
          environments: {
            browser: {
              distDir: path.join(dir, 'dist/client'),
              publicUrl: '/static/',
            },
          },
        },
      },
    ];
  },
});
```

```rust/6-10
impl Plugin for MyEntryResolver {
  fn resolve_entry(
    &self,
    dir: &Path,
    _options: &Options,
  ) -> Result<Option<Vec<EntryOptions>>, Diagnostic> {
    let target = TargetOptions::new(Environment::Node).environment_target(
      TargetOptions::new(Environment::Browser)
        .dist_dir(dir.join("dist/client"))
        .public_url("/static/"),
    );

    Ok(Some(vec![
      EntryOptions::file(dir.join("app/server.js")).target(target),
    ]))
  }
}
```

```go/6-10
func (r *MyEntryResolver) ResolveEntry(dir string, _ *parcel.Options) ([]parcel.EntryOptions, error) {
	return []parcel.EntryOptions{
		{
			FilePath: filepath.Join(dir, "app/server.js"),
			Target: parcel.TargetOptions{
				Environment: parcel.EnvironmentNode,
				Environments: []parcel.TargetOptions{{
					Environment: parcel.EnvironmentBrowser,
					DistDir:     filepath.Join(dir, "dist/client"),
					PublicURL:   parcel.Ptr("/static/"),
				}},
			},
		},
	}, nil
}
```

```swift/4-9
struct MyEntryResolver: EntryResolver {
  func resolveEntry(_ dir: String, options: Options) async throws -> [EntryOptions]? {
    let target = TargetOptions(
      .node,
      environments: [
        TargetOptions(
          .browser,
          distDir: "\(dir)/dist/client",
          publicURL: "/static/")
      ])

    return [EntryOptions("\(dir)/app/server.js", target: target)]
  }
}
```

</code-tabs>

Options that aren't specified are inherited from the entry's target, except where they don't make sense in the other environment. For example, browser code is always output as ES modules by default, and includes its `node_modules`.

### Defines

Defines replace global variables with constant values at build time. This is useful to pass options from your plugin's configuration to your framework's runtime code. Each key is the name of a global variable (e.g. `__DEV__`), or a path starting with one or with `import.meta` (e.g. `process.env.API_URL` or `import.meta.env.API_URL`). The value is a string containing the JavaScript expression to replace it with. Use `JSON.stringify` to define a string.

<code-tabs>

```javascript/7-10
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir, config, options}) {
    let target = {
      environment: 'node',
      defines: {
        __DEV__: String(options.mode === 'development'),
        __BASE_PATH__: JSON.stringify(config?.basePath ?? '/'),
      },
    };

    return [{filePath: path.join(dir, 'app/server.js'), target}];
  },
});
```

```rust/8-9
impl Plugin for MyEntryResolver {
  fn resolve_entry(
    &self,
    dir: &Path,
    options: &Options,
  ) -> Result<Option<Vec<EntryOptions>>, Diagnostic> {
    let is_dev = options.mode() == BuildMode::Development;
    let target = TargetOptions::new(Environment::Node)
      .define("__DEV__", is_dev.to_string())
      .define("__BASE_PATH__", format!("{:?}", self.base_path));

    Ok(Some(vec![
      EntryOptions::file(dir.join("app/server.js")).target(target),
    ]))
  }
}
```

```go/3-6
func (r *MyEntryResolver) ResolveEntry(dir string, options *parcel.Options) ([]parcel.EntryOptions, error) {
	target := parcel.TargetOptions{
		Environment: parcel.EnvironmentNode,
		Defines: map[string]string{
			"__DEV__":       strconv.FormatBool(options.Mode() == parcel.BuildModeDevelopment),
			"__BASE_PATH__": strconv.Quote(r.BasePath),
		},
	}

	return []parcel.EntryOptions{
		{FilePath: filepath.Join(dir, "app/server.js"), Target: target},
	}, nil
}
```

```swift/4-7
struct MyEntryResolver: EntryResolver {
  func resolveEntry(_ dir: String, options: Options) async throws -> [EntryOptions]? {
    let target = TargetOptions(
      .node,
      defines: [
        "__DEV__": "\(options.mode == .development)",
        "__BASE_PATH__": "\"\(basePath)\"",
      ])

    return [EntryOptions("\(dir)/app/server.js", target: target)]
  }
}
```

</code-tabs>

Defines are replaced in all of the code built for the target, including `node_modules`. Variables declared in the code with the same name are left alone. When optimization is enabled, code that can never run as a result is removed, such as the contents of `if (__DEV__) {}` when `__DEV__` is `false`.

Code in other environments inherits the defines of the entry's target, unless its own target in <api-name js="environments" rust="environment_target" go="Environments" swift="environments"></api-name> sets them.

## Generating entries

An entry's code can be generated by the plugin, by returning it along with the file path. In this case, the file does not need to exist. The path is still used to determine the type of the entry, and to resolve its dependencies.

This example allows an app to customize its server by creating an `app/server.js` file, and otherwise generates a default one.

<code-tabs>

```javascript/10-13
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir, fs}) {
    let filePath = path.join(dir, 'app/server.js');
    return [
      {
        filePath,
        target: {environment: 'node'},
        code: fs.existsSync(filePath)
          ? undefined
          : `import {serve} from 'my-framework/server';
             serve();`,
      },
    ];
  },
});
```

```rust/9-14
impl Plugin for MyEntryResolver {
  fn resolve_entry(
    &self,
    dir: &Path,
    options: &Options,
  ) -> Result<Option<Vec<EntryOptions>>, Diagnostic> {
    let server = dir.join("app/server.js");
    let exists = options.file_kind(&server).contains(FileKind::FILE);
    let mut entry = EntryOptions::file(server).target(TargetOptions::new(Environment::Node));
    if !exists {
      entry = entry.code(
        "import {serve} from 'my-framework/server';
         serve();",
      );
    }

    Ok(Some(vec![entry]))
  }
}
```

```go/5-8
func (r *MyEntryResolver) ResolveEntry(dir string, options *parcel.Options) ([]parcel.EntryOptions, error) {
	entry := parcel.EntryOptions{
		FilePath: filepath.Join(dir, "app/server.js"),
		Target:   parcel.TargetOptions{Environment: parcel.EnvironmentNode},
	}
	if options.FileKind(entry.FilePath) == 0 {
		entry.Code = parcel.Ptr(`import {serve} from 'my-framework/server';
			serve();`)
	}

	return []parcel.EntryOptions{entry}, nil
}
```

```swift/3-9
struct MyEntryResolver: EntryResolver {
  func resolveEntry(_ dir: String, options: Options) async throws -> [EntryOptions]? {
    var entry = EntryOptions("\(dir)/app/server.js", target: TargetOptions(.node))
    if !options.fileSystem.exists(entry.filePath) {
      entry.code = .string(
        """
        import {serve} from 'my-framework/server';
        serve();
        """)
    }

    return [entry]
  }
}
```

</code-tabs>

Parcel tracks the files that entry resolvers check for. If the user creates or deletes `app/server.js` while Parcel is running, the entries are resolved again.

## Output file names

By default, the output file for an entry is named by a [Namer](namer.md) plugin. To use a specific file name instead, return its absolute path as <api-name js="distEntry" rust="dist_entry(path)" go="DistEntry" swift="distEntry"></api-name>. This is useful when other tools expect the output at a certain location.

<code-tabs>

```javascript/9
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve({path: dir}) {
    return [
      {
        filePath: path.join(dir, 'app/server.js'),
        target: {environment: 'node'},
        distEntry: path.join(dir, 'dist/index.js'),
      },
    ];
  },
});
```

```rust/9
impl Plugin for MyEntryResolver {
  fn resolve_entry(
    &self,
    dir: &Path,
    _options: &Options,
  ) -> Result<Option<Vec<EntryOptions>>, Diagnostic> {
    Ok(Some(vec![
      EntryOptions::file(dir.join("app/server.js"))
        .target(TargetOptions::new(Environment::Node))
        .dist_entry(dir.join("dist/index.js")),
    ]))
  }
}
```

```go/5
func (r *MyEntryResolver) ResolveEntry(dir string, _ *parcel.Options) ([]parcel.EntryOptions, error) {
	return []parcel.EntryOptions{
		{
			FilePath:  filepath.Join(dir, "app/server.js"),
			Target:    parcel.TargetOptions{Environment: parcel.EnvironmentNode},
			DistEntry: filepath.Join(dir, "dist/index.js"),
		},
	}, nil
}
```

```swift/6
struct MyEntryResolver: EntryResolver {
  func resolveEntry(_ dir: String, options: Options) async throws -> [EntryOptions]? {
    [
      EntryOptions(
        "\(dir)/app/server.js",
        target: TargetOptions(.node),
        distEntry: "\(dir)/dist/index.js")
    ]
  }
}
```

</code-tabs>

## Generating output files

Entry resolvers can also write additional files based on the results of the build, by implementing <api-name js="generateOutputs" rust="generate_outputs" go="GenerateOutputs" swift="generateOutputs(for:in:options:)"></api-name>. For example, a framework might generate the configuration that a deployment platform needs to run the server and find its static assets. This method is called once per build, after all of the bundles are written, so their final names are known. It receives the entries that your plugin resolved, in the order it returned them. Each one includes the path that was passed to the Parcel CLI, and the bundle that was built for the entry.

This example writes a JSON file next to the entry's bundle, listing the bundles that run on the server, and those that are loaded in the browser.

<code-tabs>

```javascript
import {EntryResolver} from '@parcel/plugin';
import path from 'path';

export default new EntryResolver({
  resolve() {
    // ...
  },
  generateOutputs({entries, bundleGraph}) {
    let [{bundle: entry}] = entries;
    let bundles = bundleGraph.getBundles().filter(b => b.filePath);
    let client = bundles.filter(b => b.target.isBrowser());
    let server = bundles.filter(b => !b.target.isBrowser());

    return [
      {
        filePath: path.join(entry.target.distDir, 'manifest.json'),
        contents: JSON.stringify({
          client: client.map(b => b.name),
          server: server.map(b => b.name),
        }),
      },
    ];
  },
});
```

```rust
impl Plugin for MyEntryResolver {
  fn generate_outputs(
    &self,
    entries: &[BuiltEntry],
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Vec<OutputFile>, Diagnostic> {
    let entry = bundle_graph.bundle(entries[0].bundle).unwrap();
    let mut client = Vec::new();
    let mut server = Vec::new();
    for bundle in bundle_graph.bundles() {
      let Some(name) = bundle.name() else { continue };
      match bundle.target().environment() {
        Environment::Browser => client.push(name),
        _ => server.push(name),
      }
    }

    Ok(vec![OutputFile::new(
      entry.target().dist_dir().join("manifest.json"),
      serde_json::json!({"client": client, "server": server}).to_string(),
    )])
  }
}
```

```go
func (r *MyEntryResolver) GenerateOutputs(entries []parcel.BuiltEntry, bundleGraph *parcel.BundleGraph, _ *parcel.Options) ([]parcel.OutputFile, error) {
	entry, _ := bundleGraph.Bundle(entries[0].Bundle)
	manifest := map[string][]string{}
	for _, bundle := range bundleGraph.Bundles() {
		name, ok := bundle.Name()
		if !ok {
			continue
		}
		key := "server"
		if bundle.Target().Environment() == parcel.EnvironmentBrowser {
			key = "client"
		}
		manifest[key] = append(manifest[key], name)
	}

	contents, err := json.Marshal(manifest)
	if err != nil {
		return nil, err
	}
	return []parcel.OutputFile{
		{
			Path:     filepath.Join(entry.Target().DistDir(), "manifest.json"),
			Contents: parcel.StringContent(contents),
		},
	}, nil
}
```

```swift
struct MyEntryResolver: EntryResolver {
  func generateOutputs(for entries: [BuiltEntry], in bundleGraph: BundleGraph, options: Options)
    async throws -> [OutputFile]
  {
    guard let entry = bundleGraph.bundle(at: entries[0].bundle) else { return [] }
    var manifest: [String: [String]] = [:]
    for bundle in bundleGraph.bundles {
      guard let name = bundle.name else { continue }
      let key = bundle.target.environment == .browser ? "client" : "server"
      manifest[key, default: []].append(name)
    }

    let contents = try JSONEncoder().encode(manifest)
    return [
      OutputFile(path: "\(entry.target.distDir)/manifest.json", contents: .bytes([UInt8](contents)))
    ]
  }
}
```

</code-tabs>

The files are updated on each rebuild when their contents change, and deleted if the plugin no longer returns them.

<p-note>

**Note**: Generated files are not processed by Parcel. If your code needs to import a generated module, use a [Resolver](resolver.md#virtual-modules) plugin instead.

</p-note>

## Loading configuration

Configuration for an Entry resolver plugin is specified in the user's `.parcelrc`. JavaScript plugins receive it as the `config` option of each method, and native plugins receive it as JSON when they are created. See [Configuration](authoring-plugins.md#configuration) for details, and [Loading configuration](transformer.md#loading-configuration) in the Transformer docs for an example in each language.

When a file that an entry resolver read changes, Parcel resolves the entries again and rebuilds the project. Read files with the <api-name js="fs" rust="options" go="options" swift="options"></api-name> parameter so that Parcel can track them. See [Invalidation](authoring-plugins.md#invalidation) for details.

## Relevant API

The API reference below covers JavaScript plugins. For native plugins, see the [Rust](https://github.com/parcel-bundler/parcel/tree/v3/crates/parcel-plugin), [Go](https://github.com/parcel-bundler/parcel/tree/v3/plugin-go), and [Swift](https://github.com/parcel-bundler/parcel/tree/v3/plugin-swift) SDKs.

<!-- TODO(v3): link to the generated docs for each SDK (docs.rs, pkg.go.dev, DocC) once they are published. -->

<section>
  <parcel:include src="../../api/entry-resolver.html"></parcel:include>
</section>
