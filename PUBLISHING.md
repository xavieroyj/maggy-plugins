# Publishing (for the owner)

The registry is signed by CI with an Ed25519 key; every Maggy app has the matching public key built in.

## Once

1. **Make the key** (in the private maggy repository, `protocol/`): `npm run registry-keygen`. It writes
   `~/.maggy/registry-key.pem` (mode 600, never overwritten) and prints the public key line `ed25519:...`.
   Back the PEM up offline. **If it is lost**, no new index can be signed that the installed apps trust: every app would need
   an update with a new key built in. It never goes into a repository.
2. **The public key** goes in two places: `registry.config.json` here (`publicKey`) and `REGISTRY_PUBLIC_KEY` in the app
   (`app/src/maggy/registry.ts`, private repo).
3. **Secret**: Settings > Secrets and variables > Actions > New repository secret `MAGGY_REGISTRY_KEY` = the whole PEM file.
4. **Pages**: Settings > Pages > Build and deployment > Source: **GitHub Actions**. (Pages from a private repository needs a
   paid plan; this repository is public.)
5. Refresh the validator when the compiler changes (private repository): `npm run bundle-validator` in `protocol/`, then commit
   `tools/maggy-plugin-check.mjs` here.

## First publish

Actions > **Publish registry** > Run workflow (on `main`) is a **dry run**: it builds, signs and verifies and keeps the
result as an artifact. When it is green, push to `main` (or merge a pull request): the workflow deploys, and
`https://xavieroyj.github.io/maggy-plugins/registry.json` (and `.sig`) answer within a minute or two.

Check the live result from any machine:

```
mkdir /tmp/reg && cd /tmp/reg && curl -sO https://xavieroyj.github.io/maggy-plugins/registry.json -O https://xavieroyj.github.io/maggy-plugins/registry.json.sig
node /path/to/tools/maggy-plugin-check.mjs verify registry.json --public-key ed25519:...
```

## Each plugin or change

Merge a reviewed pull request (the `Check plugins` workflow must be green). The publish workflow runs on `main`. Bump `version`
for any change to a manifest; the check enforces it.
