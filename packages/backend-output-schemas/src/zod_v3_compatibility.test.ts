import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ZodError } from 'zod';
import {
  backendOutputStackMetadataSchema,
  unifiedBackendOutputSchema,
} from './index.js';

/* eslint-disable spellcheck/spell-checker */
/*
 * The expected values in this file were produced by the zod 3 releases
 * (@aws-amplify/backend-output-schemas@1.8.0, @aws-amplify/deployed-backend-client@1.8.3 and
 * @aws-amplify/client-config@1.11.1 with zod@3.25.17) from the root stack metadata and outputs that
 * `amplify-backend` synthesizes for the data-storage-auth-with-triggers test project, with the CloudFormation
 * references replaced by deployed values. They pin that the zod 4 schemas read what the zod 3 release wrote
 * and return the same values.
 */

const stackMetadataWrittenByZodThreeRelease = {
  'AWS::Amplify::Platform': {
    version: '1',
    stackOutputs: ['deploymentType', 'region'],
  },
  'AWS::Amplify::Auth': {
    version: '1',
    stackOutputs: [
      'userPoolId',
      'webClientId',
      'identityPoolId',
      'authRegion',
      'allowUnauthenticatedIdentities',
      'signupAttributes',
      'usernameAttributes',
      'verificationMechanisms',
      'passwordPolicyMinLength',
      'passwordPolicyRequirements',
      'mfaConfiguration',
      'mfaTypes',
      'passwordlessOptions',
      'socialProviders',
      'oauthCognitoDomain',
      'oauthScope',
      'oauthRedirectSignIn',
      'oauthRedirectSignOut',
      'oauthResponseType',
      'oauthClientId',
      'groups',
      'futureAuthField',
    ],
  },
  'AWS::Amplify::Function': {
    version: '1',
    stackOutputs: ['definedFunctions'],
  },
  'AWS::Amplify::GraphQL': {
    version: '1',
    stackOutputs: [
      'awsAppsyncApiId',
      'awsAppsyncApiEndpoint',
      'awsAppsyncAuthenticationType',
      'awsAppsyncRegion',
      'amplifyApiModelSchemaS3Uri',
      'awsAppsyncApiKey',
      'awsAppsyncAdditionalAuthenticationTypes',
    ],
  },
  'AWS::Amplify::Storage': {
    version: '1',
    stackOutputs: ['buckets', 'storageRegion', 'bucketName'],
  },
  'AWS::Amplify::Custom': {
    version: '1',
    stackOutputs: ['customOutputs'],
  },
};

const backendOutputReadByZodThreeRelease = {
  'AWS::Amplify::Platform': {
    version: '1',
    payload: {
      deploymentType: 'branch',
      region: 'us-east-1',
    },
  },
  'AWS::Amplify::Auth': {
    version: '1',
    payload: {
      userPoolId: 'us-east-1_AbCdEf123',
      webClientId: '1a2b3c4d5e6f7g8h9i0jklmnop',
      identityPoolId: 'us-east-1:01234567-89ab-cdef-0123-456789abcdef',
      authRegion: 'us-east-1',
      allowUnauthenticatedIdentities: 'true',
      signupAttributes: '["email"]',
      usernameAttributes: '["email"]',
      verificationMechanisms: '["email"]',
      passwordPolicyMinLength: '8',
      passwordPolicyRequirements:
        '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE","REQUIRES_SYMBOLS"]',
      mfaConfiguration: 'OFF',
      mfaTypes: '[]',
      socialProviders: '["GOOGLE","FACEBOOK","LOGIN_WITH_AMAZON"]',
      oauthCognitoDomain: 'abc123def456.auth.us-east-1.amazoncognito.com',
      oauthScope:
        '["phone","email","openid","profile","aws.cognito.signin.user.admin"]',
      oauthRedirectSignIn: 'https://redirect.com',
      oauthRedirectSignOut: 'https://logout.com',
      oauthResponseType: 'code',
      oauthClientId: '1a2b3c4d5e6f7g8h9i0jklmnop',
      groups: '[{"Editors":{"precedence":0}},{"Admins":{"precedence":1}}]',
      futureAuthField: 'written-by-a-newer-construct',
    },
  },
  'AWS::Amplify::Function': {
    version: '1',
    payload: {
      definedFunctions:
        '["amplify-testAppId-testBr-defaultNodeFunctionlambda-ABC123","amplify-testAppId-testBr-onDeletelambda-ABC123","amplify-testAppId-testBr-onUploadlambda-ABC123","amplify-testAppId-testBr-echoFunclambda-ABC123","amplify-testAppId-testBr-handler2lambda-ABC123"]',
    },
  },
  'AWS::Amplify::GraphQL': {
    version: '1',
    payload: {
      awsAppsyncApiId: 'abcdefghijklmnopqrstuvwxyz',
      awsAppsyncApiEndpoint:
        'https://abcdefghijklmnopqrstuvwxyz.appsync-api.us-east-1.amazonaws.com/graphql',
      awsAppsyncAuthenticationType: 'API_KEY',
      awsAppsyncRegion: 'us-east-1',
      amplifyApiModelSchemaS3Uri:
        's3://amplify-testappid-codegen-bucket/model-schema.graphql',
      awsAppsyncApiKey: 'da2-abcdefghijklmnopqrstuvwxyz',
      awsAppsyncAdditionalAuthenticationTypes:
        'AMAZON_COGNITO_USER_POOLS,AWS_IAM',
    },
  },
  'AWS::Amplify::Storage': {
    version: '1',
    payload: {
      buckets:
        '["{\\"name\\":\\"testName\\",\\"bucketName\\":\\"amplify-testappid-testbr-testnamebucketb4152ad5-abc123\\",\\"storageRegion\\":\\"us-east-1\\",\\"paths\\":{\\"public/*\\":{\\"guest\\":[\\"get\\",\\"list\\"],\\"authenticated\\":[\\"get\\",\\"list\\",\\"write\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/*\\":{\\"authenticated\\":[\\"get\\",\\"list\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/${cognito-identity.amazonaws.com:sub}/*\\":{\\"entityidentity\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]}}}"]',
      storageRegion: 'us-east-1',
      bucketName: 'amplify-testappid-testbr-testnamebucketb4152ad5-abc123',
    },
  },
  'AWS::Amplify::Custom': {
    version: '1',
    payload: {
      customOutputs:
        '{"custom": {"apiName": "myRestApi", "nested": {"a": 1}}, "version": "1.4"}',
    },
  },
};

