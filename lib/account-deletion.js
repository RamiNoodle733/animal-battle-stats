'use strict';

// Deleting an account (profile → Account → Delete account): the player and what is stored about
// them. Their animal votes leave the fan totals, which are counted from the votes; fight-call
// totals keep their picks only as anonymous counts. Their comments and chat messages go with the
// replies under them (as when they delete one themselves), and their votes on other people's
// posts are taken back. Claims, tournament entries, their places in friends' leagues, presence and their visit records go too.
// Messages posted to the team's Discord/Slack feed before it was removed (4.27.0) can't be recalled.
//
// The account itself is removed last, so a run that fails part way can simply be run again.

const User = require('./models/User');
const Vote = require('./models/Vote');
const XpClaim = require('./models/XpClaim');
const RewardClaim = require('./models/RewardClaim');
const ExtremeFinish = require('./models/ExtremeFinish');
const ExtremeRound = require('./models/ExtremeRound');
const LeagueMember = require('./models/LeagueMember');
const { forgetNumber } = require('./player-numbers');
const SaveBackup = require('./models/SaveBackup');
const MatchupVoteBallot = require('./models/MatchupVoteBallot');
const TournamentSubmission = require('./models/TournamentSubmission');
const Comment = require('./models/Comment');
const ChatMessage = require('./models/ChatMessage');
const Presence = require('./models/Presence');
const SiteActivity = require('./models/SiteActivity');

// The ids of `roots` and every reply below them.
async function withReplies(Model, roots) {
    const seen = new Set(roots.map(String));
    const all = [...roots];
    let frontier = roots;
    while (frontier.length) {
        const children = await Model.find({ parentId: { $in: frontier } }, { _id: 1 }, { lean: true });
        frontier = children.map((child) => child._id).filter((id) => !seen.has(String(id)));
        frontier.forEach((id) => seen.add(String(id)));
        all.push(...frontier);
    }
    return all;
}

// Take a player's votes back off posts they voted on.
function withoutVoter(id, { score = false } = {}) {
    const drop = (field) => ({ $filter: { input: { $ifNull: [`$${field}`, []] }, cond: { $ne: ['$$this', id] } } });
    const stages = [{ $set: { upvotes: drop('upvotes'), downvotes: drop('downvotes') } }];
    if (score) stages.push({ $set: { voteScore: { $subtract: [{ $size: '$upvotes' }, { $size: '$downvotes' }] } } });
    return stages;
}

async function deleteAccount(userId, { copy = false, by = 'person' } = {}) {
    const user = await User.findById(userId);
    if (!user) return null;
    const id = user._id;
    const moved = await User.find({ movedTo: id }, { _id: 1 }, { lean: true });
    for (const account of moved) await deleteAccount(account._id, { copy, by });
    const removed = {};
    const accounts = await require('./event-accounts').loadAccounts();
    const events = accounts.query(accounts.ids.get(String(id)) || user);
    const snapshot = copy === true && await require('./account-copy').keepCopy(id, by);

    const ownComments = await Comment.find({ authorId: id }, { _id: 1, parentId: 1 }, { lean: true });
    const commentIds = await withReplies(Comment, ownComments.map((comment) => comment._id));
    removed.comments = commentIds.length ? (await Comment.deleteMany({ _id: { $in: commentIds } })).deletedCount || 0 : 0;
    const ownMessages = await ChatMessage.find({ authorId: id }, { _id: 1, parentId: 1 }, { lean: true });
    const messageIds = await withReplies(ChatMessage, ownMessages.map((message) => message._id));
    removed.messages = messageIds.length ? (await ChatMessage.deleteMany({ _id: { $in: messageIds } })).deletedCount || 0 : 0;
    await Comment.updateMany({ $or: [{ upvotes: id }, { downvotes: id }] }, withoutVoter(id, { score: true }), { updatePipeline: true });
    await ChatMessage.updateMany({ $or: [{ upvotes: id }, { downvotes: id }] }, withoutVoter(id), { updatePipeline: true });
    await require('./reports').removeAccount(id, ownComments, ownMessages, [...commentIds, ...messageIds]);

    removed.votes = (await Vote.deleteMany({ votedBy: id })).deletedCount || 0;
    removed.fightCalls = (await MatchupVoteBallot.deleteMany({ userId: id })).deletedCount || 0;
    await XpClaim.deleteMany({ userId: id });
    await RewardClaim.deleteMany({ userId: id });
    await ExtremeFinish.deleteMany({ userId: id });
    await require('./rare-board').remove(id);
    await require('./models/WeekWinner').updateMany({ user: id }, { $unset: { user: 1 } });
    await LeagueMember.deleteMany({ user: id });
    // Like league membership, shared tables stay out of the private account copy.
    const OwnRound = require('./models/OwnRound');
    await OwnRound.updateMany({ 'players.user': id }, { $pull: { players: { user: id } } });
    await OwnRound.updateMany({ user: id }, { $unset: { user: 1 }, $set: { name: 'Player' } });
    await forgetNumber(id);
    await SaveBackup.deleteOne({ _id: id });
    await TournamentSubmission.deleteMany({ userId: id });
    await Presence.deleteMany({ $or: [{ _id: `user:${id}` }, { userId: id }] });
    const tracking = require('./tracking-settings');
    const settings = await tracking.getTrackingSettings();
    if (settings.excludedAccounts.some(entry => entry.userId === String(id))) {
        await require('./models/SiteSetting').updateOne({ _id: 'tracking' }, { $pull: { 'value.excludedAccounts': { userId: String(id) } } });
        tracking.resetTrackingCache();
    }
    await User.updateMany({ rivals: id }, { $pull: { rivals: id } });
    await ExtremeRound.deleteMany({ u: id });
    await require('./held').forget(id);
    await require('./models/GameRound').deleteMany({ u: id });
    await require('./models/TonRun').deleteMany({ u: id });
    if (snapshot) {
        await SiteActivity.updateMany(events, { $set: { accountId: id, expiresAt: snapshot.expiresAt } }, { timestamps: false });
    } else {
        removed.activity = (await SiteActivity.deleteMany(events)).deletedCount || 0;
        // A retry from a page with the old promise must not leave a staged copy.
        const staged = await require('./models/DeletedAccount').findOneAndDelete({ _id: id });
        if (staged) await require('./models/AccountTally').deleteOne({ _id: staged.tallyId });
    }

    await require('./models/SundayMail').deleteMany({ userId: id });
    if (user.vipSerial || user.vip) await require('./vip').forget(String(id));
    await User.deleteOne({ _id: id });
    return { username: user.username, removed };
}

module.exports = { deleteAccount };
