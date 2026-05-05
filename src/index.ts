import { loadEnv } from './env'
loadEnv()

import { Command } from 'commander'
import { setOutputOptions } from './output'
import { registerChatCommands } from './commands/chat'

import { registerAgentTypeCommands } from './commands/agent-type'
import { registerWorkerCommands } from './commands/worker'

import { registerAgentCommands } from './commands/agent'
import { registerImageCommands } from './commands/image'
import { registerActionCommands } from './commands/action'
import { registerWebhookCommands } from './commands/webhook'
import { registerSquadCommands } from './commands/squad'
import { registerSquadTypeCommands } from './commands/squad-type'
import { registerWorkstreamCommands } from './commands/workstream'
import { registerScheduleCommands } from './commands/schedule'
import { registerInboxCommands } from './commands/inbox'
import { registerMemoryCommands } from './commands/memory'
import { registerDiscordCommands } from './commands/discord'
import { registerSecretCommands } from './commands/secret'
import { registerSquadEnvCommands } from './commands/squad-env'
import { registerChannelInstanceCommands } from './commands/channel-instance'
import { registerNotificationConfigCommands } from './commands/notification-config'
import { registerProviderAuthCommands } from './commands/provider-auth'
import { registerSystemCommands } from './commands/system'

const program = new Command()

program
  .name('tau')
  .description('Tau CLI - AI-powered task management')
  .version('0.1.0')
  .option('--json', 'Output in JSON format')
  .option('--quiet', 'Minimal output')
  .hook('preAction', (thisCommand) => {
    const opts = thisCommand.opts()
    setOutputOptions({ json: opts.json, quiet: opts.quiet })
  })

// Register chat commands
registerChatCommands(program)

// Register agent-type commands
registerAgentTypeCommands(program)

// Register worker commands
registerWorkerCommands(program)

// Register agent commands
registerAgentCommands(program)

// Register image commands
registerImageCommands(program)

// Register action commands
registerActionCommands(program)

// Register webhook commands
registerWebhookCommands(program)

// Register inbox commands
registerInboxCommands(program)

// Register squad commands
registerSquadCommands(program)

// Register squad-type commands
registerSquadTypeCommands(program)

// Register workstream commands
registerWorkstreamCommands(program)

// Register squad schedule commands
registerScheduleCommands(program)

// Register memory commands
registerMemoryCommands(program)

// Register discord commands
registerDiscordCommands(program)

// Register secret commands
registerSecretCommands(program)

// Register squad env commands
registerSquadEnvCommands(program)

// Register channel instance commands
registerChannelInstanceCommands(program)

// Register notification config commands
registerNotificationConfigCommands(program)

// Register provider auth commands
registerProviderAuthCommands(program)

// Register system commands
registerSystemCommands(program)

program.parse()
