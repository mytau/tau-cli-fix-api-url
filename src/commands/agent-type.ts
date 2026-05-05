import { Command } from 'commander'
import { apiGet, apiPost, apiPut, apiDelete, apiGetRaw } from '../client'
import { output, outputTable, outputError } from '../output'

interface AgentType {
  id: string
  name: string
  description: string | null
  tools: { allow?: string[]; deny?: string[] }
}

export function registerAgentTypeCommands(program: Command) {
  const agentType = program.command('agent-type').alias('at').description('View agent type definitions')

  agentType
    .command('list')
    .description('List all agent types')
    .action(async () => {
      try {
        const types = await apiGet<AgentType[]>('/api/agent-types')
        outputTable(
          types.map((t) => ({ id: t.id, name: t.name, description: t.description ?? '' })),
          ['id', 'name', 'description']
        )
      } catch (error) {
        outputError(error as Error)
      }
    })

  agentType
    .command('get <id>')
    .alias('info')
    .description('Get agent type details')
    .action(async (id) => {
      try {
        const t = await apiGet<AgentType>(`/api/agent-types/${id}`)
        output(t)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type create
  agentType
    .command('create')
    .description('Create a new agent type')
    .requiredOption('--id <id>', 'Agent type ID')
    .requiredOption('--name <name>', 'Display name')
    .option('--description <desc>', 'Description')
    .option('--system-prompt <prompt>', 'System prompt')
    .option('--tools-allow <tools>', 'Allowed tools (comma-separated)')
    .option('--tools-deny <tools>', 'Denied tools (comma-separated)')
    .action(async (options) => {
      try {
        const body: Record<string, unknown> = {
          id: options.id,
          name: options.name,
        }
        if (options.description) body.description = options.description
        if (options.systemPrompt) body.systemPrompt = options.systemPrompt
        if (options.toolsAllow) body.tools = { allow: options.toolsAllow.split(',').map((s: string) => s.trim()) }
        if (options.toolsDeny)
          body.tools = {
            ...((body.tools as any) || {}),
            deny: options.toolsDeny.split(',').map((s: string) => s.trim()),
          }

        const result = await apiPost<any>('/api/agent-types', body)
        output(result, `Created agent type "${options.id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type update <id>
  agentType
    .command('update <id>')
    .description('Update an agent type')
    .option('--name <name>', 'New name')
    .option('--description <desc>', 'New description')
    .option('--system-prompt <prompt>', 'New system prompt')
    .action(async (id, options) => {
      try {
        const body: Record<string, unknown> = {}
        if (options.name) body.name = options.name
        if (options.description) body.description = options.description
        if (options.systemPrompt) body.systemPrompt = options.systemPrompt

        const result = await apiPut<any>(`/api/agent-types/${id}`, body)
        output(result, `Updated agent type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type delete <id>
  agentType
    .command('delete <id>')
    .alias('rm')
    .description('Delete an agent type')
    .action(async (id) => {
      try {
        await apiDelete(`/api/agent-types/${id}`)
        output({ id, deleted: true }, `Deleted agent type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type template-diff <id>
  agentType
    .command('template-diff <id>')
    .description('Show diff between current config and YAML template')
    .action(async (id) => {
      try {
        const diff = await apiGet<any>(`/api/agent-types/${id}/template-diff`)
        output(diff)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type revert <id>
  agentType
    .command('revert <id>')
    .description('Revert agent type to its YAML template')
    .action(async (id) => {
      try {
        await apiPost(`/api/agent-types/${id}/revert-to-template`)
        output({ id, reverted: true }, `Reverted agent type "${id}" to template`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type disable <id>
  agentType
    .command('disable <id>')
    .description('Disable an agent type')
    .action(async (id) => {
      try {
        await apiPost(`/api/agent-types/${id}/disable`)
        output({ id, disabled: true }, `Disabled agent type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type enable <id>
  agentType
    .command('enable <id>')
    .description('Enable an agent type')
    .action(async (id) => {
      try {
        await apiPost(`/api/agent-types/${id}/enable`)
        output({ id, enabled: true }, `Enabled agent type "${id}"`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau agent-type export <id>
  agentType
    .command('export <id>')
    .description('Export agent type as YAML')
    .action(async (id) => {
      try {
        const response = await apiGetRaw(`/api/agent-types/${id}/export`)
        const yaml = await response.text()
        console.log(yaml)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
