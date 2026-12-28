import { z } from 'zod';

const storageAccessActionEnum = z.enum([
  'read',
  'get',
  'list',
  'write',
  'delete',
]);

const pathSchema = z.record(
  z.string(),
  z.intersection(
    z.object({
      guest: z.array(storageAccessActionEnum),
      authenticated: z.array(storageAccessActionEnum),
      resource: z.array(storageAccessActionEnum),
    }),
    z.record(z.string(), z.array(storageAccessActionEnum)),
  ),
);

// Describes each JSON entry of `buckets` below. It is not used for validation:
// zod 3 ignored the schema passed to `z.string(...)`, so `buckets` was always validated as a plain string.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const bucketSchema = z.object({
  name: z.string(),
  bucketName: z.string(),
  storageRegion: z.string(),
  paths: pathSchema.optional(),
});

export const storageOutputSchema = z.object({
  version: z.literal('1'),
  payload: z.object({
    bucketName: z.string(),
    storageRegion: z.string(),
    buckets: z.string().optional(), // JSON serialized array of JSON serialized bucketSchema entries
  }),
});
