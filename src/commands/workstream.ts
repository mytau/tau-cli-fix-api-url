import { Command } from 'commander'
import { apiGet, apiPost, apiPatch, apiDelete } from '../client'
import { output, outputTable, outputError, isJsonMode } from '../output'
import type { Agent as AgentJson, WorkStreamMetrics } from '@tau/shared'

export interface WorkStream {
  id: string
  squadId: string
  taskId: string | null
  title: string
  description: string
  status: string
  assigneeAgentId: string | null
  agentIds: string[] | null
  dependsOn: string[]
  blockedPrompt: {
    type: string
    message: string
    options?: string[]
    files?: string[]
  } | null
  reviewPrompt: {
    type: string
    message: string
    options?: string[]
    files?: string[]
  } | null
  handoffMessage: string | null
  files: string[]
  response: string | string[] | null
  metadata: Record<string, unknown>
  createdAt: string
  metrics?: WorkStreamMetrics | null
}

const statusColors: Record<string, string> = {
  pending: '\x1b[90m', // gray
  in_progress: '\x1b[34m', // blue
  blocked: '\x1b[31m', // red
  review: '\x1b[33m', // yellow
  done: '\x1b[32m', // green
}
const reset = '\x1b[0m'

function colorStatus(status: string): string {
  return `${statusColors[status] || ''}${status}${reset}`
}

// Format token count for display (e.g., 1234 -> "1.2K", 1234567 -> "1.2M")
function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

// Format duration in ms to human readable (e.g., 65000 -> "1m 5s")
function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

function collect(value: string, previous: string[]): string[] {
  return previous.concat([value])
}

type WorkStreamAgentSummary = Pick<AgentJson, 'id' | 'agentTypeId' | 'status' | 'metadata'>

function formatAgentSummary(agentId: string, agent?: WorkStreamAgentSummary | null): string {
  const id = agent?.id ?? agentId
  const type = agent?.agentTypeId ?? 'unknown'
  const details = [type]
  const name = typeof agent?.metadata?.name === 'string' ? agent.metadata.name : undefined
  if (name) details.push(name)
  if (agent?.status) details.push(agent.status)

  return `${id.slice(0, 8)} (${details.join(', ')})`
}

async function getWorkStreamAgentSummaries(
  agentIds: string[] | null | undefined
): Promise<Map<string, WorkStreamAgentSummary | null>> {
  const summaries = new Map<string, WorkStreamAgentSummary | null>()
  if (!agentIds || agentIds.length === 0) return summaries

  await Promise.all(
    agentIds.map(async (agentId) => {
      try {
        const agent = await apiGet<WorkStreamAgentSummary>(`/api/agents/${agentId}`)
        summaries.set(agentId, agent)
      } catch {
        // Agents may have been deleted since being bound to the work stream.
        // Keep the work stream readable and mark missing details as unknown.
        summaries.set(agentId, null)
      }
    })
  )

  return summaries
}

export function getWorkStreamAgentTypes(
  agentIds: string[] | null | undefined,
  summaries: Map<string, WorkStreamAgentSummary | null> = new Map()
): Record<string, string> {
  const agentTypes: Record<string, string> = {}
  for (const agentId of agentIds ?? []) {
    agentTypes[agentId] = summaries.get(agentId)?.agentTypeId ?? 'unknown'
  }
  return agentTypes
}

export function formatWorkStreamAgents(
  agentIds: string[] | null | undefined,
  summaries: Map<string, WorkStreamAgentSummary | null> = new Map()
): string {
  if (!agentIds || agentIds.length === 0) return '(any)'
  return agentIds.map((agentId) => formatAgentSummary(agentId, summaries.get(agentId))).join(', ')
}

