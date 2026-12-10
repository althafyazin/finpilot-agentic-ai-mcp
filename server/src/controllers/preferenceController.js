const preferenceService = require('../services/preferenceService');
const { sendSuccess } = require('../utils/response');

const getPreferences = async (req, res, next) => {
  try {
    const preferences = await preferenceService.getPreferences(req.user._id);
    return sendSuccess(res, 200, 'User financial preferences retrieved successfully', preferences);
  } catch (error) {
    next(error);
  }
};

const updatePreferences = async (req, res, next) => {
  try {
    const updated = await preferenceService.updatePreferences(req.user._id, req.body);
    return sendSuccess(res, 200, 'User financial preferences updated successfully', updated);
  } catch (error) {
    next(error);
  }
};

const clearPreferences = async (req, res, next) => {
  try {
    const result = await preferenceService.clearPreferences(req.user._id);
    return sendSuccess(res, 200, 'User financial preferences cleared successfully', result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPreferences,
  updatePreferences,
  clearPreferences,
};
