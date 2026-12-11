const express = require('express');
const { getAllUsers, getAllNotes, getAuditLogs } = require('../controllers/adminController');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken, authorizeRoles('admin'));

router.get('/users', getAllUsers);
router.get('/notes', getAllNotes);
router.get('/audit', getAuditLogs);

module.exports = router;
