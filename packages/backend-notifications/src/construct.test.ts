// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, it } from 'node:test';
import assert from 'node:assert';
import * as path from 'path';
import { fileURLToPath } from 'node:url';
import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import {
  AmplifyNotifications,
  AmplifyNotificationsInternalProps,
  AmplifyNotificationsProps,
} from './construct.js';

/** An existing (e.g. Connect-managed) Customer Profiles domain to attach to. */
const EXISTING_DOMAIN = 'amazon-connect-amplify';

/** Attach-mode synth: registers object types INTO an existing domain. */
const synth = (
  props: Partial<
    Pick<
      AmplifyNotificationsProps,
      | 'domainName'
      | 'expirationDays'
      | 'instanceAlias'
      | 'apnsChannel'
      | 'fcmChannel'
    >
  > = {},
): { construct: AmplifyNotifications; template: Template } => {
  const stack = new Stack(new App());
  const construct = new AmplifyNotifications(stack, 'notifications', {
    domainName: EXISTING_DOMAIN,
    ...props,
  });
  return { construct, template: Template.fromStack(stack) };
};

/**
 * Create-from-scratch synth: NO domainName, so the construct provisions a new
 * Connect instance + Customer Profiles domain and wires everything into it.
 */
const synthCreate = (
  props: Partial<{
    expirationDays: number;
    instanceAlias: string;
  }> = {},
): { construct: AmplifyNotifications; template: Template } => {
  const stack = new Stack(new App());
  const construct = new AmplifyNotifications(stack, 'notifications', {
    ...props,
  });
  return { construct, template: Template.fromStack(stack) };
};

/** All Lambda asset S3 keys in a template (asset content hash — changes iff the injected asset dir changes). */
const lambdaAssetKeys = (template: Template): string[] =>
  Object.values(template.findResources('AWS::Lambda::Function'))
    .map((res) => res.Properties?.Code?.S3Key)
    .filter((k): k is string => typeof k === 'string')
    .sort();

const assetDir = (name: string): string =>
  path.join(fileURLToPath(new URL('../lib', import.meta.url)), name);

void describe('AmplifyNotifications construct — test-only code-path injection', () => {
  // Exercises the AmplifyNotificationsInternalProps escape hatch (kept off the
  // public props surface). Overriding the pre-bundled asset directory must be
  // honored by the constructor — proven by the synthesized Lambda asset hash
  // changing when a different (real) asset dir is injected.
  void it('honors an injected lambdaCodePath override (internalProps is read, not ignored)', () => {
    const build = (props: AmplifyNotificationsInternalProps): Template => {
      const stack = new Stack(new App());
      new AmplifyNotifications(stack, 'notifications', props);
      return Template.fromStack(stack);
    };

    const baseline = build({ domainName: EXISTING_DOMAIN });
    const overridden = build({
      domainName: EXISTING_DOMAIN,
      // Point the identify-user handler at a DIFFERENT real asset dir; its
      // content hash differs from the default handler-asset, so the injected
      // path must show up as a changed Lambda Code.S3Key.
      lambdaCodePath: assetDir('push-handler-asset'),
    });

    assert.notDeepStrictEqual(
      lambdaAssetKeys(baseline),
      lambdaAssetKeys(overridden),
      'injected lambdaCodePath must change the synthesized Lambda asset',
    );
  });
});

void describe('AmplifyNotifications construct — domain attach', () => {
  void it('does NOT create a Customer Profiles domain (attaches to the existing one)', () => {
    const { construct, template } = synth();
    template.resourceCountIs('AWS::CustomerProfiles::Domain', 0);
    assert.strictEqual(construct.domainName, EXISTING_DOMAIN);
  });

  void it('registers ONLY the AmplifyProfile object type INTO the existing domain (devices live in DDB, not CP)', () => {
    const { template } = synth();
    template.resourceCountIs('AWS::CustomerProfiles::ObjectType', 1);
    template.hasResourceProperties('AWS::CustomerProfiles::ObjectType', {
      ObjectTypeName: 'AmplifyProfile',
      DomainName: EXISTING_DOMAIN,
      AllowProfileCreation: true,
    });
  });

  void it('does NOT register a guest object type (single principalId-keyed profile)', () => {
    const { template } = synth();
    const json = JSON.stringify(template.toJSON());
    assert.ok(
      !json.includes('AmplifyGuestProfile'),
      'AmplifyGuestProfile must be fully removed',
    );
  });

  void it('honors a custom expiration on the object type', () => {
    const { template } = synth({ expirationDays: 90 });
    template.hasResourceProperties('AWS::CustomerProfiles::ObjectType', {
      ObjectTypeName: 'AmplifyProfile',
      ExpirationDays: 90,
    });
  });

  void it('creates the DynamoDB Devices table (PK deviceId, GSI on principalId, native TTL)', () => {
    const { template } = synth();
    template.resourceCountIs('AWS::DynamoDB::Table', 1);
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      KeySchema: [{ AttributeName: 'deviceId', KeyType: 'HASH' }],
      TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({
          IndexName: 'principalId-index',
          KeySchema: [{ AttributeName: 'principalId', KeyType: 'HASH' }],
        }),
      ]),
    });
  });

  void it('does not create a Connect instance in attach mode', () => {
    const { construct, template } = synth();
    template.resourceCountIs('AWS::Connect::Instance', 0);
    assert.strictEqual(construct.createsResources, false);
    assert.strictEqual(construct.connectInstanceId, undefined);
    assert.strictEqual(construct.connectInstanceArn, undefined);
    assert.strictEqual(construct.resources.connectInstance, undefined);
    assert.strictEqual(construct.resources.profilesDomain, undefined);
  });

  void it('scopes the identify Lambda profile:* permissions to the existing domain + its object types', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'profile:PutProfileObject',
              'profile:SearchProfiles',
              'profile:UpdateProfile',
            ],
          }),
        ]),
      }),
    });
    // The Resource ARNs are scoped to THIS domain (and its object-types), never
    // a domains/* wildcard. ARNs synth as Fn::Join arrays whose literal tail is
    // the domain-scoped resource path.
    const json = JSON.stringify(template.toJSON());
    assert.ok(
      json.includes(`:domains/${EXISTING_DOMAIN}`),
      'expected the identify policy to reference the existing domain ARN',
    );
    assert.ok(
      json.includes(`:domains/${EXISTING_DOMAIN}/object-types/*`),
      'expected the identify policy to reference the domain object-types ARN',
    );
    assert.ok(
      !json.includes(':domains/*'),
      'the policy must not use a domains/* wildcard',
    );
  });

  void it('grants the write Lambda least-privilege DynamoDB access (UpdateItem, GetItem, DeleteItem, Query on table + GSI)', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'dynamodb:UpdateItem',
              'dynamodb:GetItem',
              'dynamodb:DeleteItem',
              'dynamodb:Query',
            ],
          }),
        ]),
      }),
    });
    // Never PutItem (register/re-home is an UpdateItem LWW claim).
    const json = JSON.stringify(template.toJSON());
    assert.ok(!json.includes('dynamodb:PutItem'));
    // Scoped to the devices table AND its principalId GSI (Query needs the index).
    assert.ok(json.includes('index/principalId-index'));
  });

  void it('does NOT grant profile:MergeProfiles (merge attack vector removed)', () => {
    const { template } = synth();
    // The guestIdentityId merge path is deleted entirely: no MergeProfiles
    // action and no enforced merge resource ARN anywhere in the template.
    const json = JSON.stringify(template.toJSON());
    assert.ok(
      !json.includes('profile:MergeProfiles'),
      'MergeProfiles must be fully removed',
    );
    assert.ok(
      !json.includes('/profiles/objects/merge'),
      'the enforced merge resource ARN must be removed',
    );
  });
});

