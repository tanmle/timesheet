import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import {
  EmptyWorklogError,
  generateInvoiceFromWorklog,
} from '@/server/services/invoice.service'
import { handleTelegramCommand } from '@/server/services/telegram.service'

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

    // Handle text commands or auto-detected affiliate links before document check
    const rawText = (message.text || '').trim()
    const cmdText = rawText.toLowerCase()
    if (rawText) {
      const cmd = cmdText.startsWith('/') ? cmdText.split(/\s+/)[0] : ''
      const reply = await handleTelegramCommand(supabaseAdmin, cmd, rawText)
      if (reply) {
        await sendMessage(chatId, reply)
        return NextResponse.json({
          status: cmd ? 'command_handled' : 'affiliate_converted',
          cmd: cmd || undefined,
        })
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
