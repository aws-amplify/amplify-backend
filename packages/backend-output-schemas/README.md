# Description

Contains [zod](https://zod.dev/) schemas for the data that is stored in stack outputs and metadata.
Using zod schemas allows us to generate types for the data as well as validate expected data when reading at runtime.

The schemas are built with zod 4 (`^4.6.6`), which this package installs as its own dependency.
Code that imports these schemas and combines them with its own zod schemas must also use zod `^4.6.6`.
