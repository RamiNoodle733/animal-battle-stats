/**
 * ChatMessage Model - For general community chat
 * Stores real-time chat messages in the community tab
 * Supports replies and voting like Comments
 */

const mongoose = require('mongoose');

const ChatMessageSchema = new mongoose.Schema({
    // Message content
    content: {
        type: String,
        required: true,
        minlength: 1,
        maxlength: 500,
        trim: true
    },
    // Author info
    authorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    authorUsername: {
        type: String,
        required: true
    },
    // Profile animal for avatar display
    profileAnimal: {
        type: String,
        default: null
    },
    isAnonymous: { type: Boolean, default: false },
    // Reply support - parent message ID
    parentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ChatMessage',
        default: null,
        index: true
    },
    // Voting support
    upvotes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    downvotes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    lastActivityAt: Date,
    activityVersion: Number,
    reports: {
        accounts: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
        guests: Number,
        guestMarks: { type: [String], default: undefined },
        reviewed: Number,
        pending: Boolean,
        contact: Boolean,
        kept: Boolean
    },
    isHidden: { type: Boolean, default: false },
    // Moderation
    isDeleted: {
        type: Boolean,
        default: false
    },
    deletedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

// Index for finding replies
ChatMessageSchema.pre('save', function() {
    if (this.isNew && !this.parentId) this.lastActivityAt = this.createdAt;
});
ChatMessageSchema.index({ parentId: 1, lastActivityAt: -1, _id: -1 });

ChatMessageSchema.index({ parentId: 1, createdAt: 1 });

// Virtual for score calculation
ChatMessageSchema.virtual('score').get(function() {
    return (this.upvotes?.length || 0) - (this.downvotes?.length || 0);
});

// Only return non-deleted messages
ChatMessageSchema.pre('find', function() {
    this.where({ isDeleted: { $ne: true } });
});

ChatMessageSchema.pre('findOne', function() {
    this.where({ isDeleted: { $ne: true } });
});

// Ensure virtuals are included in JSON output
ChatMessageSchema.set('toJSON', { virtuals: true });
ChatMessageSchema.set('toObject', { virtuals: true });

module.exports = mongoose.models.ChatMessage || mongoose.model('ChatMessage', ChatMessageSchema);
