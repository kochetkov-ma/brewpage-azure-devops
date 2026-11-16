# Publish to BrewPage

Publish an HTML report, a Markdown page or any file from an Azure Pipelines job to [BrewPage](https://brewpage.app) and get a live HTTPS link as an output variable. Share test reports, coverage pages, generated docs and build previews with one step.

- No sign-up and no API key: the task calls the public BrewPage REST API.
- HTML and Markdown become web pages; any other file (image, PDF, archive) is hosted as a file.
- Private by default: unlisted, and anyone who has the link can open it. Choose `public` for pages meant to be found.
- No dependencies: the task is a small Node.js script for the Node 20 and Node 24 task runners.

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
| `manageUrl` | Management link (secret, masked in logs): anyone who has it can edit or delete the publication. Keep it private. |

Reference them from later steps through the step `name`, for example `$(brewpage.link)`, or from later jobs through `dependencies.<job>.outputs['brewpage.link']`.

## Links

- Source and issues: [github.com/kochetkov-ma/brewpage-azure-devops](https://github.com/kochetkov-ma/brewpage-azure-devops)
- API reference: [brewpage.app/llms.txt](https://brewpage.app/llms.txt)
- Other integrations (GitHub Action, MCP server, VS Code): [brewpage.app/integrations](https://brewpage.app/integrations)
- Privacy: [brewpage.app/privacy](https://brewpage.app/privacy)
