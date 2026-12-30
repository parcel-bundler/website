# Transformer

Transformer plugins transform a single asset to compile it, discover dependencies, or convert it to a different format. Many transformers are wrappers around other tools such as compilers and preprocessors, and are responsible for integrating them with Parcel.

Transformers can be written in JavaScript, or as [native plugins](native-plugins.md) in Rust, Go, or Swift. Choose a language above any example to switch the examples and API names throughout the page.

## Transforming assets

A transformer implements one method: <api-name js="transform" rust="transform" go="Transform" swift="transform(_:options:)"></api-name>. It receives an asset, which represents a file. The transformer reads the asset's content, along with any associated source map ([see below](#source-maps)), transforms it in some way, and sets the compiled result back on the asset.

<code-tabs>

```javascript
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    // Retrieve the asset's source code and source map.
    let source = asset.getCode();
    let sourceMap = asset.getMap();

    // Run it through some compiler, and set the results
    // on the asset.
    let {code, map} = compile(source, sourceMap);
    asset.setCode(code, map);
  },
});
```

```rust
use parcel_plugin::{Asset, Config, Diagnostic, Options, Plugin, register_plugin};

struct MyTransformer;

impl Plugin for MyTransformer {
  fn new(_config: &Config, _options: &Options) -> Result<Self, Diagnostic> {
    Ok(MyTransformer)
  }

  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    // Retrieve the asset's source code and source map.
    let source = asset.content()?;
    let source_map = asset.source_map();

    // Run it through some compiler, and set the results
    // on the asset.
    let (code, map) = compile(&source, source_map.as_deref());
    asset.set_content_with_map(code, map);
    Ok(())
  }
}

register_plugin!(MyTransformer);
```

```go
package main

import parcel "github.com/parcel-bundler/parcel/plugin-go/v3"

type MyTransformer struct{}

func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	// Retrieve the asset's source code and source map.
	source, err := asset.Content()
	if err != nil {
		return err
	}
	sourceMap := asset.SourceMap()

	// Run it through some compiler, and set the results
	// on the asset.
	code, m := compile(source, sourceMap)
	asset.SetContentWithMap(code, m)
	return nil
}

func init() {
	parcel.RegisterPlugin(func(_ *parcel.Config, _ *parcel.Options) (any, error) {
		return &MyTransformer{}, nil
	})
}

func main() {}
```

```swift
import ParcelPlugin

struct MyTransformer: Transformer {
  init(config: NoConfig, context: InitContext) {}

  func transform(_ asset: Asset, options: Options) async throws {
    // Retrieve the asset's source code and source map.
    let source = try asset.content()
    let sourceMap = asset.sourceMap

    // Run it through some compiler, and set the results
    // on the asset.
    let (code, map) = compile(source, sourceMap)
    asset.setContent(code, sourceMap: map)
  }
}

#parcelPlugin(MyTransformer.self)
```

</code-tabs>

See [Native plugins](native-plugins.md) for how to build native plugins and use them in a project. The rest of the examples on this page omit the setup code, and only show the `transform` method.

## Loading configuration

Configuration for a Transformer plugin is specified in the user's `.parcelrc`. JavaScript plugins receive it as the `config` option of the `transform` method, and native plugins receive it as JSON when they are created. See [Configuration](authoring-plugins.md#configuration) for details, and [Native plugins](native-plugins.md#configuration) for how native plugins resolve paths in their config and read other files.

<code-tabs>

```javascript
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset, config}) {
    let prefix = config?.prefix ?? '';
    asset.setCode(prefix + asset.getCode());
  },
});
```

```rust
struct MyTransformer {
  prefix: String,
}

impl Plugin for MyTransformer {
  fn new(config: &Config, _options: &Options) -> Result<Self, Diagnostic> {
    // `config.bytes()` is empty if none was provided.
    let prefix = if config.bytes().is_empty() {
      String::new()
    } else {
      let config: serde_json::Value =
        serde_json::from_slice(config.bytes()).map_err(|e| Diagnostic::new(e.to_string()))?;
      config["prefix"].as_str().unwrap_or_default().to_owned()
    };

    Ok(MyTransformer { prefix })
  }

  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    asset.set_content(format!("{}{}", self.prefix, asset.content()?));
    Ok(())
  }
}
```