const unifiedBackendOutputParsedByZodThreeRelease = {
  'AWS::Amplify::Platform': {
    version: '1',
    payload: {
      deploymentType: 'branch',
      region: 'us-east-1',
    },
  },
  'AWS::Amplify::Auth': {
    version: '1',
    payload: {
      authRegion: 'us-east-1',
      userPoolId: 'us-east-1_AbCdEf123',
      webClientId: '1a2b3c4d5e6f7g8h9i0jklmnop',
      identityPoolId: 'us-east-1:01234567-89ab-cdef-0123-456789abcdef',
      allowUnauthenticatedIdentities: 'true',
      usernameAttributes: '["email"]',
      signupAttributes: '["email"]',
      passwordPolicyMinLength: '8',
      passwordPolicyRequirements:
        '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE","REQUIRES_SYMBOLS"]',
      mfaConfiguration: 'OFF',
      mfaTypes: '[]',
      verificationMechanisms: '["email"]',
      socialProviders: '["GOOGLE","FACEBOOK","LOGIN_WITH_AMAZON"]',
      oauthCognitoDomain: 'abc123def456.auth.us-east-1.amazoncognito.com',
      oauthScope:
        '["phone","email","openid","profile","aws.cognito.signin.user.admin"]',
      oauthRedirectSignIn: 'https://redirect.com',
      oauthRedirectSignOut: 'https://logout.com',
      oauthClientId: '1a2b3c4d5e6f7g8h9i0jklmnop',
      oauthResponseType: 'code',
      groups: '[{"Editors":{"precedence":0}},{"Admins":{"precedence":1}}]',
    },
  },
  'AWS::Amplify::GraphQL': {
    version: '1',
    payload: {
      awsAppsyncRegion: 'us-east-1',
      awsAppsyncApiEndpoint:
        'https://abcdefghijklmnopqrstuvwxyz.appsync-api.us-east-1.amazonaws.com/graphql',
      awsAppsyncAuthenticationType: 'API_KEY',
      awsAppsyncAdditionalAuthenticationTypes:
        'AMAZON_COGNITO_USER_POOLS,AWS_IAM',
      awsAppsyncApiKey: 'da2-abcdefghijklmnopqrstuvwxyz',
      awsAppsyncApiId: 'abcdefghijklmnopqrstuvwxyz',
      amplifyApiModelSchemaS3Uri:
        's3://amplify-testappid-codegen-bucket/model-schema.graphql',
    },
  },
  'AWS::Amplify::Storage': {
    version: '1',
    payload: {
      bucketName: 'amplify-testappid-testbr-testnamebucketb4152ad5-abc123',
      storageRegion: 'us-east-1',
      buckets:
        '["{\\"name\\":\\"testName\\",\\"bucketName\\":\\"amplify-testappid-testbr-testnamebucketb4152ad5-abc123\\",\\"storageRegion\\":\\"us-east-1\\",\\"paths\\":{\\"public/*\\":{\\"guest\\":[\\"get\\",\\"list\\"],\\"authenticated\\":[\\"get\\",\\"list\\",\\"write\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/*\\":{\\"authenticated\\":[\\"get\\",\\"list\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/${cognito-identity.amazonaws.com:sub}/*\\":{\\"entityidentity\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]}}}"]',
    },
  },
  'AWS::Amplify::Custom': {
    version: '1',
    payload: {
      customOutputs:
        '{"custom": {"apiName": "myRestApi", "nested": {"a": 1}}, "version": "1.4"}',
    },
  },
  'AWS::Amplify::Function': {
    version: '1',
    payload: {
      definedFunctions:
        '["amplify-testAppId-testBr-defaultNodeFunctionlambda-ABC123","amplify-testAppId-testBr-onDeletelambda-ABC123","amplify-testAppId-testBr-onUploadlambda-ABC123","amplify-testAppId-testBr-echoFunclambda-ABC123","amplify-testAppId-testBr-handler2lambda-ABC123"]',
    },
  },
};

