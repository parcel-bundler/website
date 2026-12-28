# Resolver

Resolver plugins are responsible for turning a dependency specifier into a full file path that will be processed by transformers. Resolvers run in a pipeline until one of them returns a result. See [Dependency resolution](../features/dependency-resolution.md) for details on how the default resolver works.

Resolvers can be written in JavaScript, or as [native plugins](native-plugins.md) in Rust, Go, or Swift. Choose a language above any example to switch the examples and API names throughout the page.

## Example

This example overrides the resolution of `special-module`, and otherwise returns <api-name js="null" rust="ResolveResult::None" go="parcel.ResolveResult{}" swift=".unresolved"></api-name> to allow the next resolver in the pipeline to handle the dependency. See [Resolvers](../features/plugins.md#resolvers) in the Parcel configuration docs for details on how this works.

<code-tabs>

```javascript
import {Resolver} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  async resolve({specifier}) {
    if (specifier === 'special-module') {
      return {
        filePath: path.join(__dirname, 'special-module.js'),
      };
    }

    // Let the next resolver in the pipeline handle
    // this dependency.
    return null;
  },
});
```

```rust
use parcel_plugin::{
  Config, Dependency, Diagnostic, Options, Plugin, ResolveResult, register_plugin,
};

struct MyResolver;

impl Plugin for MyResolver {
  fn new(_config: &Config, _options: &Options) -> Result<Self, Diagnostic> {
    Ok(MyResolver)
  }

  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    if specifier == "special-module" {
      return Ok(ResolveResult::file(
        options.project_root().join("special-module.js"),
      ));
    }

    // Let the next resolver in the pipeline handle
    // this dependency.
    Ok(ResolveResult::None)
  }
}

register_plugin!(MyResolver);
```

```go
package main

import (
	"path/filepath"

	parcel "github.com/parcel-bundler/parcel/plugin-go/v3"
)

type MyResolver struct{}

func (r *MyResolver) Resolve(dependency *parcel.Dependency, specifier, pipeline string, options *parcel.Options) (parcel.ResolveResult, error) {
	if specifier == "special-module" {
		return parcel.Resolved(filepath.Join(options.ProjectRoot(), "special-module.js"), ""), nil
	}

	// Let the next resolver in the pipeline handle
	// this dependency.
	return parcel.ResolveResult{}, nil
}

func init() {
	parcel.RegisterPlugin(func(_ *parcel.Config, _ *parcel.Options) (any, error) {
		return &MyResolver{}, nil
	})
}

func main() {}
```

```swift
import ParcelPlugin

struct MyResolver: Resolver {
  init(config: NoConfig, context: InitContext) {}

  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    if specifier == "special-module" {
      return .file(options.projectRoot + "/special-module.js")
    }

    // Let the next resolver in the pipeline handle
    // this dependency.
    return .unresolved
  }
}

#parcelPlugin(MyResolver.self)
```

</code-tabs>

See [Native plugins](native-plugins.md) for how to build native plugins and use them in a project. The rest of the examples on this page omit the setup code, and only show the `resolve` method.

## Loading configuration

Configuration for a Resolver plugin is specified in the user's `.parcelrc`. JavaScript plugins receive it as the `config` option of the `resolve` method, and native plugins receive it as JSON when they are created. See [Configuration](authoring-plugins.md#configuration) for details, and the [Transformer](transformer.md#loading-configuration) docs for an example in each language.

## Virtual modules

Resolvers can also resolve to modules that don't exist on the file system, and generate their code. These are called virtual modules. To do this, return <api-name js="load: true" rust="ResolveResult::load()" go="parcel.Virtual()" swift=".virtual()"></api-name> along with a file path, and implement the <api-name js="load" rust="load" go="Load" swift="load(_:options:)"></api-name> method to generate the code. The file path determines how the code is processed by transformers (e.g. by file extension), and where dependencies in the code are resolved relative to, but the file does not need to exist.

This example implements a `virtual:routes` module, which maps the name of each file in the `routes` directory to a function that loads it.

<code-tabs>

```javascript/8,14-22
import {Resolver} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  resolve({specifier, options}) {
    if (specifier === 'virtual:routes') {
      return {
        filePath: path.join(options.projectRoot, 'virtual-routes.js'),
        load: true,
      };
    }

    return null;
  },
  load({options, fs}) {
    let files = fs.globSync('routes/*.js', {cwd: options.projectRoot});
    let routes = files.sort().map(file => {
      let name = JSON.stringify(path.basename(file, '.js'));
      return `${name}: () => import(${JSON.stringify('./' + file)}),`;
    });

    return `export default {${routes.join('\n')}};`;
  },
});
```

```rust
impl Plugin for MyResolver {
  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    if specifier == "virtual:routes" {
      return Ok(ResolveResult::load(
        options.project_root().join("virtual-routes.js"),
      ));
    }

    Ok(ResolveResult::None)
  }

  fn load(&self, asset: &mut Asset, options: &Options) -> Result<(), Diagnostic> {
    let files = options
      .glob(options.project_root().join("routes/*.js"))
      .map_err(|e| Diagnostic::new(e.to_string()))?;
    let routes: String = files
      .iter()
      .filter_map(|file| file.file_stem()?.to_str())
      .map(|name| format!("{name:?}: () => import(\"./routes/{name}.js\"),\n"))
      .collect();

    asset.set_content(format!("export default {{{routes}}};"));
    Ok(())
  }
}
```

```go
func (r *MyResolver) Resolve(_ *parcel.Dependency, specifier, _ string, options *parcel.Options) (parcel.ResolveResult, error) {
	if specifier == "virtual:routes" {
		return parcel.Virtual(filepath.Join(options.ProjectRoot(), "virtual-routes.js"), ""), nil
	}

	return parcel.ResolveResult{}, nil
}

func (r *MyResolver) Load(asset *parcel.Asset, options *parcel.Options) error {
	files, err := options.Glob(filepath.Join(options.ProjectRoot(), "routes/*.js"))
	if err != nil {
		return err
	}

	var code strings.Builder
	code.WriteString("export default {")
	for _, file := range files {
		name := strings.TrimSuffix(filepath.Base(file), ".js")
		fmt.Fprintf(&code, "%q: () => import(%q),\n", name, "./routes/"+name+".js")
	}
	code.WriteString("};")

	asset.SetContent(code.String())
	return nil
}
```

```swift
struct MyResolver: Resolver, Loader {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    if specifier == "virtual:routes" {
      return .virtual(options.projectRoot + "/virtual-routes.js")
    }

    return .unresolved
  }

  func load(_ asset: Asset, options: Options) async throws {
    let files = try options.fileSystem.glob(options.projectRoot + "/routes/*.js")
    let routes = files.map { file in
      let name = URL(filePath: file).deletingPathExtension().lastPathComponent
      return "\"\(name)\": () => import(\"./routes/\(name).js\"),"
    }

    asset.setContent("export default {\(routes.joined(separator: "\n"))};")
  }
}
```

</code-tabs>

A virtual module is only loaded once, even if it is imported in many places. The files that are read while loading it only affect that module. In the above example, creating a new file in the `routes` directory updates the `virtual:routes` module without processing the modules that import it again. See [Invalidation](authoring-plugins.md#invalidation) for details.

For simple modules that don't depend on any files, you can also return the <api-name js="code" rust="with_code(code)" go="WithCode(code)" swift="code"></api-name> directly from the <api-name js="resolve" rust="resolve" go="Resolve" swift="resolve"></api-name> method instead of implementing <api-name js="load" rust="load" go="Load" swift="load"></api-name>.

<code-tabs>

```javascript/8
import {Resolver} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  resolve({specifier, options}) {
    if (specifier === 'special-module') {
      return {
        filePath: path.join(options.projectRoot, 'special-module.js'),
        code: 'export default "This is a special module!";',
      };
    }

    return null;
  },
});
```

```rust/12
impl Plugin for MyResolver {
  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    if specifier == "special-module" {
      let path = options.project_root().join("special-module.js");
      return Ok(
        ResolveResult::file(path)
          .with_code("export default \"This is a special module!\";"),
      );
    }

    Ok(ResolveResult::None)
  }
}
```

```go/4
func (r *MyResolver) Resolve(_ *parcel.Dependency, specifier, _ string, options *parcel.Options) (parcel.ResolveResult, error) {
	if specifier == "special-module" {
		path := filepath.Join(options.ProjectRoot(), "special-module.js")
		return parcel.Resolved(path, "").
			WithCode(`export default "This is a special module!";`), nil
	}

	return parcel.ResolveResult{}, nil
}
```

```swift/7
struct MyResolver: Resolver {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    if specifier == "special-module" {
      return .file(
        options.projectRoot + "/special-module.js",
        code: .string("export default \"This is a special module!\";"))
    }

    return .unresolved
  }
}
```

</code-tabs>

## Generating modules from the bundle graph

Some modules can only be generated once Parcel knows how the whole app is bundled, such as a list of the final URLs of each page. To do this, return <api-name js="generate: true" rust="ResolveResult::Generated" go="parcel.Generated()" swift=".generated"></api-name>, and implement the <api-name js="generate" rust="generate" go="Generate" swift="generate(_:in:options:)"></api-name> method. It is called after all bundles are created, and receives the bundle graph.

This example implements a `virtual:manifest` module, which exports the URL of the bundle for each file in the `pages` directory.

<code-tabs>

```javascript/6,11-22
import {Resolver, bundleUrl, code} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  resolve({specifier}) {
    if (specifier === 'virtual:manifest') {
      return {generate: true};
    }

    return null;
  },
  generate({bundleGraph}) {
    let pages = [];
    for (let bundle of bundleGraph.getBundles()) {
      let entry = bundle.getMainEntry()?.filePath;
      if (entry && path.basename(path.dirname(entry)) === 'pages') {
        let name = JSON.stringify(path.basename(entry, '.js'));
        pages.push(code`${name}: ${bundleUrl(bundle)},\n`);
      }
    }

    return {code: code`exports.pages = {${pages}};`};
  },
});
```

```rust
impl Plugin for MyResolver {
  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    _options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    if specifier == "virtual:manifest" {
      return Ok(ResolveResult::Generated);
    }

    Ok(ResolveResult::None)
  }

  fn generate(
    &self,
    _dependency: &GenerateDependency,
    bundle_graph: &BundleGraph,
    _options: &Options,
  ) -> Result<Option<GeneratedModule>, Diagnostic> {
    let mut code = GeneratedCode::new();
    code.push_str("exports.pages = {");
    for (index, bundle) in bundle_graph.bundles().enumerate() {
      let Some(entry) = bundle.main_entry_asset().and_then(|a| bundle_graph.asset(a)) else {
        continue;
      };
      let path = entry.file_path();
      if path.parent().is_some_and(|dir| dir.ends_with("pages")) {
        let name = path.file_stem().unwrap_or_default().to_string_lossy();
        code
          .push_str(&format!("{name:?}: "))
          .bundle_url(index)
          .push_str(",\n");
      }
    }
    code.push_str("};");

    Ok(Some(code.into()))
  }
}
```

```go
func (r *MyResolver) Resolve(_ *parcel.Dependency, specifier, _ string, _ *parcel.Options) (parcel.ResolveResult, error) {
	if specifier == "virtual:manifest" {
		return parcel.Generated(), nil
	}

	return parcel.ResolveResult{}, nil
}

func (r *MyResolver) Generate(bundleGraph *parcel.BundleGraph, _ *parcel.GenerateDependency, _ *parcel.Options) (*parcel.GeneratedModule, error) {
	var code parcel.GeneratedCode
	code.WriteString("exports.pages = {")
	for index, bundle := range bundleGraph.Bundles() {
		entry, ok := bundle.MainEntryAsset()
		if !ok {
			continue
		}
		asset, ok := bundleGraph.Asset(entry)
		if !ok || filepath.Base(filepath.Dir(asset.FilePath())) != "pages" {
			continue
		}
		name := strings.TrimSuffix(filepath.Base(asset.FilePath()), ".js")
		fmt.Fprintf(&code, "%q: ", name)
		code.WriteBundleURL(parcel.BundleIndex(index))
		code.WriteString(",\n")
	}
	code.WriteString("};")

	return &parcel.GeneratedModule{Code: &code}, nil
}
```

```swift
struct MyResolver: Resolver {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    specifier == "virtual:manifest" ? .generated : .unresolved
  }

  func generate(_ dependency: GenerateDependency, in bundleGraph: BundleGraph, options: Options)
    async throws -> GeneratedModule?
  {
    var code: GeneratedCode = "exports.pages = {"
    for (index, bundle) in bundleGraph.bundles.enumerated() {
      guard let entry = bundle.mainEntryAsset,
        let path = bundleGraph.asset(at: entry)?.filePath
      else { continue }
      let url = URL(filePath: path)
      if url.deletingLastPathComponent().lastPathComponent == "pages" {
        let name = url.deletingPathExtension().lastPathComponent
        code += "\"\(name)\": \(bundleURL: index),\n"
      }
    }
    code += "};"

    return GeneratedModule(code)
  }
}
```

</code-tabs>

The code is created using the same functions that [Linker](linker.md#generated-code) plugins use, which allow it to refer to assets and bundles whose final names aren't known yet. Unlike virtual modules, it is written in CommonJS, is not processed by transformers, and can only load modules that are already part of the build. To find the assets that your module should refer to, mark them with [tags](transformer.md#tags).

Prefer [virtual modules](#virtual-modules) unless you need information from the bundle graph. For the files needed to load a single module, you may not need a plugin at all. See [Loading client code from a server](../languages/javascript.md#loading-client-code-from-a-server).

<p-note>

**Note**: Generating modules from the bundle graph is not supported for [library targets](../features/targets.md#library-targets).

</p-note>

## Dependency metadata

In addition to the specifier, Resolver plugins also receive the full [dependency](transformer.md#Dependency), which includes additional metadata. The specifier type, <api-name js="dependency.specifierType" rust="dependency.specifier_type()" go="dependency.SpecifierType()" swift="dependency.specifierType"></api-name>, indicates how the specifier should be interpreted (e.g. ESM, CommonJS, URL, etc.). <api-name js="dependency.resolveFrom" rust="dependency.resolve_from()" go="dependency.ResolveFrom()" swift="dependency.resolveFrom"></api-name> is the path of the file the dependency should be resolved from (e.g. if the specifier is a relative path).

If the specifier starts with a [named pipeline](../features/plugins.md#named-pipelines) defined in `.parcelrc` (e.g. `url:./image.png`), the pipeline name is passed to the resolver separately, and removed from the specifier.

This example resolves relative URLs and paths depending on the specifier type.

<code-tabs>

```javascript
import {Resolver} from '@parcel/plugin';
import path from 'path';
import {fileURLToPath, pathToFileURL} from 'url';

export default new Resolver({
  async resolve({specifier, dependency}) {
    return {
      filePath:
        dependency.specifierType === 'url'
          ? fileURLToPath(
              new URL(specifier, pathToFileURL(dependency.resolveFrom)),
            )
          : path.resolve(path.dirname(dependency.resolveFrom), specifier),
    };
  },
});
```

```rust
impl Plugin for MyResolver {
  fn resolve(
    &self,
    dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    _options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    let resolve_from = dependency.resolve_from().unwrap_or_default();
    let file_path = if dependency.specifier_type() == SpecifierType::Url {
      Url::from_file_path(&resolve_from)
        .and_then(|base| base.join(specifier).map_err(|_| ()))
        .and_then(|url| url.to_file_path())
        .map_err(|_| Diagnostic::new(format!("Invalid URL: {specifier}")))?
    } else {
      resolve_from.parent().unwrap_or(Path::new("/")).join(specifier)
    };

    Ok(ResolveResult::file(file_path))
  }
}
```

```go
func (r *MyResolver) Resolve(dependency *parcel.Dependency, specifier, pipeline string, _ *parcel.Options) (parcel.ResolveResult, error) {
	resolveFrom := dependency.ResolveFrom()
	if dependency.SpecifierType() == parcel.SpecifierTypeURL {
		base := &url.URL{Scheme: "file", Path: resolveFrom}
		u, err := base.Parse(specifier)
		if err != nil {
			return parcel.ResolveResult{}, err
		}
		return parcel.Resolved(u.Path, ""), nil
	}

	return parcel.Resolved(filepath.Join(filepath.Dir(resolveFrom), specifier), ""), nil
}
```

```swift
struct MyResolver: Resolver {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    let base = URL(filePath: dependency.resolveFrom)
    let url =
      dependency.specifierType == .url
      ? URL(string: specifier, relativeTo: base)
      : URL(filePath: specifier, relativeTo: base.deletingLastPathComponent())

    guard let url else {
      throw Diagnostic("Invalid URL: \(specifier)")
    }
    return .file(url.standardizedFileURL.path(percentEncoded: false))
  }
}
```

</code-tabs>

## Excluding modules

A resolver can indicate that a module should be excluded from the build by returning <api-name js="isExcluded: true" rust="ResolveResult::Excluded" go="parcel.Excluded()" swift=".excluded"></api-name>, or that it is external by returning <api-name js="isExternal: true" rust="ResolveResult::External" go="parcel.External()" swift=".external"></api-name>, which leaves it out of the bundle to be loaded at runtime instead. This example excludes `aws-sdk` which is included in the AWS hosting environment automatically and does not need to be bundled.

<code-tabs>

```javascript/5
import {Resolver} from '@parcel/plugin';

export default new Resolver({
  async resolve({specifier}) {
    if (specifier === 'aws-sdk') {
      return {isExcluded: true};
    }

    return null;
  }
});
```

```rust/10
impl Plugin for MyResolver {
  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    _options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    if specifier == "aws-sdk" {
      return Ok(ResolveResult::Excluded);
    }

    Ok(ResolveResult::None)
  }
}
```

```go/3
func (r *MyResolver) Resolve(dependency *parcel.Dependency, specifier, pipeline string, _ *parcel.Options) (parcel.ResolveResult, error) {
	if specifier == "aws-sdk" {
		return parcel.Excluded(), nil
	}

	return parcel.ResolveResult{}, nil
}
```

```swift/6
struct MyResolver: Resolver {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    if specifier == "aws-sdk" {
      return .excluded
    }

    return .unresolved
  }
}
```

</code-tabs>

## Cache invalidation

The results of Resolver plugins are cached by Parcel automatically. Parcel tracks the files a resolver reads during resolution, and rebuilds when they are changed or created. JavaScript plugins should read files with the `fs` object passed to each method, which has the same API as the Node `fs` module. Native plugins must read files through the `Options` object instead (see [File system](native-plugins.md#file-system)). See [Invalidation](authoring-plugins.md#invalidation) for details.

<code-tabs>

```javascript/6,10
import {Resolver} from '@parcel/plugin';
import path from 'path';

export default new Resolver({
  async resolve({specifier, options, fs}) {
    let aliasFile = path.join(options.projectRoot, 'alias.json');
    if (!fs.existsSync(aliasFile)) {
      return null;
    }

    let aliases = JSON.parse(fs.readFileSync(aliasFile, 'utf8'));
    return {
      filePath: aliases[specifier] || null
    };
  }
});
```

```rust/10,14-16
impl Plugin for MyResolver {
  fn resolve(
    &self,
    _dependency: &Dependency,
    specifier: &str,
    _pipeline: Option<&str>,
    options: &Options,
  ) -> Result<ResolveResult, Diagnostic> {
    let alias_file = options.project_root().join("alias.json");
    if options.file_kind(&alias_file).is_empty() {
      return Ok(ResolveResult::None);
    }

    let aliases = options
      .read_to_string(&alias_file)
      .map_err(|e| Diagnostic::new(e.to_string()))?;
    let aliases: HashMap<String, PathBuf> =
      serde_json::from_str(&aliases).map_err(|e| Diagnostic::new(e.to_string()))?;
    Ok(aliases.get(specifier).map_or(ResolveResult::None, ResolveResult::file))
  }
}
```

```go/3,7
func (r *MyResolver) Resolve(dependency *parcel.Dependency, specifier, pipeline string, options *parcel.Options) (parcel.ResolveResult, error) {
	aliasFile := filepath.Join(options.ProjectRoot(), "alias.json")
	if options.FileKind(aliasFile) == 0 {
		return parcel.ResolveResult{}, nil
	}

	data, err := options.ReadFile(aliasFile)
	if err != nil {
		return parcel.ResolveResult{}, err
	}

	var aliases map[string]string
	if err := json.Unmarshal(data, &aliases); err != nil {
		return parcel.ResolveResult{}, err
	}
	if filePath, ok := aliases[specifier]; ok {
		return parcel.Resolved(filePath, ""), nil
	}
	return parcel.ResolveResult{}, nil
}
```

```swift/6,10
struct MyResolver: Resolver {
  func resolve(
    _ dependency: Dependency, specifier: String, pipeline: String?, options: Options
  ) async throws -> ResolveResult {
    let aliasFile = options.projectRoot + "/alias.json"
    guard options.fileSystem.exists(aliasFile) else {
      return .unresolved
    }

    let data = try options.fileSystem.read(aliasFile)
    let aliases = try JSONDecoder().decode([String: String].self, from: Data(data))
    if let filePath = aliases[specifier] {
      return .file(filePath)
    }
    return .unresolved
  }
}
```

</code-tabs>

## Diagnostics

A Resolver plugin may encounter errors during resolution. When this happens, it can fail with an error: by throwing one in JavaScript or Swift, or returning one in Rust or Go. If a Resolver fails, the resolution process is immediately halted, and the error is shown to the user. See [Diagnostics](logging.md#diagnostics) for more detail.

<!-- TODO(v3): v2 resolvers could return `diagnostics` (resolution continues and they are shown only if no resolver succeeds) and `invalidateOnFileChange`/`invalidateOnFileCreate`. crates/plugin-js/src/plugin.rs ignores these ("TODO: Support diagnostics and invalidation result fields"). fs reads are tracked automatically instead. -->

## Side effects

JavaScript resolvers may also return a `sideEffects` property which indicates whether the asset may have side effects when executed. This usually corresponds to the same property in `package.json`, and is used for [tree shaking](../features/production.md#tree-shaking). This is currently only supported in JavaScript plugins.

## Relevant API

The API reference below covers JavaScript plugins. For native plugins, see the [Rust](https://github.com/parcel-bundler/parcel/tree/v3/crates/parcel-plugin), [Go](https://github.com/parcel-bundler/parcel/tree/v3/plugin-go), and [Swift](https://github.com/parcel-bundler/parcel/tree/v3/plugin-swift) SDKs.

<!-- TODO(v3): link to the generated docs for each SDK (docs.rs, pkg.go.dev, DocC) once they are published. -->

<section>
  <parcel:include src="../../api/resolver.html"></parcel:include>
</section
