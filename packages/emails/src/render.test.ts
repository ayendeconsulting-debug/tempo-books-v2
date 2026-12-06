import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMAILS, STARTER_TEMPLATES, listEmails, renderBlocks, renderEmail, sampleProps, validateBlocks, type EmailId } from './index';

const UNSUB = 'https://gettempo.ca/unsubscribe?token=t';

for (const id of Object.keys(EMAILS) as EmailId[]) {
  test(`${id} renders on the shared layout`, async () => {
    const def = EMAILS[id];
    const r = await renderEmail(id, sampleProps(id) as never, def.category === 'marketing' ? { unsubscribeUrl: UNSUB } : {});
    assert.ok(r.subject.length > 3, 'subject');
    assert.match(r.html, /email\/tempo-mark\.png/, 'logo header');
    assert.match(r.html, /209 Queen Street West/, 'business address in footer');
    assert.match(r.html, /#0E5E6F|#0e5e6f/i, 'teal');
    assert.doesNotMatch(r.html, /#0F6E56/i, 'old green');
    assert.doesNotMatch(r.html, /Georgia|Times New Roman/, 'no serif');
    assert.match(r.html, /color-scheme/, 'dark-mode meta');
    assert.ok(r.text.length > 40 && !/<td|<table/i.test(r.text), 'plain text version');
    if (def.category === 'marketing') assert.match(r.html, /Unsubscribe/, 'unsubscribe link');
  });
}

test('marketing email without unsubscribe link is refused', async () => {
  await assert.rejects(renderEmail('checkout_reminder', sampleProps('checkout_reminder')));
});

test('starter block templates render and validate', async () => {
  for (const t of STARTER_TEMPLATES) {
    assert.equal(validateBlocks(t.blocks), null, t.key);
    const r = await renderBlocks({ subject: t.subject, preview: t.preview, blocks: t.blocks, vars: { first_name: 'Sam', app_url: 'https://gettempo.ca', company: 'Acme', dashboard_url: 'https://gettempo.ca/p', limit_name: 'invoices' } }, { unsubscribeUrl: UNSUB });
    assert.match(r.html, /Unsubscribe/);
    assert.doesNotMatch(r.subject, /\{\{/);
  }
});

test('blocks never pass raw HTML or unsafe links', async () => {
  const r = await renderBlocks({ subject: 'x', blocks: [
    { type: 'text', text: '<script>alert(1)</script> [bad](javascript:alert(1)) **ok**' },
    { type: 'button', label: 'Go', url: 'javascript:alert(1)' },
  ], vars: {} }, { unsubscribeUrl: UNSUB });
  assert.doesNotMatch(r.html, /<script>/);
  assert.doesNotMatch(r.html, /javascript:/);
  assert.match(r.html, /<strong>ok<\/strong>/);
  assert.notEqual(validateBlocks([{ type: 'button', label: 'Go', url: 'javascript:x' }]), null);
});

test('gallery lists every email', () => {
  assert.equal(listEmails().length, Object.keys(EMAILS).length);
});