const issuePaths = (parse: () => unknown): string[] => {
  try {
    parse();
  } catch (error) {
    assert.ok(error instanceof ZodError);
    return error.issues.map((issue) => issue.path.join('.'));
  }
  assert.fail('Expected the schema to reject the input');
};

void describe('compatibility with outputs written by the zod 3 release', () => {
  void it('parses stack metadata to the same value as the zod 3 release', () => {
    assert.deepStrictEqual(
      backendOutputStackMetadataSchema.parse(
        stackMetadataWrittenByZodThreeRelease,
      ),
      {
        'AWS::Amplify::Platform': {
          version: '1',
          stackOutputs: ['deploymentType', 'region'],
        },
        'AWS::Amplify::Auth': {
          version: '1',
          stackOutputs: [
            'userPoolId',
            'webClientId',
            'identityPoolId',
            'authRegion',
            'allowUnauthenticatedIdentities',
            'signupAttributes',
            'usernameAttributes',
            'verificationMechanisms',
            'passwordPolicyMinLength',
            'passwordPolicyRequirements',
            'mfaConfiguration',
            'mfaTypes',
            'passwordlessOptions',
            'socialProviders',
            'oauthCognitoDomain',
            'oauthScope',
            'oauthRedirectSignIn',
            'oauthRedirectSignOut',
            'oauthResponseType',
            'oauthClientId',
            'groups',
            'futureAuthField',
          ],
        },
        'AWS::Amplify::Function': {
          version: '1',
          stackOutputs: ['definedFunctions'],
        },
        'AWS::Amplify::GraphQL': {
          version: '1',
          stackOutputs: [
            'awsAppsyncApiId',
            'awsAppsyncApiEndpoint',
            'awsAppsyncAuthenticationType',
            'awsAppsyncRegion',
            'amplifyApiModelSchemaS3Uri',
            'awsAppsyncApiKey',
            'awsAppsyncAdditionalAuthenticationTypes',
          ],
        },
        'AWS::Amplify::Storage': {
          version: '1',
          stackOutputs: ['buckets', 'storageRegion', 'bucketName'],
        },
        'AWS::Amplify::Custom': {
          version: '1',
          stackOutputs: ['customOutputs'],
        },
      },
    );
  });

  void it('parses backend output to the same value as the zod 3 release', () => {
    assert.deepStrictEqual(
      unifiedBackendOutputSchema.parse(backendOutputReadByZodThreeRelease),
      unifiedBackendOutputParsedByZodThreeRelease,
    );
  });

  void it('strips an auth payload field that the schema does not know', () => {
    const parsed = unifiedBackendOutputSchema.parse(
      backendOutputReadByZodThreeRelease,
    );
    assert.strictEqual(
      'futureAuthField' in
        backendOutputReadByZodThreeRelease['AWS::Amplify::Auth'].payload,
      true,
    );
    assert.strictEqual(
      'futureAuthField' in (parsed['AWS::Amplify::Auth']?.payload ?? {}),
      false,
    );
  });

  void it('strips an output entry that the schema does not know', () => {
    assert.deepStrictEqual(
      unifiedBackendOutputSchema.parse({
        'AWS::Amplify::Platform': {
          version: '1',
          payload: {
            deploymentType: 'sandbox',
            region: 'us-west-2',
          },
        },
        'AWS::Amplify::SomethingNew': {
          version: '1',
          payload: {
            a: 'b',
          },
        },
      }),
      {
        'AWS::Amplify::Platform': {
          version: '1',
          payload: {
            deploymentType: 'sandbox',
            region: 'us-west-2',
          },
        },
      },
    );
  });

  void it('accepts a storage payload without the optional buckets field', () => {
    assert.deepStrictEqual(
      unifiedBackendOutputSchema.parse({
        'AWS::Amplify::Storage': {
          version: '1',
          payload: {
            bucketName: 'b',
            storageRegion: 'us-east-1',
          },
        },
      }),
      {
        'AWS::Amplify::Storage': {
          version: '1',
          payload: {
            bucketName: 'b',
            storageRegion: 'us-east-1',
          },
        },
      },
    );
  });

  void it('rejects an output entry with an unknown version', () => {
    assert.deepStrictEqual(
      issuePaths(() =>
        unifiedBackendOutputSchema.parse({
          'AWS::Amplify::Auth': {
            version: '2',
            payload: {
              userPoolId: 'a',
              webClientId: 'b',
              authRegion: 'c',
            },
          },
        }),
      ),
      ['AWS::Amplify::Auth.version'],
    );
  });

  void it('rejects an auth payload that misses required fields', () => {
    assert.deepStrictEqual(
      issuePaths(() =>
        unifiedBackendOutputSchema.parse({
          'AWS::Amplify::Auth': {
            version: '1',
            payload: {
              userPoolId: 'a',
            },
          },
        }),
      ),
      [
        'AWS::Amplify::Auth.payload.authRegion',
        'AWS::Amplify::Auth.payload.webClientId',
        'AWS::Amplify::Auth.payload.identityPoolId',
      ],
    );
  });

  const requiredPayloadFieldsByOutputKey: Record<string, string[]> = {
    'AWS::Amplify::Custom': ['customOutputs'],
    'AWS::Amplify::Function': ['definedFunctions'],
    'AWS::Amplify::GraphQL': [
      'awsAppsyncRegion',
      'awsAppsyncApiEndpoint',
      'awsAppsyncAuthenticationType',
      'awsAppsyncApiId',
      'amplifyApiModelSchemaS3Uri',
    ],
    'AWS::Amplify::Storage': ['bucketName', 'storageRegion'],
    'AWS::Amplify::Platform': ['deploymentType', 'region'],
    'AWS::Amplify::AI::Conversation': ['definedConversationHandlers'],
  };

  for (const [outputKey, requiredFields] of Object.entries(
    requiredPayloadFieldsByOutputKey,
  )) {
    void it(`rejects an empty ${outputKey} payload with the same issue paths`, () => {
      assert.deepStrictEqual(
        issuePaths(() =>
          unifiedBackendOutputSchema.parse({
            [outputKey]: { version: '1', payload: {} },
          }),
        ),
        requiredFields.map((field) => `${outputKey}.payload.${field}`),
      );
    });
  }

  void it('parses an AI conversation output to the same value as the zod 3 release', () => {
    const aiConversationOutput = {
      'AWS::Amplify::AI::Conversation': {
        version: '1',
        payload: { definedConversationHandlers: '["chatHandler"]' },
      },
    };
    assert.deepStrictEqual(
      unifiedBackendOutputSchema.parse(aiConversationOutput),
      aiConversationOutput,
    );
  });

  void it('rejects a payload value that is not a string', () => {
    assert.deepStrictEqual(
      issuePaths(() =>
        unifiedBackendOutputSchema.parse({
          'AWS::Amplify::Platform': {
            version: '1',
            payload: {
              deploymentType: 'sandbox',
              region: 1,
            },
          },
        }),
      ),
      ['AWS::Amplify::Platform.payload.region'],
    );
  });

  void it('strips an unknown field of a stack metadata entry', () => {
    assert.deepStrictEqual(
      backendOutputStackMetadataSchema.parse({
        'AWS::Amplify::Auth': {
          version: '1',
          stackOutputs: ['userPoolId'],
          extra: true,
        },
      }),
      {
        'AWS::Amplify::Auth': {
          version: '1',
          stackOutputs: ['userPoolId'],
        },
      },
    );
  });

  void it('rejects a stack metadata entry without stackOutputs', () => {
    assert.deepStrictEqual(
      issuePaths(() =>
        backendOutputStackMetadataSchema.parse({
          'AWS::Amplify::Auth': {
            version: '1',
          },
        }),
      ),
      ['AWS::Amplify::Auth.stackOutputs'],
    );
  });

  void it('rejects a stack metadata entry with a numeric version', () => {
    assert.deepStrictEqual(
      issuePaths(() =>
        backendOutputStackMetadataSchema.parse({
          'AWS::Amplify::Auth': {
            version: 1,
            stackOutputs: [],
          },
        }),
      ),
      ['AWS::Amplify::Auth.version'],
    );
  });
});
