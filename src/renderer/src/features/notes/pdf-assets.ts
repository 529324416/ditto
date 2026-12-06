/**
 * Where pdf.js reads CMaps and standard fonts from.
 *
 * Dev serves `public/pdfjs` over HTTP; the packaged renderer is loaded from
 * `ditto://app/`, so the renderer protocol answers `/pdfjs/...`. A `file://` page
 * uses the `ditto-pdf` scheme registered in main as a fallback.
 */
export function pdfAssetBase(): string {
  return window.location.protocol === 'file:'
    ? 'ditto-pdf://'
    : new URL('pdfjs/', document.baseURI).href
}
