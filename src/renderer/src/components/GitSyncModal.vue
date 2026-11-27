<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Cloud, Copy, FileKey, KeyRound, ShieldCheck, X } from '@lucide/vue'
import { copyTextToClipboard } from '@renderer/tools/ditto-links/clipboard'
import {
  gitAuthOptionLabel,
  gitProviderById,
  type GitAuthOption
} from '@shared/git-providers'
import {
  parseGitRepoUrl,
  type GitSshKeyInfo,
  type GitSyncConnectionInput,
  type GitSyncHostKeyInfo
} from '@shared/git-sync'
import {
  adoptCloudWorkspace,
  chooseGitSshKey,
  clearGitSyncMessage,
  connectGitRepo,
  generateGitSshKey,
  getGitSshKey,
  reconnectGitRepo,
  replaceGitToken,
  scanGitHostKey,
  useGitSyncStore,
  type GitSyncModalMode
} from '@renderer/stores/gitSync'

const props = defineProps<{ mode: GitSyncModalMode }>()
const emit = defineEmits<{ close: []; success: [] }>()

const gitState = useGitSyncStore()
const repoInput = ref<HTMLInputElement | null>(null)
const tokenInput = ref<HTMLInputElement | null>(null)
const localError = ref<string | null>(null)
const keyBusy = ref(false)
const hostKeyBusy = ref(false)
const copiedKey = ref(false)
const generatedKey = ref<GitSshKeyInfo | null>(null)
const hostKey = ref<GitSyncHostKeyInfo | null>(null)
const hostKeyTrusted = ref(false)
const form = reactive({
  repoUrl: '',
  branch: '',
  authOptionId: '',
  username: '',
  token: '',
  sshKeySource: 'generated' as 'generated' | 'imported',
  sshKeyPath: '',
  autoSync: true,
  intervalMinutes: 5
})

const isToken = computed(() => props.mode === 'token')
const submitting = computed(() => gitState.busy)
const parsedRepo = computed(() => parseGitRepoUrl(form.repoUrl))
const provider = computed(() =>
  parsedRepo.value ? gitProviderById(parsedRepo.value.providerId) : null
)
const authOptions = computed<readonly GitAuthOption[]>(
  () => provider.value?.authOptions ?? []
)
const selectedOption = computed(
  () => authOptions.value.find((option) => option.id === form.authOptionId) ?? null
)
const isSsh = computed(() => selectedOption.value?.strategyId === 'ssh-key')
const requiresGithubUsername = computed(
  () => selectedOption.value?.strategyId === 'https-token' && provider.value?.requiresAccountUsername === true
)
const usernamePlaceholder = computed(() => {
  if (provider.value?.requiresAccountUsername) return 'your GitHub username'
  if (provider.value?.id === 'gitee') return 'oauth2 / Gitee username'
  return 'account username'
})
const authLabel = computed(() => gitAuthOptionLabel(selectedOption.value))
const hostKeyChanged = computed(
  () => Boolean(hostKey.value?.known && !hostKey.value?.matchesKnown)
)
const hostKeyReady = computed(
  () =>
    Boolean(hostKey.value) &&
    (hostKey.value?.known ? Boolean(hostKey.value.matchesKnown) : hostKeyTrusted.value)
)
const keyReady = computed(
  () =>
    (form.sshKeySource === 'generated' && Boolean(generatedKey.value?.publicKey)) ||
    (form.sshKeySource === 'imported' && Boolean(form.sshKeyPath.trim()))
)

const title = computed(() => {
  switch (props.mode) {
    case 'publish':
      return 'PUBLISH TO GIT CLOUD'
    case 'adopt':
      return 'ADD CLOUD WORKSPACE'
    case 'reconnect':
      return 'RECONNECT CLOUD REPOSITORY'
    default:
      return 'REPLACE ACCESS TOKEN'
  }
})

const copy = computed(() => {
  switch (props.mode) {
    case 'publish':
      return 'Publish this local workspace as the baseline. The remote repository must be completely empty — no README, license or first commit.'
    case 'adopt':
      return 'Add an existing Ditto cloud workspace. After submitting, choose an empty local folder; the repository is checked out there and registered as a cloud workspace.'
    case 'reconnect':
      return 'Reconnect this workspace to its existing repository. Cloud data wins; any unsynced local changes are backed up before the pull.'
    default:
      return 'Replace the access token for this cloud workspace. The token is encrypted with the operating system credential store.'
  }
})

