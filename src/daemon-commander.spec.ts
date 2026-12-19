/**********************************************************************
 * Copyright (C) 2026 Red Hat, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * SPDX-License-Identifier: Apache-2.0
 ***********************************************************************/

import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { DaemonCommander } from './daemon-commander.js';
import * as util from './util.js';

// needs a unix socket the test can pick, on Windows the daemon uses a fixed named pipe
describe.skipIf(process.platform === 'win32')('pullSecretStore', () => {
  let dir: string;
  let server: Server;
  let commander: DaemonCommander;
  let status: number;
  let body: string;
  let received: { method?: string; url?: string; body: string }[];

  beforeEach(async () => {
    received = [];
    dir = await mkdtemp(join(tmpdir(), 'crc-'));
    const socket = join(dir, 'crc.sock');
    server = createServer((req, res) => {
      let data = '';
      req.on('data', chunk => (data += chunk));
      req.on('end', () => {
        received.push({ method: req.method, url: req.url, body: data });
        res.writeHead(status).end(body);
      });
    });
    await new Promise<void>(resolve => server.listen(socket, resolve));

    vi.spyOn(util, 'isWindows').mockReturnValue(false);
    commander = new DaemonCommander();
    commander['apiPath'] = `http://unix:${socket}:/api`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  test('resolves when the daemon answers 201 Created', async () => {
    status = 201;
    body = '';

    await expect(commander.pullSecretStore('{"auths":{}}')).resolves.toBe('');
    expect(received).toEqual([{ method: 'POST', url: '/api/pull-secret', body: '{"auths":{}}' }]);
  });

  test('rejects with the response body when the daemon fails to store the pull secret', async () => {
    status = 500;
    body = 'empty pull secret';

    await expect(commander.pullSecretStore('')).rejects.toThrow('empty pull secret');
  });
});
