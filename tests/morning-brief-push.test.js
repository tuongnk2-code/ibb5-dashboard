import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { morningBriefPushDecision } from '../js/phonePushModel.js';

const at = iso => Date.parse(iso);
const staff = { id: 's', role: 'staff', acc: 'DNG.ManLM3' }, manager = { id: 'm', role: 'manager', acc: '' };

test('brief push: once per device per day, at the role time, before noon (Sunday included), not CTV/outside roster', () => {
  // 15/12/2026 là thứ Ba.
  assert.equal(morningBriefPushDecision({}, staff, at('2026-12-15T07:44:00+07:00')), null);
  const d = morningBriefPushDecision({}, staff, at('2026-12-15T07:45:00+07:00'));
  const lead = { id: 'l', role: 'lead', acc: 'DNG.Vypv' };
  assert.equal(morningBriefPushDecision({}, lead, at('2026-12-15T07:59:00+07:00')), null);
  assert.ok(morningBriefPushDecision({}, lead, at('2026-12-15T08:00:00+07:00')));
  assert.equal(d.payload.kind, 'brief'); assert.equal(d.update.last_brief_day, '2026-12-15');
  assert.doesNotMatch(d.payload.body, /\d/); // không lộ số liệu trên màn hình khóa
  assert.equal(morningBriefPushDecision({ last_brief_day: '2026-12-15' }, staff, at('2026-12-15T09:00:00+07:00')), null);
  assert.equal(morningBriefPushDecision({}, manager, at('2026-12-15T08:30:00+07:00')), null);
  assert.ok(morningBriefPushDecision({}, manager, at('2026-12-15T08:45:00+07:00')));
  assert.equal(morningBriefPushDecision({}, staff, at('2026-12-15T12:00:00+07:00')), null);
  assert.ok(morningBriefPushDecision({}, staff, at('2026-12-20T08:30:00+07:00'))); // Chủ nhật vẫn gửi
  assert.equal(morningBriefPushDecision({}, { ...staff, role: 'ctv' }, at('2026-12-15T08:30:00+07:00')), null);
  assert.equal(morningBriefPushDecision({}, { ...staff, acc: 'DNG.KhongCo' }, at('2026-12-15T08:30:00+07:00')), null);
});

test('service worker: brief notification keeps the badge, tap opens the brief', async () => {
  const handlers = {}, notifications = [], messages = [], opened = []; let badge = 5, clients = [{ url: 'https://ibb5.test/', focus: async () => {}, postMessage: m => messages.push(m) }];
  const self = { location: { origin: 'https://ibb5.test' }, addEventListener: (n, h) => handlers[n] = h, registration: { showNotification: async (title, options) => notifications.push({ title, options }), getNotifications: async () => [] },
    navigator: { setAppBadge: async n => badge = n, clearAppBadge: async () => badge = 0 }, clients: { matchAll: async () => clients, openWindow: async p => opened.push(p) } };
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), { self, URL, Date, Response, Request }); let pending;
  handlers.push({ data: { json: () => ({ title: 'IBB5 · Bản tin sáng', body: 'x', kind: 'brief' }) }, waitUntil: p => pending = p }); await pending;
  assert.equal(notifications[0].options.tag, 'ibb5-morning-brief'); assert.equal(badge, 5);
  handlers.notificationclick({ notification: { close() {}, data: { brief: true } }, waitUntil: p => pending = p }); await pending;
  assert.equal(messages.at(-1).type, 'IBB5_OPEN_MORNING_BRIEF');
  clients = []; handlers.notificationclick({ notification: { close() {}, data: { brief: true } }, waitUntil: p => pending = p }); await pending;
  assert.deepEqual(opened, ['/?brief=1']);
});
