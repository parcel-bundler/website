<header>
  <h1>Plugin System Overview</h1>
  <p class="summary">
    <span>A high-level overview over the plugin system</span>
  </p>
</header>

<figure class="plugin-diagram">
  <parcel:include src="../_includes/plugin-system-diagram.svg"></parcel:include>
</figure>

## Parcel Architecture

Even if you aren't doing anything that complex, if you are going to use Parcel
a lot it makes sense to take some time and understand how it works.

### Entities

- Asset: In the simplest case, an asset corresponds to a source file (e.g. a TypeScript file on disk). However, a transformer can not only modify (transform) an asset, but can also return more than one asset for a single input asset.
- Dependency: A dependency models an asset requesting some other asset (e.g. a `import "foo";` declaration in JavaScript, or a `<link rel="stylesheet">` in HTML). They are explicitly added by a transformer (and sometimes called outgoing dependencies). Additionally Parcel also tracks which assets these dependencies point to and exposes this information as the incoming dependencies of an asset (thus listing the importers of some asset).
- Bundle: A bundle is a grouping of assets that will be written into a single file for browsers to load. Async bundles are bundles created for lazy dependencies (e.g. for `import()` calls), and shared bundles contain assets used by multiple other bundles and were separated for improved load performance.

### Phases of Parcel

At a high level Parcel runs through several phases:

- Resolving
- Transforming
- Bundling
- Naming
- Linking
- Packaging
- Optimizing

A build starts by resolving its entries, which are the files or directories passed to the CLI. The **resolving** and **transforming** phases work together in parallel to
build a graph of all your assets.

The assets are grouped into bundles in the **bundling** phase. The output filename of each bundle is determined in the **naming** phase. The **linking** phase then determines what each module sees for its imports, which allows plugins to generate modules using information about the whole app.

Then, the **packaging** and **optimizing** phases work together to generate the final contents of every bundle, in parallel.

The **packaging** phase merges the assets in each bundle together into output files. Packaging is built into Parcel: each asset's content knows how to package itself, based on its type (e.g. JavaScript, CSS, or HTML). [Native plugins](native-plugins.md) can provide custom asset content that packages itself in its own way.

The **optimizing** phase transforms the contents of each bundle. When this is done, Parcel determines the content hashes of each bundle, which are applied to the final output filenames.

### Asset Graph

During the resolving and transforming phases, Parcel discovers all the assets
in your app or program. Every asset can have its own dependencies on other
assets which Parcel will pull in.

The data structure that represents all of these assets and their dependencies
on one another is called the "Asset Graph".

### Bundle Graph

Once Parcel has built the entire Asset Graph, it converts it into
the Bundle Graph, which contains the Asset Graph and additionally describes
which assets should be grouped together into bundles (and what the relationship
between these bundles is).

Some assets are considered "entry" points into your app, and will stay as
separate bundles. For example, if your `index.html` file links to an
`about.html` file, they won't be merged together.

### Complete List of Plugin Types

Plugins can be written in JavaScript or TypeScript, or as [native plugins](native-plugins.md) in Rust, Go, Swift, or any language that can export a C ABI.

- [Entry resolver](entry-resolver.md): Determines the entry points of a build and the targets to build them for <br>
  _Example: find the server and pages of an app built with a framework_
- [Transformer](transformer.md): Converts an asset (into another asset) <br>
  _Example: convert Typescript to JavaScript (per file)_
- [Resolver](resolver.md): Turns dependency requests into absolute paths (or exclude them) <br>
  _Example: add your own syntax for imports, e.g. `import "^/foo"`_
- [Namer](namer.md): Generates a filename (or filepath) for a bundle <br>
  _Example: place output bundles in a hierarchical file structure, omit hashes in bundle names_
- [Linker](linker.md): Replaces dependencies with generated modules once an app is bundled <br>
  _Example: replace a server function imported in the browser with one that calls the server_
- [Optimizer](optimizer.md): Applies modifications to the finished bundle (similar to a transformer) <br>
  _Example: run a minifier or convert into a data-url for inline usage_
- [Config](../features/plugins.md): A reuseable '.parcelrc' package <br>
  _Example: provide a tailor-made parcel config for your boilerplate_ <br>
- [Reporter](reporter.md): Listens to events of the build <br>
  _Example: generate a bundle report, notify another tool when a build completes_

<!-- TODO(v3): the bundler is not pluggable in v3 – only the built-in "@parcel/bundler-default" and "@parcel/bundler-library" can be named in .parcelrc (crates/parcel/src/plugin_factory.rs), so Bundler was removed from this list. Confirm this is intended for the alpha. -->
