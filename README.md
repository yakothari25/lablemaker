# Label Studio

A static web version of the product-label workflow in `n6.py` and `lablegenerator.py`. The site generates bilingual labels with nutrition information and Code 128 barcodes in the browser.

## Preview locally

From the directory containing `index.html`, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [localhost:8000](http://127.0.0.1:8000). A static HTTP server is needed for JavaScript modules. The site has no build step or runtime dependencies.

## Load catalog data

The site loads the default product and nutrition Google Sheets on startup. Under **Catalog settings**, replace either CSV export URL or choose downloaded files. Google Sheets links must allow cross-origin browser requests. If the browser cannot read a link, download the corresponding tab as CSV and import it. The app saves successful link settings in local browser storage. CSV file contents stay in the current tab.

The product CSV uses the original column order. The site reads product name, Hindi name, item code, and MRP from columns 1–4, net weight from column 8, and nutrition ID from column 10. The nutrition CSV uses column headers and requires an `ID` column. A row with a blank or unavailable `Energy` value produces no nutrition table. Each selected item can still be edited before printing.

Product matching ignores case and repeated spaces. Select a complete product name from the suggestions or type its full name. Manual edits survive repeated selection of the same product and catalog refreshes. Switching to a different product fills its details. Spreadsheet error placeholders are excluded, and an empty or failed replacement keeps the working catalog available.

Net quantity accepts grams, kilograms, millilitres, litres, and whole pieces, including catalog spellings such as `GR`, `LTR`, and `PIC`. The unit price uses grams, millilitres, or pieces to match the quantity. Missing catalog quantities, prices, and item codes require entry before printing.

## Print over Bluetooth

1. Pair the printer and install its driver or print service so it appears among the device’s printers.
2. Set the label width and height to your actual stock in millimetres. The initial setting is 56 × 76 mm, based on the original renderer’s aspect ratio.
3. Fill the batch fields and choose **Label date format**. **DD/MM/YYYY** is the default, and **MM/YY** displays month and year for both manufacture and use-by dates in the preview and printed labels. Enter the full dates using the date pickers for date validation. Review the prefilled registration information, business details, and additional text. Edit business details and additional text under **Marketer details**.
4. Set the copy count and select **Print labels**. The site prepares one page per requested copy.
5. In the print dialog, select the Bluetooth printer, choose matching stock, set scale to 100%, turn off headers and footers, and leave the dialog’s copy count at one. Run one test label and scan its barcode before printing a batch.

If the printer only works through a vendor app and never appears in the system print dialog, browser printing requires a driver or print service that exposes it to the operating system.

## GitHub Pages

Publish this directory’s site files, including `.nojekyll`, at the root of a GitHub Pages branch. In the repository’s **Settings → Pages**, select **Deploy from a branch**, choose the branch containing the site, and select **/ (root)**. The site reads the configured catalogs from Google Sheets at runtime.

## Regression checks

With Node.js 20 or newer, run `npm ci` and `npm test`. The development dependency provides a DOM for testing startup loading, autofill events, catalog replacement, validation, and print-copy generation. Browser checks are needed for layout and native print behavior.
