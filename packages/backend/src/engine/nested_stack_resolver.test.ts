import { describe, it } from 'node:test';
import { App, CfnWaitConditionHandle, NestedStack, Stack } from 'aws-cdk-lib';
import fs from 'node:fs';
import path from 'node:path';
import { NestedStackResolver } from './nested_stack_resolver.js';
import assert from 'node:assert';
import { AttributionMetadataStorage } from '@aws-amplify/backend-output-storage';
import packageJson from '#package.json';

/**
 * Synthesizes the app that contains the given nested stack and returns the raw
 * template file content that CDK wrote for the nested stack.
 */
const synthesizeNestedStackTemplate = (
  app: App,
  nestedStack: Stack,
): string => {
  new CfnWaitConditionHandle(nestedStack, 'TestResource');
  const assembly = app.synth();
  return fs.readFileSync(
    path.join(assembly.directory, nestedStack.templateFile),
    'utf-8',
  );
};

void describe('NestedStackResolver', () => {
  void describe('getStackFor', () => {
    void it('creates a new nested stack for new resource groups', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const testStack = stackResolver.getStackFor('test');
      const otherStack = stackResolver.getStackFor('other');

      assert.equal(testStack instanceof NestedStack, true);
      assert.equal(otherStack instanceof NestedStack, true);
      assert.notStrictEqual(testStack, otherStack);
    });

    void it('returns cached nested stack for existing resource groups', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const testStack1 = stackResolver.getStackFor('test');
      const testStack2 = stackResolver.getStackFor('test');

      assert.strictEqual(testStack1, testStack2);
    });

    void it('creates a nested stack with suppressTemplateIndentation when set to true', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const testStack = stackResolver.getStackFor('test', true);

      assert.equal(testStack instanceof NestedStack, true);
      const template = synthesizeNestedStackTemplate(app, testStack);
      assert.equal(template.includes('\n'), false);
    });

    void it('creates a nested stack without suppressTemplateIndentation by default', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const testStack = stackResolver.getStackFor('test');

      assert.equal(testStack instanceof NestedStack, true);
      const template = synthesizeNestedStackTemplate(app, testStack);
      assert.equal(template.includes('\n'), true);
    });
  });
  void describe('createCustomStack', () => {
    void it('attaches attribution metadata to stack', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const customStack = stackResolver.createCustomStack('test1');
      const attributionMetadata = JSON.parse(
        customStack.templateOptions.description || '{}',
      );
      assert.equal(attributionMetadata.stackType, 'custom');
      assert.equal(attributionMetadata.createdWith, packageJson.version);
    });

    void it('throws if two custom stacks are created with the same name', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      stackResolver.createCustomStack('test');
      assert.throws(() => stackResolver.createCustomStack('test'));
    });

    void it('creates a custom stack with suppressTemplateIndentation when set to true', () => {
      const app = new App();
      const stack = new Stack(app);
      const stackResolver = new NestedStackResolver(
        stack,
        new AttributionMetadataStorage(),
      );
      const customStack = stackResolver.createCustomStack('test1', true);

      assert.equal(customStack instanceof NestedStack, true);
      const template = synthesizeNestedStackTemplate(app, customStack);
      assert.equal(template.includes('\n'), false);
    });
  });
});
