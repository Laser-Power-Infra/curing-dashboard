## KGP HT Core Transfer Card – data sources

**HT Core Transfer Card sources changed 09-Dec-2026: ERP stock at Kharagpur and the dashboard's own curing data.**
The Drum Register stopped on 28-Nov-2026, so a card read from it was empty while 31 core km stood at Kharagpur.
Do not change any source without the MD's OK.

| # | Source | Used for |
|---|---|---|
| S1 | ERP stock report, godown G0399 "SIOPLAS-4 KGP WIP", items holding "CORE INSULATED" (SFG API table `oracle_894e5742`; the hourly scheduler job posts it and the latest is kept in the settings row `feed.kgpStock`) | Which drums stand at Kharagpur now, and the core km of each item (the section total) |
| S2 | The dashboard's Curing Log, matched by drum no among the rows started on or after the drum's production date | What is printed for the drum: drum no, length, made on (curing start day), status with curing end, Sent mark, Hot Set result, expected ready |
| S3 | The dashboard's drum with the same ERP voucher (Grid entry ID), when the Drum Register has it | Party, prod order, drum size |
| S4 | ERP production orders (`oracle_prod_ord_ag_open_mc`) with the stage lines of the Kharagpur HODs (`input_api`, Kamalesh Sharma / Mukesh Sharma, not marked done); posted by the same hourly job (MD's mapping mail, 09-Dec-2026) | Party and prod order when S3 has none, only if the item has exactly one such open order; otherwise "to confirm" |

- A drum is its ERP stock line (item, drum no, production date). The drum number is only a label: process drum numbers are used again.
- A drum is off the card when it is no longer in ERP stock at Kharagpur. ERP stock whose drum the app has as Sent is one line per item: "to be confirmed by Kuntal · ERP shows x km at Kharagpur; no drum found".
- Section 2 is in order of curing end, drums still in curing last. The card must match the MD's own card of 09-Dec-26 Rev 2 (the test in `lib/transfer-card.test.ts`).
- No Grid table (`grid_production`, `transfer`, `store_issue`, `breakdown`, `workongrid_data`) is read for the card: standing MD rule.
- An item with 0.2 core km or less at Kharagpur is left off.
- FREE STOCK lines and data problems go in a separate mail to the MD (`card.cc`), never on the card.
- Until the first stock feed has arrived the daily run waits; "Generate now" reports the error. A stock older than 3 h is said in the note to the MD.
- The code is `services/transfer-card.ts` (reading) and `lib/transfer-card.ts` (rules). Run time and mail list are rows in the `settings` table (`card.*`).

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
