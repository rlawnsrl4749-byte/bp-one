-- BP ONE 비밀번호 전환 기능용 컬럼
alter table public.profiles
  add column if not exists auth_email text,
  add column if not exists must_change_password boolean not null default false;

create unique index if not exists profiles_auth_email_unique
on public.profiles (lower(auth_email))
where auth_email is not null;

grant select, update on public.profiles to authenticated;

select username, auth_user_id, auth_email, must_change_password
from public.profiles
order by username;
