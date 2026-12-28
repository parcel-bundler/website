# Linker

Linker plugins decide what a module sees when it imports another one, once Parcel knows how the whole app is bundled. They run after bundles are named and before they are packaged, and can replace the target of a dependency with a generated module, or generate a module that runs when a bundle starts.

This is useful when the code for an import depends on more than the file it refers to. For example, a framework might replace a server function imported by the browser with a function that calls the server, or list the URLs of the bundles for a page. Parcel's support for [React Server Components](../recipes/rsc.md) is implemented as a linker.

Linkers can be written in JavaScript, or as [native plugins](native-plugins.md) in Rust, Go, or Swift. Choose a language above any example to switch the examples and API names throughout the page.

## Example

This example allows code running in the browser to import functions from `*.server.js` files. Rather than including the server code in the browser bundle, each function is replaced with one that calls the server. Linkers run in a pipeline until one of them returns a module for the dependency. Returning <api-name js="null" rust="None" go="nil" swift="nil"></api-name> allows the next linker to handle it. See [Linkers](../features/plugins.md#linkers) in the Parcel configuration docs for details on how this works.

<code-tabs>

```javascript
import {Linker, assetId, code} from '@parcel/plugin';

export default new Linker({
  link({dependency, importer, bundleGraph}) {
    let target = bundleGraph.getResolvedAsset(dependency);
    if (
      !importer.target.isBrowser() ||
      !target.filePath.endsWith('.server.js')
    ) {
      // Let the next linker in the pipeline handle
      // this dependency.
      return null;
    }

    // Replace each function with one that calls the server.
    let exports = {};
    let symbols = bundleGraph.getDependencySymbols(dependency);
    for (let {name, asset, exportName} of symbols) {
      let key = JSON.stringify(exportName);
      exports[name] =
        code`(...args) => callServer(${assetId(asset)}, ${key}, args)`;
    }

    return {exports};
  },
});
```

```rust
use std::collections::BTreeMap;

use parcel_plugin::{
  BundleGraph, Config, Diagnostic, Environment, GeneratedCode, GeneratedModule, LinkDependency,
  Options, Plugin, register_plugin,
};

struct MyLinker;

impl Plugin for MyLinker {
  fn new(_config: &Config, _options: &Options) -> Result<Self, Diagnostic> {
    Ok(MyLinker)
  }

  fn link(
    &self,
    dependency: &LinkDependency,
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Option<GeneratedModule>, Diagnostic> {
    let target = bundle_graph
      .dependency_resolution(dependency.importer, dependency.dependency_index)
      .asset();
    let (Some(importer), Some(target)) = (
      bundle_graph.asset(dependency.importer),
      target.and_then(|target| bundle_graph.asset(target)),
    ) else {
      return Ok(None);
    };
    if importer.target().environment() != Environment::Browser
      || !target.file_path().to_string_lossy().ends_with(".server.js")
    {
      // Let the next linker in the pipeline handle
      // this dependency.
      return Ok(None);
    }

    // Replace each function with one that calls the server.
    let mut exports = BTreeMap::new();
    for symbol in
      bundle_graph.dependency_symbols(dependency.importer, dependency.dependency_index)
    {
      if let Some((asset, export_name)) = symbol.resolved {
        let mut code = GeneratedCode::new();
        code
          .push_str("(...args) => callServer(")
          .asset_id(asset)
          .push_str(&format!(", {export_name:?}, args)"));
        exports.insert(symbol.name, code);
      }
    }

    Ok(Some(GeneratedModule::from_exports(exports)))
  }
}

register_plugin!(MyLinker);
```

```go
package main

import (
	"fmt"
	"strings"

	parcel "github.com/parcel-bundler/parcel/plugin-go/v3"
)

type MyLinker struct{}

func (l *MyLinker) Link(bundleGraph *parcel.BundleGraph, dependency *parcel.LinkDependency, _ *parcel.Options) (*parcel.GeneratedModule, error) {
	importer, ok := bundleGraph.Asset(dependency.Importer)
	if !ok || importer.Target().Environment() != parcel.EnvironmentBrowser {
		return nil, nil
	}
	resolution := bundleGraph.DependencyResolution(dependency.Importer, dependency.DependencyIndex)
	target, ok := bundleGraph.Asset(resolution.Asset)
	if !ok || !strings.HasSuffix(target.FilePath(), ".server.js") {
		// Let the next linker in the pipeline handle
		// this dependency.
		return nil, nil
	}

	// Replace each function with one that calls the server.
	exports := map[string]*parcel.GeneratedCode{}
	for _, symbol := range bundleGraph.DependencySymbols(dependency.Importer, dependency.DependencyIndex) {
		code := &parcel.GeneratedCode{}
		code.WriteString("(...args) => callServer(")
		code.WriteAssetID(symbol.Asset)
		fmt.Fprintf(code, ", %q, args)", symbol.ExportName)
		exports[symbol.Name] = code
	}

	return &parcel.GeneratedModule{Exports: exports}, nil
}

func init() {
	parcel.RegisterPlugin(func(_ *parcel.Config, _ *parcel.Options) (any, error) {
		return &MyLinker{}, nil
	})
}

func main() {}
```

```swift
import ParcelPlugin

struct MyLinker: Linker {
  init(config: NoConfig, context: InitContext) {}

  func link(_ dependency: LinkDependency, in bundleGraph: BundleGraph, options: Options)
    async throws -> GeneratedModule?
  {
    let resolution = bundleGraph.resolution(
      ofDependency: dependency.dependencyIndex, of: dependency.importer)
    guard let importer = bundleGraph.asset(at: dependency.importer),
      let target = resolution.asset.flatMap(bundleGraph.asset(at:)),
      importer.target.environment == .browser,
      target.filePath.hasSuffix(".server.js")
    else {
      // Let the next linker in the pipeline handle
      // this dependency.
      return nil
    }

    // Replace each function with one that calls the server.
    var exports: [String: GeneratedCode] = [:]
    for symbol in bundleGraph.symbols(
      ofDependency: dependency.dependencyIndex, of: dependency.importer)
    {
      guard let asset = symbol.asset else { continue }
      exports[symbol.name] =
        "(...args) => callServer(\(assetID: asset), \"\(symbol.exportName)\", args)"
    }

    return GeneratedModule(exports: exports)
  }
}

#parcelPlugin(MyLinker.self)
```

</code-tabs>

See [Native plugins](native-plugins.md) for how to build native plugins and use them in a project. The rest of the examples on this page omit the setup code.

<api-name js="link" rust="link" go="Link" swift="link(_:in:options:)"></api-name> is called for every dependency in the app that resolves to an asset, so it should return quickly for the ones it doesn't handle. The bundle that the dependency loads is also available as <api-name js="bundle" rust="dependency.bundle" go="dependency.Bundle" swift="dependency.bundle"></api-name>, if it's different from the bundle containing the importer.

<p-note>

**Note**: Linkers only run when building apps. [Library targets](../features/targets.md#library-targets) output a separate file for each module without a runtime to load generated ones.

</p-note>

## Symbols

A generated module replaces everything that the importer uses from the dependency. <api-name js="bundleGraph.getDependencySymbols(dependency)" rust="bundle_graph.dependency_symbols()" go="bundleGraph.DependencySymbols()" swift="bundleGraph.symbols(ofDependency:of:)"></api-name> returns these symbols, along with where each one comes from:

- <api-name js="name" rust="name" go="Name" swift="name"></api-name> – The name that the importer uses, e.g. `x` in `import {x as y} from './z.js'`.
- <api-name js="asset" rust="resolved.0" go="Asset" swift="asset"></api-name> – The asset that contains the symbol. If the imported file only re-exports it from another file, this is the other file. This is <api-name js="undefined" rust="None" go="parcel.InvalidAssetIndex" swift="nil"></api-name> if the symbol doesn't exist.
- <api-name js="exportName" rust="resolved.1" go="ExportName" swift="exportName"></api-name> – The name of the symbol in that asset, which may be different if it was renamed.

This means that a linker can handle symbols no matter how they are imported. When a module only imports some of the symbols that the linker handles, use <api-name js="importSymbol" rust="import_symbol" go="WriteImportSymbol" swift="\(importSymbol:from:)"></api-name> to pass the others through unchanged. Any that are missing from <api-name js="exports" rust="exports" go="Exports" swift="exports"></api-name> will be `undefined` in the importer.

This example wraps the functions in `*.action.js` files to log each time they are called.

<code-tabs>

```javascript
import {Linker, code, importSymbol} from '@parcel/plugin';

export default new Linker({
  link({dependency, bundleGraph}) {
    let hasActions = false;
    let exports = {};
    let symbols = bundleGraph.getDependencySymbols(dependency);
    for (let {name, asset, exportName} of symbols) {
      if (!asset) {
        continue;
      }

      let value = importSymbol(asset, exportName);
      if (asset.filePath.endsWith('.action.js')) {
        hasActions = true;
        exports[name] = code`log(${JSON.stringify(exportName)}, ${value})`;
      } else {
        exports[name] = code`${value}`;
      }
    }

    if (!hasActions) {
      return null;
    }

    return {
      code: code`
        function log(name, fn) {
          return (...args) => {
            console.log('Called ' + name);
            return fn(...args);
          };
        }
      `,
      exports,
    };
  },
});
```

```rust
const LOG: &str = "
function log(name, fn) {
  return (...args) => {
    console.log('Called ' + name);
    return fn(...args);
  };
}
";

impl Plugin for MyLinker {
  fn link(
    &self,
    dependency: &LinkDependency,
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Option<GeneratedModule>, Diagnostic> {
    let mut has_actions = false;
    let mut module = GeneratedModule::default();
    for symbol in
      bundle_graph.dependency_symbols(dependency.importer, dependency.dependency_index)
    {
      let Some((asset, export_name)) = symbol.resolved else {
        continue;
      };

      let mut code = GeneratedCode::new();
      if bundle_graph.asset(asset).is_some_and(|asset| {
        (asset.file_path().to_string_lossy()).ends_with(".action.js")
      }) {
        has_actions = true;
        code
          .push_str(&format!("log({export_name:?}, "))
          .import_symbol(asset, &export_name)
          .push_str(")");
      } else {
        code.import_symbol(asset, &export_name);
      }
      module.exports.insert(symbol.name, code);
    }

    if !has_actions {
      return Ok(None);
    }

    module.code.push_str(LOG);
    Ok(Some(module))
  }
}
```

```go
const log = `
function log(name, fn) {
  return (...args) => {
    console.log('Called ' + name);
    return fn(...args);
  };
}
`

func (l *MyLinker) Link(bundleGraph *parcel.BundleGraph, dependency *parcel.LinkDependency, _ *parcel.Options) (*parcel.GeneratedModule, error) {
	hasActions := false
	exports := map[string]*parcel.GeneratedCode{}
	for _, symbol := range bundleGraph.DependencySymbols(dependency.Importer, dependency.DependencyIndex) {
		asset, ok := bundleGraph.Asset(symbol.Asset)
		if !ok {
			continue
		}

		code := &parcel.GeneratedCode{}
		if strings.HasSuffix(asset.FilePath(), ".action.js") {
			hasActions = true
			fmt.Fprintf(code, "log(%q, ", symbol.ExportName)
			code.WriteImportSymbol(symbol.Asset, symbol.ExportName)
			code.WriteString(")")
		} else {
			code.WriteImportSymbol(symbol.Asset, symbol.ExportName)
		}
		exports[symbol.Name] = code
	}

	if !hasActions {
		return nil, nil
	}

	var code parcel.GeneratedCode
	code.WriteString(log)
	return &parcel.GeneratedModule{Code: &code, Exports: exports}, nil
}
```

```swift
struct MyLinker: Linker {
  static let log = """
    function log(name, fn) {
      return (...args) => {
        console.log('Called ' + name);
        return fn(...args);
      };
    }
    """

  func link(_ dependency: LinkDependency, in bundleGraph: BundleGraph, options: Options)
    async throws -> GeneratedModule?
  {
    var hasActions = false
    var exports: [String: GeneratedCode] = [:]
    for symbol in bundleGraph.symbols(
      ofDependency: dependency.dependencyIndex, of: dependency.importer)
    {
      guard let index = symbol.asset, let asset = bundleGraph.asset(at: index) else { continue }

      let value: GeneratedCode = "\(importSymbol: symbol.exportName, from: index)"
      if asset.filePath.hasSuffix(".action.js") {
        hasActions = true
        exports[symbol.name] = "log(\"\(symbol.exportName)\", \(value))"
      } else {
        exports[symbol.name] = value
      }
    }

    return hasActions ? GeneratedModule(GeneratedCode(Self.log), exports: exports) : nil
  }
}
```

</code-tabs>

When a dependency refers to a whole module, such as `import * as ns` or a dynamic `import()`, the symbols include all of the exports that are used anywhere in the app. If the exports of a module aren't known, such as for CommonJS, there is a single symbol named `*`. An export with this name replaces the whole module. A file that is only imported for its side effects has no symbols.

## Importing from other environments

In the example above, the `*.server.js` files must be built for the server even though they are imported from the browser. The [`env`](../languages/javascript.md#environments) import attribute does this:

```javascript
import {createPost} from './posts.server.js' with {env: 'node'};
```

Parcel builds the imported module for the environment in the attribute, in a separate bundle, and it is never loaded by the importer. Since the browser can't run code built for Node, importing it this way is a build error unless a linker handles the dependency. This ensures that server code can't end up in the browser by accident.

[Transformer](transformer.md#dependency-environments) plugins can also set the environment of a dependency they add, for example, to support a directive like `"use server"` rather than an attribute.

## Generated code

A generated module has an expression for each of its <api-name js="exports" rust="exports" go="Exports" swift="exports"></api-name>. For a dynamic `import()`, the importer gets a promise for them. It may also have <api-name js="code" rust="code" go="Code" swift="code"></api-name>, which runs first and can define things that the exports share. The code is a CommonJS module, so it can also assign to `exports` or `module.exports` itself.

The code cannot be a plain string, because it may refer to things that aren't known until the bundle containing it is packaged, such as the final name of a content hashed bundle. Instead, it is created with <api-name js="code`...`" rust="GeneratedCode" go="parcel.GeneratedCode" swift="GeneratedCode"></api-name>, along with these references:

- <api-name js="importSymbol(asset, name)" rust="code.import_symbol(asset, name)" go="code.WriteImportSymbol(asset, name)" swift="\(importSymbol: name, from: asset)"></api-name> – An expression that evaluates to a symbol exported by an asset. This works like an `import` statement. The asset runs before the generated module, and the bundle containing it is loaded if needed.
- <api-name js="requireAsset(asset)" rust="code.require(asset)" go="code.WriteRequire(asset)" swift="\(require: asset)"></api-name> – An expression that runs an asset at the point where it is evaluated, and returns an object containing its exports. Use this to load a module later, for example, when a function is called. The object only includes exports that are used elsewhere in the app.
- <api-name js="assetId(asset)" rust="code.asset_id(asset)" go="code.WriteAssetID(asset)" swift="\(assetID: asset)"></api-name> – A string literal containing the asset's id. This is the same everywhere in the build, so it can be used to refer to a module from both the browser and server.
- <api-name js="bundleUrl(bundle)" rust="code.bundle_url(bundle)" go="code.WriteBundleURL(bundle)" swift="\(bundleURL: bundle)"></api-name> – A string literal containing the bundle's public URL.
- <api-name js="bundleName(bundle)" rust="code.bundle_name(bundle)" go="code.WriteBundleName(bundle)" swift="\(bundleName: bundle)"></api-name> – A string literal containing the bundle's file name, relative to its target's dist directory.
- <api-name js="importMap(bundles)" rust="code.import_map(bundles)" go="code.WriteImportMap(bundles...)" swift="\(importMap: bundles)"></api-name> – An object literal mapping the unhashed names of content hashed bundles to their final names.
- <api-name js="quote(code)" rust="code.quote(code)" go="code.WriteQuoted(code)" swift="\(quote: code)"></api-name> – A string literal containing other generated code, e.g. the content of an inline script.

Exports that use <api-name js="importSymbol" rust="import_symbol" go="WriteImportSymbol" swift="\(importSymbol:from:)"></api-name> are evaluated the first time they are accessed, so that modules may import each other in a cycle.

Everything else is inserted as code, without escaping. To insert a string from your plugin, turn it into a string literal first, e.g. using `JSON.stringify` in JavaScript.

This example makes `import('./pages/about.js')` resolve to the URL of the page's bundle rather than loading it, along with a tag to preload it.

<code-tabs>

```javascript
import {Linker, bundleUrl, code, quote} from '@parcel/plugin';

export default new Linker({
  link({dependency, bundle, bundleGraph}) {
    let target = bundleGraph.getResolvedAsset(dependency);
    if (!bundle || !/[/\\]pages[/\\]/.test(target.filePath)) {
      return null;
    }

    let url = code`${bundleUrl(bundle)}`;
    let preload = code`${quote(code`<link rel="modulepreload" href=${url}>`)}`;
    return {exports: {url, preload}};
  },
});
```

```rust
impl Plugin for MyLinker {
  fn link(
    &self,
    dependency: &LinkDependency,
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Option<GeneratedModule>, Diagnostic> {
    let target = bundle_graph
      .dependency_resolution(dependency.importer, dependency.dependency_index)
      .asset()
      .and_then(|target| bundle_graph.asset(target));
    let (Some(target), Some(bundle)) = (target, dependency.bundle) else {
      return Ok(None);
    };
    if !target.file_path().iter().any(|name| name == "pages") {
      return Ok(None);
    }

    let mut url = GeneratedCode::new();
    url.bundle_url(bundle);

    let mut tag = GeneratedCode::new();
    tag
      .push_str("<link rel=\"modulepreload\" href=")
      .bundle_url(bundle)
      .push_str(">");
    let mut preload = GeneratedCode::new();
    preload.quote(&tag);

    Ok(Some(GeneratedModule::from_exports(BTreeMap::from([
      ("url".into(), url),
      ("preload".into(), preload),
    ]))))
  }
}
```

```go
func (l *MyLinker) Link(bundleGraph *parcel.BundleGraph, dependency *parcel.LinkDependency, _ *parcel.Options) (*parcel.GeneratedModule, error) {
	resolution := bundleGraph.DependencyResolution(dependency.Importer, dependency.DependencyIndex)
	target, ok := bundleGraph.Asset(resolution.Asset)
	if !ok || dependency.Bundle == parcel.InvalidBundleIndex ||
		filepath.Base(filepath.Dir(target.FilePath())) != "pages" {
		return nil, nil
	}

	var url, tag, preload parcel.GeneratedCode
	url.WriteBundleURL(dependency.Bundle)
	tag.WriteString(`<link rel="modulepreload" href=`)
	tag.WriteBundleURL(dependency.Bundle)
	tag.WriteString(">")
	preload.WriteQuoted(&tag)

	return &parcel.GeneratedModule{
		Exports: map[string]*parcel.GeneratedCode{"url": &url, "preload": &preload},
	}, nil
}
```

```swift
struct MyLinker: Linker {
  func link(_ dependency: LinkDependency, in bundleGraph: BundleGraph, options: Options)
    async throws -> GeneratedModule?
  {
    let resolution = bundleGraph.resolution(
      ofDependency: dependency.dependencyIndex, of: dependency.importer)
    guard let target = resolution.asset.flatMap(bundleGraph.asset(at:)),
      let bundle = dependency.bundle,
      target.filePath.contains("/pages/")
    else { return nil }

    let tag: GeneratedCode = "<link rel=\"modulepreload\" href=\(bundleURL: bundle)>"
    return GeneratedModule(exports: [
      "url": "\(bundleURL: bundle)",
      "preload": "\(quote: tag)",
    ])
  }
}
```

</code-tabs>

Interpolated values in JavaScript may also be arrays, and the `join` function combines a list of values with a separator, similar to `Array.prototype.join`.

<p-warning>

Generated code is not processed by transformers. It is not transpiled for older browsers, and dependencies written in it are not resolved, so use <api-name js="importSymbol" rust="import_symbol" go="WriteImportSymbol" swift="\(importSymbol:from:)"></api-name> or <api-name js="requireAsset" rust="require" go="WriteRequire" swift="\(require:)"></api-name> to load other modules. These must already be included in a bundle, or the build will fail. Generated code can be minified along with the rest of the bundle.

An asset that uses [top-level await](../languages/javascript.md#top-level-await) can only be loaded this way by a module that replaces a static `import`.

</p-warning>

## Running code when a bundle starts

A linker can also generate a module that runs when a bundle starts, before its entries, by implementing <api-name js="linkEntry" rust="link_entry" go="LinkEntry" swift="linkEntry(_:in:options:)"></api-name>. This is useful for setup that must happen before any other code runs. It is called once for each bundle, and may return <api-name js="null" rust="None" go="nil" swift="nil"></api-name>. If more than one linker returns a module for a bundle, all of them run.

This example registers every module that contains server functions when the server starts, so that they can be loaded by id when the browser calls them. A [transformer](transformer.md#tags) marks these modules using a tag.

<code-tabs>

```javascript
import {Linker, assetId, code, requireAsset} from '@parcel/plugin';

export default new Linker({
  linkEntry({bundle, bundleGraph}) {
    if (!bundle.isEntry || bundle.target.isBrowser()) {
      return null;
    }

    let modules = bundleGraph
      .getAssetsWithTag('server-functions')
      .map(asset => code`${assetId(asset)}: () => ${requireAsset(asset)},\n`);

    return {code: code`globalThis.serverFunctions = {${modules}};`};
  },
});
```

```rust
static SERVER_FUNCTIONS: Tag = tag!("server-functions");

impl Plugin for MyLinker {
  fn link_entry(
    &self,
    bundle: BundleIndex,
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Option<GeneratedModule>, Diagnostic> {
    let is_server_entry = bundle_graph.bundle(bundle).is_some_and(|bundle| {
      bundle.has_flag(BundleFlags::ENTRY) && bundle.target().environment() == Environment::Node
    });
    if !is_server_entry {
      return Ok(None);
    }

    let mut code = GeneratedCode::new();
    code.push_str("globalThis.serverFunctions = {");
    for asset in bundle_graph.assets_tagged(SERVER_FUNCTIONS) {
      code
        .asset_id(asset.index())
        .push_str(": () => ")
        .require(asset.index())
        .push_str(",\n");
    }
    code.push_str("};");

    Ok(Some(code.into()))
  }
}
```

```go
var serverFunctions = parcel.NewTag("server-functions")

func (l *MyLinker) LinkEntry(bundleGraph *parcel.BundleGraph, index parcel.BundleIndex, _ *parcel.Options) (*parcel.GeneratedModule, error) {
	bundle, ok := bundleGraph.Bundle(index)
	if !ok || !bundle.HasFlag(parcel.BundleFlagEntry) ||
		bundle.Target().Environment() != parcel.EnvironmentNode {
		return nil, nil
	}

	var code parcel.GeneratedCode
	code.WriteString("globalThis.serverFunctions = {")
	for _, asset := range bundleGraph.AssetsTagged(serverFunctions) {
		code.WriteAssetID(asset.Index())
		code.WriteString(": () => ")
		code.WriteRequire(asset.Index())
		code.WriteString(",\n")
	}
	code.WriteString("};")

	return &parcel.GeneratedModule{Code: &code}, nil
}
```

```swift
struct MyLinker: Linker {
  static let serverFunctions = Tag("server-functions")

  func linkEntry(_ bundle: BundleIndex, in bundleGraph: BundleGraph, options: Options)
    async throws -> GeneratedModule?
  {
    guard let bundle = bundleGraph.bundle(at: bundle),
      bundle.flags.contains(.entry), bundle.target.environment == .node
    else { return nil }

    var code: GeneratedCode = "globalThis.serverFunctions = {"
    for asset in bundleGraph.assets(tagged: Self.serverFunctions) {
      code += "\(assetID: asset.index): () => \(require: asset.index),\n"
    }
    code += "};"

    return GeneratedModule(code)
  }
}
```

</code-tabs>

## Generating other modules

Linkers replace dependencies that already refer to a module. To generate a new module from the bundle graph that your code can import, such as a manifest of all of the pages in an app, use a [Resolver](resolver.md#generating-modules-from-the-bundle-graph) plugin instead.

## Loading configuration

Configuration for a Linker plugin is specified in the user's `.parcelrc`. JavaScript plugins receive it as the `config` option of each method, and native plugins receive it as JSON when they are created. See [Configuration](authoring-plugins.md#configuration) for details, and [Loading configuration](transformer.md#loading-configuration) in the Transformer docs for an example in each language.

Linkers can also read files, using the <api-name js="fs" rust="options" go="options" swift="options"></api-name> parameter. When one of these files changes, Parcel links and packages the bundles again without re-running transformers. See [Invalidation](authoring-plugins.md#invalidation) for details.

## Relevant API

The API reference below covers JavaScript plugins. For native plugins, see the [Rust](https://github.com/parcel-bundler/parcel/tree/v3/crates/parcel-plugin), [Go](https://github.com/parcel-bundler/parcel/tree/v3/plugin-go), and [Swift](https://github.com/parcel-bundler/parcel/tree/v3/plugin-swift) SDKs.

<!-- TODO(v3): link to the generated docs for each SDK (docs.rs, pkg.go.dev, DocC) once they are published. -->

<section>
  <parcel:include src="../../api/linker.html"></parcel:include>
</section>
