# WebEditor Component Specification

This document describes how to host the reusable `WebEditor` Blazor component in another project. It documents the current implementation; it is not a promise of compatibility across future versions.

## Overview

`WebEditor` is an interactive rich-text editor that runs in a Blazor Interactive Server app. It edits HTML in the browser and emits a JSON document using the `we-content` schema. The JSON format is documented in [document-json-spec.md](document-json-spec.md).

The component is currently part of the WebEditor app rather than a standalone Razor Class Library (RCL) or NuGet package. To reuse it, extract and package the component and its dependencies in an RCL, or copy the component and required assets/services into the host project. Keep the JavaScript, CSS, component and service versions together.

## Features

- Undo and redo; bold, italic, underline; clear formatting.
- Document-width control above the editing surface with explicit `60%`, `80%`, and `100%` presets plus an optional custom pixel width. The width bar includes a 75-DPI ruler and keeps the width menu trigger on the right side. The selected width is serialized in `meta.documentWidthPercent` or `meta.documentWidthPx` and is used by preview rendering.
- Text-block controls for block alignment (`left`/`center`/`right`) and resettable block width on paragraph, heading, and blockquote blocks. Block width can be resized using the visible drag handle on the active block.
- Bulleted and numbered lists; H1, H2 and H3 headings; quote block insertion with quote-context style presets (Classic/Soft/Accent) and optional citation row; code blocks with resize support plus code-context options for line numbers, block alignment (left/center/right), and content alignment (left/center/right); left, center, right and justified alignment.
- Insert, edit and remove links.
- Insert tables up to 8 rows by 8 columns; add/remove rows and columns; merge/split cells; resize rows, columns and tables; configure header rows and cell presentation from the table context menu.
- Insert images from a URL or file. Small files can be embedded as data URLs; larger files can be uploaded to StorageService or replaced with a hosted image URL. Image display options and removal are available from the toolbar/context menu.
- Optional built-in read-only HTML and Document JSON output panes.
- JSON document updates through normal Blazor `@bind-Value` and/or `OnDocumentChanged` callbacks.

## Host requirements and assets

The host project must provide:

1. .NET 10 and a Blazor Interactive Server render mode. The component uses JavaScript interop and cannot operate as static server-rendered markup alone. The host must register and map Interactive Server components, for example:

   ```csharp
   builder.Services.AddRazorComponents().AddInteractiveServerComponents();
   builder.Services.AddSignalR(options => options.MaximumReceiveMessageSize = 512 * 1024);

   app.MapRazorComponents<App>().AddInteractiveServerRenderMode();
   ```

   Set the SignalR receive limit high enough for the configured `DotNetSyncMaxBytes`; the sample app uses 512 KiB with the component's 256 KiB default.
2. The component (`Components/WebEditor.razor`) and its service dependencies under `Services/` (or compatible equivalents in the same namespaces): `StorageServiceClient`, `ServiceCallGuard` (used by `StorageServiceClient`), `StorageServiceOptions` and `ArticleServiceOptions`.

   The rest of the sample app is not needed by the component: `Home`/`AddArticle` pages, `ArticleServiceClient`, `DocumentHtmlRenderer`, `DocumentJson`, `HtmlSafety`, the `Models/` document types and the option validators are host-side conveniences. Reuse them only if the host wants article storage, read-only preview rendering or startup validation.
3. The editor static assets, served at the expected paths:
   - `wwwroot/js/editor/` (the whole folder: `index.js` is the entry point and imports its sibling modules)
   - `wwwroot/css/editor.css`
4. The component's DI dependencies and options registration shown below. `StorageServiceClient` and both option types are injected even when uploads are disabled, so register them in that mode too.
5. For image uploads, a configured StorageService, matching tenant IDs, a valid attachment folder and an authorized image-download endpoint as described below.

Include the stylesheet and an import map in the host document (`Components/App.razor` or equivalent). The component loads the editor itself as an ES module through JS interop, so no `<script>` tag for the editor is needed:

```razor
<link rel="stylesheet" href="@Assets["css/editor.css"]" />
<ImportMap />
```

