// Összeállítja az egyben bemásolható Google-szkriptet.
import { readFileSync, writeFileSync } from 'node:fs';

const olvas = (nev) => readFileSync(new URL(nev, import.meta.url), 'utf8');
writeFileSync(new URL('apps-script/Kod.gs', import.meta.url), `${olvas('apps-script/tarolo.gs')}
// ---------------------------------------------------------------------------
// Innentől a logika.js másolata. Ne itt módosítsd: npm run build
// ---------------------------------------------------------------------------

${olvas('logika.js')}`);