void describe('AmplifyNotifications construct — HTTP API', () => {
  void it('authorizes all three write routes with SigV4 (AWS_IAM), no JWT authorizer', () => {
    const { template } = synth();
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    // No JWT authorizer anywhere.
    template.resourceCountIs('AWS::ApiGatewayV2::Authorizer', 0);
    for (const routeKey of [
      'POST /identify-user',
      'POST /register-device',
      'POST /remove-device',
    ]) {
      template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
        RouteKey: routeKey,
        AuthorizationType: 'AWS_IAM',
      });
    }
    const json = JSON.stringify(template.toJSON());
    assert.ok(!json.includes('"JWT"'), 'JWT authorizer must be removed');
  });

  void it('integrates all routes with payload format 1.0 (surfaces cognitoIdentityId)', () => {
    const { template } = synth();
    // Single Lambda integration reused by all three routes, payload format 1.0.
    template.resourceCountIs('AWS::ApiGatewayV2::Integration', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
      PayloadFormatVersion: '1.0',
    });
  });

  void it('exposes the invoke endpoint, route paths, and per-route invoke ARNs', () => {
    const { construct } = synth();
    assert.strictEqual(typeof construct.apiEndpoint, 'string');
    assert.strictEqual(construct.identifyUserPath, '/identify-user');
    assert.strictEqual(construct.registerDevicePath, '/register-device');
    assert.strictEqual(construct.removeDevicePath, '/remove-device');
    assert.strictEqual(construct.routeInvokeArns.length, 3);
    for (const arn of construct.routeInvokeArns) {
      assert.strictEqual(typeof arn, 'string');
    }
    assert.ok(construct.resources.apiFunction);
    assert.ok(construct.resources.httpApi);
    assert.ok(construct.resources.profileObjectType);
    assert.ok(construct.resources.devicesTable);
  });

  void it('surfaces the write-route invoke ARNs as a CfnOutput', () => {
    const { template } = synth();
    template.hasOutput('WriteRouteInvokeArns', {});
  });

  void it('throttles the HTTP API default stage (guest-writable PII endpoint abuse/cost guard)', () => {
    const { template } = synth();
    // The auto-created `$default` stage carries hardcoded default-route
    // throttling (burst 50 / 100 rps) — a fixed cap on the guest-writable
    // SigV4 endpoints. No public prop configures it.
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: {
        ThrottlingBurstLimit: 50,
        ThrottlingRateLimit: 100,
      },
    });
    // The throttle is applied unconditionally (both modes) — verify create mode
    // too so a future refactor can't accidentally gate it on createFromScratch.
    synthCreate().template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: {
        ThrottlingBurstLimit: 50,
        ThrottlingRateLimit: 100,
      },
    });
  });
});

void describe('AmplifyNotifications construct — Devices table removal policy', () => {
  const synthWithDeploymentType = (
    deploymentType: 'sandbox' | 'branch',
  ): Template => {
    const app = new App();
    app.node.setContext('amplify-backend-type', deploymentType);
    const stack = new Stack(app);
    new AmplifyNotifications(stack, 'notifications', {
      domainName: EXISTING_DOMAIN,
    });
    return Template.fromStack(stack);
  };

  void it('DESTROYs the Devices table under a sandbox deployment', () => {
    synthWithDeploymentType('sandbox').hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Delete',
      UpdateReplacePolicy: 'Delete',
    });
  });

  void it('RETAINs the Devices table under a branch deployment', () => {
    synthWithDeploymentType('branch').hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
  });

  void it('RETAINs by default when no deployment type is set (non-sandbox)', () => {
    const { template } = synth();
    template.hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Retain',
    });
  });
});

