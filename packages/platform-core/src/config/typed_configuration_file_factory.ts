import { ZodSchemaTypedConfigurationFile } from './typed_configuration_file';
import { z } from 'zod';
import { AmplifyFault } from '../errors';

export type TypedConfigurationFile<T> = {
  read: () => Promise<T>;
  write: (data: T) => Promise<void>;
  delete: () => Promise<void>;
};

export type TypedConfigurationFileName =
  | 'notices_metadata.json'
  | 'notices_acknowledgments.json';

/**
 * A cached file together with the schema it was created with.
 * The schema is what ties the file to its content type at runtime.
 */
type CachedTypedConfigurationFile = {
  schema: z.ZodType;
  file: object;
};

/**
 * Narrows a cached file to the content type of the given schema.
 * This holds because a file is only ever created from the schema it is cached with.
 */
const isCachedFileForSchema = <T extends z.ZodTypeAny>(
  cached: CachedTypedConfigurationFile,
  schema: T,
): cached is CachedTypedConfigurationFile & {
  file: TypedConfigurationFile<z.infer<T>>;
} => cached.schema === schema;

/**
 * Instantiates TypedConfigurationFile
 */
export class TypedConfigurationFileFactory {
  private readonly files: Partial<
    Record<TypedConfigurationFileName, CachedTypedConfigurationFile>
  >;

  /**
   * initialized empty map of TypedConfigurationFile;
   */
  constructor() {
    this.files = {};
  }
  /**
   * Returns a TypedConfigurationFile
   */
  getInstance = <T extends z.ZodTypeAny>(
    fileName: TypedConfigurationFileName,
    schema: T,
    defaultValue: z.infer<T>,
  ): TypedConfigurationFile<z.infer<T>> => {
    const cached = this.files[fileName];
    if (cached) {
      if (isCachedFileForSchema(cached, schema)) {
        return cached.file;
      }
      throw new AmplifyFault('TypedConfigurationFileSchemaMismatchFault', {
        message: `Configuration file ${fileName} was already opened with a different schema.`,
        resolution:
          'Request each configuration file with a single schema instance.',
      });
    }

    const file: TypedConfigurationFile<z.infer<T>> =
      new ZodSchemaTypedConfigurationFile(schema, fileName, defaultValue);
    this.files[fileName] = { schema, file };
    return file;
  };
}

export const typedConfigurationFileFactory =
  new TypedConfigurationFileFactory();
