import { createServer } from 'node:http';

const port = Number(process.env.SIGNALING_HEALTH_PORT ?? 8081);
createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ status: 'ok', service: 'signaling' }));
}).listen(port, () => {
  console.log(`Signaling health endpoint listening on http://localhost:${port}/health`);
});
