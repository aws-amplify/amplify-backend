import { z } from 'zod';

const storageAccessActionEnum = z.enum([
  'read',
  'get',
  'list',
  'write',
  'delete',
]);

// Each path only lists the access roles that were configured for it
// (for example `authenticated` alone, or `groupsADMIN`), so every role is optional.
const pathSchema = z.record(
  z.string(),
  z.intersection(
    z.object({
      guest: z.array(storageAccessActionEnum).optional(),
      authenticated: z.array(storageAccessActionEnum).optional(),
      resource: z.array(storageAccessActionEnum).optional(),
    }),
    z.record(z.string(), z.array(storageAccessActionEnum)),
  ),
);

export const bucketSchema = z.object({
  name: z.string(),
  bucketName: z.string(),
  storageRegion: z.string(),
  paths: pathSchema.optional(),
});

export type BucketOutput = z.infer<typeof bucketSchema>;

export const storageOutputSchema = z.object({
  version: z.literal('1'),
  payload: z.object({
    bucketName: z.string(),
    storageRegion: z.string(),
    buckets: z.string().optional(), // JSON serialized array of JSON serialized bucketSchema objects
  }),
});