void describe('AmplifyNotifications construct — Lambda log retention', () => {
  void it('sets a fixed 90-day CloudWatch log retention on the identify + push + guard Lambdas (attach mode; KMS deferred)', () => {
    const { template } = synth();
    // Three explicit log groups (identify + push Lambdas + the attach-mode
    // identity-resolution guard), each retained 90 days. Explicit LogGroups (not
    // the deprecated logRetention prop) means NO extra log-retention
    // custom-resource Lambda is added; the Provider framework Lambda keeps its
    // default group and is not counted here.
    template.resourceCountIs('AWS::Logs::LogGroup', 3);
    template.resourcePropertiesCountIs(
      'AWS::Logs::LogGroup',
      { RetentionInDays: 90 },
      3,
    );
    // Non-sandbox default RETAINs the log groups (mirrors the Devices table) so
    // a teardown never drops logs needed for incident response.
    for (const group of Object.values(
      template.findResources('AWS::Logs::LogGroup'),
    )) {
      assert.strictEqual(group.DeletionPolicy, 'Retain');
    }
    // KMS deferred for preview: no customer-managed key on the log groups.
    const json = JSON.stringify(template.toJSON());
    assert.ok(
      !json.includes('KmsKeyId'),
      'log-group KMS (KmsKeyId) is deferred for preview',
    );
  });

  void it('DESTROYs the Lambda log groups under a sandbox deployment', () => {
    const app = new App();
    app.node.setContext('amplify-backend-type', 'sandbox');
    const stack = new Stack(app);
    new AmplifyNotifications(stack, 'notifications', {
      domainName: EXISTING_DOMAIN,
    });
    const template = Template.fromStack(stack);
    const groups = Object.values(template.findResources('AWS::Logs::LogGroup'));
    assert.strictEqual(groups.length, 3);
    for (const group of groups) {
      assert.strictEqual(group.DeletionPolicy, 'Delete');
    }
  });

  void it('sets 90-day log retention on all three Lambdas in create mode', () => {
    const { template } = synthCreate();
    // identify + push + campaign-association handler each get an explicit
    // retained log group (the custom-resource Provider framework Lambda keeps
    // its default group and is not counted here).
    template.resourceCountIs('AWS::Logs::LogGroup', 3);
    template.resourcePropertiesCountIs(
      'AWS::Logs::LogGroup',
      { RetentionInDays: 90 },
      3,
    );
  });
});

void describe('AmplifyNotifications construct — push path (always provisioned)', () => {
  void it('always provisions a Pinpoint app + push Lambda', () => {
    const { construct, template } = synth();
    template.resourceCountIs('AWS::Pinpoint::App', 1);
    // identify Lambda + push Lambda + the attach-mode identity-resolution guard
    // and its custom-resource Provider framework Lambda.
    template.resourceCountIs('AWS::Lambda::Function', 4);
    assert.ok(construct.resources.pushFunction);
    assert.ok(construct.resources.pushApplication);
    assert.strictEqual(typeof construct.pushFunctionArn, 'string');
    template.hasOutput('PushHandlerFunctionArn', {});
  });

  void it('names the Pinpoint app after the domain', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::Pinpoint::App', {
      Name: `${EXISTING_DOMAIN}-push`,
    });
  });

  void it('grants the push Lambda least-privilege DDB device access + SendMessages', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: 'dynamodb:Query',
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: ['dynamodb:GetItem', 'dynamodb:DeleteItem'],
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: 'mobiletargeting:SendMessages',
          }),
        ]),
      }),
    });
    // The push Lambda no longer reads/deletes devices via Customer Profiles.
    const json = JSON.stringify(template.toJSON());
    assert.ok(!json.includes('profile:ListProfileObjects'));
    assert.ok(!json.includes('profile:DeleteProfileObject'));
  });

  void it('scopes the push Lambda Connect + Q-in-Connect template permissions to wildcards in attach mode (ARNs unknown at synth)', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: 'connect:ListIntegrationAssociations',
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'wisdom:ListMessageTemplates',
              'wisdom:GetMessageTemplate',
              'wisdom:RenderMessageTemplate',
            ],
          }),
        ]),
      }),
    });
    // Attach mode: the instance / knowledge-base ARNs are not known at synth
    // time, so the actions fall back to account/region-scoped wildcards.
    const json = JSON.stringify(template.toJSON());
    assert.ok(json.includes(':instance/*'));
    assert.ok(json.includes(':knowledge-base/*'));
    assert.ok(json.includes(':message-template/*'));
  });

  void it('adds a lambda:InvokeFunction resource policy for the Connect service principals, scoped to this account', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::Lambda::Permission', {
      Action: 'lambda:InvokeFunction',
      Principal: 'connect.amazonaws.com',
      SourceAccount: Match.anyValue(),
    });
    template.hasResourceProperties('AWS::Lambda::Permission', {
      Action: 'lambda:InvokeFunction',
      Principal: 'connect-campaigns.amazonaws.com',
      SourceAccount: Match.anyValue(),
    });
  });

  // ST-007 (M-012): the push-delivery Lambda's invoke permission MUST be scoped
  // to ONLY the two Connect service principals, each account-scoped, with no
  // wildcard/other principal. This is the negative/exhaustiveness counterpart to
  // the positive test above: it enumerates EVERY AWS::Lambda::Permission that
  // targets the push function and proves the set is exactly what we expect.
  void it('grants push-Lambda invoke ONLY to the two account-scoped Connect principals (no wildcard/other principal)', () => {
    const { template } = synth();

    const allPermissions = template.findResources('AWS::Lambda::Permission');

    // A permission targets the push fn iff its FunctionName resolves via a
    // Fn::GetAtt whose logical id references the PushHandlerFn construct.
    const pushPermissions = Object.values(allPermissions).filter((res) => {
      const fnName = res.Properties?.FunctionName;
      const getAtt = fnName?.['Fn::GetAtt'];
      return (
        Array.isArray(getAtt) &&
        typeof getAtt[0] === 'string' &&
        getAtt[0].includes('PushHandlerFn')
      );
    });

    // Exactly two invoke permissions on the push fn — one per Connect principal.
    assert.strictEqual(pushPermissions.length, 2);

    const pushPrincipals = pushPermissions
      .map((res) => res.Properties?.Principal)
      .sort();
    assert.deepStrictEqual(pushPrincipals, [
      'connect-campaigns.amazonaws.com',
      'connect.amazonaws.com',
    ]);

    // Every push-fn permission is lambda:InvokeFunction, account-scoped via
    // SourceAccount, and grants NO wildcard principal.
    for (const res of pushPermissions) {
      const props = res.Properties ?? {};
      assert.strictEqual(props.Action, 'lambda:InvokeFunction');
      assert.notStrictEqual(props.Principal, '*');
      assert.ok(
        props.SourceAccount !== undefined,
        'push-fn invoke permission must set SourceAccount (this-account scoping)',
      );
    }

    // Belt-and-suspenders: NO Lambda::Permission anywhere in the template grants
    // a wildcard principal.
    template.resourcePropertiesCountIs(
      'AWS::Lambda::Permission',
      { Principal: '*' },
      0,
    );
  });

  void it('does NOT set SourceArn on the push-Lambda invoke permission in attach mode (instance ARN unknown at synth)', () => {
    const { template } = synth();
    const pushPermissions = Object.values(
      template.findResources('AWS::Lambda::Permission'),
    ).filter((res) => {
      const getAtt = res.Properties?.FunctionName?.['Fn::GetAtt'];
      return (
        Array.isArray(getAtt) &&
        typeof getAtt[0] === 'string' &&
        getAtt[0].includes('PushHandlerFn')
      );
    });
    assert.strictEqual(pushPermissions.length, 2);
    for (const res of pushPermissions) {
      // Account-scoped only; the instance ARN is not known at synth in attach
      // mode so SourceArn is omitted.
      assert.ok(res.Properties?.SourceAccount !== undefined);
      assert.strictEqual(res.Properties?.SourceArn, undefined);
    }
  });

  void it('sets the devices table + EUM app id env vars on the push Lambda', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          DEVICES_TABLE_NAME: Match.anyValue(),
          EUM_APPLICATION_ID: Match.anyValue(),
        }),
      },
    });
  });
});

