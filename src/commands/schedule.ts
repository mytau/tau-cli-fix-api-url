import { Command } from 'commander'
import { apiGet, apiPost, apiPatch, apiDelete } from '../client'
import { output, outputTable, outputError, isJsonMode } from '../output'

interface Schedule {
  id: string
  scopeType: 'squad' | 'agent'
  scopeId: string
  name: string
  enabled: boolean
  schedule: { interval?: string; cron?: string; runAt?: string }
  action: { type: string; [key: string]: unknown }
  triggerCount: number
  lastTriggeredAt: string | null
  lastWebhookTriggerAt: string | null
  nextTriggerAt: string | null
  webhookEnabled: boolean
  createdAt: string
}

interface WebhookEnableResult {
  webhookEnabled: boolean
  token: string
  webhookUrl: string
}

export function registerScheduleCommands(program: Command) {
  const sched = program.command('schedule').description('Manage schedules')

  // tau schedule list
  sched
    .command('list')
    .description('List schedules')
    .option('--squad <id>', 'Filter by squad')
    .option('--agent <id>', 'Filter by agent')
    .option('--enabled', 'Only enabled')
    .option('--disabled', 'Only disabled')
    .action(async (options) => {
      try {
        const params = new URLSearchParams()
        if (options.squad) {
          params.set('scopeType', 'squad')
          params.set('scopeId', options.squad)
        }
        if (options.agent) {
          params.set('scopeType', 'agent')
          params.set('scopeId', options.agent)
        }
        if (options.enabled) params.set('enabled', 'true')
        if (options.disabled) params.set('enabled', 'false')

        const query = params.toString()
        const schedules = await apiGet<Schedule[]>(`/api/schedules${query ? `?${query}` : ''}`)

        if (isJsonMode()) {
          output(schedules)
        } else {
          if (schedules.length === 0) {
            console.log('No schedules found')
            return
          }
          outputTable(
            schedules.map((s) => ({
              ID: s.id.slice(0, 8),
              Name: s.name.slice(0, 25) + (s.name.length > 25 ? '...' : ''),
              Scope: `${s.scopeType}:${s.scopeId.slice(0, 8)}`,
              Action: s.action.type,
              Enabled: s.enabled ? '✓' : '✗',
              Triggers: s.triggerCount,
            })),
            ['ID', 'Name', 'Scope', 'Action', 'Enabled', 'Triggers']
          )
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule create
  sched
    .command('create')
    .description('Create a schedule')
    .option('--squad <id>', 'Squad scope')
    .option('--agent <id>', 'Agent scope')
    .requiredOption('--name <name>', 'Schedule name')
    .option('--interval <interval>', 'Interval (e.g., 15m, 1h)')
    .option('--cron <expr>', 'Cron expression')
    .option('--run-at <datetime>', 'One-shot datetime (ISO)')
    .option('--webhook-only', 'Create webhook-only schedule (no time trigger)')
    .option('--disabled', 'Create as disabled')
    .requiredOption('--action <type>', 'Action type: inbox_message, spawn_agent, create_work_stream')
    // inbox_message options
    .option('--target-agent <id>', 'Target agent ID')
    .option('--target-manager', 'Target squad manager')
    .option('--subject <subject>', 'Message subject')
    .option('--content <content>', 'Message content')
    // spawn_agent options
    .option('--agent-type <type>', 'Agent type to spawn')
    .option('--prompt <prompt>', 'Prompt for spawned agent')
    // create_work_stream options
    .option('--title <title>', 'Work stream title')
    .option('--description <desc>', 'Work stream description')
    .option('--agent-types <types>', 'Agent types to spawn (comma-separated)')
    .option('--assign-index <n>', 'Assign to spawned agent by 0-based index')
    .option('--agent-ids <ids>', 'Existing agent IDs (comma-separated)')
    .option('--assign-id <id>', 'Assign to agent by ID')
    .option('--handoff-message <msg>', 'Handoff message')
    .action(async (options) => {
      try {
        // Validate scope
        if (!options.squad && !options.agent) {
          console.error('Error: Must specify --squad or --agent')
          process.exit(1)
        }
        if (options.squad && options.agent) {
          console.error('Error: Cannot specify both --squad and --agent')
          process.exit(1)
        }

        const scopeType = options.squad ? 'squad' : 'agent'
        const scopeId = options.squad || options.agent

        // Build schedule config
        const schedule: Record<string, string> = {}
        if (options.interval) schedule.interval = options.interval
        if (options.cron) schedule.cron = options.cron
        if (options.runAt) schedule.runAt = options.runAt

        if (Object.keys(schedule).length === 0 && !options.webhookOnly) {
          console.error('Error: Must specify --interval, --cron, --run-at, or --webhook-only')
          process.exit(1)
        }

        // Build action
        let action: Record<string, unknown>
        switch (options.action) {
          case 'inbox_message':
            if (!options.targetAgent && !options.targetManager) {
              console.error('Error: inbox_message requires --target-agent or --target-manager')
              process.exit(1)
            }
            if (!options.content) {
              console.error('Error: inbox_message requires --content')
              process.exit(1)
            }
            action = {
              type: 'inbox_message',
              target: options.targetManager
                ? { type: 'squad_manager' }
                : { type: 'agent', agentId: options.targetAgent },
              subject: options.subject,
              content: options.content,
            }
            break

          case 'spawn_agent':
            if (!options.agentType || !options.prompt) {
              console.error('Error: spawn_agent requires --agent-type and --prompt')
              process.exit(1)
            }
            action = {
              type: 'spawn_agent',
              agentTypeId: options.agentType,
              prompt: options.prompt,
              ...(options.title && {
                workStream: {
                  title: options.title,
                  ...(options.description && { description: options.description }),
                },
              }),
            }
            break

          case 'create_work_stream':
            if (!options.title) {
              console.error('Error: create_work_stream requires --title')
              process.exit(1)
            }
            action = {
              type: 'create_work_stream',
              title: options.title,
              description: options.description,
              agentTypes: options.agentTypes?.split(',').map((s: string) => s.trim()),
              assigneeAgentIndex: options.assignIndex !== undefined ? parseInt(options.assignIndex, 10) : undefined,
              agentIds: options.agentIds?.split(',').map((s: string) => s.trim()),
              assigneeAgentId: options.assignId,
              handoffMessage: options.handoffMessage,
            }
            break

          default:
            console.error(`Error: Unknown action type: ${options.action}`)
            process.exit(1)
        }

        const created = await apiPost<Schedule>('/api/schedules', {
          scopeType,
          scopeId,
          name: options.name,
          enabled: !options.disabled,
          schedule,
          action,
          webhookOnly: options.webhookOnly || undefined,
        })

        // For webhook-only schedules, enable webhook and show token
        if (options.webhookOnly) {
          const result = await apiPost<WebhookEnableResult>(`/api/schedules/${created.id}/webhook/enable`, {})
          if (isJsonMode()) {
            output({ ...created, webhookToken: result.token, webhookUrl: result.webhookUrl })
          } else {
            console.log(`Created webhook-only schedule: ${created.id.slice(0, 8)} (${created.name})`)
            console.log(`Token: ${result.token}`)
            console.log(`URL: ${result.webhookUrl}`)
            console.log('')
            console.log('⚠️  Save this token - it will not be shown again!')
          }
        } else {
          if (isJsonMode()) {
            output(created)
          } else {
            console.log(`Created schedule: ${created.id.slice(0, 8)} (${created.name})`)
          }
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule update <id>
  sched
    .command('update <id>')
    .description('Update a schedule')
    .option('--name <name>', 'New name')
    .option('--enable', 'Enable schedule')
    .option('--disable', 'Disable schedule')
    // Webhook options
    .option('--enable-webhook', 'Enable webhook triggering (generates token)')
    .option('--disable-webhook', 'Disable webhook triggering')
    .option('--regenerate-webhook-token', 'Regenerate webhook token')
    // Schedule timing
    .option('--interval <interval>', 'Interval (e.g., 15m, 1h)')
    .option('--cron <expr>', 'Cron expression')
    .option('--run-at <datetime>', 'One-shot datetime (ISO)')
    // Action type (replaces entire action)
    .option('--action <type>', 'Action type: inbox_message, spawn_agent, create_work_stream')
    // inbox_message options
    .option('--target-agent <id>', 'Target agent ID')
    .option('--target-manager', 'Target squad manager')
    .option('--subject <subject>', 'Message subject')
    .option('--content <content>', 'Message content')
    // spawn_agent options
    .option('--agent-type <type>', 'Agent type to spawn')
    .option('--prompt <prompt>', 'Prompt for spawned agent')
    // create_work_stream options
    .option('--title <title>', 'Work stream title')
    .option('--description <desc>', 'Work stream description')
    .option('--agent-types <types>', 'Agent types to spawn (comma-separated)')
    .option('--assign-index <n>', 'Assign to spawned agent by 0-based index')
    .option('--agent-ids <ids>', 'Existing agent IDs (comma-separated)')
    .option('--assign-id <id>', 'Assign to agent by ID')
    .option('--handoff-message <msg>', 'Handoff message')
    .action(async (id, options) => {
      try {
        const updates: Record<string, unknown> = {}
        if (options.name) updates.name = options.name
        if (options.enable) updates.enabled = true
        if (options.disable) updates.enabled = false

        // Schedule timing update
        const schedule: Record<string, string> = {}
        if (options.interval) schedule.interval = options.interval
        if (options.cron) schedule.cron = options.cron
        if (options.runAt) schedule.runAt = options.runAt
        if (Object.keys(schedule).length > 0) updates.schedule = schedule

        // Action update
        if (options.action) {
          switch (options.action) {
            case 'inbox_message':
              if (!options.targetAgent && !options.targetManager) {
                console.error('Error: inbox_message requires --target-agent or --target-manager')
                process.exit(1)
              }
              if (!options.content) {
                console.error('Error: inbox_message requires --content')
                process.exit(1)
              }
              updates.action = {
                type: 'inbox_message',
                target: options.targetManager
                  ? { type: 'squad_manager' }
                  : { type: 'agent', agentId: options.targetAgent },
                subject: options.subject,
                content: options.content,
              }
              break

            case 'spawn_agent':
              if (!options.agentType || !options.prompt) {
                console.error('Error: spawn_agent requires --agent-type and --prompt')
                process.exit(1)
              }
              updates.action = {
                type: 'spawn_agent',
                agentTypeId: options.agentType,
                prompt: options.prompt,
                ...(options.title && {
                  workStream: {
                    title: options.title,
                    ...(options.description && { description: options.description }),
                  },
                }),
              }
              break

            case 'create_work_stream':
              if (!options.title) {
                console.error('Error: create_work_stream requires --title')
                process.exit(1)
              }
              updates.action = {
                type: 'create_work_stream',
                title: options.title,
                description: options.description,
                agentTypes: options.agentTypes?.split(',').map((s: string) => s.trim()),
                assigneeAgentIndex: options.assignIndex !== undefined ? parseInt(options.assignIndex, 10) : undefined,
                agentIds: options.agentIds?.split(',').map((s: string) => s.trim()),
                assigneeAgentId: options.assignId,
                handoffMessage: options.handoffMessage,
              }
              break

            default:
              console.error(`Error: Unknown action type: ${options.action}`)
              process.exit(1)
          }
        }

        // Handle webhook options (these use separate endpoints)
        if (options.enableWebhook) {
          const result = await apiPost<WebhookEnableResult>(`/api/schedules/${id}/webhook/enable`, {})
          if (isJsonMode()) {
            output(result)
          } else {
            console.log(`Webhook enabled for schedule: ${id.slice(0, 8)}`)
            console.log(`Token: ${result.token}`)
            console.log(`URL: ${result.webhookUrl}`)
            console.log('')
            console.log('⚠️  Save this token - it will not be shown again!')
          }
          return
        }

        if (options.disableWebhook) {
          const updated = await apiPost<Schedule>(`/api/schedules/${id}/webhook/disable`, {})
          if (isJsonMode()) {
            output(updated)
          } else {
            console.log(`Webhook disabled for schedule: ${updated.id.slice(0, 8)}`)
          }
          return
        }

        if (options.regenerateWebhookToken) {
          const result = await apiPost<WebhookEnableResult>(`/api/schedules/${id}/webhook/regenerate-token`, {})
          if (isJsonMode()) {
            output(result)
          } else {
            console.log(`Webhook token regenerated for schedule: ${id.slice(0, 8)}`)
            console.log(`Token: ${result.token}`)
            console.log(`URL: ${result.webhookUrl}`)
            console.log('')
            console.log('⚠️  Save this token - it will not be shown again!')
          }
          return
        }

        if (Object.keys(updates).length === 0) {
          console.error('Error: No updates specified')
          process.exit(1)
        }

        const updated = await apiPatch<Schedule>(`/api/schedules/${id}`, updates)

        if (isJsonMode()) {
          output(updated)
        } else {
          console.log(`Updated schedule: ${updated.id.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule delete <id>
  sched
    .command('delete <id>')
    .description('Delete a schedule')
    .action(async (id) => {
      try {
        await apiDelete(`/api/schedules/${id}`)
        console.log(`Deleted schedule: ${id}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule trigger <id>
  sched
    .command('trigger <id>')
    .description('Manually trigger a schedule')
    .action(async (id) => {
      try {
        const result = await apiPost<{ triggered: boolean }>(`/api/schedules/${id}/trigger`, {})
        if (isJsonMode()) {
          output(result)
        } else {
          console.log(`Triggered schedule: ${id}`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule enable <id>
  sched
    .command('enable <id>')
    .description('Enable a schedule')
    .action(async (id) => {
      try {
        await apiPost(`/api/schedules/${id}/enable`)
        output({ id, enabled: true }, `Enabled schedule ${id}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule disable <id>
  sched
    .command('disable <id>')
    .description('Disable a schedule')
    .action(async (id) => {
      try {
        await apiPost(`/api/schedules/${id}/disable`)
        output({ id, disabled: true }, `Disabled schedule ${id}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau schedule show <id>
  sched
    .command('show <id>')
    .description('Show schedule details')
    .action(async (id) => {
      try {
        const schedule = await apiGet<Schedule>(`/api/schedules/${id}`)
        if (isJsonMode()) {
          output(schedule)
        } else {
          console.log(`ID: ${schedule.id}`)
          console.log(`Name: ${schedule.name}`)
          console.log(`Scope: ${schedule.scopeType}:${schedule.scopeId}`)
          console.log(`Enabled: ${schedule.enabled}`)
          console.log(`Schedule: ${JSON.stringify(schedule.schedule)}`)
          console.log(`Action: ${JSON.stringify(schedule.action, null, 2)}`)
          console.log(`Triggers: ${schedule.triggerCount}`)
          console.log(`Last triggered: ${schedule.lastTriggeredAt || 'never'}`)
          console.log(`Last webhook trigger: ${schedule.lastWebhookTriggerAt || 'never'}`)
          console.log(`Next trigger: ${schedule.nextTriggerAt || 'none'}`)
          console.log(`Webhook: ${schedule.webhookEnabled ? 'enabled' : 'disabled'}`)
          if (schedule.webhookEnabled) {
            console.log(`Webhook URL: /api/webhooks/trigger/${schedule.id}`)
          }
        }
      } catch (error) {
        outputError(error as Error)
      }
    })
}
