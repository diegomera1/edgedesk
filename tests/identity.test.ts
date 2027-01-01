import { SignJWT } from 'jose'
import { expect, it } from 'vitest'
import { allowedChanges } from '../shared/domain'
import { verifyIdentity } from '../worker/identity'

it('accepts only a bound local identity and audience', async () => {
  const issuer = 'http://localhost:6212/api/identity'
  const nonce = crypto.randomUUID()
  const signing = crypto.randomUUID() + crypto.randomUUID()
  const token = async (aud: string, expiry: string | number = '60s') =>
    new SignJWT({ nonce })
      .setSubject('synthetic')
      .setIssuer(issuer)
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime(expiry)
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode(signing))
  const good = await token('edgedesk-local')
  await expect(verifyIdentity(good, signing, issuer, nonce)).resolves.toBe('synthetic')
  await expect(verifyIdentity(good, signing, issuer, 'unrelated')).rejects.toThrow()
  await expect(verifyIdentity(good, signing, `${issuer}/other`, nonce)).rejects.toThrow()
  await expect(verifyIdentity(await token('unrelated'), signing, issuer, nonce)).rejects.toThrow()
  await expect(
    verifyIdentity(await token('edgedesk-local', 1), signing, issuer, nonce),
  ).rejects.toThrow()
})

it('allows reopening a closed ticket only for admins', () => {
  expect(allowedChanges('open', 'customer')).toEqual([])
  expect(allowedChanges('closed', 'agent')).toEqual([])
  expect(allowedChanges('closed', 'admin')).toEqual(['open'])
  expect(allowedChanges('resolved', 'agent')).toContain('closed')
})
