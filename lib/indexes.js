'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Put the writes with a short wait first. Discover the rest, including models
// that no route has loaded yet. Model file names match their model names.
const first = ['RewardClaim', 'User', 'Vote', 'XpClaim', 'LeagueMember', 'MatchupVoteBallot',
    'MatchupVote', 'GameRound', 'TonRun', 'ExtremeRound'];
// An expiry index deletes rows by itself. These hold what people did or made: one that
// isn't there yet would take every old row at once, so it's only reported, never made.
const kept = new Set(['DeletedAccount', 'ExtremeFinish', 'OwnRound', 'SiteActivity']);
const jobs = new Map();
const ready = new Set();
let state = 'missing';
let left = false;
let run;

const spec = fields => Object.keys(fields).join(',');

async function wouldDelete(model) {
    const expiry = model.schema.indexes().find(([, options]) => options.expireAfterSeconds !== undefined);
    if (!expiry) return;
    const there = await model.collection.indexes().catch(() => []); // a new database has no collection yet
    if (there.some(({ key }) => spec(key) === spec(expiry[0]))) return;
    if (await model.collection.estimatedDocumentCount()) return spec(expiry[0]);
}

async function make(name) {
    let model;
    let reported = false;
    const report = (error, fields) => {
        if (!error) return;
        reported = true;
        // Mongo errors can contain the actual duplicate value.
        console.warn(`[indexes] ${name} ${Object.keys(fields).join(',')}`);
    };
    try {
        model = require('./models/' + name);
        if (model.schema.options.autoIndex === false) return;
        model.on('index-single-done', report);
        // Independent of the cached init() promise, which may have rejected
        // while the connection was opening with buffering disabled.
        const skip = kept.has(name) && await wouldDelete(model);
        if (skip) {
            left = true;
            console.warn(`[indexes] ${name} ${skip} not made, old rows stay`);
            for (const [fields, options] of model.schema.indexes()) {
                if (spec(fields) !== skip) await model.collection.createIndex(fields, options);
            }
        } else await model.createIndexes();
        ready.add(name);
    } catch {
        if (!reported) {
            const fields = model?.schema.indexes().map(([spec]) => Object.keys(spec).join(','));
            console.warn(`[indexes] ${name} ${fields?.join(' ') || 'unavailable'}`);
        }
        state = 'missing';
    } finally {
        model?.off('index-single-done', report);
    }
}

function jobFor(name) {
    if (!jobs.has(name)) jobs.set(name, Promise.withResolvers());
    return jobs.get(name);
}

async function build() {
    const files = fs.readdirSync(path.join(__dirname, 'models')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
    const names = new Set([...first.filter(name => files.includes(name)), ...files]);
    for (const name of names) {
        await make(name);
        jobFor(name).resolve();
    }
    if (state === 'making') state = left ? 'kept' : 'ready';
}

function startIndexes() {
    if (run) return run;
    state = 'making';
    // Yield before loading schemas. Only writers below wait on this pass.
    run = new Promise(resolve => setImmediate(resolve)).then(build).catch(() => {
        state = 'missing';
        console.warn('[indexes] model discovery failed');
        for (const job of jobs.values()) job.resolve();
    });
    return run;
}

function waitForIndexes(...models) {
    if (!run) return;
    return Promise.all(models.map(model => {
        if (ready.has(model.modelName)) return;
        const job = jobFor(model.modelName);
        // All callers share the first writer's deadline, even after timeout.
        if (!job.wait) {
            let timer;
            const limit = new Promise(resolve => { timer = setTimeout(resolve, 3000); });
            job.wait = Promise.race([job.promise, limit]).finally(() => clearTimeout(timer));
        }
        return job.wait;
    }));
}

module.exports = { startIndexes, waitForIndexes, indexStatus: () => state,
    indexUnconfirmed: model => Boolean(run) && !ready.has(model.modelName) };
