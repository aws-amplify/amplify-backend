---
'@aws-amplify/backend-cli': patch
'@aws-amplify/platform-core': patch
---

Replace the deprecated `@opentelemetry/sdk-trace-base` with `@opentelemetry/sdk-trace`

The internal `ampx` telemetry tracer no longer reads `OTEL_*` environment variables (for example `OTEL_TRACES_SAMPLER`); its defaults are unchanged.
