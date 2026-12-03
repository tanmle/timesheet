import jsPDF from 'jspdf'
import { CVData } from '@/app/(dashboard)/cv/types'

function hexToRgbTuple(hex?: string): readonly [number, number, number] {
  if (!hex) return [27, 73, 120] as const
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [27, 73, 120] as const
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  if ([r, g, b].some(Number.isNaN)) return [27, 73, 120] as const
  return [r, g, b] as const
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

async function registerDMSans(doc: jsPDF): Promise<boolean> {
  try {
    if (!cachedRegularB64 || !cachedBoldB64) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/DMSans-Regular.ttf'),
        fetch('/fonts/DMSans-Bold.ttf'),
      ])
      if (!regRes.ok || !boldRes.ok) return false
      const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()])
      cachedRegularB64 = arrayBufferToBase64(regBuf)
      cachedBoldB64 = arrayBufferToBase64(boldBuf)
    }

    doc.addFileToVFS('DMSans-Regular.ttf', cachedRegularB64)
    doc.addFont('DMSans-Regular.ttf', 'DMSans', 'normal')
    doc.addFileToVFS('DMSans-Bold.ttf', cachedBoldB64)
    doc.addFont('DMSans-Bold.ttf', 'DMSans', 'bold')
    return true
  } catch {
    return false
  }
}

