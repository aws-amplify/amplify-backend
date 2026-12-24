import { BackendOutput } from '@aws-amplify/plugin-types';
import { describe, it, mock } from 'node:test';
import { UnifiedClientConfigGenerator } from './unified_client_config_generator.js';
import assert from 'node:assert';
import {
  UnifiedBackendOutput,
  authOutputKey,
  customOutputKey,
  graphqlOutputKey,
  platformOutputKey,
} from '@aws-amplify/backend-output-schemas';
import { ClientConfig } from './client-config-types/client_config.js';
import { ModelIntrospectionSchemaAdapter } from './model_introspection_schema_adapter.js';
import { AmplifyUserError } from '@aws-amplify/platform-core';
import { ClientConfigContributorFactory } from './client-config-contributor/client_config_contributor_factory.js';
import { S3Client } from '@aws-sdk/client-s3';
import { AmplifyClient } from '@aws-sdk/client-amplify';
import { CloudFormationClient } from '@aws-sdk/client-cloudformation';
import {
  BackendOutputClientError,
  BackendOutputClientErrorType,
} from '@aws-amplify/deployed-backend-client';
const stubClientProvider = {
  getS3Client: () => new S3Client(),
  getAmplifyClient: () => new AmplifyClient(),
  getCloudFormationClient: () => new CloudFormationClient(),
};
void describe('UnifiedClientConfigGenerator', () => {
  void describe('generateClientConfig', () => {
    void it('transforms backend output into client config for V1.4', async () => {
      const groups = [
        {
          ADMINS: {
            precedence: 0,
          },
        },
        {
          EDITORS: {
            precedence: 1,
          },
        },
      ];
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
            groups: JSON.stringify(groups),
          },
        },
        [graphqlOutputKey]: {
          version: '1',
          payload: {
            awsAppsyncApiEndpoint: 'testApiEndpoint',
            awsAppsyncRegion: 'us-east-1',
            awsAppsyncAuthenticationType: 'API_KEY',
            awsAppsyncAdditionalAuthenticationTypes: 'API_KEY',
            awsAppsyncConflictResolutionMode: 'AUTO_MERGE',
            awsAppsyncApiKey: 'testApiKey',
            awsAppsyncApiId: 'testApiId',
            amplifyApiModelSchemaS3Uri: 'testApiSchemaUri',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.4');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
          groups: [
            {
              ADMINS: {
                precedence: 0,
              },
            },
            {
              EDITORS: {
                precedence: 1,
              },
            },
          ],
        },
        data: {
          url: 'testApiEndpoint',
          aws_region: 'us-east-1',
          api_key: 'testApiKey',
          default_authorization_type: 'API_KEY',
          authorization_types: ['API_KEY'],
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1.4',
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('stamps version 1.5 when generating for V1.5', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );
      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.5');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      assert.strictEqual(result.version, '1.5');
    });

    void it('emits notifications.amazon_connect under version 1.5 for a Connect notifications backend (typed v1.5 path)', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        // The backend-notifications factory surfaces its endpoint by serializing a
        // Partial<ClientConfig> into the custom-output payload; the client-config
        // CustomClientConfigContributor merges it into the typed v1.5 output.
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              notifications: {
                amazon_connect: {
                  endpoint:
                    'https://abc123.execute-api.us-east-1.amazonaws.com',
                  aws_region: 'us-east-1',
                },
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );
      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.5');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      assert.deepStrictEqual(result, {
        version: '1.5',
        notifications: {
          amazon_connect: {
            endpoint: 'https://abc123.execute-api.us-east-1.amazonaws.com',
            aws_region: 'us-east-1',
          },
        },
      });
    });

    void it('transforms backend output into client config for V1.3', async () => {
      const groups = [
        {
          ADMINS: {
            precedence: 0,
          },
        },
        {
          EDITORS: {
            precedence: 1,
          },
        },
      ];
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
            groups: JSON.stringify(groups),
          },
        },
        [graphqlOutputKey]: {
          version: '1',
          payload: {
            awsAppsyncApiEndpoint: 'testApiEndpoint',
            awsAppsyncRegion: 'us-east-1',
            awsAppsyncAuthenticationType: 'API_KEY',
            awsAppsyncAdditionalAuthenticationTypes: 'API_KEY',
            awsAppsyncConflictResolutionMode: 'AUTO_MERGE',
            awsAppsyncApiKey: 'testApiKey',
            awsAppsyncApiId: 'testApiId',
            amplifyApiModelSchemaS3Uri: 'testApiSchemaUri',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
          groups: [
            {
              ADMINS: {
                precedence: 0,
              },
            },
            {
              EDITORS: {
                precedence: 1,
              },
            },
          ],
        },
        data: {
          url: 'testApiEndpoint',
          aws_region: 'us-east-1',
          api_key: 'testApiKey',
          default_authorization_type: 'API_KEY',
          authorization_types: ['API_KEY'],
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1.3',
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('transforms backend output into client config for V1.2', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
          },
        },
        [graphqlOutputKey]: {
          version: '1',
          payload: {
            awsAppsyncApiEndpoint: 'testApiEndpoint',
            awsAppsyncRegion: 'us-east-1',
            awsAppsyncAuthenticationType: 'API_KEY',
            awsAppsyncAdditionalAuthenticationTypes: 'API_KEY',
            awsAppsyncConflictResolutionMode: 'AUTO_MERGE',
            awsAppsyncApiKey: 'testApiKey',
            awsAppsyncApiId: 'testApiId',
            amplifyApiModelSchemaS3Uri: 'testApiSchemaUri',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.2');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
        },
        data: {
          url: 'testApiEndpoint',
          aws_region: 'us-east-1',
          api_key: 'testApiKey',
          default_authorization_type: 'API_KEY',
          authorization_types: ['API_KEY'],
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1.2',
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('transforms backend output into client config for V1.1', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
          },
        },
        [graphqlOutputKey]: {
          version: '1',
          payload: {
            awsAppsyncApiEndpoint: 'testApiEndpoint',
            awsAppsyncRegion: 'us-east-1',
            awsAppsyncAuthenticationType: 'API_KEY',
            awsAppsyncAdditionalAuthenticationTypes: 'API_KEY',
            awsAppsyncConflictResolutionMode: 'AUTO_MERGE',
            awsAppsyncApiKey: 'testApiKey',
            awsAppsyncApiId: 'testApiId',
            amplifyApiModelSchemaS3Uri: 'testApiSchemaUri',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.1');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
        },
        data: {
          url: 'testApiEndpoint',
          aws_region: 'us-east-1',
          api_key: 'testApiKey',
          default_authorization_type: 'API_KEY',
          authorization_types: ['API_KEY'],
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1.1',
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('transforms backend output into client config for V1', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
          },
        },
        [graphqlOutputKey]: {
          version: '1',
          payload: {
            awsAppsyncApiEndpoint: 'testApiEndpoint',
            awsAppsyncRegion: 'us-east-1',
            awsAppsyncAuthenticationType: 'API_KEY',
            awsAppsyncAdditionalAuthenticationTypes: 'API_KEY',
            awsAppsyncConflictResolutionMode: 'AUTO_MERGE',
            awsAppsyncApiKey: 'testApiKey',
            awsAppsyncApiId: 'testApiId',
            amplifyApiModelSchemaS3Uri: 'testApiSchemaUri',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              version: '1', // Generating V1 config needs to be defined here as well
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1');
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
        },
        data: {
          url: 'testApiEndpoint',
          aws_region: 'us-east-1',
          api_key: 'testApiKey',
          default_authorization_type: 'API_KEY',
          authorization_types: ['API_KEY'],
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1',
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('can generate client config for apps using custom config of V1', async () => {
      const stubOutput: UnifiedBackendOutput = {
        [platformOutputKey]: {
          version: '1',
          payload: {
            deploymentType: 'branch',
            region: 'us-east-1',
          },
        },
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'us-east-1',
            passwordPolicyMinLength: '8',
            passwordPolicyRequirements:
              '["REQUIRES_NUMBERS","REQUIRES_LOWERCASE","REQUIRES_UPPERCASE"]',
            mfaTypes: '["SMS","TOTP"]',
            mfaConfiguration: 'OPTIONAL',
            verificationMechanisms: '["email","phone_number"]',
            usernameAttributes: '["email"]',
            signupAttributes: '["email"]',
            allowUnauthenticatedIdentities: 'true',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify({
              version: '1', // Uses old configuration
              custom: {
                output1: 'val1',
                output2: 'val2',
              },
            }),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.4'); //Generate with new configuration format
      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      const result = await clientConfigGenerator.generateClientConfig();
      const expectedClientConfig: ClientConfig = {
        auth: {
          user_pool_id: 'testUserPoolId',
          aws_region: 'us-east-1',
          user_pool_client_id: 'testWebClientId',
          identity_pool_id: 'testIdentityPoolId',
          mfa_methods: ['SMS', 'TOTP'],
          standard_required_attributes: ['email'],
          username_attributes: ['email'],
          user_verification_types: ['email', 'phone_number'],
          mfa_configuration: 'OPTIONAL',

          password_policy: {
            min_length: 8,
            require_lowercase: true,
            require_numbers: true,
            require_symbols: false,
            require_uppercase: true,
          },

          unauthenticated_identities_enabled: true,
        },
        custom: {
          output1: 'val1',
          output2: 'val2',
        },
        version: '1.4', // The max version prevails
      };

      assert.deepStrictEqual(result, expectedClientConfig);
    });

    void it('throws user error if there are overlapping values', async () => {
      const customOutputs = {
        auth: { user_pool_id: 'overrideUserPoolId' },
      };
      const stubOutput: UnifiedBackendOutput = {
        [authOutputKey]: {
          version: '1',
          payload: {
            identityPoolId: 'testIdentityPoolId',
            userPoolId: 'testUserPoolId',
            webClientId: 'testWebClientId',
            authRegion: 'testRegion',
          },
        },
        [customOutputKey]: {
          version: '1',
          payload: {
            customOutputs: JSON.stringify(customOutputs),
          },
        },
      };
      const outputRetrieval = mock.fn(async () => stubOutput);
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      mock.method(
        modelSchemaAdapter,
        'getModelIntrospectionSchemaFromS3Uri',
        () => undefined,
      );
      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Duplicated entry with key user_pool_id detected in deployment outputs',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if the stack deployment is currently in progress', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.DEPLOYMENT_IN_PROGRESS,
          'deployment in progress',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );
      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Deployment is currently in progress.',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if the stack does not exist', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.NO_STACK_FOUND,
          'stack does not exist',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );

      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(error.message, 'Stack does not exist.');
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if the stack outputs are undefined', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.NO_OUTPUTS_FOUND,
          'stack outputs are undefined',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );

      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Amplify outputs not found in stack metadata',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if the stack is missing metadata', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.METADATA_RETRIEVAL_ERROR,
          'Stack template metadata is not a string',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.1');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );

      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Stack was not created with Amplify.',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if credentials are expired when getting backend outputs', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.CREDENTIALS_ERROR,
          'token is expired',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );

      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Unable to get backend outputs due to invalid credentials.',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });

    void it('throws user error if access is denied when getting backend outputs', async () => {
      const outputRetrieval = mock.fn(() => {
        throw new BackendOutputClientError(
          BackendOutputClientErrorType.ACCESS_DENIED,
          'access is denied',
        );
      });
      const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
        stubClientProvider,
      );

      const configContributors = new ClientConfigContributorFactory(
        modelSchemaAdapter,
      ).getContributors('1.3');

      const clientConfigGenerator = new UnifiedClientConfigGenerator(
        outputRetrieval,
        configContributors,
      );

      await assert.rejects(
        () => clientConfigGenerator.generateClientConfig(),
        (error: AmplifyUserError) => {
          assert.strictEqual(
            error.message,
            'Unable to get backend outputs due to insufficient permissions.',
          );
          assert.ok(error.resolution);
          return true;
        },
      );
    });
  });
});

