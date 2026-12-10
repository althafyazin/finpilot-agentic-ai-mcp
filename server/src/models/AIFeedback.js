const mongoose = require('mongoose');

const aiFeedbackSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Feedback must belong to a user'],
      index: true,
    },
    messageId: {
      type: String,
      required: [true, 'Message ID is required'],
      trim: true,
    },
    rating: {
      type: String,
      enum: {
        values: ['up', 'down'],
        message: 'Rating must be either "up" or "down"',
      },
      required: [true, 'Rating is required'],
    },
    userPrompt: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Prompt snapshot cannot exceed 2000 characters'],
    },
    aiResponse: {
      type: String,
      default: '',
      trim: true,
      maxlength: [4000, 'Response snapshot cannot exceed 4000 characters'],
    },
    toolsUsed: {
      type: [String],
      default: [],
    },
    comment: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Feedback comment cannot exceed 500 characters'],
    },
  },
  {
    timestamps: true,
  }
);

aiFeedbackSchema.index({ user: 1, createdAt: -1 });

const AIFeedback = mongoose.model('AIFeedback', aiFeedbackSchema);

module.exports = AIFeedback;
