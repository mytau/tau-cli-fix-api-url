import { Command } from 'commander'
import { apiGet, apiPost, apiPut, apiDelete, apiGetRaw } from '../client'
import { output, outputTable, outputError } from '../output'

interface SquadType {
  id: string
  name: string
  description: string | null
  purpose: string | null
  defaultAgents: string[]
  managerInstructions: string | null
  workerInstructions: Record<string, string> | null
}

export function registerSquadTypeCommands(program: Command) {
  const squadType = program.command('squad-type').alias('st').description('View squad type definitions')

  squadType
    .command('list')
    .description('List all squad types')
    .action(async () => {
      try {
        const types = await apiGet<SquadType[]>('/api/squad-types')
        outputTable(
          types.map((t) => ({
            id: t.id,
            name: t.name,
            description: t.description ?? '',
            agents: (t.defaultAgents ?? []).join(', '),
          })),
          ['id', 'name', 'description', 'agents']
        )
      } catch (error) {
        outputError(error as Error)
      }
    })

  squadType
    .command('get <id>')
    .alias('info')
    .description('Get squad type details')
    .action(async (id) => {
      try {
        const t = await apiGet<SquadType>(`/api/squad-types/${id}`)
        output(t)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type create
  squadType
    .command('create')
    .description('Create a new squad type')
    .requiredOption('--id <id>', 'Squad type ID')
    .requiredOption('--name <name>', 'Display name')
    .option('--description <desc>', 'Description')
    .option('--purpose <purpose>', 'Purpose')
    .option('--default-agents <agents>', 'Default agent types (comma-separated)')
    .action(async (options) => {
      try {
        const body: Record<string, unknown> = {
          id: options.id,
          name: options.name,
        }
        if (options.description) body.description = options.description
        if (options.purpose) body.purpose = options.purpose
        if (options.defaultAgents) body.defaultAgents = options.defaultAgents.split(',').map((s: string) => s.trim())

        const result = await apiPost<any>('/api/squad-types', body)
        output(result, `Created squad type "${options.id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type update <id>
  squadType
    .command('update <id>')
    .description('Update a squad type')
    .option('--name <name>', 'New name')
    .option('--description <desc>', 'New description')
    .option('--purpose <purpose>', 'New purpose')
    .option('--default-agents <agents>', 'Default agent types (comma-separated)')
    .action(async (id, options) => {
      try {
        const body: Record<string, unknown> = {}
        if (options.name) body.name = options.name
        if (options.description) body.description = options.description
        if (options.purpose) body.purpose = options.purpose
        if (options.defaultAgents) body.defaultAgents = options.defaultAgents.split(',').map((s: string) => s.trim())

        const result = await apiPut<any>(`/api/squad-types/${id}`, body)
        output(result, `Updated squad type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type delete <id>
  squadType
    .command('delete <id>')
    .alias('rm')
    .description('Delete a squad type')
    .action(async (id) => {
      try {
        await apiDelete(`/api/squad-types/${id}`)
        output({ id, deleted: true }, `Deleted squad type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type template-diff <id>
  squadType
    .command('template-diff <id>')
    .description('Show diff between current config and YAML template')
    .action(async (id) => {
      try {
        const diff = await apiGet<any>(`/api/squad-types/${id}/template-diff`)
        output(diff)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type revert <id>
  squadType
    .command('revert <id>')
    .description('Revert squad type to its YAML template')
    .action(async (id) => {
      try {
        await apiPost(`/api/squad-types/${id}/revert-to-template`)
        output({ id, reverted: true }, `Reverted squad type "${id}" to template`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type disable <id>
  squadType
    .command('disable <id>')
    .description('Disable a squad type')
    .action(async (id) => {
      try {
        await apiPost(`/api/squad-types/${id}/disable`)
        output({ id, disabled: true }, `Disabled squad type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type enable <id>
  squadType
    .command('enable <id>')
    .description('Enable a squad type')
    .action(async (id) => {
      try {
        await apiPost(`/api/squad-types/${id}/enable`)
        output({ id, enabled: true }, `Enabled squad type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad-type export <id>
  squadType
    .command('export <id>')
    .description('Export squad type as YAML')
    .action(async (id) => {
      try {
        const response = await apiGetRaw(`/api/squad-types/${id}/export`)
        const yaml = await response.text()
        console.log(yaml)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