const submitLabel = computed(() => {
  switch (props.mode) {
    case 'publish':
      return 'PUBLISH BASELINE'
    case 'adopt':
      return 'CHOOSE FOLDER & ADD'
    case 'reconnect':
      return 'RECONNECT & PULL'
    default:
      return 'SAVE TOKEN'
  }
})

function close(): void {
  emit('close')
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  clearGitSyncMessage()
  const status = gitState.status
  if (!isToken.value && status?.mode === 'cloud' && status.configured) {
    if (status.repoUrl) form.repoUrl = status.repoUrl
    if (status.authOptionId) form.authOptionId = status.authOptionId
    if (status.authStrategyId === 'ssh-key') {
      form.sshKeySource = status.sshKeySource ?? 'generated'
      if (status.sshKeySource === 'imported' && status.sshKeyPath) {
        form.sshKeyPath = status.sshKeyPath
      }
      if (status.sshKeySource === 'generated' && status.sshPublicKey) {
        generatedKey.value = {
          providerId: status.providerId ?? '',
          publicKey: status.sshPublicKey,
          fingerprint: status.sshKeyFingerprint ?? '',
          source: 'generated',
          path: null
        }
      }
    }
  }
  if (!isToken.value && status?.sshKeySource !== 'imported') {
    void getGitSshKey().then((info) => {
      if (info && !generatedKey.value) {
        generatedKey.value = info
        if (!form.sshKeySource) form.sshKeySource = 'generated'
      }
    })
  }
  window.addEventListener('keydown', onKeydown)
  requestAnimationFrame(() => {
    if (isToken.value) tokenInput.value?.focus()
    else repoInput.value?.focus()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})

function optionForTransport(optionTransport: 'https' | 'ssh'): GitAuthOption | null {
  const options = authOptions.value.filter(
    (option) => option.available && option.transport === optionTransport
  )
  return options.find((option) => option.recommended) ?? options[0] ?? null
}

function syncOptionFromUrl(): void {
  const parsed = parsedRepo.value
  hostKey.value = null
  hostKeyTrusted.value = false
  if (!parsed) {
    form.authOptionId = ''
    return
  }
  const current = authOptions.value.find((option) => option.id === form.authOptionId)
  if (current?.available && current.transport === parsed.transport) return
  const next = optionForTransport(parsed.transport)
  form.authOptionId = next?.id ?? ''
}

function selectOption(option: GitAuthOption): void {
  if (!option.available) return
  form.authOptionId = option.id
  const parsed = parsedRepo.value
  if (!parsed) return
  if (option.transport === 'ssh' && parsed.transport !== 'ssh') {
    form.repoUrl = `git@${parsed.host}:${parsed.owner}/${parsed.repo}.git`
  } else if (option.transport === 'https' && parsed.transport !== 'https') {
    form.repoUrl = `https://${parsed.host}/${parsed.owner}/${parsed.repo}.git`
  }
  hostKey.value = null
  hostKeyTrusted.value = false
}

watch(
  () => form.repoUrl,
  () => syncOptionFromUrl()
)

async function generateKey(): Promise<void> {
  if (keyBusy.value) return
  keyBusy.value = true
  localError.value = null
  try {
    const info = await generateGitSshKey()
    if (!info) {
      localError.value = gitState.error ?? 'The SSH key could not be generated.'
      return
    }
    generatedKey.value = info
    form.sshKeySource = 'generated'
  } finally {
    keyBusy.value = false
  }
}

async function chooseKey(): Promise<void> {
  if (keyBusy.value) return
  keyBusy.value = true
  localError.value = null
  try {
    const path = await chooseGitSshKey()
    if (!path) return
    form.sshKeySource = 'imported'
    form.sshKeyPath = path
    generatedKey.value = null
  } finally {
    keyBusy.value = false
  }
}

async function copyPublicKey(): Promise<void> {
  const key = generatedKey.value?.publicKey
  if (!key) return
  if (!(await copyTextToClipboard(key))) {
    localError.value = 'Clipboard access was denied; select and copy the key manually.'
    return
  }
  copiedKey.value = true
  window.setTimeout(() => {
    copiedKey.value = false
  }, 1200)
}

async function checkHostKey(): Promise<void> {
  if (hostKeyBusy.value) return
  hostKeyBusy.value = true
  localError.value = null
  hostKey.value = null
  hostKeyTrusted.value = false
  try {
    const info = await scanGitHostKey(form.repoUrl)
    if (!info) {
      localError.value = gitState.error ?? 'The SSH host key could not be checked.'
      return
    }
    hostKey.value = info
    hostKeyTrusted.value = info.known && info.matchesKnown
  } finally {
    hostKeyBusy.value = false
  }
}

async function submit(): Promise<void> {
  if (submitting.value) return
  localError.value = null

  if (props.mode === 'token') {
    if (!form.token.trim()) {
      localError.value = 'Enter the new access token.'
      return
    }
    const ok = await replaceGitToken(form.token)
    if (!ok) {
      localError.value = gitState.error ?? 'The token could not be saved.'
      return
    }
    emit('success')
    close()
    return
  }

  const repoUrl = form.repoUrl.trim()
  if (!repoUrl) {
    localError.value = 'Repository URL is required.'
    return
  }
  const parsed = parsedRepo.value
  if (!parsed) {
    localError.value = 'Only GitHub / Gitee HTTPS or SSH repository URLs are supported.'
    return
  }
  if (!provider.value) {
    localError.value = 'This repository host is not supported.'
    return
  }
  const option = selectedOption.value
  if (!option) {
    localError.value = 'Select an authentication method.'
    return
  }
  if (option.transport !== parsed.transport) {
    localError.value = 'The repository URL scheme does not match the selected authentication method.'
    return
  }

  if (option.strategyId === 'https-token') {
    if (!form.token.trim()) {
      localError.value = 'Access token is required.'
      return
    }
    if (requiresGithubUsername.value && !form.username.trim()) {
      localError.value =
        'Enter your GitHub username (not x-access-token). Use a personal access token as the token; account passwords and 6-digit 2FA codes are not supported.'
      return
    }
  } else {
    if (!keyReady.value) {
      localError.value =
        form.sshKeySource === 'generated'
          ? 'Generate an SSH key before connecting.'
          : 'Choose an SSH private key file before connecting.'
      return
    }
    if (!hostKey.value) {
      localError.value = 'Check the SSH host key fingerprint before connecting.'
      return
    }
    if (hostKeyChanged.value) {
      localError.value =
        'The SSH host key has changed. Verify it with the provider before continuing.'
      return
    }
    if (!hostKeyReady.value) {
      localError.value = 'Confirm that the SSH host key fingerprint is trusted.'
      return
    }
  }

  const input: GitSyncConnectionInput = {
    repoUrl,
    authOptionId: option.id,
    autoSync: form.autoSync,
    intervalMinutes: form.intervalMinutes,
    ...(form.branch.trim() ? { branch: form.branch.trim() } : {}),
    ...(option.strategyId === 'https-token'
      ? {
          ...(form.username.trim() ? { username: form.username.trim() } : {}),
          token: form.token
        }
      : {
          sshKey:
            form.sshKeySource === 'generated'
              ? { source: 'generated' as const }
              : { source: 'imported' as const, path: form.sshKeyPath.trim() },
          ...(hostKey.value ? { sshHostKeyFingerprint: hostKey.value.fingerprint } : {})
        })
  }

  const ok =
    props.mode === 'publish'
      ? await connectGitRepo(input)
      : props.mode === 'adopt'
        ? await adoptCloudWorkspace(input)
        : await reconnectGitRepo(input)

  if (!ok) {
    localError.value =
      gitState.error ??
      (props.mode === 'adopt'
        ? 'The folder selection was canceled or the workspace could not be added.'
        : 'Cloud operation failed.')
    return
  }
  emit('success')
  close()
}
</script>

<template>
  <Teleport to="body">
    <div class="git-sync-modal" @click.self="close">
      <section
        class="git-sync-modal__card"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
      >
        <header class="git-sync-modal__head">
          <div>
            <span class="git-sync-modal__kicker">
              <Cloud :size="12" :stroke-width="1.6" />
              CLOUD / GIT
            </span>
            <strong>{{ title }}</strong>
          </div>
          <button
            type="button"
            class="git-sync-modal__close"
            title="Close"
            aria-label="Close"
            @click="close"
          >
            <X :size="13" :stroke-width="1.8" />
          </button>
        </header>

        <form class="git-sync-modal__form" @submit.prevent="submit">
          <div class="git-sync-modal__body">
          <p class="git-sync-modal__copy">{{ copy }}</p>

          <template v-if="!isToken">
            <label class="git-sync-modal__field">
              <span>REPOSITORY URL</span>
              <input
                ref="repoInput"
                v-model="form.repoUrl"
                type="text"
                placeholder="https://github.com/owner/repo or git@github.com:owner/repo.git"
                autocomplete="off"
                spellcheck="false"
              />
            </label>

            <div v-if="provider" class="git-sync-modal__provider">
              <span>{{ provider.label.toUpperCase() }}</span>
              <span>{{ authLabel }}</span>
            </div>

            <div v-if="authOptions.length" class="git-sync-modal__methods">
              <button
                v-for="option in authOptions"
                :key="option.id"
                type="button"
                class="git-sync-modal__method"
                :class="{
                  'is-active': form.authOptionId === option.id,
                  'is-disabled': !option.available
                }"
                :disabled="!option.available"
                :aria-pressed="form.authOptionId === option.id"
                @click="selectOption(option)"
              >
                <span class="git-sync-modal__method-head">
                  <strong>{{ option.label }}</strong>
                  <span class="git-sync-modal__scope">{{ option.scope.toUpperCase() }}</span>
                </span>
                <small>{{ option.description }}</small>
                <span v-if="!option.available" class="git-sync-modal__method-reason">
                  {{ option.unavailableReason }}
                </span>
                <span v-else-if="option.recommended" class="git-sync-modal__method-rec">
                  RECOMMENDED
                </span>
              </button>
            </div>

            <div class="git-sync-modal__row">
              <label class="git-sync-modal__field">
                <span>BRANCH</span>
                <input
                  v-model="form.branch"
                  type="text"
                  placeholder="main / auto-detect"
                  autocomplete="off"
                  spellcheck="false"
                />
              </label>
              <label v-if="!isSsh" class="git-sync-modal__field">
                <span>USERNAME</span>
                <input
                  v-model="form.username"
                  type="text"
                  :placeholder="usernamePlaceholder"
                  autocomplete="off"
                  spellcheck="false"
                />
              </label>
            </div>

            <template v-if="!isSsh">
              <label class="git-sync-modal__field">
                <span>ACCESS TOKEN</span>
                <input
                  ref="tokenInput"
                  v-model="form.token"
                  type="password"
                  placeholder="Personal access token / Gitee private token (not password)"
                  autocomplete="new-password"
                  spellcheck="false"
                />
              </label>
            </template>

            <template v-else>
              <div class="git-sync-modal__key-tabs">
                <button
                  type="button"
                  :class="{ 'is-active': form.sshKeySource === 'generated' }"
                  @click="form.sshKeySource = 'generated'"
                >
                  GENERATE NEW
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': form.sshKeySource === 'imported' }"
                  @click="form.sshKeySource = 'imported'"
                >
                  USE EXISTING
                </button>
              </div>

              <div v-if="form.sshKeySource === 'generated'" class="git-sync-modal__key-box">
                <div class="git-sync-modal__key-actions">
                  <button type="button" class="settings-button" :disabled="keyBusy" @click="generateKey">
                    <KeyRound :size="11" :stroke-width="1.7" />
                    {{ generatedKey ? 'REGENERATE KEY' : 'GENERATE SSH KEY' }}
                  </button>
                  <span v-if="generatedKey?.fingerprint" class="git-sync-modal__fingerprint">
                    {{ generatedKey.fingerprint }}
                  </span>
                </div>
                <template v-if="generatedKey?.publicKey">
                  <div class="git-sync-modal__public-head">
                    <span>PUBLIC KEY</span>
                    <button type="button" @click="copyPublicKey">
                      <Copy :size="11" :stroke-width="1.6" />
                      {{ copiedKey ? 'COPIED' : 'COPY' }}
                    </button>
                  </div>
                  <pre class="git-sync-modal__public-key">{{ generatedKey.publicKey }}</pre>
                </template>
              </div>

              <div v-else class="git-sync-modal__key-box">
                <button type="button" class="settings-button" :disabled="keyBusy" @click="chooseKey">
                  <FileKey :size="11" :stroke-width="1.7" />
                  CHOOSE PRIVATE KEY
                </button>
                <p v-if="form.sshKeyPath" class="git-sync-modal__path">{{ form.sshKeyPath }}</p>
                <p v-else class="git-sync-modal__note">
                  The private key is used in place and is never copied into the workspace. A
                  passphrase-protected key must already be loaded in the OpenSSH agent.
                </p>
              </div>

              <ol v-if="selectedOption?.instructions.length" class="git-sync-modal__instructions">
                <li v-for="line in selectedOption.instructions" :key="line">{{ line }}</li>
              </ol>

              <div class="git-sync-modal__host-key">
                <div class="git-sync-modal__host-head">
                  <span>
                    <ShieldCheck :size="12" :stroke-width="1.6" />
                    SSH HOST KEY
                  </span>
                  <button type="button" :disabled="hostKeyBusy" @click="checkHostKey">
                    {{ hostKey ? 'RECHECK' : 'CHECK FINGERPRINT' }}
                  </button>
                </div>
                <template v-if="hostKey">
                  <p class="git-sync-modal__fingerprint">{{ hostKey.fingerprint }}</p>
                  <p v-if="hostKeyChanged" class="git-sync-modal__message is-error">
                    This fingerprint differs from the saved known_hosts entry. Do not continue
                    until you verify it with the provider.
                  </p>
                  <label v-else-if="!hostKey.known" class="git-sync-modal__trust">
                    <input v-model="hostKeyTrusted" type="checkbox" />
                    I verified this SHA256 fingerprint with GitHub / Gitee.
                  </label>
                  <p v-else class="git-sync-modal__note">This host key is already trusted.</p>
                </template>
                <p v-else class="git-sync-modal__note">
                  Required before the first SSH connection. Compare the fingerprint with the
                  provider's published host key.
                </p>
              </div>
            </template>
          </template>

          <label v-else class="git-sync-modal__field">
            <span>ACCESS TOKEN</span>
            <input
              ref="tokenInput"
              v-model="form.token"
              type="password"
              placeholder="Personal access token / Gitee private token (not password)"
              autocomplete="new-password"
              spellcheck="false"
            />
          </label>

          <div v-if="!isToken" class="git-sync-modal__row git-sync-modal__row--compact">
            <label class="git-sync-modal__toggle">
              <input v-model="form.autoSync" type="checkbox" />
              <span>AUTO SYNC</span>
            </label>
            <label class="git-sync-modal__field git-sync-modal__field--short">
              <span>INTERVAL (MIN)</span>
              <select v-model.number="form.intervalMinutes">
                <option :value="5">5</option>
                <option :value="10">10</option>
                <option :value="15">15</option>
                <option :value="30">30</option>
                <option :value="60">60</option>
              </select>
            </label>
          </div>

          <p class="git-sync-modal__note">
            GitHub: use your GitHub username + a personal access token (PAT), or a repository
            deploy key. Gitee: use oauth2 / your Gitee username + a private token, or an account
            SSH key. Account passwords and 6-digit authenticator codes cannot be used by Git.
            {{
              isSsh
                ? 'SSH public keys are added on the provider side; Ditto never uploads them.'
                : 'The token is never written into the workspace, its backups or a .ditto export; only the encrypted copy in this machine’s app data is used.'
            }}
          </p>

          <p v-if="localError" class="git-sync-modal__message is-error">{{ localError }}</p>
          </div>

          <div class="git-sync-modal__actions">
            <button type="button" :disabled="submitting" @click="close">CANCEL</button>
            <button type="submit" class="is-primary" :disabled="submitting">
              {{ submitting ? 'WORKING…' : submitLabel }}
            </button>
          </div>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.git-sync-modal {
  position: fixed;
  inset: 0;
  z-index: 220;
  display: grid;
  padding: 24px;
  background: rgb(0 0 0 / 56%);
  place-items: center;
}

