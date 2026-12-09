## KGP HT Core Transfer Card – data sources

**HT Core Transfer Card sources changed 08-Dec-2026 – S1, S2, S3 (card), S4 (check panel) – approved by MD.**
Do not change any source without the MD's OK.

| # | Source | Used for |
|---|---|---|
| S1 | Google Sheet "Curing Sheet" › Curing Log | Drum, lot, length, curing times, status, sent date, prod order |
| S2 | Google Sheet "Curing Sheet" › Hot Set Test | The date the drum passed |
| S3 | Google Sheet "HT Cable Core Stock – Daily" › Today | Prod order → party |
| S4 | SFG dashboard ERP data (`STK_MOVEMENT_FY`, `STK_OPENING_FY`) | ERP check panel on `/transfer-card` only, never on the PDF – not built yet |

- The card no longer reads the dashboard's own drum table, the Drum Register or the app's Sent mark. "Sent" = Sent Date filled in the Curing Log.
- The sheets are read at the start of every card run (the daily run and every "Generate now"). The code is `services/transfer-card.ts` (reading) and `lib/transfer-card.ts` (rules, MD Developer Guide v2 §4).
- Run time, mail list, cut-off date and product pattern are rows in the `settings` table (`card.*`).
- The app's Google account (`GOOGLE_TOKEN_JSON`) must be a Viewer on both sheets. S3 is read only once a Prod Order is filled in the Curing Log.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