```go
type MyTransformer struct {
	Prefix string `json:"prefix"`
}

func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	content, err := asset.Content()
	if err != nil {
		return err
	}
	asset.SetContent(t.Prefix + content)
	return nil
}

func init() {
	parcel.RegisterPlugin(func(config *parcel.Config, _ *parcel.Options) (any, error) {
		t := &MyTransformer{}
		// `config.Bytes` is empty if none was provided.
		if len(config.Bytes) > 0 {
			if err := json.Unmarshal(config.Bytes, t); err != nil {
				return nil, err
			}
		}
		return t, nil
	})
}
```

```swift
struct MyTransformer: Transformer {
  // Decoded from the plugin's config using JSONDecoder.
  struct Config: Decodable {
    var prefix: String?
  }

  let prefix: String

  init(config: Config, context: InitContext) {
    prefix = config.prefix ?? ""
  }

  func transform(_ asset: Asset, options: Options) async throws {
    asset.setContent(prefix + (try asset.content()))
  }
}
```

</code-tabs>

<p-note>

**Note**: Parcel rebuilds an asset when a file its transformer read changes. JavaScript plugins should read files with the `fs` object passed to the `transform` method, which has the same API as the Node `fs` module. Native plugins must read files through the `Options` object instead (see [File system](native-plugins.md#file-system)). Use <api-name js="resolve()" rust="asset.resolve()" go="asset.Resolve()" swift="asset.resolve(_:from:)"></api-name> to resolve other files the same way Parcel resolves dependencies. See [Invalidation](authoring-plugins.md#invalidation) for details.

</p-note>

## Changing the asset type

Transformers may transform an asset from one format to another, for example from TypeScript to JavaScript. To do this, set the asset's type to the new file type (e.g. `js`) with <api-name js="asset.type" rust="asset.set_type()" go="asset.SetType()" swift="asset.type"></api-name>. The asset will then be processed by the pipeline matching the new type. See [Transformers](../features/plugins.md#transformers) in the Parcel configuration docs for details.

<code-tabs>

```javascript/8
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let code = asset.getCode();

    let result = compile(code);
    asset.type = 'js';
    asset.setCode(result);
  }
});
```

```rust/6
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let code = asset.content()?;

    let result = compile(&code);
    asset.set_type("js");
    asset.set_content(result);
    Ok(())
  }
}
```

```go/8
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	code, err := asset.Content()
	if err != nil {
		return err
	}

	result := compile(code)
	asset.SetType("js")
	asset.SetContent(result)
	return nil
}
```

```swift/6
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let code = try asset.content()

    let result = compile(code)
    asset.type = "js"
    asset.setContent(result)
  }
}
```

</code-tabs>

## The environment

Assets are associated with a target, available as <api-name js="asset.target" rust="asset.target()" go="asset.Target()" swift="asset.target"></api-name>, which describes the environment the asset should be compiled for. The same asset may be processed multiple times with different targets, for example, when building for both browsers and Node. If possible, Transformer plugins should take the target into account when compiling code to ensure that the result works in and is optimized for the target. See [Targets](../features/targets.md) for details.

<code-tabs>

```javascript/6-8
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let code = asset.getCode();

    let result = asset.target.isBrowser()
      ? compileForBrowser(code, asset.target.engines.browsers)
      : compileForNode(code, asset.target.engines.node);

    asset.setCode(result);
  }
});
```

```rust/5-9
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let code = asset.content()?;

    let target = asset.target();
    let result = match target.environment() {
      Environment::Node => compile_for_node(&code, target.engines().node),
      _ => compile_for_browser(&code, target.engines().browsers),
    };

    asset.set_content(result);
    Ok(())
  }
}
```

```go/7-13
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	code, err := asset.Content()
	if err != nil {
		return err
	}

	target := asset.Target()
	var result string
	if target.Environment() == parcel.EnvironmentNode {
		result = compileForNode(code, target.Engines().Node)
	} else {
		result = compileForBrowser(code, target.Engines().Browsers)
	}

	asset.SetContent(result)
	return nil
}
```

```swift/5-8
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let code = try asset.content()

    let target = asset.target
    let result = target.environment == .node
      ? compileForNode(code, target.engines.node)
      : compileForBrowser(code, target.engines.browsers)

    asset.setContent(result)
  }
}
```

</code-tabs>

In JavaScript, see the [`Target`](api.md#Target) API docs for details on the available properties. In native plugins, the target provides the environment, output format, source type, engines, public URL, and dist directory. JavaScript plugins receive the target's browsers as a [browserslist](https://github.com/browserslist/browserslist) query, while native plugins receive the minimum version of each browser that the query resolves to.

## Adding dependencies

In addition to transforming the contents of an asset, Transformer plugins are also responsible for discovering dependencies in the code so that they may also be processed by Parcel. Some transformers don’t need to worry about this, because another transformer will run afterward and do it (e.g. the default JavaScript transformer). If you’re adding support for a new language that doesn’t compile to one of the existing languages supported by Parcel, or otherwise introduces dependencies outside the compiled code, you’ll need to add them to the asset.

Dependencies can be added to an asset using <api-name js="asset.addDependency()" rust="asset.add_dependency()" go="asset.AddDependency()" swift="asset.addDependency()"></api-name>. The only required option is the specifier, which is a string describing the location of the dependency. The specifier type describes how the specifier should be interpreted, and defaults to ESM. See [Dependency resolution](../features/dependency-resolution.md) for details.

<code-tabs>

```javascript/8-11
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let code = asset.getCode();
    let deps = code.matchAll(/import "(.*?)"/g);

    for (let [, specifier] of deps) {
      asset.addDependency({
        specifier,
        specifierType: 'esm'
      });
    }
  }
});
```

```rust/7-9
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let code = asset.content()?;
    let deps = Regex::new(r#"import "(.*?)""#).unwrap();

    for (_, [specifier]) in deps.captures_iter(&code).map(|c| c.extract()) {
      asset.add_dependency(
        DependencyOptions::new(specifier).specifier_type(SpecifierType::Esm),
      )?;
    }
    Ok(())
  }
}
```

```go/10-13
var deps = regexp.MustCompile(`import "(.*?)"`)

func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	code, err := asset.Content()
	if err != nil {
		return err
	}

	for _, match := range deps.FindAllStringSubmatch(code, -1) {
		err := asset.AddDependency(parcel.DependencyOptions{
			Specifier:     match[1],
			SpecifierType: parcel.SpecifierTypeESM,
		})
		if err != nil {
			return err
		}
	}
	return nil
}
```

```swift/6
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let code = try asset.content()

    for match in code.matches(of: /import "(.*?)"/) {
      try asset.addDependency(String(match.1), specifierType: .esm)
    }
  }
}
```

</code-tabs>

### Influencing bundling

The way a dependency is specified can influence how it is bundled. By default, dependencies are bundled together into the same output file. The priority of a dependency can specify that it should be loaded lazily or in parallel with the asset that depends on it. For example, dynamic `import()` in JavaScript loads dependencies with lazy priority. See [Code splitting](../features/code-splitting.md).

The bundle behavior further controls how a dependency is bundled. For example, dependencies may be separated into a new bundle but inlined into the parent by setting the bundle behavior to inline. See [Bundle inlining](../features/bundle-inlining.md).

See [`DependencyOptions`](#DependencyOptions) for more details on each of the available options.

### URL dependencies

In some languages, dependencies reference other files by URL. In the compiled code, these URL references will need to be updated to point to the final bundle names. However, when an asset is being transformed, bundle names will not yet be known. Placeholders solve this, but they are currently only supported in JavaScript plugins.

`addDependency` returns a unique placeholder string for the dependency. This can be placed in the transformed asset content as a placeholder for the final bundle URL, and it will be replaced later during packaging once the URL is known.

As a shortcut, the `addURLDependency` method creates a dependency with `specifierType` and `importType` set to `url`, and `priority` set to `lazy` (to create a separate bundle).

<!-- TODO(v3): native `add_dependency` returns nothing, so native transformers have no way to get a placeholder for a URL dependency. -->

<!-- TODO(v3): placeholders are not replaced when the asset is later processed by another transformer that re-parses the code. E.g. a transformer that sets `asset.type = 'js'` and emits `import "<placeholder>"` fails with "Failed to resolve '<placeholder>'": the JS transformer collects the placeholder as a new dependency rather than matching it to the one added with addURLDependency. Tested with target/release/parcel. Only content packaged without re-parsing (or native custom content) can use placeholders today. -->

```javascript/10-11
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let code = asset.getCode();
    let result = code.replace(/import "(.*?)"/g, (m, dep) => {
      // Replace the original specifier with a placeholder.
      // This will be replaced later with the final
      // bundle URL.
      let placeholder = asset.addURLDependency(dep);
      return `import "${placeholder}"`;
    });

    asset.setCode(result);
  }
});
```

### Dependency environments

By default, dependencies are built for the same environment as the asset that contains them. Set the environment of a dependency to build it for a different one. This works the same way as the [`env`](../languages/javascript.md#environments) import attribute in JavaScript.

The import type of a dependency describes how the asset will use it. For example, a framework may need to build code that the asset never loads itself. Setting the import type to <api-name js="none" rust="ImportType::None" go="parcel.ImportTypeNone" swift=".none"></api-name> adds the file to the build without loading it.

This example adds the server version of a module to the build when it is compiled for the browser, so that a [Linker](linker.md) plugin can find it.

<code-tabs>

```javascript/6-10
import {Transformer} from '@parcel/plugin';
import path from 'path';

export default new Transformer({
  async transform({asset}) {
    if (asset.target.isBrowser()) {
      asset.addDependency({
        specifier: './' + path.basename(asset.filePath),
        env: 'node',
        importType: 'none'
      });
    }
  }
});
```

```rust/4-8
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    if asset.target().environment() == Environment::Browser {
      let name = asset.file_path().file_name().unwrap().to_string_lossy().into_owned();
      asset.add_dependency(
        DependencyOptions::new(format!("./{name}"))
          .environment(Environment::Node)
          .import_type(ImportType::None),
      )?;
    }
    Ok(())
  }
}
```

```go/4-8
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	if asset.Target().Environment() != parcel.EnvironmentBrowser {
		return nil
	}
	return asset.AddDependency(parcel.DependencyOptions{
		Specifier:   "./" + filepath.Base(asset.FilePath()),
		Environment: parcel.Ptr(parcel.EnvironmentNode),
		ImportType:  parcel.ImportTypeNone,
	})
}
```

```swift/4
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    if asset.target.environment == .browser {
      let name = URL(filePath: asset.filePath).lastPathComponent
      try asset.addDependency("./\(name)", importType: .none, environment: .node)
    }
  }
}
```

</code-tabs>

### Emitting other assets

A single file may compile to more than one type of output. For example, a component file might contain both JavaScript and CSS. In JavaScript plugins, pass the `code` option to `addDependency` to emit another asset. The type of the asset is determined from the extension of the specifier, which must be unique among the asset's dependencies, and it is processed by the matching transformers.

```javascript/9-13
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let {js, css} = compile(asset.getCode());

    asset.type = 'js';
    asset.setCode(js.code, js.map);

    asset.addDependency({
      specifier: 'component.css',
      code: css.code,
      map: css.map
    });
  }
});
```

## Source maps

Source maps help developers when debugging compiled and bundled code in the browser by mapping locations in the compiled code back to the original source code. Transformer plugins should add a source map to assets when transforming their content if possible. Since assets may be processed by multiple Transformers, you should also transform the existing source map included with the asset in addition to its content.

Source maps are passed to and from plugins as JSON in the standard [source map format](https://tc39.es/ecma426/) (version 3), so they can usually be passed to and from other tools directly. JavaScript plugins receive them as plain objects, and native plugins as JSON strings. <api-name js="asset.getMap()" rust="asset.source_map()" go="asset.SourceMap()" swift="asset.sourceMap"></api-name> returns the asset's current source map, or nothing if it doesn't have one, and <api-name js="asset.setCode(code, map)" rust="asset.set_content_with_map()" go="asset.SetContentWithMap()" swift="asset.setContent(_:sourceMap:)"></api-name> sets new content along with a source map. See [Source Maps](source-maps.md) for more details.

<code-tabs>

```javascript
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let source = asset.getCode();
    let sourceMap = asset.getMap();

    // Pass the input source map to the compiler, and set
    // the returned source map on the asset.
    let result = compile(source, sourceMap);
    asset.setCode(result.code, result.map);
  },
});
```

```rust
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let source = asset.content()?;
    let source_map = asset.source_map();

    // Pass the input source map to the compiler, and set
    // the returned source map on the asset.
    let result = compile(&source, source_map.as_deref());
    asset.set_content_with_map(result.code, result.map);
    Ok(())
  }
}
```

```go
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	source, err := asset.Content()
	if err != nil {
		return err
	}
	sourceMap := asset.SourceMap()

	// Pass the input source map to the compiler, and set
	// the returned source map on the asset.
	result := compile(source, sourceMap)
	asset.SetContentWithMap(result.Code, result.Map)
	return nil
}
```

```swift
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let source = try asset.content()
    let sourceMap = asset.sourceMap

    // Pass the input source map to the compiler, and set
    // the returned source map on the asset.
    let result = compile(source, sourceMap)
    asset.setContent(result.code, sourceMap: result.map)
  }
}
```

</code-tabs>

## Binary data

In addition to textual source code, Transformers can handle binary content. <api-name js="asset.getBuffer()" rust="asset.content_bytes()" go="asset.ContentBytes()" swift="asset.contentBytes()"></api-name> returns the contents of the asset as bytes, and <api-name js="asset.setBuffer()" rust="asset.set_content_bytes()" go="asset.SetContentBytes()" swift="asset.setContent(_:)"></api-name> replaces them. In JavaScript, bytes are represented as a [Uint8Array](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array) (or a [Buffer](https://nodejs.org/api/buffer.html)).

<code-tabs>

```javascript/4,7
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let buffer = asset.getBuffer();

    let result = transform(buffer);
    asset.setBuffer(result);
  }
});
```

```rust/3,6
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let buffer = asset.content_bytes()?;

    let result = transform(&buffer);
    asset.set_content_bytes(&result);
    Ok(())
  }
}
```

```go/2,8
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	buffer, err := asset.ContentBytes()
	if err != nil {
		return err
	}

	result := transform(buffer)
	asset.SetContentBytes(result)
	return nil
}
```

```swift/3,6
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let buffer = try asset.contentBytes()

    let result = transform(buffer)
    asset.setContent(result)
  }
}
```

</code-tabs>

## Query parameters

An asset may be referenced by a dependency with [query parameters](../features/dependency-resolution.md#query-parameters). These specify options for the transformer to use when compiling or transforming the asset. For example, the Parcel [image transformer](../recipes/image.md) uses query parameters to allow users to specify the width, height, and format to convert images to. The same asset may be compiled multiple times with different query parameters. Read the query from <api-name js="asset.url" rust="asset.query()" go="asset.Query()" swift="asset.query"></api-name>. In JavaScript, it is part of the asset's URL. Native plugins receive it as a string, without the leading `?`.

<code-tabs>

```javascript/5,11-12
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    let query = new URL(asset.url).searchParams;
    let buffer = asset.getBuffer();

    let result = resize(
      buffer,
      query.get('width'),
      query.get('height')
    );

    asset.setBuffer(result);
  }
});
```

```rust/3,8-9
impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let query: HashMap<_, _> = form_urlencoded::parse(asset.query().as_bytes()).collect();
    let buffer = asset.content_bytes()?;

    let result = resize(
      &buffer,
      query.get("width"),
      query.get("height"),
    );

    asset.set_content_bytes(&result);
    Ok(())
  }
}
```

```go/2,13-14
func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	query, err := url.ParseQuery(asset.Query())
	if err != nil {
		return err
	}
	buffer, err := asset.ContentBytes()
	if err != nil {
		return err
	}

	result := resize(
		buffer,
		query.Get("width"),
		query.Get("height"),
	)

	asset.SetContentBytes(result)
	return nil
}
```

```swift/3,8-9
struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    let query = URLComponents(string: "?" + asset.query)?.queryItems ?? []
    let buffer = try asset.contentBytes()

    let result = resize(
      buffer,
      width: query.first { $0.name == "width" }?.value,
      height: query.first { $0.name == "height" }?.value
    )

    asset.setContent(result)
  }
}
```

</code-tabs>

## Tags

Tags mark assets so that other plugins can find them later. For example, a framework's transformer might tag the modules that contain server functions, so that its [Linker](linker.md) plugin can find them in the bundle graph once the whole app is built. Tags don't affect how Parcel processes an asset.

Use <api-name js="asset.addTag()" rust="asset.add_tag()" go="asset.AddTag()" swift="asset.addTag(_:)"></api-name> to add a tag, and <api-name js="asset.hasTag()" rust="asset.has_tag()" go="asset.HasTag()" swift="asset.hasTag(_:)"></api-name> to check for one. [Resolvers](resolver.md) may also tag the assets that they resolve to, by returning a list of <api-name js="tags" rust="with_tag(tag)" go="WithTag(tag)" swift="tags"></api-name>.

<code-tabs>

```javascript/5
import {Transformer} from '@parcel/plugin';

export default new Transformer({
  async transform({asset}) {
    if (/^['"]use server['"]/.test(asset.getCode())) {
      asset.addTag('server-functions');
    }
  }
});
```

```rust/0,5
static SERVER_FUNCTIONS: Tag = tag!("server-functions");

impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    if asset.content()?.starts_with("\"use server\"") {
      asset.add_tag(SERVER_FUNCTIONS);
    }
    Ok(())
  }
}
```

```go/0,8
var serverFunctions = parcel.NewTag("server-functions")

func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	code, err := asset.Content()
	if err != nil {
		return err
	}
	if strings.HasPrefix(code, `"use server"`) {
		asset.AddTag(serverFunctions)
	}
	return nil
}
```

```swift/1,5
struct MyTransformer: Transformer {
  static let serverFunctions = Tag("server-functions")

  func transform(_ asset: Asset, options: Options) async throws {
    if try asset.content().hasPrefix("\"use server\"") {
      asset.addTag(Self.serverFunctions)
    }
  }
}
```

</code-tabs>

Plugins that receive the bundle graph can find all of the assets with a tag using <api-name js="bundleGraph.getAssetsWithTag()" rust="bundle_graph.assets_tagged()" go="bundleGraph.AssetsTagged()" swift="bundleGraph.assets(tagged:)"></api-name>.

Tags are namespaced to the plugin that created them, so the same name in different plugins will not conflict. In JavaScript, plugins in the same package share their tags. To find a tag from another plugin, provide the owner's name, e.g. <api-name js="asset.hasTag('route', 'some-router')" rust="Tag::of(&quot;some-router&quot;, &quot;route&quot;)" go="parcel.TagOf(&quot;some-router&quot;, &quot;route&quot;)" swift="Tag(&quot;route&quot;, owner: &quot;some-router&quot;)"></api-name>. This is the name of the package for JavaScript plugins, the crate for Rust, the module path for Go, or the module for Swift.

## Custom content

Normally, an asset's content is a string or bytes. [Native](native-plugins.md) transformers can also store a custom value as the content of an asset, e.g. an AST, using <api-name rust="asset.set_custom_content()" go="asset.SetCustomContent()" swift="asset.setCustomContent(_:)"></api-name>. This avoids converting the value back to code after each transformer, and lets the plugin control how the asset is packaged into a bundle. Custom content is not supported in JavaScript plugins.

The value must implement `AssetContent`, which has:

- A stable type id, unique to the plugin. Parcel uses it to group assets when packaging, and includes it in bundle ids, so it must not change between builds. In Go, the id is derived from the name of the type, or from its `ContentTypeName` method if it has one.
- A <api-name rust="read" go="Read" swift="read()"></api-name> method, which returns the content as a string or bytes when Parcel or another plugin needs it before packaging.
- A <api-name rust="package" go="Package" swift="package(_:in:options:)"></api-name> method, which is called to produce the final contents of a bundle that contains the asset. It receives the bundle graph and the bundle, so it can find the other assets in the bundle and the bundles they reference.

<code-tabs>

```rust
use parcel_plugin::{AssetContent, Bundle, BundleGraph, ContentBuffer, Diagnostic, Options};

struct MyContent {
  ast: Ast,
}

impl AssetContent for MyContent {
  const TYPE_ID: [u8; 16] = parcel_plugin::type_id!("MyContent");

  fn read(&self) -> Result<ContentBuffer, Diagnostic> {
    Ok(ContentBuffer::String(self.ast.to_code()))
  }

  fn package(
    &self,
    bundle_graph: &BundleGraph,
    bundle: &Bundle,
    _options: &Options,
  ) -> Result<ContentBuffer, Diagnostic> {
    // Generate the final code, e.g. using the bundle graph
    // to find the bundles it references.
    Ok(ContentBuffer::String(self.ast.generate(bundle_graph, bundle)))
  }
}

impl Plugin for MyTransformer {
  fn transform(&self, asset: &mut Asset, _options: &Options) -> Result<(), Diagnostic> {
    let ast = parse(&asset.content()?);
    asset.set_custom_content(MyContent { ast });
    Ok(())
  }
}
```

```go
type MyContent struct {
	AST *AST
}

func (c *MyContent) Read() (parcel.Content, error) {
	return parcel.StringContent(c.AST.ToCode()), nil
}

func (c *MyContent) Package(bundleGraph *parcel.BundleGraph, bundle *parcel.Bundle, _ *parcel.Options) (parcel.Content, error) {
	// Generate the final code, e.g. using the bundle graph
	// to find the bundles it references.
	return parcel.StringContent(c.AST.Generate(bundleGraph, bundle)), nil
}

func (t *MyTransformer) Transform(asset *parcel.Asset, _ *parcel.Options) error {
	content, err := asset.Content()
	if err != nil {
		return err
	}
	asset.SetCustomContent(&MyContent{AST: parse(content)})
	return nil
}
```

```swift
struct MyContent: AssetContent {
  static let contentTypeID = ContentTypeID("MyContent")

  var ast: AST

  func read() async throws -> Content {
    .string(ast.toCode())
  }

  func package(_ bundle: OutputBundle, in bundleGraph: BundleGraph, options: Options) async throws
    -> Content
  {
    // Generate the final code, e.g. using the bundle graph
    // to find the bundles it references.
    .string(ast.generate(bundleGraph, bundle))
  }
}

struct MyTransformer: Transformer {
  func transform(_ asset: Asset, options: Options) async throws {
    asset.setCustomContent(MyContent(ast: parse(try asset.content())))
  }
}
```

</code-tabs>

Later transformers, and the <api-name rust="package" go="Package" swift="package(_:in:options:)"></api-name> method of other assets in the bundle graph, can access the value with <api-name rust="custom_content::&lt;T>()" go="CustomContent()" swift="customContent(as:)"></api-name>. Reading the asset's content as a string or bytes calls <api-name rust="read" go="Read" swift="read()"></api-name> instead.

See the custom content example for [Rust](https://github.com/parcel-bundler/parcel/tree/v3/plugin-rs/examples/custom-content-transformer), [Go](https://github.com/parcel-bundler/parcel/tree/v3/plugin-go/examples/custom-content-transformer), or [Swift](https://github.com/parcel-bundler/parcel/tree/v3/plugin-swift/Examples/Sources/CustomContentTransformer) for more details.

<!-- TODO(v3): confirm how bundles containing custom content are packaged when the bundle contains multiple assets (packaging uses the content of the bundle's first asset, crates/core/src/packaging.rs packaging_plan). -->

## Relevant API

The API reference below covers JavaScript plugins. For native plugins, see the [Rust](https://github.com/parcel-bundler/parcel/tree/v3/crates/parcel-plugin), [Go](https://github.com/parcel-bundler/parcel/tree/v3/plugin-go), and [Swift](https://github.com/parcel-bundler/parcel/tree/v3/plugin-swift) SDKs.

<!-- TODO(v3): link to the generated docs for each SDK (docs.rs, pkg.go.dev, DocC) once they are published. -->

<section>
  <parcel:include src="../../api/transformer.html"></parcel:include>
</section>