void describe('AmplifyNotifications construct — optional push channels', () => {
  const APNS = {
    tokenKey: 'FAKE_P8_KEY_CONTENT_FOR_TESTING',
    tokenKeyId: 'ABC123DEFG',
    teamId: 'DEF456GHIJ',
    bundleId: 'com.example.app',
  };
  const FCM_JSON = '{"type":"service_account","project_id":"example"}';

  void it('configures NO channel when neither apns nor fcm is provided', () => {
    const { construct, template } = synth();
    template.resourceCountIs('AWS::Pinpoint::APNSChannel', 0);
    template.resourceCountIs('AWS::Pinpoint::APNSSandboxChannel', 0);
    template.resourceCountIs('AWS::Pinpoint::GCMChannel', 0);
    assert.strictEqual(construct.resources.apnsChannel, undefined);
    assert.strictEqual(construct.resources.gcmChannel, undefined);
  });

  void it('enables the APNs (production) channel with token auth when apnsChannel is provided', () => {
    const { construct, template } = synth({ apnsChannel: APNS });
    template.resourceCountIs('AWS::Pinpoint::APNSChannel', 1);
    template.resourceCountIs('AWS::Pinpoint::APNSSandboxChannel', 0);
    template.hasResourceProperties('AWS::Pinpoint::APNSChannel', {
      Enabled: true,
      DefaultAuthenticationMethod: 'TOKEN',
      TokenKey: APNS.tokenKey,
      TokenKeyId: APNS.tokenKeyId,
      TeamId: APNS.teamId,
      BundleId: APNS.bundleId,
      ApplicationId: Match.anyValue(),
    });
    assert.ok(construct.resources.apnsChannel);
  });

  void it('enables the APNs SANDBOX channel when apnsChannel.sandbox is true', () => {
    const { template } = synth({
      apnsChannel: { ...APNS, sandbox: true },
    });
    template.resourceCountIs('AWS::Pinpoint::APNSSandboxChannel', 1);
    template.resourceCountIs('AWS::Pinpoint::APNSChannel', 0);
    template.hasResourceProperties('AWS::Pinpoint::APNSSandboxChannel', {
      Enabled: true,
      DefaultAuthenticationMethod: 'TOKEN',
      TokenKey: APNS.tokenKey,
      TokenKeyId: APNS.tokenKeyId,
      TeamId: APNS.teamId,
      BundleId: APNS.bundleId,
    });
  });

  void it('enables the GCM/FCM channel with FCM HTTP v1 (TOKEN + ServiceJson) when fcmChannel is provided', () => {
    const { construct, template } = synth({
      fcmChannel: { serviceJson: FCM_JSON },
    });
    template.resourceCountIs('AWS::Pinpoint::GCMChannel', 1);
    template.hasResourceProperties('AWS::Pinpoint::GCMChannel', {
      Enabled: true,
      DefaultAuthenticationMethod: 'TOKEN',
      ServiceJson: FCM_JSON,
      ApplicationId: Match.anyValue(),
    });
    assert.ok(construct.resources.gcmChannel);
    // FCM v1 only: the legacy server-key path is not used.
    const json = JSON.stringify(template.toJSON());
    assert.ok(!json.includes('ApiKey'));
  });

  void it('enables BOTH channels when apns and fcm are provided together', () => {
    const { template } = synth({
      apnsChannel: APNS,
      fcmChannel: { serviceJson: FCM_JSON },
    });
    template.resourceCountIs('AWS::Pinpoint::APNSChannel', 1);
    template.resourceCountIs('AWS::Pinpoint::GCMChannel', 1);
  });

  void it('points the channels at the construct-created EUM application', () => {
    const { construct, template } = synth({
      apnsChannel: APNS,
      fcmChannel: { serviceJson: FCM_JSON },
    });
    // The channel ApplicationId is a Ref to the same Pinpoint app the push
    // Lambda targets — the channels attach to our own EUM app (logical id
    // derived from the `PushApp` construct id).
    template.hasResourceProperties('AWS::Pinpoint::APNSChannel', {
      ApplicationId: { Ref: Match.stringLikeRegexp('PushApp') },
    });
    template.hasResourceProperties('AWS::Pinpoint::GCMChannel', {
      ApplicationId: { Ref: Match.stringLikeRegexp('PushApp') },
    });
    assert.ok(construct.resources.apnsChannel);
    assert.ok(construct.resources.gcmChannel);
  });
});

