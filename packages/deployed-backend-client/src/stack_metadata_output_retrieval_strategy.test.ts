import { describe, it, mock } from 'node:test';
import {
  CloudFormationClient,
  CloudFormationServiceException,
  DescribeStacksCommand,
  GetTemplateSummaryCommand,
} from '@aws-sdk/client-cloudformation';
import { StackMetadataBackendOutputRetrievalStrategy } from './stack_metadata_output_retrieval_strategy.js';
import assert from 'node:assert';
import { MainStackNameResolver } from '@aws-amplify/plugin-types';
import {
  authOutputKey,
  graphqlOutputKey,
} from '@aws-amplify/backend-output-schemas';
import {
  BackendOutputClientError,
  BackendOutputClientErrorType,
} from './backend_output_client_factory.js';

void describe('StackMetadataBackendOutputRetrievalStrategy', () => {
  void describe('fetchBackendOutput', () => {
    void it('throws if stack does not have metadata', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              NoMetadataHere: 'this will fail',
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.METADATA_RETRIEVAL_ERROR,
          'Stack template metadata is not a string',
        ),
      );
    });

    void it('throws if stack does not have outputs', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  NoOutputsHere: 'this will fail',
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.NO_OUTPUTS_FOUND,
          'Stack outputs are undefined',
        ),
      );
    });

    void it('throws if sandbox stack is still in progress', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  StackName: 'testStackName',
                  StackStatus: 'CREATE_IN_PROGRESS',
                  Tags: [
                    {
                      Key: 'amplify:deployment-type',
                      Value: 'sandbox',
                    },
                    {
                      Key: 'created-by',
                      Value: 'amplify',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.DEPLOYMENT_IN_PROGRESS,
          'This sandbox deployment is in progress. Re-run this command once the deployment completes.',
        ),
      );
    });

    void it('throws if branch stack is still in progress', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  StackName: 'testStackName',
                  StackStatus: 'CREATE_IN_PROGRESS',
                  Tags: [
                    {
                      Key: 'amplify:deployment-type',
                      Value: 'branch',
                    },
                    {
                      Key: 'created-by',
                      Value: 'amplify',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.DEPLOYMENT_IN_PROGRESS,
          'This branch deployment is in progress. Re-run this command once the deployment completes.',
        ),
      );
    });

    void it('throws if stack is still in progress - defaults to sandbox', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  StackName: 'testStackName',
                  StackStatus: 'CREATE_IN_PROGRESS',
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(retrievalStrategy.fetchBackendOutput(), {
        message:
          'This sandbox deployment is in progress. Re-run this command once the deployment completes.',
      });
    });

    void it('throws if metadata fails schema validation', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1', // should be number
                  stackOutputs: [{ wrong: 'type' }, 'otherThing'],
                },
              }),
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        (err: { name: string }) => {
          if (err && err.name === 'ZodError') {
            return true;
          }
          return false;
        },
      );
    });

    void it('throws if stack does not exist', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            throw new CloudFormationServiceException({
              $fault: 'client',
              $metadata: {},
              name: 'ValidationError',
              message: 'Stack with id stackThatDoesNotExist does not exist',
            });
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'stackThatDoesNotExist'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.NO_STACK_FOUND,
          'Stack with id stackThatDoesNotExist does not exist',
        ),
      );
    });

    void it('throws if security token is expired', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            throw new CloudFormationServiceException({
              $fault: 'client',
              $metadata: {},
              name: 'ExpiredToken',
              message: 'The security token included in the request is expired',
            });
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'randomStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.CREDENTIALS_ERROR,
          'The security token included in the request is expired',
        ),
      );
    });

    void it('throws if access is denied when getting template summary', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            throw new CloudFormationServiceException({
              $fault: 'client',
              $metadata: {},
              name: 'AccessDenied',
              message:
                'role is not authorized to perform: randomAction on resource: resource-arn because no identity-based policy allows the randomAction action',
            });
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'randomStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.rejects(
        retrievalStrategy.fetchBackendOutput(),
        new BackendOutputClientError(
          BackendOutputClientErrorType.ACCESS_DENIED,
          'role is not authorized to perform: randomAction on resource: resource-arn because no identity-based policy allows the randomAction action',
        ),
      );
    });

    void it('does not throw on missing output', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      await assert.doesNotReject(retrievalStrategy.fetchBackendOutput());
    });

    void it('returns expected BackendOutput', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
                [graphqlOutputKey]: {
                  version: '2',
                  stackOutputs: ['thing1', 'thing2'],
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                    {
                      OutputKey: 'testName2',
                      OutputValue: 'testValue2',
                    },
                    {
                      OutputKey: 'thing1',
                      OutputValue: 'The cat',
                    },
                    {
                      OutputKey: 'thing2',
                      OutputValue: 'in the hat',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      const output = await retrievalStrategy.fetchBackendOutput();
      assert.deepStrictEqual(output, {
        [authOutputKey]: {
          version: '1',
          payload: {
            testName1: 'testValue1',
            testName2: 'testValue2',
          },
        },
        [graphqlOutputKey]: {
          version: '2',
          payload: {
            thing1: 'The cat',
            thing2: 'in the hat',
          },
        },
      });
    });

    void it('returns expected BackendOutput without other stack metadata entries', async () => {
      const cfnClientMock = {
        send: mock.fn((command) => {
          if (command instanceof GetTemplateSummaryCommand) {
            return {
              Metadata: JSON.stringify({
                [authOutputKey]: {
                  version: '1',
                  stackOutputs: ['testName1', 'testName2'],
                },
                [graphqlOutputKey]: {
                  version: '2',
                  stackOutputs: ['thing1', 'thing2'],
                },
                test: 'test',
                testArray: ['element0', 'element1'],
                testObj: {
                  testA: 'testA',
                  testB: 'testB',
                },
              }),
            };
          } else if (command instanceof DescribeStacksCommand) {
            return {
              Stacks: [
                {
                  Outputs: [
                    {
                      OutputKey: 'testName1',
                      OutputValue: 'testValue1',
                    },
                    {
                      OutputKey: 'testName2',
                      OutputValue: 'testValue2',
                    },
                    {
                      OutputKey: 'thing1',
                      OutputValue: 'The cat',
                    },
                    {
                      OutputKey: 'thing2',
                      OutputValue: 'in the hat',
                    },
                  ],
                },
              ],
            };
          }
          assert.fail(`Unknown command ${typeof command}`);
        }),
      } as unknown as CloudFormationClient;

      const stackNameResolverMock: MainStackNameResolver = {
        resolveMainStackName: mock.fn(async () => 'testMainStack'),
      };

      const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
        cfnClientMock,
        stackNameResolverMock,
      );

      const output = await retrievalStrategy.fetchBackendOutput();
      assert.deepStrictEqual(output, {
        [authOutputKey]: {
          version: '1',
          payload: {
            testName1: 'testValue1',
            testName2: 'testValue2',
          },
        },
        [graphqlOutputKey]: {
          version: '2',
          payload: {
            thing1: 'The cat',
            thing2: 'in the hat',
          },
        },
      });
    });
  });
});