export async function generateCVPdf(data: CVData): Promise<jsPDF> {
  const doc = new jsPDF('p', 'mm', 'a4')
  const hasDMSans = await registerDMSans(doc)
  const FONT = hasDMSans ? 'DMSans' : 'helvetica'
  const pageWidth = 210
  const pageHeight = 297
  const marginX = 16
  const marginTop = 16
  const marginBottom = 16
  const contentWidth = pageWidth - marginX * 2 // 178mm
  const layout = data.theme?.layout || 'classic'
  const isModern = layout === 'modern'
  const isAtsTech = layout === 'ats-tech'
  const isEditorial = layout === 'editorial'
  const isSidebar = layout === 'sidebar'
  const isSingleColExp = isAtsTech || isEditorial || isSidebar

  const sidebarW = 64
  const rightColX = isSidebar ? sidebarW + 8 : isModern || isAtsTech || isEditorial ? marginX : marginX + 40
  const rightColWidth = isSidebar
    ? pageWidth - sidebarW - 8 - marginX
    : isModern || isAtsTech || isEditorial
      ? contentWidth
      : contentWidth - 40
  const titleColWidth = 38

  // Standard sub-columns in Experience:
  const periodX = rightColX
  const periodWidth = isSingleColExp ? 0 : 30
  const detailX = isSingleColExp ? rightColX : rightColX + periodWidth + 2
  const detailWidth = isSingleColExp ? rightColWidth : rightColWidth - periodWidth - 2

  let y = marginTop

  // ── Colors ──
  const COLOR_NAVY = hexToRgbTuple(data.theme?.accentColor) // primary header color
  const COLOR_DARK = [15, 23, 42] as const // #0F172A - dark heading
  const COLOR_BODY = [51, 65, 85] as const // #334155 - clean readable text
  const COLOR_MUTED = [94, 132, 184] as const // #5E84B8 - soft steel-blue dates

  const drawSidebarBg = () => {
    if (!isSidebar) return
    doc.setFillColor(...COLOR_NAVY)
    doc.rect(0, 0, sidebarW, pageHeight, 'F')
  }

  drawSidebarBg()

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - marginBottom) {
      doc.addPage()
      drawSidebarBg()
      y = marginTop
      return true
    }
    return false
  }

  // ── Typography Scale (Matches DM Sans Preview) ──
  const density = data.theme?.density || 'standard'
  const bodySize = density === 'compact' ? 8.8 : density === 'relaxed' ? 10 : 9.4
  const roleSize = bodySize + 0.6
  const mutedSize = bodySize - 0.6
  const lineH = density === 'compact' ? 3.8 : density === 'relaxed' ? 4.4 : 4.05

  // ── 1. Header ──
  if (isSidebar) {
    // Render Left Sidebar Content
    let sy = 18
    const sMarginX = 7
    const sWidth = sidebarW - sMarginX * 2

    doc.setFontSize(17)
    doc.setFont(FONT, 'bold')
    doc.setTextColor(255, 255, 255)
    const nameL = doc.splitTextToSize(data.fullName || 'Your Full Name', sWidth)
    doc.text(nameL, sMarginX, sy)
    sy += nameL.length * 6.5

    doc.setFontSize(9)
    doc.setFont(FONT, 'normal')
    doc.setTextColor(226, 232, 240)
    const roleL = doc.splitTextToSize(data.jobTitle || 'Professional Title', sWidth)
    doc.text(roleL, sMarginX, sy)
    sy += roleL.length * 4 + 3

    doc.setDrawColor(255, 255, 255)
    doc.setLineWidth(0.25)
    doc.line(sMarginX, sy, sidebarW - sMarginX, sy)
    sy += 6

    const renderSidebarHeading = (heading: string) => {
      doc.setFontSize(8)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(203, 213, 225)
      doc.text(heading.toUpperCase(), sMarginX, sy)
      sy += 4.2
    }

    const sContacts = [
      data.contact?.email,
      data.contact?.phone,
      data.contact?.address,
      data.contact?.linkedin,
      data.contact?.website,
    ].filter(Boolean) as string[]

    if (sContacts.length > 0) {
      renderSidebarHeading('Contact')
      doc.setFontSize(8)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(248, 250, 252)
      sContacts.forEach((c) => {
        const cL = doc.splitTextToSize(c, sWidth)
        doc.text(cL, sMarginX, sy)
        sy += cL.length * 3.5 + 1
      })
      sy += 4
    }

    if (data.skills?.primary?.length) {
      renderSidebarHeading('Primary Skills')
      doc.setFontSize(7.6)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(241, 245, 249)
      data.skills.primary.filter(Boolean).forEach((sk) => {
        if (sy > pageHeight - 16) return
        const skL = doc.splitTextToSize(`• ${sk}`, sWidth)
        doc.text(skL, sMarginX, sy)
        sy += skL.length * 3.2 + 0.8
      })
      sy += 3
    }

    if (data.skills?.secondary?.length && sy < pageHeight - 25) {
      renderSidebarHeading('Secondary Skills')
      doc.setFontSize(7.6)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(241, 245, 249)
      data.skills.secondary.filter(Boolean).forEach((sk) => {
        if (sy > pageHeight - 16) return
        const skL = doc.splitTextToSize(`• ${sk}`, sWidth)
        doc.text(skL, sMarginX, sy)
        sy += skL.length * 3.2 + 0.8
      })
      sy += 3
    }

    if (data.certifications?.length && sy < pageHeight - 20) {
      renderSidebarHeading('Certifications')
      doc.setFontSize(7.6)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(241, 245, 249)
      data.certifications.filter(Boolean).forEach((cert) => {
        if (sy > pageHeight - 12) return
        const cL = doc.splitTextToSize(`• ${cert}`, sWidth)
        doc.text(cL, sMarginX, sy)
        sy += cL.length * 3.2 + 0.8
      })
    }
  } else {
    const headerAlign = isAtsTech ? 'center' : 'left'
    const headerX = isAtsTech ? pageWidth / 2 : marginX

    doc.setFontSize(22)
    doc.setFont(FONT, 'bold')
    doc.setTextColor(...COLOR_NAVY)
    doc.text(data.fullName || 'Your Full Name', headerX, y + 6, { align: headerAlign })
    y += 12

    doc.setFontSize(12)
    doc.setFont(FONT, 'bold')
    doc.setTextColor(...COLOR_BODY)
    doc.text(data.jobTitle || 'Professional Title', headerX, y, { align: headerAlign })
    y += 5.5

    if (isModern || isAtsTech || isEditorial) {
      const chips = [
        data.contact?.email,
        data.contact?.phone,
        data.contact?.address,
        data.contact?.linkedin,
        data.contact?.website,
      ].filter(Boolean) as string[]

      if (chips.length > 0) {
        doc.setFontSize(mutedSize)
        doc.setFont(FONT, 'normal')
        doc.setTextColor(...COLOR_BODY)
        const contactBarLines = doc.splitTextToSize(chips.join('   |   '), contentWidth)
        doc.text(contactBarLines, headerX, y, { align: headerAlign })
        y += contactBarLines.length * 4 + 1
      }
    }

    // Header Divider
    doc.setDrawColor(...COLOR_NAVY)
    doc.setLineWidth(isEditorial ? 0.4 : 0.6)
    doc.line(marginX, y, pageWidth - marginX, y)
    y += 8
  }

  // Helper for rendering section header
  const renderSectionTitle = (title: string, startY: number) => {
    if (isModern || isSidebar) {
      doc.setFillColor(...COLOR_NAVY)
      doc.rect(rightColX, startY - 3.2, 1.2, 4, 'F')

      doc.setFontSize(10)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_NAVY)
      doc.text(title.toUpperCase(), rightColX + 3.2, startY)

      doc.setDrawColor(203, 213, 225)
      doc.setLineWidth(0.35)
      doc.line(rightColX, startY + 1.8, pageWidth - marginX, startY + 1.8)
      y = startY + 6.5
    } else if (isAtsTech || isEditorial) {
      doc.setFontSize(10)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_NAVY)
      doc.text(title.toUpperCase(), marginX, startY)

      doc.setDrawColor(...COLOR_NAVY)
      doc.setLineWidth(isEditorial ? 0.35 : 0.45)
      doc.line(marginX, startY + 1.6, pageWidth - marginX, startY + 1.6)
      y = startY + 6
    } else {
      doc.setFontSize(10)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_NAVY)
      const titleLines = doc.splitTextToSize(title.toUpperCase(), titleColWidth - 4)
      doc.text(titleLines, marginX, startY)
    }
  }

  // ── 2. Contact Information (Classic mode only) ──
  const contactLines: { label: string; value: string }[] = []
  if (data.contact?.email) contactLines.push({ label: 'Email:', value: data.contact.email })
  if (data.contact?.address) contactLines.push({ label: 'Address:', value: data.contact.address })
  if (data.contact?.phone) contactLines.push({ label: 'Phone:', value: data.contact.phone })
  if (data.contact?.linkedin) contactLines.push({ label: 'LinkedIn:', value: data.contact.linkedin })
  if (data.contact?.website) contactLines.push({ label: 'Website:', value: data.contact.website })

  if (layout === 'classic' && contactLines.length > 0) {
    checkPageBreak(contactLines.length * 4.8 + 4)
    renderSectionTitle('CONTACT INFORMATION', y)

    contactLines.forEach((item) => {
      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_DARK)
      doc.text(item.label, rightColX, y)

      doc.setFont(FONT, 'normal')
      doc.setTextColor(...COLOR_BODY)
      doc.text(item.value, rightColX + 20, y)
      y += lineH + 0.4
    })
    y += 5
  }

  // ── 3. Objective ──
  if (data.objective && data.objective.trim()) {
    checkPageBreak(20)
    renderSectionTitle('OBJECTIVE', y)

    // IMPORTANT: Reset to normal font immediately so text is NOT bold!
    doc.setFontSize(bodySize)
    doc.setFont(FONT, 'normal')
    doc.setTextColor(...COLOR_BODY)

    const paragraphs = data.objective.trim().split('\n\n')
    paragraphs.forEach((p, idx) => {
      const cleanP = p.trim().replace(/\n/g, ' ')
      const objLines = doc.splitTextToSize(cleanP, rightColWidth)
      checkPageBreak(objLines.length * lineH + 2)
      doc.text(objLines, rightColX, y)
      y += objLines.length * lineH + (idx < paragraphs.length - 1 ? 3 : 5)
    })
  }

  // ── 4. Experience ──
  const visibleExperiences = (data.experiences || []).filter((e) => !e.hidden)
  if (visibleExperiences.length > 0) {
    checkPageBreak(25)
    renderSectionTitle('EXPERIENCE', y)

    visibleExperiences.forEach((exp) => {
      checkPageBreak(16)

      if (isSingleColExp) {
        doc.setFontSize(roleSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text(exp.role || 'Role', detailX, y)

        doc.setFontSize(mutedSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_MUTED)
        doc.text(exp.period || '', pageWidth - marginX, y, { align: 'right' })
        y += 4.5
      } else {
        // Period (Left sub-column)
        doc.setFontSize(mutedSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_MUTED)
        const periodLines = doc.splitTextToSize(exp.period || '', periodWidth - 2)
        doc.text(periodLines, periodX, y)

        // Role (Bold)
        doc.setFontSize(roleSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text(exp.role || 'Role', detailX, y)
        y += 4.5
      }

      // Company
      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(71, 85, 105)
      doc.text(exp.company || 'Company', detailX, y)
      y += 4.5

      // Top-level Highlights
      const expHighlights = (exp.highlights || []).map((h) => h.trim()).filter(Boolean)
      if (expHighlights.length > 0) {
        doc.setFontSize(bodySize)
        doc.setFont(FONT, 'normal')
        doc.setTextColor(...COLOR_BODY)

        expHighlights.forEach((hl) => {
          const bulletLines = doc.splitTextToSize(hl, detailWidth - 4)
          checkPageBreak(bulletLines.length * lineH + 2)
          doc.text('•', detailX, y)
          doc.text(bulletLines, detailX + 3.5, y)
          y += bulletLines.length * lineH + 1
        })
      }

      // Sub-projects (nested inside company like LogiGear)
      const visibleSubProjects = (exp.subProjects || []).filter((sp) => !sp.hidden)
      if (visibleSubProjects.length > 0) {
        y += 3
        checkPageBreak(12)

        doc.setFontSize(8.5)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_NAVY)
        doc.text('Client Projects & Engagements:', detailX, y)
        y += 4.5

        const subIndentX = detailX + 3.5
        const subWidth = detailWidth - 4

        visibleSubProjects.forEach((sp) => {
          checkPageBreak(14)
          let lineStartY = y - 1

          const checkSubPageBreak = (neededHeight: number) => {
            if (y + neededHeight > pageHeight - marginBottom) {
              if (y - 1 > lineStartY) {
                doc.setDrawColor(203, 213, 225) // #CBD5E1
                doc.setLineWidth(0.4)
                doc.line(detailX + 1, lineStartY, detailX + 1, y - 1)
              }
              doc.addPage()
              y = marginTop
              lineStartY = marginTop - 1
              return true
            }
            return false
          }

          // Line 1: Client/Project Name (Bold) — Role (Navy) (Period in Muted)
          doc.setFontSize(8.5)
          doc.setFont(FONT, 'bold')
          doc.setTextColor(...COLOR_DARK)

          let titleText = sp.clientOrProject
          if (sp.role) {
            titleText += ` — ${sp.role}`
          }
          if (sp.period) {
            titleText += ` (${sp.period})`
          }

          const titleLines = doc.splitTextToSize(titleText, subWidth)
          checkSubPageBreak(titleLines.length * 3.8 + 2)
          doc.text(titleLines, subIndentX, y)
          y += titleLines.length * 3.8 + 0.5

          // Sub-project highlights
          if (sp.highlights && sp.highlights.length > 0) {
            doc.setFontSize(7.8)
            doc.setFont(FONT, 'normal')
            doc.setTextColor(...COLOR_BODY)
            sp.highlights.filter(Boolean).forEach((hl) => {
              const bLines = doc.splitTextToSize(hl, subWidth - 4)
              checkSubPageBreak(bLines.length * 3.4 + 2)
              doc.text('•', subIndentX, y)
              doc.text(bLines, subIndentX + 3, y)
              y += bLines.length * 3.4 + 0.8
            })
          }

          // Sub-project tech environment
          if (sp.technicalTools || sp.trackingTools || sp.developmentProcess) {
            doc.setFontSize(7.5)
            doc.setFont(FONT, 'normal')
            doc.setTextColor(71, 85, 105)

            const spEnv: string[] = []
            if (sp.technicalTools) spEnv.push(`Technical tools: ${sp.technicalTools}`)
            if (sp.trackingTools) spEnv.push(`Tracking: ${sp.trackingTools}`)
            if (sp.developmentProcess) spEnv.push(`Process: ${sp.developmentProcess}`)

            spEnv.forEach((item) => {
              const envL = doc.splitTextToSize(item, subWidth - 4)
              checkSubPageBreak(envL.length * 3.2 + 2)
              doc.text('•', subIndentX, y)
              doc.text(envL, subIndentX + 3, y)
              y += envL.length * 3.2 + 0.8
            })
          }

          // Draw vertical guide line on the left to clearly show nesting
          if (y - 1 > lineStartY) {
            doc.setDrawColor(203, 213, 225) // #CBD5E1
            doc.setLineWidth(0.4)
            doc.line(detailX + 1, lineStartY, detailX + 1, y - 1)
          }

          y += 3
        })
      }

      // Standalone Project Details (if any)
      if (exp.projectDetails && exp.projectDetails.length > 0) {
        checkPageBreak(8)
        doc.setFontSize(8)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text('Project Details:', detailX, y)
        y += 3.5

        doc.setFont(FONT, 'normal')
        doc.setTextColor(...COLOR_BODY)
        exp.projectDetails.forEach((pd) => {
          const pdLines = doc.splitTextToSize(pd, detailWidth - 4)
          checkPageBreak(pdLines.length * 3.6 + 2)
          doc.text('•', detailX, y)
          doc.text(pdLines, detailX + 3.5, y)
          y += pdLines.length * 3.6 + 1
        })
      }

      // Standalone Technical Environment (if any)
      if (exp.technicalTools || exp.trackingTools || exp.developmentProcess) {
        checkPageBreak(8)
        doc.setFontSize(8)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text('Technical Environment :', detailX, y)
        y += 3.5

        doc.setFontSize(8)
        doc.setFont(FONT, 'normal')
        doc.setTextColor(...COLOR_BODY)

        const envItems: string[] = []
        if (exp.technicalTools) envItems.push(`Technical tools : ${exp.technicalTools}`)
        if (exp.trackingTools) envItems.push(`Test case/Issue tracking tool : ${exp.trackingTools}`)
        if (exp.developmentProcess) envItems.push(`Development process : ${exp.developmentProcess}`)

        envItems.forEach((item) => {
          const envLines = doc.splitTextToSize(item, detailWidth - 4)
          checkPageBreak(envLines.length * 3.6 + 2)
          doc.text('•', detailX, y)
          doc.text(envLines, detailX + 3.5, y)
          y += envLines.length * 3.6 + 1
        })
      }

      y += 4
    })
    y += 2
  }

  // ── 5. Education ──
  if (data.educations && data.educations.length > 0) {
    checkPageBreak(20)
    renderSectionTitle('EDUCATION', y)

    data.educations.forEach((edu) => {
      checkPageBreak(10)

      if (isSingleColExp) {
        doc.setFontSize(roleSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text(edu.degree || '', detailX, y)

        doc.setFontSize(mutedSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_MUTED)
        doc.text(edu.period || '', pageWidth - marginX, y, { align: 'right' })
        y += 4.5
      } else {
        doc.setFontSize(mutedSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_MUTED)
        doc.text(edu.period || '', periodX, y)

        doc.setFontSize(roleSize)
        doc.setFont(FONT, 'bold')
        doc.setTextColor(...COLOR_DARK)
        doc.text(edu.degree || '', detailX, y)
        y += 4.5
      }

      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(71, 85, 105)
      doc.text(edu.school || '', detailX, y)
      y += 6
    })
    y += 3
  }

  // ── 6. Achievements / Skills ──
  const hasPrimary = data.skills?.primary && data.skills.primary.length > 0
  const hasSecondary = data.skills?.secondary && data.skills.secondary.length > 0

  if (!isSidebar && (hasPrimary || hasSecondary)) {
    checkPageBreak(20)
    renderSectionTitle('ACHIEVEMENTS', y)

    if (hasPrimary) {
      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_DARK)
      doc.text('Primary Skills:', rightColX, y)
      y += 4.5

      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(...COLOR_BODY)
      data.skills.primary.filter(Boolean).forEach((sk) => {
        const colonIdx = sk.indexOf(':')
        const skLines = doc.splitTextToSize(sk, rightColWidth - 4)
        checkPageBreak(skLines.length * lineH + 2)
        doc.text('•', rightColX, y)
        if (colonIdx > 0 && colonIdx <= 40 && skLines.length === 1) {
          const labelPart = sk.slice(0, colonIdx + 1)
          const restPart = sk.slice(colonIdx + 1)
          doc.setFont(FONT, 'bold')
          doc.setTextColor(...COLOR_DARK)
          doc.text(labelPart, rightColX + 3.5, y)
          const labelW = doc.getTextWidth(labelPart)
          doc.setFont(FONT, 'normal')
          doc.setTextColor(...COLOR_BODY)
          doc.text(restPart, rightColX + 3.5 + labelW, y)
        } else {
          doc.setFont(FONT, 'normal')
          doc.setTextColor(...COLOR_BODY)
          doc.text(skLines, rightColX + 3.5, y)
        }
        y += skLines.length * lineH + 1
      })
      y += 3
    }

    if (hasSecondary) {
      checkPageBreak(12)
      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'bold')
      doc.setTextColor(...COLOR_DARK)
      doc.text('Secondary Skills:', rightColX, y)
      y += 4.5

      doc.setFontSize(bodySize)
      doc.setFont(FONT, 'normal')
      doc.setTextColor(...COLOR_BODY)
      data.skills.secondary.filter(Boolean).forEach((sk) => {
        const skLines = doc.splitTextToSize(sk, rightColWidth - 4)
        checkPageBreak(skLines.length * lineH + 2)
        doc.text('•', rightColX, y)
        doc.text(skLines, rightColX + 3.5, y)
        y += skLines.length * lineH + 1
      })
      y += 3
    }
    y += 2
  }

  // ── 7. Certifications & Courses ──
  if (!isSidebar && data.certifications && data.certifications.length > 0) {
    checkPageBreak(16)
    renderSectionTitle('CERTIFICATIONS & COURSES', y)

    doc.setFontSize(bodySize)
    doc.setFont(FONT, 'normal')
    doc.setTextColor(...COLOR_BODY)

    data.certifications.filter(Boolean).forEach((cert) => {
      const certLines = doc.splitTextToSize(cert, rightColWidth - 4)
      checkPageBreak(certLines.length * lineH + 2)
      doc.text('•', rightColX, y)
      doc.text(certLines, rightColX + 3.5, y)
      y += certLines.length * lineH + 1
    })
  }

  return doc
}

export async function downloadCVPdf(data: CVData, customTitle?: string): Promise<void> {
  const doc = await generateCVPdf(data)
  const baseName = (customTitle || data.fullName || 'Resume')
    .trim()
    .replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]/g, '_')
    .replace(/_+/g, '_')
  const filename = `${baseName}_CV.pdf`
  doc.save(filename)
}
