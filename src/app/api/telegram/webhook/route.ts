import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'
import {
  EmptyWorklogError,
  generateInvoiceFromWorklog,
} from '@/utils/invoiceFromWorklog'

// We need a service role client to bypass RLS in the webhook (since there's no active user session)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const AUTHORIZED_CHAT_ID = process.env.TELEGRAM_CHAT_ID
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET

export async function POST(req: Request) {
  try {
    if (TELEGRAM_WEBHOOK_SECRET) {
      const secretHeader = req.headers.get('x-telegram-bot-api-secret-token')
      if (secretHeader !== TELEGRAM_WEBHOOK_SECRET) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    if (!TELEGRAM_BOT_TOKEN || !AUTHORIZED_CHAT_ID) {
      return NextResponse.json({ error: 'Telegram integration not configured' }, { status: 500 })
    }

    const body = await req.json()

    const message = body.message
    if (!message) return NextResponse.json({ status: 'ignored' })

    const chatId = message.chat.id.toString()

    // Security check: Only process messages from the authorized user
    if (chatId !== AUTHORIZED_CHAT_ID) {
      console.warn(`Unauthorized access attempt from chat ID: ${chatId}`)
      return NextResponse.json({ status: 'unauthorized' })
    }

    // Handle text commands from authorized user before document check
    const cmdText = (message.text || '').trim().toLowerCase()
    if (cmdText.startsWith('/')) {
      const cmd = cmdText.split(/\s+/)[0]
      if (cmd === '/balance') {
        const { data: latest } = await supabaseAdmin
          .from('bank_transactions')
          .select('balance, account_number, transaction_at, created_at')
          .not('balance', 'is', null)
          .order('transaction_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        let resolvedBalance = latest?.balance !== null && latest?.balance !== undefined
          ? Number(latest.balance)
          : null
        let resolvedAccount = latest?.account_number || 'VCB'

        // Fallback: re-parse recent raw notifications if balance was null on older rows
        if (resolvedBalance === null) {
          const { data: recentNotifs } = await supabaseAdmin
            .from('bank_notifications')
            .select('app, notification, transaction_id')
            .in('processing_status', ['processed', 'duplicate'])
            .order('created_at', { ascending: false })
            .limit(10)

          for (const n of recentNotifs ?? []) {
            const parser = getParserForApp(n.app as string)
            const parsed = parser?.parse(n.notification as string)
            if (parsed?.kind === 'transaction' && parsed.transaction.balance !== null) {
              resolvedBalance = parsed.transaction.balance
              resolvedAccount = parsed.transaction.accountNumber || resolvedAccount
              if (n.transaction_id) {
                await supabaseAdmin
                  .from('bank_transactions')
                  .update({ balance: resolvedBalance })
                  .eq('id', n.transaction_id)
              }
              break
            }
          }
        }

        const msg =
          resolvedBalance !== null
            ? `🏦 VCB Balance (${resolvedAccount}): ${new Intl.NumberFormat('vi-VN').format(Math.round(resolvedBalance))} ₫`
            : 'No VCB balance recorded yet.'
        await sendMessage(chatId, msg)
        return NextResponse.json({ status: 'command_handled', cmd })
      }

      if (cmd === '/bills') {
        const { data: unpaid } = await supabaseAdmin
          .from('payment_bills')
          .select('title, amount, due_date')
          .eq('status', 'unpaid')
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(10)

        if (!unpaid || unpaid.length === 0) {
          await sendMessage(chatId, '✅ All bills are paid!')
        } else {
          const total = unpaid.reduce((s, b) => s + Number(b.amount), 0)
          const lines = unpaid
            .slice(0, 5)
            .map(
              (b) =>
                `• ${b.title}: ${new Intl.NumberFormat('vi-VN').format(Math.round(Number(b.amount)))} ₫${b.due_date ? ` (due ${b.due_date})` : ''}`
            )
          await sendMessage(
            chatId,
            `🧾 Unpaid Bills (${unpaid.length}) · Total ${new Intl.NumberFormat('vi-VN').format(Math.round(total))} ₫\n\n${lines.join('\n')}`
          )
        }
        return NextResponse.json({ status: 'command_handled', cmd })
      }

      if (cmd === '/spending') {
        const now = new Date()
        const monthStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, -7, 0, 0)
        ).toISOString()
        const { data: txs } = await supabaseAdmin
          .from('bank_transactions')
          .select('direction, amount, category')
          .gte('created_at', monthStart)

        let inflow = 0
        let outflow = 0
        const byCat = new Map<string, number>()
        for (const t of txs ?? []) {
          const amt = Number(t.amount) || 0
          if (t.direction === 'in') inflow += amt
          else {
            outflow += amt
            const cat = (t.category as string) || 'uncategorized'
            byCat.set(cat, (byCat.get(cat) ?? 0) + amt)
          }
        }
        const topCats = Array.from(byCat.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(
            ([cat, amt]) =>
              `• ${cat}: ${new Intl.NumberFormat('vi-VN').format(Math.round(amt))} ₫`
          )
        const fmt = (n: number) =>
          `${new Intl.NumberFormat('vi-VN').format(Math.round(n))} ₫`
        await sendMessage(
          chatId,
          `📊 This Month Cashflow\nIn: +${fmt(inflow)}\nOut: -${fmt(outflow)}\nNet: ${inflow - outflow >= 0 ? '+' : '-'}${fmt(Math.abs(inflow - outflow))}${topCats.length ? `\n\nTop Categories:\n${topCats.join('\n')}` : ''}`
        )
        return NextResponse.json({ status: 'command_handled', cmd })
      }

      if (cmd === '/help' || cmd === '/start') {
        await sendMessage(
          chatId,
          '🤖 MyDay Bot Commands:\n/balance — Latest VCB balance\n/bills — Unpaid bills summary\n/spending — This month cashflow & categories\nOr upload a .xlsx worklog to generate an invoice.'
        )
        return NextResponse.json({ status: 'command_handled', cmd })
      }
    }

    // Check if there is a document attached
    if (!message.document) {
      await sendMessage(chatId, 'Please upload a .xlsx worklog file to generate an invoice.')
      return NextResponse.json({ status: 'no_document' })
    }

    const doc = message.document
    if (!doc.file_name?.endsWith('.xlsx') && !doc.file_name?.endsWith('.xls')) {
      await sendMessage(chatId, 'Invalid file type. Please upload a .xlsx file.')
      return NextResponse.json({ status: 'invalid_file' })
    }

    await sendMessage(chatId, '⏳ Downloading and parsing timesheet...')

    // 1. Get file path from Telegram
    const fileRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${doc.file_id}`)
    const fileData = await fileRes.json()
    
    if (!fileData.ok) {
      throw new Error('Failed to get file info from Telegram')
    }

    const filePath = fileData.result.file_path
    const downloadUrl = `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${filePath}`

    // 2. Download the actual file
    const fileContent = await fetch(downloadUrl)
    const arrayBuffer = await fileContent.arrayBuffer()

    // 3. Generate Invoice PDF & save to DB via shared helper
    let result
    try {
      result = await generateInvoiceFromWorklog(supabaseAdmin, {
        arrayBuffer,
        filename: doc.file_name,
        save: true,
      })
    } catch (err) {
      if (err instanceof EmptyWorklogError) {
        await sendMessage(chatId, '❌ No worklog data found in the file.')
        return NextResponse.json({ status: 'empty' })
      }
      throw err
    }

    if (result.dbError) {
      console.error('Failed to save to DB:', result.dbError)
      await sendMessage(chatId, '⚠️ Generated PDF, but failed to save to database.')
    }

    // 4. Send PDF back
    const formData = new FormData()
    formData.append('chat_id', chatId)
    const blob = new Blob([result.pdfBuffer], { type: 'application/pdf' })
    formData.append('document', blob, result.pdfFilename)
    formData.append(
      'caption',
      `✅ Invoice #${result.invoiceNumber} Generated\nTotal: $${result.subtotal.toFixed(2)}${result.totalActualHours > result.maxBillableHours ? `\n(Capped at ${result.maxBillableHours}h)` : ''}`
    )

    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendDocument`, {
      method: 'POST',
      body: formData
    })

    return NextResponse.json({ status: 'success' })

  } catch (error) {
    console.error('Telegram Webhook Error:', error)
    return NextResponse.json({ status: 'error' }, { status: 500 })
  }
}

async function sendMessage(chatId: string, text: string) {
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  })
}
