# Label Studio

A static web version of the product-label workflow in `n6.py` and `lablegenerator.py`. The site generates bilingual labels with nutrition information and Code 128 barcodes in the browser.

## Preview locally

From the workspace root, run `python -m http.server 8000 --bind 127.0.0.1 --directory web` and open [localhost:8000](http://127.0.0.1:8000). A static HTTP server is needed for JavaScript modules. The site has no build step or runtime dependencies.

## Load catalog data

Under **Catalog settings**, load the product and nutrition CSV exports by URL or choose the downloaded files. Google Sheets links must allow cross-origin browser requests. If the browser cannot read a link, download the corresponding tab as CSV and import it. The app saves successful link settings in local browser storage. CSV file contents stay in the current tab.

The product CSV uses the original column order. The site reads product name, Hindi name, item code, and MRP from columns 1–4, net weight from column 8, and nutrition ID from column 10. The nutrition CSV uses column headers and requires an `ID` column. A row with a blank or unavailable `Energy` value produces no nutrition table. Each selected item can still be edited before printing.

## Print over Bluetooth

1. Pair the printer and install its driver or print service so it appears among the device’s printers.
2. Set the label width and height to your actual stock in millimetres. The initial setting is 56 × 76 mm, based on the original renderer’s aspect ratio.
3. Fill the batch and registration fields. Enter business details and any additional label text under **Marketer details**.
4. Set the copy count and select **Print labels**. The site prepares one page per requested copy.
5. In the print dialog, select the Bluetooth printer, choose matching stock, set scale to 100%, turn off headers and footers, and leave the dialog’s copy count at one. Run one test label and scan its barcode before printing a batch.

If the printer only works through a vendor app and never appears in the system print dialog, browser printing requires a driver or print service that exposes it to the operating system.

## GitHub Pages

Publish this directory’s contents, including `.nojekyll`, at the root of a GitHub Pages branch. In the repository’s **Settings → Pages**, select **Deploy from a branch**, choose the branch containing the site, and select **/ (root)**. The original Python files, catalog links, product data, and sample label images are separate from the deployed site.
