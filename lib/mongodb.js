/**
 * MongoDB Connection Utility for Vercel Serverless Functions
 * 
 * This module handles MongoDB connection with proper caching
 * for serverless environments to avoid connection pool exhaustion.
 */

const mongoose = require('mongoose');
const { startIndexes } = require('./indexes');

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
    throw new Error('Please define the MONGODB_URI environment variable inside .env.local or Vercel Environment Variables');
}

/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development. This prevents connections growing exponentially
 * during API Route usage.
 */
let cached = global.mongoose;

if (!cached) {
    cached = global.mongoose = { conn: null, promise: null };
}

// What the database agreed to. Only for the log: it looks into the driver, so it must never break a start.
function compressionOf(conn) {
    try {
        for (const server of conn.connection.getClient().topology.s.servers.values()) {
            for (const one of server.pool.connections) if (one.description.compressor) return one.description.compressor;
        }
        return 'none';
    } catch {
        return 'unknown';
    }
}

/**
 * Connect to MongoDB with caching for serverless functions
 * @returns {Promise<mongoose.Connection>} Mongoose connection
 */
async function connectToDatabase() {
    if (cached.conn && mongoose.connection.readyState === 1) {
        return cached.conn;
    }

    if (cached.conn) {
        cached.conn = null;
        cached.promise = null;
    }

    if (!cached.promise) {
        const opts = {
            bufferCommands: false,
            autoIndex: false, // one explicit, sequential pass after connect
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            // Each server has a separate round-trip hello even while its monitor
            // streams. The streaming timeout is the sum of these two waits.
            heartbeatFrequencyMS: 30000,
            connectTimeoutMS: 20000,
            socketTimeoutMS: 45000,
            // The database may move only so many bytes a week, and rows shrink to a fraction on the way.
            compressors: ['zlib'],
        };

        cached.promise = mongoose.connect(MONGODB_URI, opts).then(conn => {
            startIndexes();
            console.log('[mongo] compression:', compressionOf(conn));
            return conn;
        });
    }

    try {
        cached.conn = await cached.promise;
    } catch (e) {
        cached.promise = null;
        throw e;
    }

    return cached.conn;
}

module.exports = { connectToDatabase };
