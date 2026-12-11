import { NextResponse } from 'next/server'
import { parseWorklogExcel } from '@/utils/parseWorklog'
import { generateInvoicePdf, type InvoiceData } from '@/utils/generateInvoicePdf'
import { getInvoiceDefaultsFromEnv } from '@/utils/invoiceConfig'
import { createClient } from '@supabase/supabase-js'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'

// We need a service role client to bypass RLS in the webhook (since there's no active user session)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const AUTHORIZED_CHAT_ID = process.env.TELEGRAM_CHAT_ID
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET

const invoiceDefaults = getInvoiceDefaultsFromEnv()
const DEFAULT_PROJECT_MAPPING = invoiceDefaults.projectMapping
const DEFAULT_SENDER = invoiceDefaults.senderName || 'Sender'
const DEFAULT_BILL_TO = invoiceDefaults.billTo || 'Client'
const DEFAULT_RATE = invoiceDefaults.hourlyRate
const MAX_BILLABLE_HOURS = invoiceDefaults.maxBillableHours || Infinity
const DEFAULT_BANK = invoiceDefaults.bank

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

    // 3. Parse Worklog
    const parsedData = parseWorklogExcel(arrayBuffer)
    if (parsedData.length === 0) {
      await sendMessage(chatId, '❌ No worklog data found in the file.')
      return NextResponse.json({ status: 'empty' })
    }

    const userData = parsedData[0] // Khoa
    
    // Map project names and apply 70h cap
    let totalActual = 0
    let projects = userData.projects.map(p => {
      totalActual += p.totalHours
      return {
        name: DEFAULT_PROJECT_MAPPING[p.name] || p.name,
        actualHours: p.totalHours,
        billableHours: p.totalHours
      }
    })

    if (totalActual > MAX_BILLABLE_HOURS) {
      const ratio = MAX_BILLABLE_HOURS / totalActual
      projects = projects.map(p => ({
        ...p,
        billableHours: Math.round(p.actualHours * ratio * 100) / 100
      }))
    }

    // Determine dates from filename if possible
    let dateRangeStr = ''
    let invoiceDate = new Date()
    const dateMatch = doc.file_name.match(/(\d{2}\.\d{2}\.\d{4})_(\d{2}\.\d{2}\.\d{4})/)
    if (dateMatch) {
      dateRangeStr = `${dateMatch[1]}_${dateMatch[2]}`
      const [d, m, y] = dateMatch[2].split('.')
      invoiceDate = new Date(Number(y), Number(m) - 1, Number(d))
    }

    // 4. Generate Invoice Data
    // Next invoice number needs Admin privileges because RLS requires auth
    const { data: numData } = await supabaseAdmin
      .from('invoices')
      .select('invoice_number')
      .order('invoice_number', { ascending: false })
      .limit(1)
    
    const invoiceNumber = (numData && numData.length > 0) ? numData[0].invoice_number + 1 : 1

    const invoiceDataPayload: InvoiceData = {
      senderName: DEFAULT_SENDER,
      billTo: DEFAULT_BILL_TO,
      invoiceNumber,
      invoiceDate,
      dateRangeStr,
      items: projects.map(p => ({
        name: p.name,
        quantity: p.billableHours,
        rate: DEFAULT_RATE,
      })),
      taxRate: 0,
      bankDetails: DEFAULT_BANK
    }

    // 5. Generate PDF
    const pdfDoc = generateInvoicePdf(invoiceDataPayload)
    const pdfBuffer = pdfDoc.output('arraybuffer')

    // 6. Save to DB
    const subtotal = invoiceDataPayload.items.reduce((sum, i) => sum + i.quantity * i.rate, 0)
    
    // Using service role to bypass RLS since this is a webhook
    const { error: dbError } = await supabaseAdmin.from('invoices').insert({
      invoice_number: invoiceNumber,
      sender_name: DEFAULT_SENDER,
      bill_to: DEFAULT_BILL_TO,
      invoice_date: invoiceDate.toISOString().split('T')[0],
      date_range_str: dateRangeStr,
      items: invoiceDataPayload.items.map(i => ({
        name: i.name,
        quantity: i.quantity,
        rate: i.rate,
        amount: i.quantity * i.rate
      })),
      subtotal,
      tax_rate: 0,
      total: subtotal,
      notes: `Bank Name: ${DEFAULT_BANK.bankName}\nAddress: ${DEFAULT_BANK.address}\nRouting Number: ${DEFAULT_BANK.routingNumber}\nAccount Number: ${DEFAULT_BANK.accountNumber}`,
      is_paid: false
    })

    if (dbError) {
      console.error('Failed to save to DB:', dbError)
      await sendMessage(chatId, '⚠️ Generated PDF, but failed to save to database.')
    }

    // 7. Send PDF back
    const filename = dateRangeStr 
      ? `Khoa_Invoice_${dateRangeStr}.pdf` 
      : `Khoa_Invoice_${invoiceDate.getTime()}.pdf`

    const formData = new FormData()
    formData.append('chat_id', chatId)
    const blob = new Blob([pdfBuffer], { type: 'application/pdf' })
    formData.append('document', blob, filename)
    formData.append('caption', `✅ Invoice #${invoiceNumber} Generated\nTotal: $${subtotal.toFixed(2)}${totalActual > MAX_BILLABLE_HOURS ? `\n(Capped at ${MAX_BILLABLE_HOURS}h)` : ''}`)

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
