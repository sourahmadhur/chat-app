// Relay-only server. It never sees plaintext and never writes anything to disk.
// Rooms live in RAM only and disappear when the last person leaves.
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 }); // 100 KB cap per event

app.use(express.static('public'));

const rooms = new Map(); // roomId -> Set of socket ids

io.on('connection', (socket) => {
  let room = null;

  socket.on('join', (id) => {
    if (typeof id !== 'string' || id.length < 8 || id.length > 64) return;
    const members = rooms.get(id) || new Set();
    if (members.size >= 2) return socket.emit('full'); // 1-to-1 only
    members.add(socket.id);
    rooms.set(id, members);
    room = id;
    socket.join(id);
    if (members.size === 2) io.to(id).emit('ready');
    else socket.emit('waiting');
  });

  // Pure relay: public keys, ciphertext, and "opened" receipts.
  for (const ev of ['pubkey', 'msg', 'opened']) {
    socket.on(ev, (data) => {
      if (room) socket.to(room).emit(ev, data);
    });
  }

  socket.on('disconnect', () => {
    if (!room) return;
    const members = rooms.get(room);
    if (!members) return;
    members.delete(socket.id);
    socket.to(room).emit('peer-left');
    if (members.size === 0) rooms.delete(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Secure chat running on http://localhost:${PORT}`));
