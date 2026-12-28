import { NextResponse } from 'next/server';
import { query, RESERVATION_WITH_RELATIONS, CUSTOMER_WITH_NATIONALITY, errorMessage } from '@/lib/db';
import { ensureReservationEstimatedCostColumn } from '@/lib/schema';
import { allowedHouseIds, customerInScopeSql, requireSession } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Only the houses of the logged-in user, with their reservations and customers
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    await ensureReservationEstimatedCostColumn();
    const houseIds = await allowedHouseIds(session);
    const [houses, reservations, taxKlimaka, taxItems, platforms, nationalities, customers, houseOwners] = await Promise.all([
      query('select to_jsonb(h) as row from public.houses h where h.house_aid = any($1::bigint[])', [houseIds]).then(r => r.map(x => x.row)),
      query(
        `select ${RESERVATION_WITH_RELATIONS} as row from public.reservations r
          where r.f_house_aid = any($1::bigint[]) order by r.start_date asc, r.reser_id`,
        [houseIds]
      ).then(r => r.map(x => x.row)),
      query('select to_jsonb(t) as row from public.tax_klimaka t').then(r => r.map(x => x.row)),
      query('select to_jsonb(t) as row from public.tax_klimaka_items t order by t.from_amount asc').then(r => r.map(x => x.row)),
      query('select to_jsonb(p) as row from public.platforms p').then(r => r.map(x => x.row)),
      query('select to_jsonb(n) as row from public.nationality n order by n.nationality collate "und-x-icu" asc, n.nationality_aid').then(r => r.map(x => x.row)),
      query(
        `select ${CUSTOMER_WITH_NATIONALITY} as row from public.customers c
          where ${customerInScopeSql('c', '$1')} order by c.name collate "und-x-icu" asc, c.custom_id`,
        [houseIds]
      ).then(r => r.map(x => x.row)),
      // Who owns each house and what share: the income tax is calculated per owner
      query(
        `select to_jsonb(t) as row from (
           select ho.f_house_aid::int as f_house_aid, ho.f_owner_aid::int as f_owner_aid,
                  ho.house_part::float8 as house_part, o.name as owner_name
             from public.house_owners ho left join public.owners o on o.owner_aid = ho.f_owner_aid
            where ho.f_house_aid = any($1::bigint[]) order by ho.f_house_aid, ho.house_owners_id
         ) t`,
        [houseIds]
      ).then(r => r.map(x => x.row)),
    ]);

    let housePeriodsData: any[] = [];
    try {
      housePeriodsData = (await query(
        `select to_jsonb(t) as row from (
           select f_house_aid, start_month, start_day, end_month, end_day, efective_startyear, efective_endyear
           from public.house_to_periods where f_house_aid = any($1::bigint[]) order by efective_startyear asc
         ) t`,
        [houseIds]
      )).map(x => x.row);
    } catch (err) {
      console.error('API House Periods Error:', err);
    }

    // Process houses to ensure default rental period (1 May to 20 Oct) if not explicitly set
    const processedHouses = houses.map((h: any) => ({
      ...h,
      start_period_date: h.start_period_date || '05-01',
      end_period_date: h.end_period_date || '10-20'
    }));

    const housePeriods = housePeriodsData.length > 0
      ? housePeriodsData.reduce((acc: Record<string, any[]>, row: any) => {
          const houseId = row.f_house_aid;
          if (!houseId) return acc;

          const normalizedPeriod = {
            yearFrom: row.efective_startyear ?? 2000,
            yearTo: row.efective_endyear ?? 2099,
            startMonth: row.start_month ?? 5,
            startDay: row.start_day ?? 1,
            endMonth: row.end_month ?? 10,
            endDay: row.end_day ?? 20
          };

          acc[String(houseId)] = acc[String(houseId)] || [];
          acc[String(houseId)].push(normalizedPeriod);
          return acc;
        }, {} as Record<string, any[]>)
      : houses.reduce((acc: Record<string, any[]>, h: any) => {
          acc[String(h.house_aid)] = [{
            yearFrom: 2000,
            yearTo: 2099,
            startMonth: 5,
            startDay: 1,
            endMonth: 10,
            endDay: 20
          }];
          return acc;
        }, {} as Record<string, any[]>);

    return NextResponse.json({
      houses: processedHouses,
      reservations,
      taxKlimaka,
      taxKlimakaItems: taxItems,
      platforms,
      nationalities,
      customers,
      houseOwners,
      housePeriods
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        'Pragma': 'no-cache',
        'Expires': '0',
      }
    });
  } catch (err) {
    console.error('API Error:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
