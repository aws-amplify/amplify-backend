import { defineFunction } from '@aws-amplify/backend';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import path from 'path';
import { fileURLToPath } from 'url';

export const customAPIFunction = defineFunction(
  (scope) => {
    return new NodejsFunction(scope, 'customAPIFunction', {
      entry: path.resolve(fileURLToPath(import.meta.url), '..', 'handler.ts'),
      // Without an explicit runtime, NodejsFunction defaults to Node.js 16 (unless the
      // @aws-cdk/aws-lambda-nodejs:useLatestRuntimeVersion flag is set). Current AWS SDK
      // releases need Node.js 18+ (crypto.getRandomValues), so pin a supported runtime.
      runtime: Runtime.NODEJS_22_X,
      environment: {
        TEST_ENV: 'test env value',
      },
    });
  },
  {
    resourceGroupName: 'data',
  },
);
