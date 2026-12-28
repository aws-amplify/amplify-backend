import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TypedConfigurationFileFactory } from './typed_configuration_file_factory';
import { z } from 'zod';
import { AmplifyError } from '../errors';

void describe('TypedConfigurationFileFactory', () => {
  void it('getInstance should return the same instance for the same fileName', () => {
    const factory = new TypedConfigurationFileFactory();
    const schema = z.object({
      value: z.string(),
    });
    const defaultValue = { value: 'test' };

    const instance1 = factory.getInstance(
      'notices_metadata.json',
      schema,
      defaultValue,
    );
    const instance2 = factory.getInstance(
      'notices_metadata.json',
      schema,
      defaultValue,
    );

    assert.strictEqual(
      instance1,
      instance2,
      'Expected getInstance to return the same instance for the same fileName',
    );
  });

  void it('getInstance should return different instances for different fileNames', () => {
    const factory = new TypedConfigurationFileFactory();
    const schema = z.object({
      value: z.string(),
    });
    const defaultValue = { value: 'test' };

    const instance1 = factory.getInstance(
      'notices_metadata.json',
      schema,
      defaultValue,
    );
    const instance2 = factory.getInstance(
      'notices_acknowledgments.json',
      schema,
      defaultValue,
    );

    assert.notStrictEqual(
      instance1,
      instance2,
      'Expected getInstance to return different instances for different fileNames',
    );
  });

  void it('getInstance should throw if the same fileName is requested with a different schema', () => {
    const factory = new TypedConfigurationFileFactory();
    factory.getInstance(
      'notices_metadata.json',
      z.object({ value: z.string() }),
      { value: 'test' },
    );

    assert.throws(
      () =>
        factory.getInstance(
          'notices_metadata.json',
          z.object({ count: z.number() }),
          { count: 0 },
        ),
      (error: unknown) =>
        AmplifyError.isAmplifyError(error) &&
        error.classification === 'FAULT' &&
        error.name === 'TypedConfigurationFileSchemaMismatchFault',
    );
  });

  void it('getInstance should return a file typed by the schema it was requested with', () => {
    const factory = new TypedConfigurationFileFactory();
    const schema = z.object({ value: z.string() });
    const file = factory.getInstance('notices_metadata.json', schema, {
      value: 'test',
    });
    // compile-time check: the file is typed by the schema's output type, not unknown or any.
    const read: () => Promise<{ value: string }> = file.read;
    const write: (data: { value: string }) => Promise<void> = file.write;
    assert.strictEqual(typeof read, 'function');
    assert.strictEqual(typeof write, 'function');
  });
});
