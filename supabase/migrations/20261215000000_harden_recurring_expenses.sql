-- ==============================================================================
-- MoneyControlr: DEC-001 Recurring Expenses Security & Integrity Hardening
-- Forward-only, idempotent migration on top of 20261117000000_recurring_expenses.sql
--
-- Scope: public.recurring_expenses + parent protection trigger on public.categories
--        for referenced recurring expenses only. (public.transactions remains DEC-006.)
-- Preserves existing user records and the existing trg_recurring_updated_at trigger.
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. LEAST-PRIVILEGE TABLE GRANTS ON public.recurring_expenses
--    Remove all inherited PUBLIC privileges and all anon privileges.
--    Remove TRUNCATE (bypasses RLS) and DDL-only TRIGGER / REFERENCES from authenticated.
--    Preserve CRUD (SELECT, INSERT, UPDATE, DELETE) for authenticated only.
--    postgres and service_role remain untouched.
-- ------------------------------------------------------------------------------
revoke all on table public.recurring_expenses from public, anon;
revoke truncate, trigger, references on table public.recurring_expenses from authenticated;
grant select, insert, update, delete on table public.recurring_expenses to authenticated;

-- ------------------------------------------------------------------------------
-- 2. RECURRING-EXPENSE INTEGRITY TRIGGER (SECURITY DEFINER, VOLATILE)
--    Acquires FOR SHARE on the referenced category row before validating owner
--    and expense type so concurrent updates to public.categories serialize safely.
--    Existing trg_recurring_updated_at trigger is preserved untouched.
-- ------------------------------------------------------------------------------
create or replace function public.validate_recurring_expense_integrity()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cat_user_id uuid;
  v_cat_type text;
begin
  select c.user_id, c.type
  into v_cat_user_id, v_cat_type
  from public.categories c
  where c.id = new.category_id
  for share;

  if not found then
    raise exception 'Selected category does not exist.' using errcode = '23503';
  end if;

  if v_cat_user_id is not null and v_cat_user_id <> new.user_id then
    raise exception 'You do not have permission to use this category.' using errcode = '42501';
  end if;

  if v_cat_type <> 'expense' then
    raise exception 'Recurring expenses must use an expense category (received %).', v_cat_type
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_recurring_expenses_validate_integrity on public.recurring_expenses;
create trigger trg_recurring_expenses_validate_integrity
  before insert or update of user_id, category_id on public.recurring_expenses
  for each row execute procedure public.validate_recurring_expense_integrity();

-- ------------------------------------------------------------------------------
-- 3. PARENT CATEGORY TEMPORAL-INTEGRITY TRIGGER (AFTER UPDATE, VOLATILE)
--    Paired with child FOR SHARE above: runs after row lock on categories is held
--    and updated, ensuring a non-locking check against public.recurring_expenses
--    sees concurrently committed recurring rows under PostgreSQL READ COMMITTED.
-- ------------------------------------------------------------------------------
create or replace function public.validate_category_reference_integrity()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if new.type is distinct from old.type and new.type <> 'expense' then
    if exists (
      select 1
      from public.recurring_expenses r
      where r.category_id = old.id
    ) then
      raise exception 'Cannot change category type from expense while referenced by recurring expenses.'
        using errcode = '23514';
    end if;
  end if;

  if new.user_id is distinct from old.user_id and new.user_id is not null then
    if exists (
      select 1
      from public.recurring_expenses r
      where r.category_id = old.id
        and r.user_id <> new.user_id
    ) then
      raise exception 'Cannot reassign category ownership while referenced by another user''s recurring expenses.'
        using errcode = '42501';
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_categories_protect_recurring_integrity on public.categories;
create trigger trg_categories_protect_recurring_integrity
  after update of type, user_id on public.categories
  for each row execute procedure public.validate_category_reference_integrity();

-- Revoke direct EXECUTE privileges on both trigger functions after triggers exist.
-- PostgreSQL verifies EXECUTE only at CREATE TRIGGER time, not during table DML.
revoke all on function public.validate_recurring_expense_integrity() from public, anon, authenticated;
revoke all on function public.validate_category_reference_integrity() from public, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. HARDENED ROW LEVEL SECURITY (RLS) POLICIES ON public.recurring_expenses
--    Explicitly scoped TO authenticated with owner, email verification, and
--    global/own expense-category validation in both INSERT and UPDATE WITH CHECK.
-- ------------------------------------------------------------------------------
alter table public.recurring_expenses enable row level security;

drop policy if exists "Users can view their own recurring expenses" on public.recurring_expenses;
drop policy if exists "Users can insert their own recurring expenses" on public.recurring_expenses;
drop policy if exists "Users can update their own recurring expenses" on public.recurring_expenses;
drop policy if exists "Users can delete their own recurring expenses" on public.recurring_expenses;
drop policy if exists "Verified users can view own recurring expenses" on public.recurring_expenses;
drop policy if exists "Verified users can insert own recurring expenses" on public.recurring_expenses;
drop policy if exists "Verified users can update own recurring expenses" on public.recurring_expenses;
drop policy if exists "Verified users can delete own recurring expenses" on public.recurring_expenses;

create policy "Verified users can view own recurring expenses"
  on public.recurring_expenses for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select private.is_email_verified())
  );

create policy "Verified users can insert own recurring expenses"
  on public.recurring_expenses for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select private.is_email_verified())
    and exists (
      select 1
      from public.categories c
      where c.id = category_id
        and (c.user_id is null or c.user_id = (select auth.uid()))
        and c.type = 'expense'
    )
  );

create policy "Verified users can update own recurring expenses"
  on public.recurring_expenses for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select private.is_email_verified())
  )
  with check (
    (select auth.uid()) = user_id
    and (select private.is_email_verified())
    and exists (
      select 1
      from public.categories c
      where c.id = category_id
        and (c.user_id is null or c.user_id = (select auth.uid()))
        and c.type = 'expense'
    )
  );

create policy "Verified users can delete own recurring expenses"
  on public.recurring_expenses for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select private.is_email_verified())
  );

commit;
