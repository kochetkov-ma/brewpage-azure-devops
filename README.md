# brewpage-azure-devops

<p>
<a href="https://github.com/kochetkov-ma/brewpage-azure-devops/actions/workflows/ci.yml"><img height="18" alt="CI" src="https://github.com/kochetkov-ma/brewpage-azure-devops/actions/workflows/ci.yml/badge.svg"></a>
<a href="https://github.com/kochetkov-ma/brewpage-azure-devops/blob/main/LICENSE"><img height="18" alt="License MIT" src="https://img.shields.io/badge/license-MIT-green"></a>
</p>

Azure Pipelines task **Publish to BrewPage**: publish an HTML report, a Markdown page or any file from a pipeline job to [BrewPage](https://brewpage.app) and get the live HTTPS link as an output variable. The Azure DevOps counterpart of the [GitHub Action](https://github.com/kochetkov-ma/brewpage-action).

Visual Studio Marketplace extension: `brewpage.publish-to-brewpage`.

## What it does

A dependency-free Node.js task (Node 20 and Node 24 runners) that sends one file to the BrewPage REST API: HTML and Markdown to `POST /api/html` (JSON body), any other file to `POST /api/files` (multipart). It sets the output variables `link` and `manageUrl`; `manageUrl` and the minted owner token are masked in the log. Every request sends `User-Agent: brewpage-azure-devops/<version> (+https://brewpage.app)`.

## Usage

```yaml
steps:
  - script: npx playwright test --reporter=html
  - task: PublishToBrewPage@1
    name: brewpage
    inputs:
      path: playwright-report/index.html
      visibility: private
      ttl: '7'
  - script: echo "Report: $(brewpage.link)"
```

## Inputs

| Input | Required | Default | Description |
|-------|----------|---------|-------------|
| `path` | yes | | File to publish, relative to the default working directory. Up to 5 MiB. |
| `format` | no | `auto` | `auto` (by extension: `.html`/`.htm` page, `.md`/`.markdown` page, anything else a file), `html`, `markdown` or `file`. |
| `visibility` | no | `private` | `private`: unlisted, anyone who has the link can open it. `public`: listed in the gallery and sitemap, so search engines index it; never publish secrets or personal data there. |
| `ttl` | no | | How many days the publication stays, whole days. Empty uses the BrewPage default. Up to 30 days without an account. |

## Output variables

| Variable | Description |
|----------|-------------|
| `link` | Live HTTPS link, exactly as BrewPage returned it. |
| `manageUrl` | Management link (secret): anyone who has it can edit or delete the publication. |

On HTTP 429 the task fails and prints the `Retry-After` wait. API reference: [brewpage.app/llms.txt](https://brewpage.app/llms.txt).

## Development

```bash
npm test          # node:test, local stub server, no network
npm run package   # npx tfx-cli@0.24.2 -> dist/brewpage.publish-to-brewpage-<version>.vsix
```

Bump the version in `vss-extension.json`, `PublishToBrewPage/task.json` and `package.json` together; a test keeps them equal.

## License

MIT

---

[brewpage-templates](https://github.com/kochetkov-ma/brewpage-templates) has the code of the 27 official templates, one HTML file each, such as games, forms, polls and planners that save what visitors enter.

Also by the author: [Yasna](https://yasna.bot) - a personal AI assistant for work and family in Telegram and MAX.