.git-sync-modal__card {
  display: flex;
  overflow: hidden;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: calc(100vh - 40px);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
}

.git-sync-modal__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.git-sync-modal__head > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.git-sync-modal__kicker {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.09em;
}

.git-sync-modal__head strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.git-sync-modal__close {
  display: grid;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  place-items: center;
}

.git-sync-modal__close:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.git-sync-modal__form {
  display: flex;
  overflow: hidden;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.git-sync-modal__body {
  display: flex;
  overflow-y: auto;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 22px;
}

.git-sync-modal__copy {
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.6;
}

.git-sync-modal__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.git-sync-modal__field > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.git-sync-modal__field input,
.git-sync-modal__field select {
  width: 100%;
  height: 40px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 14px;
  outline: none;
}

.git-sync-modal__field select {
  font-family: var(--font-mono);
  font-size: 12px;
}

.git-sync-modal__field input:focus,
.git-sync-modal__field select:focus {
  border-color: var(--accent);
}

.git-sync-modal__field input::placeholder {
  color: var(--text-faint);
}

.git-sync-modal__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.git-sync-modal__row--compact {
  align-items: end;
  grid-template-columns: 1fr 120px;
}

.git-sync-modal__field--short {
  max-width: 120px;
}

.git-sync-modal__toggle {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 40px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
  cursor: pointer;
}

.git-sync-modal__toggle input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
}

