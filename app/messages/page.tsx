'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Bold, ClipboardCopy, FileText, Italic, Link2, List, Mail, MessageSquare, Pencil, Plus, RefreshCw, Star, Trash2, Underline, Users, X } from 'lucide-react';
import { Reservation } from '@/lib/models';
import { splitName } from '@/lib/messagePlaceholders';
import type { RecipientRow } from '@/lib/recipientsDocx';
import { useAuth } from '@/context/AuthContext';

interface MessageTemplate { id: number; title: string; subject: string; body: string }

const ALLOWED_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A', 'H1', 'H2', 'H3', 'DIV', 'SPAN', 'BLOCKQUOTE']);
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'SVG', 'MATH']);

/** The HTML of a message without anything active: only simple formatting tags, no attributes except safe links */
function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const clean = (node: Element) => {
    Array.from(node.children).forEach(child => {
      if (DROPPED_TAGS.has(child.tagName)) { child.remove(); return; }
      clean(child);
      if (!ALLOWED_TAGS.has(child.tagName)) { child.replaceWith(...Array.from(child.childNodes)); return; }
      Array.from(child.attributes).forEach(attr => {
        const safeLink = child.tagName === 'A' && attr.name === 'href' && /^(https?:|mailto:)/i.test(attr.value.trim());
        if (!safeLink) child.removeAttribute(attr.name);
      });
      if (child.tagName === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noopener noreferrer'); }
    });
  };
  clean(doc.body);
  return doc.body.innerHTML;
}

/** Plain text of an HTML message (a mailto link can only carry text) */
function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  doc.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  doc.querySelectorAll('li').forEach(li => li.prepend('- '));
  doc.querySelectorAll('p, div, li, h1, h2, h3, blockquote, ul, ol').forEach(el => el.append('\n'));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

const yearOf = (iso: string | null | undefined) => (iso || '').slice(0, 4);

