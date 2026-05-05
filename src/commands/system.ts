import { Command } from 'commander'
import { apiPost } from '../client'
import { output, outputError } from '../output'

export function registerSystemCommands(program: Command) {
  const system = program.command('system').description('System management')

  // tau system restart
  system
    .command('restart')
    .description('Restart the server process (K8s will auto-restart the pod)')
    .action(async () => {
      try {
        const result = await apiPost<{ restarting: boolean }>('/api/system/restart')
        output(result, 'Restart initiated')
      } catch (error) {
        outputError(error as Error)
      }
    })
}
