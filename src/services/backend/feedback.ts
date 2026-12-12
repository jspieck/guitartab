import { FEEDBACK_LIMITS, type FeedbackMood, type FeedbackPayload } from '../../types/backendApi'
import { backendEndpoint, postJson } from './backendUrl'

/** The "How is it going?" form in the About dialog (Big win 36, sent to the Big win 47 backend). */

export type FeedbackResult = 'sent' | 'invalid' | 'rate-limited' | 'failed' | 'unavailable'

export async function sendFeedback(input: {
  message: string
  contact?: string
  mood?: FeedbackMood | ''
}): Promise<FeedbackResult> {
  const url = backendEndpoint('feedback')
  if (!url) return 'unavailable'
  const message = input.message.trim()
  if (!message) return 'invalid'
  const payload: FeedbackPayload = {
    message: message.slice(0, FEEDBACK_LIMITS.message),
    appVersion: __APP_VERSION__.slice(0, FEEDBACK_LIMITS.appVersion),
  }
  const contact = input.contact?.trim()
  if (contact) payload.contact = contact.slice(0, FEEDBACK_LIMITS.contact)
  if (input.mood) payload.mood = input.mood
  const status = await postJson(url, payload)
  if (status >= 200 && status < 300) return 'sent'
  if (status === 429) return 'rate-limited'
  if (status === 400) return 'invalid'
  return 'failed'
}

export const FEEDBACK_RESULT_TEXT: Record<FeedbackResult, string> = {
  sent: 'Thank you! Your message was sent.',
  invalid: 'Please write a few words first.',
  'rate-limited': 'You sent several messages just now; please try again in an hour.',
  failed: 'The message could not be sent (no connection to the server). Please try again later.',
  unavailable: 'Feedback is not available on this site.',
}
