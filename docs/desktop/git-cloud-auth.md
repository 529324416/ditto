# Git cloud authentication

Cloud-workspace Git traffic is split into static provider metadata, credential strategies and a provider-agnostic transport, with a machine-local proxy and host-key checks around them. This page covers authentication, the proxy and the URL boundary; [setup flows](git-cloud-workspaces.md) and the [sync state machine](git-cloud-sync.md) describe where credentials are used.

## Auth layering

- `src/shared/git-providers.ts` holds the static `Provider` + `AuthOption`
  metadata (GitHub / Gitee, HTTPS token / SSH key, repository / account scope,
  availability and instructions). It is the single source for the UI method
  cards and the manager's option validation.
- `tools/git-sync/auth.ts` implements the `https-token` and `ssh-key`
  strategies. It validates the option input, stores/reads the secret, prepares a
  `GitAuth`, creates a short-lived private-key file for generated keys and
  cleans it up. Deploy Key and Account SSH Key share the SSH strategy; only
  their scope and instructions differ.
- `git-engine.ts` is transport only. HTTPS uses the credential helper; SSH uses
  `GIT_SSH_COMMAND`, a private known_hosts file, `BatchMode=yes`,
  `IdentitiesOnly=yes` and `StrictHostKeyChecking=yes`. The engine contains no
  provider-specific branches.
- Provider resolution maps URL → transport + provider + repo; the manager
  resolves the selected option, verifies it is available for the provider and
  that its transport matches the URL, then calls the strategy.
- The UI consumes the same metadata: method cards show repository/account scope
  and unavailable reasons. The app cannot verify that a PAT is fine-grained or
  that an SSH public key was added as a deploy key instead of an account key, so
  the UI must say so rather than claim enforcement.
- Gitee deploy keys are read-only and are marked unavailable for synchronized
  push; GitHub deploy keys can be write-enabled per repository.

## Temporary SSH key handling

- A generated private key is decrypted only for a Git operation, written to a
  short-lived file, and preflighted with `ssh-keygen -y` before Git sees it.
- On Windows the file ACL is restricted with
  `icacls /inheritance:r /grant:r <current-user>:F`; `mode 0600` alone does not
  produce the ACL OpenSSH requires and results in `UNPROTECTED PRIVATE KEY FILE`.
- The temp file is removed in a `finally` block after the Git command.

## Network proxy

- A machine-local optional proxy lives in `<userData>/workspaces/git-proxy.json`
  and is applied to every Git operation.
- `shared/git-proxy.ts` validates `http` / `https` / `socks5` / `socks5h` URLs
  without userinfo.
- HTTPS adds `http.proxy` / `https.proxy` to Git commands. SSH resolves Git for
  Windows `connect.exe` and adds a `ProxyCommand`; the actual ssh process is
  still the only SSH executor.
- Host-key probing with a proxy cannot use `ssh-keyscan` (it has no
  ProxyCommand), so the app runs a one-shot `ssh` probe with a temporary
  known_hosts + `accept-new`, reads the host key, shows its SHA256 fingerprint
  and only then writes the real known_hosts.
- Proxy settings are not workspace data and are not exported.

## HTTPS credentials

- GitHub requires the GitHub account username plus a personal access token
  (PAT). `x-access-token` is documented for GitHub App installation tokens, not
  PATs.
- Gitee uses `oauth2` / the Gitee username plus a private token.
- Account passwords and 6-digit 2FA codes are never valid Git credentials.
- A blank or invalid GitHub username is rejected before any Git command, so the
  UI cannot silently fall back to `x-access-token` for a PAT.

## SSH credentials

- A GitHub deploy key (repository scope, write-enabled by the user) and an
  account key (account scope) are separate auth options sharing one SSH
  strategy.
- Gitee account keys are writable; Gitee deploy keys are read-only and rejected
  for synchronized workspaces.
- Generated Ed25519 keys have no passphrase, are encrypted with `safeStorage`,
  are written to a temporary 0600 file only for a Git operation and removed
  afterwards.
- Imported keys can be passphrase-protected only when already loaded in the
  OpenSSH agent.
- The first SSH connection requires an explicitly confirmed SHA256 host-key
  fingerprint; the dedicated `known_hosts` file is then enforced with
  `StrictHostKeyChecking=yes`. A changed host key blocks the operation instead
  of being silently accepted.

## Proxy security

- The optional proxy URL must be unauthenticated (no userinfo), so the app does
  not persist a proxy password.
- SSH always runs through the main process, and `connect.exe` is resolved from
  the installed Git for Windows.
- The proxy-aware host-key probe still requires the normal explicit fingerprint
  confirmation; it does not switch the real known_hosts to `accept-new`.

## URL and boundary security

- HTTPS and SSH URLs are allowed for GitHub / Gitee only. Userinfo, HTTP, custom
  ports, non-`git` SSH users and self-hosted hosts are rejected.
- The URL is normalised, and the same repo key cannot be bound to two
  workspaces.
- HTTPS tokens and generated SSH private keys never reach the renderer, logs,
  the workspace or a `.ditto` export; imported SSH keys are referenced by path
  and not copied.
- Only the main process spawns Git / OpenSSH; the renderer can only call the
  typed `window.ditto.gitSync` bridge.
