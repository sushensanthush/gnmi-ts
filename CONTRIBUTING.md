# Contributing

Thanks for helping improve gnmi-ts.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
npm run demo:fake
npm run demo:subscribe
```

## Guidelines

- Keep the public API typed and documented in the README.
- Add tests for protocol, path parsing and streaming behaviour changes.
- Do not commit credentials, certificates or private keys.
- Use TLS in examples for real devices. Plaintext is only for local labs and tests.
- Keep Set support read-only until the safety design is reviewed.
