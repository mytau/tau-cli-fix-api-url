import { Command } from 'commander'
import { apiGet, apiPost, apiPut, apiDelete, apiGetRaw } from '../client'
import { output, outputTable, outputError, isJsonMode } from '../output'

export function registerChannelInstanceCommands(program: Command) {
  const ch = program.command('channel').alias('ch').description('Manage channel instances')

  // tau channel list
  ch.command('list')
    .description('List all channel instances')
    .action(async () => {
      try {
        const instances = await apiGet<any[]>('/api/channel-instances')
        if (isJsonMode()) {
          output(instances)
        } else {
          if (instances.length === 0) {
            console.log('No channel instances')
            return
          }
          outputTable(
            instances.map((i) => ({
              id: i.id,
              name: i.name,
              provider: i.provider,
              disabled: i.disabled ? '✗' : '✓',
              updatedBy: i.updatedBy,
              drift: i.yamlDrift ? 'yes' : 'no',
            })),
            ['id', 'name', 'provider', 'disabled', 'updatedBy', 'drift']
          )
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel get <id>
  ch.command('get <id>')
    .alias('info')
    .description('Get channel instance details')
    .action(async (id) => {
      try {
        const inst = await apiGet<any>(`/api/channel-instances/${id}`)
        output(inst)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel create
  ch.command('create')
    .description('Create a channel instance')
    .requiredOption('--id <id>', 'Channel instance ID')
    .requiredOption('--name <name>', 'Display name')
    .requiredOption('--provider <provider>', 'Provider (discord, slack, etc.)')
    .option('--config <json>', 'Provider config as JSON')
    .option('--default-squad <squadId>', 'Default squad ID')
    .option('--linked-squads <ids>', 'Comma-separated squad IDs to link (use "*" for all)')
    .action(async (options) => {
      try {
        const body: Record<string, unknown> = {
          id: options.id,
          name: options.name,
          provider: options.provider,
        }
        if (options.config) body.providerConfig = JSON.parse(options.config)
        if (options.defaultSquad) body.defaultSquadId = options.defaultSquad
        if (options.linkedSquads) {
          body.linkedSquads =
            options.linkedSquads === '*' ? ['*'] : options.linkedSquads.split(',').map((s: string) => s.trim())
        }

        const result = await apiPost<any>('/api/channel-instances', body)
        output(result, `Created channel instance "${options.id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel update <id>
  ch.command('update <id>')
    .description('Update a channel instance')
    .option('--name <name>', 'New name')
    .option('--config <json>', 'Provider config as JSON')
    .option('--default-squad <squadId>', 'Default squad ID')
    .option('--linked-squads <ids>', 'Replace linked squads (comma-separated IDs, or "*" for all)')
    .action(async (id, options) => {
      try {
        const body: Record<string, unknown> = {}
        if (options.name) body.name = options.name
        if (options.config) body.providerConfig = JSON.parse(options.config)
        if (options.defaultSquad) body.defaultSquadId = options.defaultSquad
        if (options.linkedSquads) {
          body.linkedSquads =
            options.linkedSquads === '*' ? ['*'] : options.linkedSquads.split(',').map((s: string) => s.trim())
        }

        const result = await apiPut<any>(`/api/channel-instances/${id}`, body)
        output(result, `Updated channel instance "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel link-squad <channelId> <squadId>
  ch.command('link-squad <channelId> <squadId>')
    .description('Link a squad to a channel instance (use "*" as squadId for all squads)')
    .action(async (channelId, squadId) => {
      try {
        const result = await apiPost<any>(`/api/channel-instances/${channelId}/link-squad`, { squadId })
        output(result, `Linked squad "${squadId}" to channel "${channelId}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel unlink-squad <channelId> <squadId>
  ch.command('unlink-squad <channelId> <squadId>')
    .description('Unlink a squad from a channel instance')
    .action(async (channelId, squadId) => {
      try {
        const result = await apiPost<any>(`/api/channel-instances/${channelId}/unlink-squad`, { squadId })
        output(result, `Unlinked squad "${squadId}" from channel "${channelId}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel delete <id>
  ch.command('delete <id>')
    .alias('rm')
    .description('Delete a channel instance')
    .action(async (id) => {
      try {
        await apiDelete(`/api/channel-instances/${id}`)
        output({ id, deleted: true }, `Deleted channel instance "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel template-diff <id>
  ch.command('template-diff <id>')
    .description('Show diff between current config and YAML template')
    .action(async (id) => {
      try {
        const diff = await apiGet<any>(`/api/channel-instances/${id}/template-diff`)
        output(diff)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel revert <id>
  ch.command('revert <id>')
    .description('Revert channel instance to its YAML template')
    .action(async (id) => {
      try {
        await apiPost(`/api/channel-instances/${id}/revert-to-template`)
        output({ id, reverted: true }, `Reverted channel "${id}" to template`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel disable <id>
  ch.command('disable <id>')
    .description('Disable a channel instance')
    .action(async (id) => {
      try {
        await apiPost(`/api/channel-instances/${id}/disable`)
        output({ id, disabled: true }, `Disabled channel "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel enable <id>
  ch.command('enable <id>')
    .description('Enable a channel instance')
    .action(async (id) => {
      try {
        await apiPost(`/api/channel-instances/${id}/enable`)
        output({ id, enabled: true }, `Enabled channel "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau channel export <id>
  ch.command('export <id>')
    .description('Export channel instance as YAML')
    .action(async (id) => {
      try {
        const response = await apiGetRaw(`/api/channel-instances/${id}/export`)
        const yaml = await response.text()
        console.log(yaml)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
