// Russian letters, loaded only when the page speaks Russian (scripts/tongue.js, and tongue-pl.js says why not as CSS). The
// display font has none, so Inter's heaviest ones stand in for it.
import inter400 from '@fontsource/inter/files/inter-cyrillic-400-normal.woff2?url';
import inter600 from '@fontsource/inter/files/inter-cyrillic-600-normal.woff2?url';
import inter700 from '@fontsource/inter/files/inter-cyrillic-700-normal.woff2?url';
import inter800 from '@fontsource/inter/files/inter-cyrillic-800-normal.woff2?url';

for (const [family, files] of [['Inter', { 400: inter400, 600: inter600, 700: inter700, 800: inter800 }], ['Big Shoulders Display', { 700: inter700, 800: inter800, 900: inter800 }]]) {
    for (const [weight, file] of Object.entries(files)) document.fonts.add(new FontFace(family, `url("${file}")`, { weight, display: 'swap', unicodeRange: 'U+400-4FF' }));
}