.git-sync-modal__note {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.6;
  letter-spacing: 0.02em;
}

.git-sync-modal__message {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.55;
}

.git-sync-modal__message.is-error {
  color: var(--danger);
}

.git-sync-modal__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  justify-content: flex-end;
  padding: 14px 22px;
  border-top: 1px solid var(--line);
}

.git-sync-modal__actions button {
  min-width: 128px;
  height: 38px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.git-sync-modal__actions button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.git-sync-modal__actions button.is-primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.git-sync-modal__actions button:disabled {
  opacity: 0.42;
  cursor: wait;
}

@media (max-width: 720px) {
  .git-sync-modal {
    padding: 12px;
  }

  .git-sync-modal__card {
    max-height: calc(100vh - 24px);
  }

  .git-sync-modal__row {
    grid-template-columns: 1fr;
  }

  .git-sync-modal__row--compact {
    grid-template-columns: 1fr 120px;
  }
}

.git-sync-modal__provider {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.git-sync-modal__methods {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.git-sync-modal__method {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 13px 15px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text-muted);
  text-align: left;
}

.git-sync-modal__method:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.git-sync-modal__method.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, var(--bg));
}

.git-sync-modal__method.is-disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.git-sync-modal__method-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.git-sync-modal__method-head strong {
  color: var(--text-soft);
  font-size: 14px;
  font-weight: 500;
}

