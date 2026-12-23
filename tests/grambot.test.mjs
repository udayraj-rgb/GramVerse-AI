import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/grambot.js';

test('hosted chat checks origin, redacts contact data and streams split events', async t => {
  const req = {method:'POST', headers:{origin:'https://demo.test', host:'demo.test',
    'content-type':'application/json', 'x-real-ip':'127.0.0.1'},
    body:{message:'hello test@example.org', turns:[{sender:'user', text:'hi'}, {sender:'assistant', text:'hello'}]}};
  let status = 200, output = '';
  const res = {setHeader(){}, status(n){status=n; return this}, json(){}, write(s){output+=s}, end(s=''){output+=s}};
  const original = process.env.GEMINI_API_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = original;
  });
  delete process.env.GEMINI_API_KEY;
  await handler(req,res);
  assert.equal(status,503);
  process.env.GEMINI_API_KEY='dummy';
  await handler({...req,headers:{...req.headers,origin:'https://other.test'}},res);
  assert.equal(status,403);
  status = 200;
  t.mock.method(globalThis,'fetch',async (_, options) => {
    assert.equal(JSON.parse(options.body).contents.length,3);
    assert.ok(!options.body.includes('test@example.org'));
    return new Response(new ReadableStream({start(controller) {
      for (const chunk of ['data: {"candi', 'dates":[{"content":{"parts":[{"text":"Hello!"}]}}]}\n\n']) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    }}));
  });
  await handler(req,res);
  assert.equal(status,200);
  assert.deepEqual(output.trim().split('\n').map(s=>JSON.parse(s)),
    [{delta:'Hello!'},{answer:'Hello!',engine:'Gemini',citations:[]}]);
});


import { replyLanguage } from '../src/services/replyLanguage.js';

test('the current question controls language even after switching scripts', () => {
  assert.deepEqual(['हमारे सरपंच कौन हैं?', 'Who is our sarpanch?', 'kaise?', 'Why?',
    'Please explain it in Hindi', 'अंग्रेजी में बताओ'].map(replyLanguage), ['hi','en','hinglish','en','hi','en']);
});
