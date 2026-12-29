// Read-only source inventory. Does not load application modules or secrets.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const verbs = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const name = path.join(dir, entry.name)
  return entry.isDirectory() ? walk(name) : [name]
})
const unique = values => [...new Set(values)].sort()
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const visit = (node, fn) => { fn(node); ts.forEachChild(node, child => visit(child, fn)) }
const printer = ts.createPrinter({ removeComments: true })
const routes = []
for (const file of walk(path.join(root, 'app')).filter(file => /\/route\.tsx?$/.test(file)).sort()) {
  const source = parse(file)
  const relative = path.relative(root, file)
  const methods = []
  const schemas = []
  const queryKeys = []
  const responseExpressions = []
  const imports = []
  const calls = []
  const identifiers = []
  const format = node => printer.printNode(ts.EmitHint.Unspecified, node, source)
  for (const statement of source.statements) {
    const exported = statement.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)
    if (exported && ts.isFunctionDeclaration(statement) && verbs.has(statement.name?.text)) methods.push(statement.name.text)
    if (exported && ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (verbs.has(declaration.name.getText(source))) methods.push(declaration.name.getText(source))
      }
    }
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) if (verbs.has(element.name.text)) methods.push(element.name.text)
    }
    if (ts.isImportDeclaration(statement)) {
      imports.push({ module: statement.moduleSpecifier.text, names: statement.importClause?.getText(source) ?? '' })
    }
  }
  visit(source, node => {
    if (ts.isIdentifier(node)) identifiers.push(node.text)
    if (ts.isVariableDeclaration(node) && node.initializer && /schema/i.test(node.name.getText(source))) {
      schemas.push({ name: node.name.getText(source), expression: format(node.initializer) })
    }
    if (!ts.isCallExpression(node)) return
    const callee = node.expression.getText(source).replace(/\s+/g, '')
    calls.push(callee)
    if (/\.get$/.test(callee) && /(?:query|params|searchParams)/i.test(callee) && ts.isStringLiteral(node.arguments[0] ?? {})) queryKeys.push(node.arguments[0].text)
    if (['jsonResponse', 'failure', 'fail', 'Response.json', 'NextResponse.json', 'apiResponse', 'apiFailure'].includes(callee)) {
      // Exact source expressions, not a claim of fully resolved runtime schemas.
      responseExpressions.push(format(node))
    }
  })
  let auth = 'Inspect source (public, token possession or service guard)'
  if (calls.includes('requireAppOrWebUser') || calls.includes('getExternalResaleReviewAdmin')) auth = 'Bearer or website session (may be optional on public reads)'
  else if (calls.includes('requireMobileUser') && calls.includes('auth')) auth = 'Bearer or website session'
  else if (calls.includes('requireMobileUser')) auth = 'Bearer (may be optional on public reads)'
  else if (calls.includes('auth') || calls.some(call => /requireCurrentUser/.test(call))) auth = 'Website session'
  const featureReferences = unique(identifiers.filter(name => /^(PRIMARY_TICKETING|EXTERNAL_RESALE|RESALE|TOCKMISSION|PRICE_DROP_GUARANTEE)_ENABLED$/.test(name)))
  routes.push({
    path: '/' + relative.replace(/^app\//, '').replace(/\/route\.tsx?$/, ''),
    methods: unique(methods), source: relative, authEvidence: auth,
    featureReferences, queryKeys: unique(queryKeys), schemas, imports,
    responseExpressions: unique(responseExpressions),
  })
}
// Include imported validation definitions so the exported contract can be read
// without guessing constraints from endpoint names.
const validators = walk(path.join(root, 'lib/validation')).filter(file => /\.ts$/.test(file)).sort().map(file => ({
  source: path.relative(root, file), sourceText: fs.readFileSync(file, 'utf8'),
}))
const facts = {
  scope: 'Current working tree. Static source inspection. No deployed or authenticated execution asserted.',
  caveats: [
    'Schema and response values are TypeScript expressions, not OpenAPI or resolved JSON schemas.',
    'Authentication and feature references are file-level evidence. Read handler branches for method-specific conditions.',
    'Imported services may add validation, errors, role checks and side effects. Imports link those dependencies.',
    'Includes explicit exports only. Framework-provided HEAD/OPTIONS are not counted.',
  ],
  counts: {
    routeFiles: routes.length,
    apiRouteFiles: routes.filter(route => route.path.startsWith('/api/')).length,
    mobileRouteFiles: routes.filter(route => route.path.startsWith('/api/mobile/')).length,
    explicitOperations: routes.reduce((sum, route) => sum + route.methods.filter(method => method !== 'OPTIONS').length, 0),
  }, routes, validators,
}
const out = path.join(root, 'docs')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'API_SOURCE_CATALOG.json'), JSON.stringify(facts, null, 2) + '\n')
const markdown = [
  '# Ticket-Tock HTTP route inventory', '',
  'Generated from the current working tree with `node scripts/audit-api-contracts.mjs`.', '',
  `Includes ${facts.counts.apiRouteFiles} API route files, ${facts.counts.mobileRouteFiles} under /api/mobile, and ${facts.counts.routeFiles - facts.counts.apiRouteFiles} callbacks or other HTTP routes.`, '',
  'Use [MOBILE_API_AUDIT.md](MOBILE_API_AUDIT.md) for availability, gaps and the app integration sequence. Use [API_SOURCE_CATALOG.json](API_SOURCE_CATALOG.json) for exact local schema expressions, response expressions, imported validators and source dependencies.', '',
  'This is a source inventory. Presence does not prove deployed availability. Authentication and feature columns are file-level evidence. Public reads can use optional authentication. Feature references can guard only some methods. Imported services can impose additional rules. OPTIONS lists explicit handlers, and Next.js can also supply automatic HEAD/OPTIONS.', '',
]
for (const [title, predicate] of [
  ['Mobile API', route => route.path.startsWith('/api/mobile/')],
  ['Shared and website API', route => route.path.startsWith('/api/') && !route.path.startsWith('/api/mobile/')],
  ['Callbacks and other HTTP routes', route => !route.path.startsWith('/api/')],
]) {
  markdown.push(`## ${title}`, '', '| Path | Explicit methods | Authentication evidence | Feature references | Source |', '| --- | --- | --- | --- | --- |')
  for (const route of routes.filter(predicate)) {
    markdown.push(`| \`${route.path}\` | ${route.methods.join(', ')} | ${route.authEvidence} | ${route.featureReferences.join(', ') || 'See dependencies'} | [route](../${route.source.replaceAll('[', '%5B').replaceAll(']', '%5D')}) |`)
  }
  markdown.push('')
}
fs.writeFileSync(path.join(out, 'API_ENDPOINTS.md'), markdown.join('\n') + '\n')
const examples = {
  '/api/mobile/auth/register': { name: 'Example User', email: '{{email}}', password: '{{password}}', confirmPassword: '{{password}}', role: 'customer', acceptedTerms: true },
  '/api/mobile/auth/signin': { email: '{{email}}', password: '{{password}}' },
  '/api/mobile/auth/refresh': { refreshToken: '{{refreshToken}}' },
  '/api/mobile/auth/signout': { refreshToken: '{{refreshToken}}' },
  '/api/mobile/auth/verify-email': { token: '{{verificationToken}}' },
  '/api/mobile/auth/forgot-password': { email: '{{email}}' },
  '/api/mobile/auth/reset-password': { token: '{{resetToken}}', password: '{{password}}', confirmPassword: '{{password}}' },
  '/api/mobile/resale/connect/onboarding': { countryCode: 'MX' },
  '/api/mobile/account/profile': { name: 'Example User' },
  '/api/mobile/account/password': { currentPassword: '{{password}}', newPassword: '{{newPassword}}', confirmPassword: '{{newPassword}}' },
  '/api/account/delete': { confirmation: 'DELETE' },
  '/api/notifications/read': { ids: ['{{notificationId}}'] },
  '/api/mobile/resale/external-listings/[listingId]/checkout': { locale: 'es-MX', confirmedEventStartsAt: '{{eventStartsAt}}' },
  '/api/mobile/resale/external-orders/[orderId]/actions': { action: 'mark_sent', evidence: '{{evidenceDataUrl}}' },
  '/api/mobile/resale/external-listings': {
    platform: 'ticketmaster', deliveryMethod: 'platform_transfer', nameLockedToBuyer: false,
    isFootballMatch: false, transferEligible: true, sellerOwnsTicket: true,
    event: { name: 'Example concert', venueName: 'Example venue', city: 'Ciudad de México', countryCode: 'MX', startsAt: '{{eventStartsAt}}', timeZone: 'America/Mexico_City', category: 'concerts' },
    ticketLabel: 'Section A, Row 1, Seat 1', currency: 'MXN', acquisitionPrice: 20000, listingPrice: 10000,
    pricingStrategy: 'fixed_price', platformOrderReference: '{{ticketmasterOrderReference}}',
    verificationEvidence: { ticketScreenshot: '{{evidenceDataUrl}}', purchaseEvidence: '{{purchaseEvidenceDataUrl}}' },
  },
  '/api/mobile/support/tickets': { subject: 'Help with my ticket', category: 'ticket_purchase', message: 'Please help me with my ticket transfer.' },
  '/api/mobile/support/tickets/[ticketId]/messages': { message: 'Here is an update about my ticket.' },
  '/api/admin/external-resale-listings/[listingId]/review': { decision: 'approve', checkedEvidence: true, reviewedStartsAt: '{{eventStartsAt}}', endsAtLocal: '{{eventEndsAtLocal}}' },
  '/api/admin/external-resale-listings/[listingId]/unpublish': { reason: 'Example removal reason' },
  '/api/admin/external-resale-listings/[listingId]/date-check': { decision: 'keep_seller_time' },
  '/api/admin/external-resale-orders/[orderId]/review': { decision: 'approved', evidenceAt: '{{sellerEvidenceAt}}', note: 'Completed transfer independently checked', matched: true },
  '/api/admin/external-resale-claims/[orderId]': { decision: 'refund_buyer', note: 'Example claim review note' },
}
const groups = new Map()
const variables = new Set(['baseUrl', 'accessToken', 'refreshToken', 'email', 'password', 'newPassword', 'verificationToken', 'resetToken', 'eventStartsAt', 'eventEndsAtLocal', 'sellerEvidenceAt', 'evidenceDataUrl', 'purchaseEvidenceDataUrl', 'ticketmasterOrderReference', 'notificationId'])
for (const route of routes.filter(route => route.path.startsWith('/api/'))) {
  const url = '{{baseUrl}}' + route.path.replace(/\[\[?\.{0,3}([^\]]+)\]\]?/g, (_match, name) => { variables.add(name); return `{{${name}}}` })
  const group = route.path.startsWith('/api/mobile/') ? 'Mobile' : /\/api\/(cron|internal|stripe|health)\//.test(route.path) ? 'Server services — not app calls' : 'Shared and website'
  if (!groups.has(group)) groups.set(group, [])
  for (const method of route.methods.filter(method => method !== 'OPTIONS')) {
    let example = method === 'POST' || method === 'PATCH' || method === 'DELETE' ? examples[route.path] : undefined
    if (route.path === '/api/mobile/resale/external-listings/[listingId]' && method === 'PATCH') example = { pricingStrategy: 'fixed_price' }
    const auth = route.authEvidence.startsWith('Bearer') || route.path.startsWith('/api/mobile/')
      ? { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }] } : { type: 'noauth' }
    groups.get(group).push({ name: `${method} ${route.path}`, request: {
      method, url, auth,
      header: [{ key: 'Content-Type', value: 'application/json' }],
      description: `${route.source}\n${route.authEvidence}\nFeature references: ${route.featureReferences.join(', ')}\nRead MOBILE_API_AUDIT.md for conditions and API_SOURCE_CATALOG.json for source contracts. Examples contain placeholders. No requests run automatically.`,
      ...(example && { body: { mode: 'raw', raw: JSON.stringify(example, null, 2), options: { raw: { language: 'json' } } } }),
    } })
  }
}
fs.writeFileSync(path.join(out, 'TicketTock.postman_collection.json'), JSON.stringify({
  info: { name: 'Ticket-Tock backend handoff', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: 'Current working-tree source inventory. Configure baseUrl and tokens. Does not assert deployment or runtime verification. Server-service requests are backend references and must not be called by the app. Some routes intentionally require website cookies or service signatures.' },
  variable: [...variables].sort().map(key => ({ key, value: key === 'baseUrl' ? 'http://localhost:3000' : '', type: 'string' })),
  item: [...groups].map(([name, item]) => ({ name, item })),
}, null, 2) + '\n')
console.log(JSON.stringify(facts.counts))
