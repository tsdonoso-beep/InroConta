// The dates of the kardex comparison, in Lima time (UTC−5 all year, no daylight saving): what an
// <input type="datetime-local"> shows and takes, the shortcuts «desde…» and where the comparison
// starts when nothing was chosen. Pure (`now` is a parameter), so tests/unit can check them.

const LIMA = 5 * 3600_000;

/** An instant as Lima's «yyyy-mm-ddTHH:MM». */
export const limaLocal = (d: Date) => new Date(d.getTime() - LIMA).toISOString().slice(0, 16);

/** Lima's «yyyy-mm-ddTHH:MM» as an ISO instant; '' when it is not one. */
export const fromLima = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00-05:00`).toISOString() : '');

/** Today in Lima, yyyy-mm-dd. */
export const todayLima = (now = new Date()) => limaLocal(now).slice(0, 10);

const DAY = 86400_000;

/** «2026-11-02T14:28» → «02/11 14:28». */
const short = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}`;

/** The shortcuts next to the date: the last uploaded Excel (if any), a week ago, the 1st of this and of last month, the first reading. */
export function sincePresets(firstReadAt: string, lastDownload: string, now = new Date()): { label: string; value: string }[] {
    const today = limaLocal(now);
    const y = Number(today.slice(0, 4)),
        m = Number(today.slice(5, 7));
    const prev = m === 1 ? `${y - 1}-12-01T00:00` : `${y}-${String(m - 1).padStart(2, '0')}-01T00:00`;
    return [
        ...(lastDownload ? [{ label: `Desde mi último Excel subido (${short(lastDownload)})`, value: lastDownload }] : []),
        { label: 'Hace 7 días', value: limaLocal(new Date(now.getTime() - 7 * DAY)) },
        { label: 'Desde el 1 de este mes', value: `${today.slice(0, 8)}01T00:00` },
        { label: 'Desde el 1 del mes pasado', value: prev },
        ...(firstReadAt ? [{ label: 'Desde que el robot lee el kardex', value: limaLocal(new Date(firstReadAt)) }] : []),
    ];
}

/**
 * Where «desde una fecha» starts when nothing was chosen: the last Excel this person uploaded, else a
 * week ago, but never before the robot's history (that would open the screen with a warning).
 */
export function defaultSince(firstReadAt: string, lastDownload: string, now = new Date()): string {
    if (lastDownload) return lastDownload;
    const week = limaLocal(new Date(now.getTime() - 7 * DAY));
    const first = firstReadAt ? limaLocal(new Date(firstReadAt)) : '';
    return first > week ? first : week;
}
