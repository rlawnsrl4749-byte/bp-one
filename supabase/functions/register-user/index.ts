import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const normalizeUsername = (value: unknown) => String(value || '').trim().toLowerCase()
const usernameValid = (value: string) => /^[a-z0-9][a-z0-9._-]{2,18}[a-z0-9]$/.test(value) && !value.includes('..')
const passwordValid = (value: string, username: string) => value.length >= 8 && value.length <= 30 && !/\s/.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value) && value.toLowerCase() !== username

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ ok: false, error: '허용되지 않은 요청입니다.' })
  let createdUserId = ''
  let stage = '요청 확인'
  try {
    stage = '요청값 읽기'
    const body = await req.json()
    const username = normalizeUsername(body.username)
    const password = String(body.password || '')
    const name = String(body.name || '').trim()
    const dept = String(body.dept || '').trim()
    const position = String(body.position || '').trim()
    const requestedCompany = String(body.companyCode || 'BLUEPINE').trim().toUpperCase()
    const companyCode = ['BLUEPINE', 'PINEFROZEN'].includes(requestedCompany) ? requestedCompany : 'BLUEPINE'
    if (!usernameValid(username)) return json({ ok: false, error: '아이디 생성 기준을 확인해주세요.' })
    if (!passwordValid(password, username)) return json({ ok: false, error: '비밀번호 생성 기준을 확인해주세요.' })
    if (!name || !dept || !position) return json({ ok: false, error: '이름·부서·직책을 모두 입력해주세요.' })

    stage = '서버 환경 확인'
    const url = Deno.env.get('SUPABASE_URL') || ''
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    if (!url || !serviceKey) throw new Error('Supabase 서버 환경변수가 설정되지 않았습니다.')
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
    const forwarded = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown'
    const ipHash = await sha256(forwarded.split(',')[0].trim())
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    stage = '가입 횟수 확인'
    await admin.from('registration_attempts').delete().lt('attempted_at', sevenDaysAgo)
    const { count, error: countError } = await admin.from('registration_attempts').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('attempted_at', oneHourAgo)
    if (countError) throw countError
    if ((count || 0) >= 5) return json({ ok: false, error: '가입 신청 횟수를 초과했습니다. 1시간 후 다시 시도해주세요.' })
    const { error: attemptError } = await admin.from('registration_attempts').insert({ ip_hash: ipHash })
    if (attemptError) throw attemptError

    stage = '아이디 중복 확인'
    const { data: existing, error: existingError } = await admin.from('profiles').select('id').ilike('username', username).maybeSingle()
    if (existingError) throw existingError
    if (existing) return json({ ok: false, error: '이미 사용 중이거나 승인대기 중인 아이디입니다.' })

    stage = '인증계정 생성'
    const email = `${username}@users.bpone.app`
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username, name, dept, position, company_code: companyCode, source: 'bpone-registration' } })
    if (createError) {
      const message = String(createError.message || '')
      if (/already|registered|exists/i.test(message)) return json({ ok: false, error: '이미 사용 중이거나 승인대기 중인 아이디입니다.' })
      throw createError
    }
    createdUserId = created.user.id

    stage = '사용자 프로필 확인'
    let { data: profile, error: profileReadError } = await admin.from('profiles').select('id').eq('auth_user_id', createdUserId).maybeSingle()
    if (profileReadError) throw profileReadError
    if (!profile) {
      stage = '사용자 프로필 등록'
      const inserted = await admin.from('profiles').insert({ auth_user_id: createdUserId, auth_email: email, username, name, dept, position, role: 'user', status: 'pending', permissions: {}, default_company: companyCode, must_change_password: false, maintenance_notification_enabled: false }).select('id').single()
      if (inserted.error) throw inserted.error
      profile = inserted.data
    }
    stage = '소속회사 연결'
    const { error: companyError } = await admin.from('profile_companies').upsert({ profile_id: profile.id, company_code: companyCode, company_role: 'user' }, { onConflict: 'profile_id,company_code' })
    if (companyError) throw companyError
    return json({ ok: true, username, email, status: 'pending', message: '가입 신청이 완료되었습니다. 관리자 승인 후 로그인할 수 있습니다.' })
  } catch (error) {
    if (createdUserId) {
      try {
        const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
        await admin.auth.admin.deleteUser(createdUserId)
      } catch (_) {}
    }
    const source = error && typeof error === 'object' ? error as Record<string, unknown> : {}
    const message = String(source.message || (error instanceof Error ? error.message : '') || '').trim()
    const diagnostic = {
      stage,
      message: message || '상세 오류 메시지가 비어 있습니다.',
      code: String(source.code || ''),
      details: String(source.details || ''),
      hint: String(source.hint || ''),
      status: String(source.status || ''),
      name: String(source.name || '')
    }
    console.error('REGISTER_USER_FAILED', JSON.stringify(diagnostic))
    return json({ ok: false, error: `${stage}: ${diagnostic.message}`, diagnostic })
  }
})
