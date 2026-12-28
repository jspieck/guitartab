<template>
  <BaseModal :modal-id="DIALOGS.COPYRIGHT.id">
    <template #title>About SereneTab</template>
    <div class="modal-stack copyright-modal">
      <p class="modal-body-text">
        SereneTab is a free guitar tab editor and player that runs entirely in your browser: your songs and files
        stay on your device. Copyright 2018–{{ currentYear }} Jan Spieck, released under the MIT licence.
      </p>
      <p id="aboutVersion" class="copyright-version">Version {{ APP_VERSION_LABEL }}</p>
      <p class="copyright-links">
        <a href="/impressum.html" target="_blank" rel="noopener">Impressum</a>
        <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>
        <a href="/privacy.html" target="_blank" rel="noopener">Privacy (English)</a>
        <a href="https://github.com/jspieck/guitartab" target="_blank" rel="noopener">Source code</a>
        <a href="https://github.com/jspieck/guitartab/issues" target="_blank" rel="noopener">Report a problem</a>
      </p>
      <!-- Big wins 36 + 47: only in builds with a backend (VITE_BACKEND_URL). -->
      <section v-if="backendAvailable" class="about-feedback" aria-labelledby="aboutFeedbackTitle">
        <h3 id="aboutFeedbackTitle" class="about-feedback-title">How is it going?</h3>
        <div class="about-feedback-moods" role="group" aria-label="Your impression">
          <button
            v-for="option in MOODS"
            :key="option.value"
            type="button"
            class="about-feedback-mood"
            :class="{ selected: mood === option.value }"
            :aria-pressed="mood === option.value"
            @click="mood = mood === option.value ? '' : option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <div class="modal-field modal-field-compact">
          <label for="aboutFeedbackMessage">What works, what is missing, what went wrong?</label>
          <textarea
            id="aboutFeedbackMessage"
            v-model="message"
            rows="3"
            :maxlength="FEEDBACK_LIMITS.message"
          ></textarea>
        </div>
        <div class="modal-field modal-field-compact">
          <label for="aboutFeedbackContact">Your e-mail, if you'd like an answer (optional)</label>
          <input
            id="aboutFeedbackContact"
            v-model="contact"
            type="email"
            autocomplete="email"
            :maxlength="FEEDBACK_LIMITS.contact"
          />
        </div>
        <div class="about-feedback-actions">
          <button
            id="aboutFeedbackSend"
            type="button"
            class="modal-primary-button"
            :disabled="sending || !message.trim()"
            @click="send"
          >
            {{ sending ? 'Sending…' : 'Send' }}
          </button>
          <p id="aboutFeedbackStatus" class="about-feedback-status" role="status">{{ statusText }}</p>
        </div>
        <div class="modal-checkbox-row">
          <input id="aboutErrorReports" v-model="Settings.errorReports" type="checkbox" />
          <label for="aboutErrorReports">
            Send error reports: the error message, where in the app it happened, the app version
            and browser. Never your songs.
          </label>
        </div>
        <div v-if="usageCounted" class="modal-checkbox-row">
          <input id="aboutUsageCounts" v-model="Settings.usageCounts" type="checkbox" />
          <label for="aboutUsageCounts">
            Count that the app was started and which features were opened. Only daily totals, nothing
            about you.
          </label>
        </div>
      </section>
      <!-- Scrolls on its own, so keyboard users must be able to focus it. -->
      <div class="modal-surface-block copyright-table-wrap" tabindex="0" role="region" aria-label="Credits">
        <table id="sampleSourceList" class="copyright-table">
          <thead>
            <tr>
              <th>Credit</th>
              <th>Licence</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="credit in CREDITS" :key="credit.name">
              <td>
                <a v-if="credit.url" :href="credit.url" target="_blank" rel="noopener">{{ credit.name }}</a>
                <template v-else>{{ credit.name }}</template>
                <span class="copyright-use">{{ credit.use }}</span>
              </td>
              <td>{{ credit.licence }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from "./BaseModal.vue";
import { DIALOGS } from "../services/dialogs/dialogs"
import { APP_VERSION_LABEL } from "../utils/appVersion"
import { ref } from "vue"
import Settings from "../stores/settingsState"
import { hasBackend } from "../services/backend/backendUrl"
import { FEEDBACK_RESULT_TEXT, sendFeedback } from "../services/backend/feedback"
import { usageCountsAvailable } from "../services/backend/usage"
import { FEEDBACK_LIMITS, type FeedbackMood } from "../types/backendApi"

const backendAvailable = hasBackend()
const usageCounted = usageCountsAvailable()

const MOODS: { value: FeedbackMood; label: string }[] = [
  { value: 'happy', label: 'Good' },
  { value: 'neutral', label: 'Okay' },
  { value: 'unhappy', label: 'Not good' },
]

const mood = ref<FeedbackMood | ''>('')
const message = ref('')
const contact = ref('')
const sending = ref(false)
const statusText = ref('')

async function send() {
  if (sending.value) return
  sending.value = true
  statusText.value = ''
  const result = await sendFeedback({ message: message.value, contact: contact.value, mood: mood.value })
  sending.value = false
  statusText.value = FEEDBACK_RESULT_TEXT[result]
  if (result === 'sent') {
    message.value = ''
    contact.value = ''
    mood.value = ''
  }
}

// Read when the dialog mounts, so the range always ends at the current year.
const currentYear = new Date().getFullYear();

/** Same list as THIRD_PARTY_NOTICES.md; keep both in step. */
const CREDITS = [
  {
    name: 'GeneralUser GS 2.0.3 by S. Christian Collins',
    url: 'https://github.com/mrbumpy409/GeneralUser-GS',
    licence: 'GeneralUser GS License v2.0',
    use: 'Instrument and drum sounds',
  },
  {
    name: 'Mutopia Project',
    url: 'https://www.mutopiaproject.org',
    licence: 'Public domain, CC BY-SA 2.0/2.5',
    use: 'Example songs (credits in each song\'s info)',
  },
  { name: 'Vue', url: 'https://vuejs.org', licence: 'MIT', use: 'User interface' },
  {
    name: 'VexFlow',
    url: 'https://www.vexflow.com',
    licence: 'MIT; music fonts SIL OFL 1.1',
    use: 'Classical notation',
  },
  { name: 'fflate, lz-string', url: null, licence: 'MIT', use: 'File compression' },
  { name: 'mitt, fastdom, tinycolor2', url: null, licence: 'MIT', use: 'Events, layout, colours' },
  { name: 'vanilla-picker', url: 'https://github.com/Sphinxxxx/vanilla-picker', licence: 'ISC', use: 'Colour picker' },
  { name: '@wasm-audio-decoders/ogg-vorbis', url: null, licence: 'MIT', use: 'Decoding compressed SoundFonts' },
  { name: 'Source Sans Pro (Adobe)', url: null, licence: 'SIL OFL 1.1', use: 'Text font' },
] as const
</script>

<style scoped>
/* Dialogs are at most 420 px wide (guitarTab.scss); same width as the example songs. */
.copyright-modal {
  width: min(386px, calc(100vw - 66px));
}

.copyright-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}

.about-feedback {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--color-divider);
}

.about-feedback-title {
  margin: 0;
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
}

.about-feedback-moods {
  display: flex;
  gap: 6px;
}

.about-feedback-mood {
  padding: 4px 12px;
  border: 1px solid var(--color-divider);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: pointer;
}

.about-feedback-mood.selected {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.about-feedback-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.about-feedback-actions .modal-primary-button:disabled {
  opacity: 0.55;
  cursor: default;
}

.about-feedback-status {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.copyright-version {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.copyright-use {
  display: block;
  color: var(--color-text-muted);
  font-size: 12px;
}

.copyright-links a,
.copyright-table a {
  color: var(--color-accent);
}

.copyright-table-wrap {
  padding: 0;
  overflow: auto;
  max-height: min(50vh, 420px);
}

.copyright-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 1.4;
}

.copyright-table th,
.copyright-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-divider);
  text-align: left;
  vertical-align: top;
}

.copyright-table th {
  position: sticky;
  top: 0;
  background: var(--color-surface-sunken);
  color: var(--color-text);
  font-weight: 600;
}
</style>
