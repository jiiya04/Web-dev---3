require('dotenv').config();

const http = require('node:http');
const { Server } = require('socket.io');
const app = require('./src/app');
const { getDb } = require('./src/config/db');
const initializeChatSocket = require('./src/sockets/chatSocket');

if (!process.env.JWT_SECRET) {
  console.error('Fatal: JWT_SECRET is not configured in .env');
  process.exit(1);
}

const PORT = process.env.PORT || 5000;

getDb();

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

initializeChatSocket(io);

server.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
