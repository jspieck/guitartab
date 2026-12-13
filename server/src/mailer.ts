import nodemailer from 'nodemailer'
import type { MailConfig, ServerConfig } from './config'

/**
 * Sends e-mails over SMTP (as Logivilia: netcup's mail server). Fire and forget: a failure is
 * logged, never thrown, so a request does not fail because a mail could not go out. In tests
 * the mails are collected in `testOutbox`; in development without SMTP_HOST the mail (with its
 * link) is written to the log, so sign-in by link works locally.
 */

export interface Mail {
  to: string
  subject: string
  text: string
}

export const testOutbox: Mail[] = []

let transporter: nodemailer.Transporter | null = null
let transporterFor: MailConfig | null = null

function transport(mail: MailConfig): nodemailer.Transporter {
  if (!transporter || transporterFor !== mail) {
    transporter = nodemailer.createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure,
      auth: mail.user ? { user: mail.user, pass: mail.password } : undefined,
    })
    transporterFor = mail
  }
  return transporter
}

/** Whether e-mails can be sent (sign-in links and password resets depend on it). */
export function canSendMail(config: ServerConfig): boolean {
  return config.env !== 'production' || Boolean(config.mail.host)
}

export function sendMail(config: ServerConfig, mail: Mail): void {
  if (config.env === 'test') {
    testOutbox.push(mail)
    return
  }
  if (!config.mail.host) {
    console.info(`[mail] no SMTP_HOST; would send "${mail.subject}":\n${mail.text}`)
    return
  }
  transport(config.mail)
    .sendMail({ from: config.mail.from, ...mail })
    .then(
      // No recipient address in the log.
      (info) => console.info(`[mail] "${mail.subject}" accepted by ${config.mail.host}: ${info.response}`),
      (error: Error) => console.error(`[mail] "${mail.subject}" could not be sent: ${error.message}`),
    )
}
