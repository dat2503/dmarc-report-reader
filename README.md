# DMARC aggregate report reader

[Open the reader](https://dat2503.github.io/dmarc-report-reader/) or open docs/index.html locally. No build, analytics, remote scripts or upload. GitHub Pages serves only docs/.

Reads [RFC 9990](https://www.rfc-editor.org/rfc/rfc9990.html) and common legacy feedback XML. Every record remains separate. Counts are summed with safe integer checks. DMARC pass requires at least one receiver-reported aligned pass. Raw SPF and DKIM results are displayed separately. No DNS lookup, deduplication, provenance verification or full schema validation.

UTF-8 XML, 5 MiB files, 10 MiB expanded or pasted, 5,000 records, fewer than 300,000 opening angle brackets, 512 characters per displayed field. DTDs and non-declaration processing instructions are rejected. Gzip needs DecompressionStream. ZIP is unsupported.

Run npm ci and npm test with Node 22 and Google Chrome installed. To test a deployment run node test.cjs followed by its URL. Tests use synthetic data only.
