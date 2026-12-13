<template>
  <form class="sign-in" :aria-label="heading" @submit.prevent="submit">
    <p class="sign-in__intro">{{ intro }}</p>

    <label class="sign-in__field">
      <span>E-mail address</span>
      <input id="signInEmail" v-model.trim="email" type="email" autocomplete="email" required maxlength="254" />
    </label>

    <label v-if="mode === 'signup'" class="sign-in__field">
      <span>Name <span class="sign-in__optional">(optional)</span></span>
      <input id="signInName" v-model.trim="displayName" type="text" autocomplete="nickname" maxlength="100" />
    </label>

    <label v-if="mode === 'password' || mode === 'signup'" class="sign-in__field">
      <span>Password</span>
      <input
        id="signInPassword"
        v-model="password"
        type="password"
        :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
        :minlength="mode === 'signup' ? 8 : 1"
        maxlength="200"
        required
      />
      <span v-if="mode === 'signup'" class="sign-in__hint">At least 8 characters.</span>
    </label>

    <p v-if="sentTo" class="sign-in__notice" role="status">
      {{ mode === 'reset' ? 'If there is an account for' : 'We sent a link to' }} <strong>{{ sentTo }}</strong
      >{{ mode === 'reset' ? ', a link to choose a new password is on its way.' : '. Open it on this device to sign in.' }}
      It can take a minute; check the spam folder too.
    </p>
    <p v-if="error" class="sign-in__error" role="alert">{{ error }}</p>

    <button id="signInSubmit" type="submit" class="sign-in__primary" :disabled="busy">{{ busy ? 'Please wait…' : submitLabel }}</button>

    <div class="sign-in__switches">
      <button v-if="mode !== 'link' && emailLinks" type="button" class="sign-in__link" @click="switchTo('link')">
        E-mail me a sign-in link instead
      </button>
      <button v-if="mode !== 'password'" id="signInUsePassword" type="button" class="sign-in__link" @click="switchTo('password')">
        Sign in with a password
      </button>
      <button v-if="mode !== 'signup'" id="signInCreate" type="button" class="sign-in__link" @click="switchTo('signup')">
        Create an account with a password
      </button>
      <button v-if="mode === 'password' && emailLinks" type="button" class="sign-in__link" @click="switchTo('reset')">
        Forgot your password?
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AccountUser } from '../../types/backendApi'
import { accountApi, errorText } from '../../services/backend/accountApi'

/**
 * Sign in or create an account (Big win 48): by e-mail link (the default; it also creates the
 * account on first use) or with a password. Used by the library dialog and the account page,
 * so it imports nothing of the editor.
 */

const props = withDefaults(defineProps<{ emailLinks?: boolean }>(), { emailLinks: true })
const emit = defineEmits<{ 'signed-in': [user: AccountUser] }>()

type Mode = 'link' | 'password' | 'signup' | 'reset'

const mode = ref<Mode>(props.emailLinks ? 'link' : 'password')
const email = ref('')
const password = ref('')
const displayName = ref('')
const busy = ref(false)
const error = ref('')
const sentTo = ref('')

const heading = computed(() => (mode.value === 'signup' ? 'Create an account' : 'Sign in'))
const intro = computed(() => {
  switch (mode.value) {
    case 'link':
      return 'Enter your e-mail address and we send you a link that signs you in. No password needed; new here? The link creates your account.'
    case 'signup':
      return 'Your songs are saved in your library and are the same on your phone and computer.'
    case 'reset':
      return 'Enter your e-mail address and we send you a link to choose a new password.'
    default:
      return 'Sign in to save songs in your library and open them on every device.'
  }
})
const submitLabel = computed(() => {
  switch (mode.value) {
    case 'link':
      return 'E-mail me a sign-in link'
    case 'signup':
      return 'Create account'
    case 'reset':
      return 'E-mail me a reset link'
    default:
      return 'Sign in'
  }
})

function switchTo(next: Mode) {
  mode.value = next
  error.value = ''
  sentTo.value = ''
}

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  sentTo.value = ''
  try {
    if (mode.value === 'link' || mode.value === 'reset') {
      const result =
        mode.value === 'link' ? await accountApi.emailLink(email.value) : await accountApi.requestReset(email.value)
      if (result.ok) sentTo.value = email.value
      else error.value = errorText(result.code)
      return
    }
    const result =
      mode.value === 'signup'
        ? await accountApi.signup(email.value, password.value, displayName.value)
        : await accountApi.login(email.value, password.value)
    if (!result.ok) {
      error.value = errorText(result.code)
      return
    }
    password.value = ''
    emit('signed-in', result.data.user)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.sign-in {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sign-in__intro {
  margin: 0;
  line-height: 1.45;
  color: var(--color-text-secondary);
}

.sign-in__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
}

.sign-in__field input {
  padding: 8px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-weight: 400;
  font-size: 14px;
}

.sign-in__field input:focus-visible {
  outline: 3px solid var(--color-focus);
  border-color: var(--color-accent);
}

.sign-in__optional,
.sign-in__hint {
  font-weight: 400;
  color: var(--color-text-muted);
}

.sign-in__notice {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  line-height: 1.45;
}

.sign-in__error {
  margin: 0;
  color: var(--color-danger-strong);
  line-height: 1.4;
}

.sign-in__primary {
  align-self: flex-start;
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.sign-in__primary:hover {
  background: var(--color-accent-strong);
}

.sign-in__primary:disabled {
  opacity: 0.6;
  cursor: default;
}

.sign-in__primary:focus-visible,
.sign-in__link:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 2px;
}

.sign-in__switches {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.sign-in__link {
  padding: 2px 0;
  border: none;
  background: none;
  color: var(--color-accent-strong);
  font: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}
</style>
