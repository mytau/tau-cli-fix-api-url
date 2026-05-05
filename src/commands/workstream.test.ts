import { describe, expect, it } from 'bun:test'
import { formatWorkStreamAgents, getWorkStreamAgentTypes } from './workstream'

describe('workstream CLI commands', () => {
  describe('getWorkStreamAgentTypes', () => {
    it('returns an agent id to type mapping for JSON output', () => {
      const engineerId = '11111111-1111-1111-1111-111111111111'
      const missingId = '22222222-2222-2222-2222-222222222222'
      const summaries = new Map([
        [engineerId, { id: engineerId, agentTypeId: 'engineer', metadata: null, status: 'idle' }],
        [missingId, null],
      ])

      expect(getWorkStreamAgentTypes([engineerId, missingId], summaries)).toEqual({
        [engineerId]: 'engineer',
        [missingId]: 'unknown',
      })
    })
  })

  describe('formatWorkStreamAgents', () => {
    it('returns any when the work stream has no bound agents', () => {
      expect(formatWorkStreamAgents(null)).toBe('(any)')
      expect(formatWorkStreamAgents([])).toBe('(any)')
    })

    it('includes each bound agent id prefix, type, name, and status when available', () => {
      const agentId = '11111111-1111-1111-1111-111111111111'
      const summaries = new Map([
        [
          agentId,
          {
            id: agentId,
            agentTypeId: 'engineer',
            metadata: { name: 'Moss' },
            status: 'active',
          },
        ],
      ])

      expect(formatWorkStreamAgents([agentId], summaries)).toBe('11111111 (engineer, Moss, active)')
    })

    it('marks missing or deleted agents as unknown without dropping the binding', () => {
      const agentId = '22222222-2222-2222-2222-222222222222'
      const summaries = new Map([[agentId, null]])

      expect(formatWorkStreamAgents([agentId], summaries)).toBe('22222222 (unknown)')
    })

    it('preserves the work stream agent order', () => {
      const engineerId = '33333333-3333-3333-3333-333333333333'
      const reviewerId = '44444444-4444-4444-4444-444444444444'
      const summaries = new Map([
        [engineerId, { id: engineerId, agentTypeId: 'engineer', metadata: null, status: 'idle' }],
        [reviewerId, { id: reviewerId, agentTypeId: 'reviewer', metadata: null, status: 'idle' }],
      ])

      expect(formatWorkStreamAgents([engineerId, reviewerId], summaries)).toBe(
        '33333333 (engineer, idle), 44444444 (reviewer, idle)'
      )
    })
  })
})
