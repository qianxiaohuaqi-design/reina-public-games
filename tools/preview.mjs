import http from 'node:http';
import { createAppServer } from '../server/src/index.js';
import path from 'node:path';

const [, , inner, outer] = process.argv;
const origin = 'http://127.0.0.1:' + inner;
const app = createAppServer({
  dbPath: ':memory:', staticDir: path.resolve('draw-guess/dist/build/h5'),
  hubAuthUrl: origin + '/api/auth/me'
});
const server = app.httpServer;
const [draw] = server.listeners('request');
server.off('request', draw);
server.on('request', (req, res) => {
  if (req.url.startsWith('/draw/')) return draw(req,res);
  const request = http.request({
    host:'127.0.0.1', port:inner, method:req.method, path:req.url,
    headers:{...req.headers, connection:'close'}
  }, backend => {
    res.writeHead(backend.statusCode, backend.headers);
    backend.pipe(res);
  });
  request.on('error', () => {res.writeHead(502);res.end()});
  req.pipe(request);
});
server.once('error', () => {console.error('Preview port unavailable');process.exit(1)});
const addr = await app.listen(Number(outer), '127.0.0.1');
console.log('Local preview http://127.0.0.1:' + addr.port + '/');
