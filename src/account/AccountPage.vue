<template>
  <main class="account">
    <header class="account__header">
      <a class="account__brand" href="./">SereneTab</a>
      <a id="accountOpenEditor" class="account__button account__button--primary" href="./">Open the editor</a>
    </header>

    <p v-if="!backend" class="account__panel">Accounts are not available in this version of SereneTab.</p>

    <p v-else-if="phase === 'loading'" class="account__muted" role="status">Loading…</p>

    <!-- Landing of a password-reset link -->
    <section v-else-if="phase === 'reset'" class="account__panel" aria-labelledby="resetHeading">
      <h1 id="resetHeading">Choose a new password</h1>
      <form class="account__form" @submit.prevent="confirmReset">
        <label class="account__field">
          <span>New password</span>
          <input id="resetPassword" v-model="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="200" required />
          <span class="account__muted">At least 8 characters. You will be signed out on every other device.</span>
        </label>
        <p v-if="error" class="account__error" role="alert">{{ error }}</p>
        <button type="submit" class="account__button account__button--primary" :disabled="busy">Save password</button>
      </form>
    </section>

    <section v-else-if="!user" class="account__panel" aria-labelledby="signInHeading">
      <h1 id="signInHeading">Sign in to SereneTab</h1>
      <p v-if="error" class="account__error" role="alert">{{ error }}</p>
      <SignInForm :email-links="emailLinks" @signed-in="onSignedIn" />
      <p class="account__muted account__footnote">
        An account is optional: the editor works fully without one. With an account, songs you save to your library are
        the same on your phone and computer. <a href="privacy.html">Privacy</a>
      </p>
    </section>

    <template v-else>
      <p v-if="welcome" id="accountWelcome" class="account__notice" role="status">{{ welcome }}</p>

      <section class="account__panel" aria-labelledby="profileHeading">
        <h1 id="profileHeading">Hello{{ user.displayName ? `, ${user.displayName}` : '' }}</h1>
        <p class="account__muted">
          Signed in as <strong id="accountEmail">{{ user.email }}</strong> · member since {{ formatDate(user.createdAt) }}
        </p>
        <form class="account__inline" @submit.prevent="saveName">
          <label class="account__field account__field--grow">
            <span>Name</span>
            <input id="accountName" v-model.trim="displayName" type="text" maxlength="100" autocomplete="nickname" />
          </label>
          <button type="submit" class="account__button" :disabled="busy || displayName === user.displayName">Save</button>
        </form>
      </section>

      <section class="account__panel" aria-labelledby="libraryHeading">
        <h2 id="libraryHeading">Your library</h2>
        <template v-if="usage">
          <div class="account__meter" role="img" :aria-label="`${usage.songs} of ${usage.maxSongs} songs, ${formatBytes(usage.bytes)} of ${formatBytes(usage.maxBytes)} used`">
            <div class="account__meter-fill" :style="{ width: `${usedPercent}%` }" />
          </div>
          <p id="accountUsage" class="account__muted">
            {{ usage.songs }} of {{ usage.maxSongs }} songs · {{ formatBytes(usage.bytes) }} of {{ formatBytes(usage.maxBytes) }}
          </p>
        </template>
        <p v-if="songs.length === 0" class="account__muted">
          No songs yet. In the editor, choose <em>File → My library → Save to my library</em>.
        </p>
        <ul v-else id="accountSongs" class="account__list">
          <li v-for="song in recentSongs" :key="song.id">
            <span>
              <strong>{{ song.title }}</strong>
              <span class="account__muted account__details">{{ songDetails(song) }}</span>
            </span>
            <a class="account__link" :href="`./?library=${encodeURIComponent(song.id)}`">Open in the editor</a>
          </li>
        </ul>
        <p v-if="songs.length > recentSongs.length" class="account__muted">
          and {{ songs.length - recentSongs.length }} more: open <em>My library</em> in the editor to see them all.
        </p>
      </section>

      <section class="account__panel" aria-labelledby="passwordHeading">
        <h2 id="passwordHeading">Password</h2>
        <p class="account__muted">
          {{ user.hasPassword ? 'Change your password. Other devices are signed out.' : 'You sign in by e-mail link. You can also set a password.' }}
        </p>
        <form class="account__form" @submit.prevent="savePassword">
          <label v-if="user.hasPassword" class="account__field">
            <span>Current password</span>
            <input id="accountCurrentPassword" v-model="currentPassword" type="password" autocomplete="current-password" maxlength="200" required />
          </label>
          <label class="account__field">
            <span>New password</span>
            <input id="accountNewPassword" v-model="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="200" required />
          </label>
          <button type="submit" class="account__button" :disabled="busy">{{ user.hasPassword ? 'Change password' : 'Set password' }}</button>
        </form>
      </section>

      <section class="account__panel" aria-labelledby="devicesHeading">
        <h2 id="devicesHeading">Signed-in devices</h2>
        <ul id="accountDevices" class="account__list">
          <li v-for="session in sessions" :key="session.id">
            <span>
              <strong>{{ describe(session) }}</strong>
              <span class="account__muted account__details">· {{ session.current ? 'this device' : `last used ${formatDate(session.lastSeenAt)}` }}</span>
            </span>
            <button v-if="!session.current" type="button" class="account__link" :disabled="busy" @click="revoke(session.id)">Sign out</button>
          </li>
        </ul>
        <div class="account__inline">
          <button v-if="sessions.length > 1" type="button" class="account__button" :disabled="busy" @click="revokeOthers">
            Sign out everywhere else
          </button>
          <button id="accountSignOut" type="button" class="account__button" :disabled="busy" @click="signOut">Sign out</button>
        </div>
      </section>

      <section class="account__panel" aria-labelledby="dataHeading">
        <h2 id="dataHeading">Your data</h2>
        <p class="account__muted">
          A zip file with every song in your library as a <code>.gt</code> file (opens in SereneTab) and everything we store about
          your account as JSON.
        </p>
        <a id="accountExport" class="account__button" :href="exportUrl" download>Download all my data</a>
      </section>

      <section class="account__panel account__panel--danger" aria-labelledby="deleteHeading">
        <h2 id="deleteHeading">Delete account</h2>
        <p class="account__muted">
          Deletes your account, every song in your library and all saved versions, at once and for good. Songs on your devices
          stay where they are. Download your data first if you want to keep a copy.
        </p>
        <form class="account__inline" @submit.prevent="deleteAccount">
          <label class="account__field account__field--grow">
            <span>Type your e-mail address to confirm</span>
            <input id="accountDeleteConfirm" v-model.trim="deleteConfirm" type="email" autocomplete="off" />
          </label>
          <button id="accountDelete" type="submit" class="account__button account__button--danger" :disabled="busy || !deleteMatches">
            Delete account
          </button>
        </form>
      </section>

      <p v-if="error" class="account__error" role="alert">{{ error }}</p>
      <p v-if="message" class="account__notice" role="status">{{ message }}</p>
    </template>

    <footer class="account__footer">
      <a href="getting-started.html">Getting started</a>
      <a href="privacy.html">Privacy</a>
      <a href="impressum.html">Impressum</a>
    </footer>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import SignInForm from '../components/library/SignInForm.vue'
