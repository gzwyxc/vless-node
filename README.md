# vless-node

Minimal VLESS-over-WebSocket proxy node, built for a free PaaS deploy
(MeroDeploy free tier: 256 MB RAM, 0.25 vCPU, free subdomain + HTTPS).

## How it works

- HTTP server on `$PORT` (default 3000). `GET /` returns `ok` (health check).
- WebSocket upgrade only on path `/<UUID>` (the UUID is the node password).
- Speaks VLESS v1 over the WebSocket: TCP and UDP relay.

## Client settings

- Protocol: VLESS
- Address: your MeroDeploy subdomain (e.g. `app-heping-peng-5fxa.merodeploy.com`)
- Port: 443
- UUID: the value in `server.js` (`VLESS_UUID` env var overrides it)
- Transport: WebSocket, path `/<UUID>`, TLS on, SNI = the subdomain

## Rotate the password

Change the UUID constant in `server.js` (or set the `VLESS_UUID` env var
in the MeroDeploy dashboard) and redeploy.
