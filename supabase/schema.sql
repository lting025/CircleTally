-- 在 Supabase SQL Editor 一次執行整份。建議新的專案，資料表以 circle_ 開頭。
begin;
create table if not exists public.circle_groups (
  id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 80), rev integer not null check(rev>0),
  created_at timestamptz not null default now()
);
create index if not exists circle_owner on public.circle_groups(owner_id);
create table if not exists public.circle_members (
  gid uuid references public.circle_groups on delete cascade, id uuid not null, pos integer not null,
  name text not null check(length(trim(name)) between 1 and 40), primary key(gid,id), unique(gid,name)
);
create table if not exists public.circle_expenses (
  gid uuid references public.circle_groups on delete cascade, id uuid not null, pos integer not null,
  title text not null check(length(trim(title)) between 1 and 100), category text not null,
  spent_on date not null, total integer not null check(total between 1 and 99999999), payer uuid not null,
  mode text not null check(mode in ('items','equal','custom')),
  currency text not null default 'TWD', fx_rate numeric check(fx_rate is null or fx_rate>0),
  foreign_total numeric check(foreign_total is null or foreign_total>0), primary key(gid,id),
  foreign key(gid,payer) references public.circle_members(gid,id)
);
alter table public.circle_expenses add column if not exists currency text not null default 'TWD';
alter table public.circle_expenses add column if not exists fx_rate numeric check(fx_rate is null or fx_rate>0);
alter table public.circle_expenses add column if not exists foreign_total numeric check(foreign_total is null or foreign_total>0);
create table if not exists public.circle_items (
  gid uuid not null, expense_id uuid not null, id uuid not null, pos integer not null,
  name text not null check(length(trim(name)) between 1 and 100), qty integer not null check(qty between 1 and 9999),
  amount integer not null check(abs(amount::bigint)<=99999999), foreign_amount numeric, primary key(gid,id),
  foreign key(gid,expense_id) references public.circle_expenses(gid,id) on delete cascade
);
alter table public.circle_items add column if not exists foreign_amount numeric;
create table if not exists public.circle_shares (
  gid uuid not null, item_id uuid not null, member uuid not null, amount integer not null,
  foreign_amount numeric,
  primary key(gid,item_id,member), foreign key(gid,item_id) references public.circle_items(gid,id) on delete cascade,
  foreign key(gid,member) references public.circle_members(gid,id)
);
alter table public.circle_shares add column if not exists foreign_amount numeric;
create table if not exists public.circle_transfers (
  gid uuid references public.circle_groups on delete cascade, id uuid not null, pos integer not null,
  sender uuid not null, recipient uuid not null, amount integer not null check(amount>0), paid_on date not null,
  primary key(gid,id), foreign key(gid,sender) references public.circle_members(gid,id),
  foreign key(gid,recipient) references public.circle_members(gid,id), check(sender<>recipient)
);

alter table public.circle_groups enable row level security;
drop policy if exists circle_read_own on public.circle_groups;
create policy circle_read_own on public.circle_groups for select to authenticated using(owner_id=(select auth.uid()));
do $$
declare t text;
begin
  foreach t in array array['circle_groups','circle_members','circle_expenses','circle_items','circle_shares','circle_transfers'] loop
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    if t<>'circle_groups' then
      execute format('alter table public.%I enable row level security',t);
      execute format('drop policy if exists circle_read_own on public.%I',t);
      execute format('create policy circle_read_own on public.%I for select to authenticated using(exists(select 1 from public.circle_groups g where g.id=gid and g.owner_id=(select auth.uid())))',t);
    end if;
  end loop;
end $$;

