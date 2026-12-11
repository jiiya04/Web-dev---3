const { getDb, generateId } = require('../config/db');
const appEvents = require('../events/appEvents');

function canAccessNote(note, user) {
  return note.owner === user.id || user.role === 'admin';
}

/**
 * Creates a new note owned by the authenticated user.
 */
function createNote(req, res) {
  const { title, content } = req.body || {};

  if (!title || !content || typeof title !== 'string' || typeof content !== 'string') {
    return res.status(400).json({ message: 'title and content are required' });
  }

  const _id = generateId();
  const now = new Date().toISOString();
  const note = {
    _id,
    title: title.trim(),
    content: content.trim(),
    owner: req.user.id,
    createdAt: now,
    updatedAt: now,
  };

  const db = getDb();
  db.prepare(
    'INSERT INTO notes (_id, title, content, owner, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(note._id, note.title, note.content, note.owner, note.createdAt, note.updatedAt);

  appEvents.emit('note:created', note);

  return res.status(201).json(note);
}

/**
 * Lists all notes owned by the authenticated user.
 */
function getNotes(req, res) {
  const db = getDb();
  const notes = db
    .prepare('SELECT _id, title, content, owner, createdAt, updatedAt FROM notes WHERE owner = ? ORDER BY createdAt ASC')
    .all(req.user.id);

  return res.status(200).json(notes);
}

/**
 * Retrieves a single note by ID if owned by the user (or admin).
 */
function getNoteById(req, res) {
  const db = getDb();
  const note = db
    .prepare('SELECT _id, title, content, owner, createdAt, updatedAt FROM notes WHERE _id = ?')
    .get(req.params.id);

  if (!note) {
    return res.status(404).json({ message: 'Note not found' });
  }

  if (!canAccessNote(note, req.user)) {
    return res.status(403).json({ message: 'Access denied' });
  }

  return res.status(200).json(note);
}

/**
 * Updates an existing note if owned by the user (or admin).
 */
function updateNote(req, res) {
  const db = getDb();
  const existing = db
    .prepare('SELECT _id, title, content, owner, createdAt, updatedAt FROM notes WHERE _id = ?')
    .get(req.params.id);

  if (!existing) {
    return res.status(404).json({ message: 'Note not found' });
  }

  if (!canAccessNote(existing, req.user)) {
    return res.status(403).json({ message: 'Access denied' });
  }

  const { title, content } = req.body || {};
  if (title === undefined && content === undefined) {
    return res.status(400).json({ message: 'Provide title or content to update' });
  }

  const updatedTitle = title !== undefined ? String(title).trim() : existing.title;
  const updatedContent = content !== undefined ? String(content).trim() : existing.content;

  if (!updatedTitle || !updatedContent) {
    return res.status(400).json({ message: 'title and content cannot be empty' });
  }

  const updatedAt = new Date().toISOString();
  db.prepare('UPDATE notes SET title = ?, content = ?, updatedAt = ? WHERE _id = ?').run(
    updatedTitle,
    updatedContent,
    updatedAt,
    existing._id
  );

  const updatedNote = {
    _id: existing._id,
    title: updatedTitle,
    content: updatedContent,
    owner: existing.owner,
    createdAt: existing.createdAt,
    updatedAt,
  };

  appEvents.emit('note:updated', updatedNote);

  return res.status(200).json(updatedNote);
}

/**
 * Deletes a note if owned by the user (or admin).
 */
function deleteNote(req, res) {
  const db = getDb();
  const existing = db.prepare('SELECT _id, owner FROM notes WHERE _id = ?').get(req.params.id);

  if (!existing) {
    return res.status(404).json({ message: 'Note not found' });
  }

  if (!canAccessNote(existing, req.user)) {
    return res.status(403).json({ message: 'Access denied' });
  }

  db.prepare('DELETE FROM notes WHERE _id = ?').run(existing._id);
  appEvents.emit('note:deleted', existing);

  return res.status(200).json({ message: 'Note deleted', _id: existing._id });
}

module.exports = {
  createNote,
  getNotes,
  getNoteById,
  updateNote,
  deleteNote,
};
