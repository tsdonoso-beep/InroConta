// Which months may have what Buscar factura is asked for, said as filters of the base (PostgREST)
// on `comprobante`: the browser that does not have the months yet (its first visit) gets them
// searched on the server, only those months (docs/ESTRATEGIA-DE-CARGA.md: never more than 1.5 s).
// Broader than search.ts on purpose: a month too many only costs a month read from the cache;
// a month missing would lose a document. Pure, so the tests drive it.

const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
/** Only what may go into a PostgREST filter without breaking it. */
const safe = (t: string) => t.replace(/[^A-Z0-9Ñ ]/g, '');

export type Candidates =
    /** An `or=(…)` over the columns of comprobante. */
    | { kind: 'or'; filter: string }
    /** Words of the other party's name: every one in its razón social. */
    | { kind: 'words'; words: string[] }
    /** Nothing to search: every month. */
    | { kind: 'all' };

export function candidates(query: string): Candidates {
    const Q = plain(query.trim());
    if (!Q) return { kind: 'all' };
    const plate = Q.replace(/[^A-Z0-9]/g, '');
    const clauses: string[] = [];
    if (/^[A-Z0-9]{6}$/.test(plate) && /[A-Z].*[A-Z]/.test(plate)) clauses.push(`placa.ilike.*${plate.slice(0, 3)}*${plate.slice(3)}*`);
    const dua = /^(\d{3})[\s-]+20\d\d[\s-]+(?:\d{2}[\s-]+)?0*(\d+)$/.exec(Q);
    if (dua) return { kind: 'or', filter: `and(serie.eq.${dua[1]},numero.like.*${dua[2]})` };
    const series = /^([A-Z0-9]{3,4})[\s-]+0*(\d+)$/.exec(Q);
    if (series) clauses.push(`and(serie.eq.${series[1]},numero.like.*${series[2]})`);
    else if (/^\d{11}$/.test(Q)) clauses.push(`emisor_ruc.eq.${Q}`, `receptor_ruc.eq.${Q}`);
    else if (/^\d{1,8}$/.test(Q)) clauses.push(`numero.like.*${Number(Q)}`);
    else {
        const bare = query.trim().replace(/^S\/\s*|^US\$\s*/i, '');
        if (/^-?[\d,]*\.\d{1,2}$/.test(bare)) {
            const amount = Math.abs(Number(bare.replace(/[^\d.-]/g, '')));
            clauses.push(`total.eq.${amount}`, `total.eq.${-amount}`);
        }
    }
    if (clauses.length) return { kind: 'or', filter: clauses.join(',') };
    const words = safe(Q)
        .split(/\s+/)
        .filter((w) => w.length > 1);
    return words.length ? { kind: 'words', words } : { kind: 'all' };
}