-- Single group write in one transaction. Compare revision before replacing its children.
create or replace function public.circle_save(book jsonb,expected_rev integer) returns integer
language plpgsql security definer set search_path='' as $$
declare k uuid := (book->>'id')::uuid; user_id uuid := auth.uid(); new_rev integer;
begin
  if user_id is null or expected_rev is null or expected_rev < 0 then raise exception 'invalid_session'; end if;
  if jsonb_typeof(book->'members') is distinct from 'array'
    or jsonb_typeof(book->'expenses') is distinct from 'array'
    or jsonb_typeof(book->'transfers') is distinct from 'array'
    or jsonb_array_length(book->'members')=0 then raise exception 'invalid_group'; end if;
  if expected_rev=0 then
    insert into public.circle_groups(id,owner_id,name,rev) values(k,user_id,book->>'name',1)
      on conflict(id) do nothing returning rev into new_rev;
  else
    update public.circle_groups set name=book->>'name',rev=rev+1
      where id=k and owner_id=user_id and rev=expected_rev returning rev into new_rev;
  end if;
  if new_rev is null then raise exception 'version_conflict'; end if;
  delete from public.circle_transfers where gid=k;
  delete from public.circle_expenses where gid=k;
  delete from public.circle_members where gid=k;
  insert into public.circle_members
    select k,(m->>'id')::uuid,p,m->>'name' from jsonb_array_elements(book->'members') with ordinality a(m,p);
  insert into public.circle_expenses
    select k,(e->>'id')::uuid,p,e->>'title',e->>'category',(e->>'date')::date,(e->>'total')::integer,(e->>'payer')::uuid,e->>'mode',
      coalesce(nullif(e->>'currency',''),'TWD'),nullif(e->>'fxRate','')::numeric,nullif(e->>'foreignTotal','')::numeric
    from jsonb_array_elements(book->'expenses') with ordinality a(e,p);
  insert into public.circle_items
    select k,(e->>'id')::uuid,(i->>'id')::uuid,p,i->>'name',(i->>'qty')::integer,(i->>'amount')::integer,nullif(i->>'foreignAmount','')::numeric
    from jsonb_array_elements(book->'expenses') e cross join lateral jsonb_array_elements(e->'items') with ordinality a(i,p);
  insert into public.circle_shares
    select k,(i->>'id')::uuid,(s->>'member')::uuid,(s->>'amount')::integer,nullif(s->>'foreignAmount','')::numeric from jsonb_array_elements(book->'expenses') e
    cross join lateral jsonb_array_elements(e->'items') i cross join lateral jsonb_array_elements(i->'shares') s;
  insert into public.circle_transfers
    select k,(t->>'id')::uuid,p,(t->>'from')::uuid,(t->>'to')::uuid,(t->>'amount')::integer,(t->>'date')::date
    from jsonb_array_elements(book->'transfers') with ordinality a(t,p);
  if exists (select 1 from public.circle_items i left join public.circle_shares s on s.gid=i.gid and s.item_id=i.id
    where i.gid=k group by i.id,i.amount having count(s.member)=0 or sum(s.amount)<>i.amount
      or bool_or((s.amount>0 and i.amount<0) or (s.amount<0 and i.amount>=0)))
    or exists (select 1 from public.circle_expenses e left join public.circle_items i on i.gid=e.gid and i.expense_id=e.id
    where e.gid=k group by e.id,e.total having count(i.id)=0 or sum(i.amount)<>e.total)
    or exists (select 1 from public.circle_items i join public.circle_shares s on s.gid=i.gid and s.item_id=i.id
    where i.gid=k group by i.expense_id,s.member having sum(s.amount)<0)
    then raise exception 'invalid_allocation'; end if;
  return new_rev;
end $$;

-- One consistent read, including display order. Caller RLS is applied to every table.
create or replace function public.circle_read() returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'rev',g.rev,
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name) order by m.pos)
    from public.circle_members m where m.gid=g.id),'[]'),
  'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'category',e.category,'date',e.spent_on,
    'payer',e.payer,'mode',e.mode,'currency',e.currency,'fxRate',e.fx_rate,'foreignTotal',e.foreign_total,'total',e.total,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,
    'qty',i.qty,'amount',i.amount,'foreignAmount',i.foreign_amount,'shares',coalesce((select jsonb_agg(jsonb_build_object('member',s.member,'amount',s.amount,'foreignAmount',s.foreign_amount) order by m.pos)
    from public.circle_shares s join public.circle_members m on m.gid=s.gid and m.id=s.member where s.gid=i.gid and s.item_id=i.id),'[]'))
    order by i.pos) from public.circle_items i where i.gid=e.gid and i.expense_id=e.id),'[]')) order by e.pos)
    from public.circle_expenses e where e.gid=g.id),'[]'),
  'transfers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'from',t.sender,'to',t.recipient,'amount',t.amount,'date',t.paid_on)
    order by t.pos) from public.circle_transfers t where t.gid=g.id),'[]')) order by g.created_at desc,g.id),'[]')
from public.circle_groups g where g.owner_id=(select auth.uid())
$$;
revoke all on function public.circle_save(jsonb,integer),public.circle_read() from public,anon,authenticated;
grant execute on function public.circle_save(jsonb,integer),public.circle_read() to authenticated;
commit;
