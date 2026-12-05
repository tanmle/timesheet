import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

export type PayslipEntry = {
  date: string
  projectName: string
  taskDescription: string
  hours: number
}

export type PayslipData = {
  payrollId: string
  periodLabel: string
  paidAt: string
  status: string
  employeeName: string
  pricingType?: string | null
  hourlyRate?: number | null
  fixedSalary?: number | null
  exchangeRate?: number | null
  bankName?: string | null
  bankNumber?: string | null
  totalHours: number
  totalAmountVND: number
  entries: PayslipEntry[]
}

let cachedRegularB64: string | null = null
let cachedBoldB64: string | null = null

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

async function registerDMSans(doc: jsPDF): Promise<string> {
  try {
    if (!cachedRegularB64 || !cachedBoldB64) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/DMSans-Regular.ttf'),
        fetch('/fonts/DMSans-Bold.ttf'),
      ])
      if (!regRes.ok || !boldRes.ok) return 'helvetica'
      const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()])
      cachedRegularB64 = arrayBufferToBase64(regBuf)
      cachedBoldB64 = arrayBufferToBase64(boldBuf)
    }

    doc.addFileToVFS('DMSans-Regular.ttf', cachedRegularB64)
    doc.addFont('DMSans-Regular.ttf', 'DMSans', 'normal')
    doc.addFileToVFS('DMSans-Bold.ttf', cachedBoldB64)
    doc.addFont('DMSans-Bold.ttf', 'DMSans', 'bold')
    return 'DMSans'
  } catch {
    return 'helvetica'
  }
}

function formatVND(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} VND`
}

function formatDateDisplay(dateStr: string): string {
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export async function generatePayslipPdf(data: PayslipData): Promise<jsPDF> {
  const doc = new jsPDF('p', 'mm', 'a4')
  const font = await registerDMSans(doc)

  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 18
  const contentWidth = pageWidth - margin * 2
  let y = 20

  // Header
  doc.setFont(font, 'bold')
  doc.setFontSize(22)
  doc.setTextColor(15, 23, 42)
  doc.text('PAYSLIP', margin, y)

  doc.setFont(font, 'normal')
  doc.setFontSize(10)
  doc.setTextColor(100, 116, 139)
  doc.text(`Ref: ${data.payrollId.slice(0, 8).toUpperCase()}`, margin, y + 6)

  // Right status & date
  doc.setFont(font, 'bold')
  doc.setFontSize(11)
  doc.setTextColor(22, 163, 74)
  doc.text(data.status.toUpperCase(), pageWidth - margin, y, { align: 'right' })

  doc.setFont(font, 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(71, 85, 105)
  doc.text(`Processed: ${formatDateDisplay(data.paidAt)}`, pageWidth - margin, y + 6, { align: 'right' })

  y += 14
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.5)
  doc.line(margin, y, pageWidth - margin, y)
  y += 10

  // Employee & Payout Info Box
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(margin, y, contentWidth, 34, 3, 3, 'F')

  const col1X = margin + 5
  const col2X = margin + contentWidth / 2 + 4

  doc.setFont(font, 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.text('EMPLOYEE', col1X, y + 7)
  doc.text('PERIOD', col2X, y + 7)

  doc.setFont(font, 'bold')
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(data.employeeName || 'Employee', col1X, y + 13)
  doc.text(data.periodLabel, col2X, y + 13)

  doc.setFont(font, 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.text('COMPENSATION', col1X, y + 22)
  doc.text('BANK ACCOUNT', col2X, y + 22)

  const isFixed = data.pricingType === 'fixed'
  const compText = isFixed
    ? `Fixed (${formatVND(data.fixedSalary || 0)}/mo)`
    : `Hourly ($${data.hourlyRate || 0}/hr @ ${(data.exchangeRate || 25000).toLocaleString('vi-VN')})`

  const bankText =
    data.bankName && data.bankNumber
      ? `${data.bankName} - ${data.bankNumber}`
      : 'Not provided'

  doc.setFont(font, 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(30, 41, 59)
  doc.text(compText, col1X, y + 28)
  doc.text(bankText, col2X, y + 28)

  y += 42

  // Net Payout Highlight Banner
  doc.setFillColor(15, 23, 42)
  doc.roundedRect(margin, y, contentWidth, 22, 3, 3, 'F')

  doc.setFont(font, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(148, 163, 184)
  doc.text('TOTAL HOURS', margin + 6, y + 8)
  doc.text('NET PAYOUT (VND)', pageWidth - margin - 6, y + 8, { align: 'right' })

  doc.setFont(font, 'bold')
  doc.setFontSize(13)
  doc.setTextColor(255, 255, 255)
  doc.text(`${data.totalHours.toFixed(1)} hrs`, margin + 6, y + 16)

  doc.setTextColor(74, 222, 128)
  doc.text(formatVND(data.totalAmountVND), pageWidth - margin - 6, y + 16, { align: 'right' })

  y += 30

  // Entries Table
  if (data.entries.length > 0) {
    doc.setFont(font, 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(15, 23, 42)
    doc.text(`Work Logs (${data.entries.length} entries)`, margin, y)
    y += 4

    const sortedEntries = [...data.entries].sort((a, b) => a.date.localeCompare(b.date))

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Date', 'Project', 'Task Description', 'Hours']],
      body: sortedEntries.map((entry) => [
        entry.date,
        entry.projectName || '-',
        entry.taskDescription || '-',
        `${entry.hours.toFixed(1)}h`,
      ]),
      styles: {
        font,
        fontSize: 8.5,
        cellPadding: 3,
        textColor: [30, 41, 59],
      },
      headStyles: {
        font,
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 36 },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 20, halign: 'right' },
      },
    })
  } else {
    doc.setFont(font, 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(100, 116, 139)
    doc.text('No itemized work logs attached to this period.', margin, y)
  }

  // Footer
  const pageHeight = doc.internal.pageSize.getHeight()
  doc.setFont(font, 'normal')
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(
    `Generated by Personal Timesheet on ${new Date().toLocaleDateString('en-US')}`,
    margin,
    pageHeight - 12
  )

  return doc
}
