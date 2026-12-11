const EventEmitter = require('node:events');
const { getDb, generateId } = require('../config/db');

class AppEventEmitter extends EventEmitter {}

const appEvents = new AppEventEmitter();

function recordAudit(event, actorId, details) {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO audit_logs (id, event, actorId, details, createdAt) VALUES (?, ?, ?, ?, ?)'
    ).run(generateId(), event, actorId || null, JSON.stringify(details || {}), new Date().toISOString());
  } catch (err) {
    console.error('[event] Failed to record audit log:', err.message);
  }
}

appEvents.on('user:registered', ({ id, username, role }) => {
  console.log(`[event] user:registered -> ${username} (${id}, role=${role})`);
  recordAudit('user:registered', id, { username, role });
});

appEvents.on('user:login', ({ id, username }) => {
  console.log(`[event] user:login -> ${username} (${id})`);
  recordAudit('user:login', id, { username });
});

appEvents.on('note:created', (note) => {
  console.log(`[event] note:created -> "${note.title}" (${note._id}) by ${note.owner}`);
  recordAudit('note:created', note.owner, { noteId: note._id, title: note.title });
});

appEvents.on('note:updated', (note) => {
  console.log(`[event] note:updated -> "${note.title}" (${note._id}) by ${note.owner}`);
  recordAudit('note:updated', note.owner, { noteId: note._id, title: note.title });
});

appEvents.on('note:deleted', ({ _id, owner }) => {
  console.log(`[event] note:deleted -> ${_id} by ${owner}`);
  recordAudit('note:deleted', owner, { noteId: _id });
});

appEvents.on('chat:message', ({ room, sender, message }) => {
  recordAudit('chat:message', null, { room, sender, length: message.length });
});

module.exports = appEvents;
