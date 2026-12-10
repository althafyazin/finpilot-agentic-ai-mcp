const mongoose = require('mongoose');

const actionProposalSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Proposal must belong to a user'],
      index: true,
    },
    actionType: {
      type: String,
      enum: {
        values: [
          'CREATE_BUDGET',
          'UPDATE_BUDGET_LIMIT',
          'DELETE_BUDGET',
          'CREATE_CATEGORY',
          'DELETE_CATEGORY',
          'CREATE_EXPENSE',
          'UPDATE_EXPENSE',
          'DELETE_EXPENSE',
          'CREATE_INCOME',
          'UPDATE_INCOME',
          'DELETE_INCOME',
          'CREATE_RECURRING',
          'DELETE_RECURRING',
          'UPDATE_PREFERENCES',
        ],
        message: '{VALUE} is not a supported controlled write action',
      },
      required: [true, 'Action type is required'],
    },
    title: {
      type: String,
      required: [true, 'Proposal title is required'],
      trim: true,
      maxlength: [120, 'Title cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Proposal description is required'],
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    parameters: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Proposal parameters are required'],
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
    financialImpact: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'expired', 'executed'],
      default: 'pending',
      index: true,
    },
    proposalToken: {
      type: String,
      required: [true, 'Signed proposal token is required'],
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration timestamp is required'],
      index: true,
    },
    executedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    auditLog: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActionAuditLog',
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for querying active proposals per user
actionProposalSchema.index({ user: 1, status: 1, expiresAt: 1 });

/**
 * Checks whether this proposal has expired relative to current time.
 */
actionProposalSchema.methods.isExpired = function () {
  return Date.now() > this.expiresAt.getTime();
};

const ActionProposal = mongoose.model('ActionProposal', actionProposalSchema);

module.exports = ActionProposal;

