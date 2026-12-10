const express = require('express');
const {
  getPreferences,
  updatePreferences,
  clearPreferences,
} = require('../controllers/preferenceController');
const { protect } = require('../middlewares/authMiddleware');

const router = express.Router();

router.use(protect);

/**
 * @route   GET /api/v1/user/preferences
 * @desc    Fetch authenticated user's persistent financial preferences
 * @access  Private
 */
router.get('/', getPreferences);

/**
 * @route   PUT /api/v1/user/preferences
 * @desc    Update authenticated user's persistent financial preferences
 * @access  Private
 */
router.put('/', updatePreferences);

/**
 * @route   DELETE /api/v1/user/preferences
 * @desc    Reset authenticated user's preferences to defaults
 * @access  Private
 */
router.delete('/', clearPreferences);

module.exports = router;
