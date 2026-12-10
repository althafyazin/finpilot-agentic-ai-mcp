const mongoose = require('mongoose');

const actionAuditLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Audit log must belong to a user'],
      index: true,
    },
    actionType: {
      type: String,
      required: [true, 'Action type is required'],
      index: true,
    },
    proposal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActionProposal',
      index: true,
    },
    status: {
      type: String,
      enum: ['PROPOSED', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED'],
      required: [true, 'Audit status is required'],
      index: true,
    },
    parameters: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    diff: {
      before: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      after: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
    },
    ipAddress: {
      type: String,
      default: '127.0.0.1',
    },
    userAgent: {
      type: String,
      default: 'Unknown Client',
    },
    error: {
      type: String,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false, // only immutable createdAt
  }
);

actionAuditLogSchema.index({ user: 1, createdAt: -1 });

const ActionAuditLog = mongoose.model('ActionAuditLog', actionAuditLogSchema);

module.exports = ActionAuditLog;

