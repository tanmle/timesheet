import { check } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { open as openShell } from '@tauri-apps/plugin-shell'
import { ipc } from '../ipc'

export type UpdateCheckResult =
  | { mode: 'none'; currentVersion?: string }
  | { mode: 'auto'; version: string; install: () => Promise<void> }
  | { mode: 'manual'; version: string; openDownload: () => Promise<void> }

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  try {
    const update = await check()
    if (update) {
      return {
        mode: 'auto',
        version: update.version,
        install: async () => {
          await update.downloadAndInstall()
          await relaunch()
        },
      }
    }
    return { mode: 'none' }
  } catch {
    // Fallback to GitHub Releases API (e.g. portable build or unsigned pubkey)
    const gh = await ipc.checkGithubUpdate()
    if (gh.hasUpdate) {
      return {
        mode: 'manual',
        version: gh.latestVersion,
        openDownload: async () => {
          await openShell(gh.releaseUrl)
        },
      }
    }
    return { mode: 'none', currentVersion: gh.currentVersion }
  }
}
