const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { Server } = require('socket.io');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab4-verify-'));
process.env.DB_PATH = path.join(tempDir, 'test.sqlite');
process.env.JWT_SECRET = 'test_secret_key';
process.env.JWT_EXPIRES_IN = '1h';

const app = require('../src/app');
const { getDb } = require('../src/config/db');
const initializeChatSocket = require('../src/sockets/chatSocket');

function connectSocketIOClient(port, token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const received = [];

    ws.addEventListener('message', (event) => {
      const data = String(event.data);
      if (data.startsWith('0')) {
        const authPayload = token ? JSON.stringify({ token }) : '';
        ws.send(authPayload ? `40${authPayload}` : '40');
      } else if (data.startsWith('40')) {
        resolve({
          ws,
          received,
          emit(eventName, payload) {
            ws.send(`42${JSON.stringify([eventName, payload])}`);
          },
          close() {
            ws.close();
          },
        });
      } else if (data === '2') {
        ws.send('3');
      } else if (data.startsWith('42')) {
        received.push(JSON.parse(data.slice(2)));
      }
    });

    ws.addEventListener('error', reject);
  });
}

async function run() {
  getDb();
  const server = http.createServer(app);
  const io = new Server(server);
  initializeChatSocket(io);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated Notes request -> 403 No token provided
    const unauthRes = await fetch(`${baseUrl}/api/notes`);
    assert.equal(unauthRes.status, 403);
    const unauthBody = await unauthRes.json();
    assert.equal(unauthBody.message, 'No token provided');

    // 2. Signup victor
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'victor',
        email: 'victor@example.com',
        password: '123456',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupBody = await signupRes.json();
    assert.equal(signupBody.message, 'User registered');
    assert.match(signupBody.id, /^[a-f0-9]{24}$/);
    assert.equal(signupBody.username, 'victor');
    assert.equal(signupBody.email, 'victor@example.com');

    // 3. Duplicate signup -> 409
    const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'victor',
        email: 'victor@example.com',
        password: '123456',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 4. Login victor
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'victor@example.com',
        password: '123456',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.ok(loginBody.token);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes('token='));
    const victorToken = loginBody.token;

    // 5. GET /api/auth/me with Bearer token
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${victorToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.username, 'victor');
    assert.equal(meBody.password, undefined);

    // 6. Create first note using Cookie header (as in Postman screenshot)
    const note1Res = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `token=${victorToken}`,
      },
      body: JSON.stringify({
        title: 'My First Note',
        content: 'This is my first note of web dev -III',
      }),
    });
    assert.equal(note1Res.status, 201);
    const note1 = await note1Res.json();
    assert.match(note1._id, /^[a-f0-9]{24}$/);
    assert.equal(note1.owner, signupBody.id);

    // 7. Create second note using Bearer token
    const note2Res = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${victorToken}`,
      },
      body: JSON.stringify({
        title: 'My Second Note',
        content: 'This is my second note of web dev -III',
      }),
    });
    assert.equal(note2Res.status, 201);

    // 8. List notes
    const listRes = await fetch(`${baseUrl}/api/notes`, {
      headers: { Cookie: `token=${victorToken}` },
    });
    assert.equal(listRes.status, 200);
    const notesList = await listRes.json();
    assert.equal(notesList.length, 2);

    // 9. Update note
    const updateRes = await fetch(`${baseUrl}/api/notes/${note1._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${victorToken}`,
      },
      body: JSON.stringify({ title: 'Updated First Note' }),
    });
    assert.equal(updateRes.status, 200);
    const updatedNote = await updateRes.json();
    assert.equal(updatedNote.title, 'Updated First Note');

    // 10. RBAC: regular user blocked from /api/admin/users
    const rbacDenyRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: `Bearer ${victorToken}` },
    });
    assert.equal(rbacDenyRes.status, 403);

    // 11. Second user cannot access victor's note
    await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'aditi',
        email: 'aditi@example.com',
        password: 'password123',
      }),
    });
    const aditiLogin = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'aditi@example.com', password: 'password123' }),
      })
    ).json();

    const crossReadRes = await fetch(`${baseUrl}/api/notes/${note1._id}`, {
      headers: { Authorization: `Bearer ${aditiLogin.token}` },
    });
    assert.equal(crossReadRes.status, 403);

    // 12. Admin user can access /api/admin/users and /api/admin/audit
    await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'adminuser',
        email: 'admin@example.com',
        password: 'password123',
        role: 'admin',
      }),
    });
    const adminLogin = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@example.com', password: 'password123' }),
      })
    ).json();

    const adminUsersRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(adminUsersRes.status, 200);
    const allUsers = await adminUsersRes.json();
    assert.equal(allUsers.length, 3);

    const auditRes = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(auditRes.status, 200);
    const auditLogs = await auditRes.json();
    assert.ok(auditLogs.some((l) => l.event === 'user:registered'));
    assert.ok(auditLogs.some((l) => l.event === 'note:created'));

    // 13. Delete note
    const deleteRes = await fetch(`${baseUrl}/api/notes/${note1._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${victorToken}` },
    });
    assert.equal(deleteRes.status, 200);

    // 14. Socket.IO real-time room chat
    const client1 = await connectSocketIOClient(port, victorToken);
    const client2 = await connectSocketIOClient(port, aditiLogin.token);

    client1.emit('joinRoom', 'general');
    client2.emit('joinRoom', 'general');

    await new Promise((r) => setTimeout(r, 100));

    client1.emit('sendMessage', {
      room: 'general',
      message: 'Hey team, backend is ready',
    });

    await new Promise((r) => setTimeout(r, 150));

    const msgEvent = client2.received.find(([ev]) => ev === 'receiveMessage');
    assert.ok(msgEvent, 'client2 should receive receiveMessage event');
    assert.equal(msgEvent[1].room, 'general');
    assert.equal(msgEvent[1].sender, 'victor');
    assert.equal(msgEvent[1].message, 'Hey team, backend is ready');

    client1.close();
    client2.close();

    console.log('VERDICT: PASS - All Auth, JWT, RBAC, Notes CRUD, EventEmitter, and Socket.IO tests passed.');
  } finally {
    await new Promise((resolve) => io.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('VERDICT: FAIL -', err);
  process.exit(1);
});
