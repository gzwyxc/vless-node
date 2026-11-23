// Minimal VLESS-over-WebSocket server (TCP + UDP) for a PaaS node.
// Listens on $PORT (MeroDeploy default 3000). The WebSocket path is the UUID.
// Clients connect with VLESS + WS + TLS via the platform domain.
// The UUID below is the node's password: keep this repo private-ish and rotate it
// by changing VLESS_UUID (env var) or the constant below and redeploying.
const http = require('http');
const net = require('net');
const dgram = require('dgram');
const { WebSocketServer } = require('ws');

const UUID_PLAIN = process.env.VLESS_UUID || '4a1fd9f2-7099-497b-bf9c-d336e57be7ba';
const UUID = UUID_PLAIN.replace(/-/g, '').toLowerCase();
const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ok\n');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let path = '/';
  try { path = new URL(req.url, 'http://x').pathname; } catch {}
  if (path !== '/' + UUID_PLAIN) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  let stage = 'header';
  let target = null;
  let isUdp = false;

  const close = () => {
    try { ws.close(); } catch {}
    try { if (target) { if (target.close) target.close(); else if (target.destroy) target.destroy(); } } catch {}
  };

  function handleUdp(data) {
    let off = 0;
    while (off + 2 <= data.length) {
      const len = data.readUInt16BE(off); off += 2;
      if (off + len > data.length) break;
      const pkt = data.slice(off, off + len); off += len;
      const atype = pkt[0];
      let addr, p, start;
      if (atype === 1) { addr = [...pkt.slice(1, 5)].join('.'); p = pkt.readUInt16BE(5); start = 7; }
      else if (atype === 2) { const l = pkt[1]; addr = pkt.slice(2, 2 + l).toString(); p = pkt.readUInt16BE(2 + l); start = 4 + l; }
      else if (atype === 3) { const b = pkt.slice(1, 17); addr = [...Array(8)].map((_, i) => b.readUInt16BE(i * 2).toString(16)).join(':'); p = pkt.readUInt16BE(17); start = 19; }
      else break;
      const payload = pkt.slice(start);
      try { target.send(payload, p, addr); } catch {}
    }
  }

  ws.on('message', (data) => {
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (stage === 'header') {
      try {
        if (chunk.length < 18) throw new Error('short header');
        const ver = chunk[0];
        const id = chunk.slice(1, 17).toString('hex');
        if (id !== UUID) throw new Error('bad uuid');
        const addonLen = chunk[17];
        let off = 18 + addonLen;
        const cmd = chunk[off++];
        const port = chunk.readUInt16BE(off); off += 2;
        const atype = chunk[off++];
        let addr;
        if (atype === 1) { addr = [...chunk.slice(off, off + 4)].join('.'); off += 4; }
        else if (atype === 2) { const len = chunk[off++]; addr = chunk.slice(off, off + len).toString(); off += len; }
        else if (atype === 3) { const b = chunk.slice(off, off + 16); addr = [...Array(8)].map((_, i) => b.readUInt16BE(i * 2).toString(16)).join(':'); off += 16; }
        else throw new Error('bad atype');
        ws.send(Buffer.from([ver, 0]));
        const rest = chunk.slice(off);
        if (cmd === 1) {
          isUdp = false;
          target = net.connect(port, addr, () => { if (rest.length) target.write(rest); });
          target.on('data', (d) => { try { ws.send(d); } catch {} });
          target.on('error', close);
          target.on('close', close);
        } else if (cmd === 2) {
          isUdp = true;
          target = dgram.createSocket('udp4');
          target.on('message', (msg) => {
            const resp = Buffer.alloc(2 + msg.length);
            resp.writeUInt16BE(msg.length, 0);
            msg.copy(resp, 2);
            try { ws.send(resp); } catch {}
          });
          target.on('error', close);
          if (rest.length) handleUdp(rest);
        } else { throw new Error('bad cmd'); }
        stage = 'relay';
      } catch (e) { close(); }
      return;
    }
    if (!target) return;
    if (isUdp) handleUdp(chunk);
    else { try { target.write(chunk); } catch {} }
  });

  ws.on('close', close);
  ws.on('error', close);
});

server.listen(PORT, () => console.log('vless-node listening on ' + PORT));