import type { AccountSession, AccountUser, LibrarySongMeta, LibraryUsage } from '../types/backendApi'
import { accountApi, errorText, formatBytes, libraryApi } from '../services/backend/accountApi'
import { hasBackend } from '../services/backend/backendUrl'

/** The account page (Big win 48). Talks to the server only; the editor isn't loaded here. */

const RECENT = 10

const backend = hasBackend()
const phase = ref<'loading' | 'reset' | 'ready'>('loading')
const user = ref<AccountUser | null>(null)
const emailLinks = ref(true)
const usage = ref<LibraryUsage | null>(null)
const songs = ref<LibrarySongMeta[]>([])
const sessions = ref<AccountSession[]>([])
const busy = ref(false)
const error = ref('')
const message = ref('')
const welcome = ref('')
const displayName = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const deleteConfirm = ref('')
let resetToken = ''

const exportUrl = accountApi.exportUrl() ?? ''
const recentSongs = computed(() => songs.value.slice(0, RECENT))
const usedPercent = computed(() => {
  const u = usage.value
  if (!u) return 0
  return Math.min(100, Math.max((u.songs / u.maxSongs) * 100, (u.bytes / u.maxBytes) * 100))
})
const deleteMatches = computed(() => !!user.value && deleteConfirm.value.toLowerCase() === user.value.email)

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function describe(session: AccountSession): string {
  const what = [session.browser, session.os && `on ${session.os}`].filter(Boolean).join(' ')
  return what || (session.device === 'phone' ? 'A phone' : 'A browser')
}

