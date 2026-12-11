import type { BankParser } from '../types'
import { vietcombankParser } from './vietcombank'

const PARSERS: readonly BankParser[] = [vietcombankParser]

const APP_TO_PARSER = new Map<string, BankParser>()
for (const parser of PARSERS) {
  for (const appName of parser.supportedApps) {
    APP_TO_PARSER.set(appName.toLowerCase(), parser)
  }
}

export function normalizeBankAppName(app: string): string {
  return app.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function getParserForApp(app: string): BankParser | null {
  const normalized = normalizeBankAppName(app)
  return APP_TO_PARSER.get(normalized) ?? null
}

export function getSupportedBankApps(): string[] {
  return PARSERS.map((p) => p.displayName)
}
