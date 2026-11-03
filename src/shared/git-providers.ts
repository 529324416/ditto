/**
 * Static provider / auth-method metadata.
 *
 * This file is intentionally dependency-free so it can be shared by the main
 * process, the renderer and tests. Providers describe *what* can be used for a
 * host; the main-process auth strategies describe *how* a credential is stored
 * and turned into a Git credential.
 */

export type GitAuthStrategyId = 'https-token' | 'ssh-key'
export type GitTransport = 'https' | 'ssh'
export type GitAuthScope = 'repository' | 'account' | 'both'

export interface GitAuthOption {
  id: string
  providerId: string
  strategyId: GitAuthStrategyId
  transport: GitTransport
  scope: GitAuthScope
  label: string
  description: string
  recommended: boolean
  available: boolean
  unavailableReason?: string
  docsUrl?: string
  instructions: readonly string[]
}

export interface GitProviderDefinition {
  id: string
  label: string
  hosts: readonly string[]
  sshHost: string
  defaultBranch: string
  defaultUsername: string | null
  requiresAccountUsername: boolean
  hostKeyDocsUrl: string
  authOptions: readonly GitAuthOption[]
}

const GITHUB: GitProviderDefinition = {
  id: 'github',
  label: 'GitHub',
  hosts: ['github.com'],
  sshHost: 'github.com',
  defaultBranch: 'main',
  defaultUsername: null,
  requiresAccountUsername: true,
  hostKeyDocsUrl:
    'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints',
  authOptions: [
    {
      id: 'github-pat',
      providerId: 'github',
      strategyId: 'https-token',
      transport: 'https',
      scope: 'both',
      label: 'HTTPS access token',
      description:
        'GitHub username + personal access token. Prefer a fine-grained token limited to this repository; a classic token is account-wide.',
      recommended: true,
      available: true,
      docsUrl:
        'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens',
      instructions: [
        'Use your GitHub username, not an email address or x-access-token.',
        'Create a fine-grained PAT for this repository with Contents: Read and write; Metadata: Read is added automatically.',
        'Never enter your account password or the 6-digit authenticator code.',
        'A classic PAT with repo scope is account-wide; it still works, but is not the recommended option.'
      ]
    },
    {
      id: 'github-deploy-key',
      providerId: 'github',
      strategyId: 'ssh-key',
      transport: 'ssh',
      scope: 'repository',
      label: 'SSH deploy key',
      description:
        'Repository-scoped SSH key. Ditto generates a key per workspace; add it to this repository with Allow write access.',
      recommended: true,
      available: true,
      docsUrl: 'https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys',
      instructions: [
        'Generate a key in Ditto, then copy its public key.',
        'Open the repository on GitHub: Settings -> Deploy keys -> Add deploy key.',
        'Paste the public key and enable Allow write access.',
        'Do not add this key to your account SSH keys if you want repository-only access.',
        'A GitHub deploy key can only be attached to one repository; Ditto creates one per workspace.'
      ]
    },
    {
      id: 'github-account-key',
      providerId: 'github',
      strategyId: 'ssh-key',
      transport: 'ssh',
      scope: 'account',
      label: 'SSH account key',
      description:
        'Account-scoped SSH key for every repository your GitHub account can write. Use this only if you accept account-wide access.',
      recommended: false,
      available: true,
      docsUrl: 'https://docs.github.com/en/authentication/connecting-to-github-with-ssh/adding-a-new-ssh-key-to-your-github-account',
      instructions: [
        'Generate or choose a key in Ditto.',
        'Add the public key to your GitHub account: Settings -> SSH and GPG keys -> New SSH key.',
        'This key is account-wide: it can be used for every repository you can write.',
        'Prefer the deploy-key option for repository-only access.'
      ]
    }
  ]
}

const GITEE: GitProviderDefinition = {
  id: 'gitee',
  label: 'Gitee',
  hosts: ['gitee.com'],
  sshHost: 'gitee.com',
  defaultBranch: 'main',
  defaultUsername: 'oauth2',
  requiresAccountUsername: false,
  hostKeyDocsUrl: 'https://help.gitee.com/account/ssh',
  authOptions: [
    {
      id: 'gitee-private-token',
      providerId: 'gitee',
      strategyId: 'https-token',
      transport: 'https',
      scope: 'account',
      label: 'HTTPS private token',
      description:
        'Gitee username (or oauth2) + private token. Gitee private tokens are account-scoped.',
      recommended: true,
      available: true,
      docsUrl: 'https://help.gitee.com/account/private-token',
      instructions: [
        'Use oauth2 or your Gitee username.',
        'Create a private token with project access.',
        'With two-factor authentication enabled, the account password cannot be used for Git over HTTP.'
      ]
    },
    {
      id: 'gitee-account-key',
      providerId: 'gitee',
      strategyId: 'ssh-key',
      transport: 'ssh',
      scope: 'account',
      label: 'SSH account key',
      description:
        'Account-scoped SSH key. Gitee deploy keys are read-only, so SSH push requires an account key.',
      recommended: true,
      available: true,
      docsUrl: 'https://help.gitee.com/account/ssh',
      instructions: [
        'Add the public key to your Gitee account: Settings -> SSH keys.',
        'This key is account-wide.',
        'Gitee deploy keys are read-only; they cannot be used for pushes by Ditto.'
      ]
    },
    {
      id: 'gitee-deploy-key',
      providerId: 'gitee',
      strategyId: 'ssh-key',
      transport: 'ssh',
      scope: 'repository',
      label: 'SSH deploy key',
      description: 'Not available for synchronized cloud workspaces.',
      recommended: false,
      available: false,
      unavailableReason:
        'Gitee deploy public keys are read-only. Ditto needs write access, so use an account SSH key or a private token.',
      instructions: []
    }
  ]
}

export const GIT_PROVIDERS: readonly GitProviderDefinition[] = [GITHUB, GITEE]

export const GIT_PROVIDER_IDS: readonly string[] = GIT_PROVIDERS.map((provider) => provider.id)

export function gitProviderForHost(host: string): GitProviderDefinition | null {
  const normalized = host.trim().toLowerCase().replace(/^www\./, '')
  if (!normalized) return null
  return GIT_PROVIDERS.find((provider) => provider.hosts.includes(normalized)) ?? null
}

export function gitProviderById(id: string): GitProviderDefinition | null {
  return GIT_PROVIDERS.find((provider) => provider.id === id) ?? null
}

export function gitProviderForRepoKey(repoKey: string): GitProviderDefinition | null {
  const host = repoKey.split('/')[0] ?? ''
  return gitProviderForHost(host)
}

export function gitAuthOption(providerId: string, optionId: string | null | undefined): GitAuthOption | null {
  if (!optionId) return null
  const provider = gitProviderById(providerId)
  return provider?.authOptions.find((option) => option.id === optionId) ?? null
}

export function defaultGitAuthOption(providerId: string, transport?: GitTransport): GitAuthOption | null {
  const provider = gitProviderById(providerId)
  if (!provider) return null
  const available = provider.authOptions.filter((option) => option.available)
  if (transport) {
    const match = available.find((option) => option.transport === transport && option.recommended)
    if (match) return match
    const first = available.find((option) => option.transport === transport)
    if (first) return first
  }
  return available.find((option) => option.recommended) ?? available[0] ?? null
}

export function gitAuthOptionLabel(option: GitAuthOption | null): string {
  if (!option) return 'UNCONFIGURED'
  if (option.scope === 'repository') return `${option.label} / REPOSITORY`
  if (option.scope === 'account') return `${option.label} / ACCOUNT`
  return `${option.label} / REPOSITORY OR ACCOUNT`
}
