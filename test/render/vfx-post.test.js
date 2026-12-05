// test/render/vfx-post.test.js — the HDR accumulation + bloom of the effects layer (render/vfx/post.js, 方案 B): the
// level plumbing (off / 1 / 2, the URL override, the default), the constants' documented ranges, and that switching
// the level OFF leaves no target behind (the off path is the pre-change direct path, bit for bit).
//
// The pixels themselves are checked in the browser (handoff/fx-hdr-bloom/capture-viewer.mjs + measure.py); this file pins
// the parts that decide WHEN the pass runs and what it is allowed to cost.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { POST, FxPost, postFromQuery } from '../../public/js/render/vfx/post.js';
import { OfficialFx } from '../../public/js/render/vfx/system.js';
import { detectDeviceTuning, resolveTuning } from '../../public/js/ui/deviceTuning.js';

describe('post levels', () => {
  test('the URL override: 0/off, 1/lite, 2/full; anything else leaves the device policy alone', () => {
    assert.equal(postFromQuery('?fxpost=0'), 0);
    assert.equal(postFromQuery('?fxpost=off'), 0);
    assert.equal(postFromQuery('?fxpost=1'), 1);
    assert.equal(postFromQuery('?fxpost=lite'), 1);
    assert.equal(postFromQuery('?fxpost=2'), 2);
    assert.equal(postFromQuery('?fxpost=full'), 2);
    assert.equal(postFromQuery('?fxpost=nonsense'), null);
    assert.equal(postFromQuery('?other=1'), null);
    assert.equal(postFromQuery(''), null);
  });

  test('the default is OFF everywhere (owner 2026-11-02): no device profile and no 机型兼容 turns it on', () => {
    // 荣耀旧内核 / Mali → quality low, 30 fps
    assert.equal(detectDeviceTuning({ ua: 'Mozilla/5.0 (Linux; Android 10; HONOR) Chrome/100.0.0.0', gpu: 'mali-g78', webgl2: 'ok' }).fxPost, 0);
    // 小米天玑 → quality medium, 45 fps (used to be 1)
    assert.equal(detectDeviceTuning({ ua: 'Mozilla/5.0 (Linux; Android 13; 2211133C) Chrome/120.0.0.0', gpu: 'mali-g710', webgl2: 'ok' }).fxPost, 0);
    // a desktop → quality high, 60 fps (used to be 2)
    assert.equal(detectDeviceTuning({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0', gpu: 'nvidia', webgl2: 'ok' }).fxPost, 0);
    // the two former down-presses (webgl2 caveat, a 30 fps frame cap) have nothing left to press
    assert.equal(detectDeviceTuning({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0', gpu: 'nvidia', webgl2: 'slow' }).fxPost, 0);
    // 机型兼容: neither 「流畅」 nor 「高清」 may switch it on (`hd` used to force 2)
    const desk = detectDeviceTuning({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0', gpu: 'nvidia', webgl2: 'ok' });
    assert.equal(resolveTuning(desk, 'smooth').fxPost, 0);
    assert.equal(resolveTuning(desk, 'hd').fxPost, 0);
  });

  test('OFF is the old path: no target is built, and a renderer without a context is simply inactive', () => {
    const post = new FxPost({});
    assert.equal(post.level, 0);
    assert.equal(post.active, false, 'level 0 is never active');
    assert.equal(post.setLevel(0), 0);
    assert.equal(post.rt, null);
    assert.equal(post.begin(), false, 'begin() refuses when off: the caller draws straight onto the canvas');
    assert.equal(post.setLevel(7), 0, 'an unknown level means off');
  });

  test('the fx layer owns the switch: OfficialFx.setPost clamps to 0 | 1 | 2 and stores it', () => {
    const ofx = Object.create(OfficialFx.prototype);
    ofx.glr = null;
    assert.equal(ofx.setPost(2), 2);
    assert.equal(ofx.postLevel, 2);
    assert.equal(ofx.setPost(9), 0);
    assert.equal(ofx.setPost(1), 1);
    assert.equal(ofx.postLevel, 1);
  });

  test('the bloom constants stay in the documented ranges (the values REPORT §1.2 / §3 are measured against)', () => {
    assert.ok(POST.threshold > 0.1 && POST.threshold < 0.6, 'threshold: above the dust, below the trail core');
    assert.ok(POST.knee > 0 && POST.knee < 0.4, 'knee: a soft edge, not a hard cut');
    assert.ok(POST.knee < POST.threshold, 'the knee must not reach 0 luminance');
    assert.ok(POST.strength > 0 && POST.strength <= 1, 'strength: a weight, never a blanket exposure');
    assert.ok(POST.blurRadius > 0 && POST.blurRadius <= 3, 'blur radius in destination texels');
    assert.equal(POST.ground, false, 'the ground pass is flat decals: it does not light up');
  });
});
