# Module library

Sign in and open **Library**, or choose **Open module library** from a course. Select a module to browse its documents.

## Import and read PDFs

1. Open **Import PDF** and choose a PDF of up to 10 MB and 200 pages. You can save the optional source link with the revision.
2. Choose **New document** or select an existing document under **Save PDF as** to keep the PDF as a new revision.
3. Use **Previous page**, **Next page** or **Go to page** to read the selected revision. **Page text** shows selectable text when the PDF contains it. Use **Download original PDF** to retrieve the stored bytes.

Importing identical bytes in the same module opens the existing PDF revision. If you explicitly select a different document as the destination, the app reports a conflict. After a temporary upload interruption, retry the same file to reuse the saved parts. Unfinished uploads stay out of the list. An account can store up to 100 MB across 500 revisions, including up to ten unfinished uploads. Starting a new upload clears unfinished uploads older than 24 hours.

Each revision keeps its original bytes and provenance. The reader counts the actual pages in the selected file. Choosing an older revision opens its own pages and source link. **Remove PDF** asks for confirmation before removing the document and its revisions.

## Search module pages

Choose **Document titles** to filter the catalog, or **Page contents** to search selectable PDF text and saved excerpts in the current module. Both modes ignore accents. Page results quote the saved wording and open the exact revision and original page. OCR excerpts are labeled so you can check them against the original.

When you open an uploaded revision, the browser extracts text with PDF.js and the local API stores a bounded search index. Older uploads become searchable after you open them. A scanned PDF with no selectable text has nothing to index through this workflow. Search reports incomplete results when any revision is unindexed or partially indexed, or more than 30 pages match. You can retry a partial or failed index from the reader. Each revision has limits of 50,000 characters per page and 500,000 characters overall, within a 5 MB account storage limit for the PDF text index.

## Read saved material

The Library also lists saved text from Assistant and connected course folders. It shows original page numbers and identifies OCR-derived text where those fields are available. Folder entries show whether their source is available. When the saved text identifies one indexed file in an explicitly connected folder, choose **Open mapped original** to view the same page. UniLens compares the file with the indexed fingerprint before serving it. If the file changed or is unavailable, the reader reports the problem and can return to the saved text. Mapped originals stay in their folders. See [Assistant setup](ASSISTANT.md) for folder connection and indexing.

**Import PDF folder** copies PDFs from a folder and its subfolders into the selected module after confirmation. A selection can contain up to 3,000 entries and 50 eligible PDFs totaling up to 100 MB. The existing per-file and workspace limits still apply. The app copies one PDF at a time and keeps completed files if you stop. Retry the remaining files or select the same folder again. The Library identifies identical bytes within the module and reuses the saved revision. Folder import copies each PDF basename and contents, and it leaves the source files in place. The picker is available in UniLens desktop and browsers that support directory file inputs. [Directory picker support](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory)

Use **Index new PDF pages** to make the latest saved revisions searchable without opening them one by one. Keep Library open while it processes each PDF locally. Stop at any time and run the index again to continue with the remaining revisions. Completed page text survives a restart. Partial indexes and failures appear in the final counts. Open an individual PDF to review its coverage or retry its text index. Scanned pages may have no selectable text.

The local runner scans up to 3,000 entries and 20 levels below each explicitly selected folder. It skips symbolic links, checks that a PDF stays in the mapped folder while reading it, defers files modified within the last five seconds, and keeps a bounded in-memory fingerprint cache for settled unchanged files that invalidates on modification, replacement, deletion or path-boundary failure. A file replaced during extraction is retried after the unreadable-file cooldown. The Library keeps the previously saved text and its provenance when the original becomes unavailable.

When the local runner stops, it cancels PDF reads and active extraction or OCR. The next run checks the folder again and resumes extraction from the last completed page batch when its cached fingerprint still matches.

In an Assistant answer, choose **Read cited page** or **Read cited excerpt** to open the saved evidence for that module. A page citation opens its original page number even when the saved material contains only part of the document. If the source was removed or cannot be read, the Library shows that the cited material is unavailable.

## Annotate an uploaded revision

