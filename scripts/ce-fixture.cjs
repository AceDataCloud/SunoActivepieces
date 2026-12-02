const fs = require('node:fs');
const https = require('node:https');
const { isDeepStrictEqual } = require('node:util');
const { cases } = require('./ce-fixture-cases.json');
const used = new Set();

https
  .createServer(
    {
      key: fs.readFileSync('/ace-ce-fixture/server.key'),
      cert: fs.readFileSync('/ace-ce-fixture/server.pem')
    },
    (req, res) => {
      if (req.method === 'GET' && req.url === '/fixture-health') {
        res.writeHead(200).end('fixture');
        return;
      }
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        let input;
        try {
          input = JSON.parse(body);
        } catch {
          input = undefined;
        }
        const test =
          req.method === 'POST' &&
          req.headers.authorization === 'Bearer ce-package-fixture-only' &&
          cases.find(
            (entry) =>
              entry.route === req.url &&
              entry.request &&
              !used.has(entry.name) &&
              isDeepStrictEqual(entry.request, input)
          );
        if (test) used.add(test.name);
        const outcome = test
          ? test.response
          : { status: 422, body: { error: 'Unexpected fixture request' } };
        fs.appendFileSync(
          '/ace-ce-results/fixture-requests.jsonl',
          JSON.stringify({
            method: req.method,
            path: req.url,
            case: test ? test.name : null,
            status: outcome.status
          }) + '\n'
        );
        res
          .writeHead(outcome.status, { 'content-type': 'application/json' })
          .end(JSON.stringify(outcome.body));
      });
    }
  )
  .listen(443, '127.0.0.1');
