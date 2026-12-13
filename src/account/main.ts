import { createApp } from 'vue'
import '../assets/css/tokens.css'
import AccountPage from './AccountPage.vue'

/**
 * The account page (`account.html`, Big win 48): sign in, e-mail link and password-reset
 * landing, profile, library overview, devices, data export, account deletion. A separate
 * entry so it loads Vue and this page only, never the editor.
 */

// The editor's theme setting (stores/settingsState.ts persists it as guitartab_darkMode).
try {
  if (localStorage.getItem('guitartab_darkMode') === 'true') document.body.id = 'darkMode'
} catch {
  // Storage blocked: light theme.
}

createApp(AccountPage).mount('#account')