The host must serve its static files with `app.MapStaticAssets()` and map the components with `.WithStaticAssets()`. `Assets[...]` and `<ImportMap />` then fingerprint the files (including every module under `js/editor/`), so there are no hand-maintained `?v=` cache-busting strings and browsers can cache the modules indefinitely. A host that serves the files without static-asset fingerprinting still works, but it must set its own cache policy because the module files keep stable names.

```csharp
app.MapStaticAssets();
app.MapRazorComponents<App>().AddInteractiveServerRenderMode().WithStaticAssets();
```

The editor no longer exposes `window.webEditorInterop`; the component imports `js/editor/index.js` (`init`, `getDocument`, `dispose`) per instance and disposes the module reference with the component.

Register the services in `Program.cs`:

```csharp
using WebEditor.Services;

builder.Services.Configure<ArticleServiceOptions>(
	builder.Configuration.GetSection(ArticleServiceOptions.SectionName));
builder.Services.Configure<StorageServiceOptions>(
	builder.Configuration.GetSection(StorageServiceOptions.SectionName));
builder.Services.AddHttpClient<StorageServiceClient>((services, client) =>
{
	var options = services.GetRequiredService<IOptions<StorageServiceOptions>>().Value;
	client.BaseAddress = new Uri(options.BaseUrl, UriKind.Absolute);
});
```

Add `using Microsoft.Extensions.Options;` if it is not already in scope. Configure these sections in the host's settings. A minimal configuration with uploads disabled can leave upload-specific values unset, but the service registrations are still required:

```json
{
  "ArticleService": {
	"BaseUrl": "https://articles.example.invalid",
	"TenantId": "00000000-0000-0000-0000-000000000001"
  },
  "StorageService": {
	"BaseUrl": "https://storage.example.invalid",
	"TenantId": "00000000-0000-0000-0000-000000000001",
	"AttachmentFolderId": "00000000-0000-0000-0000-000000000002",
	"MaxImageBytes": 31457280
  }
}
```

Use real service URLs and IDs for the target environment. `BaseUrl` must be an absolute URI; the options classes have no built-in defaults, so the host must supply it for the `StorageServiceClient` registration even when uploads are disabled. For uploads, the StorageService tenant must be non-empty and match `ArticleService:TenantId`, and `AttachmentFolderId` must identify an existing folder. The host must also trust the StorageService HTTPS certificate when applicable.

Optional: the sample app calls `services.AddWebEditorServiceOptions(configuration)` (in `Services/ServiceOptionsExtensions.cs`) instead of the two `Configure<T>` calls to validate the settings at startup. The component does not require it, and it is stricter than the minimal uploads-disabled configuration above (it also requires the storage tenant and folder IDs), so a host that disables uploads should keep plain `Configure<T>` or write its own rules. The sample app also adds `AddStandardResilienceHandler` to its HTTP clients; the component works without it.

## Basic use

Import the component namespace if it is not already available:

```razor
@using WebEditor.Components
```

Render it within an interactive server page and bind the JSON document:

```razor
@page "/edit"
@rendermode InteractiveServer
@using global::WebEditor.Components

<WebEditor @bind-Value="DocumentJson"
		   InitialHtml="<h1>New document</h1><p>Start writing...</p>"
		   ShowToolbar="true"
		   ShowBuiltInOutputs="false"
		   ShowComponentTitle="false"
		   OnDocumentChanged="HandleDocumentChanged" />

@code {
	private string DocumentJson { get; set; } = string.Empty;

	private void HandleDocumentChanged(string json)
	{
		// Validate/deserialize and persist the JSON in the host application as needed.
	}
}
```

`Value` is the emitted Document JSON, not the editor's initial content. The editor initializes once from `InitialHtml`; it does not deserialize a `Value` JSON string to populate its content, and later changes to `InitialHtml` or `Value` do not reinitialize the editor. Supply trusted or sanitized HTML to `InitialHtml`, because it is assigned to the editor DOM as HTML.

`@bind-Value` assigns every emitted JSON update to the bound property. `OnDocumentChanged` is an optional additional callback; when both are supplied, both are invoked for an update. The callback payload follows the current Document JSON schema. The optional built-in output panes are for display/debugging; they are not required to access the value.

