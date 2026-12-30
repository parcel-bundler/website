# React Server Components

React Server Components are a new type of component that renders ahead of time, on the server or at build time. Parcel includes built-in support for React Server Components, which you can enable in your Parcel config.

## Examples

The [rsc-examples](https://github.com/parcel-bundler/rsc-examples) repo includes complete example apps built with React Server Components and Parcel.

<!-- TODO(v3): the rsc-examples repo still uses the Parcel 2 setup (`targets` with `source`, `"start": "parcel"`), which doesn't build with v3. It needs updating before this link is useful. -->

## Install dependencies

```bash
npm install react react-dom @parcel/rsc@next
```

<p-note>

**Note**: Server Components require `react` and `react-dom` v19.1.0 or later.

</p-note>

## Enable Server Components

To enable support for Server Components, extend `@parcel/config-rsc` in a `.parcelrc` file in the root of your project. This is built into Parcel, so you don't need to install it.

<code-sample>
<code-file name=".parcelrc">

```json
{
  "extends": "@parcel/config-rsc"
}
```

</code-file>
</code-sample>

This config extends `@parcel/config-default`, so everything else works the same way. If you already have a `.parcelrc`, replace `@parcel/config-default` with `@parcel/config-rsc`.

With this config, JavaScript entries are built for Node.js by default, and all server code is built as React Server Components. To run your server in Bun, Deno, or Cloudflare Workers instead, set the [`context`](../features/targets.md#context) option of your target.

## Client rendering

React Server Components can be integrated into an existing client-rendered SPA. For example, instead of returning JSON from an API server for a new feature, you can render Server Components. This can help reduce client bundle sizes by sending only the components needed to render the requested data, and omitting heavy non-interactive components (e.g. Markdown renderers) from the client bundle entirely.

### Setup

Pass both your app's existing `index.html` and the source code for your server as entries. This example uses the `source` field in `package.json`. The server is built for Node.js, and your existing client code is built for browsers as usual.

Express is excluded from the bundle using the [includeNodeModules](../features/targets.md#includenodemodules) option, so it is loaded from `node_modules` at runtime.

<code-sample>
<code-file name="package.json">

```json
{
  "source": ["src/index.html", "server/server.js"],
  "targets": {
    "default": {
      "includeNodeModules": {
        "express": false
      }
    }
  },
  "scripts": {
    "start": "parcel run",
    "build": "parcel build"
  }
}
```

</code-file>
</code-sample>

Parcel builds the client and server together. The [`parcel run`](../features/cli.md#parcel-run-%3Centries%3E) command also runs your server in development, and hot reloads both the client and server when you make changes.

### Create a server

Next, create a server. You can use any Node.js libraries or frameworks to do this. In this example we'll use [Express](https://expressjs.com).

When the `/comments` route is requested, we'll render a Server Component to an RSC Payload, which is a serialized representation of the React component tree. You can think of this like JSON, but specialized for components.

<code-sample>
<code-file name="server/server.js">

```jsx
import express from 'express';
import {renderRSC} from '@parcel/rsc/node';
import {Comments} from './Comments';

const app = express();

// Serve index.html, and the client JavaScript and CSS.
app.use(express.static('dist/src'));
app.use('/client', express.static('dist/client'));

app.get('/comments', (req, res) => {
  // Render the server component to an RSC payload.
  let stream = renderRSC(<Comments />);
  res.set('Content-Type', 'text/x-component');
  stream.pipe(res);
});

app.listen(3000);
```

</code-file>
</code-sample>

The `@parcel/rsc` library used above is a small wrapper around lower-level React APIs.

Parcel outputs `index.html` to `dist/src`, the server to `dist/server`, and client code to `dist/client`.

### Server entries

Now we need to implement the `Comments` component rendered above. This is a React [Server Component](https://react.dev/reference/rsc/server-components). It _only_ runs on the server (not in the browser), and has full access to server resources like the file system or a database.

`"use server-entry"` is a Parcel-specific directive that marks a server component as the entry point of a page or route, creating a code splitting boundary. Any dependencies referenced by this route will be optimally bundled together, including client components, CSS, etc. Shared dependencies between pages, such as common libraries, will be automatically placed in a [shared bundle](../features/code-splitting.md#shared-bundles).

<code-sample>
<code-file name="server/Comments.js">

```jsx
'use server-entry';

export async function Comments() {
  // Load data from a database...
  let comments = await db.getComments();

  return comments.map(comment => (
    <article key={comment.id}>
      <p>Posted by: {comment.user}</p>
      {renderMarkdown(comment.body)}
    </article>
  ));
}
```

</code-file>
</code-sample>

In this example, we load comments from a database and render each comment to a React component tree. Rendering Markdown on the server means we don't need to load a large parsing library in the browser.

### Fetch RSC from the client

To load Server Components on the client, fetch the RSC Payload from the server and render it in a [Suspense](https://react.dev/reference/react/Suspense) boundary. `@parcel/rsc` includes a small `fetch` wrapper to make this easy.

<code-sample>
<code-file name="src/App.js">

```jsx/7-9,18
import {Suspense} from 'react';
import {fetchRSC} from '@parcel/rsc/client';

export function App() {
  return (
    <>
      <h1>Client rendered</h1>
      <Suspense fallback={<>Loading comments...</>}>
        <Comments />
      </Suspense>
    </>
  );
}

let request = null;

function Comments() {
  // Simple cache to make sure we only fetch once.
  request ??= fetchRSC('/comments');
  return request;
}
```

</code-file>
</code-sample>

Start the development server with `npm start`, and open [http://localhost:3000](http://localhost:3000) to see the comments. To run the production build, build it with `npm run build`, and run `node dist/server/server.js`.

### Client components

Server Components can import Client Components to add interactivity, using React Hooks such as `useState` to update the UI. Client components are marked using the standard React [`"use client"`](https://react.dev/reference/rsc/use-client) directive. This example adds a like button to each comment.

<code-sample>
<code-file name="server/LikeButton.js">

```jsx/0
"use client";

import {useState} from "react";

export function LikeButton({likes = 0}) {
  let [count, setCount] = useState(likes);

  return (
    <button onClick={() => setCount(count + 1)}>{count} likes</button>
  );
}
```

</code-file>
<code-file name="server/Comments.js">

```jsx/2,11
"use server-entry";

import {LikeButton} from './LikeButton';

export async function Comments() {
  // ...

  return comments.map(comment => (
    <article key={comment.id}>
      <p>Posted by: {comment.user}</p>
      {renderMarkdown(comment.body)}
      <LikeButton likes={comment.likes} />
    </article>
  ));
}
```

</code-file>
</code-sample>

### Code splitting

Server Components allow the server to tell the client what resources will be needed to render the RSC Payload. This includes both Client Components and resources like CSS. Instead of loading all possible Client Components to render any kind of data up front, or loading additional components on demand after fetching the data, Server Components enable resources to load _in parallel_ with the data.

Code splitting works the same way in Server Components as in Client Components. Use [React.lazy](https://react.dev/reference/react/lazy) with dynamic `import()` to load components on demand. Since this happens on the server, the client will start loading the necessary resources in parallel with the data.

This example renders different components depending whether it is a text, image, or video comment. Only the resources needed to render the comment types in the response will be loaded.

<code-sample>
<code-file name="server/Comment.js">

```jsx
import {lazy} from 'react';

const TextComment = lazy(() => import('./TextComment'));
const ImageComment = lazy(() => import('./ImageComment'));
const VideoComment = lazy(() => import('./VideoComment'));

function Comment({comment}) {
  switch (comment.type) {
    case 'text':
      return <TextComment comment={comment} />;
    case 'image':
      return <ImageComment comment={comment} />;
    case 'video':
      return <VideoComment comment={comment} />;
  }
}
```

</code-file>
</code-sample>

### Server functions

React [Server Functions](https://react.dev/reference/rsc/server-functions) allow Client Components to call functions on the server, for example, updating a database or calling a backend service.

Server functions are marked with the standard React [`"use server"`](https://react.dev/reference/rsc/use-server) directive. Currently, Parcel supports `"use server"` at the top of a file, and not inline within a function.

Server functions can be imported from Client Components and called like normal functions, or passed to the `action` prop of a `<form>` element.

In this example, we'll update the `LikeButton` component to store the like count in a database.

<code-sample>
<code-file name="server/actions.js">

```js/0
"use server";

export async function likeComment(id) {
  let newLikeCount = await db.incrementLikeCount(id);
  return newLikeCount;
}
```

</code-file>
<code-file name="server/LikeButton.js">

```jsx/3,8-11
"use client";

import {useState, startTransition} from "react";
import {likeComment} from './actions';

export function LikeButton({id, likes = 0}) {
  let [count, setCount] = useState(likes);
  let onClick = () => {
    startTransition(async () => {
      let newLikeCount = await likeComment(id);
      setCount(newLikeCount);
    });
  };

  return (
    <button onClick={onClick}>{count} likes</button>
  );
}
```

</code-file>
</code-sample>

The last step is "connecting" the client and server by making an HTTP request when an action is called. The `setServerCallback` function in `@parcel/rsc/client` defines a function to be called when a Server Function is called from the client. Each Server Function has an id generated by Parcel, and arguments that it was called with. These should be sent as part of an HTTP request to the server.

This setup needs to be done once, and then all additional Server Functions will be handled the same way.

<code-sample>
<code-file name="src/App.js">

```js
import {setServerCallback, fetchRSC} from '@parcel/rsc/client';

// ...

// Setup a callback to perform server actions.
// This sends a POST request to the server and updates the page.
setServerCallback(async (id, args) => {
  let result = await fetchRSC('/action', {
    method: 'POST',
    headers: {
      'rsc-action-id': id,
    },
    body: args,
  });
  return result;
});
```

</code-file>
</code-sample>

On the server, we'll need to handle POST requests and call the original server function. This will read the id of the server action passed as an HTTP header, and call the associated action. It will respond with the function's result, serialized as an RSC payload.

<code-sample>
<code-file name="server/server.js">

```jsx
import {renderRSC, callAction} from '@parcel/rsc/node';

// ...

app.post('/action', async (req, res) => {
  let id = req.get('rsc-action-id');
  let {result} = await callAction(req, id);
  let stream = renderRSC(result);
  res.set('Content-Type', 'text/x-component');
  stream.pipe(res);
});
```

</code-file>
</code-sample>

Now, when a user clicks the like button, the server will be called to update the database, and the client will re-render with the updated like count.

This setup can also be customized to change how you call the server, for example, adding authentication headers, or even using a different transport mechanism. You can add additional server actions by exporting async functions from a file with `"use server"`, and they will all go through the same server callback.

## Server rendering

In a client-rendered React app, the entry point for your Parcel build is typically an HTML file. The output of the build might be uploaded to a static file server or CDN. After the HTML and JavaScript loads, you might request data from an API server and render it with components on the client. In the process of rendering the data, you might dynamically load additional components or data. This is a performance problem called a _network waterfall_.

<svg viewBox="0 0 570 145" style="width: 100%; max-width: 570px" fill="currentColor">
  <rect x="0" y="0" width="100" height="20" fill="#3498db" />
  <text x="105" y="15" font-size="14">HTML</text>
  <rect x="30" y="25" width="180" height="20" fill="#2ecc71" />
  <text x="215" y="40" font-size="14">JavaScript</text>
  <rect x="30" y="50" width="120" height="20" fill="#CB297B" />
  <text x="155" y="65" font-size="14">CSS</text>
  <rect x="210" y="75" width="100" height="20" fill="#F8BA00" />
  <text x="315" y="90" font-size="14">Data</text>
  <rect x="210" y="100" width="150" height="20" fill="#F8BA00" />
  <text x="365" y="115" font-size="14">Data</text>
  <rect x="360" y="125" width="130" height="20" fill="#2ecc71" />
  <text x="495" y="140" font-size="14">JavaScript</text>
</svg>

React Server Components can optimize network waterfalls by rendering to HTML as part of the initial request. This avoids additional API requests to load data, and allows components needed to render the data to be loaded in parallel instead of in series.

<svg viewBox="0 0 290 95" style="width: 100%; max-width: 290px" fill="currentColor">
  <rect x="0" y="0" width="100" height="20" fill="#3498db" />
  <text x="105" y="15" font-size="14">HTML + Data</text>
  <rect x="30" y="25" width="180" height="20" fill="#2ecc71" />
  <text x="215" y="40" font-size="14">JavaScript</text>
  <rect x="30" y="50" width="120" height="20" fill="#CB297B" />
  <text x="155" y="65" font-size="14">CSS</text>
  <rect x="30" y="75" width="130" height="20" fill="#2ecc71" />
  <text x="165" y="90" font-size="14">JavaScript</text>
</svg>

When using server rendering, the entry point for your Parcel build is the source code for your server instead of a static HTML file.

### Quick start

To scaffold a new server-rendered app with React Server Components and Parcel, run the following commands:

```bash
npm create parcel@next react-server my-rsc-app
cd my-rsc-app
npm start
```

Replace `npm` with `yarn` or `pnpm` to use your preferred package manager. See below for a deep dive.

### Create a server

You can use any Node.js libraries or frameworks to create your server. In this example we'll use [Express](https://expressjs.com). This is similar to the [example above](#create-a-server) but uses `renderRequest` from `@parcel/rsc` instead of `renderRSC`. This renders HTML instead of an RSC Payload. The [server entry](#server-entries) renders the root `<html>` element for the page.

[Enable Server Components](#enable-server-components) in your `.parcelrc`, and pass your server as the entry when running Parcel. The `parcel run` command builds your server and runs it with Node. As above, Express is excluded from the bundle using the [includeNodeModules](../features/targets.md#includenodemodules) option, so it is loaded from `node_modules` at runtime.

<code-sample>
<code-file name="package.json">

```json
{
  "targets": {
    "default": {
      "includeNodeModules": {
        "express": false
      }
    }
  },
  "scripts": {
    "start": "parcel run src/server.js",
    "build": "parcel build src/server.js"
  }
}
```

</code-file>
<code-file name=".parcelrc">

```json
{
  "extends": "@parcel/config-rsc"
}
```

</code-file>
<code-file name="src/server.js">

```jsx
import express from 'express';
import {renderRequest} from '@parcel/rsc/node';
import {Page} from './Page';

// Create an Express app and serve the dist folder.
const app = express();
app.use('/client', express.static('dist/client'));

// Create a route for the home page.
app.get('/', async (req, res) => {
  await renderRequest(req, res, <Page />, {component: Page});
});

app.listen(3000);
```

</code-file>
<code-file name="src/Page.js">

```jsx
'use server-entry';

export function Page() {
  return (
    <html>
      <head>
        <title>Parcel React Server App</title>
      </head>
      <body>
        <h1>Hello world!</h1>
      </body>
    </html>
  );
}
```

</code-file>
</code-sample>

Start the development server with `npm start`, and open [http://localhost:3000](http://localhost:3000) to see the rendered page.

Parcel builds the server to `dist/server.js`, and client code into `dist/client`. When you make a change, Parcel rebuilds your app and applies the update to the running server using [hot module replacement](../features/development.md#hot-reloading). If the server can't apply the update, Parcel restarts it. In development, Parcel also serves source maps for your server code, so server stack traces that React shows in the browser point at your original source code.

To run the production build, build it with `npm run build`, and run `node dist/server.js`.

### Client entry

React Server Components seamlessly integrate client and server code in one unified component tree. But so far, our app only renders static HTML. To add interactivity, we first need to _hydrate_ the page in the browser.

To hydrate the page, create a new `src/client.js` file, and mark it as a client entry with the Parcel-specific `"use client-entry"` directive. This tells Parcel that it should run _only_ in the browser, and not on the server, and that it should run immediately on page load. The `@parcel/rsc/client` library can be used to hydrate the page, using data injected into the HTML by `@parcel/rsc/node` on the server.

<code-sample>
<code-file name="src/client.js">

```js
'use client-entry';

import {hydrate} from '@parcel/rsc/client';

hydrate();
```

</code-file>
</code-sample>

Finally, import `client.js` from the Page component, along with any Client Components:

<code-sample>
<code-file name="src/Page.js">

```jsx/2,10
"use server-entry";

import './client';
import {Counter} from './Counter';

export function Page() {
  return (
    <html>
      <body>
        {/* ... */}
        <Counter />
      </body>
    </html>
  );
}
```

</code-file>
<code-file name="src/Counter.js">

```jsx/0
"use client";

import {useState} from "react";

export function Counter() {
  let [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount(count + 1)}>Count: {count}</button>
  );
}
```

</code-file>
</code-sample>

The page now loads a `<script>` including the `Counter` component, which updates client state on click.

### Routing

So far, we only have one page. To add another, create a new route in the server code, along with a new component to render.

<code-sample>
<code-file name="src/server.js">

```jsx/4-6
import {About} from './About';

// ...

app.get('/about', async (req, res) => {
  await renderRequest(req, res, <About />, {component: About});
});
```

</code-file>
<code-file name="src/About.js">

```jsx
'use server-entry';

import './client';

export function About() {
  return (
    <html>
      <head>
        <title>About</title>
      </head>
      <body>
        <h1>About</h1>
        <a href="/">Home</a>
      </body>
    </html>
  );
}
```

</code-file>
</code-sample>

Now you should be able to load <a href="http://localhost:3000/about">http://localhost:3000/about</a>.

However, you may notice that when clicking the "Home" link, the browser does a full page refresh. To improve the responsiveness of navigation, you can fetch a new RSC payload from the server and update the component tree in place instead.

`@parcel/rsc/client` includes a `fetchRSC` function, which is a small wrapper around the `fetch` API that returns a new React tree. Passing this to the `updateRoot` function returned by `hydrate` will update the page with the new content.

As a simple example, we can intercept the `click` event on links to trigger client side navigation. The browser `history.pushState` API can be used to update the browser's URL bar once the page is finished loading.

<code-sample>
<code-file name="src/client.js">

```js
'use client-entry';

import {hydrate, fetchRSC} from '@parcel/rsc/client';

let updateRoot = hydrate();

async function navigate(pathname, push = false) {
  let root = await fetchRSC(pathname);
  updateRoot(root, () => {
    if (push) {
      history.pushState(null, '', pathname);
    }
  });
}

// Intercept link clicks to perform RSC navigation.
document.addEventListener('click', e => {
  let link = e.target.closest('a');
  if (link) {
    e.preventDefault();
    navigate(link.pathname, true);
  }
});

// When the user clicks the back button, navigate with RSC.
window.addEventListener('popstate', e => {
  navigate(location.pathname);
});
```

</code-file>
</code-sample>

<p-note>

This example re-renders the entire page during client navigation. In a real app, it might be beneficial to load only the part of the page that changed (e.g. excluding common parts such as a sidebar). Router libraries with support for nested routes make this easier.

</p-note>

### Server functions

In a server-rendered app, React Server Functions work similarly to the [example above](#server-functions). The `hydrate` function in `@parcel/rsc/client` accepts a `callServer` function as an option, which is responsible for making a request to the server.

The server may also want to re-render the page when a Server Function is called. In this example, it returns the new page alongside the function's return value. The client updates the page accordingly.

<code-sample>
<code-file name="src/client.js">

```js
'use client-entry';

import {hydrate, fetchRSC} from '@parcel/rsc/client';

let updateRoot = hydrate({
  // Setup a callback to perform server actions.
  // This sends a POST request to the server and updates the page.
  async callServer(id, args) {
    let {result, root} = await fetchRSC('/', {
      method: 'POST',
      headers: {
        'rsc-action-id': id,
      },
      body: args,
    });
    updateRoot(root);
    return result;
  },
});

// ...
```

</code-file>
<code-file name="src/server.js">

```jsx
import {renderRequest, callAction} from '@parcel/rsc/node';

// ...

app.post('/', async (req, res) => {
  let id = req.get('rsc-action-id');
  let {result} = await callAction(req, id);
  let root = <Page />;
  if (id) {
    root = {result, root};
  }
  await renderRequest(req, res, root, {component: Page});
});
```

</code-file>
</code-sample>

<!-- TODO(v3): removed the "Static rendering" section (react-static target, .rsc output files, PageProps, MDX layouts with tableOfContents/exports, mixing static and dynamic). v3 has no static rendering: nothing in crates/ or packages-v3 handles a "react-static" target (v2 used @parcel/packager-react-static), though packages-v3/rsc still ships the PageProps/TocNode types in src/ssg.d.ts. Restore the section from the v2 docs once it's implemented. -->
