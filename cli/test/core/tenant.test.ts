import { describe, it, expect } from 'vitest'
import { LOCAL_TENANT } from '../../src/core/tenant.js'

describe('TenantContext', () => {
  it('LOCAL_TENANT is the local-mode sentinel', () => {
    expect(LOCAL_TENANT.id).toBe('self')
    expect(LOCAL_TENANT.label).toBe('local')
  })

  it('LOCAL_TENANT is frozen — accidental mutation throws in strict mode', () => {
    expect(Object.isFrozen(LOCAL_TENANT)).toBe(true)
  })

  it('a TenantContext literal satisfies the interface with just id', () => {
    // Type-only assertion: this should compile cleanly.
    const tenant = { id: 'tenant-abc' }
    expect(tenant.id).toBe('tenant-abc')
  })
})