/** Removes `?login=` / `?reset=` from the address bar, so a reload doesn't reuse the token. */
function dropQuery(name: string) {
  const url = new URL(window.location.href)
  url.searchParams.delete(name)
  history.replaceState(null, '', url.pathname + url.search + url.hash)
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await task()
  } finally {
    busy.value = false
  }
}

async function loadAccount() {
  // The account first: signed out, the other two would only answer 401 as well.
  const account = await accountApi.account()
  if (!account.ok) {
    user.value = null
    if (account.code !== 'UNAUTHORIZED') error.value = errorText(account.code)
    return
  }
  user.value = account.data.user
  usage.value = account.data.usage
  displayName.value = account.data.user.displayName
  const [list, devices] = await Promise.all([libraryApi.list(), accountApi.sessions()])
  if (list.ok) songs.value = list.data.songs
  if (devices.ok) sessions.value = devices.data.sessions
}

function songDetails(song: LibrarySongMeta): string {
  return `· ${[song.artist, song.folder, formatDate(song.updatedAt)].filter(Boolean).join(' · ')}`
}

async function onSignedIn(signedIn: AccountUser) {
  user.value = signedIn
  welcome.value = 'You are signed in. Songs you save to your library in the editor appear here.'
  await loadAccount()
}

function saveName() {
  void run(async () => {
    const result = await accountApi.update({ displayName: displayName.value })
    if (!result.ok) {
      error.value = errorText(result.code)
      return
    }
    user.value = result.data.user
    message.value = 'Name saved.'
  })
}

function savePassword() {
  void run(async () => {
    const result = await accountApi.update({
      newPassword: newPassword.value,
      ...(user.value?.hasPassword ? { currentPassword: currentPassword.value } : {}),
    })
    if (!result.ok) {
      error.value = result.code === 'INVALID_CREDENTIALS' ? 'The current password is not right.' : errorText(result.code)
      return
    }
    user.value = result.data.user
    currentPassword.value = ''
    newPassword.value = ''
    message.value = 'Password saved.'
    const devices = await accountApi.sessions()
    if (devices.ok) sessions.value = devices.data.sessions
  })
}

function confirmReset() {
  void run(async () => {
    const result = await accountApi.confirmReset(resetToken, newPassword.value)
    if (!result.ok) {
      error.value = errorText(result.code)
      return
    }
    newPassword.value = ''
    resetToken = ''
    phase.value = 'ready'
    user.value = result.data.user
    welcome.value = 'Your new password is saved and you are signed in.'
    await loadAccount()
  })
}

function revoke(id: string) {
  void run(async () => {
    const result = await accountApi.revokeSession(id)
    if (result.ok) sessions.value = sessions.value.filter((session) => session.id !== id)
    else error.value = errorText(result.code)
  })
}

function revokeOthers() {
  void run(async () => {
    const result = await accountApi.revokeOtherSessions()
    if (result.ok) sessions.value = sessions.value.filter((session) => session.current)
    else error.value = errorText(result.code)
  })
}

