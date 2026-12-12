import { NextResponse } from 'next/server'
import { sendTelegramMessage } from '@/utils/telegram'
import { isReminderWeek } from '@/utils/reminder'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyBearerSecret } from '@/server/auth/apiAuth'
import { getUpcomingBillsDigest } from '@/server/services/telegram.service'

export async function GET(request: Request) {
  const auth = verifyBearerSecret(
    request,
    ['CRON_SECRET'],
    'CRON_SECRET is not configured'
  )
  if (!auth.ok) return auth.response

  try {
    const admin = createAdminClient()
    const digest = await getUpcomingBillsDigest(admin)
    if (digest) await sendTelegramMessage(digest)
  } catch {
    // Do not block timesheet reminder if bills query fails
  }

  if (!isReminderWeek(new Date(), process.env.REMINDER_ANCHOR_DATE)) {
    return NextResponse.json({
      success: true,
      message: 'Skipped (not the right week)',
    })
  }

  const telegramMsg = `<b>🕒 Timesheet Reminder</b>\n\nIt's time to submit your bi-weekly timesheet.\n\nPlease reply directly to this message by uploading your <code>.xlsx</code> worklog file.\nI will automatically generate the PDF invoice for you.`
  await sendTelegramMessage(telegramMsg)
  return NextResponse.json({ success: true, message: 'Reminder sent' })
}
