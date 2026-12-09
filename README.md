## KGP HT Core Transfer Card – data sources

**HT Core Transfer Card sources changed 09-Dec-2026 (fix spec of that day): the Drum Register and the dashboard's own curing data.**
Do not change any source without the MD's OK.

| # | Source | Used for |
|---|---|---|
| S1 | Google Sheet "Sioplas Drum Stock & Curing" › Drum Register (rows of Sioplas 4 whose item holds "CORE INSULATED") | Which drums exist (Grid entry ID), party, prod order, core, drum no and size, length, Stock status as it is now |
| S2 | The dashboard's database, joined on the Grid entry ID | Sent mark, Hot Set result and time, curing start, expected ready |
| S3 | ERP stock at Kharagpur (old scheduler rule: made − ILTI issued from the WIP godown) | **Not connected**: `erpKharagpurStock()` in `services/transfer-card.ts` is a stub, so the register's Stock status decides. Its comment says which SFG API tables can and cannot feed it |

- A drum is its Grid entry ID. The drum number is only a label: process drum numbers are used again.
- A drum is off the card when the register says Consumed or the app has it as Sent (and, once S3 is connected, when ERP shows it transferred).
- FREE STOCK lines and data problems go in a separate mail to the MD (`card.cc`), never on the card.
- The register is read at the start of every card run (the daily run and every "Generate now"), read only. The code is `services/transfer-card.ts` (reading) and `lib/transfer-card.ts` (rules).
- Run time and mail list are rows in the `settings` table (`card.*`). `card.cutoffDate` and `card.productPattern` are no longer read.
- The app's Google account (`GOOGLE_TOKEN_JSON`) must be a Viewer on the drum sheet.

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