void describe('AmplifyNotifications construct — create-from-scratch (default)', () => {
  void it('creates a Connect instance AND a Customer Profiles domain when domainName is omitted', () => {
    const { construct, template } = synthCreate();
    template.resourceCountIs('AWS::Connect::Instance', 1);
    template.resourceCountIs('AWS::CustomerProfiles::Domain', 1);
    assert.strictEqual(construct.createsResources, true);
    assert.ok(construct.resources.connectInstance);
    assert.ok(construct.resources.profilesDomain);
    assert.strictEqual(typeof construct.connectInstanceId, 'string');
    assert.strictEqual(typeof construct.connectInstanceArn, 'string');
  });

  void it('creates a CONNECT_MANAGED instance with inbound + outbound calls, high-volume outbound enabled, and a valid generated alias', () => {
    const { construct, template } = synthCreate();
    template.hasResourceProperties('AWS::Connect::Instance', {
      IdentityManagementType: 'CONNECT_MANAGED',
      Attributes: {
        InboundCalls: true,
        OutboundCalls: true,
        // Enables Outbound Campaigns on the instance, which makes Connect attach
        // the HighVolumeOutboundCommunicationAccess campaigns policy to the
        // instance service-linked role the console's Journey builder relies on.
        HighVolumeOutBound: true,
      },
      InstanceAlias: Match.stringLikeRegexp(
        'amazon-connect-notifications-[0-9a-f]+',
      ),
    });
    // The generated name is deterministic (stable across synths of the same
    // tree) so deploy and delete resolve the identical instance / domain.
    const { construct: again } = synthCreate();
    assert.strictEqual(construct.domainName, again.domainName);
  });

  void it('names the created domain with the same generated stable name (amazon-connect-* prefixed for Connect SLR access) and honors expiration', () => {
    const { construct, template } = synthCreate({ expirationDays: 90 });
    template.hasResourceProperties('AWS::CustomerProfiles::Domain', {
      DomainName: construct.domainName,
      DefaultExpirationDays: 90,
    });
    // The `amazon-connect-` prefix is REQUIRED: the Connect instance's
    // AWS-managed service-linked-role policy only grants profile:* on
    // domains/amazon-connect-*, so a differently-named domain is unreachable by
    // the instance (breaks the console CP feature + Journey segment builder).
    assert.match(
      construct.domainName,
      /^amazon-connect-notifications-[0-9a-f]+$/,
    );
    assert.ok(
      construct.domainName.startsWith('amazon-connect-'),
      'the created domain must be prefixed amazon-connect- for the Connect SLR to access it',
    );
  });

  void it('registers the object type INTO the created domain with an explicit dependency on it', () => {
    const { construct, template } = synthCreate();
    template.resourceCountIs('AWS::CustomerProfiles::ObjectType', 1);
    template.hasResourceProperties('AWS::CustomerProfiles::ObjectType', {
      ObjectTypeName: 'AmplifyProfile',
      DomainName: construct.domainName,
    });

    // The object type must DependsOn the created domain (in-construct ordering
    // — no cross-stack hack): the domain provisions first and is torn down last.
    // The created domain's logical id is derived from its construct id.
    template.hasResource('AWS::CustomerProfiles::ObjectType', {
      Properties: Match.objectLike({ ObjectTypeName: 'AmplifyProfile' }),
      DependsOn: Match.arrayWith([Match.stringLikeRegexp('ProfilesDomain')]),
    });
  });

  void it('allows overriding the instance alias', () => {
    const { template } = synthCreate({ instanceAlias: 'My_Custom Alias!' });
    // Sanitized to lowercase letters/digits + single hyphens, no invalid chars.
    template.hasResourceProperties('AWS::Connect::Instance', {
      InstanceAlias: 'my-custom-alias',
    });
  });

  void it('sanitizes adversarial instance aliases in linear time (ReDoS-safe) — bounded input, long dash runs, mixed junk, d- prefix, length bound', () => {
    // Reads the synthesized CFN InstanceAlias for a given raw alias input.
    const aliasFor = (instanceAlias: string): string => {
      const { template } = synthCreate({ instanceAlias });
      const instances = template.findResources('AWS::Connect::Instance');
      const [instance] = Object.values(instances);
      return instance.Properties.InstanceAlias as string;
    };

    // Long runs of dashes (the polynomial-backtracking risk) collapse to a
    // single interior dash with no leading/trailing dashes.
    assert.strictEqual(aliasFor(`foo${'-'.repeat(120)}bar`), 'foo-bar');
    // Mixed junk / non-ASCII maps to dashes, then collapses + trims.
    assert.strictEqual(aliasFor('  Hello World!! ☕  '), 'hello-world');
    assert.strictEqual(aliasFor('a---b___c...d'), 'a-b-c-d');
    // Pure leading/trailing dash runs are fully stripped; an all-junk input
    // that sanitizes to empty falls back to the default alias.
    assert.strictEqual(aliasFor('---abc---'), 'abc');
    assert.strictEqual(aliasFor('-'.repeat(1000)), 'amplify-notifications');
    assert.strictEqual(aliasFor('!!!'), 'amplify-notifications');
    // Reserved `d-` prefix is guarded with a leading `a`.
    assert.strictEqual(aliasFor('d-secret'), 'ad-secret');
    assert.strictEqual(aliasFor('----d-domain----'), 'ad-domain');
    // Input is length-bounded BEFORE sanitizing (ReDoS / CPU-abuse guard): a
    // pathologically long input is truncated to a safe max, so a token past the
    // cap is dropped and the call still returns instantly.
    assert.strictEqual(aliasFor(`a${'-'.repeat(100000)}b`), 'a');
    // Length bound: capped at 62 chars with no trailing dash left by the slice.
    const long = aliasFor(`${'a-'.repeat(50)}tail`);
    assert.ok(long.length <= 62, `expected <= 62 chars, got ${long.length}`);
    assert.ok(!long.endsWith('-'), 'sanitized alias must not end with a dash');
    assert.match(long, /^[a-z0-9-]+$/);
  });

  void it('exposes create-mode outputs (instance id/arn, domain name)', () => {
    const { template } = synthCreate();
    template.hasOutput('ConnectInstanceId', {});
    template.hasOutput('ConnectInstanceArn', {});
    template.hasOutput('ProfilesDomainName', {});
  });

  void it('still provisions identify + push Lambdas, HTTP API and Pinpoint app in create mode', () => {
    const { template } = synthCreate();
    // identify + push + campaign-association handler + the custom-resource
    // Provider framework Lambda.
    template.resourceCountIs('AWS::Lambda::Function', 4);
    template.resourceCountIs('AWS::Pinpoint::App', 1);
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
  });

  void it('pins the push-Lambda invoke permission to the created Connect instance ARN for the Journey principal ONLY, in create mode (sourceArn confused-deputy guard)', () => {
    const { template } = synthCreate();
    const pushPermissions = Object.values(
      template.findResources('AWS::Lambda::Permission'),
    ).filter((res) => {
      const getAtt = res.Properties?.FunctionName?.['Fn::GetAtt'];
      return (
        Array.isArray(getAtt) &&
        typeof getAtt[0] === 'string' &&
        getAtt[0].includes('PushHandlerFn')
      );
    });
    assert.strictEqual(pushPermissions.length, 2);

    const byPrincipal = new Map(
      pushPermissions.map((res) => [res.Properties?.Principal, res.Properties]),
    );

    // connect.amazonaws.com (Journey Custom-action): CloudTrail confirms it
    // invokes with the CONNECT instance ARN as aws:SourceArn, so we pin it —
    // SourceAccount AND SourceArn (Fn::GetAtt on the created ConnectInstance).
    const journey = byPrincipal.get('connect.amazonaws.com');
    assert.ok(journey?.SourceAccount !== undefined);
    const journeyGetAtt = journey?.SourceArn?.['Fn::GetAtt'];
    assert.ok(
      Array.isArray(journeyGetAtt) &&
        typeof journeyGetAtt[0] === 'string' &&
        journeyGetAtt[0].includes('ConnectInstance'),
      'Journey principal must pin SourceArn to the created Connect instance ARN',
    );

    // connect-campaigns.amazonaws.com (Outbound Campaigns v2): NOT authoritatively
    // documented to invoke with the CONNECT instance ARN as aws:SourceArn, so we
    // deliberately DO NOT pin SourceArn (over-tight pin could break campaign-driven
    // push). Account scoping remains the confused-deputy guard.
    const campaigns = byPrincipal.get('connect-campaigns.amazonaws.com');
    assert.ok(campaigns?.SourceAccount !== undefined);
    assert.strictEqual(
      campaigns?.SourceArn,
      undefined,
      'connect-campaigns principal must NOT pin SourceArn (avoids potential AccessDenied)',
    );
  });

  void it('adds the Outbound Campaigns domain-association custom resource wired to a Provider', () => {
    const { template } = synthCreate();
    template.resourceCountIs('Custom::OutboundCampaignsDomainAssociation', 1);
    // The custom resource carries the instance id / domain / account / region the
    // handler needs, and depends on the created instance + domain.
    template.hasResourceProperties(
      'Custom::OutboundCampaignsDomainAssociation',
      Match.objectLike({ DomainName: Match.anyValue() }),
    );
    template.hasResource(
      'Custom::OutboundCampaignsDomainAssociation',
      Match.objectLike({
        DependsOn: Match.arrayWith([
          Match.stringLikeRegexp('ConnectInstance'),
          Match.stringLikeRegexp('ProfilesDomain'),
        ]),
      }),
    );
  });

  void it('grants the association Lambda least-privilege campaigns + profile + iam permissions', () => {
    const { template } = synthCreate();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'connect-campaigns:StartInstanceOnboardingJob',
              'connect-campaigns:GetInstanceOnboardingJobStatus',
              'connect-campaigns:DeleteInstanceOnboardingJob',
              'connect-campaigns:DeleteConnectInstanceConfig',
              'connect-campaigns:PutConnectInstanceIntegration',
              'connect-campaigns:DeleteConnectInstanceIntegration',
            ],
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: 'connect:DescribeInstance',
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'profile:PutIntegration',
              'profile:DeleteIntegration',
              'profile:GetDomain',
            ],
          }),
          Match.objectLike({
            Effect: 'Allow',
            Action: 'iam:CreateServiceLinkedRole',
            Condition: {
              StringEquals: {
                'iam:AWSServiceName': 'connect-campaigns.amazonaws.com',
              },
            },
          }),
        ]),
      }),
    });
  });

  void it('does NOT add the campaign-association custom resource in attach mode', () => {
    const { template } = synth();
    template.resourceCountIs('Custom::OutboundCampaignsDomainAssociation', 0);
  });

  void it('creates the domain with Identity Resolution EXPLICITLY disabled (create mode)', () => {
    const { template } = synthCreate();
    // Explicit-false (not omission) so the intent is visible in the template
    // and a service-side default flip cannot silently enable profile merging.
    template.hasResourceProperties('AWS::CustomerProfiles::Domain', {
      Matching: { Enabled: false },
      RuleBasedMatching: { Enabled: false },
    });
  });

  void it('does NOT add the identity-resolution guard in create mode (the construct owns the domain)', () => {
    const { template } = synthCreate();
    template.resourceCountIs('Custom::NotificationsIdentityResolutionGuard', 0);
  });

  void it('binds the created domain to the instance as a CTR Customer Profiles integration (create mode)', () => {
    const { template } = synthCreate();
    // Native CFN resource (NOT the association custom resource): the
    // instance-level "Customer Profiles enabled" feature binding the Connect
    // console + Journey segment builder require.
    template.resourceCountIs('AWS::CustomerProfiles::Integration', 1);
    template.hasResourceProperties('AWS::CustomerProfiles::Integration', {
      ObjectTypeName: 'CTR',
      // Uri is the created Connect instance ARN (Fn::GetAtt on the instance).
      Uri: Match.objectLike({
        'Fn::GetAtt': Match.arrayWith([
          Match.stringLikeRegexp('ConnectInstance'),
        ]),
      }),
    });
    // Provisions after — and tears down before — the instance + domain.
    template.hasResource('AWS::CustomerProfiles::Integration', {
      DependsOn: Match.arrayWith([
        Match.stringLikeRegexp('ConnectInstance'),
        Match.stringLikeRegexp('ProfilesDomain'),
      ]),
    });
  });

  void it('does NOT add the CTR Customer Profiles integration in attach mode', () => {
    const { template } = synth();
    template.resourceCountIs('AWS::CustomerProfiles::Integration', 0);
  });

  void it('provisions a MESSAGE_TEMPLATES knowledge base + Q_MESSAGE_TEMPLATES association (create mode)', () => {
    const { template } = synthCreate();
    // Native CFN (no custom resource): the empty message-templates KB the
    // console authoring UI + push Lambda discovery need. Templates themselves
    // stay the marketer's job.
    template.resourceCountIs('AWS::Wisdom::KnowledgeBase', 1);
    template.hasResourceProperties('AWS::Wisdom::KnowledgeBase', {
      KnowledgeBaseType: 'MESSAGE_TEMPLATES',
      // Deterministic name derived from the same base as instance/domain.
      Name: Match.stringLikeRegexp(
        'amazon-connect-notifications-[0-9a-f]+-message-templates',
      ),
    });
    template.resourceCountIs('AWS::Connect::IntegrationAssociation', 1);
    template.hasResourceProperties('AWS::Connect::IntegrationAssociation', {
      IntegrationType: 'Q_MESSAGE_TEMPLATES',
      // Associates the created instance to the created KB (both Fn::GetAtt).
      InstanceId: Match.objectLike({
        'Fn::GetAtt': Match.arrayWith([
          Match.stringLikeRegexp('ConnectInstance'),
        ]),
      }),
      IntegrationArn: Match.objectLike({
        'Fn::GetAtt': Match.arrayWith([
          Match.stringLikeRegexp('MessageTemplatesKb'),
        ]),
      }),
    });
    template.hasResource('AWS::Connect::IntegrationAssociation', {
      DependsOn: Match.arrayWith([
        Match.stringLikeRegexp('ConnectInstance'),
        Match.stringLikeRegexp('MessageTemplatesKb'),
      ]),
    });
  });

  void it('does NOT provision a knowledge base or Q_MESSAGE_TEMPLATES association in attach mode', () => {
    const { template } = synth();
    template.resourceCountIs('AWS::Wisdom::KnowledgeBase', 0);
    template.resourceCountIs('AWS::Connect::IntegrationAssociation', 0);
  });

  void it('scopes the push Lambda Connect + Q-in-Connect template permissions to the created instance + KB (create mode, least-privilege)', () => {
    const { template } = synthCreate();
    // ListIntegrationAssociations is scoped to the created Connect instance ARN.
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Action: 'connect:ListIntegrationAssociations',
            Resource: Match.objectLike({
              'Fn::GetAtt': Match.arrayWith([
                Match.stringLikeRegexp('ConnectInstance'),
              ]),
            }),
          }),
          // The Q in Connect template actions are scoped to the created KB.
          Match.objectLike({
            Effect: 'Allow',
            Action: [
              'wisdom:ListMessageTemplates',
              'wisdom:GetMessageTemplate',
              'wisdom:RenderMessageTemplate',
            ],
            Resource: Match.arrayWith([
              Match.objectLike({
                'Fn::GetAtt': Match.arrayWith([
                  Match.stringLikeRegexp('MessageTemplatesKb'),
                ]),
              }),
            ]),
          }),
        ]),
      }),
    });
    // In create mode NONE of the broad attach-mode wildcards are emitted.
    const json = JSON.stringify(template.toJSON());
    assert.ok(!json.includes(':instance/*'));
    assert.ok(!json.includes(':knowledge-base/*'));
  });

  void it('does NOT create any segment / campaign / journey resources (out of scope)', () => {
    const { template } = synthCreate();
    const json = template.toJSON() as { [key: string]: unknown };
    const resources = json['Resources'] as {
      [id: string]: { [key: string]: unknown };
    };
    const types = Object.values(resources).map((r) => String(r['Type']));
    for (const t of types) {
      // Match CFN campaign/segment/journey resource types (e.g.
      // AWS::Pinpoint::Campaign) — but NOT the `Custom::OutboundCampaigns...`
      // association custom resource, which creates no such CFN resource.
      assert.ok(
        !/::(Campaign|Segment|Journey)/i.test(t),
        `unexpected campaign/segment/journey resource: ${t}`,
      );
    }
  });
});

