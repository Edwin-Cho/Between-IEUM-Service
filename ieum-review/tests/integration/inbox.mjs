// The test inbox of Supabase on this computer. Emails end here and are never sent.
import { testSettings } from '../../database/test-project.mjs'

const inbox = 'http://127.0.0.1:54324/api/v1/'
export const settings = testSettings()
export const skip = !/^http:\/\/127\.0\.0\.1:/.test(settings.url ?? '') && 'Needs Supabase on this computer.'
let made = 0
export const address = () => `mail${Date.now()}-${++made}@ieum-test.invalid`
export async function mails(to) {
  const { messages } = await (await fetch(inbox + 'search?query=' + encodeURIComponent('to:' + to))).json()
  return Promise.all(messages.map(async m => (await fetch(inbox + 'message/' + m.ID)).json()))
}
/** The newest email to this address once there are this many, and its code. */
export async function mail(to, count = 1) {
  for (let i = 0; i < 50; i++) {
    const all = await mails(to)
    if (all.length >= count) {
      const { Subject: subject, HTML: html } = all.sort((a, b) => b.Date.localeCompare(a.Date))[0]
      return { subject, html, code: html.match(/>(\d{6})</)?.[1] }
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw Error('No email arrived for ' + to)
}