/* eslint-disable spellcheck/spell-checker */
/*
 * The expected value below was produced by the zod 3 release (@aws-amplify/client-config@1.11.1 with zod@3.25.17) from the root stack metadata and outputs that amplify-backend synthesizes for the
 * data-storage-auth-with-triggers test project, with the CloudFormation references replaced by deployed values.
 * It pins that the zod 4 schemas read what the zod 3 release wrote and generate the same amplify_outputs.
 */
void describe('UnifiedClientConfigGenerator compatibility with the zod 3 release', () => {
  void it('generates the same client config as the zod 3 release', async () => {
    const backendOutput: BackendOutput = {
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
    const modelSchemaAdapter = new ModelIntrospectionSchemaAdapter(
      stubClientProvider,
    );
    mock.method(
      modelSchemaAdapter,
      'getModelIntrospectionSchemaFromS3Uri',
      () => undefined,
    );
    const clientConfigGenerator = new UnifiedClientConfigGenerator(
      async () => backendOutput,
      new ClientConfigContributorFactory(modelSchemaAdapter).getContributors(
        '1.4',
      ),
    );

    assert.deepStrictEqual(await clientConfigGenerator.generateClientConfig(), {
      auth: {
        user_pool_id: 'us-east-1_AbCdEf123',
        aws_region: 'us-east-1',
        user_pool_client_id: '1a2b3c4d5e6f7g8h9i0jklmnop',
        identity_pool_id: 'us-east-1:01234567-89ab-cdef-0123-456789abcdef',
        mfa_methods: [],
        standard_required_attributes: ['email'],
        username_attributes: ['email'],
        user_verification_types: ['email'],
        groups: [
          {
            Editors: {
              precedence: 0,
            },
          },
          {
            Admins: {
              precedence: 1,
            },
          },
        ],
        mfa_configuration: 'NONE',
        password_policy: {
          min_length: 8,
          require_lowercase: true,
          require_numbers: true,
          require_symbols: true,
          require_uppercase: true,
        },
        oauth: {
          identity_providers: ['GOOGLE', 'FACEBOOK', 'LOGIN_WITH_AMAZON'],
          redirect_sign_in_uri: ['https://redirect.com'],
          redirect_sign_out_uri: ['https://logout.com'],
          response_type: 'code',
          scopes: [
            'phone',
            'email',
            'openid',
            'profile',
            'aws.cognito.signin.user.admin',
          ],
          domain: 'abc123def456.auth.us-east-1.amazoncognito.com',
        },
        unauthenticated_identities_enabled: true,
      },
      data: {
        url: 'https://abcdefghijklmnopqrstuvwxyz.appsync-api.us-east-1.amazonaws.com/graphql',
        aws_region: 'us-east-1',
        api_key: 'da2-abcdefghijklmnopqrstuvwxyz',
        default_authorization_type: 'API_KEY',
        authorization_types: ['AMAZON_COGNITO_USER_POOLS', 'AWS_IAM'],
      },
      storage: {
        aws_region: 'us-east-1',
        bucket_name: 'amplify-testappid-testbr-testnamebucketb4152ad5-abc123',
        buckets: [
          {
            name: 'testName',
            bucket_name:
              'amplify-testappid-testbr-testnamebucketb4152ad5-abc123',
            aws_region: 'us-east-1',
            paths: {
              'public/*': {
                guest: ['get', 'list'],
                authenticated: ['get', 'list', 'write'],
                groupsAdmins: ['get', 'list', 'write', 'delete'],
              },
              'protected/*': {
                authenticated: ['get', 'list'],
                groupsAdmins: ['get', 'list', 'write', 'delete'],
              },
              'protected/${cognito-identity.amazonaws.com:sub}/*': {
                entityidentity: ['get', 'list', 'write', 'delete'],
              },
            },
          },
        ],
      },
      version: '1.4',
      custom: {
        apiName: 'myRestApi',
        nested: {
          a: 1,
        },
      },
    });
  });
});
/* eslint-enable spellcheck/spell-checker */