.git-sync-modal__method.is-active .git-sync-modal__method-head strong {
  color: var(--text);
}

.git-sync-modal__scope {
  padding: 1px 6px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.04em;
}

.git-sync-modal__method small {
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.5;
}

.git-sync-modal__method-reason {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.5;
}

.git-sync-modal__method-rec {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.05em;
}

.git-sync-modal__key-tabs {
  display: flex;
  gap: 6px;
}

.git-sync-modal__key-tabs button {
  flex: 1;
  min-height: 36px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
}

.git-sync-modal__key-tabs button.is-active {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.git-sync-modal__key-box {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 13px;
  border: 1px solid var(--line-soft);
  background: var(--surface);
}

.git-sync-modal__key-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.git-sync-modal__fingerprint {
  overflow-wrap: anywhere;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.45;
}

.git-sync-modal__public-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
}

.git-sync-modal__public-head button {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

.git-sync-modal__public-key {
  overflow: auto;
  max-height: 110px;
  margin: 0;
  padding: 10px;
  border: 1px solid var(--line-soft);
  background: var(--bg);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.git-sync-modal__path {
  overflow-wrap: anywhere;
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.5;
}

.git-sync-modal__instructions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding-left: 20px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.git-sync-modal__host-key {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.git-sync-modal__host-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
}

.git-sync-modal__host-head span {
  display: flex;
  gap: 5px;
  align-items: center;
}

.git-sync-modal__host-head button {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

.git-sync-modal__trust {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.git-sync-modal__trust input {
  margin-top: 2px;
  accent-color: var(--accent);
}
</style>
