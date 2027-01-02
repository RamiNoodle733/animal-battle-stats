/**
 * User Model for MongoDB
 * Handles user authentication and profile data
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { randomProfileAnimal } = require('../profile-animals');
const { welcomeProfileEconomy } = require('../profile-card');


const EmailNotificationsSchema = new mongoose.Schema({
    enabled: {
        type: Boolean,
        default: false
    },
    sundayPlace: {
        type: Boolean,
        default: false
    },
    newFeatures: {
        type: Boolean,
        default: false
    },
    commentReplies: {
        type: Boolean,
        default: false
    },
    tournamentUpdates: {
        type: Boolean,
        default: false
    },
    unsubscribedAt: {
        type: Date,
        default: null
    }
}, { _id: false });

const AuthProviderSchema = new mongoose.Schema({
    provider: {
        type: String,
        required: true,
        enum: ['google', 'roblox', 'github']
    },
    providerUserId: {
        type: String,
        required: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true
    },
    linkedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

// The linked Roblox account, refreshed on every Roblox sign-in. The authProviders
// entry is the identity (and its unique index); this is what the profile shows.
const RobloxAccountSchema = new mongoose.Schema({
    userId: {
        type: String,
        required: true,
        match: /^\d{1,20}$/
    },
    username: {
        type: String,
        trim: true,
        maxlength: 40
    },
    displayName: {
        type: String,
        trim: true,
        maxlength: 40
    },
    linkedAt: {
        type: Date,
        default: Date.now
    },
    // Whether the public profile names this Roblox account (its progress shows either way).
    showPublic: {
        type: Boolean,
        default: false
    }
}, { _id: false });

const UserSchema = new mongoose.Schema({
    username: {
        type: String,
        required: [true, 'Username is required'],
        unique: true,
        trim: true,
        minlength: [3, 'Username must be at least 3 characters'],
        maxlength: [20, 'Username cannot exceed 20 characters'],
        match: [/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores']
    },
    email: {
        type: String,
        required: [true, 'Email is required'],
        unique: true,
        trim: true,
        lowercase: true,
        match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email']
    },
    password: {
        type: String,
        required: [
            function passwordRequired() {
                return !this.quickAt && !this.authProviders?.length;
            },
            'Password is required'
        ],
        minlength: [8, 'Password must be at least 8 characters'],
        select: false // Don't include password in queries by default
    },
    quickAt: { type: Date, immutable: true },
    // Sessions from before this are over (api/auth.js, action=me). Absent until the first change.
    passwordChangedAt: {
        type: Date,
        default: undefined
    },
    displayName: {
        type: String,
        trim: true,
        maxlength: [30, 'Display name cannot exceed 30 characters']
    },
    avatar: {
        type: String,
        default: 'default'
    },
    role: {
        type: String,
        enum: ['user', 'moderator', 'admin'],
        default: 'user'
    },
    emailAllowed: Boolean,
    firstProviderId: { type: String, immutable: true },
    movedTo: { type: mongoose.Schema.Types.ObjectId, select: false },
    emailVerified: {
        type: Boolean,
        default: false
    },
    authProviders: {
        type: [AuthProviderSchema],
        default: []
    },
    // Later linking or unlinking a provider must not change how the account began.
    signupMethod: { type: String, enum: ['password', 'google', 'github', 'roblox'], immutable: true },
    roblox: {
        type: RobloxAccountSchema,
        default: null
    },
    emailNotifications: {
        type: EmailNotificationsSchema,
        default: () => ({})
    },
    sundayAskedAt: Date,
    sundayClosed: Boolean,
    emailVerificationTokenHash: {
        type: String,
        select: false,
        default: null
    },
    emailVerificationExpiresAt: {
        type: Date,
        select: false,
        default: null
    },
    passwordResetTokenHash: {
        type: String,
        select: false,
        default: null
    },
    passwordResetExpiresAt: {
        type: Date,
        select: false,
        default: null
    },
    // Moderation flags for forced public-name changes without deleting accounts
    requiresUsernameChange: {
        type: Boolean,
        default: false
    },
    moderationReason: {
        type: String,
        trim: true,
        default: null
    },
    moderatedAt: {
        type: Date,
        default: null
    },
    moderatedBy: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    previousModeratedUsername: {
        type: String,
        trim: true,
        default: null
    },
    // The display name an admin censored (null when only the username was).
    previousModeratedDisplayName: {
        type: String,
        trim: true,
        default: null
    },
    // Chat and comments are blocked until this time (admin mute).
    mutedUntil: {
        type: Date,
        default: null
    },
    mutedReason: {
        type: String,
        trim: true,
        default: null
    },
    // Stats voting history
    votes: [{
        animalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Animal' },
        statName: String,
        voteType: { type: String, enum: ['up', 'down'] },
        createdAt: { type: Date, default: Date.now }
    }],
    // Fight predictions
    fightVotes: [{
        animal1Id: { type: mongoose.Schema.Types.ObjectId, ref: 'Animal' },
        animal2Id: { type: mongoose.Schema.Types.ObjectId, ref: 'Animal' },
        winnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Animal' },
        createdAt: { type: Date, default: Date.now }
    }],
    // XP & Leveling System
    xp: {
        type: Number,
        default: 0,
        min: 0
    },
    level: {
        type: Number,
        default: 1,
        min: 1,
        max: 100
    },
    prestige: {
        type: Number,
        default: 0,
        min: 0
    },
    prestigeFrom: Number, // absent on saves with a badge still to claim
    prestigeAt: Number, // compatibility with the previous release
    lifetimeXp: {
        type: Number,
        default: 0,
        min: 0
    },
    previousWeek: {
        type: new mongoose.Schema({ n: Number, xp: Number, at: Date }, { _id: false }),
        default: undefined
    },
    week: {
        type: new mongoose.Schema({ n: Number, xp: Number, at: Date }, { _id: false }),
        default: undefined
    },
    // Old device highs without replayable answers. Only the owner can read them.
    recordBests: { type: mongoose.Schema.Types.Mixed, select: false, default: undefined },
    // The site economy (lib/economy.js): login streak, today's counters, quests,
    // Season Pass, fight-call streak and looks. Read through normalizeEconomy.
    economy: {
        type: mongoose.Schema.Types.Mixed,
        default: undefined
    },
    // The linked Roblox player's progress in the game, read from their save (lib/roblox-sync.js):
    // { robloxId, snapshot (lib/roblox-save.js parseSave), at, checkedAt, error }.
    robloxGame: {
        type: mongoose.Schema.Types.Mixed,
        default: undefined
    },
    // Coins (the currency; stored under its old name, BattlePoints)
    battlePoints: {
        type: Number,
        default: 0,
        min: 0
    },
    // Profile animal avatar (stores animal name)
    profileAnimal: {
        type: String,
        default: randomProfileAnimal
    },
    // The players they want to beat in Extreme Diff (lib/rivals.js). Never loaded unless asked for.
    rivals: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
        default: undefined,
        select: false
    },
    // Absent on older accounts. A deliberate choice, including keeping a generated name.
    publicNameChosen: Boolean,
    gameDay: Number,
    signupDay: Number,
    starts: { type: mongoose.Schema.Types.Mixed, default: undefined },
    dareCode: { type: String, select: false },
    dareClock: { type: mongoose.Schema.Types.Mixed, select: false },
    dareMarks: { type: [String], default: undefined, select: false },
    dareRounds: { type: [String], default: undefined, select: false },
    dare: { type: mongoose.Schema.Types.Mixed, default: undefined },
    vipSerial: Number,
    extremeReviewKey: { type: String, select: false },
    pastScores: { type: mongoose.Schema.Types.Mixed, default: undefined },
    vip: {
        type: new mongoose.Schema({ n: Number, since: Date, until: Date, plan: String, payment: String }, { _id: false }),
        default: undefined
    },
    startedAs: String,
    // Username change tracking (limit 3 per week)
    usernameChanges: [{
        oldUsername: String,
        newUsername: String,
        changedAt: { type: Date, default: Date.now }
    }],
    // Every name the account had, the first choice too. Kept for good; `by` is the admin who changed it.
    // When the bell last showed a line for everybody (lib/news.js)
    newsAt: Date,
    nameHistory: {
        type: [{ _id: false, oldUsername: String, newUsername: String, changedAt: Date, by: mongoose.Schema.Types.ObjectId }],
        default: undefined
    },
    lastLogin: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true
});

UserSchema.index({ 'week.n': 1, 'week.xp': -1, 'week.at': 1, _id: 1 });
UserSchema.index({ lifetimeXp: -1, _id: 1 });
// The staff list still sorts by level.
UserSchema.index({ level: -1, xp: -1, lifetimeXp: -1, _id: 1 });
UserSchema.index({ createdAt: -1, _id: -1 });
UserSchema.index({ rivals: 1 }, { sparse: true });
UserSchema.index({ dareCode: 1 }, { unique: true, sparse: true });
UserSchema.index({ lastLogin: -1, _id: -1 });
UserSchema.index({ 'authProviders.provider': 1, 'authProviders.providerUserId': 1 }, { unique: true, sparse: true });

// Give the random profile animal as a free card with every new account, across
// password and all OAuth signup paths. Existing saves are upgraded atomically.
UserSchema.pre('validate', function() {
    if (this.isNew) this.firstProviderId = this.authProviders?.[0]?.providerUserId;
    if (this.isNew) this.signupMethod = this.authProviders?.[0]?.provider || 'password';
    if (this.isNew) this.economy = welcomeProfileEconomy(this.economy, this.profileAnimal);
});

// Hash password before saving
UserSchema.pre('save', async function() {
    if (!this.isModified('password')) return;
    if (!this.isNew) this.passwordChangedAt = new Date();

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Compare password method
UserSchema.methods.comparePassword = async function(candidatePassword) {
    if (!this.password) {
        throw new Error('Password field not loaded. Use .select("+password") when querying.');
    }
    return bcrypt.compare(candidatePassword, this.password);
};

// Set display name to username if not provided
UserSchema.pre('save', function() {
    if (!this.displayName) {
        this.displayName = this.username;
    }
});

// Prevent model recompilation in development
module.exports = mongoose.models.User || mongoose.model('User', UserSchema);
