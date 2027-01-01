import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function authenticate(page: Page, who: string) {
  await page.goto('/')
  await page.getByRole('button', { name: new RegExp(who) }).click()
  await expect(page.getByRole('heading', { name: 'All tickets' })).toBeVisible()
  await expect(page.locator('.ticket-list a').first()).toBeVisible()
}
async function accessible(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    result.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary]),
    })),
  ).toEqual([])
}
test('a public reply, a private draft and an R2 file remain correctly scoped', async ({
  page,
  browser,
  baseURL,
}) => {
  await authenticate(page, 'Alex Díaz')
  await page.getByRole('link', { name: /#1048/ }).click()
  await expect(page.locator('.thread h2')).toHaveText('Export is missing the final column')
  const reply = page.getByRole('textbox', { name: 'Reply text' })
  await reply.fill('The template now includes all columns.')
  await page.getByRole('link', { name: /#1047/ }).click()
  await expect(page.locator('.thread h2')).toHaveText('Invite a teammate to my workspace')
  await expect(reply).toHaveValue('')
  await page.getByRole('link', { name: /#1048/ }).click()
  await expect(page.locator('.thread h2')).toHaveText('Export is missing the final column')
  await expect(reply).toHaveValue('The template now includes all columns.')
  await page.getByRole('button', { name: 'Internal note' }).click()
  const note = page.getByRole('textbox', { name: 'Internal note' })
  await expect(note).toHaveValue('')
  await note.fill('Private reproduction notes, local fixture.')
  await page.getByRole('button', { name: 'Reply', exact: true }).click()
  await expect(reply).toHaveValue('The template now includes all columns.')
  await page.getByRole('button', { name: 'Internal note' }).click()
  await expect(note).toHaveValue('Private reproduction notes, local fixture.')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.locator('.thread-log')).toContainText('Private reproduction notes')
  await page.getByRole('button', { name: 'Reply', exact: true }).click()
  await page.getByRole('button', { name: 'Send reply' }).click()
  await expect(page.locator('.thread-log')).toContainText('The template now includes all columns.')
  await page.locator('input[type=file]').setInputFiles({
    name: 'example.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Synthetic export fixture'),
  })
  await expect(page.getByRole('link', { name: /example.txt/ })).toBeVisible()
  await page.getByRole('button', { name: 'Saved replies' }).click()
  await page.getByRole('button', { name: /Request details/ }).click()
  await expect(reply).toHaveValue(/Which browser/)
  const client = await browser.newPage({ baseURL })
  try {
    await authenticate(client, 'Mila Brooks')
    await client.getByRole('link', { name: /#1048/ }).click()
    const thread = client.locator('.thread-log')
    await expect(thread).toContainText('The template now includes all columns.')
    await expect(thread).not.toContainText('Private reproduction notes')
    await expect(client.getByRole('button', { name: 'Internal note' })).toHaveCount(0)
    await expect(client.getByRole('link', { name: 'Team', exact: true })).toHaveCount(0)
    const [download] = await Promise.all([
      client.waitForEvent('download'),
      client.getByRole('link', { name: /example.txt/ }).click(),
    ])
    expect(download.suggestedFilename()).toBe('example.txt')
    expect(await download.failure()).toBeNull()
    await client.getByRole('link', { name: 'Test mailbox', exact: true }).click()
    await expect(client.locator('.sheet')).toContainText('Export is missing', { timeout: 14000 })
  } finally {
    await client.close()
  }
})

test('an administrator creates a customer and assigns, resolves and audits an issue', async ({
  page,
}) => {
  await authenticate(page, 'Morgan Ellis')
  await page.getByRole('link', { name: 'Customers' }).click()
  await page.getByRole('button', { name: 'Add customer' }).click()
  await page.getByLabel('Display name').fill('Case Study')
  await page.getByLabel('Demo email').fill('study@example.invalid')
  await page.getByRole('button', { name: 'Save customer' }).click()
  await page
    .locator('.line')
    .filter({ hasText: 'Case Study' })
    .getByRole('button', { name: 'Ticket' })
    .click()
  await page.getByLabel('Subject').fill('Update case study rules')
  await page.getByLabel('Description').fill('Please make the page ready for local review.')
  await page.getByRole('button', { name: 'Create ticket', exact: true }).click()
  await expect(page.locator('.thread h2')).toHaveText('Update case study rules')
  await page.getByLabel('Assign ticket').selectOption('k-agent')
  await expect(page.getByLabel('Assign ticket')).toHaveValue('k-agent')
  await page.getByLabel('Change status').selectOption('resolved')
  await expect(page.getByLabel('Change status')).toHaveValue('resolved')
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /Resolved/ })
    .click()
  await expect(page.locator('.ticket-list')).toContainText('Update case study rules')
  await page.getByRole('link', { name: 'Insights' }).click()
  await expect(page.locator('meter')).toHaveCount(4)
  await page.getByRole('link', { name: 'Audit log' }).click()
  await expect(page.locator('.history')).toContainText('customer added')
  await expect(page.locator('.history')).toContainText('ticket updated')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Choose your workspace')).toBeVisible()
})

test('keyboard, accessible names and a compact viewport', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Choose your workspace' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: /Morgan Ellis/ }).click()
  await expect(page.locator('.thread .entry').first()).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'New ticket' }).click()
  await accessible(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('searchbox').fill('1048')
  await expect(page.locator('.ticket-list a')).toHaveCount(1)
  await page.locator('.ticket-list a').first().click()
  await expect(page.locator('.thread h2')).toHaveText('Export is missing the final column')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await accessible(page)
  await page.getByRole('button', { name: 'Back to inbox' }).click()
  await expect(page.locator('.queue-tools')).toBeVisible()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('link', { name: 'Team', exact: true }).click()
  await expect(page.getByText('Alex Díaz').first()).toBeVisible()
})
