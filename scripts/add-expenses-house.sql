-- Expenses belong to a house, so owners and managers only see the expenses of their own houses.
-- Additive and safe to run more than once. The existing expenses are assigned to house 1
-- (at the time of writing the only house with reservations).
alter table public.expenses
  add column if not exists f_house_aid bigint
  references public.houses(house_aid) on update cascade on delete set null;

create index if not exists expenses_f_house_aid_idx on public.expenses (f_house_aid);

update public.expenses set f_house_aid = 1 where f_house_aid is null;
