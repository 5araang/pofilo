begin;
create or replace function public.check_and_increment_quota(p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
    v_plan text;
    v_limit int;
    v_today date := (now() at time zone 'UTC')::date;
    v_current_count int := 0;
begin
    -- Fetch user profile & limit
    select plan, case plan when 'pro' then 999999999 when 'basic' then 5000 else 100 end into v_plan, v_limit
    from public.profiles
    where id = p_user_id;

    if not found then
        return jsonb_build_object('allowed', false, 'error', 'Profile not found');
    end if;

    -- Upsert daily usage row with row lock
    insert into public.daily_usage (user_id, usage_date, count, updated_at)
    values (p_user_id, v_today, 0, now())
    on conflict (user_id, usage_date) do nothing;

    -- Lock row and get current count
    select count into v_current_count
    from public.daily_usage
    where user_id = p_user_id and usage_date = v_today
    for update;

    -- Check if limit is reached
    if v_plan <> 'pro' and v_current_count >= v_limit then
        return jsonb_build_object(
            'allowed', false,
            'plan', v_plan,
            'limit', v_limit,
            'used', v_current_count,
            'remaining', 0,
            'error', 'Daily message limit reached.'
        );
    end if;

    -- Increment count
    update public.daily_usage
    set count = count + 1, updated_at = now()
    where user_id = p_user_id and usage_date = v_today;

    return jsonb_build_object(
        'allowed', true,
        'usageDate', v_today,
        'profileId', p_user_id,
        'plan', v_plan,
        'limit', v_limit,
        'used', v_current_count + 1,
        'remaining', v_limit - (v_current_count + 1)
    );
end;
$$;

revoke all on function public.check_and_increment_quota(uuid) from public, anon, authenticated;
grant execute on function public.check_and_increment_quota(uuid) to service_role;

create or replace function public.release_message_quota(p_user_id uuid, p_day date)
returns void language sql security invoker set search_path = '' as $$
    update public.daily_usage set count = greatest(0, count - 1), updated_at = now()
    where user_id = p_user_id and usage_date = p_day;
$$;
revoke all on function public.release_message_quota(uuid,date) from public, anon, authenticated;
grant execute on function public.release_message_quota(uuid,date) to service_role;

-- 6. Auto-Create Profile on Supabase Auth Signup Trigger
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
    insert into public.profiles (id, email, role, plan, daily_limit)
    values (
        new.id,
        new.email,
        case when new.email = 'admin@5araang.in' then 'admin' else 'user' end,
        'free',
        100
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

alter table public.profiles alter column daily_limit set default 100;
update public.profiles set daily_limit = case plan when 'pro' then 999999999 when 'basic' then 5000 else 100 end;

create table if not exists public.email_challenges (
    email text primary key,
    digest text not null,
    sent timestamptz not null,
    attempts integer not null default 0
);
alter table public.email_challenges enable row level security;
revoke all on public.email_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.email_challenges to service_role;

create or replace function public.begin_email_challenge(addr text, token_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    delete from public.email_challenges where sent < now() - interval '10 minutes';
    insert into public.email_challenges (email, digest, sent) values (addr, token_hash, now())
    on conflict (email) do update set digest = excluded.digest, sent = excluded.sent, attempts = 0
    where public.email_challenges.sent <= now() - interval '60 seconds';
    return found;
end;
$$;

create or replace function public.consume_email_challenge(addr text, token_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
    expected text;
begin
    update public.email_challenges set attempts = attempts + 1
    where email = addr and sent > now() - interval '10 minutes' and attempts < 5
    returning digest into expected;
    if expected is null or expected <> token_hash then return false; end if;
    delete from public.email_challenges where email = addr;
    return true;
end;
$$;
revoke all on function public.begin_email_challenge(text,text), public.consume_email_challenge(text,text) from public, anon, authenticated;
grant execute on function public.begin_email_challenge(text,text), public.consume_email_challenge(text,text) to service_role;
commit;
