const fs = require('fs');
const http = require('http');

const port = Number(process.env.DOM_POINTER_TEST_PORT);
const version = process.env.DOM_POINTER_TEST_VERSION;
const readyPath = process.env.DOM_POINTER_TEST_READY;
const stoppedPath = process.env.DOM_POINTER_TEST_STOPPED;

const server = http.createServer((request, response) => {
  if (request.headers['x-dom-pointer'] === undefined) {
    response.writeHead(403, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: false }));
    return;
  }
  if (request.method === 'GET' && request.url === '/status') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      ok: true,
      pid: process.pid,
      version,
      extensionConnected: false,
      uptime: process.uptime(),
    }));
    return;
  }
  if (request.method === 'POST' && request.url === '/shutdown') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: true }), () => {
      server.close(() => {
        fs.writeFileSync(stoppedPath, 'stopped');
        process.exit(0);
      });
    });
    return;
  }
  response.writeHead(404);
  response.end();
});

server.listen(port, '127.0.0.1', () => {
  fs.writeFileSync(readyPath, 'ready');
  console.log('fixture ready');
});
