'use strict';

// A moved profile and its scores stay in the database, outside public reads and active saves.
module.exports = function activePlayers(schema) {
    schema.add({ movedTo: { type: schema.base.Schema.Types.ObjectId, select: false } });
    schema.pre(/^(find|countDocuments|distinct|update|replace)/, function () {
        this.where({ movedTo: { $exists: false } });
    });
    schema.pre('aggregate', function () {
        this.pipeline().unshift({ $match: { movedTo: { $exists: false } } });
    });
};