function signOut() {
  void run(async () => {
    await accountApi.logout()
    user.value = null
    welcome.value = ''
  })
}

function deleteAccount() {
  if (!user.value || !deleteMatches.value) return
  if (!window.confirm('Delete your account and every song in your library? This cannot be undone.')) return
  void run(async () => {
    const result = await accountApi.deleteAccount(deleteConfirm.value)
    if (!result.ok) {
      error.value = errorText(result.code)
      return
    }
    user.value = null
    deleteConfirm.value = ''
    error.value = ''
    welcome.value = ''
    message.value = ''
    // Shown on the sign-in view.
    error.value = 'Your account and your library are deleted.'
  })
}

onMounted(async () => {
  if (!backend) return
  const params = new URLSearchParams(window.location.search)
  const options = await accountApi.options()
  if (options.ok) emailLinks.value = options.data.emailLinks
  const loginToken = params.get('login')
  const reset = params.get('reset')
  if (reset) {
    resetToken = reset
    dropQuery('reset')
    phase.value = 'reset'
    return
  }
  if (loginToken) {
    dropQuery('login')
    const result = await accountApi.verifyEmailLink(loginToken)
    if (result.ok) {
      welcome.value = result.data.created
        ? 'Welcome! Your account is ready and you are signed in. Save songs to your library from the editor.'
        : 'You are signed in.'
    } else {
      error.value = errorText(result.code)
    }
  }
  await loadAccount()
  phase.value = 'ready'
})
</script>

<style>
body {
  margin: 0;
  background: var(--color-bg);
  color: var(--color-text);
  font: 15px/1.5 var(--font-ui);
}
</style>

<style scoped>
.account {
  max-width: 40rem;
  margin: 0 auto;
  padding: 16px 16px 40px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.account__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.account__brand {
  font-size: 20px;
  font-weight: 700;
  color: var(--color-text);
  text-decoration: none;
}

.account__panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-surface);
}

.account__panel--danger {
  border-color: var(--color-danger-soft);
}

h1,
h2 {
  margin: 0;
  line-height: 1.25;
}

h1 {
  font-size: 22px;
}

h2 {
  font-size: 17px;
}

.account__muted.account__details {
  margin-left: 0.35em;
}

.account__muted {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 14px;
}

.account__footnote a,
.account__footer a {
  color: var(--color-accent-strong);
}

.account__notice {
  margin: 0;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}

.account__error {
  margin: 0;
  color: var(--color-danger-strong);
}

.account__form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
}

.account__inline {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.account__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
}

.account__field--grow {
  flex: 1;
  min-width: 200px;
}

.account__field input {
  padding: 8px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-weight: 400;
  font-size: 14px;
  min-width: 240px;
}

.account__field input:focus-visible,
.account__button:focus-visible,
.account__link:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 2px;
}

.account__button {
  display: inline-block;
  padding: 8px 14px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  align-self: flex-start;
}

.account__button:hover {
  background: var(--color-hover);
}

.account__button:disabled {
  opacity: 0.55;
  cursor: default;
}

.account__button--primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.account__button--primary:hover {
  background: var(--color-accent-strong);
}

.account__button--danger {
  border-color: var(--color-danger);
  color: var(--color-danger-strong);
}

.account__link {
  padding: 0;
  border: none;
  background: none;
  color: var(--color-accent-strong);
  font: inherit;
  font-size: 14px;
  text-decoration: underline;
  cursor: pointer;
  white-space: nowrap;
}

.account__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.account__list li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid var(--color-divider);
}

.account__list li:last-child {
  border-bottom: none;
}

.account__meter {
  height: 8px;
  border-radius: 999px;
  background: var(--color-surface-raised);
  overflow: hidden;
}

.account__meter-fill {
  height: 100%;
  background: var(--color-accent);
}

.account__footer {
  display: flex;
  gap: 16px;
  justify-content: center;
  font-size: 13px;
}
</style>
