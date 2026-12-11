const jwt = require('jsonwebtoken');
const { extractTokenFromHeaders } = require('../middleware/auth');
const appEvents = require('../events/appEvents');

/**
 * Registers Socket.IO authentication and real-time room chat handlers.
 */
function initializeChatSocket(io) {
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token || extractTokenFromHeaders(socket.handshake.headers);

    if (!token) {
      return next();
    }

    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET);
      return next();
    } catch (err) {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    const handleJoinRoom = (payload) => {
      const room = (typeof payload === 'string' ? payload : payload?.room) || 'general';
      socket.join(room);
      console.log(`${socket.id} joined room ${room}`);

      socket.emit('roomJoined', { room, socketId: socket.id });
      socket.to(room).emit('userJoined', {
        room,
        user: socket.user?.username || socket.id,
      });
    };

    const handleSendMessage = (payload) => {
      const room = payload?.room || 'general';
      const rawMessage = typeof payload === 'string' ? payload : payload?.message;
      if (!rawMessage || typeof rawMessage !== 'string' || !rawMessage.trim()) {
        return;
      }

      const text = rawMessage.trim();
      const senderName = socket.user?.username || payload?.sender || socket.id;
      const timestamp = new Date().toISOString();

      console.log(`[${room}] ${senderName}: ${text}`);

      io.to(room).emit('receiveMessage', {
        room,
        sender: senderName,
        message: text,
        timestamp,
      });

      appEvents.emit('chat:message', {
        room,
        sender: senderName,
        message: text,
      });
    };

    socket.on('joinRoom', handleJoinRoom);
    socket.on('join_room', handleJoinRoom);
    socket.on('sendMessage', handleSendMessage);
    socket.on('chatMessage', handleSendMessage);

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
    });
  });
}

module.exports = initializeChatSocket;
