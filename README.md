# Quotation Maker

An offline quotation maker for Saif Business Service Centre LLC, Fujairah. It produces Word and PDF quotations on the company letterhead for trade licenses, permits, file openings and employment visas.

It is a single HTML page. There is nothing to install and no server.

## Use it

1. Download the repository (**Code → Download ZIP**) and unzip it.
2. Open `Quotation Maker.html` in Chrome or Edge.
3. Choose the type of work, fill in the client and fees, then click **Download Word** or **Print / PDF**.

## Features

- Standard fee lines, subject, opening paragraph and terms for ten types of work, plus a blank one
- Totals calculated automatically, with a warning when a client name or amount is missing
- Activities in English or Arabic
- Long quotations tightened to fit one page where possible
- Saved quotations, your own standard fees, and backup export and import
- Search of past quotations, which can be reused as a new one

## Fees

The starting fees come mostly from 2023–2024 quotations, and the visa renewal fees from 2022. They are not official rates. Check them against current government charges before sending a quotation.

To change them for one computer, edit the lines and click **Use these fees as my standard**. To change them for everyone, edit the `T` table in `Quotation Maker.html`.

## Past quotations (optional)

The search uses a file named `past-quotations.js`, which is not in this repository because it contains client names and prices. Without it, the search shows only quotations saved in the browser.

To build it from a folder of Word quotations, install [Node.js](https://nodejs.org) and run this from the repository folder:

```
node tools/import-past-quotations.js "C:\path\to\quotations"
```

The Word files are only read, never changed. The tool reads `.docx` files, not PDF or Excel, and skips documents whose text does not mention Saif. Running it again replaces the existing `past-quotations.js`.

## Client data

- Saved quotations stay in the browser on the computer where they were made. Nothing is uploaded.
- `.gitignore` keeps `past-quotations.js`, backups, and Word, PDF and Excel files out of Git. Do not force-add them.

## Files

| File | Purpose |
|---|---|
| `Quotation Maker.html` | The whole application, including the letterhead |
| `index.html` | Opens the application when hosted as a website |
| `tools/import-past-quotations.js` | Builds `past-quotations.js` from Word files |
