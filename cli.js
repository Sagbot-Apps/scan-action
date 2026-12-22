// SagBot scan for any CI or a terminal (B-372): the GitHub Action's run() behind flags, with plain-text output.
// The token comes only from SAGBOT_TOKEN: a flag would show up in process lists and CI logs.
import { parseArgs } from 'node:util'
import { run, runtime } from './lib.js'

/** action.yml inputs that mean something outside GitHub; cli.test.js keeps the two in step. */
export const FLAGS = [
  'url',
  'baseline',
  'site-type',
  'private',
  'rescan',
  'min-agent-ready',
  'min-answer-ready',
  'require',
  'ignore',
  'fail-on-regression',
  'fail-on-incomplete',
]

export const HELP = `Scan a deployed site with SagBot and fail when it gets worse for AI agents and answer engines.

Usage: SAGBOT_TOKEN=... npx @sagbot_apps/scan@1.2.0 <domain or URL> [options]

  --baseline <domain>         the "before", usually production (default: the scanned site)
  --site-type <type>          content, app or shop (default: content)
  --min-agent-ready <0-100>   fail under this Agent-ready score
  --min-answer-ready <0-100>  fail under this Answer-ready score
  --require <ids>             check ids that must pass, comma separated
  --ignore <ids>              check ids never compared with the baseline
  --fail-on-regression <bool> fail when a check got worse (default: true)
  --fail-on-incomplete <bool> fail when the site couldn't be fully scanned (default: true)
  --private <bool>            true runs a private scan: $0.085, no public report page (default: false)
  --rescan <bool>             false may reuse a scan from the last 60 minutes (default: true)

<bool> is true or false, written after the option: --rescan false

Get a token: https://sagbot.app/docs#token
Exit codes: 0 passed, 1 a gate failed, 2 the scan couldn't run.`

/** A workflow command (`::error::…`, escaped) as a plain line; no control characters from quoted text. */
export const plain = (/** @type {string} */ line) =>
  line
    .replace(/^::(error|warning|notice)::(.*)$/s, (_, kind, msg) => {
      const text = msg.replace(/%0A/g, '\n').replace(/%0D/g, '\r').replace(/%25/g, '%')
      return `${kind}: ${text}`
    })
    .replace(/\p{Cc}+/gu, ' ')

/**
 * Resolves to the exit code; throws when the scan couldn't run (bad flag, no token, API error).
 * @param {string[]} argv @param {import('./lib.js').Env} env @param {import('./lib.js').Deps} [deps]
 */
export async function cli(argv, env, deps = runtime) {
  const { values: parsed, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      ...Object.fromEntries(FLAGS.map((f) => [f, { type: /** @type {const} */ ('string'), multiple: true }])),
    },
  })
  const values = /** @type {Record<string, string[] | boolean | undefined>} */ (parsed)
  if (values.help) {
    deps.out(HELP)
    return 0
  }
  if (positionals.length > 1 || (positionals.length && values.url)) throw new Error('One domain or URL at a time')
  // An unset CI variable (`--min-agent-ready "$FLOOR"`) or a second value must not switch a gate off quietly
  for (const f of FLAGS) {
    const all = values[f]
    if (!Array.isArray(all)) continue
    if (all.some((v) => !v.trim())) throw new Error(`--${f} needs a value`)
    if (all.length > 1 && f !== 'require' && f !== 'ignore') throw new Error(`--${f} given more than once`)
  }
  // The action skips without a token (fork pull requests). Here that would be a gate that never runs and stays green.
  const token = env.SAGBOT_TOKEN?.trim()
  if (!token) throw new Error('Set SAGBOT_TOKEN. Get a token at https://sagbot.app/docs#token')
  /** @type {import('./lib.js').Env} */
  const inputs = { INPUT_TOKEN: token, INPUT_URL: positionals[0] }
  for (const f of FLAGS) {
    const v = values[f]
    if (Array.isArray(v)) inputs[`INPUT_${f.toUpperCase()}`] = v.join(',')
  }
  // Only the inputs, not `env`: no GITHUB_* files or PR comment from here
  return run(inputs, { ...deps, out: (line) => deps.out(plain(line)) })
}
