import { glob } from 'glob';

const result = await glob('**/*.test.ts', { cwd: 'scripts', absolute: true });

console.log(result.join(' '));
