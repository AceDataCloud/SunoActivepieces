const fs = require('node:fs');
const https = require('node:https');
const expected = new Set(['veo', 'wan']);
const token = 'ce-lookup-fixture-only';

https.createServer({
  key: fs.readFileSync('/ace-ce-fixture/server.key'),
  cert: fs.readFileSync('/ace-ce-fixture/server.pem')
}, (req, res) => {
  if (req.method === 'GET' && req.url === '/fixture-health') {
    res.writeHead(200).end('fixture');
    return;
  }
  let body = '';
  req.setEncoding('utf8');
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    try {
      const service = req.url.match(/^\/([a-z-]+)\/tasks$/)?.[1];
      const request = JSON.parse(body || '{}');
      const id = `fixture-original-${service}-0001`;
      const hasFixtureAuth = req.headers.authorization === `Bearer ${token}`;
      if (req.url === '/serp/google') {
        const allowed = req.method === 'POST' && hasFixtureAuth &&
          request.query === 'Activepieces documentation' && request.type === 'search' &&
          request.number === 3 && request.page === 1;
        fs.appendFileSync('/ace-ce-results/fixture-requests.jsonl', JSON.stringify({
          path: req.url, method: req.method, service:'google-search', allowed, hasFixtureAuth
        }) + '\n');
        res.writeHead(allowed ? 200 : 422, {'content-type':'application/json'}).end(JSON.stringify({
          ...(allowed ? {organic:[{title:'Fixture Activepieces result',link:'https://fixture.invalid/google-search/result'}]} :
            {error:'Unexpected fixture request'}),
        }));
        return;
      }
      const actionMatches = request.action === 'retrieve';
      const allowed = req.method === 'POST' && expected.has(service) && actionMatches &&
        request.id === id && hasFixtureAuth;
      fs.appendFileSync('/ace-ce-results/fixture-requests.jsonl', JSON.stringify({
        path: req.url, method: req.method, service, action: request.action ?? null, sent_id: request.id, allowed, hasFixtureAuth
      }) + '\n');
      if (!allowed) {
        res.writeHead(422, {'content-type':'application/json'}).end(JSON.stringify({ error:'Unexpected fixture request' }));
        return;
      }
      const media = [{ id, status:'succeeded', state:'succeeded', url:`https://fixture.invalid/${service}/result`,
        video_url:`https://fixture.invalid/${service}/result.mp4`, audio_url:`https://fixture.invalid/${service}/result.mp3`,
        image_url:`https://fixture.invalid/${service}/result.png` }];
      const response = service === 'wan' ? { task_id:id, success:true, video_url:media[0].video_url } :
        { id,task_id:id,status:'succeeded',success:true,data:media };
      const result = { id, task_id:id, status:'succeeded', state:'succeeded', success:true,
        finished_at:'2026-11-29T00:00:00Z', data:media, response };
      res.writeHead(200, {'content-type':'application/json'}).end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(400, {'content-type':'application/json'}).end(JSON.stringify({ error:'Malformed fixture request' }));
    }
  });
}).listen(443, '127.0.0.1');