void describe('AmplifyNotifications construct — Identity Resolution guard (attach mode)', () => {
  void it('adds the deploy-time guard custom resource for the attached domain', () => {
    const { template } = synth();
    template.resourceCountIs('Custom::NotificationsIdentityResolutionGuard', 1);
    template.hasResourceProperties(
      'Custom::NotificationsIdentityResolutionGuard',
      { DomainName: EXISTING_DOMAIN },
    );
  });

  void it('grants the guard Lambda read-only profile:GetDomain on THE attached domain only', () => {
    const { template } = synth();
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'profile:GetDomain',
            Effect: 'Allow',
            Resource: Match.objectLike({
              'Fn::Join': Match.arrayWith([
                Match.arrayWith([`:domains/${EXISTING_DOMAIN}`]),
              ]),
            }),
          }),
        ]),
      }),
    });
  });

  void it('grants the guard Lambda NOTHING that can mutate the domain or read profiles', () => {
    const { template } = synth();
    // The guard's own inline policy must contain exactly one action: GetDomain.
    // Selected by LOGICAL ID rather than by action, because the runtime write
    // Lambda legitimately holds GetDomain too (the Layer C request-path gate).
    const guardPolicies = Object.entries(
      template.findResources('AWS::IAM::Policy'),
    ).filter(([logicalId]) => logicalId.includes('IdentityResolutionGuardFn'));
    assert.strictEqual(
      guardPolicies.length,
      1,
      'expected exactly one inline policy on the guard Lambda role',
    );
    const actions = (
      guardPolicies[0][1].Properties.PolicyDocument.Statement as {
        /* eslint-disable-next-line @typescript-eslint/naming-convention -- IAM policy documents are PascalCase by contract. */
        Action: string | string[];
      }[]
    ).flatMap((s) => (Array.isArray(s.Action) ? s.Action : [s.Action]));
    assert.deepStrictEqual(actions, ['profile:GetDomain']);
  });

  void it('grants the WRITE Lambda read-only profile:GetDomain on THE attached domain for the runtime gate', () => {
    const { template } = synth();
    const apiPolicies = Object.entries(
      template.findResources('AWS::IAM::Policy'),
    ).filter(([logicalId]) => logicalId.includes('ApiFn'));
    assert.strictEqual(
      apiPolicies.length,
      1,
      'expected exactly one inline policy on the write Lambda role',
    );
    const statements = apiPolicies[0][1].Properties.PolicyDocument
      .Statement as {
      /* eslint-disable @typescript-eslint/naming-convention -- IAM policy documents are PascalCase by contract. */
      Action: string | string[];
      Resource: unknown;
      /* eslint-enable @typescript-eslint/naming-convention */
    }[];
    const getDomain = statements.filter((s) =>
      (Array.isArray(s.Action) ? s.Action : [s.Action]).includes(
        'profile:GetDomain',
      ),
    );
    assert.strictEqual(
      getDomain.length,
      1,
      'expected a single dedicated GetDomain statement',
    );
    // Granted ALONE, so the read-only gate cannot be widened by accident, and
    // scoped to the domain itself — GetDomain does not address object types.
    assert.deepStrictEqual(getDomain[0].Action, 'profile:GetDomain');
    assert.ok(
      JSON.stringify(getDomain[0].Resource).includes(
        `:domains/${EXISTING_DOMAIN}`,
      ),
      'GetDomain must be scoped to the attached domain ARN',
    );
  });

  void it('gates the object type, Devices table, both Lambdas, the HTTP API and the Pinpoint app on the guard', () => {
    const { template } = synth();
    const guardLogicalId = Object.keys(
      template.findResources('Custom::NotificationsIdentityResolutionGuard'),
    )[0];
    assert.ok(guardLogicalId, 'guard custom resource not found');

    // Every resource that reads or writes profiles in the customer-owned domain
    // must DependsOn the guard, so CloudFormation holds them until it passes.
    for (const type of [
      'AWS::CustomerProfiles::ObjectType',
      'AWS::DynamoDB::GlobalTable',
      'AWS::DynamoDB::Table',
      'AWS::ApiGatewayV2::Api',
      'AWS::Pinpoint::App',
    ]) {
      for (const [logicalId, resource] of Object.entries(
        template.findResources(type),
      )) {
        const dependsOn = resource.DependsOn as string[] | undefined;
        assert.ok(
          dependsOn?.includes(guardLogicalId),
          `${type} (${logicalId}) must DependsOn the guard, got ${JSON.stringify(dependsOn)}`,
        );
      }
    }

    // Both business Lambdas (identify + push) — but NOT the guard's own handler
    // or the Provider framework Lambda, which must be free to run first.
    const gatedFunctions = Object.values(
      template.findResources('AWS::Lambda::Function'),
    ).filter((fn) =>
      (fn.DependsOn as string[] | undefined)?.includes(guardLogicalId),
    );
    assert.strictEqual(
      gatedFunctions.length,
      2,
      'expected exactly the identify + push Lambdas to be gated on the guard',
    );
  });

  void it('carries the domain name as a property so a domainName change re-runs the check on UPDATE', () => {
    // CloudFormation invokes a custom resource on UPDATE only when its own
    // properties change, so carrying DomainName is what makes re-pointing the
    // construct at a different domain re-run the check (verified end-to-end: the
    // update was refused). A no-change redeploy does NOT re-invoke it — the guard
    // is a deploy-time gate on what this stack attaches to, not a continuous
    // monitor of a domain the customer can reconfigure out-of-band.
    const { template } = synth();
    const [guard] = Object.values(
      template.findResources('Custom::NotificationsIdentityResolutionGuard'),
    );
    assert.strictEqual(guard.Properties.DomainName, EXISTING_DOMAIN);
    assert.ok(guard.Properties.ServiceToken, 'guard needs a ServiceToken');
  });
});
