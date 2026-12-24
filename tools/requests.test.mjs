// node --test tools/requests.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readForm, linkKey, decide, quote, attachments, fileType, folderName } from './requests.mjs';

const body = (o = {}) => `### Link to the wallpaper\n\n${o.link ?? '_No response_'}\n\n### Its name\n\n${o.name ?? 'Rain'}\n\n### Did you make it?\n\n${o.yours ? 'Yes, all of it is my own work, and livewall may share it' : 'No, someone else did'}\n\n### Only if you made it - the file\n\n${o.file ?? '_No response_'}\n\n### Only if you made it - how others may use it\n\n${o.license ?? 'None'}\n\n### Anything else? (optional)\n\n_No response_`;
const steam = 'https://steamcommunity.com/sharedfiles/filedetails/?id=2541606883';
const gallery = [{ id: 'soft-waves', name: 'Soft Waves', author: 'someone', key: '' }, { id: 'rainy', name: 'Rainy', author: 'maker', key: 'steam:2541606883' }];
const ask = (o, more = {}) => decide({ form: readForm(body(o)), number: 9, gallery, others: [], steam: null, ...more });

test('links to the same wallpaper are the same', () => {
  for (const l of [steam, steam + '&searchtext=rain', 'http://www.steamcommunity.com/workshop/filedetails/?searchtext=&id=2541606883', '2541606883', ' steamcommunity.com/sharedfiles/filedetails/?id=2541606883 ']) assert.equal(linkKey(l), 'steam:2541606883');
  assert.equal(linkKey('https://Example.com/a/B/'), linkKey('http://www.example.com/a/B#top'));
  assert.notEqual(linkKey('https://example.com/?w=1'), linkKey('https://example.com/?w=2'));
  assert.equal(linkKey('https://manndevani.github.io/livewall-gallery/#w/soft-waves'), 'gallery:soft-waves');
  for (const l of ['', 'rain please', 'https://example.com/', 'javascript:alert(1)', 'https://steamcommunity.com/sharedfiles/filedetails/']) assert.equal(linkKey(l), '');
});
test('other issues are left alone', () => { assert.equal(readForm('It crashes'), null); assert.equal(readForm(null), null); });
test('already in the gallery: says where and closes', () => {
  for (const link of [steam, 'https://manndevani.github.io/livewall-gallery/#w/rainy']) {
    const a = ask({ link });
    assert.equal(a.close, 'completed');
    assert.match(a.say, /livewall-gallery\/#w\/rainy/);
  }
});
test('asked before: points to the first one', () => {
  const link = 'https://example.com/x', others = [{ number: 9, key: 'example.com/x' }, { number: 7, key: 'example.com/x' }, { number: 4, key: 'example.com/x' }];
  assert.match(ask({ link }, { others }).say, /#4/);
  assert.equal(ask({ link }, { others: others.slice(0, 1) }).close, undefined);
  assert.equal(ask({}, { others: [{ number: 2, key: '' }] }).close, undefined); // no link: never the same
});
test('same name: mentioned, not closed', () => { const a = ask({ name: 'soft  waves!' }); assert.equal(a.close, undefined); assert.match(a.say, /#w\/soft-waves/); });
test('someone else\'s: needs the maker\'s yes', () => assert.deepEqual(ask({ link: 'https://example.com/x' }).labels, ['needs its maker\'s yes']));
test('one\'s own: says what is missing', () => {
  assert.match(ask({ yours: true }).say, /Still needed: the file.*and how others/);
  assert.doesNotMatch(ask({ yours: true, license: 'CC0-1.0: anyone', file: '![a](https://github.com/user-attachments/assets/ab-12)' }).say, /Still needed/);
});
test('strangers\' text can\'t make links or call people', () => {
  const q = quote('[x](https://bad.example) @someone <img>\n# hi');
  assert.doesNotMatch(q, /(^|[^\\])[[\]()<>#:]/); assert.doesNotMatch(q, /@s/); assert.doesNotMatch(q, /\n/);
});
test('files: only GitHub\'s storage, and by content', () => {
  assert.deepEqual(attachments('https://github.com.bad.example/user-attachments/assets/1 https://bad.example/a.png https://github.com/user-attachments/files/1/a.mp4)'), ['https://github.com/user-attachments/files/1/a.mp4']);
  assert.equal(fileType(Buffer.from('MZ' + 'x'.repeat(20))), ''); assert.equal(fileType(Buffer.from('GIF89a' + 'x'.repeat(20))), 'gif');
  assert.equal(folderName("  Café: L'été / 2!  "), 'cafe-lete-2'); assert.equal(folderName('../../x'), 'x'); assert.equal(folderName('雨'), '');
});
