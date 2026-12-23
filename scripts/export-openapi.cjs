const fs = require('node:fs');
const { dump } = require('js-yaml');

process.env.JWT_SECRET ??= 'shopnex-openapi-generation-only-not-a-secret';
require('../dist/container');
const { createSwaggerSpec } = require('../dist/config/swagger');
const { v1Routes } = require('../dist/presentation/routes/v1');
const spec = createSwaggerSpec(v1Routes);
fs.writeFileSync('docs/api/openapi.json', JSON.stringify(spec, null, 2) + '\n');
const yaml = dump(spec, { noRefs: true, lineWidth: 100 });
fs.writeFileSync('docs/api/openapi.yaml', yaml);
fs.writeFileSync('docs/openapi.yaml', yaml);
