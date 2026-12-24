import { glob } from 'glob';
import { rename } from 'fs/promises';

/**
 * api-extractor appends '.api.md' to the configured reportFileName, so with
 * reportFileName 'API.md' it writes 'API.md.api.md'. The committed report is
 * 'API.md', so move the generated file over it.
 */
const generatedReports = await glob('packages/*/API.md.api.md');
await Promise.all(
  generatedReports.map((generatedReport) =>
    rename(generatedReport, generatedReport.replace(/\.api\.md$/, '')),
  ),
);
