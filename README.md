# Suno for Activepieces

Create and remix Suno music through Ace Data Cloud. The Piece has twelve actions for generation, continuation, joining, style, lyrics, uploads, covers, stems, vocal segments and single or batch task lookup. A successful asynchronous submission returns a task ID; it does not mean the result is ready.

**Distribution:** [`@acedatacloud/piece-suno`](https://www.npmjs.com/package/@acedatacloud/piece-suno) is a public npm package with provenance. This source targets version `0.1.9`; see npm for the published version. It is not listed in the shared Activepieces catalog. Activepieces currently permits external authors to publish Pieces as their own packages while unsolicited monorepo pull requests are paused. [中文指南](README.zh-CN.md)

Set the song generation `model` to `chirp-v6.1` for standard V6.1 or `chirp-v6.1-wild` for variations in style and instrumentation.

## 1. Install the Piece

In Activepieces 0.92.2, open **Platform Admin → Catalogue → Pieces → Install Piece**. Select **NPM Registry**, enter `@acedatacloud/piece-suno` and the published version (this release targets `0.1.9`), then choose **Install**. On the Community Edition instance tested for this guide, **Packed Archive (.tgz)** was disabled in the UI.

After installation, open a flow and search for **Suno** when adding an action. Check the Piece name, Suno icon and twelve actions before configuring credentials. A package in a repository or on npm is not automatically listed for every Activepieces user; the administrator must install it in the target instance.

These historical screenshots show version 0.1.0, two actions and its former Ace logo in an isolated Activepieces CE 0.92.2 instance. The current package uses the Suno icon. They show instance installation, not a shared catalog listing:

![Installed Suno Piece in the instance administrator catalog](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/01-installed-catalog.jpg)
![Suno actions in the flow search](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/02-action-search.jpg)

For developers, the package can be built without a key:

```bash
npm ci --legacy-peer-deps
npm test
npm pack
```

The `.tgz` contains compiled JavaScript and declarations. Do not put a key in the archive or a flow export.

## 2. Get an Ace Data Cloud API key

The Applications page prepares your **General Application** card automatically after sign-in. If the card has no key, select **Create API Key** first. A General key can access the services your account is entitled to use; a service-specific key is limited to that service.

1. Sign in to [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen).
2. Use the **General Application** card and confirm your account has **Suno** access. Check the current [pricing](https://platform.acedata.cloud/models?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen) before generating. If its balance is low, click **Top Up** on that card.
3. Click the copy button beside **API KEY** on the application card, or open **Manage Keys → Create** to create a separate key named `Activepieces Suno`. Set expiry, usage limits and API restrictions as needed, then copy the created key. If you restrict **Allowed APIs**, include `/suno/audios` and `/suno/tasks`, plus `/suno/style`, `/suno/vox`, `/suno/lyrics` and `/suno/upload` when using those actions.

Use the API key itself in Activepieces, without a `Bearer ` prefix. A platform management token is not a generation API key. Keep the key in an Activepieces connection, never a prompt or flow export.

## 3. Configure a first flow

1. Choose **Start from scratch**, then select a trigger suitable for your project. For the tested on-demand example, install the official `@activepieces/piece-manual-trigger` version `0.0.8` if it is not already in your instance, and choose **Manual Trigger**.
2. Add **Suno → Create Suno audio task**. Create a connection with the Ace Data Cloud API key.
3. Use model `chirp-v6`, turn **Instrumental only** on, and enter this music description:

   ```text
   A short gentle instrumental piano melody for a sunrise, no vocals.
   ```

4. Optionally set **Target duration in seconds** to `10`. This is a target, not a guaranteed track length.
5. Run the creation action **once**. Save its `task_id`. Disable automatic retries on this action if your flow retries failed steps, because a repeated creation is a new billable task.
6. Add **Get Suno task** and map **Task ID** from the creation action's `task_id` output. It makes one read-only query. If it returns `pending`, wait and query that **same task ID** again. In a repeated flow, keep the creation action outside the repeat path.
7. When `status` is `succeeded` and `success` is `true`, open a URL in `media_urls`. An audio preview while the task is pending is not a final result. If status is `failed`, inspect the task or trace ID in Ace Data Cloud request history.

You can [download the credential-free quickstart flow](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-quickstart.json) and import it with **Automations → Import → Import Flow**. The import was tested in Activepieces 0.92.2: both Suno actions and the `task_id` mapping survived. Both actions intentionally show **Select a connection** after import; configure your own key before running. The sample does not contain the test task ID, connection ID or API key.

![Imported creation action with its connection left empty](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/03-imported-create-config.jpg)
![Imported lookup action mapping the previous task ID](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/04-imported-flow.jpg)

The request shape below is a credential-free reference for the two actions. It is also copyable with a key stored in the `ACEDATACLOUD_API_TOKEN` environment variable:

```bash
curl -X POST https://api.acedata.cloud/suno/audios \
  -H "Authorization: Bearer $ACEDATACLOUD_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"action":"generate","model":"chirp-v6","prompt":"A short gentle instrumental piano melody for a sunrise, no vocals.","instrumental":true,"duration":10,"async":true}'
```

Copy the returned `task_id` and query it without submitting another generation:

```bash
curl -X POST https://api.acedata.cloud/suno/tasks \
  -H "Authorization: Bearer $ACEDATACLOUD_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"action":"retrieve","id":"<the same task_id>"}'
```

## 4. Custom music, extension and joining

1. Select **Create custom Suno audio task**. Enter exact **Lyrics** or a **Lyric prompt** for vocal music, plus optional **Music style** and **Title**. If both lyrics and lyric prompt are entered, the exact lyrics take precedence. For instrumental music, turn **Instrumental only** on and leave both lyric fields empty. The optional target duration is 10–360 whole seconds and may not be achieved. The catalog recommends the three v6 models for new integrations; older model choices are marked legacy and may have different limits and prices.
2. Query the returned task ID using **Get Suno task**. Only after it succeeds, choose the original song's `result.data[].id`: this is the **audio ID**, not `task_id`.
3. Use **Extend Suno audio** with that audio ID and a positive **Continue at** time in seconds. In simple mode enter a music description; for custom lyrics and style, enable **Custom lyrics and style** and fill the same fields as above. These instructions affect the new segment. The extension submission has its own task ID; query it until complete.
4. An extension result is a continuation clip, not the full original song. To join it, copy the finished extension's `result.data[].id` into **Join Suno audio clips**, submit once, and query that new task ID to get the complete song.

Import any of these credential-free two-step examples: [custom creation](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-custom-quickstart.json), [extension](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-extend-quickstart.json), and [join](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-concat-quickstart.json). Replace the `<...audio-id>` placeholder with a real finished clip ID and configure your own connection. Run each stage only after the previous task has finished. The examples deliberately do not automatically resubmit a creation or chain a still-pending clip into a paid operation.

Each creation, extension and join is a separate request that may incur a charge. Disable flow-level automatic retries on all three. If a submission times out or returns no task ID, inspect request history before trying again. A missing task, mismatched returned task ID, finished song without audio, or finished vocal extraction without its ID raises an error instead of being presented as success. Pending previews are withheld from `result` and `media_urls`.

## 5. Style and vocal segments

**Optimize Suno style** sends one style prompt and returns the synchronous response. Map `data.upsampled_tags` into the **Music style** field of a custom music action. The service can return an unchanged prompt; a missing style or failed request is an error. [Style example](examples/suno-style-quickstart.json)

**Extract a Suno vocal segment** takes an existing Suno audio ID and a time range with `0 ≤ start < end` and duration under 30 seconds. It submits once and returns a task ID. Use **Get Suno task** with that same ID; after `status=succeeded`, the vocal ID is `result.data.id`. Some completed results include `result.data.vocal_audio_url`; others contain only the vocal ID, so `media_urls` can be empty. This action extracts a short segment for use with voice personas; it is not full-track stem separation. [Vocal segment example](examples/suno-vox-quickstart.json)

Style optimization and vocal extraction may incur charges. Disable flow-level automatic retries; after an ambiguous response, inspect request history before trying again. Do not treat a pending preview as a final result.

## 6. Lyrics, references, covers and stems

**Generate Suno lyrics** returns completed lyric candidates synchronously in `data`, including each candidate's `text`, `title` and `tags`. Choose the default or Remi v1 lyric model. [Lyrics example](examples/suno-lyrics-quickstart.json)

**Upload a Suno reference audio** accepts a publicly reachable URL for audio you are authorized to use. Standard mode can return a completed `audio_id` immediately. Enhanced mode requires HTTPS and a name, and returns a task ID; query it with **Get Suno task** until success, then use `result.data.audio_id`. An optional Persona ID is supported only in standard mode. A callback, when supplied, must use HTTPS. [Upload example](examples/suno-upload-quickstart.json)

**Create a Suno cover** accepts a finished song ID or uploaded audio ID; select the matching source type. **Separate Suno stems** offers vocals/instrumental or all available stems. Both return task IDs: query the same ID until success and read the finished items in `result.data` and `media_urls`. [Cover example](examples/suno-cover-quickstart.json) · [Stems example](examples/suno-stems-quickstart.json)

**Get Suno task** and **Get multiple Suno tasks** also recognize completed lyrics and style results without requiring audio. Batch lookup queries up to 50 distinct IDs in one request. `items` follows the requested order; pending items hide media previews. If any requested ID is missing, duplicated or mismatched, the action reports an error instead of returning an incomplete list. [Batch example](examples/suno-batch-quickstart.json)

Lyrics, uploads, covers and stem separation may incur charges. Disable flow-level automatic retries on creation actions. This Piece does not yet expose every Suno API operation, such as section replacement or custom-model management.

## 7. Check cost and troubleshoot

Confirm the **one** creation request, task ID and Credits deduction in [Ace Data Cloud request history and billing](https://platform.acedata.cloud/console/usages?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen). Task queries do not create another song. Current prices and entitlements may change; read them in the console before each paid generation.

| Result | Action |
| --- | --- |
| 401 or 403 | Recheck the full API key, Suno access, expiry and Allowed APIs for the selected actions. |
| 400 | Check model, prompt and optional duration (whole seconds from 10 to 360). |
| `pending` | Wait and query the same ID. Do not repeat the creation action. |
| 429 | Reduce concurrency and wait. Avoid automatic paid retries. |
| Timeout or 5xx during creation | Inspect request history before trying again: the task may already have been accepted. |
| `failed` | Use the task or trace ID to inspect the failed request; do not share the key. |

The Piece sends the selected inputs and API key to `https://api.acedata.cloud`. It returns only final media URLs and removes internal routing fields from task output. [Source](https://github.com/AceDataCloud/SunoActivepieces) · [Support](https://github.com/AceDataCloud/SunoActivepieces/issues) · dev@acedata.cloud.

API requests verify HTTPS certificates and stay on `api.acedata.cloud`. Transport failures and HTTP errors are not retried automatically; inspect request history before resubmitting a creation. HTTPS proxy configuration is not supported by this transport.

## Visual setup references

![Copy a key or open Manage Keys: real redacted Ace console](docs/screenshots/get-api-key-en.png)

![Official Activepieces generic installation dialog](docs/screenshots/install-piece.png)

References reused on 2026-10-18; [fixed sources and limits](docs/screenshots/onboarding-source.json). The installation picture is an official generic reference, not proof this Piece is in the shared catalog. After administrator installation, search the service name, select **Suno** from the installed `@acedatacloud/piece-suno` package, and keep the raw API key in the action connection. Source PR, immutable npm release, official shared-catalog acceptance and first use are separate stages.
