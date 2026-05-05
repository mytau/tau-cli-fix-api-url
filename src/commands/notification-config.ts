import { Command } from 'commander'
import { apiGet, apiPut, apiPost, apiGetRaw } from '../client'
import { output, outputError } from '../output'

export function registerNotificationConfigCommands(program: Command) {
  const notif = program.command('notification-config').alias('notif').description('Manage notification config')

  // tau notification-config get
  notif
    .command('get')
    .description('Get current notification config')
    .action(async () => {
      try {
        const config = await apiGet<any>('/api/notification-config')
        output(config)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config set
  notif
    .command('set')
    .description('Update notification config from JSON file')
    .requiredOption('--file <path>', 'Path to JSON file with rules and channels')
    .action(async (options) => {
      try {
        const fs = await import('fs')
        const content = JSON.parse(fs.readFileSync(options.file, 'utf-8'))
        await apiPut('/api/notification-config', content)
        output({ ok: true }, 'Updated notification config')
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config template-diff
  notif
    .command('template-diff')
    .description('Show diff between current config and YAML template')
    .action(async () => {
      try {
        const diff = await apiGet<any>('/api/notification-config/template-diff')
        output(diff)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config revert
  notif
    .command('revert')
    .description('Revert notification config to YAML template')
    .action(async () => {
      try {
        await apiPost('/api/notification-config/revert-to-template')
        output({ ok: true }, 'Reverted notification config to template')
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config disable
  notif
    .command('disable')
    .description('Disable notification config')
    .action(async () => {
      try {
        await apiPost('/api/notification-config/disable')
        output({ ok: true }, 'Disabled notification config')
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config enable
  notif
    .command('enable')
    .description('Enable notification config')
    .action(async () => {
      try {
        await apiPost('/api/notification-config/enable')
        output({ ok: true }, 'Enabled notification config')
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau notification-config export
  notif
    .command('export')
    .description('Export notification config as YAML')
    .action(async () => {
      try {
        const response = await apiGetRaw('/api/notification-config/export')
        const yaml = await response.text()
        console.log(yaml)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
