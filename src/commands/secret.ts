import { Command } from 'commander'
import { apiGet, apiPut, apiDelete } from '../client'
import { output, outputTable, outputError, isJsonMode } from '../output'

export function registerSecretCommands(program: Command) {
  const secret = program.command('secret').description('Manage secrets')

  // tau secret list
  secret
    .command('list')
    .description('List all secrets (names only, no values)')
    .action(async () => {
      try {
        const secrets = await apiGet<any[]>('/api/secrets')
        if (isJsonMode()) {
          output(secrets)
        } else {
          if (secrets.length === 0) {
            console.log('No secrets configured')
            return
          }
          outputTable(secrets, ['key', 'isSet', 'source', 'updatedAt'])
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau secret get <key>
  secret
    .command('get <key>')
    .description('Get a secret value')
    .action(async (key) => {
      try {
        const result = await apiGet<{ key: string; value: string }>(`/api/secrets/${encodeURIComponent(key)}`)
        if (isJsonMode()) {
          output(result)
        } else {
          console.log(result.value)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau secret set <key> <value>
  secret
    .command('set <key> <value>')
    .description('Set a secret value')
    .action(async (key, value) => {
      try {
        const result = await apiPut<{ key: string; updated: boolean }>(`/api/secrets/${encodeURIComponent(key)}`, {
          value,
        })
        output(result, `Set secret "${key}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau secret delete <key>
  secret
    .command('delete <key>')
    .alias('rm')
    .description('Delete a secret')
    .action(async (key) => {
      try {
        await apiDelete(`/api/secrets/${encodeURIComponent(key)}`)
        output({ key, deleted: true }, `Deleted secret "${key}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
