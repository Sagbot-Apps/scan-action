#!/usr/bin/env node
import { cli, plain } from './cli.js'
import { cmd } from './lib.js'

cli(process.argv.slice(2), process.env).then(
  (code) => {
    process.exitCode = code
  },
  (e) => {
    console.error(plain(cmd('error', e instanceof Error ? e.message : String(e))))
    process.exitCode = 2
  },
)
