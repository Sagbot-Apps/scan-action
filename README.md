# SagBot AI-readiness scan action

Scans a deployed site with [SagBot](https://sagbot.app) and fails the job when it gets worse for AI agents and answer
engines: a check that passed before now fails, a score drops under your floor, or a check you require fails. Writes the
scores, what got worse and what got fixed to the job summary and to one pull request comment.

SagBot fetches the public site, so scan a deployment: a preview URL on a pull request, or production after a deploy.

## Usage

### Pull request preview vs production

```yaml
on: pull_request
permissions:
  contents: read
  pull-requests: write # the PR comment
jobs:
  sagbot:
    runs-on: ubuntu-latest
    steps:
      # … deploy a preview first, e.g. Cloudflare Pages or Netlify, and expose its URL
      - uses: Sagbot-Apps/scan-action@v1
        with:
          token: ${{ secrets.SAGBOT_TOKEN }}
          url: ${{ steps.deploy.outputs.deployment-url }}
          baseline: example.com # production: the "before"
```

### After a deploy to production

```yaml
on:
  push:
    branches: [main]
jobs:
  sagbot:
    runs-on: ubuntu-latest
    steps:
      # … deploy
      - uses: Sagbot-Apps/scan-action@v1
        with:
          token: ${{ secrets.SAGBOT_TOKEN }}
          url: example.com # compared with its own previous scan
          min-agent-ready: 60
          require: agent-robots, seo-indexability
```

### GitLab, CircleCI, Buildkite or any other CI

The same scan and the same gates run from the command line on Node 22 or newer. Put the token in the environment
variable `SAGBOT_TOKEN` (masked); there is no flag for it.

```yaml
# .gitlab-ci.yml
sagbot:
  stage: .post # after the deploy job
  image: node:24
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  script:
    - npx --yes @sagbot_apps/scan@1.2.0 example.com --min-agent-ready 60
```

The options are the inputs below with `--` in front, except `token`, `comment` and `github-token`. The result goes to the
job log. Exit codes: 0 passed, 1 a gate failed, 2 the scan couldn't run. Unlike the action on a pull request, a missing token is an error,
not a skip. `npx @sagbot_apps/scan@1.2.0 --help` lists everything. Pin the exact version: the command runs with your token.

## Inputs

| Input | Default | |
|---|---|---|
| `token` | required | SagBot API token (`sgb_…`) from [sagbot.app/docs](https://sagbot.app/docs#token). Keep it in a secret |
| `url` | required | Domain or URL of the deployed site |
| `baseline` | `url` | Domain whose newest stored scan is the "before", usually production |
| `site-type` | `content` | `content` (blog, docs, marketing), `app` (SaaS, web app) or `shop` |
| `private` | `false` | `true` runs a [private scan](#good-to-know): $0.085, no public report page |
| `rescan` | `true` | Fresh scan; `false` may reuse a scan from the last 60 minutes |
| `min-agent-ready` | off | Fail under this Agent-ready score (0–100) |
| `min-answer-ready` | off | Fail under this Answer-ready score (0–100) |
| `require` | none | Check ids that must pass (comma, space or newline separated). The ids are in the scan report |
| `ignore` | none | Check ids never compared with the baseline |
| `fail-on-regression` | `true` | Fail when a check got worse than in the baseline |
| `fail-on-incomplete` | `true` | Fail when the site couldn't be fully scanned (down, blocked, behind a login) |
| `comment` | `true` | One PR comment, updated on every run (`pull_request` events) |
| `github-token` | `github.token` | Token for the comment; needs `pull-requests: write`. Only a bot's comment is updated: with a personal token the action posts a new comment each run |

Outputs: `agent-ready`, `answer-ready`, `report-url` (empty for a private scan), `scanned-at`, `regressions` and `fixed`
(comma-separated check ids), `passed`.

## Good to know

- **Cost.** Scans of your [verified domains](https://sagbot.app/dashboard) and their subdomains are free. Other sites,
  preview hosts like `*.pages.dev` or `*.vercel.app` included, get 3 free scans a day, then $0.06 each from your
  balance. Reading the baseline is free.
- **Private scans** (1.2.0 or newer). A normal scan gets a public report page on sagbot.app. `private: true` (`--private true`
  on the command line) keeps it off: on SagBot only your account and SagBot admins see it. $0.085 each, your own domains
  included, always fresh. It is compared with the newest scan of the baseline, your own private one or a public one.
  The pull request comment, the job summary and the log are as visible as your repository: in a public one, anyone can read
  them. Versions of the action before 1.2.0 ignore `private` and scan publicly: check the commit if you pin one.
- **Many scans at once.** The API takes 3 scan requests a minute per account. The High tier, switched on in
  [My credentials](https://sagbot.app/account/credentials), makes it 30 for $0.035 more per new scan, private ones too.
- **Previews behind a login** (Vercel Deployment Protection is on by default) can't be scanned: the scan ends
  incomplete. Scan a public preview, or production after the deploy.
- **Forks.** Pull requests from forks get no secrets: on `pull_request` the action skips with a warning. On any other
  event a missing token fails the job, so a gate can't pass without scanning.
- **One scan per site every 2 minutes.** Right after another scan the action waits for a fresh one once.
- **Previews vs production.** Preview hosts send `X-Robots-Tag: noindex` and point canonical, hreflang and absolute
  links at production. When the scanned host differs from the baseline's, `seo-indexability`, `seo-canonical`,
  `seo-crawlable-links` and `seo-hreflang` aren't compared; they show under "Not compared".
- Regressions count only checks SagBot could decide in both scans; a check it couldn't verify is never a regression.
  When SagBot ran a different number of checks than in the baseline (it added checks), a check failing now that wasn't
  failing before is listed as "new or newly failing" and doesn't fail the job.
- `require` applies on every host: on a preview, `require: seo-indexability` always fails (previews send
  `noindex`). Require host-specific checks only where you scan production.
- `require` can't tell a mistyped id from a passing check (the API returns only failing checks): copy ids from the
  report.
- **`pull_request_target`.** There the action gets your secrets on pull requests from forks, so anyone opening one
  spends your SagBot balance, and a job that builds the fork's code to get a preview URL runs it with your secrets.
  Use `pull_request`, or gate the job behind an approval. Pin the action to a full commit SHA, not `@v1`.
