// The exit flow's leave sequence (public/js/ui/matchChrome.js quitMatch, 上游 v0.4.2 extraction).
//
// v0.4.2: `g.leave` already removes the member and clears session.roomCode, so the follow-up `room.leave` is only
// the fallback of a room with no running match (WRONG_PHASE); any other failure keeps the local view for a retry
// instead of clearing it over a seat the server still holds. OFFLINE is this client's own code (net.js), so it
// keeps the remake's local-quit behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { quitMatch } from '../../public/js/ui/matchChrome.js';
import { store, emptyMatch } from '../../public/js/store.js';
import { net } from '../../public/js/net.js';

const original = net.request;
const code = (c) => Object.assign(new Error(c), { code: c });

/** Run quitMatch with a scripted net.request; return the sent types. */
async function run(script) {
  const sent = [];
  net.request = async (t) => {
    sent.push(t);
    const step = script.find((s) => s.t === t);
    if (!step) return {};
    if (step.fail) throw code(step.fail);
    return {};
  };
  // a settlement already arrived: the recordQuit branch stays out of this test (localStorage is not Node's)
  store.set({ room: { code: 'AB12' }, match: { ...emptyMatch(), result: { placement: 1 } } });
  await quitMatch();
  return sent;
}

test('a successful leave sends g.leave only and drops the local view', async () => {
  try {
    const sent = await run([]);
    assert.deepEqual(sent, ['g.leave']);
    assert.equal(store.get().room, null);
    assert.equal(store.get().match.public, null);
  } finally { net.request = original; }
});

test('WRONG_PHASE falls back to room.leave (a room without a running match)', async () => {
  try {
    const sent = await run([{ t: 'g.leave', fail: 'WRONG_PHASE' }]);
    assert.deepEqual(sent, ['g.leave', 'room.leave']);
    assert.equal(store.get().room, null);
  } finally { net.request = original; }
});

test('NOT_IN_ROOM and OFFLINE are an acknowledged departure: no room.leave fallback', async () => {
  try {
    assert.deepEqual(await run([{ t: 'g.leave', fail: 'NOT_IN_ROOM' }]), ['g.leave']);
    assert.equal(store.get().room, null);
    assert.deepEqual(await run([{ t: 'g.leave', fail: 'OFFLINE' }]), ['g.leave']);
    assert.equal(store.get().room, null);
  } finally { net.request = original; }
});

test('any other failure keeps the view: the seat may still be taken', async () => {
  try {
    const sent = await run([{ t: 'g.leave', fail: 'INTERNAL' }]);
    assert.deepEqual(sent, ['g.leave']);
    assert.deepEqual(store.get().room, { code: 'AB12' });
    assert.ok(store.get().match.result);
  } finally { net.request = original; }
});
