import { NextResponse } from 'next/server';
import { query, errorMessage } from '@/lib/db';
import { allowedHouseIds, requireSession } from '@/lib/access';
import { fillPlaceholders } from '@/lib/messagePlaceholders';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_RECIPIENTS = 300;      // the free plan of the mail service allows 300 emails a day
const PARALLEL = 5;
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/(p|div|li|h1|h2|h3|blockquote|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * POST { templateId, reservationIds[] }
 * One separate email per guest (the guest's own address in "To"), sent through the free Brevo email
 * service. [Όνομα], [Επίθετο] and [Όνομα χρήστη] are replaced by that guest's name. The mail leaves under
 * the name of the logged-in user and their email is the Reply-To, so answers reach them.
 * The answer lists names and results, never the addresses.
 */
export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const apiKey = process.env.BREVO_API_KEY;
    const senderEmail = process.env.BREVO_SENDER_EMAIL;
    if (!apiKey || !senderEmail) {
      return NextResponse.json(
        { error: 'Δεν έχει ρυθμιστεί η υπηρεσία αποστολής email (λείπουν τα BREVO_API_KEY και BREVO_SENDER_EMAIL στον server).' },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const templateId = Number(body?.templateId);
    const ids = Array.isArray(body?.reservationIds)
      ? Array.from(new Set((body.reservationIds as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0)))
      : [];
    if (!Number.isInteger(templateId) || ids.length === 0) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    if (ids.length > MAX_RECIPIENTS) return NextResponse.json({ error: `Έως ${MAX_RECIPIENTS} παραλήπτες τη φορά (όριο της δωρεάν υπηρεσίας: ${MAX_RECIPIENTS} την ημέρα)` }, { status: 400 });

    const [template] = await query<{ subject: string; body: string }>(
      'select subject, body from public.message_templates where template_id = $1 and user_email = $2',
      [templateId, session.email]
    );
    if (!template) return NextResponse.json({ error: 'Το μήνυμα δεν βρέθηκε' }, { status: 404 });

    const houseIds = await allowedHouseIds(session);
    const guests = await query<{ reser_id: number; name: string | null; email: string | null }>(
      `select r.reser_id::int as reser_id, c.name, c.email
         from public.reservations r join public.customers c on c.custom_id = r.f_custom_id
        where r.reser_id = any($1::bigint[]) and r.f_house_aid = any($2::bigint[])
        order by r.reser_id`,
      [ids, houseIds]
    );

    const [person] = await query<{ person_name: string | null }>(
      `select coalesce(o.name, m.name) as person_name
         from public.user_accounts a
         left join public.owners o on o.owner_aid = a.f_owner_aid
         left join public.managers m on m.manager_aid = a.f_manager_aid
        where lower(a.email) = $1 limit 1`,
      [session.email.toLowerCase()]
    );
    const senderName = person?.person_name?.trim() || process.env.BREVO_SENDER_NAME || session.email;

    // One email per address, even if the guest came several times
    const seen = new Set<string>();
    const jobs: { reservationId: number; name: string; email: string }[] = [];
    const results: { reservationId: number; name: string; ok: boolean; error?: string }[] = [];
    for (const g of guests) {
      const email = g.email?.trim();
      const name = g.name?.trim() || '';
      if (!email) { results.push({ reservationId: g.reser_id, name, ok: false, error: 'Χωρίς email' }); continue; }
      if (seen.has(email.toLowerCase())) continue;
      seen.add(email.toLowerCase());
      jobs.push({ reservationId: g.reser_id, name, email });
    }

    const sendOne = async (job: { reservationId: number; name: string; email: string }) => {
      const html = fillPlaceholders(template.body, job.name, true);
      try {
        const res = await fetch(BREVO_URL, {
          method: 'POST',
          headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            replyTo: { name: senderName, email: session.email },
            to: [{ email: job.email, name: job.name || undefined }],
            subject: fillPlaceholders(template.subject, job.name, false) || '(χωρίς θέμα)',
            htmlContent: html || '<p></p>',
            textContent: htmlToText(html),
          }),
        });
        if (!res.ok) {
          console.error('Brevo send error:', res.status, await res.text().catch(() => ''));
          results.push({ reservationId: job.reservationId, name: job.name, ok: false, error: res.status === 401 ? 'Λάθος API key' : 'Η αποστολή απέτυχε' });
          return;
        }
        results.push({ reservationId: job.reservationId, name: job.name, ok: true });
      } catch (err) {
        console.error('Brevo send error:', err);
        results.push({ reservationId: job.reservationId, name: job.name, ok: false, error: 'Η αποστολή απέτυχε' });
      }
    };

    // a few at a time, so 100 emails take seconds and not minutes
    for (let i = 0; i < jobs.length; i += PARALLEL) {
      await Promise.all(jobs.slice(i, i + PARALLEL).map(sendOne));
    }

    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
