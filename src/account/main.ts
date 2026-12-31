import { createApp } from 'vue'
import '../assets/css/tokens.css'
import AccountPage from './AccountPage.vue'

/**
 * The account page (`account.html`, Big win 48): sign in, e-mail link and password-reset
 * landing, profile, library overview, devices, data export, account deletion. A separate
 * entry so it loads Vue and this page only, never the editor.
 */

// The editor's theme setting (stores/settingsState.ts persists it as guitartab_darkMode; without
// a stored choice the system's setting counts).
try {
  const stored = localStorage.getItem('guitartab_darkMode')
  if (stored == null ? matchMedia('(prefers-color-scheme: dark)').matches : stored === 'true')
    document.body.id = 'darkMode'
} catch {
  // Storage blocked: light theme.
}

createApp(AccountPage).mount('#account')
