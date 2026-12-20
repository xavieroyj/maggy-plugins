# Maggy plugins

The official plugin registry (`@maggy`) for [Maggy](https://github.com/xavieroyj/maggy), the ESP32 desk pet. The Maggy
app is the store: it reads the signed index published from this repository,

```
https://xavieroyj.github.io/maggy-plugins/registry.json        the index
https://xavieroyj.github.io/maggy-plugins/registry.json.sig    Ed25519 signature over the index's exact bytes
https://xavieroyj.github.io/maggy-plugins/<name>.json          one manifest per plugin
```

This registry holds **Maggy's own plugins only**; it takes no plugins from outside. To publish yours, host your own registry
on your own GitHub: see [Host your own registry](#host-your-own-registry). CI checks every change here, and CI on `main`
builds, signs and publishes the index. **Nothing is published by hand.**

## What a plugin is

The phone app compiles a JSON manifest and the user's settings into a small *job* for Maggy.
A **poll** plugin fetches a public HTTPS API on a schedule and displays a glance page.
A **push** plugin receives JSON from a sender on the local network and can show a card, play an eye reaction or update a page.
The manifest contains data only. Maggy provides the rendering and runs no plugin code.

Point your editor at [`manifest.schema.json`](manifest.schema.json) with `"$schema": "../../manifest.schema.json"`.
Start with [Weather](plugins/weather) for settings and lookup tables, [Hacker News](plugins/hacker-news) for a
rotating list, or [Claude Code](plugins/claude-code-plugin) for permission prompts and replies.

```
plugins/<name>/manifest.json            the plugin; "id" is "@maggy/<name>"
plugins/<name>/samples/settings.json    example settings (what a user might type)
plugins/<name>/samples/*.response.json  poll only: example API responses
plugins/<name>/samples/*.post.json      push only: example JSON request bodies
registry.config.json                    namespace, name and the public key of the registry
revoked.json                            plugins turned off on every phone (see Revocation)
tools/maggy-plugin-check.mjs            the checker CI runs (a single file; Node 22+)
```

## Write a push card

In [your registry](#host-your-own-registry), replace `@yourname` with your namespace. Save this as
`plugins/build-note/manifest.json`:

```json
{
  "$schema": "../../manifest.schema.json",
  "schema": 1,
  "id": "@yourname/build-note",
  "name": "Build",
  "version": "1.0.0",
  "description": "Show a short message when a local build finishes.",
  "author": "Your name",
  "icon": "code",
  "minEngine": 2,
  "permissions": { "surfaces": ["card"] },
  "source": {
    "type": "push",
    "routes": [
      {
        "when": { "$.event": "finished" },
        "card": {
          "body": "{{$.message | truncate(400)}}",
          "animation": "fade",
          "timeout": 20
        }
      }
    ]
  }
}
```

Create `plugins/build-note/samples/settings.json` containing `{}` and
`plugins/build-note/samples/finished.post.json` containing `{"event":"finished","message":"All checks passed."}`.
Run the [local checker](#checking-locally). After installation, send that same JSON object to the plugin's
push URL with `Content-Type: application/json` and `Authorization: Bearer <plugin token>`. Keep the token out of
manifests, sample files and logs. Use HTTPS with the device certificate verified.

Maggy runs the first matching route. This example displays the **BUILD** badge and the message.
Supply `card.title`, `card.body`, or both. Omit `title` for a body-only card. A title template that resolves
to missing or empty data still falls back to the plugin id's name. The top-level `icon` identifies the plugin;
`card.icon` is optional. Omit it for text alone.

### Choose an entrance

Omit `card.animation` for an immediate card. To animate one route, set its `card.animation` to one of these
literal strings. The colors follow the user's eye color. No image files are needed.

| Value | What appears before or with the card | Duration |
| --- | --- | ---: |
| `fade` | Badge and content fade in together, with no introductory graphic | 200 ms |
| `terminal` | Terminal prompt with a blinking cursor | 860 ms |
| `stamp` | A checkmark drawn inside a circle | 860 ms |
| `heartbeat` | A heart outline beats twice | 860 ms |
| `orbit` | A dot with a trail circles the center | 860 ms |
| `pulse` | Two expanding rings | 860 ms |
| `paper-plane` | A plane flies up, unfolds and fades into the card; the final card omits its icon | 1,640 ms |

Animation and delivery are independent. By default, a card can queue. On devices supporting live-only delivery,
send `Maggy-Delivery: live-only` as an HTTP header to require immediate availability. A busy device replies
`503` with `Maggy-Result: busy`. For a live-only card without actions, `shown` means the reveal finished;
it doesn't confirm the person read it. Action cards wait for an answer or timeout over HTTPS.

Use an app and firmware that support these options. For older installations, include `title` and omit
`animation`. Keep time-sensitive prompts immediate so the recipient has the full response window.

## Checking locally

```
node tools/maggy-plugin-check.mjs check plugins/
node tools/maggy-plugin-check.mjs check plugins/ --published https://xavieroyj.github.io/maggy-plugins/registry.json
```

No `npm install`: the file is self-contained. The second form also applies the version rules. What is checked, for each
plugin, with a message that names the file and field:

- the manifest passes the schema and the compiler's own checks (templates, filters, hosts, secrets, icons, limits);
- the id is `@maggy/<name>` and the folder is `plugins/<name>/`;
- `samples/settings.json` and at least one `samples/*.response.json` (poll) or `samples/*.post.json` (push) exist and are JSON; the manifest **compiles with the
  sample settings**, and the compiled job is at most 4096 bytes;
- **every response path the glance reads exists in at least one sample response** (`$.current.temperature_2m`, the paths
  inside an `each`, ...). Record a real response with `curl`; trim it if it is long (Maggy reads at most 64 KB), but keep
  every field the plugin uses;
- versions (below).

To try the whole publishing chain with a throwaway key, `build plugins/ out/` and `sign out/registry.json`
(`MAGGY_REGISTRY_KEY` holds the PEM) are what CI runs; `verify out/registry.json` checks the result.

## Official OpenCode plugin import

CI imports `@maggy/opencode-plugin` from the public
[`xavieroyj/maggy-opencode-plugin`](https://github.com/xavieroyj/maggy-opencode-plugin) repository. It fetches only
`plugins/opencode-plugin/manifest.json` and JSON files in that plugin's `samples/` directory, and treats them strictly as
data; no source checkout, source code execution, or source-repository credentials are used. Both workflows first copy
the checked-in plugins into a runner-temp staging directory and import there, so no generated copy is committed.

The source is pinned in [`tools/maggy-opencode-plugin.ref`](tools/maggy-opencode-plugin.ref) to the approved release's
full, immutable 40-character commit SHA. To update the source later, change that same file to the new approved commit SHA.
Pull-request checks and registry publishing both read that pin through `tools/import-opencode-plugin.mjs`.

For local testing, pass the canonical plugin directory explicitly:
`node tools/import-opencode-plugin.mjs /tmp/plugins --source /path/to/maggy-opencode-plugin/plugins/opencode-plugin`.

## Rules for official plugins

Every plugin here follows these rules (good practice for your own registry too):

- **Hosts are public HTTPS APIs** that anyone can call, with a publicly trusted certificate, and the plugin needs nothing
  else to run. Domain names only (no IP addresses, no `.local`, no ports); at most 4. No hosts that exist to track people,
  no URL shorteners or redirectors, no host the author controls only to see who uses it (an *adapter* the author hosts is
  allowed only if it is needed to turn an API into one response, is public, and is named plainly in the description).
- **What is sent is shown.** The install screen tells the user which of their settings go to which host ("Your place is sent
  to api.open-meteo.com"). Do not put settings in a request that the plugin does not need. Secrets (API keys) go only in the
  URL or a header of a request to a declared host, never on Maggy's screen.
- **No tracking**: no user identifiers, device identifiers or analytics parameters in URLs or headers.
- **A fair poll rate**: no more often than the API's terms allow, never under 5 minutes. Say in the description what the
  plugin needs (an account, a key) and where to get it.
- **It does what its name and description say**, with honest text and a fitting icon (one of Maggy's 49 icons).
- Terms of use of the API allow this use. Public APIs that need no key are preferred.

## Versioning

`version` is SemVer. CI compares every manifest with the published one:

- a changed manifest needs a **higher** version; a published version's manifest **never changes** (the index pins each
  manifest by SHA-256);
- a plugin that disappears from `plugins/` leaves the store; phones that have it keep it. To turn it off, revoke it.

Updates are never automatic: the app shows "Update available" and the user taps Update. If the new version adds hosts,
surfaces or settings, the update screen shows what is new and asks for any new setting values.

## Revocation

To turn a plugin (or some versions) off on every phone, add an entry to [`revoked.json`](revoked.json):

```json
[
  { "id": "@maggy/weather", "versions": ["1.0.0"], "reason": "The API shut down." },
  { "id": "@maggy/example", "reason": "It sent more than it said." }
]
```

`versions` left out means every version. The next time a phone refreshes the index, the app removes the plugin from Maggy,
deletes its settings from the phone and tells the user why (`reason` is shown to them: write it for a person). A revoked
version is left out of the store and cannot be installed. Revoke the old versions and publish a fixed one with a higher
version to replace them.

## Host your own registry

Anyone can run a registry of their own; people add it in the Maggy app (*Plugins*, *Plugin store*, *Add a registry*). You host it, on your own GitHub, with your own
key: nothing is hosted or reviewed by Maggy, and the app says so (your plugins show as *Unverified*, never *Official*).

1. **Copy this layout** into your own repository: `plugins/<name>/manifest.json` with `samples/`, `registry.config.json`, `revoked.json` (`[]`),
   `tools/maggy-plugin-check.mjs` and `.github/workflows/publish.yml`. Remove the official plugins.
2. **Make a key**: `node tools/maggy-plugin-check.mjs keygen ~/.maggy/my-registry-key.pem` (give a file name: the default would be the official one's). It writes the
   private key (mode 600; it never overwrites) and prints the public key and its **fingerprint**. Keep the private key safe and backed up offline: if it is lost you
   can only start a new registry key, and everyone who added you is asked to trust it (below).
3. **Set your namespace** in `registry.config.json`: `{ "namespace": "@yourname", "name": "Your plugins", "publicKey": "ed25519:…" }`. The namespace is yours alone, lower case,
   letters, digits and `-`; **`@maggy` is reserved** and the app refuses a registry that claims it. Every plugin's `id` is `@yourname/<name>` and its folder is `plugins/<name>/`.
4. **Check, build, sign, verify**:
   ```
   node tools/maggy-plugin-check.mjs check plugins/
   node tools/maggy-plugin-check.mjs build plugins/ out/
   MAGGY_REGISTRY_KEY="$(cat ~/.maggy/my-registry-key.pem)" node tools/maggy-plugin-check.mjs sign out/registry.json
   node tools/maggy-plugin-check.mjs verify out/registry.json
   ```
   `out/` is what a registry serves: `registry.json`, `registry.json.sig` and one `<name>.json` per plugin.
5. **Publish with GitHub Pages**: Settings > Pages > Source: *GitHub Actions*; add your private key (the whole PEM) as the repository secret `MAGGY_REGISTRY_KEY`; in
   `publish.yml` change the `--published https://…/registry.json` address to your own site's (it is how the version rules know what is live). Pushing to `main` builds,
   signs and deploys; running it by hand is a dry run.
6. **Share it**: your site is `https://yourname.github.io/yourrepo/`, so people can type the short form `yourname/yourrepo`, the full address, or open your **add link**
   `maggy://registry-add?url=https%3A%2F%2Fyourname.github.io%2Fyourrepo%2F` (put it on a web page or in your README; the app opens its Add screen with the address filled
   in and adds nothing until the person confirms). A repository named `yourname.github.io` is served at the root: use the full address, not the short form.
   **Publish your key's fingerprint** somewhere other than the registry (your README, your profile): the app shows it when someone adds you.

Things that follow from this: your registry can only list and revoke plugins of its own namespace; the key is pinned in each phone when it adds you, and if you ever sign with
a different key, the app **turns your registry off** on that phone until the person trusts the new key (so tell people before you rotate it, with the new fingerprint);
plugins people installed from you stay on their Maggy if they remove your registry.

## Publishing (owner)

See [`PUBLISHING.md`](PUBLISHING.md): the one-time setup (Pages, the signing key) and the first publish.

## License

MIT (see `LICENSE`). `tools/maggy-plugin-check.mjs` bundles Zod and the noble crypto libraries, also MIT; their notices are at the end of `LICENSE`.
