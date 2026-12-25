import { glob } from 'glob';
import { readFile, rm, writeFile } from 'fs/promises';

/**
 * api-extractor appends '.api.md' to the configured reportFileName, so with
 * reportFileName 'API.md' it writes 'API.md.api.md'. The committed report is
 * 'API.md', so move the generated file over it.
 *
 * api-extractor writes CRLF. Most committed reports are CRLF, but some are LF,
 * so keep the line endings of the committed report to avoid diffs that only
 * change line endings.
 */
const generatedReports = await glob('packages/*/API.md.api.md');
await Promise.all(
  generatedReports.map(async (generatedReport) => {
    const report = generatedReport.replace(/\.api\.md$/, '');
    let content = await readFile(generatedReport, 'utf-8');
    const committed = await readFile(report, 'utf-8').catch(() => undefined);
    if (committed !== undefined && !committed.includes('\r\n')) {
      content = content.replace(/\r\n/g, '\n');
    }
    await writeFile(report, content);
    await rm(generatedReport);
  }),
);
