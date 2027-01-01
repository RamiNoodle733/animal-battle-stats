// The English card has lettering. Use its wordless game tile, keeping the feet and ears in frame.
import sharp from 'sharp';
await sharp('images/games/wrong-size/tile.webp').resize(1118, 630).extend({ left: 41, right: 41, extendWith: 'copy' })
    .jpeg({ quality: 92 }).toFile('images/games/wrong-size/preview-ja.jpg');