To read the latest value on demand (for example, in a save handler), use a component reference and await `GetCurrentDocumentAsync()`:

```razor
<WebEditor @ref="_editor" @bind-Value="DocumentJson" />
<button @onclick="SaveAsync">Save</button>

@code {
	private global::WebEditor.Components.WebEditor? _editor;
	private string DocumentJson { get; set; } = string.Empty;

	private async Task SaveAsync()
	{
		var latestJson = await (_editor ?? throw new InvalidOperationException("Editor is not ready."))
			.GetCurrentDocumentAsync();
		// Validate and save latestJson.
	}
}
```

The method throws `InvalidOperationException` if the editor is not initialized, an image upload is still pending, or the document exceeds the configured .NET synchronization limit. Handle/report that error rather than saving stale data. The sync-size limit also bounds updates sent to .NET.

## Component parameters and API

| Parameter/API | Type | Default | Description |
|---|---|---:|---|
| `ComponentTitle` | `string?` | `"WebEditor"` | Heading text shown when `ShowComponentTitle` is enabled. |
| `ShowComponentTitle` | `bool` | `false` | Show/hide the component title. |
| `ShowToolbar` | `bool` | `true` | Show/hide the editor toolbar. Hiding it does not make the content read-only. |
| `ShowBuiltInOutputs` | `bool` | `false` | Show/hide read-only HTML and JSON output text areas. |
| `InitialHtml` | `string?` | `<h1>Article title</h1><p>Start typing your article...</p>` | HTML loaded into the editing surface on first render. This is HTML, not Document JSON. |
| `Value` / `ValueChanged` | `string` / `EventCallback<string>` | Empty string / unset | Standard Blazor binding contract. Emitted value is the current serialized Document JSON. |
| `OnDocumentChanged` | `EventCallback<string>` | Unset | Additional callback receiving emitted Document JSON. |
| `InlineImageMaxBytes` | `int` | `51200` (50 KiB) | Maximum local image size embedded as a data URL. Must be positive for the configured value to be used by JavaScript; otherwise its 50 KiB fallback applies. |
| `DotNetSyncMaxBytes` | `int` | `262144` (256 KiB) | Maximum UTF-8 serialized JSON size synchronized to .NET. Must be positive for the configured value to be used by JavaScript; otherwise its 256 KiB fallback applies. |
| `EnableStorageUploads` | `bool` | `false` | Permit uploads of images larger than the inline limit to the configured StorageService. |
| `GetCurrentDocumentAsync()` | `Task<string>` | — | Returns latest JSON, or throws if unavailable, upload is pending or sync size limit is exceeded. |

## Image behavior and StorageService

The image file picker accepts image files. At or below `InlineImageMaxBytes`, the selected file is embedded in the document as a data URL. Above that limit:

- If `EnableStorageUploads` is `false`, the user is prompted for a hosted image URL; no upload is performed.
- If enabled, the component uploads the image through `StorageServiceClient`. The current client supports JPEG, PNG, GIF, WebP and AVIF, and enforces `StorageService:MaxImageBytes` (30 MiB by default). The returned object ID is written into the attachment block; the image `src` points to the host's `storage/images/{id}` route.

The host needs to provide an equivalent download route. The sample app maps `/storage/images/{id:guid}` and proxies the object from StorageService. That route is not protected by article-level authorization in this app; host applications should apply their own authentication and authorization before exposing stored images. Uploaded objects are not automatically deleted when removed from a document. Do not rely on document removal to clean up StorageService objects.

If the host is not using the existing options or service types, provide compatible registrations under `WebEditor.Services` namespaces, or adapt the component's injections and upload method. Do not enable uploads until tenant, folder, upload limits, download route and authorization are configured.

## Document output and persistence

The component emits JSON in the `we-content` schema, version 1. Treat `(schema, version)` as compatibility keys, validate incoming JSON before persistence, and preserve the original JSON if exact document round-tripping matters. The complete block, run, table and attachment structures are defined in [document-json-spec.md](document-json-spec.md).

For integrations that save articles, the host owns persistence and validation. The editor itself does not call ArticleService to save a document; ArticleService is consulted by the component only for its configured tenant ID when validating StorageService upload configuration.
