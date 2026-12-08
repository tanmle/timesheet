import { NextResponse } from 'next/server'
import { sendTelegramMessage } from '@/utils/telegram'
import { isReminderWeek } from '@/utils/reminder'

// Triggered weekly (Monday 02:00 UTC = 09:00 UTC+7) by
// .github/workflows/reminder-cron.yml on the self-hosted deployment, or by
// vercel.json if deployed to Vercel. Sends only on alternate weeks.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    // Fail closed: without a secret anyone could spam the Telegram chat.
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 })
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!isReminderWeek(new Date(), process.env.REMINDER_ANCHOR_DATE)) {
    return NextResponse.json({ success: true, message: 'Skipped (not the right week)' })
  }

  const telegramMsg = `<b>🕒 Timesheet Reminder</b>\n\nIt's time to submit your bi-weekly timesheet.\n\nPlease reply directly to this message by uploading your <code>.xlsx</code> worklog file.\nI will automatically generate the PDF invoice for you.`
  await sendTelegramMessage(telegramMsg)
  return NextResponse.json({ success: true, message: 'Reminder sent' })
}
