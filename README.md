# Aqzo LinkedIn companion extension

The extension is intentionally a small companion to `https://aqzo.in`, not a second copy of the Aqzo workspace.

## Workflow

1. Open a LinkedIn feed or search page and start a crawl.
2. Stop the crawl and preview the collected hiring posts.
3. Generate outreach drafts using the profile and settings stored in Aqzo.
4. Open the full Aqzo LinkedIn workspace to review, edit, and send drafts.

Profile, recruiter contacts, subscriptions, history, and detailed draft management stay on Aqzo.

## Development

Set `VITE_API_URL` to the deployed Aqzo Lambda URL in `.env`, then run:

```text
https://id7n5pdj467pxh3ae7qkhfpfvy0tjroi.lambda-url.ap-south-1.on.aws
```

```bash
npm run dev
npm run build
```

Load the generated `dist` folder through `chrome://extensions` with Developer mode enabled.

The extension uses Chrome's OAuth flow with a silent first attempt. When the same Google account session used by Aqzo is available, no second account login is needed; an interactive account prompt is used only when Google requires it.
