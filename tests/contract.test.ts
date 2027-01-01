/// <reference types="node" />
import { readFileSync } from 'node:fs'
import SwaggerParser from '@apidevtools/swagger-parser'
import { expect, it } from 'vitest'

it('validates the OpenAPI document and matches every HTTP route', async () => {
  const spec = await SwaggerParser.validate('contract/openapi.yaml')
  const defined = Object.entries(spec.paths ?? {}).flatMap(([url, op]) =>
    Object.keys(op ?? {}).map((method) => `${method} /api${url}`),
  )
  const actual = ['index', 'identity', 'directory', 'files', 'mail', 'tickets'].flatMap((file) => {
    const code = readFileSync(`worker/${file}.ts`, 'utf8')
    return Array.from(
      code.matchAll(/app\.(get|post|delete|patch)\(['"]([^'"]+)['"]/g),
      (m) => `${m[1]} ${m[2]?.replace(/:(\w+)/g, '{$1}')}`,
    )
  })
  expect(actual).toHaveLength(21)
  expect(defined.sort()).toEqual(actual.sort())
})
