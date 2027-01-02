/**
 * Comment Model - For animal discussions
 * Stores comments on animals and comparisons with voting and replies
 */

const mongoose = require('mongoose');

const CommentSchema = new mongoose.Schema({
    // What the comment is on
    targetType: {
        type: String,
        enum: ['animal', 'comparison', 'game'],
        required: true,
        index: true
    },
    topic: { type: String, required() { return this.targetType === 'game'; } },
    // For animal comments
    animalId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Animal',
        index: true
    },
    animalName: {
        type: String,
        index: true
    },
    // For comparison comments (stores both animal names)
    comparisonKey: {
        type: String,
        index: true
    },
    // Comment content
    content: {
        type: String,
        required: true,
        minlength: 1,
        // Daily comments are bounded in graphemes, not UTF-16 code units.
        validate(value) { return this.targetType === 'game' ? require('../talk-ja').fits(value) : value.length <= 1000; },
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
    // Anonymous posting
    isAnonymous: {
        type: Boolean,
        default: false
    },
    // Upvotes/Downvotes on comment
    upvotes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    downvotes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    voteScore: {
        type: Number,
        default: 0
    },
    // For threaded replies
    parentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Comment',
        default: null,
        index: true
    },
    // Store parent author for reply notifications
    parentAuthorUsername: {
        type: String,
        default: null
    },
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
    // Moderation
    isHidden: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true,
    collection: 'comments'
});

// Indexes
CommentSchema.index({ targetType: 1, animalId: 1, createdAt: -1 });
CommentSchema.index({ targetType: 1, comparisonKey: 1, createdAt: -1 });
CommentSchema.index({ topic: 1, createdAt: -1, _id: -1 }, { partialFilterExpression: { targetType: 'game' } });
CommentSchema.pre('save', function() {
    if (this.isNew && !this.parentId) this.lastActivityAt = this.createdAt;
});
CommentSchema.index({ parentId: 1, lastActivityAt: -1, _id: -1 });

CommentSchema.index({ parentId: 1, createdAt: 1 });

// Virtual for display name
CommentSchema.virtual('displayName').get(function() {
    return this.isAnonymous ? 'Somebody' : this.authorUsername;
});

// Static: Get top-level comments for an animal
CommentSchema.statics.getAnimalComments = function(animalId, limit = 50) {
    return require('../threads').roots(this, { targetType: 'animal', animalId }, { limit });
};

// Static: Get replies for a comment
CommentSchema.statics.getReplies = function(parentId) {
    return this.find({ 
        parentId, 
        isHidden: false 
    })
    .sort({ createdAt: 1 });
};

// Static: Get comment count for an animal
CommentSchema.statics.getAnimalCommentCount = function(animalId) {
    return this.countDocuments({ 
        targetType: 'animal', 
        animalId, 
        isHidden: false 
    });
};

// Static: Create comparison key (alphabetically sorted)
CommentSchema.statics.createComparisonKey = function(animal1, animal2) {
    return [animal1, animal2].sort().join(' vs ');
};

// Method: Update vote score
CommentSchema.methods.updateVoteScore = function() {
    this.voteScore = this.upvotes.length - this.downvotes.length;
    return this.save();
};

module.exports = mongoose.models.Comment || mongoose.model('Comment', CommentSchema);