export function registerWorkstreamCommands(program: Command) {
  const ws = program.command('workstream').alias('ws').description('Manage work streams')

  // tau workstream list [--squad <id>] [--task <id>] [--status <status>]
  ws.command('list')
    .description('List work streams')
    .option('-q, --squad <squadId>', 'Filter by squad ID')
    .option('-t, --task <taskId>', 'Filter by task ID')
    .option('-s, --status <status>', 'Filter by status')
    .action(async (options) => {
      try {
        const params = new URLSearchParams()
        if (options.squad) params.set('squadId', options.squad)
        if (options.task) params.set('taskId', options.task)
        if (options.status) params.set('status', options.status)
        const query = params.toString()

        const streams = await apiGet<WorkStream[]>(`/api/workstreams${query ? `?${query}` : ''}`)

        if (isJsonMode()) {
          output(streams)
        } else {
          if (streams.length === 0) {
            console.log('No work streams found')
            return
          }
          outputTable(
            streams.map((ws) => ({
              ID: ws.id.slice(0, 8),
              Title: ws.title.slice(0, 30) + (ws.title.length > 30 ? '...' : ''),
              Status: colorStatus(ws.status),
              Squad: ws.squadId.slice(0, 8),
              Deps: ws.dependsOn.length || '-',
            })),
            ['ID', 'Title', 'Status', 'Squad', 'Deps']
          )
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream create <title> --squad <squadId> [options]
  ws.command('create <title>')
    .alias('new')
    .description('Create a new work stream')
    .requiredOption('-q, --squad <squadId>', 'Squad ID')
    .option('-t, --task <taskId>', 'Associated task ID')
    .option('-d, --description <desc>', 'Description')
    .option('--assign-id <agentId>', 'Assign to agent by ID')
    .option('--assign-index <n>', 'Assign to agent by 1-based position in agentIds list')
    .option('--agents <types>', 'Agent types to spawn (comma-separated, e.g. architect,engineer,reviewer)')
    .option('--agent-ids <ids>', 'Existing agent IDs to bind (comma-separated)')
    .option('--depends-on <wsId>', 'Dependency work stream ID (can repeat)', collect, [])
    .option('-m, --message <msg>', 'Handoff message (included in assignment notifications)')
    .action(async (title, options) => {
      try {
        let agentIds: string[] = []
        const spawnedAgentIds: string[] = [] // Track spawned agents for rollback

        if (options.agents) {
          const types = options.agents.split(',').map((t: string) => t.trim())
          try {
            for (const agentType of types) {
              const agent = await apiPost<{ id: string }>(`/api/squads/${options.squad}/spawn`, {
                agentTypeId: agentType,
              })
              spawnedAgentIds.push(agent.id)
              agentIds.push(agent.id)
              console.log(`Spawned ${agentType} agent: ${agent.id.slice(0, 8)}`)
            }
          } catch (spawnError) {
            // Rollback: unspawn all agents we created before this failure
            if (spawnedAgentIds.length > 0) {
              console.error(`Spawn failed, rolling back ${spawnedAgentIds.length} spawned agent(s)...`)
              for (const id of spawnedAgentIds) {
                try {
                  await apiDelete(`/api/agents/${id}`)
                  console.log(`  Rolled back agent ${id.slice(0, 8)}`)
                } catch {
                  // Ignore cleanup errors
                }
              }
            }
            throw spawnError
          }
        }

        if (options.agentIds) {
          const ids = options.agentIds.split(',').map((id: string) => id.trim())
          agentIds = [...agentIds, ...ids]
        }

        // Resolve assignee from --assign-id or --assign-index
        let assigneeAgentId: string | undefined

        const assignId = options.assignId
        const assignIndex = options.assignIndex

        if (assignId && assignIndex) {
          console.error('Error: Cannot use both --assign-id and --assign-index')
          process.exit(1)
        }

        if (assignId) {
          assigneeAgentId = assignId
        } else if (assignIndex) {
          const idx = parseInt(assignIndex, 10)
          if (isNaN(idx) || idx < 1) {
            console.error('Error: --assign-index must be a positive integer (1-based)')
            process.exit(1)
          }
          if (agentIds.length === 0) {
            console.error('Error: --assign-index requires --agents or --agent-ids to be specified')
            process.exit(1)
          }
          if (idx > agentIds.length) {
            console.error(`Error: --assign-index ${idx} is out of range (${agentIds.length} agent(s) bound)`)
            process.exit(1)
          }
          assigneeAgentId = agentIds[idx - 1] // 1-based to 0-based
        }

        const ws = await apiPost<WorkStream>('/api/workstreams', {
          squadId: options.squad,
          taskId: options.task,
          title,
          description: options.description,
          assigneeAgentId,
          agentIds: agentIds.length > 0 ? agentIds : undefined,
          handoffMessage: options.message,
          dependsOn: options.dependsOn,
        })

        output(ws, `Created work stream ${ws.id.slice(0, 8)}: ${ws.title}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream get <id>
  ws.command('get <id>')
    .alias('info')
    .description('Get work stream details')
    .option('--metrics', 'Include usage metrics (tokens, cost, duration)')
    .action(async (id, options) => {
      try {
        const params = options.metrics ? '?metrics=true' : ''
        const ws = await apiGet<WorkStream>(`/api/workstreams/${id}${params}`)
        const agentSummaries = await getWorkStreamAgentSummaries(ws.agentIds)

        if (isJsonMode()) {
          output({ ...ws, agentTypes: getWorkStreamAgentTypes(ws.agentIds, agentSummaries) })
        } else {
          console.log(`ID:          ${ws.id}`)
          console.log(`Title:       ${ws.title}`)
          console.log(`Status:      ${colorStatus(ws.status)}`)
          console.log(`Squad:       ${ws.squadId}`)
          console.log(`Task:        ${ws.taskId || '(none)'}`)
          console.log(`Assignee:    ${ws.assigneeAgentId || '(none)'}`)
          console.log(`Agents:      ${formatWorkStreamAgents(ws.agentIds, agentSummaries)}`)
          console.log(
            `Depends On:  ${ws.dependsOn.length > 0 ? ws.dependsOn.map((d) => d.slice(0, 8)).join(', ') : '(none)'}`
          )
          if (ws.description) {
            console.log(`Description: ${ws.description}`)
          }
          if (ws.blockedPrompt) {
            console.log(`\n\x1b[31mBlocked:\x1b[0m`)
            console.log(`  Type:    ${ws.blockedPrompt.type}`)
            console.log(`  Message: ${ws.blockedPrompt.message}`)
            if (ws.blockedPrompt.options) {
              console.log(`  Options: ${ws.blockedPrompt.options.join(', ')}`)
            }
          }
          if (ws.files && ws.files.length > 0) {
            console.log(`Files:       ${ws.files.join(', ')}`)
          }
          if (ws.handoffMessage) {
            console.log(`\n\x1b[36mHandoff:\x1b[0m ${ws.handoffMessage}`)
          }
          if (ws.reviewPrompt) {
            console.log(`\n\x1b[33mReview:\x1b[0m`)
            console.log(`  Type:    ${ws.reviewPrompt.type}`)
            console.log(`  Message: ${ws.reviewPrompt.message}`)
            if (ws.reviewPrompt.files) {
              console.log(`  Files:   ${ws.reviewPrompt.files.join(', ')}`)
            }
          }
          if (ws.response) {
            const respStr = Array.isArray(ws.response) ? ws.response.join(', ') : ws.response
            console.log(`\nResponse:  ${respStr}`)
          }
          if (ws.metadata && Object.keys(ws.metadata).length > 0) {
            console.log(`\n\x1b[35mMetadata:\x1b[0m`)
            for (const [key, value] of Object.entries(ws.metadata)) {
              const valueStr = typeof value === 'object' ? JSON.stringify(value) : String(value)
              console.log(`  ${key}: ${valueStr}`)
            }
          }
          if (ws.metrics) {
            const m = ws.metrics
            const costStr = m.cost < 0.01 ? `$${m.cost.toFixed(4)}` : `$${m.cost.toFixed(2)}`
            console.log(`\n\x1b[36mMetrics:\x1b[0m`)
            console.log(`  Cost:       ${costStr}`)
            console.log(
              `  Tokens:     ${formatTokens(m.tokens.total)} (in: ${formatTokens(m.tokens.input)}, out: ${formatTokens(m.tokens.output)})`
            )
            console.log(`  Executions: ${m.executions.completed}/${m.executions.total} completed`)
            if (m.duration.totalMs > 0) {
              console.log(`  Duration:   ${formatDuration(m.duration.totalMs)}`)
            }
          }
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream update <id> [options]
  ws.command('update <id>')
    .alias('edit')
    .description('Update a work stream')
    .option('-s, --status <status>', 'New status')
    .option('--title <title>', 'New title')
    .option('--description <desc>', 'New description')
    .option('--assign <agentId>', 'Assign to agent')
    .option('--unassign', 'Remove assignee')
    .option('--agent-ids <ids>', 'Agent IDs to bind (comma-separated)')
    .option('--clear-agents', 'Remove agent restrictions')
    .option('-m, --message <msg>', 'Handoff message (included in assignment notifications)')
    .option('-f, --file <path>', 'Attach file path (can repeat)', collect, [])
    .action(async (id, options) => {
      try {
        const updates: Record<string, unknown> = {}
        if (options.status) updates.status = options.status
        if (options.title) updates.title = options.title
        if (options.description) updates.description = options.description
        if (options.assign) updates.assigneeAgentId = options.assign
        if (options.unassign) updates.assigneeAgentId = null
        if (options.agentIds) updates.agentIds = options.agentIds.split(',').map((id: string) => id.trim())
        if (options.clearAgents) updates.agentIds = null
        if (options.message) updates.handoffMessage = options.message
        if (options.file && options.file.length > 0) updates.files = options.file

        const ws = await apiPatch<WorkStream>(`/api/workstreams/${id}`, updates)
        output(ws, `Updated work stream ${ws.id.slice(0, 8)}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream block <id> --message <msg> [--type <type>] [--option <opt>...] [--file <path>...]
  ws.command('block <id>')
    .description('Mark work stream as blocked with a prompt')
    .requiredOption('-m, --message <msg>', 'Prompt message')
    .option('-t, --type <type>', 'Prompt type (text, select, multi_select)', 'text')
    .option('-o, --option <opt>', 'Option for select/multi_select (can repeat)', collect, [])
    .option('-f, --file <path>', 'File to include for context (can repeat)', collect, [])
    .action(async (id, options) => {
      try {
        const prompt: Record<string, unknown> = {
          type: options.type,
          message: options.message,
        }
        if (options.option.length > 0) {
          prompt.options = options.option
        }
        if (options.file.length > 0) {
          prompt.files = options.file
        }

        const ws = await apiPatch<WorkStream>(`/api/workstreams/${id}`, {
          status: 'blocked',
          blockedPrompt: prompt,
        })

        output(ws, `Work stream ${ws.id.slice(0, 8)} blocked: ${options.message}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream review <id> --message <msg> [--file <path>...]
  ws.command('review <id>')
    .description('Mark work stream for review')
    .requiredOption('-m, --message <msg>', 'Review message')
    .option('-f, --file <path>', 'Artifact file to review (can repeat)', collect, [])
    .action(async (id, options) => {
      try {
        const prompt: Record<string, unknown> = {
          type: 'select',
          message: options.message,
          options: ['Approve', 'Request changes'],
        }
        if (options.file.length > 0) {
          prompt.files = options.file
        }

        const ws = await apiPatch<WorkStream>(`/api/workstreams/${id}`, {
          status: 'review',
          reviewPrompt: prompt,
        })

        output(ws, `Work stream ${ws.id.slice(0, 8)} ready for review`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream respond <id> <response>
  ws.command('respond <id> <response>')
    .description('Respond to a blocked or review work stream')
    .action(async (id, response) => {
      try {
        // Check if response looks like a multi-select (comma-separated)
        const parsedResponse = response.includes(',') ? response.split(',').map((s: string) => s.trim()) : response

        const ws = await apiPost<WorkStream>(`/api/workstreams/${id}/respond`, {
          response: parsedResponse,
        })

        output(ws, `Responded to work stream ${ws.id.slice(0, 8)}, now: ${colorStatus(ws.status)}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream approve <id>
  ws.command('approve <id>')
    .description('Approve a work stream in review')
    .action(async (id) => {
      try {
        const ws = await apiPost<WorkStream>(`/api/workstreams/${id}/respond`, {
          response: 'Approve',
        })

        output(ws, `Approved work stream ${ws.id.slice(0, 8)}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream reject <id> [--reason <reason>]
  ws.command('reject <id>')
    .description('Reject a work stream in review')
    .option('-r, --reason <reason>', 'Rejection reason')
    .action(async (id, options) => {
      try {
        const ws = await apiPost<WorkStream>(`/api/workstreams/${id}/respond`, {
          response: options.reason || 'Request changes',
        })

        output(ws, `Rejected work stream ${ws.id.slice(0, 8)}, back to in_progress`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream handoff <id> [--to <agentId>] --message <msg> [options]
  // Direct handoff to another agent, or back to manager for review
  ws.command('handoff <id>')
    .description('Hand off work stream to another agent or back to manager')
    .option('--to <agentId>', 'Hand off directly to specific agent (skips manager)')
    .requiredOption('-m, --message <msg>', "Handoff message explaining what was done/what's next")
    .option('-f, --file <path>', 'File to include for context (can repeat)', collect, [])
    .action(async (id, options) => {
      try {
        const updates: Record<string, unknown> = {
          status: options.to ? 'in_progress' : 'review',
          assigneeAgentId: options.to || null,
          handoffMessage: options.message,
          ...(options.file.length > 0 ? { files: options.file } : {}),
          ...(!options.to
            ? { reviewPrompt: { type: 'select', message: options.message, options: ['Approve', 'Request changes'] } }
            : {}),
        }

        const ws = await apiPatch<WorkStream>(`/api/workstreams/${id}`, updates)

        if (options.to) {
          output(ws, `Work stream ${ws.id.slice(0, 8)} handed off to ${options.to}`)
        } else {
          output(ws, `Work stream ${ws.id.slice(0, 8)} ready for review`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream done <id>
  ws.command('done <id>')
    .description('Mark work stream as done')
    .action(async (id) => {
      try {
        const ws = await apiPatch<WorkStream>(`/api/workstreams/${id}`, {
          status: 'done',
        })

        output(ws, `Work stream ${ws.id.slice(0, 8)} marked done`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream find-by-meta --match <path>=<value> [--match ...] [--status <status>] [--id-only] [--squad-id-only]
  ws.command('find-by-meta')
    .description('Find work streams by metadata fields')
    .option('-m, --match <pathValue>', 'Match criterion in path=value format (repeatable)', collect, [])
    .option('-s, --status <status>', 'Filter by status')
    .option('--id-only', 'Output only the work stream ID(s)')
    .option('--squad-id-only', 'Output only the squad ID(s)')
    .action(async (options) => {
      try {
        if (!options.match || options.match.length === 0) {
          throw new Error('At least one --match option is required')
        }

        const params = new URLSearchParams()
        if (options.status) params.set('status', options.status)

        for (const matchStr of options.match) {
          const eqIndex = matchStr.indexOf('=')
          if (eqIndex === -1) {
            throw new Error(`Invalid match format: "${matchStr}". Expected "path=value"`)
          }
          const path = matchStr.slice(0, eqIndex)
          const value = matchStr.slice(eqIndex + 1)
          if (!path) {
            throw new Error(`Invalid match format: "${matchStr}". Path cannot be empty`)
          }
          params.append('match', `${path}:${value}`)
        }

        const streams = await apiGet<WorkStream[]>(`/api/workstreams/by-metadata?${params}`)
        if (streams.length === 0) {
          if (!isJsonMode()) console.log('No matching work streams found')
          return
        }

        if (options.idOnly) {
          for (const ws of streams) console.log(ws.id)
        } else if (options.squadIdOnly) {
          const uniqueSquadIds = [...new Set(streams.map((ws) => ws.squadId))]
          for (const sid of uniqueSquadIds) console.log(sid)
        } else {
          outputTable(streams, ['id', 'squadId', 'title', 'status', 'assigneeAgentId'])
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream set-meta <id> <key> <value>
  ws.command('set-meta <id> <key> <value>')
    .description('Set a metadata field on a work stream (supports dot notation for nested keys)')
    .action(async (id, key, value) => {
      try {
        // Get current metadata
        const ws = await apiGet<WorkStream>(`/api/workstreams/${id}`)

        // Build nested object from dot notation
        const meta = { ...(ws.metadata || {}) } as Record<string, unknown>
        const parts = key.split('.')
        let current: Record<string, unknown> = meta
        for (let i = 0; i < parts.length - 1; i++) {
          if (!current[parts[i]] || typeof current[parts[i]] !== 'object') {
            current[parts[i]] = {}
          }
          current = current[parts[i]] as Record<string, unknown>
        }
        // Try to parse as number if it looks like one
        const parsed = /^\d+$/.test(value) ? parseInt(value, 10) : value
        current[parts[parts.length - 1]] = parsed

        const updated = await apiPatch<WorkStream>(`/api/workstreams/${ws.id}`, { metadata: meta })
        output(updated, `Set ${key}=${value} on work stream ${ws.id.slice(0, 8)}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream add-agent <workstreamId> <types...>
  ws.command('add-agent <workstreamId> <types...>')
    .description('Spawn and bind agents to a work stream')
    .action(async (workstreamId: string, types: string[]) => {
      try {
        const ws = await apiGet<WorkStream>(`/api/workstreams/${workstreamId}`)

        for (const agentType of types) {
          const agent = await apiPost<{ id: string }>(`/api/squads/${ws.squadId}/spawn`, {
            agentTypeId: agentType,
          })

          await apiPost(`/api/workstreams/${ws.id}/agents/${agent.id}`)
          console.log(`Added ${agentType} agent: ${agent.id.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream remove-agent <workstreamId> <agentId>
  ws.command('remove-agent <workstreamId> <agentId>')
    .description('Remove an agent from a work stream')
    .action(async (workstreamId: string, agentId: string) => {
      try {
        await apiDelete(`/api/workstreams/${workstreamId}/agents/${agentId}`)
        console.log(`Removed agent ${agentId.slice(0, 8)} from work stream`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau workstream delete <id>
  ws.command('delete <id>')
    .alias('rm')
    .description('Delete a work stream')
    .action(async (id) => {
      try {
        await apiDelete(`/api/workstreams/${id}`)
        console.log(`Deleted work stream ${id}`)
      } catch (error) {
        outputError(error as Error)
      }
    })
}
