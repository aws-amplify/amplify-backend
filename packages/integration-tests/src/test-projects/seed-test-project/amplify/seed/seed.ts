import { createAndSignUpUser, signInUser } from '@aws-amplify/seed';
import * as auth from 'aws-amplify/auth';
import type { Schema } from './../data/resource.js';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/api';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);
const outputFile = path.normalize(
  path.join(dirname, '..', '..', 'amplify_outputs.json'),
);

const outputs = JSON.parse(await readFile(outputFile, { encoding: 'utf8' }));

Amplify.configure(outputs);

const dataClient = generateClient<Schema>();

const username1 = 'testUser@amazon.com';
const randomSuffix = crypto.randomBytes(4).toString('hex');
const password1 = `T3st_Passw0rd*${randomSuffix}`;

const user1 = await createAndSignUpUser({
  username: username1,
  password: password1,
  signInAfterCreation: false,
  signInFlow: 'Password',
});

await signInUser({
  username: username1,
  password: password1,
  signInFlow: user1.signInFlow,
});

let response1 = await dataClient.models.Todo.create(
  {
    content: `Todo list item for ${username1}`,
  },
  {
    authMode: 'userPool',
  },
);
if (response1.errors && response1.errors.length > 0) {
  throw response1.errors;
}

auth.signOut();
