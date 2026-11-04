const express = require('express');
const integrationController = require('../controllers/integrationController');
const { protect } = require('../middlewares/authMiddleware');

const router = express.Router();

// All integration endpoints require verified JWT authentication
router.use(protect);

router.get('/google/status', integrationController.getGoogleStatus);
router.get('/google/auth-url', integrationController.getGoogleAuthUrl);
router.post('/google/callback', integrationController.handleGoogleCallback);
router.post('/google/disconnect', integrationController.disconnectGoogle);

module.exports = router;

