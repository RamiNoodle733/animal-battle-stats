'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function generate() {
    const wrap = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
    const owner = crypto.generateKeyPairSync('ed25519');
    const pem = key => key.export({ type: 'pkcs8', format: 'pem' });
    const id = crypto.randomUUID();
    return {
        publicKeys: { ready: true, id, wrap: wrap.publicKey.export({ type: 'spki', format: 'pem' }),
            owner: owner.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') },
        privateKeys: { id, unwrap: pem(wrap.privateKey), sign: pem(owner.privateKey) }
    };
}

function make(folder) {
    if (!folder) throw new Error();
    const repo = fs.realpathSync(path.resolve(__dirname, '../..'));
    const target = path.resolve(folder);
    // Resolve junctions before making even the first directory.
    let parent = target;
    while (!fs.existsSync(parent)) {
        if (path.dirname(parent) === parent) throw new Error();
        parent = path.dirname(parent);
    }
    const relative = path.relative(repo, fs.realpathSync(parent));
    if (!(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))) throw new Error();
    fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    const { privateKeys, publicKeys } = generate();
    fs.writeFileSync(path.join(target, 'abs-private.json'), JSON.stringify(privateKeys), { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(repo, 'config/backup-keys.json'), JSON.stringify(publicKeys, null, 2) + '\n');
}

if (require.main === module) {
    try {
        make(process.argv[2]);
        console.log('Created the private file and updated the public keys.');
    } catch {
        console.error('Key setup failed. Use a new private folder outside the repository.');
        process.exitCode = 1;
    }
}
module.exports = { generate };