/* eslint-disable spellcheck/spell-checker */
/*
 * The expected value below was produced by the zod 3 release (@aws-amplify/deployed-backend-client@1.8.3 with
 * zod@3.25.17) from the root stack metadata and outputs that amplify-backend synthesizes for the
 * data-storage-auth-with-triggers test project, with the CloudFormation references replaced by deployed values.
 * It pins that the zod 4 schemas read what the zod 3 release wrote and return the same backend output.
 */
void describe('StackMetadataBackendOutputRetrievalStrategy compatibility with the zod 3 release', () => {
  void it('reconstructs the same backend output as the zod 3 release', async () => {
    const stackMetadata = {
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
      'AWS::CDK::Metadata': {
        Analytics: 'v2:deflate64:abc',
      },
    };
    const stackOutputs: Record<string, string> = {
      deploymentType: 'branch',
      region: 'us-east-1',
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
      passwordlessOptions: '',
      socialProviders: '["GOOGLE","FACEBOOK","LOGIN_WITH_AMAZON"]',
      oauthCognitoDomain: 'abc123def456.auth.us-east-1.amazoncognito.com',
      oauthScope:
        '["phone","email","openid","profile","aws.cognito.signin.user.admin"]',
      oauthRedirectSignIn: 'https://redirect.com',
      oauthRedirectSignOut: 'https://logout.com',
      oauthResponseType: 'code',
      oauthClientId: '1a2b3c4d5e6f7g8h9i0jklmnop',
      groups: '[{"Editors":{"precedence":0}},{"Admins":{"precedence":1}}]',
      definedFunctions:
        '["amplify-testAppId-testBr-defaultNodeFunctionlambda-ABC123","amplify-testAppId-testBr-onDeletelambda-ABC123","amplify-testAppId-testBr-onUploadlambda-ABC123","amplify-testAppId-testBr-echoFunclambda-ABC123","amplify-testAppId-testBr-handler2lambda-ABC123"]',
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
      storageRegion: 'us-east-1',
      bucketName: 'amplify-testappid-testbr-testnamebucketb4152ad5-abc123',
      buckets:
        '["{\\"name\\":\\"testName\\",\\"bucketName\\":\\"amplify-testappid-testbr-testnamebucketb4152ad5-abc123\\",\\"storageRegion\\":\\"us-east-1\\",\\"paths\\":{\\"public/*\\":{\\"guest\\":[\\"get\\",\\"list\\"],\\"authenticated\\":[\\"get\\",\\"list\\",\\"write\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/*\\":{\\"authenticated\\":[\\"get\\",\\"list\\"],\\"groupsAdmins\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]},\\"protected/${cognito-identity.amazonaws.com:sub}/*\\":{\\"entityidentity\\":[\\"get\\",\\"list\\",\\"write\\",\\"delete\\"]}}}"]',
      futureAuthField: 'written-by-a-newer-construct',
      customOutputs:
        '{"custom": {"apiName": "myRestApi", "nested": {"a": 1}}, "version": "1.4"}',
      CDKInternalOutput: 'ignored',
    };
    const cfnClientMock = {
      send: mock.fn((command) => {
        if (command instanceof GetTemplateSummaryCommand) {
          return { Metadata: JSON.stringify(stackMetadata) };
        }
        if (command instanceof DescribeStacksCommand) {
          return {
            Stacks: [
              {
                StackStatus: 'UPDATE_COMPLETE',
                Outputs: Object.entries(stackOutputs).map(
                  ([outputKey, outputValue]) => ({
                    OutputKey: outputKey,
                    OutputValue: outputValue,
                  }),
                ),
              },
            ],
          };
        }
        assert.fail(`Unknown command ${typeof command}`);
      }),
    } as unknown as CloudFormationClient;
    const stackNameResolverMock: MainStackNameResolver = {
      resolveMainStackName: mock.fn(async () => 'testMainStack'),
    };

    const retrievalStrategy = new StackMetadataBackendOutputRetrievalStrategy(
      cfnClientMock,
      stackNameResolverMock,
    );

    assert.deepStrictEqual(await retrievalStrategy.fetchBackendOutput(), {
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
    });
  });
});
/* eslint-enable spellcheck/spell-checker */
