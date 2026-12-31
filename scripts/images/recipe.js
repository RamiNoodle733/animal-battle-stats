'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

function recipe(files, packages) {
    const versions = packages.map(name => {
        const file = path.join(root, 'node_modules', name, 'package.json');
        return [name, JSON.parse(fs.readFileSync(file, 'utf8')).version];
    });
    return digest(JSON.stringify([files.map(file => digest(fs.readFileSync(file))), versions]));
}

// The variant URLs include the source photo hash, but not the encoder.
const photoRecipe = () => recipe([path.join(__dirname, 'build-variants.js')], ['sharp']);
const canvasPackages = ['@napi-rs/canvas', '@fontsource/big-shoulders-display', '@fontsource/inter'];

function cardInputs(dir, metadata, currentRecipe) {
    const files = Object.create(null);
    let reusable = false;
    function remember(file) {
        const name = path.relative(dir, file).split(path.sep).join('/');
        if (Object.hasOwn(files, name)) return;
        try {
            files[name] = digest(fs.readFileSync(file));
        } catch (error) {
            // Missing art can appear later. Retry other read failures on every build.
            files[name] = error.code === 'ENOENT' ? null : 'unreadable';
        }
    }
    try {
        const saved = JSON.parse(fs.readFileSync(metadata, 'utf8'));
        if (!saved.files || typeof saved.files !== 'object' || Array.isArray(saved.files)) throw new Error('Invalid card inputs');
        reusable = saved.recipe === currentRecipe;
        for (const [name, hash] of Object.entries(saved.files)) {
            const file = path.resolve(dir, name);
            if (!file.startsWith(dir + path.sep)) throw new Error('Invalid card path');
            remember(file);
            if (files[name] === 'unreadable' || files[name] !== hash) reusable = false;
        }
    } catch {
        reusable = false;
    }
    return { reusable, remember, files };
}

module.exports = { recipe, photoRecipe, canvasPackages, cardInputs };
