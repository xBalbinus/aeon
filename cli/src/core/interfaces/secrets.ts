/**
 * SecretVault — abstracts how skills get the secrets they need.
 *
 * STUB in W1. `EnvSecretVault` and `LocalSecretVault` ship in W2,
 * `ManagedSecretVault` for Cloud is a follow-up.
 *
 * Per-skill declaration enforcement lands in W2: a skill that asks for
 * a secret it didn't declare in its SKILL.md frontmatter gets denied at
 * the vault level. This replaces the wholesale env dump in aeon.yml
 * lines 245–274.
 */
import type { TenantContext } from '../tenant.js'

export interface SecretRequest {
  readonly tenant: TenantContext
  /** Skill requesting the secret — used for declared-secrets enforcement. */
  readonly skillName: string
  /** Secret name, e.g. `XAI_API_KEY`. */
  readonly name: string
}

/** Thrown when a skill requests a secret it has not declared. */
export class SecretNotDeclaredError extends Error {
  readonly skillName: string
  readonly secretName: string
  constructor(skillName: string, secretName: string) {
    super(
      `Skill "${skillName}" requested secret "${secretName}" but did not ` +
        `declare it in SKILL.md frontmatter`,
    )
    this.name = 'SecretNotDeclaredError'
    this.skillName = skillName
    this.secretName = secretName
  }
}

/** Thrown when a declared secret has no value configured. */
export class SecretMissingError extends Error {
  readonly skillName: string
  readonly secretName: string
  constructor(skillName: string, secretName: string) {
    super(
      `Secret "${secretName}" required by skill "${skillName}" is not ` +
        `configured in this environment`,
    )
    this.name = 'SecretMissingError'
    this.skillName = skillName
    this.secretName = secretName
  }
}

export interface SecretVault {
  /** Stable identifier for the vault impl. */
  readonly id: string

  /**
   * Retrieve a secret. Returns `null` if the skill declared the secret
   * but no value is configured (callers decide whether that's fatal —
   * many skills have optional secrets with fallback behavior).
   *
   * Throws `SecretNotDeclaredError` if the skill did not declare the
   * secret (enforced from W2 onward).
   */
  get(req: SecretRequest): Promise<string | null>

  /**
   * Build an env map containing only the secrets the named skill has
   * declared. Used by Runtime to construct the subprocess env without
   * leaking everything in process.env. In W1 this is exposed but the
   * default impl is permissive — strict enforcement lands in W2.
   */
  envForSkill(tenant: TenantContext, skillName: string): Promise<Record<string, string>>
}
