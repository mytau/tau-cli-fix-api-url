import { Command } from 'commander'
import { apiGet, apiPost } from '../client'
import { output, outputError, isJsonMode } from '../output'
import { WORKSPACE_VOICE_RECIPIENT_ID, type InboxMessage } from '@tau/shared'

function formatSender(m: InboxMessage): string {
  const senderMetadata = m.metadata?.sender as Record<string, string> | undefined
  const isWorkspaceVoiceSender = m.senderType === 'voice_assistant' && m.senderId === WORKSPACE_VOICE_RECIPIENT_ID
  const name =
    m.senderAgent?.metadata?.name || senderMetadata?.name || (isWorkspaceVoiceSender ? 'Voice Workspace Agent' : '')
  const agentTypeName =
    senderMetadata?.agentTypeName ||
    senderMetadata?.agentTypeId ||
    (m.senderType === 'voice_assistant' ? 'voice_assistant' : '')
  const senderId = m.senderId ? `[${isWorkspaceVoiceSender ? m.senderId : m.senderId.slice(0, 8)}]` : ''
  return [name, agentTypeName ? `(${agentTypeName})` : '', senderId].filter(Boolean).join(' ') || m.senderType
}

export function registerInboxCommands(program: Command): void {
  const inbox = program.command('inbox').description('Unified inbox for agents, humans, and voice assistants')

  // tau inbox send <recipientId> <content> -s <subject> --from <agentId>
  inbox
    .command('send <recipientId> <content>')
    .description('Send a message (use "user" for human recipient). Requires --from for non-system messages.')
    .option('-s, --subject <subject>', 'Message subject')
    .option('--from <agentId>', 'Sender agent ID (required unless --sender-type system)')
    .option('--sender-type <type>', 'Sender type (system, agent, human, voice_assistant)', 'agent')
    .option(
      '--recipient-type <type>',
      'Recipient type (agent, human, voice_assistant). Defaults to human for recipient ID "user", otherwise agent.'
    )
    .option('--steer', 'Interrupt the recipient immediately')
    .option('--follow-up', 'Wait for the recipient to finish their current task (default)')
    .option('--url <url>', 'URL to attach to message (used for push notification links)')
    .action(async (recipientId, content, options) => {
      try {
        // Require --from for non-system messages
        const senderType = options.from ? 'agent' : options.senderType
        if (senderType !== 'system' && !options.from) {
          console.error('Error: --from <agentId> is required for non-system messages')
          console.error('Use --sender-type system if sending a system message')
          process.exit(1)
        }

        const deliveryMode = options.steer ? 'steer' : options.followUp ? 'follow-up' : 'follow-up'
        const recipientType = options.recipientType ?? (recipientId === 'user' ? 'human' : 'agent')

        const metadata = options.url ? { url: options.url } : undefined

        const message = await apiPost<InboxMessage>('/api/inbox', {
          recipientType,
          recipientId,
          senderType,
          senderId: options.from,
          subject: options.subject,
          content,
          metadata,
          deliveryMode,
        })
        output(message, `Message sent to ${recipientId} (${message.id.slice(0, 8)})`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau inbox send-system <recipientId> <content> -s <subject>
  inbox
    .command('send-system <recipientId> <content>')
    .description('Send a system message (shorthand for: send --sender-type system)')
    .option('-s, --subject <subject>', 'Message subject')
    .option('--url <url>', 'URL to attach to message (used for push notification links)')
    .action(async (recipientId, content, options) => {
      try {
        const recipientType = recipientId === 'user' ? 'human' : 'agent'

        const metadata = options.url ? { url: options.url } : undefined

        const message = await apiPost<InboxMessage>('/api/inbox', {
          recipientType,
          recipientId,
          senderType: 'system',
          subject: options.subject,
          content,
          metadata,
        })
        output(message, `System message sent to ${recipientId} (${message.id.slice(0, 8)})`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau inbox list [agent|human|voice_assistant] [id] --include-read --limit N
  inbox
    .command('list [type] [id]')
    .alias('ls')
    .description(
      'List inbox messages (type: agent|human|voice_assistant, id: agentId, "user", or voice assistant ID). Shows unread only by default.'
    )
    .option('-a, --all', 'Include read messages (default: unread only)')
    .option('--limit <n>', 'Limit number of messages')
    .action(async (type, id, options) => {
      try {
        // Default to human inbox
        const recipientType = type || 'human'
        const recipientId = id || 'user'

        const params = new URLSearchParams()
        // API defaults to unread-only; pass all=true to include read messages
        if (options.all) params.set('all', 'true')
        if (options.limit) params.set('limit', options.limit)
        const query = params.toString() ? `?${params}` : ''

        // Unified route: GET /api/inbox/:type/:id
        const url = `/api/inbox/${recipientType}/${recipientId}${query}`

        const messages = await apiGet<InboxMessage[]>(url)

        if (isJsonMode()) {
          output(messages)
        } else {
          if (messages.length === 0) {
            console.log('No messages')
            return
          }
          for (const m of messages) {
            const read = m.readAt ? '✓' : '•'
            const time = new Date(m.createdAt).toLocaleString()
            console.log(`${read} [${m.id.slice(0, 8)}] ${time}`)
            console.log(`  From: ${formatSender(m)}`)
            if (m.subject) console.log(`  Subject: ${m.subject}`)
            console.log(`  ${m.content.slice(0, 200)}${m.content.length > 200 ? '...' : ''}`)
            console.log()
          }
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau inbox count [agent|human] [id]
  inbox
    .command('count [type] [id]')
    .description('Get unread message count')
    .action(async (type, id) => {
      try {
        const recipientType = type || 'human'
        const recipientId = id || 'user'

        // Unified route: GET /api/inbox/:type/:id/count
        const url = `/api/inbox/${recipientType}/${recipientId}/count`

        const result = await apiGet<{ count: number }>(url)
        if (isJsonMode()) {
          output(result)
        } else {
          console.log(`${result.count} unread message(s)`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau inbox read <messageIds...>
  inbox
    .command('read <messageIds...>')
    .description('Mark one or more messages as read')
    .action(async (messageIds: string[]) => {
      try {
        const results: string[] = []
        const errors: string[] = []
        for (const messageId of messageIds) {
          try {
            await apiPost(`/api/inbox/${messageId}/read`, {})
            results.push(messageId)
          } catch (e) {
            errors.push(`${messageId.slice(0, 8)}: ${(e as Error).message}`)
          }
        }
        if (results.length > 0) {
          const ids = results.map((id) => id.slice(0, 8)).join(', ')
          output({ messageIds: results }, `Marked ${results.length} message(s) as read: ${ids}`)
        }
        if (errors.length > 0) {
          for (const err of errors) console.error(`Error: ${err}`)
          if (results.length === 0) process.exit(1)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau inbox read-all [agent|human] [id]
  inbox
    .command('read-all [type] [id]')
    .description('Mark all messages as read')
    .action(async (type, id) => {
      try {
        const recipientType = type || 'human'
        const recipientId = id || 'user'

        // Unified route: POST /api/inbox/:type/:id/read-all
        const url = `/api/inbox/${recipientType}/${recipientId}/read-all`

        await apiPost(url, {})
        output({}, 'Marked all messages as read')
      } catch (error) {
        outputError(error as Error)
      }
    })
}
