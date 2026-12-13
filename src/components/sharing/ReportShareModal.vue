<template>
  <BaseModal :modal-id="DIALOGS.REPORT_SHARE.id">
    <template #title>Report this shared song</template>
    <form class="modal-stack report-modal" @submit.prevent="send">
      <p v-if="sent" id="reportSent" class="report-muted" role="status">
        Thank you. We look at every report and take the link down if it breaks the law or someone's rights.
      </p>
      <template v-else>
        <p class="report-muted">
          Tell us if this song infringes your copyright or is abusive. The person who shared it isn't told who reported it.
        </p>
        <fieldset class="report-reasons">
          <legend class="report-label">What is wrong?</legend>
          <label><input v-model="reason" type="radio" value="copyright" /> It infringes my copyright</label>
          <label><input v-model="reason" type="radio" value="abuse" /> It is abusive or illegal</label>
          <label><input v-model="reason" type="radio" value="other" /> Something else</label>
        </fieldset>
        <label class="report-label" for="reportMessage">Details</label>
        <textarea
          id="reportMessage"
          v-model="message"
          class="report-input"
          rows="4"
          required
          :maxlength="SHARE_LIMITS.reportMessage"
          placeholder="For copyright: which work, and that you hold the rights to it."
        />
        <label class="report-label" for="reportContact">Your e-mail (optional, for an answer)</label>
        <input
          id="reportContact"
          v-model.trim="contact"
          class="report-input"
          type="email"
          autocomplete="email"
          :maxlength="SHARE_LIMITS.reportContact"
        />
        <p v-if="error" class="report-error" role="alert">{{ error }}</p>
        <div class="report-actions">
          <button id="reportSend" type="submit" class="modal-primary-button" :disabled="busy || !message.trim()">Send report</button>
        </div>
      </template>
    </form>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseModal from '../BaseModal.vue'
import { SHARE_LIMITS, type ShareReportReason } from '../../types/backendApi'
import { DIALOGS } from '../../services/dialogs/dialogs'
import { getDialogHandler } from '../../services/dialogs/dialogHandlers'
import type { PlainModalHandler } from '../../services/dialogs/baseModalHandler'
import { errorText, shareApi } from '../../services/backend/accountApi'

/** "Report" on a shared song (Big win 49, notice and takedown); the site owner reviews it. */

const handler = getDialogHandler<PlainModalHandler<{ shareId: string }>>(DIALOGS.REPORT_SHARE.id)
const shareId = computed(() => handler.params.value?.shareId ?? '')

const reason = ref<ShareReportReason>('copyright')
const message = ref('')
const contact = ref('')
const busy = ref(false)
const sent = ref(false)
const error = ref('')

watch(shareId, () => {
  sent.value = false
  error.value = ''
  message.value = ''
})

async function send() {
  if (!shareId.value || busy.value || !message.value.trim()) return
  busy.value = true
  error.value = ''
  const result = await shareApi.report(shareId.value, {
    reason: reason.value,
    message: message.value.trim(),
    contact: contact.value,
  })
  busy.value = false
  if (result.ok) sent.value = true
  else error.value = errorText(result.code)
}
</script>

<style scoped>
.report-modal {
  width: min(386px, calc(100vw - 66px));
}

.report-muted {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
  color: var(--color-text-muted);
}

.report-reasons {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: none;
  font-size: 13px;
}

.report-label {
  padding: 0;
  font-size: 13px;
  font-weight: 600;
}

.report-input {
  padding: 6px 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-size: 13px;
  resize: vertical;
}

.report-actions {
  display: flex;
  justify-content: flex-end;
}

.report-error {
  margin: 0;
  color: var(--color-danger-strong);
  font-size: 13px;
}
</style>