function formatDay(iso: string | null | undefined) {
  const [y, m, d] = (iso || '').slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

/**
 * Communication / Messages. Left: the message. Right: the guests of every year, with how many times each
 * has come, nationality, whether the booking was cancelled and the rating they gave. The email of a guest
 * is never shown; it is only used to address the message to the guests that are ticked.
 */
export default function MessagesPage() {
  const { theme, selectedHouseId } = useAuth();
  const isDark = theme === 'dark';

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // The saved messages (kept in the database) and the one chosen
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ id: number | null; title: string; subject: string; body: string } | null>(null);
  const [editorError, setEditorError] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [sendReport, setSendReport] = useState<{ sent: number; failed: { name: string; error?: string }[] } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  // Filters of the list
  const [rankFilter, setRankFilter] = useState('ALL');
  const [nationalityFilter, setNationalityFilter] = useState('ALL');
  const [cancelFilter, setCancelFilter] = useState<'ALL' | 'ONLY' | 'NONE'>('ALL');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/reservations', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Αδυναμία φόρτωσης');
        setReservations(json.reservations || []);
        // The ticked guests are kept in the database, so they are still ticked after a reload
        const selRes = await fetch('/api/message-selections', { cache: 'no-store' });
        if (selRes.ok) setSelected(new Set<number>((await selRes.json()).ids || []));
        const tplRes = await fetch('/api/message-templates', { cache: 'no-store' });
        if (tplRes.ok) {
          const list: MessageTemplate[] = (await tplRes.json()).templates || [];
          setTemplates(list);
          setTemplateId(list[0]?.id ?? null);
        }
      } catch (err: any) {
        setError(err.message || 'Αδυναμία φόρτωσης');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // How many times each guest has come: their reservations that were not cancelled
  const visits = useMemo(() => {
    const map = new Map<number, number>();
    reservations.forEach(r => {
      if (r.canceled || !r.f_custom_id) return;
      map.set(r.f_custom_id, (map.get(r.f_custom_id) || 0) + 1);
    });
    return map;
  }, [reservations]);

  // One row per reservation, grouped by the year of the arrival (newest year first)
  const years = useMemo(() => {
    const shown = reservations.filter(r => {
      if (selectedHouseId !== 'ALL' && r.f_house_aid !== selectedHouseId) return false;
      if (nationalityFilter !== 'ALL' && (r.customers?.nationality?.nationality?.trim() || '') !== nationalityFilter) return false;
      if (cancelFilter === 'ONLY' && !r.canceled) return false;
      if (cancelFilter === 'NONE' && r.canceled) return false;
      const rank = r.rank === null || r.rank === undefined ? null : Number(r.rank);
      if (rankFilter === 'NONE') return rank === null;
      if (rankFilter === 'LOW') return rank !== null && rank < 7;
      if (rankFilter !== 'ALL') return rank !== null && rank >= Number(rankFilter);
      return true;
    });
    const byYear = new Map<string, Reservation[]>();
    shown.forEach(r => {
      const y = yearOf(r.start_date);
      if (!y) return;
      byYear.set(y, [...(byYear.get(y) || []), r]);
    });
    return Array.from(byYear)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([year, list]) => ({
        year,
        list: list.sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '')),
      }));
  }, [reservations, selectedHouseId, nationalityFilter, cancelFilter, rankFilter]);

  // Nationalities that exist in the data, for the filter
  const nationalities = useMemo(
    () => Array.from(new Set(reservations.map(r => r.customers?.nationality?.nationality?.trim()).filter((n): n is string => !!n))).sort((a, b) => a.localeCompare(b)),
    [reservations]
  );

  // Ticks or unticks these reservations on the screen at once, then saves it; a failed save is taken back
  const saveSelection = async (ids: number[], on: boolean) => {
    if (ids.length === 0) return;
    const apply = (value: boolean) =>
      setSelected(prev => {
        const next = new Set(prev);
        ids.forEach(id => (value ? next.add(id) : next.delete(id)));
        return next;
      });
    apply(on);
    try {
      const res = await fetch('/api/message-selections', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, selected: on }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Αποτυχία αποθήκευσης');
      setSaveError('');
    } catch (err: any) {
      apply(!on);
      setSaveError(err.message || 'Αποτυχία αποθήκευσης της επιλογής');
    }
  };

  const toggle = (id: number) => saveSelection([id], !selected.has(id));

  // Guests of the list on the screen that have an email, so they can be ticked
  const visibleIds = useMemo(
    () => years.flatMap(y => y.list).filter(r => r.customers?.email).map(r => r.reser_id),
    [years]
  );

  const toggleYear = (list: Reservation[]) => {
    const ids = list.filter(r => r.customers?.email).map(r => r.reser_id);
    const allOn = ids.length > 0 && ids.every(id => selected.has(id));
    saveSelection(ids, !allOn);
  };

  // The addresses of the ticked guests, each once; they are only put into the mail, never on the screen
  const recipients = useMemo(() => {
    const mails = new Set<string>();
    years.forEach(y => y.list.forEach(r => {
      const mail = r.customers?.email?.trim();
      if (selected.has(r.reser_id) && mail) mails.add(mail);
    }));
    return Array.from(mails);
  }, [years, selected]);

  // One row per address of the ticked guests on the screen, for the Word file of a mail merge
  const recipientRows = useMemo(() => {
    const seen = new Set<string>();
    const rows: RecipientRow[] = [];
    years.forEach(y => y.list.forEach(r => {
      const email = r.customers?.email?.trim();
      if (!selected.has(r.reser_id) || !email || seen.has(email.toLowerCase())) return;
      seen.add(email.toLowerCase());
      const { first, last, full } = splitName(r.customers?.name || '');
      rows.push({
        firstName: first,
        lastName: last,
        fullName: full,
        email,
        nationality: r.customers?.nationality?.nationality?.trim() || '',
        house: r.houses?.house_name?.trim() || '',
        network: r.platforms?.name?.trim() || '',
        year: y.year,
      });
    }));
    return rows;
  }, [years, selected]);

  // The recipients as a Word file with one table, to use as the data source of a Word mail merge
  const exportWord = async () => {
    if (recipientRows.length === 0) return;
    setNotice('');
    try {
      const [{ Packer }, { buildRecipientsDocument }] = await Promise.all([import('docx'), import('@/lib/recipientsDocx')]);
      const blob = await Packer.toBlob(buildRecipientsDocument(recipientRows));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `paraliptes-${new Date().toISOString().slice(0, 10)}.docx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Αποθηκεύτηκε λίστα με ${recipientRows.length} παραλήπτες. Άνοιξε νέο έγγραφο στο Word → Mailings → Select Recipients → Use an Existing List.`);
    } catch (err: any) {
      setNotice(err?.message || 'Αποτυχία δημιουργίας του αρχείου Word');
    }
  };

  const template = templates.find(t => t.id === templateId) ?? null;

  // Reservations of the ticked guests on the screen: the server sends one email to each address
  const recipientReservationIds = useMemo(
    () => years.flatMap(y => y.list).filter(r => selected.has(r.reser_id) && r.customers?.email?.trim()).map(r => r.reser_id),
    [years, selected]
  );

  // One separate email per guest, sent by the server through the email service; the guest's own name
  // goes where [Όνομα], [Επίθετο] or [Όνομα χρήστη] stands
  const sendMessages = async () => {
    if (!template || recipients.length === 0 || sending) return;
    if (!window.confirm(`Να σταλούν ${recipients.length} ξεχωριστά email με το μήνυμα «${template.title}»;`)) return;
    setSending(true);
    setSendReport(null);
    setNotice('');
    try {
      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: template.id, reservationIds: recipientReservationIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Αποτυχία αποστολής');
      const results: { ok: boolean; name: string; error?: string }[] = json.results || [];
      setSendReport({ sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok) });
    } catch (err: any) {
      setNotice(err.message || 'Αποτυχία αποστολής');
    } finally {
      setSending(false);
    }
  };

  // The formatted message on the clipboard, to paste into the mail when the formatting matters
  const copyMessage = async () => {
    if (!template) return;
    try {
      const html = sanitizeHtml(template.body);
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([htmlToText(template.body)], { type: 'text/plain' }),
      })]);
      setNotice('Το μήνυμα αντιγράφηκε. Κάνε επικόλληση (Ctrl+V) στο email.');
    } catch {
      setNotice('Δεν επιτρέπεται η πρόσβαση στο clipboard από τον browser');
    }
  };

  const openEditor = (t: MessageTemplate | null) => {
    setEditorError('');
    setEditor({ id: t?.id ?? null, title: t?.title ?? '', subject: t?.subject ?? '', body: t?.body ?? '' });
  };

  // The editable area gets its content once, when the popup opens (typing must not be overwritten)
  useEffect(() => {
    if (editor && editorRef.current) editorRef.current.innerHTML = sanitizeHtml(editor.body);
  }, [editor?.id, editor === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const format = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  };

  const saveEditor = async () => {
    if (!editor) return;
    const body = sanitizeHtml(editorRef.current?.innerHTML || '');
    setEditorBusy(true);
    setEditorError('');
    try {
      const res = await fetch('/api/message-templates', {
        method: editor.id === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editor.id, title: editor.title, subject: editor.subject, body }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Αποτυχία αποθήκευσης');
      const saved: MessageTemplate = json.template;
      setTemplates(prev => (editor.id === null ? [...prev, saved] : prev.map(t => (t.id === saved.id ? saved : t)))
        .sort((x, y) => x.title.localeCompare(y.title)));
      setTemplateId(saved.id);
      setEditor(null);
    } catch (err: any) {
      setEditorError(err.message || 'Αποτυχία αποθήκευσης');
    } finally {
      setEditorBusy(false);
    }
  };

  const deleteTemplate = async () => {
    if (!template || !window.confirm(`Να διαγραφεί το μήνυμα «${template.title}»;`)) return;
    const res = await fetch(`/api/message-templates?id=${template.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setNotice((await res.json().catch(() => ({})))?.error || 'Αποτυχία διαγραφής');
      return;
    }
    const rest = templates.filter(t => t.id !== template.id);
    setTemplates(rest);
    setTemplateId(rest[0]?.id ?? null);
  };

  const panel = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300';
  const input = isDark
    ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-600'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  return (
    <div className="h-full flex flex-col max-w-6xl mx-auto w-full overflow-hidden space-y-4">
      <div className={`p-4 rounded-2xl border-2 shadow-md shrink-0 ${panel}`}>
        <h1 className="text-2xl font-bold tracking-wide flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-sky-400" />
          <span>Επικοινωνία / Μηνύματα</span>
        </h1>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4 overflow-y-auto lg:overflow-hidden pb-20 lg:pb-0">
        {/* Left: the message */}
        <div className={`p-4 rounded-2xl border space-y-3 self-start ${panel}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-sm text-slate-400 uppercase tracking-wide">Επιλογή Μηνύματος</h2>
            <select
              value={templateId ?? ''}
              onChange={e => { setTemplateId(e.target.value ? Number(e.target.value) : null); setNotice(''); setSendReport(null); }}
              aria-label="Επιλογή Μηνύματος"
              className={`flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border text-xs font-bold focus:outline-none cursor-pointer ${input}`}
            >
              {templates.length === 0 && <option value="">Δεν υπάρχουν μηνύματα</option>}
              {templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            {template && (
              <>
                <button type="button" onClick={() => openEditor(template)} title="Επεξεργασία μηνύματος"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-sky-400 hover:bg-sky-500/10 cursor-pointer">
                  <Pencil className="w-4 h-4" />
                </button>
                <button type="button" onClick={deleteTemplate} title="Διαγραφή μηνύματος"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {template ? (
            <div className="space-y-2">
              {template.subject && <div className="text-sm font-bold">Θέμα: <span className="font-semibold text-slate-300">{template.subject}</span></div>}
              {/* Sandboxed: nothing in the message can run or reach the page */}
              <iframe
                title="Προεπισκόπηση μηνύματος"
                sandbox=""
                srcDoc={`<base target="_blank"><body style="margin:12px;font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff">${sanitizeHtml(template.body)}</body>`}
                className="w-full h-64 rounded-xl border border-slate-700 bg-white"
              />
            </div>
          ) : (
            <p className="text-xs text-slate-500">Φτιάξε ένα μήνυμα με το κουμπί «Νέο Μήνυμα».</p>
          )}

          {notice && <p className="text-[11px] font-semibold text-sky-400">{notice}</p>}
          {sendReport && (
            <div className={`p-3 rounded-xl border text-xs space-y-1 ${sendReport.failed.length ? 'border-amber-500/30 bg-amber-500/10' : 'border-emerald-500/30 bg-emerald-500/10'}`}>
              <p className="font-bold text-emerald-400">Στάλθηκαν {sendReport.sent} email.</p>
              {sendReport.failed.length > 0 && (
                <p className="font-semibold text-amber-400">
                  Δεν στάλθηκαν: {sendReport.failed.map(f => `${f.name || 'Άγνωστος'} (${f.error || 'σφάλμα'})`).join(', ')}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Επιλεγμένοι επισκέπτες: <b className="text-sky-400">{recipients.length}</b>
              <span className="ml-1">(ένα email ανά επισκέπτη· τα email δεν εμφανίζονται)</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => openEditor(null)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                <span>Νέο Μήνυμα</span>
              </button>
              <button type="button" onClick={exportWord} disabled={recipientRows.length === 0}
                title="Λίστα παραληπτών σε Word, για Mail Merge (Όνομα, Επίθετο, Email...)"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}>
                <FileText className="w-3.5 h-3.5" />
                <span>Εξαγωγή Word</span>
              </button>
              <button type="button" onClick={copyMessage} disabled={!template} title="Αντιγραφή με μορφοποίηση, για επικόλληση στο email"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}>
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Αντιγραφή</span>
              </button>
              <button
                type="button"
                onClick={sendMessages}
                disabled={recipients.length === 0 || !template || sending}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {sending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                <span>{sending ? 'Αποστολή...' : `Αποστολή (${recipients.length})`}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: the guests per year */}
        <div className={`rounded-2xl border overflow-y-auto min-h-0 ${panel}`}>
          <div className={`sticky top-0 z-20 flex flex-wrap items-center gap-2 px-4 py-2.5 border-b ${
            isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
          }`}>
            {([
              ['Αξιολόγηση', rankFilter, setRankFilter, [['ALL', 'Όλες οι αξιολογήσεις'], ['9', '9 και πάνω'], ['8', '8 και πάνω'], ['7', '7 και πάνω'], ['LOW', 'Κάτω από 7'], ['NONE', 'Χωρίς αξιολόγηση']]],
              ['Εθνικότητα', nationalityFilter, setNationalityFilter, [['ALL', 'Όλες οι εθνικότητες'], ...nationalities.map(n => [n, n])]],
              ['Ακυρωμένοι', cancelFilter, setCancelFilter as (v: string) => void, [['ALL', 'Όλοι'], ['ONLY', 'Μόνο ακυρωμένοι'], ['NONE', 'Χωρίς ακυρωμένους']]],
            ] as [string, string, (v: string) => void, string[][]][]).map(([label, value, set, options]) => (
              <select
                key={label}
                value={value}
                onChange={e => set(e.target.value)}
                aria-label={label}
                title={label}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold focus:outline-none cursor-pointer max-w-[170px] ${
                  isDark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
                }`}
              >
                {options.map(([v, t]) => <option key={v} value={v}>{label === 'Ακυρωμένοι' && v === 'ALL' ? 'Ακυρωμένοι: όλοι' : t}</option>)}
              </select>
            ))}

            {/* Select / undo for every guest on the screen */}
            <div className="w-full flex items-center gap-2">
              <button
                type="button"
                onClick={() => saveSelection(visibleIds, true)}
                disabled={visibleIds.length === 0}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Επιλογή
              </button>
              <button
                type="button"
                onClick={() => saveSelection(visibleIds, false)}
                disabled={visibleIds.length === 0}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Αναίρεση
              </button>
              <span className="text-[11px] text-slate-500">για τις {visibleIds.length} εγγραφές της οθόνης</span>
              {saveError && <span className="text-[11px] font-semibold text-red-400">{saveError}</span>}
            </div>
          </div>
          {loading ? (
            <div className="p-10 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" /> Φόρτωση...
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-red-400">{error}</div>
          ) : years.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-sm">Δεν βρέθηκαν επισκέπτες.</div>
          ) : (
            years.map(({ year, list }) => (
              <div key={year}>
                <div className={`flex items-center justify-between px-4 py-2 border-b ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'
                }`}>
                  <span className="font-bold text-sky-400 flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    {year}
                    <span className="text-xs text-slate-400 font-semibold">({list.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleYear(list)}
                    className="text-[11px] font-bold text-slate-400 hover:text-sky-400 cursor-pointer"
                  >
                    Επιλογή όλων
                  </button>
                </div>

                <ul className="divide-y divide-slate-800/40">
                  {list.map(r => {
                    const times = r.f_custom_id ? visits.get(r.f_custom_id) || 0 : 0;
                    const hasMail = !!r.customers?.email;
                    return (
                      <li key={r.reser_id} className="flex items-start gap-3 px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(r.reser_id)}
                          disabled={!hasMail}
                          onChange={() => toggle(r.reser_id)}
                          title={hasMail ? undefined : 'Ο επισκέπτης δεν έχει email'}
                          className="mt-1 accent-sky-500 disabled:opacity-30"
                        />
                        <div className="min-w-0 flex-1 text-sm">
                          <div className={`font-bold flex flex-wrap items-center gap-x-1.5 ${r.canceled ? 'line-through text-rose-500' : ''}`}>
                            <span>{r.customers?.name || 'Άγνωστος'}</span>
                            <span className="text-slate-400 font-semibold no-underline">({times})</span>
                            {r.customers?.nationality?.nationality && (
                              <span className="text-xs font-semibold text-sky-400">{r.customers.nationality.nationality.trim()}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                            <span>{formatDay(r.start_date)} - {formatDay(r.end_date)}</span>
                            {r.platforms?.name && (
                              <span className="font-semibold text-violet-400" title="Δίκτυο (πλατφόρμα κράτησης)">{r.platforms.name.trim()}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs font-bold">
                          {r.canceled && (
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400">
                              <Ban className="w-3 h-3" /> Ακύρωση
                            </span>
                          )}
                          {r.rank !== null && r.rank !== undefined && (
                            <span className="flex items-center gap-1 text-amber-400" title="Αξιολόγηση επισκέπτη">
                              <Star className="w-3.5 h-3.5 fill-amber-400" />
                              {Number(r.rank).toLocaleString('el-GR', { maximumFractionDigits: 1 })}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>

      {/* New / edit message popup: write it, or paste it from anywhere */}
      {editor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onMouseDown={e => { if (e.target === e.currentTarget && !editorBusy) setEditor(null); }}>
          <div className={`w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border p-5 space-y-3 shadow-2xl ${panel}`}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{editor.id === null ? 'Νέο Μήνυμα' : 'Επεξεργασία Μηνύματος'}</h3>
              <button type="button" onClick={() => setEditor(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer" aria-label="Κλείσιμο">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={editor.title}
              onChange={e => setEditor({ ...editor, title: e.target.value })}
              placeholder="Τίτλος μηνύματος (για τη λίστα)"
              className={`w-full px-3 py-2 rounded-xl border text-sm focus:outline-none focus:border-sky-500 ${input}`}
            />
            <input
              value={editor.subject}
              onChange={e => setEditor({ ...editor, subject: e.target.value })}
              placeholder="Θέμα του email"
              className={`w-full px-3 py-2 rounded-xl border text-sm focus:outline-none focus:border-sky-500 ${input}`}
            />
            <div className="flex flex-wrap items-center gap-1">
              {([
                [Bold, 'Έντονα', () => format('bold')],
                [Italic, 'Πλάγια', () => format('italic')],
                [Underline, 'Υπογράμμιση', () => format('underline')],
                [List, 'Λίστα', () => format('insertUnorderedList')],
                [Link2, 'Σύνδεσμος', () => { const url = window.prompt('Διεύθυνση συνδέσμου (https://...)'); if (url) format('createLink', url); }],
              ] as [typeof Bold, string, () => void][]).map(([Icon, label, run]) => (
                <button key={label} type="button" title={label} onMouseDown={e => e.preventDefault()} onClick={run}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-sky-400 hover:bg-sky-500/10 cursor-pointer">
                  <Icon className="w-4 h-4" />
                </button>
              ))}
              <span className="ml-2 text-[11px] text-slate-500">Επικόλληση από άλλο κείμενο: Ctrl+V. Γράψε <b>[Όνομα χρήστη]</b> εκεί που θέλεις το όνομα του επισκέπτη.</span>
            </div>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-label="Κείμενο μηνύματος"
              className="min-h-[220px] max-h-[40vh] overflow-y-auto px-3 py-2 rounded-xl border text-sm focus:outline-none focus:border-sky-500 bg-white text-slate-900 border-slate-300"
            />
            {editorError && <p className="text-xs font-semibold text-red-400">{editorError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditor(null)} disabled={editorBusy}
                className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'}`}>
                Ακύρωση
              </button>
              <button type="button" onClick={saveEditor} disabled={editorBusy || !editor.title.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                {editorBusy ? 'Αποθήκευση...' : 'Αποθήκευση'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
