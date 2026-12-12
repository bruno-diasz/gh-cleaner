import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebServer } from '../src/server.js';
import { resetDemoStore } from '../src/gh.js';

async function parseNdjson(res) {
  return (await res.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

test('Web API serves dashboard, status, repos, and enforces delete confirmation', async () => {
  resetDemoStore();
  const server = createWebServer({ demo: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. HTML index + SVG favicon
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /GH Cleaner/);

    const favRes = await fetch(`${baseUrl}/favicon.svg`);
    assert.equal(favRes.status, 200);
    assert.match(favRes.headers.get('content-type') || '', /image\/svg\+xml/);

    // 2. Status endpoint
    const statusRes = await fetch(`${baseUrl}/api/status`);
    assert.equal(statusRes.status, 200);
    const status = await statusRes.json();
    assert.equal(status.demo, true);
    assert.equal(status.authenticated, true);

    // 3. Repos endpoint
    const reposRes = await fetch(`${baseUrl}/api/repos`);
    assert.equal(reposRes.status, 200);
    const { repos } = await reposRes.json();
    assert.ok(repos.length > 0);

    const targetRepo = repos[1].nameWithOwner;

    // 4. Delete without confirmation text must be rejected (400)
    const badDelRes = await fetch(`${baseUrl}/api/action/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actionId: 'delete',
        repos: [targetRepo],
        dryRun: false,
        confirmationText: 'wrong',
      }),
    });
    assert.equal(badDelRes.status, 400);

    // 5. Dry-run delete succeeds without confirmation text
    const dryRes = await fetch(`${baseUrl}/api/action/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actionId: 'delete',
        repos: [targetRepo],
        dryRun: true,
      }),
    });
    assert.equal(dryRes.status, 200);
    const dryEvents = await parseNdjson(dryRes);
    assert.equal(dryEvents.find((e) => e.type === 'done').report.succeeded, 1);

    // 6. Real demo delete with APAGAR succeeds
    const delRes = await fetch(`${baseUrl}/api/action/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actionId: 'delete',
        repos: [targetRepo],
        dryRun: false,
        confirmationText: 'APAGAR',
      }),
    });
    assert.equal(delRes.status, 200);
    const delEvents = await parseNdjson(delRes);
    assert.equal(delEvents.find((e) => e.type === 'done').report.succeeded, 1);

    // 7. Device cancel endpoint returns idle state
    const cancelRes = await fetch(`${baseUrl}/api/auth/device/cancel`, { method: 'POST' });
    assert.equal(cancelRes.status, 200);
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.state, 'idle');

    // 8. Static traversal outside public/ is rejected
    const travRes = await fetch(`${baseUrl}/..%2Fpackage.json`);
    assert.ok(travRes.status === 403 || travRes.status === 404);

    // 9. Streaming NDJSON action emits progress events and final done report
    const streamRepos = repos.slice(2, 4).map((r) => r.nameWithOwner);
    const streamRes = await fetch(`${baseUrl}/api/action/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actionId: 'archive',
        repos: streamRepos,
        dryRun: true,
      }),
    });
    assert.equal(streamRes.status, 200);
    const ndjsonLines = await parseNdjson(streamRes);
    const progressEvents = ndjsonLines.filter((e) => e.type === 'progress');
    const doneEvent = ndjsonLines.find((e) => e.type === 'done');
    assert.equal(progressEvents.length, 2);
    assert.equal(progressEvents[0].index, 1);
    assert.equal(progressEvents[1].index, 2);
    assert.equal(doneEvent.report.succeeded, 2);

    // 10. Logout endpoint returns 400 cleanly in demo mode
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
    assert.equal(logoutRes.status, 400);
    const logoutData = await logoutRes.json();
    assert.equal(logoutData.ok, false);

    // 11. Runtime demo toggle switches demo mode off and back on
    const offRes = await fetch(`${baseUrl}/api/demo/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(offRes.status, 200);
    assert.equal((await offRes.json()).demo, false);

    const onRes = await fetch(`${baseUrl}/api/demo/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(onRes.status, 200);
    assert.equal((await onRes.json()).demo, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
