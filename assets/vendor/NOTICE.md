# Third-party code bundled with Giverny

These files are served from this site so the tools never load code from third parties.

| Library | Version | License | Used for |
|---|---|---|---|
| [PDF.js](https://github.com/mozilla/pdf.js) (`pdfjs/`) | 6.5.438 | Apache-2.0 (see `pdfjs/LICENSE`) | Rendering PDF pages and reading their text |
| [pdf-lib](https://github.com/Hopding/pdf-lib) (`pdf-lib.min.js`) | 1.17.1 | MIT (see `pdf-lib.LICENSE.md`) | Writing the edited PDF |
| [fontkit](https://github.com/foliojs/fontkit) via `@pdf-lib/fontkit` (`fontkit.umd.min.js`) | 1.1.1 | MIT | Embedding TrueType/OpenType fonts |
| [mux.js](https://github.com/videojs/mux.js) (`mux.min.js`) | 6.3.0 | Apache-2.0 (see `mux.LICENSE`) | Repackaging HLS segments into MP4 |
| [Geist](https://github.com/vercel/geist-font) (`Geist-*.woff2`) | latin subset | SIL OFL 1.1 | Built-in font option in the PDF editor |