Open an uploaded PDF and go to the page you want to annotate. Add a note under **Page annotations**. To attach a quote, expand **Page text**, select text and choose **Use selected text in a note**. To attach an area of the original page, drag with **Select a region on the page**, or enter four percentages using **Set region coordinates**.

Notes stay on the selected revision and page. **Show annotated region** displays a saved area's outline. Editing a note preserves its quote and region. Removing a PDF removes its annotations. The viewer takes the page number from the parsed original. The API validates the coordinate bounds and account ownership and stores the viewer's page anchor. This annotation workflow applies to uploaded PDFs.

## Ask about a PDF selection

In an uploaded revision, select words under **Page text** and choose **Ask about selected text**. You can also draw an area or enter its coordinates under **Page annotations**, then choose **Ask about selected region**. The question panel previews the selectable text it can use. The PDF.js reader uses the positions of whole text runs inside the selected area. The API checks their text against the indexed page. Scans and diagram graphics without selectable text show an explicit status.

Submit a question to the configured Ollama model with cloud features disabled. UniLens checks the selected quotations against the saved text for the current revision and original page before requesting an answer. Successful answers include quotations linked to the open page. The panel reports unmatched selections and unsupported questions. Questions and answers are held in the viewer for the current selection. [Local assistant setup](ASSISTANT.md#local-setup).

### Ask about a diagram or scan

To enable visual questions, set `LOCAL_AI_VISION_MODEL` to an installed Ollama vision model in the ignored `.dev.vars` file. Ollama must report cloud features disabled. Select a region in an uploaded revision, choose **Ask about region image**, and review the preview before submitting your question. UniLens sends the previewed region, the question and its language to the local model. The reader crops the displayed PDF after checking its original fingerprint. The API checks the submitted PNG and its declared page and area against the authorized revision.

The result is a model interpretation with a citation to the selected original page and area. Check the original before relying on labels, equations or diagrams. UniLens keeps the image and answer in the current selection for review. [Ollama vision interface](https://docs.ollama.com/capabilities/vision).

## Translate a PDF page

On an uploaded revision, choose **Show page translation** and select English, German or Vietnamese for the source and target. Choose **Translate page** to translate the indexed text of the current original page through the configured local Ollama model. The reader pairs the translation with the rendered original and stacks the panels on narrow screens. Saved results reopen with the same revision, page and language pair.

The translation keeps recognized notation lines in their source form. It also retains a source line when the model changes its number sequence. The reader labels retained text, uncertainty and partial coverage. Per-page input and generation limits can shorten long pages.

On an image-only page, choose **Preview scanned page** to inspect the image and **Recognize page text locally** to send that bounded image to Ollama. This step uses `glm-ocr:latest` and requires cloud features to be disabled. Choose **Translate page** separately once the text is ready. Translations based on OCR carry an uncertainty notice in the reader and PDF export. Check the original closely when the page contains handwriting, equations, or small text.

## Export translated PDF pages

From a saved page translation, choose **Export translated PDF pages**. Choose a range of up to eight consecutive original pages and prepare the preview. UniLens includes the saved translations for the current revision and language pair. The preview lists skipped or unreadable pages, and preparing it never requests a translation.

Choose **Print or save PDF**, then select **Save as PDF** in the browser's print dialog. Each section identifies the document revision and original page. The export keeps the page's graphics, layout and equations in a bounded-resolution image. Translated text is selectable and continues on additional sheets as needed. Partial or uncertain coverage and preserved notation are labeled in the PDF.

## Storage and recovery

Uploaded bytes stay in the account's existing local database on the web runtime, or in content-addressed managed files (`files/<2-hex>/<sha256>.pdf`) inside the desktop workspace directory after upload verification. The upload uses bounded parts and completes after the API verifies the part lengths and file fingerprint. Legacy SQLite-stored PDFs remain readable in desktop workspaces. The browser uses PDF.js to read the pages and does not run interactive PDF actions. Private library responses stay out of the offline shell cache.

Full verified database backups retain uploaded PDF bytes (both SQLite parts and managed desktop `files/`), annotations and search text. The check compares original fingerprints on restore and rejects missing, tampered or unexpected files. To restore mapped originals, retain the original folders separately and reconnect them on the new machine. The Settings record export covers academic records and has no PDF attachments. [Recovery and local updates](RECOVERY_AND_UPDATES.md).
