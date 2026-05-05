import { Command } from 'commander'
import { apiGet, apiPost, apiPatch, apiPut, apiDelete, apiGetRaw } from '../client'
import { output, outputTable, outputError, isJsonMode } from '../output'
import { WorkStream } from './workstream'

interface Squad {
  id: string
  name: string
  purpose: string
  status: string
  squadTypeId: string | null
  defaultAgents: string[]
  managerAgentId: string | null
  isAnonymous: boolean
  globalCollaborationEnabled: boolean
  metadata: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

interface Agent {
  id: string
  agentTypeId: string
  squadId: string | null
  workStreamId: string | null
  status: string
  metadata?: { name?: string } | null
  terminatedAt: string | null
  createdAt: string
  updatedAt: string
}

interface Task {
  id: string
  title: string
  typeId: string
  status: string
  squadId: string | null
  createdAt: string
  updatedAt: string
}

interface SquadRelationship {
  id: string
  sourceSquadId: string
  targetSquadId: string
  relationshipType: string
  metadata: Record<string, unknown>
  createdAt: string
}

interface SquadRelationships {
  reportsTo: Squad[]
  collaborates: Squad[]
  dependsOn: Squad[]
  reportedBy: Squad[]
  dependedOnBy: Squad[]
}

interface TreeNode {
  name: string
  type: 'file' | 'directory'
  size?: number
  children?: TreeNode[]
}

function printTree(node: TreeNode, indent = '') {
  const isRoot = indent === ''
  const prefix = isRoot ? '' : indent.slice(0, -2) + '├─ '
  const suffix = node.type === 'directory' ? '/' : ''
  console.log(`${prefix}${node.name}${suffix}`)

  if (node.children) {
    const lastIdx = node.children.length - 1
    node.children.forEach((child, idx) => {
      const childIndent = isRoot ? '' : indent
      const connector = idx === lastIdx ? '└─ ' : '├─ '
      const nextIndent = idx === lastIdx ? '   ' : '│  '

      if (child.type === 'directory') {
        console.log(`${childIndent}${connector}${child.name}/`)
        if (child.children && child.children.length > 0) {
          child.children.forEach((grandchild, gIdx) => {
            const gLastIdx = child.children!.length - 1
            const gConnector = gIdx === gLastIdx ? '└─ ' : '├─ '
            const gSuffix = grandchild.type === 'directory' ? '/' : ''
            console.log(`${childIndent}${nextIndent}${gConnector}${grandchild.name}${gSuffix}`)
          })
        }
      } else {
        console.log(`${childIndent}${connector}${child.name}`)
      }
    })
  }
}

function collect(value: string, previous: string[]): string[] {
  return previous.concat([value])
}

export function registerSquadCommands(program: Command) {
  const squad = program.command('squad').description('Manage squads')

  // tau squad list [--status <status>] [--include-anonymous]
  squad
    .command('list')
    .description('List all squads')
    .option('-s, --status <status>', 'Filter by status (active, paused, archived)')
    .option('-a, --include-anonymous', 'Include anonymous squads')
    .action(async (options) => {
      try {
        const params = new URLSearchParams()
        if (options.status) params.set('status', options.status)
        if (options.includeAnonymous) params.set('includeAnonymous', 'true')
        const query = params.toString()
        const squads = await apiGet<Squad[]>(`/api/squads${query ? `?${query}` : ''}`)

        if (isJsonMode()) {
          output(squads)
        } else {
          if (squads.length === 0) {
            console.log('No squads found')
            return
          }
          outputTable(
            squads.map((s) => ({
              id: s.id,
              name: s.name,
              status: s.status,
              purpose: s.purpose,
              global: s.globalCollaborationEnabled ? 'yes' : 'no',
              ...(options.includeAnonymous ? { anonymous: s.isAnonymous ? 'yes' : 'no' } : {}),
            })),
            options.includeAnonymous
              ? ['id', 'name', 'status', 'global', 'anonymous', 'purpose']
              : ['id', 'name', 'status', 'global', 'purpose']
          )
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad create <name> -p <purpose> [options]
  squad
    .command('create <name>')
    .alias('new')
    .description('Create a new squad')
    .requiredOption('-p, --purpose <purpose>', 'Squad purpose')
    .option('-t, --type <typeId>', 'Squad type ID')
    .option('-a, --default-agent <agentType>', 'Default agent type (can be repeated)', collect, [])
    .option('--context <context>', "Additional context for all squad agents' system prompts")
    .action(async (name, options) => {
      try {
        const squad = await apiPost<Squad>('/api/squads', {
          name,
          purpose: options.purpose,
          squadTypeId: options.type,
          defaultAgents: options.defaultAgent,
          context: options.context,
        })

        output(squad, `Created squad ${squad.id.slice(0, 8)}: ${squad.name}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad get <id>
  squad
    .command('get <id>')
    .alias('info')
    .description('Get squad details')
    .action(async (id) => {
      try {
        const squad = await apiGet<Squad>(`/api/squads/${id}`)

        if (isJsonMode()) {
          output(squad)
        } else {
          console.log(`ID:          ${squad.id}`)
          console.log(`Name:        ${squad.name}`)
          console.log(`Purpose:     ${squad.purpose}`)
          console.log(`Metadata:    ${JSON.stringify(squad.metadata, null, 2)}`)
          console.log(`Status:      ${squad.status}`)
          console.log(`Anonymous:   ${squad.isAnonymous ? 'yes' : 'no'}`)
          console.log(`Global Collaboration: ${squad.globalCollaborationEnabled ? 'yes' : 'no'}`)
          console.log(`Type:        ${squad.squadTypeId || '(none)'}`)
          console.log(
            `Default Agents: ${squad.defaultAgents && squad.defaultAgents.length > 0 ? squad.defaultAgents.join(', ') : '(none)'}`
          )
          console.log(`Created:     ${squad.createdAt}`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad update <id> [options]
  squad
    .command('update <id>')
    .alias('edit')
    .description('Update a squad')
    .option('-n, --name <name>', 'New name')
    .option('-p, --purpose <purpose>', 'New purpose')
    .option('-s, --status <status>', 'New status (active, paused, archived)')
    .option('--add-default-agent <agentType>', 'Add default agent type')
    .option('--remove-default-agent <agentType>', 'Remove default agent type')
    .option('--global-collaboration', 'Make this squad reachable by all squad managers')
    .option('--no-global-collaboration', 'Disable global squad collaboration')
    .action(async (id, options) => {
      try {
        const updates: Record<string, unknown> = {}

        if (options.name) updates.name = options.name
        if (options.purpose) updates.purpose = options.purpose
        if (options.status) updates.status = options.status
        if (typeof options.globalCollaboration === 'boolean') {
          updates.globalCollaborationEnabled = options.globalCollaboration
        }

        // Handle default agent modifications
        const addDefault = options.addDefaultAgent
        const removeDefault = options.removeDefaultAgent

        if (addDefault || removeDefault) {
          const current = await apiGet<Squad>(`/api/squads/${id}`)
          let defaultAgents = current.defaultAgents || []

          if (addDefault) {
            defaultAgents = [...defaultAgents, addDefault]
          }
          if (removeDefault) {
            defaultAgents = defaultAgents.filter((t) => t !== removeDefault)
          }

          updates.defaultAgents = defaultAgents
        }

        const squad = await apiPatch<Squad>(`/api/squads/${id}`, updates)
        output(squad, `Updated squad ${squad.id.slice(0, 8)}: ${squad.name}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad delete <id>
  squad
    .command('delete <id>')
    .alias('rm')
    .description('Delete a squad')
    .action(async (id) => {
      try {
        await apiDelete(`/api/squads/${id}`)
        output({ id }, `Deleted squad ${id}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad workspace <id>
  squad
    .command('workspace <id>')
    .alias('ws')
    .description('Show workspace directory tree')
    .action(async (id) => {
      try {
        const tree = await apiGet<TreeNode>(`/api/squads/${id}/workspace/tree`)

        if (isJsonMode()) {
          output(tree)
        } else {
          printTree(tree)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad file <id> <path>
  squad
    .command('file <id> <path>')
    .alias('cat')
    .description('Show file contents from squad workspace')
    .action(async (id, path) => {
      try {
        const response = await apiGetRaw(`/api/squads/${id}/workspace/file?path=${encodeURIComponent(path)}`)
        const content = await response.text()
        console.log(content)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad workspace-search <id> <query>
  squad
    .command('workspace-search <id> <query>')
    .description('Search files in squad workspace')
    .action(async (id, query) => {
      try {
        const results = await apiGet<any>(`/api/squads/${id}/workspace/search?q=${encodeURIComponent(query)}`)
        if (isJsonMode()) {
          output(results)
        } else {
          if (!results || results.length === 0) {
            console.log('No results')
            return
          }
          for (const r of results) {
            console.log(`${r.path}:${r.line}: ${r.content}`)
          }
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad sandbox-status <id>
  squad
    .command('sandbox-status <id>')
    .description('Get sandbox status for a squad')
    .action(async (id) => {
      try {
        const result = await apiGet<any>(`/api/squads/${id}/sandbox/status`)
        output(result)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad link <source> <target> -t <type>
  squad
    .command('link <source> <target>')
    .description('Create relationship between squads')
    .requiredOption('-t, --type <type>', 'Relationship type (reports_to, collaborates, depends_on)')
    .action(async (source, target, options) => {
      const validTypes = ['reports_to', 'collaborates', 'depends_on']
      if (!validTypes.includes(options.type)) {
        console.error(`Invalid relationship type. Must be one of: ${validTypes.join(', ')}`)
        process.exit(1)
      }

      try {
        const rel = await apiPost<SquadRelationship>('/api/squad-relationships', {
          sourceSquadId: source,
          targetSquadId: target,
          relationshipType: options.type,
        })

        if (isJsonMode()) {
          output(rel)
        } else {
          console.log(`Created ${options.type} relationship:`)
          console.log(`  ${source.slice(0, 8)} → ${target.slice(0, 8)}`)
          console.log(`  ID: ${rel.id}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad unlink <relationshipId>
  squad
    .command('unlink <relationshipId>')
    .description('Remove a relationship between squads')
    .action(async (id) => {
      try {
        await apiDelete(`/api/squad-relationships/${id}`)

        if (isJsonMode()) {
          output({ id, deleted: true })
        } else {
          console.log(`Removed relationship ${id}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad relationships <id>
  squad
    .command('relationships <id>')
    .alias('rels')
    .description('List relationships for a squad')
    .action(async (id) => {
      try {
        const rels = await apiGet<SquadRelationships>(`/api/squads/${id}/relationships`)

        if (isJsonMode()) {
          output(rels)
        } else {
          const sections = [
            { label: 'Reports To', data: rels.reportsTo },
            { label: 'Reported By', data: rels.reportedBy },
            { label: 'Collaborates With', data: rels.collaborates },
            { label: 'Depends On', data: rels.dependsOn },
            { label: 'Depended On By', data: rels.dependedOnBy },
          ]

          for (const section of sections) {
            console.log(`${section.label}:`)
            if (section.data.length === 0) {
              console.log('  (none)')
            } else {
              for (const squad of section.data) {
                console.log(`  - ${squad.name} (${squad.id.slice(0, 8)})`)
              }
            }
          }
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad can-communicate <squadA> <squadB>
  squad
    .command('can-communicate <squadA> <squadB>')
    .alias('can-comm')
    .description('Check if two squads can communicate')
    .action(async (squadA, squadB) => {
      try {
        const result = await apiGet<{ canCommunicate: boolean }>(`/api/squads/${squadA}/can-communicate/${squadB}`)

        if (isJsonMode()) {
          output(result)
        } else {
          if (result.canCommunicate) {
            console.log('✓ Squads can communicate (have a relationship)')
          } else {
            console.log('✗ Squads cannot communicate (no relationship)')
          }
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad agents <id>
  squad
    .command('agents <id>')
    .description('List agents in squad')
    .action(async (id) => {
      try {
        const { agents = [] } = await apiGet<{ agents: Agent[] }>(`/api/squads/${id}/agents`)

        if (isJsonMode()) {
          output(agents)
        } else {
          if (agents.length === 0) {
            console.log('No agents in squad')
            return
          }
          outputTable(
            agents.map((a) => ({
              ID: a.id.slice(0, 8),
              Name: a.metadata?.name ?? '',
              Type: a.agentTypeId,
              Status: a.status,
              WorkStream: a.workStreamId?.slice(0, 8) || '-',
            })),
            ['ID', 'Name', 'Type', 'Status', 'WorkStream']
          )
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad tasks <id>
  squad
    .command('tasks <id>')
    .description('List tasks assigned to squad')
    .action(async (id) => {
      try {
        const tasks = await apiGet<Task[]>(`/api/squads/${id}/tasks`)

        if (isJsonMode()) {
          output(tasks)
        } else {
          if (tasks.length === 0) {
            console.log('No tasks assigned to squad')
            return
          }
          outputTable(
            tasks.map((t) => ({
              ID: t.id.slice(0, 8),
              Title: t.title,
              Type: t.typeId,
              Status: t.status,
            })),
            ['ID', 'Title', 'Type', 'Status']
          )
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad search-messages <id> <query> [--limit <n>] [--role <role>]
  squad
    .command('search-messages <id> <query>')
    .alias('grep')
    .description('Search messages across all agents in a squad')
    .option('--limit <n>', 'Max results (default: 20)')
    .option('--role <role>', 'Filter by role (human or assistant)')
    .option('--raw', 'Output full JSON')
    .action(async (id, query, options) => {
      try {
        const params = new URLSearchParams({ q: query })
        if (options.limit) params.set('limit', options.limit)
        if (options.role) params.set('role', options.role)

        const results = await apiGet<any[]>(`/api/squads/${id}/messages/search?${params}`)

        if (options.raw || isJsonMode()) {
          output(results)
        } else {
          if (results.length === 0) {
            console.log('No matches')
            return
          }
          for (const msg of results) {
            const role = msg.role === 'human' ? 'You' : 'Agent'
            const agent = msg.agentName || msg.agentTypeId || msg.agentId?.slice(0, 8)
            const time = new Date(msg.createdAt).toLocaleString()
            const content = msg.content.length > 300 ? msg.content.slice(0, 300) + '…' : msg.content
            console.log(`[${time}] ${role} (${agent} [${msg.agentId.slice(0, 8)}])`)
            console.log(`  ${content.replace(/\n/g, '\n  ')}`)
            console.log()
          }
          console.log(`--- ${results.length} result(s) ---`)
        }
      } catch (error) {
        outputError(error as Error)
      }
    })

  // tau squad spawn <agentType> <squadId> [--workstream <wsId>]
  squad
    .command('spawn <agentType> <squadId>')
    .description('Spawn an agent in a squad, optionally assigning it to a work stream')
    .option('-w, --workstream <workstreamId>', 'Assign to work stream')
    .action(async (agentType, squadId, options) => {
      try {
        const body: { agentTypeId: string; workStreamId?: string } = {
          agentTypeId: agentType,
        }

        const agent = await apiPost<Agent>(`/api/squads/${squadId}/spawn`, body)

        let workStream
        if (options.workstream) {
          workStream = await apiPatch<WorkStream>(`/api/workstreams/${options.workstream}`, {
            assigneeAgentId: agent.id,
          })
        }

        if (isJsonMode()) {
          output({
            agent,
            workStream,
          })
        } else {
          console.log(`Spawned ${agent.agentTypeId} agent: ${agent.id.slice(0, 8)}`)
          if (workStream) {
            console.log(`  Assigned to work stream: ${workStream.id.slice(0, 8)}`)
          }
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad unspawn <agentId>
  squad
    .command('unspawn <agentId>')
    .description('Terminate a flex agent')
    .action(async (agentId) => {
      try {
        // First get the agent to find its squad
        const agent = await apiGet<Agent>(`/api/agents/${agentId}`)
        if (!agent.squadId) {
          console.error('Agent is not part of a squad')
          process.exit(1)
        }

        await apiDelete(`/api/squads/${agent.squadId}/agents/${agent.id}`)

        if (isJsonMode()) {
          output({ agentId: agent.id, terminated: true })
        } else {
          console.log(`Agent ${agent.id.slice(0, 8)} terminated`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad set-meta <id> <key> <value>
  squad
    .command('set-meta <id> <key> <value>')
    .description('Set a metadata field on a squad (supports dot notation and JSON arrays)')
    .action(async (id, key, value) => {
      try {
        const sq = await apiGet<Squad>(`/api/squads/${id}`)
        const meta = { ...(sq.metadata || {}) } as Record<string, unknown>

        // Build nested object from dot notation
        const parts = key.split('.')
        let current: Record<string, unknown> = meta
        for (let i = 0; i < parts.length - 1; i++) {
          if (!current[parts[i]] || typeof current[parts[i]] !== 'object') {
            current[parts[i]] = {}
          }
          current = current[parts[i]] as Record<string, unknown>
        }

        // Try to parse as JSON (for arrays like '["label1","label2"]'), then number, then string
        let parsed: unknown = value
        try {
          parsed = JSON.parse(value)
        } catch {
          parsed = /^\d+$/.test(value) ? parseInt(value, 10) : value
        }
        current[parts[parts.length - 1]] = parsed

        const updated = await apiPatch<Squad>(`/api/squads/${sq.id}`, { metadata: meta })
        output(updated, `Set ${key}=${value} on squad ${sq.id.slice(0, 8)}`)
      } catch (error) {
        outputError(error as Error)
      }
    })

  // --- SSH Credentials Commands ---
  const ssh = squad.command('ssh').description('Manage SSH credentials for a squad')

  // tau squad ssh list-keys <squad-id>
  ssh
    .command('list-keys <squadId>')
    .description('List SSH keys for a squad')
    .action(async (squadId) => {
      try {
        const keys = await apiGet<{ name: string; hasPublicKey: boolean; createdAt: string }[]>(
          `/api/squads/ssh/${squadId}/keys`
        )
        if (isJsonMode()) {
          output(keys)
        } else if (keys.length === 0) {
          console.log('No SSH keys configured')
        } else {
          outputTable(keys, ['name', 'hasPublicKey', 'createdAt'])
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh add-key <squad-id> <key-name> --private-key <path> [--public-key <path>]
  ssh
    .command('add-key <squadId> <keyName>')
    .description('Add an SSH key to a squad')
    .requiredOption('--private-key <path>', 'Path to private key file')
    .option('--public-key <path>', 'Path to public key file')
    .action(async (squadId, keyName, options) => {
      try {
        const fs = await import('fs')
        const privateKey = fs.readFileSync(options.privateKey, 'utf-8')
        const publicKey = options.publicKey ? fs.readFileSync(options.publicKey, 'utf-8') : undefined

        await apiPost(`/api/squads/ssh/${squadId}/keys`, {
          name: keyName,
          privateKey,
          publicKey,
        })

        if (isJsonMode()) {
          output({ success: true, keyName })
        } else {
          console.log(`Added SSH key "${keyName}" to squad ${squadId.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh remove-key <squad-id> <key-name>
  ssh
    .command('remove-key <squadId> <keyName>')
    .description('Remove an SSH key from a squad')
    .action(async (squadId, keyName) => {
      try {
        await apiDelete(`/api/squads/ssh/${squadId}/keys/${keyName}`)
        if (isJsonMode()) {
          output({ success: true })
        } else {
          console.log(`Removed SSH key "${keyName}" from squad ${squadId.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh get-public-key <squad-id> <key-name>
  ssh
    .command('get-public-key <squadId> <keyName>')
    .description('Get the public key for an SSH key')
    .action(async (squadId, keyName) => {
      try {
        const result = await apiGet<{ publicKey: string }>(`/api/squads/ssh/${squadId}/keys/${keyName}/public`)
        if (isJsonMode()) {
          output(result)
        } else {
          console.log(result.publicKey)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh set-config <squad-id> --file <path>
  ssh
    .command('set-config <squadId>')
    .description('Set SSH config for a squad')
    .requiredOption('--file <path>', 'Path to SSH config file')
    .action(async (squadId, options) => {
      try {
        const fs = await import('fs')
        const config = fs.readFileSync(options.file, 'utf-8')

        await apiPut(`/api/squads/ssh/${squadId}/config`, { config })

        if (isJsonMode()) {
          output({ success: true })
        } else {
          console.log(`Set SSH config for squad ${squadId.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh get-config <squad-id>
  ssh
    .command('get-config <squadId>')
    .description('Get SSH config for a squad')
    .action(async (squadId) => {
      try {
        const result = await apiGet<{ config: string | null }>(`/api/squads/ssh/${squadId}/config`)
        if (isJsonMode()) {
          output(result)
        } else if (result.config) {
          console.log(result.config)
        } else {
          console.log('No SSH config set')
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh add-known-host <squad-id> <host-entry>
  ssh
    .command('add-known-host <squadId> <hostEntry>')
    .description('Add a host entry to known_hosts')
    .action(async (squadId, hostEntry) => {
      try {
        await apiPost(`/api/squads/ssh/${squadId}/known-hosts`, { host: hostEntry })
        if (isJsonMode()) {
          output({ success: true })
        } else {
          console.log(`Added known host entry to squad ${squadId.slice(0, 8)}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh list-known-hosts <squad-id>
  ssh
    .command('list-known-hosts <squadId>')
    .description('List known hosts for a squad')
    .action(async (squadId) => {
      try {
        const result = await apiGet<{ knownHosts: string[] }>(`/api/squads/ssh/${squadId}/known-hosts`)
        if (isJsonMode()) {
          output(result)
        } else if (result.knownHosts && result.knownHosts.length > 0) {
          for (const host of result.knownHosts) {
            console.log(host)
          }
        } else {
          console.log('No known hosts configured')
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad ssh generate-key <squad-id> <key-name> [--type ed25519|rsa]
  ssh
    .command('generate-key <squadId> <keyName>')
    .description('Generate a new SSH key pair for a squad')
    .option('--type <type>', 'Key type (ed25519 or rsa)', 'ed25519')
    .action(async (squadId, keyName, options) => {
      try {
        const fs = await import('fs')
        const os = await import('os')
        const path = await import('path')
        const { spawnSync } = await import('child_process')

        // Generate key pair in temp directory
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-ssh-'))
        const keyPath = path.join(tmpDir, keyName)

        const result = spawnSync(
          'ssh-keygen',
          ['-t', options.type, '-f', keyPath, '-N', '', '-C', `tau-squad-${squadId}`],
          {
            stdio: 'inherit',
          }
        )

        if (result.status !== 0) {
          throw new Error('ssh-keygen failed')
        }

        const privateKey = fs.readFileSync(keyPath, 'utf-8')
        const publicKey = fs.readFileSync(`${keyPath}.pub`, 'utf-8')

        await apiPost(`/api/squads/ssh/${squadId}/keys`, {
          name: keyName,
          privateKey,
          publicKey,
        })

        // Clean up temp files
        fs.rmSync(tmpDir, { recursive: true })

        if (isJsonMode()) {
          output({ success: true, keyName, publicKey })
        } else {
          console.log(`Generated and added SSH key "${keyName}" to squad ${squadId.slice(0, 8)}`)
          console.log(`\nPublic key (add to your Git provider):\n${publicKey}`)
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })

  // tau squad cleanup-agents
  squad
    .command('cleanup-agents')
    .description('Terminate eligible flex agents (those with all work streams done)')
    .option('--dry-run', 'Show agents that would be terminated without actually terminating')
    .action(async (options) => {
      try {
        const url = options.dryRun ? '/api/squads/cleanup-agents?dryRun=true' : '/api/squads/cleanup-agents'
        const result = await apiPost<{
          checked: number
          terminated: number
          agents: Array<{ id: string; name: string | null; agentTypeId: string; squadName: string | null }>
        }>(url, {})

        if (isJsonMode()) {
          output(result)
        } else if (options.dryRun) {
          console.log(
            `[Dry run] Would terminate ${result.terminated} of ${result.checked} flex agents${result.agents.length > 0 ? `:` : ''}`
          )
          if (result.agents.length > 0) {
            outputTable(
              result.agents.map((a) => ({
                id: a.id.slice(0, 8),
                name: a.name ?? '-',
                type: a.agentTypeId,
                squad: a.squadName ?? '-',
              })),
              ['id', 'name', 'type', 'squad']
            )
          }
        } else {
          console.log(
            `Checked ${result.checked} flex agents, terminated ${result.terminated}${result.agents.length > 0 ? `:` : ''}`
          )
          if (result.agents.length > 0) {
            outputTable(
              result.agents.map((a) => ({
                id: a.id.slice(0, 8),
                name: a.name ?? '-',
                type: a.agentTypeId,
                squad: a.squadName ?? '-',
              })),
              ['id', 'name', 'type', 'squad']
            )
          }
        }
      } catch (error) {
        outputError(error as Error)
        process.exit(1)
      }
    })
}
